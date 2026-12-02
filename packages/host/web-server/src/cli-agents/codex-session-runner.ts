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
  createReasoningStep,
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

/** 后台预热默认 Codex app-server 进程，不阻塞启动与首次聊天。 */
export function prewarmCodexAppServer(options: {
  binaryPath: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  extraArgs: string[];
  account: CliAgentAccount | null;
}): void {
  const parsedArgs = parseCodexArgs(options.extraArgs);
  const launchArgs = ["app-server", "--listen", "stdio://", ...parsedArgs.appServerArgs];
  const spawnOptions = {
    cwd: options.cwd,
    env: options.env,
    shell: process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(options.binaryPath),
  };
  const poolKey = `${options.binaryPath}\0${options.cwd}\0${options.account?.id ?? "system"}\0${parsedArgs.appServerArgs.join(" ")}`;
  codexClientPool.prewarm(poolKey, options.binaryPath, launchArgs, spawnOptions);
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
  const reasoningById = new Map<string, { startedAt: number; detail: string }>();
  let activeReasoningId: string | null = null;
  let lastCmdDeltaEmitAt = 0;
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

  const publishStep = (step: AgentStepTrace | null) => {
    if (!step) return;
    stepById.set(step.id, step);
    emit({ type: "step_update", runId: input.runId, step });
  };

  const finishActiveReasoning = () => {
    if (!activeReasoningId) return;
    const state = reasoningById.get(activeReasoningId);
    publishStep(createReasoningStep(activeReasoningId, "done", state?.startedAt, state?.detail));
    activeReasoningId = null;
  };

  const appendText = (delta: string, itemId?: string) => {
    if (!delta) return;
    finishActiveReasoning();
    if (itemId) streamedMessageIds.add(itemId);
    contentParts.push(delta);
    sequence += 1;
    emit({ type: "delta", runId: input.runId, seq: sequence, kind: "text", text: delta });
  };

  const appendReasoning = (delta: string, itemId?: string) => {
    if (!delta) return;
    const targetId = itemId ?? activeReasoningId ?? "codex-0";
    const existing = reasoningById.get(targetId);
    if (!existing) {
      const startedAt = Date.now();
      reasoningById.set(targetId, { startedAt, detail: delta });
      activeReasoningId = targetId;
      publishStep(createReasoningStep(targetId, "running", startedAt, delta));
    } else {
      existing.detail = `${existing.detail}${delta}`.slice(-24_000);
    }
    sequence += 1;
    emit({ type: "delta", runId: input.runId, seq: sequence, kind: "reasoning", text: delta });
  };

  const rawDeltaText = (params: JsonObject): string => {
    if (typeof params.delta === "string") return params.delta;
    const nested = asObject(params.delta);
    if (typeof nested.text === "string") return nested.text;
    if (typeof params.text === "string") return params.text;
    return "";
  };

  client.setServerRequestHandler((method, params) => respondToApproval(method, params, input));
  const unsubscribeNotification = client.onNotification((method, params) => {
    if (method === "item/agentMessage/delta") {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId && eventTurnId !== activeTurnId) return;
      const itemId = asString(params.itemId);
      appendText(rawDeltaText(params), itemId);
      return;
    }
    if (
      method === "item/reasoning/summaryTextDelta"
      || method === "item/reasoning/textDelta"
      || method === "item/reasoning/delta"
    ) {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId && eventTurnId !== activeTurnId) return;
      appendReasoning(rawDeltaText(params), asString(params.itemId));
      return;
    }
    if (method === "item/commandExecution/outputDelta") {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId && eventTurnId !== activeTurnId) return;
      const itemId = asString(params.itemId);
      const chunk = rawDeltaText(params);
      if (!itemId || !chunk) return;
      const step = stepById.get(`codex-${itemId}`);
      if (!step?.commandTrace) return;
      const nextOutput = `${step.commandTrace.output ?? ""}${chunk}`.slice(-4_000);
      const updated: AgentStepTrace = {
        ...step,
        commandTrace: { ...step.commandTrace, output: nextOutput },
        timestamp: Date.now(),
      };
      stepById.set(updated.id, updated);
      const now = Date.now();
      if (now - lastCmdDeltaEmitAt >= 120) {
        lastCmdDeltaEmitAt = now;
        emit({ type: "step_update", runId: input.runId, step: updated });
      }
      return;
    }
    if (method === "item/started") {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId !== activeTurnId) return;
      const item = asObject(params.item);
      if (asString(item.type) === "reasoning") {
        const id = asString(item.id);
        if (id && !reasoningById.has(id)) {
          const startedAt = typeof item.startedAtMs === "number" ? item.startedAtMs : Date.now();
          reasoningById.set(id, { startedAt, detail: "" });
          activeReasoningId = id;
          publishStep(createReasoningStep(id, "running", startedAt));
        }
        return;
      }
      publishStep(createStep(item, "running"));
      return;
    }
    if (method === "item/completed") {
      const eventTurnId = asString(params.turnId);
      if (activeTurnId && eventTurnId !== activeTurnId) return;
      const item = asObject(params.item);
      const itemId = asString(item.id);
      const type = asString(item.type);
      if (type === "reasoning" && itemId) {
        const state = reasoningById.get(itemId);
        const summaryText = Array.isArray(item.summary)
          ? item.summary.map((part) => (typeof part === "string" ? part : asString(asObject(part).text) ?? "")).filter(Boolean).join("\n")
          : "";
        const finalDetail = state?.detail || summaryText || undefined;
        publishStep(createReasoningStep(itemId, "done", state?.startedAt, finalDetail));
        if (activeReasoningId === itemId) activeReasoningId = null;
        return;
      }
      if (itemId && type === "agentMessage" && !streamedMessageIds.has(itemId)) appendText(itemText(item), itemId);
      const hasFailedExit = typeof item.exitCode === "number" && item.exitCode !== 0;
      const completedStep = createStep(item, hasFailedExit ? "error" : "done");
      if (completedStep) {
        const prev = stepById.get(completedStep.id);
        const merged = prev?.commandTrace?.output && completedStep.commandTrace && !completedStep.commandTrace.output
          ? { ...completedStep, commandTrace: { ...completedStep.commandTrace, output: prev.commandTrace.output } }
          : completedStep;
        publishStep(merged);
      }
      return;
    }
    if (method === "turn/completed") {
      const completed = turnCompletion(params);
      if (!completed) return;
      if (activeTurnId && completed.turnId !== activeTurnId) return;
      finishActiveReasoning();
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
    const threadSig = `${threadId ?? ""}|${requestedModel ?? ""}|${permission}|${requestedServiceTier ?? ""}`;
    const cachedModel = threadId ? client.loadedThreads.get(threadSig) : undefined;
    if (threadId && cachedModel) {
      actualModelId = cachedModel;
    } else if (threadId) {
      // 对齐 Orca：恢复线程时传 excludeTurns，避免 app-server 每次重序列化全部历史轮次拖慢首字延迟。
      const response = asObject(await client.request("thread/resume", { ...threadParams, threadId, excludeTurns: true }));
      actualModelId = asString(response.model) ?? null;
      threadId = getNestedString(response, "thread", "id") ?? threadId;
      if (actualModelId) client.loadedThreads.set(`${threadId}|${requestedModel ?? ""}|${permission}|${requestedServiceTier ?? ""}`, actualModelId);
    } else {
      const response = asObject(await client.request("thread/start", {
        ...threadParams,
        threadSource: "user",
        ephemeral: false,
        historyMode: "paginated",
      }));
      const startedThreadId = getNestedString(response, "thread", "id");
      if (!startedThreadId) throw new Error("Codex app-server 未返回 threadId。");
      actualModelId = asString(response.model) ?? null;
      threadId = startedThreadId;
      if (actualModelId) client.loadedThreads.set(`${threadId}|${requestedModel ?? ""}|${permission}|${requestedServiceTier ?? ""}`, actualModelId);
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
