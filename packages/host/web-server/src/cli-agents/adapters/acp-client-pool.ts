// 通用 ACP（Agent Client Protocol）常驻 JSON-RPC 2.0 进程池：统一承接 Antigravity、OpenCode、Goose、DSH 及用户自定义 ACP 代理。
// 关联：packages/host/web-server/src/cli-agents/adapters/registry.ts；运行环境：Node Host。
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { AgentRunEvent, ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";

const IDLE_TTL_MS = 5 * 60_000;
const INIT_TIMEOUT_MS = 20_000;

interface JsonRpcMessage {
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

export type AcpSpawnProcess = (
  command: string,
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    windowsHide: boolean;
    shell: boolean;
    stdio: ["pipe", "pipe", "pipe"];
  },
) => ChildProcessWithoutNullStreams;

export interface AcpTurnOptions {
  agentId: string;
  agentName: string;
  binaryPath: string;
  acpArgs: string[];
  autoApproveArgs?: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  extraArgs: string[];
  /** 可选认证方式（如 agy 的 oauth-business / gemini-api-key）；为空或 "oauth-personal" 时跳过显式 authenticate。 */
  authMethod?: string | null;
  selectedModel: string | null;
  reasoningEffort: string | null;
  /** 可选自定义模型 ID 映射函数（如 agy 将推理强度拼接为模型后缀）。 */
  resolveModelId?: (selectedModel: string | null, reasoningEffort: string | null) => string | null;
}

export interface AcpClientPoolOptions {
  spawnProcess?: AcpSpawnProcess;
  idleTtlMs?: number;
  initTimeoutMs?: number;
}

const defaultSpawnProcess: AcpSpawnProcess = (command, args, options) => spawn(command, args, options);

/** 单个常驻 ACP 子进程的 JSON-RPC 2.0 客户端封装。 */
export class AcpClient {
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
    private readonly agentName: string,
    binaryPath: string,
    acpArgs: string[],
    autoApproveArgs: string[],
    cwd: string,
    env: NodeJS.ProcessEnv,
    private readonly authMethod: string | null,
    extraArgs: string[],
    private readonly autoApprove: boolean,
    private readonly initTimeoutMs: number,
    spawnProcess: AcpSpawnProcess,
  ) {
    const args = [...acpArgs, ...(autoApprove ? autoApproveArgs : []), ...extraArgs];
    const useShell = process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(binaryPath);
    this.child = spawnProcess(binaryPath, args, {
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
      const err = new Error(this.lastErrorText.trim() || `${this.agentName} ACP 进程意外退出（退出码 ${String(code)}）`);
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
      let msg: JsonRpcMessage;
      try {
        msg = JSON.parse(trimmed) as JsonRpcMessage;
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
          waiter.reject(new Error(msg.error.message || `${this.agentName} ACP 错误 (${String(msg.error.code ?? "")})`));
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
        : options.find((o) => o.kind === "reject_once" || o.kind === "reject_always");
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
    if (!this.isAlive) return Promise.reject(new Error(`${this.agentName} ACP 连接已关闭。`));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const waiter: PendingRpc = { resolve, reject };
      if (timeoutMs && timeoutMs > 0) {
        waiter.timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`${this.agentName} ACP 请求 ${method} 超时。`));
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
        { protocolVersion: 1, clientInfo: { name: "lfaa", version: "0.1.0" }, clientCapabilities: {} },
        this.initTimeoutMs,
      );
      if (this.authMethod && this.authMethod !== "oauth-personal") {
        const methods = Array.isArray(init.authMethods)
          ? (init.authMethods as Array<{ id?: string }>).map((m) => m.id)
          : [];
        if (methods.includes(this.authMethod)) {
          await this.request("authenticate", { methodId: this.authMethod }, this.initTimeoutMs);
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

  async runTurn(input: ExternalBackendRunInput, options: AcpTurnOptions): Promise<ExternalBackendRunResult> {
    await this.ensureInitialized();
    let entry = this.sessions.get(input.sessionId);
    if (!entry) {
      const created = await this.request("session/new", { cwd: options.cwd, mcpServers: [] }, this.initTimeoutMs);
      const acpSessionId = typeof created.sessionId === "string" ? created.sessionId : "";
      if (!acpSessionId) throw new Error(`${this.agentName} ACP 未返回有效的 sessionId。`);
      const modelsObj = created.models as { currentModelId?: string } | undefined;
      entry = { acpSessionId, currentModelId: modelsObj?.currentModelId ?? null };
      this.sessions.set(input.sessionId, entry);
    }

    const targetModelId = options.resolveModelId
      ? options.resolveModelId(options.selectedModel, options.reasoningEffort)
      : (options.selectedModel?.trim() || null);
    if (targetModelId && targetModelId !== entry.currentModelId) {
      try {
        await this.request("session/set_model", { sessionId: entry.acpSessionId, modelId: targetModelId }, 10_000);
        entry.currentModelId = targetModelId;
      } catch {
        // 个别 ACP 实现不支持 session/set_model 时继续沿用默认模型，不阻断对话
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
      content: content.trim() || `（${this.agentName} 未返回文本内容）`,
      steps: [],
      model: entry.currentModelId ?? this.agentName,
    };
  }

  close(): void {
    this.closed = true;
    try { this.child.kill(); } catch { /* ignore */ }
  }
}

interface PooledAcpEntry {
  agentId: string;
  client: AcpClient;
  busy: boolean;
  timer: NodeJS.Timeout | null;
}

/** 通用 ACP 常驻进程池：按代理、工作目录、启动参数与权限模式复用长连接，空闲自动回收。 */
export class AcpClientPool {
  private readonly pool = new Map<string, PooledAcpEntry>();
  private readonly spawnProcess: AcpSpawnProcess;
  private readonly idleTtlMs: number;
  private readonly initTimeoutMs: number;

  constructor(options: AcpClientPoolOptions = {}) {
    this.spawnProcess = options.spawnProcess ?? defaultSpawnProcess;
    this.idleTtlMs = options.idleTtlMs ?? IDLE_TTL_MS;
    this.initTimeoutMs = options.initTimeoutMs ?? INIT_TIMEOUT_MS;
  }

  private buildKey(options: AcpTurnOptions, autoApprove: boolean): string {
    return JSON.stringify([
      options.agentId,
      options.binaryPath,
      options.acpArgs,
      options.cwd,
      options.authMethod ?? "",
      options.extraArgs,
      autoApprove,
    ]);
  }

  async runTurn(input: ExternalBackendRunInput, options: AcpTurnOptions): Promise<ExternalBackendRunResult> {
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
      const client = new AcpClient(
        options.agentName,
        options.binaryPath,
        options.acpArgs,
        options.autoApproveArgs ?? [],
        options.cwd,
        options.env,
        options.authMethod ?? null,
        options.extraArgs,
        autoApprove,
        this.initTimeoutMs,
        this.spawnProcess,
      );
      if (this.pool.has(key)) {
        ephemeral = true;
        pooled = { agentId: options.agentId, client, busy: true, timer: null };
      } else {
        pooled = { agentId: options.agentId, client, busy: true, timer: null };
        this.pool.set(key, pooled);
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
      if (!ephemeral && this.pool.get(key) === pooled) {
        if (pooled.timer) clearTimeout(pooled.timer);
        this.pool.delete(key);
      }
      pooled.client.close();
      throw err;
    } finally {
      pooled.busy = false;
      if (ephemeral) {
        pooled.client.close();
      } else if (this.pool.get(key) === pooled && pooled.client.isAlive) {
        pooled.timer = setTimeout(() => {
          const cur = this.pool.get(key);
          if (cur === pooled && !cur.busy) {
            this.pool.delete(key);
            cur.client.close();
          }
        }, this.idleTtlMs);
        pooled.timer.unref?.();
      }
    }
  }

  /** 清理指定代理的全部常驻 ACP 连接（如账号切换或移除自定义代理时调用）。 */
  invalidateByAgent(agentId: string): void {
    for (const [key, entry] of this.pool) {
      if (entry.agentId !== agentId) continue;
      if (entry.timer) clearTimeout(entry.timer);
      entry.client.close();
      this.pool.delete(key);
    }
  }

  /** 主动清理全部常驻 ACP 连接。 */
  invalidateAll(): void {
    for (const [, entry] of this.pool) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.client.close();
    }
    this.pool.clear();
  }
}

export const sharedAcpClientPool = new AcpClientPool();
