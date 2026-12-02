// 智能体终端 Host 测试：覆盖可信工作区解析、禁用拦截、fork 身份和回收。
import assert from "node:assert/strict";
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import test from "node:test";
import type { TerminalService, TrustedTerminalProcessOptions } from "@lfaa/terminal";
import type { CliAgentsStore } from "../src/cli-agents/store";
import { createAgentTerminalHandler, terminalInvocation } from "../src/cli-agents/terminal-handler";

/** 通过真实 ApiHandler 形状发送请求并捕获响应。 */
async function call(handler: ReturnType<typeof createAgentTerminalHandler>, method: string, url: string, body?: unknown) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as IncomingMessage;
  req.method = method;
  req.url = url;
  let output = "";
  const res = { statusCode: 0, setHeader() {}, end(value: string) { output = value; } } as unknown as ServerResponse;
  assert.equal(await handler(req, res), true);
  return { status: res.statusCode, payload: JSON.parse(output) as Record<string, unknown> };
}

test("独立 Agent 终端按可信上下文启动、续接 fork、幂等关闭", async () => {
  const calls: TrustedTerminalProcessOptions[] = [];
  const killed: string[] = [];
  let enabled = true;
  const terminal = {
    openProcess: (options: TrustedTerminalProcessOptions) => { calls.push(options); },
    kill: (id: string) => { killed.push(id); },
  } as unknown as TerminalService;
  const snapshot = { id: "codex", name: "Codex", installed: true, binaryPath: "C:/tools/codex.exe", terminalCommand: "codex", extraArgs: "", selectedModel: null };
  const store = {
    resolveAgentExecution: async () => ({ snapshot: { ...snapshot, enabled }, envOverlay: { CODEX_HOME: "C:/isolated" }, activeAccount: { id: "account" } }),
  } as unknown as Pick<CliAgentsStore, "resolveAgentExecution">;
  const handler = createAgentTerminalHandler({
    getTerminal: () => terminal,
    store,
    resolveDirectory: async (projectId, worktreeId) => {
      assert.equal(projectId, "p1");
      assert.equal(worktreeId, "w1");
      return "C:/trusted";
    },
    getSession: async () => ({ projectId: "p1", worktree: { id: "w1" }, agentId: "cli:codex" }),
    threads: { get: async (session, account, cwd) => {
      assert.deepEqual([session, account, cwd], ["s1", "account", "C:/trusted"]);
      return "thread-id";
    } },
  });
  const response = await call(handler, "POST", "/api/agent-terminals", { agentId: "codex", projectId: "p1", worktreeId: "w1", sourceSessionId: "s1", cwd: "C:/ignored", command: "ignored" });
  assert.equal(response.status, 201);
  const id = response.payload.terminalId as string;
  assert.match(id, /^agent-cli:[a-f0-9-]{36}$/u);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.cwd, "C:/trusted");
  assert.equal(calls[0]?.command, "C:/tools/codex.exe");
  assert.deepEqual(calls[0]?.args, ["fork", "thread-id"]);
  assert.equal(calls[0]?.env?.CODEX_HOME, "C:/isolated");
  assert.deepEqual((await call(handler, "GET", "/api/agent-terminals/can-fork?sessionId=s1")).payload, { available: true });
  assert.equal((await call(handler, "DELETE", `/api/agent-terminals/${encodeURIComponent(id)}`)).status, 200);
  assert.equal((await call(handler, "DELETE", `/api/agent-terminals/${encodeURIComponent(id)}`)).status, 200);
  assert.deepEqual(killed, [id, id]);
  enabled = false;
  const disabled = await call(handler, "POST", "/api/agent-terminals", { agentId: "codex", projectId: "p1", worktreeId: "w1" });
  assert.equal(disabled.status, 400);
  assert.match(String(disabled.payload.error), /尚未启用/u);
  assert.deepEqual((await call(handler, "GET", "/api/agent-terminals/can-fork?sessionId=s1")).payload, { available: false });
  assert.equal(calls.length, 1);
});

test("来源工作区不符或 provider 线程缺失时拒绝 fork", async () => {
  let sessionProject = "other";
  const terminal = { openProcess: () => { throw new Error("不能执行"); }, kill() {} } as unknown as TerminalService;
  const store = {
    resolveAgentExecution: async () => ({ snapshot: { name: "Codex", installed: true, enabled: true, binaryPath: "codex", terminalCommand: "codex", extraArgs: "", selectedModel: null }, envOverlay: {}, activeAccount: null }),
  } as unknown as Pick<CliAgentsStore, "resolveAgentExecution">;
  const handler = createAgentTerminalHandler({
    getTerminal: () => terminal, store,
    resolveDirectory: async () => "C:/trusted",
    getSession: async () => ({ projectId: sessionProject, agentId: "cli:codex" }),
    threads: { get: async () => null },
  });
  const request = { agentId: "codex", projectId: "p1", sourceSessionId: "s1" };
  assert.match(String((await call(handler, "POST", "/api/agent-terminals", request)).payload.error), /不一致/u);
  sessionProject = "p1";
  assert.match(String((await call(handler, "POST", "/api/agent-terminals", request)).payload.error), /找不到/u);
  assert.deepEqual((await call(handler, "GET", "/api/agent-terminals/can-fork?sessionId=s1")).payload, { available: false });
});

test("Windows cmd 包装的每个参数均按 PowerShell 字面量处理", () => {
  const result = terminalInvocation("C:/tools/a'b.cmd", ["--value", "x'; Write-Host injected; '"], "win32");
  assert.equal(result.command, "powershell.exe");
  const encoded = result.args[result.args.length - 1]!;
  const script = Buffer.from(encoded, "base64").toString("utf16le");
  assert.equal(script, "& 'C:/tools/a''b.cmd' '--value' 'x''; Write-Host injected; '''; exit $LASTEXITCODE");
});
