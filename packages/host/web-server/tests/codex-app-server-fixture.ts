// 为 Codex app-server Host 测试提供可控 JSON-RPC 子进程与输入夹具。
// 关联：codex-app-server.test.ts；运行环境：Node Host 测试。
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { ExternalBackendRunInput } from "@lfaa/agent";
import type { CodexAppServerSpawn } from "../src/cli-agents/codex-app-server-client";

export type JsonObject = Record<string, unknown>;

export interface FakeAppServerOptions {
  approvalMethod?: "item/commandExecution/requestApproval" | "item/fileChange/requestApproval";
  serverRequestMethod?: string;
  waitForInterrupt?: boolean;
  threadId?: string;
  actualModel?: string;
}

/** 用内存 stdio 进程复现 app-server JSON-RPC 消息，不启动模型或修改工作区。 */
export class FakeAppServerProcess extends EventEmitter {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly stderr = new PassThrough();
  readonly received: JsonObject[] = [];
  readonly turnStarted: Promise<void>;
  private resolveTurnStarted: () => void = () => undefined;
  private inputBuffer = "";
  private turnId = "codex-turn-1";
  private approvalRequestId = 70;
  private approvalDecision = "";
  private closed = false;

  constructor(private readonly options: FakeAppServerOptions = {}) {
    super();
    this.turnStarted = new Promise((resolve) => { this.resolveTurnStarted = resolve; });
    this.stdin.on("data", (chunk: Buffer | string) => {
      this.inputBuffer += String(chunk);
      const lines = this.inputBuffer.split(/\r?\n/u);
      this.inputBuffer = lines.pop() ?? "";
      for (const line of lines) this.handleInput(line);
    });
    this.stdin.on("finish", () => setImmediate(() => this.close(0, null)));
  }

  kill(): boolean {
    this.close(0, "SIGTERM");
    return true;
  }

  private handleInput(line: string): void {
    if (!line.trim()) return;
    const message = JSON.parse(line) as JsonObject;
    this.received.push(message);
    const method = typeof message.method === "string" ? message.method : "";
    if (method === "initialize") {
      this.respond(message.id, { userAgent: "codex-cli-test" });
      return;
    }
    if (method === "thread/start" || method === "thread/resume") {
      const params = message.params as JsonObject | undefined;
      this.respond(message.id, {
        thread: { id: this.options.threadId ?? "codex-thread-1" },
        model: this.options.actualModel ?? params?.model ?? "gpt-6-luna",
        modelProvider: "openai",
      });
      return;
    }
    if (method === "turn/start") {
      this.resolveTurnStarted();
      this.respond(message.id, { turn: { id: this.turnId } });
      if (this.options.approvalMethod) {
        const params: JsonObject = this.options.approvalMethod === "item/commandExecution/requestApproval"
          ? { approvalId: "exec-approval-1", itemId: "exec-1", command: "pnpm test", cwd: "E:/lfaa" }
          : { itemId: "file-1", reason: "测试文件变更审批", fileChanges: { "src/example.ts": {} } };
        this.send({ id: this.approvalRequestId, method: this.options.approvalMethod, params });
      } else if (this.options.serverRequestMethod) {
        this.send({ id: this.approvalRequestId, method: this.options.serverRequestMethod, params: {} });
      } else if (!this.options.waitForInterrupt) {
        this.finishTurn();
      }
      return;
    }
    if (method === "turn/interrupt") {
      this.respond(message.id, {});
      this.finishTurn("interrupted");
      return;
    }
    if (message.id === this.approvalRequestId) {
      const result = message.result as { decision?: unknown } | undefined;
      this.approvalDecision = String(result?.decision ?? "");
      if (message.error || this.approvalDecision === "accept") this.finishTurn();
      else this.finishTurn("completed");
    }
  }

  private finishTurn(status = "completed"): void {
    if (status !== "interrupted" && (this.approvalDecision === "accept" || !this.options.approvalMethod)) {
      this.send({
        method: "item/agentMessage/delta",
        params: { threadId: this.options.threadId ?? "codex-thread-1", turnId: this.turnId, itemId: "message-1", delta: "Codex 测试完成" },
      });
      this.send({
        method: "item/started",
        params: { threadId: "codex-thread-1", turnId: this.turnId, item: { id: "exec-1", type: "commandExecution", command: "pnpm test", cwd: "E:/lfaa" } },
      });
      this.send({
        method: "item/completed",
        params: { threadId: "codex-thread-1", turnId: this.turnId, item: { id: "exec-1", type: "commandExecution", command: "pnpm test", exitCode: 0 } },
      });
    }
    this.send({
      method: "turn/completed",
      params: { threadId: "codex-thread-1", turn: { id: this.turnId, status } },
    });
  }

  private respond(id: unknown, result: JsonObject): void {
    this.send({ id, result });
  }

  private send(message: JsonObject): void {
    this.stdout.write(`${JSON.stringify(message)}\n`);
  }

  private close(code: number | null, signal: NodeJS.Signals | null): void {
    if (this.closed) return;
    this.closed = true;
    this.emit("close", code, signal);
  }
}

export function createInput(
  sessionId: string,
  signal: AbortSignal,
  events: unknown[],
  requestApproval: ExternalBackendRunInput["requestApproval"],
): ExternalBackendRunInput {
  return {
    runId: "codex-run-1",
    sessionId,
    profileId: "cli:codex",
    userMessage: "完成一个小任务",
    cwd: "E:/lfaa",
    permissionMode: "smart",
    reasoningEffort: "high",
    signal,
    emit: (event) => events.push(event),
    requestApproval,
  };
}

export function createSpawner(child: FakeAppServerProcess, calls: JsonObject[]): CodexAppServerSpawn {
  return (command, args, options) => {
    calls.push({ command, args, cwd: options.cwd, shell: options.shell });
    return child as unknown as ChildProcessWithoutNullStreams;
  };
}

export function getRequest(child: FakeAppServerProcess, method: string): JsonObject {
  const request = child.received.find((message) => message.method === method);
  assert.ok(request, `缺少 ${method} 请求`);
  return request;
}

