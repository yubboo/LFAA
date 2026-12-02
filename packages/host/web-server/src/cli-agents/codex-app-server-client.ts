// Codex app-server 的最小 JSON-RPC stdio 客户端：承接请求、通知及服务端审批请求。
// 关联：codex-session-runner.ts；运行环境：Node Host。
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

type JsonObject = Record<string, unknown>;
type RpcId = string | number;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

export interface CodexAppServerSpawnOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  shell: boolean;
}

export type CodexAppServerSpawn = (
  command: string,
  args: string[],
  options: CodexAppServerSpawnOptions,
) => ChildProcessWithoutNullStreams;

type NotificationHandler = (method: string, params: JsonObject) => void;
type ServerRequestHandler = (method: string, params: JsonObject) => Promise<unknown>;

const MAX_RPC_LINE_LENGTH = 16 * 1024 * 1024;
const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;

/** 为 Host runner 暴露小范围 JSON-RPC 接口，协议字段仍由本机 Codex app-server 定义。 */
export class CodexAppServerClient {
  private readonly pending = new Map<string, PendingRequest>();
  private readonly notificationHandlers = new Set<NotificationHandler>();
  private serverRequestHandler: ServerRequestHandler | null = null;
  private lineBuffer = "";
  private stderrTail = "";
  private nextId = 0;
  private closed = false;
  private failure: Error | null = null;
  /** 记录本常驻进程已激活的线程签名（threadId|model|sandbox），避免每轮重复 thread/resume 拖慢首字延迟。 */
  readonly loadedThreads = new Map<string, string>();
  private readonly exitListeners = new Set<(code: number | null, signal: NodeJS.Signals | null, error: Error | null) => void>();

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    private readonly requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  ) {
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => this.consumeStdout(chunk));
    child.stderr.on("data", (chunk: string) => this.consumeStderr(chunk));
    child.on("error", (error) => this.fail(error));
    child.on("close", (code, signal) => {
      this.closed = true;
      if (!this.failure && code !== 0) {
        const detail = this.stderrTail.trim();
        this.failure = new Error([`Codex app-server 退出，代码 ${String(code)}。`, detail].filter(Boolean).join("\n"));
      }
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timeout);
        pending.reject(this.failure ?? new Error("Codex app-server 已关闭。"));
      }
      this.pending.clear();
      for (const listener of this.exitListeners) listener(code, signal, this.failure);
      this.exitListeners.clear();
    });
  }

  static spawn(
    command: string,
    args: string[],
    options: CodexAppServerSpawnOptions,
    spawnProcess: CodexAppServerSpawn = (binary, argv, launchOptions) => spawn(binary, argv, {
      cwd: launchOptions.cwd,
      env: launchOptions.env,
      windowsHide: true,
      shell: launchOptions.shell,
      stdio: ["pipe", "pipe", "pipe"] as const,
    }),
  ): CodexAppServerClient {
    return new CodexAppServerClient(spawnProcess(command, args, options));
  }

  onNotification(handler: NotificationHandler): () => void {
    this.notificationHandlers.add(handler);
    return () => this.notificationHandlers.delete(handler);
  }

  setServerRequestHandler(handler: ServerRequestHandler): void {
    this.serverRequestHandler = handler;
  }

  onExit(handler: (code: number | null, signal: NodeJS.Signals | null, error: Error | null) => void): () => void {
    if (this.closed) {
      handler(null, null, this.failure);
      return () => undefined;
    }
    this.exitListeners.add(handler);
    return () => this.exitListeners.delete(handler);
  }

  request(method: string, params: JsonObject): Promise<unknown> {
    if (this.closed) return Promise.reject(this.failure ?? new Error("Codex app-server 已关闭。"));
    const id = ++this.nextId;
    const key = String(id);
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(key);
        reject(new Error(`Codex app-server 请求超时：${method}`));
      }, this.requestTimeoutMs);
      this.pending.set(key, { resolve, reject, timeout });
      this.write({ id, method, params }, (error) => {
        if (!error) return;
        const pending = this.pending.get(key);
        if (!pending) return;
        this.pending.delete(key);
        clearTimeout(pending.timeout);
        pending.reject(error);
      });
    });
  }

  notify(method: string, params?: JsonObject): void {
    this.write({ method, ...(params ? { params } : {}) });
  }

  async initialize(): Promise<void> {
    await this.request("initialize", {
      clientInfo: { name: "lfaa", title: "LFAA", version: "0.1.0" },
      capabilities: { experimentalApi: true, requestAttestation: false, requiredHumanApproval: true },
    });
    this.notify("initialized");
  }

  async shutdown(timeoutMs = 2_000): Promise<void> {
    if (this.closed) return;
    const exited = new Promise<void>((resolve) => this.onExit(() => resolve()));
    this.child.stdin.end();
    let timeout: NodeJS.Timeout | undefined;
    await Promise.race([exited, new Promise<void>((resolve) => { timeout = setTimeout(resolve, timeoutMs); })]);
    if (timeout) clearTimeout(timeout);
    if (!this.closed) this.child.kill();
  }

  private write(message: JsonObject, callback?: (error: Error | null) => void): void {
    if (this.closed) {
      callback?.(this.failure ?? new Error("Codex app-server 已关闭。"));
      return;
    }
    this.child.stdin.write(`${JSON.stringify(message)}\n`, "utf8", (error) => callback?.(error ?? null));
  }

  private consumeStdout(chunk: string): void {
    this.lineBuffer += chunk;
    if (this.lineBuffer.length > MAX_RPC_LINE_LENGTH) {
      this.fail(new Error("Codex app-server 响应行超过 16 MiB。"));
      this.child.kill();
      return;
    }
    const lines = this.lineBuffer.split(/\r?\n/u);
    this.lineBuffer = lines.pop() ?? "";
    for (const line of lines) this.consumeLine(line);
  }

  private consumeLine(line: string): void {
    if (!line.trim()) return;
    let message: JsonObject;
    try {
      const parsed: unknown = JSON.parse(line);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("非对象 JSON-RPC 消息");
      message = parsed as JsonObject;
    } catch (error) {
      this.fail(new Error(`Codex app-server 返回无效 JSON：${error instanceof Error ? error.message : String(error)}`));
      this.child.kill();
      return;
    }

    if (typeof message.method === "string") {
      const params = message.params && typeof message.params === "object" && !Array.isArray(message.params)
        ? message.params as JsonObject
        : {};
      if (message.id !== undefined) {
        void this.respondToServerRequest(message.id as RpcId, message.method, params);
        return;
      }
      for (const handler of this.notificationHandlers) handler(message.method, params);
      return;
    }

    if (message.id === undefined) return;
    const key = String(message.id);
    const pending = this.pending.get(key);
    if (!pending) return;
    this.pending.delete(key);
    clearTimeout(pending.timeout);
    if (message.error && typeof message.error === "object") {
      const rpcError = message.error as { code?: unknown; message?: unknown };
      pending.reject(new Error(`Codex app-server 错误 ${String(rpcError.code ?? "")}: ${String(rpcError.message ?? "未知错误")}`));
      return;
    }
    pending.resolve(message.result);
  }

  private async respondToServerRequest(id: RpcId, method: string, params: JsonObject): Promise<void> {
    try {
      if (!this.serverRequestHandler) throw new Error(`未处理 Codex 请求：${method}`);
      const result = await this.serverRequestHandler(method, params);
      this.write({ id, result });
    } catch (error) {
      this.write({ id, error: { code: -32601, message: error instanceof Error ? error.message : String(error) } });
    }
  }

  private consumeStderr(chunk: string): void {
    // 仅在进程异常退出时向当前用户返回短错误尾部，不把 CLI stderr 写进运行轨迹。
    this.stderrTail = `${this.stderrTail}${chunk}`.slice(-2_000);
  }

  private fail(error: Error): void {
    this.failure = error;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pending.clear();
  }
}
