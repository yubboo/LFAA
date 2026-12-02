// Antigravity（agy acp）常驻 JSON-RPC 2.0 进程池与流式会话执行器：消除每轮冷启动，支持 4 种登录方式与多轮会话复用。
// 关联：packages/host/web-server/src/cli-agents/runner.ts；运行环境：Node Host。
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { AgentRunEvent, ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";
import type { AntigravityAuthMethod } from "./antigravity-auth";

const IDLE_TTL_MS = 5 * 60_000;
const INIT_TIMEOUT_MS = 20_000;

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code?: number; message?: string };
}

interface PendingRpc {
  resolve: (value: Record<string, unknown>) => void;
  reject: (err: Error) => void;
  timer?: NodeJS.Timeout;
}

interface AcpSessionEntry {
  acpSessionId: string;
  currentModelId: string | null;
}

export interface AgyAcpTurnOptions {
  binaryPath: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  authMethod: AntigravityAuthMethod;
  extraArgs: string[];
  selectedModel: string | null;
  reasoningEffort: string | null;
}

/** 将基础模型 ID 与推理强度拼合为 agy 模型 ID（如 gemini-4-neon + low → gemini-4-neon-low）。 */
function resolveAgyTargetModelId(selectedModel: string | null, effort: string | null): string | null {
  const base = selectedModel?.trim();
  if (!base) return null;
  if (/(?:^|-)(?:low|medium|high|xhigh|max)$/iu.test(base)) return base;
  const eff = effort?.trim().toLowerCase();
  if (eff && ["low", "medium", "high", "xhigh", "max"].includes(eff) && /^gemini-/iu.test(base)) {
    return `${base}-${eff}`;
  }
  return base;
}

/** 单个常驻 `agy acp` 子进程的 JSON-RPC 2.0 客户端封装。 */
class AgyAcpClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, PendingRpc>();
  private readonly sessions = new Map<string, AcpSessionEntry>();
  private nextId = 1;
  private lineBuf = "";
  private closed = false;
  private initPromise: Promise<void> | null = null;
  private updateListener: ((update: Record<string, unknown>) => void) | null = null;
  private lastErrorText = "";

  constructor(
    private readonly binaryPath: string,
    private readonly cwd: string,
    private readonly env: NodeJS.ProcessEnv,
    private readonly authMethod: AntigravityAuthMethod,
    private readonly extraArgs: string[],
    private readonly autoApprove: boolean,
  ) {
    const args = ["acp", ...(autoApprove ? ["--dangerously-skip-permissions"] : []), ...extraArgs];
    const useShell = process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(binaryPath);
    this.child = spawn(binaryPath, args, {
      cwd,
      env,
      windowsHide: true,
      shell: useShell,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child.stdout.setEncoding("utf8");
    this.child.stderr.setEncoding("utf8");
    this.child.stdout.on("data", (chunk: string) => this.handleStdout(chunk));
    this.child.stderr.on("data", (chunk: string) => {
      this.lastErrorText = (this.lastErrorText + chunk).slice(-800);
    });
    this.child.on("close", (code) => {
      this.closed = true;
      const err = new Error(this.lastErrorText.trim() || `Antigravity ACP 进程意外退出（退出码 ${String(code)}）`);
      for (const [, waiter] of this.pending) {
        if (waiter.timer) clearTimeout(waiter.timer);
        waiter.reject(err);
      }
      this.pending.clear();
    });
    this.child.on("error", (err) => {
      this.closed = true;
      for (const [, waiter] of this.pending) {
        if (waiter.timer) clearTimeout(waiter.timer);
        waiter.reject(err);
      }
      this.pending.clear();
    });
  }

  get isAlive(): boolean {
    return !this.closed && !this.child.killed && this.child.exitCode === null;
  }

  private handleStdout(chunk: string): void {
    this.lineBuf += chunk;
    const lines = this.lineBuf.split(/\r?\n/u);
    this.lineBuf = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let msg: JsonRpcResponse;
      try {
        msg = JSON.parse(trimmed) as JsonRpcResponse;
      } catch {
        continue;
      }
      if (msg.id !== undefined && msg.method && !this.pending.has(msg.id)) {
        this.handleServerRequest(msg.id, msg.method, msg.params ?? {});
        continue;
      }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const waiter = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (waiter.timer) clearTimeout(waiter.timer);
        if (msg.error) {
          waiter.reject(new Error(msg.error.message || `ACP 错误 (${String(msg.error.code ?? "")})`));
        } else {
          waiter.resolve(msg.result ?? {});
        }
        continue;
      }
      if (msg.method === "session/update" && msg.params) {
        const update = msg.params.update;
        if (update && typeof update === "object") {
          this.updateListener?.(update as Record<string, unknown>);
        }
      }
    }
  }

  private handleServerRequest(id: number, method: string, params: Record<string, unknown>): void {
    if (method === "session/request_permission") {
      const options = Array.isArray(params.options) ? (params.options as Array<{ optionId?: string; kind?: string }>) : [];
      const preferred = this.autoApprove
        ? (options.find((o) => o.kind === "allow_once" || o.kind === "allow_always") ?? options[0])
        : options.find((o) => o.kind === "reject_once");
      const result = preferred?.optionId
        ? { outcome: { outcome: "selected", optionId: preferred.optionId } }
        : { outcome: { outcome: "cancelled" } };
      this.writeJson({ jsonrpc: "2.0", id, result });
      return;
    }
    this.writeJson({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unsupported client method: ${method}` } });
  }

  private writeJson(payload: Record<string, unknown>): void {
    if (!this.isAlive) return;
    this.child.stdin.write(`${JSON.stringify(payload)}\n`, "utf8");
  }

  private request(method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<Record<string, unknown>> {
    if (!this.isAlive) return Promise.reject(new Error("Antigravity ACP 连接已关闭。"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const waiter: PendingRpc = { resolve, reject };
      if (timeoutMs && timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`Antigravity ACP 请求 ${method} 超时。`));
        }, timeoutMs);
      }
      this.pending.set(id, waiter);
      this.writeJson({ jsonrpc: "2.0", id, method, params });
    });
  }

  async ensureInitialized(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const init = await this.request(
        "initialize",
        { protocolVersion: 1, clientInfo: { name: "zed", version: "0.0.0" }, clientCapabilities: {} },
        INIT_TIMEOUT_MS,
      );
      if (this.authMethod !== "oauth-personal") {
        const methods = Array.isArray(init.authMethods)
          ? (init.authMethods as Array<{ id?: string }>).map((m) => m.id)
          : [];
        if (methods.includes(this.authMethod)) {
          await this.request("authenticate", { methodId: this.authMethod }, INIT_TIMEOUT_MS);
        }
      }
    })();
    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  async runTurn(input: ExternalBackendRunInput, options: AgyAcpTurnOptions): Promise<ExternalBackendRunResult> {
    await this.ensureInitialized();
    let entry = this.sessions.get(input.sessionId);
    if (!entry) {
      const created = await this.request("session/new", { cwd: options.cwd, mcpServers: [] }, INIT_TIMEOUT_MS);
      const acpSessionId = typeof created.sessionId === "string" ? created.sessionId : "";
      if (!acpSessionId) throw new Error("Antigravity ACP 未返回有效的 sessionId。");
      const modelsObj = created.models as { currentModelId?: string } | undefined;
      entry = { acpSessionId, currentModelId: modelsObj?.currentModelId ?? null };
      this.sessions.set(input.sessionId, entry);
    }

    const targetModelId = resolveAgyTargetModelId(options.selectedModel, options.reasoningEffort);
    if (targetModelId && targetModelId !== entry.currentModelId) {
      try {
        await this.request("session/set_model", { sessionId: entry.acpSessionId, modelId: targetModelId }, 10_000);
        entry.currentModelId = targetModelId;
      } catch {
        // 个别版本或自定义模型不支持 set_model 时继续沿用当前模型，不阻断对话
      }
    }

    const emit: (event: AgentRunEvent) => void = input.emit;
    let content = "";
    let seq = 0;
    const onAbort = () => {
      this.writeJson({ jsonrpc: "2.0", method: "session/cancel", params: { sessionId: entry.acpSessionId } });
    };
    input.signal?.addEventListener("abort", onAbort, { once: true });

    this.updateListener = (update) => {
      const kind = typeof update.sessionUpdate === "string" ? update.sessionUpdate : "";
      const block = update.content as { type?: string; text?: string } | undefined;
      const text = typeof block?.text === "string" ? block.text : "";
      if (!text) return;
      if (kind === "agent_message_chunk") {
        content += text;
        emit({ type: "delta", runId: input.runId, seq: ++seq, kind: "text", text });
      } else if (kind === "agent_thought_chunk") {
        emit({ type: "delta", runId: input.runId, seq: ++seq, kind: "reasoning", text });
      }
    };

    try {
      await this.request("session/prompt", {
        sessionId: entry.acpSessionId,
        prompt: [{ type: "text", text: input.userMessage }],
      });
    } finally {
      this.updateListener = null;
      input.signal?.removeEventListener("abort", onAbort);
    }

    return {
      content: content.trim() || "（Antigravity 未返回文本内容）",
      steps: [],
      model: entry.currentModelId ?? "Antigravity",
    };
  }

  close(): void {
    this.closed = true;
    try { this.child.kill(); } catch { /* ignore */ }
  }
}

interface PooledAgyEntry {
  client: AgyAcpClient;
  busy: boolean;
  timer: NodeJS.Timeout | null;
}

/** 常驻 `agy acp` 进程池：按工作目录、认证方式与权限模式复用长连接，空闲 5 分钟自动回收。 */
export class AgyAcpPool {
  private readonly pool = new Map<string, PooledAgyEntry>();

  private buildKey(options: AgyAcpTurnOptions, autoApprove: boolean): string {
    return JSON.stringify([options.binaryPath, options.cwd, options.authMethod, options.extraArgs, autoApprove]);
  }

  async runTurn(input: ExternalBackendRunInput, options: AgyAcpTurnOptions): Promise<ExternalBackendRunResult> {
    const autoApprove = input.permissionMode === "full";
    const key = this.buildKey(options, autoApprove);
    let pooled = this.pool.get(key);
    if (pooled && (!pooled.client.isAlive || pooled.busy)) {
      if (!pooled.client.isAlive) {
        if (pooled.timer) clearTimeout(pooled.timer);
        this.pool.delete(key);
      }
      pooled = undefined;
    }

    let ephemeral = false;
    if (!pooled) {
      const client = new AgyAcpClient(
        options.binaryPath,
        options.cwd,
        options.env,
        options.authMethod,
        options.extraArgs,
        autoApprove,
      );
      pooled = { client, busy: true, timer: null };
      if (!this.pool.has(key)) {
        this.pool.set(key, pooled);
      } else {
        ephemeral = true;
      }
    } else {
      if (pooled.timer) {
        clearTimeout(pooled.timer);
        pooled.timer = null;
      }
      pooled.busy = true;
    }

    try {
      return await pooled.client.runTurn(input, options);
    } catch (err) {
      if (!pooled.client.isAlive) {
        if (this.pool.get(key) === pooled) this.pool.delete(key);
      }
      throw err;
    } finally {
      pooled.busy = false;
      if (ephemeral || !pooled.client.isAlive) {
        pooled.client.close();
        if (this.pool.get(key) === pooled) this.pool.delete(key);
      } else {
        const entry = pooled;
        entry.timer = setTimeout(() => {
          if (!entry.busy && this.pool.get(key) === entry) {
            this.pool.delete(key);
            entry.client.close();
          }
        }, IDLE_TTL_MS);
        entry.timer.unref?.();
      }
    }
  }

  /** 当用户切换 Antigravity 登录方式或 Google 账户快照时清空常驻池，下次对话自动用新凭据重启。 */
  invalidateAll(): void {
    for (const [, entry] of this.pool) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.client.close();
    }
    this.pool.clear();
  }
}

export const agyAcpPool = new AgyAcpPool();
