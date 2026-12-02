// Pi（pi --mode rpc）常驻 JSONL 进程池：严格按 LF 分帧，支持多轮会话复用、文本/思考流式输出与中断取消。
// 关联：packages/host/web-server/src/cli-agents/adapters/registry.ts；运行环境：Node Host。
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { AgentRunEvent, ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";

const IDLE_TTL_MS = 5 * 60_000;

export type PiRpcSpawnProcess = (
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

export interface PiRpcTurnOptions {
  agentName: string;
  binaryPath: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  extraArgs: string[];
  selectedModel: string | null;
  reasoningEffort: string | null;
}

export interface PiRpcClientPoolOptions {
  spawnProcess?: PiRpcSpawnProcess;
  idleTtlMs?: number;
}

const defaultSpawnProcess: PiRpcSpawnProcess = (command, args, options) => spawn(command, args, options);

interface ActiveTurn {
  reqId: string;
  runId: string;
  emit: (event: AgentRunEvent) => void;
  content: string;
  seq: number;
  resolve: (result: ExternalBackendRunResult) => void;
  reject: (err: Error) => void;
}

/** 单个常驻 `pi --mode rpc` 子进程的 JSONL 客户端封装。 */
export class PiRpcClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private lineBuf = "";
  private closed = false;
  private nextId = 1;
  private activeTurn: ActiveTurn | null = null;
  private lastErrorText = "";

  constructor(
    private readonly agentName: string,
    binaryPath: string,
    cwd: string,
    env: NodeJS.ProcessEnv,
    extraArgs: string[],
    selectedModel: string | null,
    reasoningEffort: string | null,
    spawnProcess: PiRpcSpawnProcess,
  ) {
    const args = ["--mode", "rpc"];
    if (selectedModel?.trim() && !extraArgs.includes("--model")) {
      args.push("--model", selectedModel.trim());
    }
    if (reasoningEffort?.trim() && !extraArgs.includes("--thinking")) {
      args.push("--thinking", reasoningEffort.trim());
    }
    args.push(...extraArgs);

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
      if (this.activeTurn) {
        const turn = this.activeTurn;
        this.activeTurn = null;
        turn.reject(new Error(this.lastErrorText.trim() || `${this.agentName} RPC 进程意外退出（退出码 ${String(code)}）`));
      }
    });
    this.child.on("error", (err) => {
      this.closed = true;
      if (this.activeTurn) {
        const turn = this.activeTurn;
        this.activeTurn = null;
        turn.reject(err);
      }
    });
  }

  get isAlive(): boolean {
    return !this.closed && !this.child.killed && this.child.exitCode === null;
  }

  /** 按 Pi RPC 规范严格仅用 LF（\n）分帧，剥离可选尾部 \r，避免误拆 JSON 字符串中的 U+2028/U+2029。 */
  private handleStdout(chunk: string): void {
    this.lineBuf += chunk;
    let nlIndex = this.lineBuf.indexOf("\n");
    while (nlIndex !== -1) {
      let line = this.lineBuf.slice(0, nlIndex);
      this.lineBuf = this.lineBuf.slice(nlIndex + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (line.trim()) this.handleLine(line);
      nlIndex = this.lineBuf.indexOf("\n");
    }
  }

  private handleLine(line: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    const turn = this.activeTurn;
    if (!turn) return;

    const type = typeof msg.type === "string" ? msg.type : "";
    if (type === "response" && msg.id === turn.reqId && msg.success === false) {
      this.activeTurn = null;
      const errText = typeof msg.error === "string" && msg.error ? msg.error : `${this.agentName} RPC 请求被拒绝`;
      turn.reject(new Error(errText));
      return;
    }

    if (type === "message_update") {
      const ev = msg.assistantMessageEvent && typeof msg.assistantMessageEvent === "object"
        ? (msg.assistantMessageEvent as Record<string, unknown>)
        : null;
      const evType = typeof ev?.type === "string" ? ev.type : "";
      const delta = typeof ev?.delta === "string" ? ev.delta : "";
      if (!delta) return;
      if (evType === "text_delta") {
        turn.content += delta;
        turn.emit({ type: "delta", runId: turn.runId, seq: ++turn.seq, kind: "text", text: delta });
      } else if (evType === "thinking_delta") {
        turn.emit({ type: "delta", runId: turn.runId, seq: ++turn.seq, kind: "reasoning", text: delta });
      }
      return;
    }

    if (type === "agent_settled" || (type === "agent_end" && msg.willRetry !== true)) {
      this.activeTurn = null;
      turn.resolve({
        content: turn.content.trim() || `（${this.agentName} 未返回文本内容）`,
        steps: [],
        model: this.agentName,
      });
    }
  }

  private writeJson(payload: Record<string, unknown>): void {
    if (!this.isAlive) return;
    this.child.stdin.write(`${JSON.stringify(payload)}\n`, "utf8");
  }

  runTurn(input: ExternalBackendRunInput): Promise<ExternalBackendRunResult> {
    if (!this.isAlive) return Promise.reject(new Error(`${this.agentName} RPC 连接已关闭。`));
    const reqId = `req-${this.nextId++}`;
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        this.writeJson({ type: "abort" });
      };
      input.signal.addEventListener("abort", onAbort, { once: true });

      const finishResolve = (result: ExternalBackendRunResult) => {
        input.signal.removeEventListener("abort", onAbort);
        resolve(result);
      };
      const finishReject = (err: Error) => {
        input.signal.removeEventListener("abort", onAbort);
        reject(err);
      };

      this.activeTurn = {
        reqId,
        runId: input.runId,
        emit: input.emit,
        content: "",
        seq: 0,
        resolve: finishResolve,
        reject: finishReject,
      };
      this.writeJson({ id: reqId, type: "prompt", message: input.userMessage });
    });
  }

  close(): void {
    this.closed = true;
    try { this.child.kill(); } catch { /* ignore */ }
  }
}

interface PooledPiEntry {
  client: PiRpcClient;
  busy: boolean;
  timer: NodeJS.Timeout | null;
}

/** Pi RPC 常驻进程池：按会话、工作目录与模型参数复用进程，空闲 5 分钟自动回收。 */
export class PiRpcClientPool {
  private readonly pool = new Map<string, PooledPiEntry>();
  private readonly spawnProcess: PiRpcSpawnProcess;
  private readonly idleTtlMs: number;

  constructor(options: PiRpcClientPoolOptions = {}) {
    this.spawnProcess = options.spawnProcess ?? defaultSpawnProcess;
    this.idleTtlMs = options.idleTtlMs ?? IDLE_TTL_MS;
  }

  private buildKey(sessionId: string, options: PiRpcTurnOptions): string {
    return JSON.stringify([
      sessionId,
      options.binaryPath,
      options.cwd,
      options.selectedModel ?? "",
      options.reasoningEffort ?? "",
      options.extraArgs,
    ]);
  }

  async runTurn(input: ExternalBackendRunInput, options: PiRpcTurnOptions): Promise<ExternalBackendRunResult> {
    const key = this.buildKey(input.sessionId, options);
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
      const client = new PiRpcClient(
        options.agentName,
        options.binaryPath,
        options.cwd,
        options.env,
        options.extraArgs,
        options.selectedModel,
        options.reasoningEffort,
        this.spawnProcess,
      );
      if (this.pool.has(key)) {
        ephemeral = true;
        pooled = { client, busy: true, timer: null };
      } else {
        pooled = { client, busy: true, timer: null };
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
      return await pooled.client.runTurn(input);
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

  invalidateAll(): void {
    for (const [, entry] of this.pool) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.client.close();
    }
    this.pool.clear();
  }
}

export const sharedPiRpcClientPool = new PiRpcClientPool();
