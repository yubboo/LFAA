// 通过 Codex app-server 为每条 LFAA 会话续接原生线程，并把流、审批和取消接回 Host。
// 关联：runner.ts、codex-app-server-client.ts、codex-thread-store.ts；运行环境：Node Host。
import type { AgentStepTrace } from "@lfaa/memory";
import type { ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";
import type { CliAgentAccount } from "./catalog";
import { CodexAppServerClient, type CodexAppServerSpawn } from "./codex-app-server-client";
import { codexClientPool } from "./codex-client-pool";
import { CodexThreadStore } from "./codex-thread-store";
import {
  asObject,
  asString,
  createStep,
  getNestedString,
  itemText,
  parseCodexArgs,
  respondToApproval,
  turnCompletion,
  type CodexJsonObject as JsonObject,
  type CodexTurnCompletion,
} from "./codex-app-server-events";

export interface CodexSessionRunnerOptions {
  binaryPath: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  extraArgs: string[];
  selectedModel?: string | null;
  selectedReasoningEffort?: string | null;
  selectedServiceTier?: string | null;
  account: CliAgentAccount | null;
  threadStore: CodexThreadStore;
  spawnProcess?: CodexAppServerSpawn;
}

/** 执行一个 Codex turn；Codex 自己持久化线程内容，LFAA 只保存 threadId 映射。 */
export async function runCodexAppServerTurn(
  input: ExternalBackendRunInput,
  options: CodexSessionRunnerOptions,
): Promise<ExternalBackendRunResult> {
  if (input.signal.aborted) return { content: "已停止生成。", steps: [], model: "Codex CLI" };
  const parsedArgs = parseCodexArgs(options.extraArgs);
  const launchArgs = ["app-server", "--listen", "stdio://", ...parsedArgs.appServerArgs];
  const spawnOptions = {
    cwd: options.cwd,
    env: options.env,
    shell: process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(options.binaryPath),
  };
  const poolKey = `${options.binaryPath}\0${options.cwd}\0${options.account?.id ?? "system"}\0${parsedArgs.appServerArgs.join(" ")}`;
  let client: CodexAppServerClient;
  let pooled = false;
  let preInitialized = false;
  if (options.spawnProcess) {
    client = CodexAppServerClient.spawn(options.binaryPath, launchArgs, spawnOptions, options.spawnProcess);
  } else {
    const acquired = await codexClientPool.acquire(poolKey, options.binaryPath, launchArgs, spawnOptions);
    client = acquired.client;
    pooled = acquired.pooled;
    preInitialized = true;
  }

  const contentParts: string[] = [];
  const streamedMessageIds = new Set<string>();
  const stepById = new Map<string, AgentStepTrace>();
  const emit = input.emit;
  let sequence = 0;
  let codexThreadId: string | null = null;
  let activeTurnId: string | null = null;
  let actualModelId: string | null = null;
  const turnState: {
    earlyCompletion: CodexTurnCompletion | null;
    completeTurn: ((completion: CodexTurnCompletion) => void) | null;
  } = { earlyCompletion: null, completeTurn: null };
  const turnCompleted = new Promise<CodexTurnCompletion>((resolve) => { turnState.completeTurn = resolve; });
  const exit = new Promise<Error>((resolve) => {
    client.onExit((code, _signal, error) => resolve(error ?? new Error(`Codex app-server 在 turn 完成前退出，代码 ${String(code)}。`)));
  });

  const appendText = (delta: string, itemId?: string) => {
    if (!delta) return;
    if (itemId) streamedMessageIds.add(itemId);
    contentParts.push(delta);
    sequence += 1;
    emit({ type: "delta", runId: input.runId, seq: sequence, kind: "text", text: delta });
  };

  const publishStep = (step: AgentStepTrace | null) => {
    if (!step) return;
    stepById.set(step.id, step);
    emit({ type: "step_update", runId: input.runId, step });
  };

  client.setServerRequestHandler((method, params) => respondToApproval(method, params, input));
  const unsubscribeNotification = client.onNotification((method, params) => {
    if (method === "item/agentMessage/delta") {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId !== activeTurnId) return;
      const itemId = asString(params.itemId);
      appendText(asString(params.delta) ?? "", itemId);
      return;
    }
    if (method === "item/started") {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId !== activeTurnId) return;
      publishStep(createStep(asObject(params.item), "running"));
      return;
    }
    if (method === "item/completed") {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId !== activeTurnId) return;
      const item = asObject(params.item);
      const itemId = asString(item.id);
      const type = asString(item.type);
      if (itemId && type === "agentMessage" && !streamedMessageIds.has(itemId)) appendText(itemText(item), itemId);
      const hasFailedExit = typeof item.exitCode === "number" && item.exitCode !== 0;
      publishStep(createStep(item, hasFailedExit ? "error" : "done"));
      return;
    }
    if (method === "turn/completed") {
      const completed = turnCompletion(params);
      if (!completed) return;
      if (activeTurnId && completed.turnId !== activeTurnId) return;
      if (!activeTurnId) turnState.earlyCompletion = completed;
      else turnState.completeTurn?.(completed);
    }
  });

  let interruptRequested = false;
  let interruptInFlight = false;
  const interrupt = () => {
    interruptRequested = true;
    if (!activeTurnId || !codexThreadId || interruptInFlight) return;
    interruptInFlight = true;
    void client.request("turn/interrupt", { threadId: codexThreadId, turnId: activeTurnId }).then(() => {
      turnState.completeTurn?.({ turnId: activeTurnId!, status: "interrupted" });
    }).catch(() => undefined);
  };
  input.signal.addEventListener("abort", interrupt, { once: true });

  let healthy = false;
  try {
    if (!preInitialized) await client.initialize();
    if (input.signal.aborted) return { content: "已停止生成。", steps: [], model: "Codex CLI" };

    const savedThreadId = await options.threadStore.get(input.sessionId, options.account?.id ?? null, options.cwd);
    const requestedModel = parsedArgs.model ?? (options.selectedModel?.trim() || undefined);
    const requestedEffort = options.selectedReasoningEffort?.trim() || input.reasoningEffort || undefined;
    const requestedServiceTier = options.selectedServiceTier?.trim() || undefined;
    const permission = input.permissionMode === "full" ? "danger-full-access" : input.permissionMode === "smart" ? "workspace-write" : "read-only";
    const threadParams: JsonObject = {
      cwd: options.cwd,
      approvalPolicy: "on-request",
      allowProviderModelFallback: false,
      sandbox: permission,
      ...(requestedModel ? { model: requestedModel } : {}),
      ...(requestedServiceTier ? { serviceTier: requestedServiceTier } : {}),
    };
    let threadId = savedThreadId;
    if (threadId) {
      const response = asObject(await client.request("thread/resume", { ...threadParams, threadId }));
      actualModelId = asString(response.model) ?? null;
      threadId = getNestedString(response, "thread", "id") ?? threadId;
    } else {
      const response = asObject(await client.request("thread/start", {
        ...threadParams,
        ephemeral: false,
        historyMode: "paginated",
      }));
      const startedThreadId = getNestedString(response, "thread", "id");
      if (!startedThreadId) throw new Error("Codex app-server 未返回 threadId。");
      actualModelId = asString(response.model) ?? null;
      threadId = startedThreadId;
    }
    if (!actualModelId) throw new Error("Codex app-server 未返回当前线程实际模型。");
    if (requestedModel && actualModelId !== requestedModel) {
      throw new Error(`Codex app-server 选用模型 ${actualModelId}，与请求模型 ${requestedModel} 不一致。`);
    }
    if (!threadId) throw new Error("Codex app-server 未提供可续接的 threadId。");
    if (!savedThreadId) await options.threadStore.set(input.sessionId, options.account?.id ?? null, options.cwd, threadId);
    codexThreadId = threadId;

    if (input.signal.aborted) return { content: "已停止生成。", steps: [], model: actualModelId };
    const turnParams: JsonObject = {
      threadId,
      cwd: options.cwd,
      input: [{ type: "text", text: input.userMessage, text_elements: [] }],
      ...(requestedModel ? { model: requestedModel } : {}),
      ...(requestedEffort ? { effort: requestedEffort } : {}),
      ...(requestedServiceTier ? { serviceTier: requestedServiceTier } : {}),
    };
    const started = asObject(await client.request("turn/start", turnParams));
    const startedTurnId = getNestedString(started, "turn", "id");
    if (!startedTurnId) throw new Error("Codex app-server 未返回 turnId。");
    activeTurnId = startedTurnId;
    if (turnState.earlyCompletion?.turnId === activeTurnId) turnState.completeTurn?.(turnState.earlyCompletion);
    if (interruptRequested || input.signal.aborted) interrupt();

    const outcome = await Promise.race([
      turnCompleted.then((completion) => ({ completion })),
      exit.then((error) => ({ error })),
    ]);
    if ("error" in outcome) throw outcome.error;
    const completion = outcome.completion;
    if (completion.status === "failed") throw new Error(completion.errorMessage ?? "Codex turn 执行失败。");
    if (completion.status === "interrupted" || input.signal.aborted) {
      return {
        content: contentParts.join("") || "已停止生成。",
        steps: [...stepById.values()],
        model: actualModelId,
      };
    }
    const accountLabel = options.account ? ` (${options.account.label})` : "";
    healthy = true;
    return {
      content: contentParts.join("").trim() || "（Codex 已执行完成，未返回正文输出）",
      steps: [...stepById.values()],
      model: `Codex · ${actualModelId}${accountLabel}`,
    };
  } finally {
    input.signal.removeEventListener("abort", interrupt);
    unsubscribeNotification();
    if (pooled) {
      codexClientPool.release(poolKey, client, healthy && !input.signal.aborted);
    } else {
      await client.shutdown();
    }
  }
}
