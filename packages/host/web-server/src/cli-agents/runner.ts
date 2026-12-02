// 官方 CLI 代理执行器：按协议适配器路由至 Codex app-server、通用 ACP（agy/opencode/goose/dsh/自定义）与 Claude stream-json。
// 关联：packages/host/web-server/src/cli-agents/adapters/registry.ts；运行环境：Node Host。
import { spawn } from "node:child_process";
import type { AgentRunEvent, ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";
import type { ChatSessionRecord } from "@lfaa/memory";
import type { AcpClientPool } from "./adapters/acp-client-pool";
import { createCliAgentAdapterRegistry } from "./adapters/registry";
import type { CliAgentAdapterContext } from "./adapters/types";
import { prewarmCodexAppServer } from "./codex-session-runner";
import { CodexThreadStore } from "./codex-thread-store";
import type { CodexAppServerSpawn } from "./codex-app-server-client";
import {
  buildCrossAgentHandoffPrompt,
  CrossAgentHandoffTracker,
  type GitStatusProvider,
} from "./handoff";
import type { CliAgentsStore } from "./store";

/** 拆解用户附加的 CLI 参数（支持简单引号，避免注入 shell 元字符）。 */
export function splitExtraArgs(raw: string): string[] {
  const args: string[] = [];
  const pattern = /"([^"]*)"|'([^']*)'|(\S+)/gu;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw)) !== null) {
    const token = match[1] ?? match[2] ?? match[3] ?? "";
    if (token) args.push(token);
  }
  return args;
}

/** 从 claude -p --output-format stream-json 的单行 NDJSON 中提取增量文本或结果。 */
export function extractClaudeJsonLine(line: string): { delta?: string; replace?: string; error?: string } {
  try {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    const type = typeof parsed.type === "string" ? parsed.type : "";
    if (type === "stream_event") {
      const event = parsed.event as Record<string, unknown> | undefined;
      const delta = event?.delta as Record<string, unknown> | undefined;
      if (delta?.type === "text_delta" && typeof delta.text === "string") {
        return { delta: delta.text };
      }
      return {};
    }
    if (type === "result") {
      if (parsed.is_error === true) {
        return { error: typeof parsed.result === "string" && parsed.result ? parsed.result : "Claude Code 执行失败" };
      }
      if (typeof parsed.result === "string" && parsed.result) {
        return { replace: parsed.result };
      }
    }
    return {};
  } catch {
    return {};
  }
}

/** 从 agy -p --output-format stream-json 的单行 NDJSON 中提取会话 ID、增量正文与终态结果。 */
export function extractAgyJsonLine(line: string): {
  conversationId?: string;
  delta?: string;
  replace?: string;
  error?: string;
} {
  try {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    const event = typeof parsed.event === "string" ? parsed.event : "";
    const convId = typeof parsed.conversation_id === "string" && parsed.conversation_id.trim()
      ? parsed.conversation_id.trim()
      : undefined;

    if (event === "init") {
      return convId ? { conversationId: convId } : {};
    }
    if (event === "step_update") {
      const step = parsed.step_update && typeof parsed.step_update === "object"
        ? (parsed.step_update as Record<string, unknown>)
        : null;
      const stepConvId = typeof step?.conversation_id === "string" ? step.conversation_id.trim() : convId;
      if (step?.step_type === "agent_response" && typeof step.text_delta === "string" && step.text_delta) {
        return { ...(stepConvId ? { conversationId: stepConvId } : {}), delta: step.text_delta };
      }
      return stepConvId ? { conversationId: stepConvId } : {};
    }
    if (event === "result") {
      const res = parsed.result && typeof parsed.result === "object"
        ? (parsed.result as Record<string, unknown>)
        : null;
      const resConvId = typeof res?.conversation_id === "string" ? res.conversation_id.trim() : convId;
      if (res?.status && res.status !== "SUCCESS") {
        const errMsg = typeof res.error === "string" && res.error ? res.error : `Antigravity 返回状态 ${String(res.status)}`;
        return { ...(resConvId ? { conversationId: resConvId } : {}), error: errMsg };
      }
      if (typeof res?.response === "string" && res.response) {
        return { ...(resConvId ? { conversationId: resConvId } : {}), replace: res.response };
      }
      return resConvId ? { conversationId: resConvId } : {};
    }
    return {};
  } catch {
    return {};
  }
}

function hasCliFlag(args: string[], names: readonly string[]): boolean {
  return args.some((token) => names.some((name) => token === name || token.startsWith(`${name}=`)));
}

function buildCliInvocation(
  agentId: string,
  binaryPath: string,
  userMessage: string,
  extraArgs: string,
  permissionMode: "ask" | "smart" | "full",
  selectedModel?: string | null,
  reasoningEffort?: ExternalBackendRunInput["reasoningEffort"],
  resumeConversationId?: string | null,
): { command: string; args: string[]; mode: "claude" | "agy" | "plain" } {
  const userArgs = splitExtraArgs(extraArgs);
  const modelArgs = selectedModel?.trim() && !hasCliFlag(userArgs, ["--model", "-m"])
    ? ["--model", selectedModel.trim()]
    : [];

  if (agentId === "claude") {
    const permArgs = permissionMode === "full" ? ["--dangerously-skip-permissions"] : [];
    const effortArgs = reasoningEffort && reasoningEffort !== "minimal" && !hasCliFlag(userArgs, ["--effort"])
      ? ["--effort", reasoningEffort]
      : [];
    return {
      command: binaryPath,
      args: [
        "-p",
        userMessage,
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        ...permArgs,
        ...modelArgs,
        ...effortArgs,
        ...userArgs,
      ],
      mode: "claude",
    };
  }
  if (agentId === "agy") {
    const agyEffort = reasoningEffort && reasoningEffort !== "minimal" && reasoningEffort !== "ultra"
      ? reasoningEffort
      : undefined;
    let agyModelArgs = modelArgs;
    if (selectedModel?.trim() && !hasCliFlag(userArgs, ["--model", "-m"])) {
      const base = selectedModel.trim();
      const hasSuffix = /-(?:low|medium|high|xhigh|max)$/iu.test(base);
      const isOrchestrator = /orchestrator/iu.test(base);
      const resolvedModel = !hasSuffix && !isOrchestrator && agyEffort ? `${base}-${agyEffort}` : base;
      agyModelArgs = ["--model", resolvedModel];
    }
    const agyEffortArgs = agyEffort && !hasCliFlag(userArgs, ["--effort"]) ? ["--effort", agyEffort] : [];
    const permArgs = permissionMode === "full" ? ["--dangerously-skip-permissions"] : [];
    const resumeArgs = resumeConversationId && !hasCliFlag(userArgs, ["--resume", "-r", "--conversation", "--continue", "-c"])
      ? ["--resume", resumeConversationId]
      : [];
    return {
      command: binaryPath,
      args: [
        "-p",
        userMessage,
        "--output-format",
        "stream-json",
        ...resumeArgs,
        ...permArgs,
        ...agyModelArgs,
        ...agyEffortArgs,
        ...userArgs,
      ],
      mode: "agy",
    };
  }
  return {
    command: binaryPath,
    args: [...modelArgs, ...userArgs, userMessage],
    mode: "plain",
  };
}

export interface CliAgentBackendRunnerOptions {
  codexThreadStore?: CodexThreadStore;
  codexSpawnProcess?: CodexAppServerSpawn;
  acpPool?: AcpClientPool;
  /** 读取会话历史，用于在跨 Agent 切换首轮自动装配无损交接上下文（Handoff）。 */
  getSession?: (sessionId: string) => Promise<ChatSessionRecord | null>;
  handoffTracker?: CrossAgentHandoffTracker;
  gitStatusProvider?: GitStatusProvider;
}

/** 宿主启动后在后台预热默认工作区的 Codex app-server（非阻塞、未安装时静默跳过）。 */
export function prewarmCodexBackend(store: CliAgentsStore, cwd: string): void {
  void store.resolveAgentExecution("codex")
    .then(({ snapshot, envOverlay, activeAccount }) => {
      if (!snapshot.installed || !snapshot.binaryPath || !snapshot.supportsChat) return;
      prewarmCodexAppServer({
        binaryPath: snapshot.binaryPath,
        cwd,
        env: { ...process.env, ...envOverlay },
        extraArgs: splitExtraArgs(snapshot.extraArgs),
        account: activeAccount,
      });
    })
    .catch(() => undefined);
}

/** 执行 stream-json 协议代理单轮对话（当前用于 Claude Code）。 */
async function runStreamJsonTurn(
  input: ExternalBackendRunInput,
  ctx: CliAgentAdapterContext,
): Promise<ExternalBackendRunResult> {
  const { snapshot, activeAccount } = ctx;
  const effectiveEffort = (snapshot.selectedReasoningEffort?.trim() || input.reasoningEffort) as ExternalBackendRunInput["reasoningEffort"];
  const { command, args, mode } = buildCliInvocation(
    snapshot.id,
    ctx.binaryPath,
    input.userMessage,
    snapshot.extraArgs,
    input.permissionMode,
    snapshot.selectedModel,
    effectiveEffort,
    null,
  );
  const useShell = process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(command);
  const child = spawn(command, args, {
    cwd: ctx.cwd,
    env: ctx.env,
    windowsHide: true,
    shell: useShell,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const emit: (event: AgentRunEvent) => void = input.emit;
  let content = "";
  let stderrText = "";
  let lineBuf = "";
  let streamError: string | null = null;
  const accountTag = activeAccount ? ` (${activeAccount.label})` : "";

  let seq = 0;
  const pushDelta = (delta: string): void => {
    if (!delta) return;
    content += delta;
    seq += 1;
    emit({ type: "delta", runId: input.runId, seq, kind: "text", text: delta });
  };

  const handleLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (mode === "plain") {
      pushDelta(`${line}\n`);
      return;
    }
    const parsed = extractClaudeJsonLine(trimmed);
    if (parsed.error) {
      streamError = parsed.error;
      return;
    }
    if (parsed.delta) {
      pushDelta(parsed.delta);
      return;
    }
    if (parsed.replace && !content) {
      pushDelta(parsed.replace);
    }
  };

  const onAbort = (): void => {
    try {
      child.kill();
    } catch {
      // 进程已退出时忽略
    }
  };
  if (input.signal.aborted) {
    onAbort();
  } else {
    input.signal.addEventListener("abort", onAbort, { once: true });
  }

  const exitCode = await new Promise<number | null>((resolveExit, rejectExit) => {
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (mode === "plain") {
        pushDelta(chunk);
        return;
      }
      lineBuf += chunk;
      const lines = lineBuf.split(/\r?\n/u);
      lineBuf = lines.pop() ?? "";
      for (const line of lines) handleLine(line);
    });
    child.stderr.on("data", (chunk: string) => {
      stderrText = `${stderrText}${chunk}`.slice(-4000);
    });
    child.on("error", (err) => rejectExit(err));
    child.on("close", (code) => {
      if (lineBuf.trim()) handleLine(lineBuf);
      resolveExit(code);
    });
  }).finally(() => {
    input.signal.removeEventListener("abort", onAbort);
  });

  if (input.signal.aborted) {
    return {
      content: content || "已停止生成。",
      steps: [],
      model: `${snapshot.name}${accountTag}`,
    };
  }

  if (streamError) {
    throw new Error(`${snapshot.name} 返回错误：${streamError}`);
  }
  if (exitCode !== 0 && !content.trim()) {
    const hint = stderrText.trim() || `退出码 ${String(exitCode)}`;
    throw new Error(`${snapshot.name} 运行失败：${hint}`);
  }

  return {
    content: content.trim() || `（${snapshot.name} 已执行完成，未返回正文输出）`,
    steps: [],
    model: `${snapshot.name}${accountTag}`,
  };
}

/** 构造可供 AgentService 注入的外部 CLI 执行回调。 */
export function createCliAgentBackendRunner(store: CliAgentsStore, options: CliAgentBackendRunnerOptions = {}) {
  const codexThreadStore = options.codexThreadStore ?? new CodexThreadStore();
  const handoffTracker = options.handoffTracker ?? new CrossAgentHandoffTracker();
  const adapters = createCliAgentAdapterRegistry({
    ...(options.acpPool ? { acpPool: options.acpPool } : {}),
    runStreamJsonTurn,
  });

  return async (input: ExternalBackendRunInput): Promise<ExternalBackendRunResult> => {
    const agentId = input.profileId.replace(/^cli:/u, "").trim();
    const { snapshot, envOverlay, activeAccount } = await store.resolveAgentExecution(agentId);
    const effectiveBinary = snapshot.commandOverride?.trim() || snapshot.binaryPath;
    if ((!snapshot.installed && !snapshot.commandOverride?.trim()) || !effectiveBinary) {
      throw new Error(`本机未检测到 ${snapshot.name}（${snapshot.binary}），请先安装并在「设置 → 模型与规则 → CLI 代理」中刷新检测。`);
    }
    if (!snapshot.supportsChat) {
      throw new Error(`${snapshot.name} 目前仅支持在集成终端中启动，暂不支持聊天框直连。`);
    }

    const adapter = adapters[snapshot.protocol];
    const agyOverrides = agentId === "agy" ? await store.resolveAntigravityExecution() : null;
    const baseExtraArgs = splitExtraArgs(snapshot.extraArgs);
    const extraArgs = agyOverrides ? [...baseExtraArgs, ...agyOverrides.extraArgs] : baseExtraArgs;
    const env = agyOverrides
      ? { ...process.env, ...envOverlay, ...agyOverrides.envOverlay }
      : { ...process.env, ...envOverlay };

    const effectivePermissionMode = snapshot.permissionMode === "ask"
      || snapshot.permissionMode === "smart"
      || snapshot.permissionMode === "full"
      ? snapshot.permissionMode
      : snapshot.permissionMode === "agent-default"
        ? "ask"
        : input.permissionMode;

    // 跨 Agent 切换首轮无损交接：当目标 Agent 尚未接手过该会话且存在历史对话时，自动装配交接上下文。
    const agentKey = `${agentId}:${activeAccount?.id ?? "system"}`;
    let effectiveInput: ExternalBackendRunInput = effectivePermissionMode === input.permissionMode
      ? input
      : { ...input, permissionMode: effectivePermissionMode };
    if (options.getSession && !handoffTracker.hasSynced(input.sessionId, agentKey)) {
      const hasCodexThread = agentId === "codex"
        && Boolean(await codexThreadStore.get(input.sessionId, activeAccount?.id ?? null, input.cwd).catch(() => null));
      if (!hasCodexThread) {
        const session = await options.getSession(input.sessionId).catch(() => null);
        if (session) {
          const handoffPrompt = await buildCrossAgentHandoffPrompt({
            session,
            incomingAgentName: snapshot.name,
            currentUserMessage: input.userMessage,
            cwd: input.cwd,
            ...(options.gitStatusProvider ? { gitStatusProvider: options.gitStatusProvider } : {}),
          });
          if (handoffPrompt) {
            effectiveInput = { ...input, userMessage: handoffPrompt };
          }
        }
      }
    }

    const result = await adapter.runTurn(effectiveInput, {
      snapshot,
      binaryPath: effectiveBinary,
      cwd: input.cwd,
      env,
      extraArgs,
      activeAccount,
      ...(agentId === "agy" ? { antigravityAuthMethod: snapshot.antigravityAuth?.method ?? "oauth-personal" } : {}),
      codexThreadStore,
      ...(options.codexSpawnProcess ? { codexSpawnProcess: options.codexSpawnProcess } : {}),
    });
    handoffTracker.markSynced(input.sessionId, agentKey);
    return result;
  };
}
