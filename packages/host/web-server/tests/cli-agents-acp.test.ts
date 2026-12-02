// 通用 ACP 进程池、协议适配器注册表与自定义 CLI 代理注册单元测试。
// 关联：packages/host/web-server/src/cli-agents/adapters/acp-client-pool.ts；运行环境：Node 测试。
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { AgentRunEvent, ExternalBackendRunInput } from "@lfaa/agent";
import { AcpClientPool, type AcpSpawnProcess } from "../src/cli-agents/adapters/acp-client-pool";
import { createCliAgentAdapterRegistry } from "../src/cli-agents/adapters/registry";
import type { CliAgentSnapshot } from "../src/cli-agents/catalog";
import { CliAgentsStore } from "../src/cli-agents/store";

interface FakeAcpSpawnRecord {
  command: string;
  args: string[];
  received: Array<Record<string, unknown>>;
  killed: boolean;
}

/** 构造可编排的伪 ACP JSON-RPC 2.0 子进程，用于验证握手、流式推送、权限审批与取消。 */
function createFakeAcpSpawner(options?: {
  requestPermission?: boolean;
  delayPromptMs?: number;
}): { spawnProcess: AcpSpawnProcess; spawns: FakeAcpSpawnRecord[] } {
  const spawns: FakeAcpSpawnRecord[] = [];

  const spawnProcess: AcpSpawnProcess = (command, args) => {
    const emitter = new EventEmitter();
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const record: FakeAcpSpawnRecord = { command, args, received: [], killed: false };
    spawns.push(record);

    let lineBuf = "";
    const send = (payload: Record<string, unknown>) => {
      stdout.write(`${JSON.stringify(payload)}\n`);
    };

    let permissionWaiter: ((result: Record<string, unknown>) => void) | null = null;
    let promptId: number | null = null;

    stdin.setEncoding("utf8");
    stdin.on("data", (chunk: string) => {
      lineBuf += chunk;
      const lines = lineBuf.split(/\r?\n/u);
      lineBuf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line) as Record<string, unknown>;
        record.received.push(msg);

        if (msg.id !== undefined && !msg.method && permissionWaiter) {
          const resolvePerm = permissionWaiter;
          permissionWaiter = null;
          resolvePerm((msg.result as Record<string, unknown>) ?? {});
          continue;
        }

        const method = typeof msg.method === "string" ? msg.method : "";
        const id = typeof msg.id === "number" ? msg.id : undefined;

        if (method === "initialize" && id !== undefined) {
          send({ jsonrpc: "2.0", id, result: { protocolVersion: 1, authMethods: [] } });
        } else if (method === "session/new" && id !== undefined) {
          send({ jsonrpc: "2.0", id, result: { sessionId: "acp-sess-1", models: { currentModelId: "default-m" } } });
        } else if (method === "session/set_model" && id !== undefined) {
          send({ jsonrpc: "2.0", id, result: {} });
        } else if (method === "session/cancel" && promptId !== null) {
          const pid = promptId;
          promptId = null;
          send({ jsonrpc: "2.0", id: pid, result: { stopReason: "cancelled" } });
        } else if (method === "session/prompt" && id !== undefined) {
          promptId = id;
          const runPrompt = async () => {
            if (options?.requestPermission) {
              const permResult = await new Promise<Record<string, unknown>>((resolvePerm) => {
                permissionWaiter = resolvePerm;
                send({
                  jsonrpc: "2.0",
                  id: 900,
                  method: "session/request_permission",
                  params: {
                    options: [
                      { optionId: "allow-1", kind: "allow_once" },
                      { optionId: "reject-1", kind: "reject_once" },
                    ],
                  },
                });
              });
              record.received.push({ _permissionOutcome: permResult });
            }
            if (options?.delayPromptMs) {
              await new Promise((r) => setTimeout(r, options.delayPromptMs));
              if (promptId === null) return;
            }
            send({
              jsonrpc: "2.0",
              method: "session/update",
              params: {
                sessionId: "acp-sess-1",
                update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking..." } },
              },
            });
            send({
              jsonrpc: "2.0",
              method: "session/update",
              params: {
                sessionId: "acp-sess-1",
                update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hello ACP" } },
              },
            });
            if (promptId === id) {
              promptId = null;
              send({ jsonrpc: "2.0", id, result: { stopReason: "end_turn" } });
            }
          };
          void runPrompt();
        }
      }
    });

    const fakeChild = Object.assign(emitter, {
      stdin,
      stdout,
      stderr,
      killed: false,
      exitCode: null as number | null,
      kill() {
        record.killed = true;
        fakeChild.killed = true;
        fakeChild.exitCode = 0;
        emitter.emit("close", 0);
        return true;
      },
    });
    return fakeChild as unknown as ChildProcessWithoutNullStreams;
  };

  return { spawnProcess, spawns };
}

function createRunInput(overrides: Partial<ExternalBackendRunInput> = {}): {
  input: ExternalBackendRunInput;
  events: AgentRunEvent[];
} {
  const events: AgentRunEvent[] = [];
  const controller = new AbortController();
  const input: ExternalBackendRunInput = {
    runId: "run-1",
    sessionId: "sess-1",
    profileId: "cli:opencode",
    cwd: process.cwd(),
    userMessage: "hi",
    permissionMode: "full",
    signal: controller.signal,
    emit: (ev) => events.push(ev),
    requestApproval: async () => true,
    ...overrides,
  };
  return { input, events };
}

test("AcpClientPool 复用常驻进程、流式转发文本与思考并自动审批权限", async () => {
  const { spawnProcess, spawns } = createFakeAcpSpawner({ requestPermission: true });
  const pool = new AcpClientPool({ spawnProcess, idleTtlMs: 60_000 });

  const turn1 = createRunInput({ permissionMode: "full" });
  const res1 = await pool.runTurn(turn1.input, {
    agentId: "opencode",
    agentName: "OpenCode",
    binaryPath: "/usr/bin/opencode",
    acpArgs: ["acp"],
    cwd: "/repo",
    env: {},
    extraArgs: [],
    selectedModel: "claude-sonnet",
    reasoningEffort: null,
  });

  assert.equal(res1.content, "Hello ACP");
  assert.equal(res1.model, "claude-sonnet");
  assert.equal(spawns.length, 1);
  assert.deepEqual(spawns[0]!.args, ["acp"]);
  assert.ok(turn1.events.some((e) => e.type === "delta" && e.kind === "reasoning" && e.text === "thinking..."));
  assert.ok(turn1.events.some((e) => e.type === "delta" && e.kind === "text" && e.text === "Hello ACP"));
  const permOutcome = spawns[0]!.received.find((m) => "_permissionOutcome" in m)?._permissionOutcome as {
    outcome?: { optionId?: string };
  };
  assert.equal(permOutcome?.outcome?.optionId, "allow-1");

  // 同一会话第二轮应复用同一个 ACP 进程与 sessionId，不重新 initialize
  const turn2 = createRunInput({ runId: "run-2", permissionMode: "full" });
  await pool.runTurn(turn2.input, {
    agentId: "opencode",
    agentName: "OpenCode",
    binaryPath: "/usr/bin/opencode",
    acpArgs: ["acp"],
    cwd: "/repo",
    env: {},
    extraArgs: [],
    selectedModel: "claude-sonnet",
    reasoningEffort: null,
  });
  assert.equal(spawns.length, 1);
  assert.equal(spawns[0]!.received.filter((m) => m.method === "initialize").length, 1);
  assert.equal(spawns[0]!.received.filter((m) => m.method === "session/new").length, 1);

  pool.invalidateByAgent("opencode");
  assert.equal(spawns[0]!.killed, true);
});

test("createCliAgentAdapterRegistry 按协议路由 dsh（--profile acp）并拒绝 pty-only", async () => {
  const { spawnProcess, spawns } = createFakeAcpSpawner();
  const pool = new AcpClientPool({ spawnProcess, idleTtlMs: 60_000 });
  const registry = createCliAgentAdapterRegistry({
    acpPool: pool,
    runStreamJsonTurn: async () => ({ content: "stream", steps: [], model: "claude" }),
  });

  const dshSnapshot = {
    id: "dsh",
    name: "DeepSeek Harness",
    protocol: "acp",
    acpArgs: ["--profile", "acp"],
    selectedModel: null,
    selectedReasoningEffort: null,
  } as unknown as CliAgentSnapshot;

  const { input } = createRunInput({ profileId: "cli:dsh" });
  const res = await registry.acp.runTurn(input, {
    snapshot: dshSnapshot,
    binaryPath: "/usr/bin/dsh",
    cwd: "/repo",
    env: {},
    extraArgs: [],
    activeAccount: null,
  });

  assert.equal(res.content, "Hello ACP");
  assert.deepEqual(spawns[0]!.args, ["--profile", "acp"]);

  await assert.rejects(
    () => registry["pty-only"].runTurn(input, {
      snapshot: { ...dshSnapshot, id: "aider", name: "Aider", protocol: "pty-only" },
      binaryPath: "/usr/bin/aider",
      cwd: "/repo",
      env: {},
      extraArgs: [],
      activeAccount: null,
    }),
    /仅支持在集成终端/,
  );

  pool.invalidateAll();
});

test("CliAgentsStore 支持注册自定义 ACP/终端 CLI 代理、直接路径探测与移除", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lfaa-custom-cli-"));
  try {
    const fakeBin = join(dir, "my-acp-cli.cmd");
    await writeFile(fakeBin, "@echo off\r\necho my-acp 1.0.0\r\n", "utf8");
    const store = new CliAgentsStore({
      configPath: join(dir, "cli-agents.json"),
      accountsRoot: join(dir, "accounts"),
      runtimeRoot: join(dir, "runtime"),
    });

    const added = await store.addCustomAgent({
      name: "My ACP Agent",
      binary: fakeBin,
      protocol: "acp",
      acpArgs: ["--acp", "--stdio"],
    });
    const custom = added.agents.find((a) => a.id === "my-acp-agent");
    assert.ok(custom);
    assert.equal(custom.isCustom, true);
    assert.equal(custom.protocol, "acp");
    assert.equal(custom.supportsChat, true);
    assert.deepEqual(custom.acpArgs, ["--acp", "--stdio"]);
    assert.equal(custom.installed, true);
    assert.equal(custom.binaryPath, fakeBin);

    // 不允许与内置 ID 或已有自定义 ID 冲突
    await assert.rejects(() => store.addCustomAgent({ id: "codex", name: "Fake", binary: "codex" }), /已存在/);
    await assert.rejects(() => store.addCustomAgent({ name: "My ACP Agent", binary: fakeBin }), /已存在/);
    await assert.rejects(() => store.removeCustomAgent("codex"), /内置官方 CLI 代理不支持移除/);

    const afterRemove = await store.removeCustomAgent("my-acp-agent");
    assert.equal(afterRemove.agents.some((a) => a.id === "my-acp-agent"), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

import { PiRpcClientPool, type PiRpcSpawnProcess } from "../src/cli-agents/adapters/pi-rpc-client-pool";

test("PiRpcClientPool 按严格 LF 分帧收发 prompt、流式转发 text/thinking 并复用会话进程", async () => {
  const spawns: Array<{ args: string[]; sent: Array<Record<string, unknown>> }> = [];
  const spawnProcess: PiRpcSpawnProcess = (_cmd, args) => {
    const emitter = new EventEmitter();
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    const rec = { args, sent: [] as Array<Record<string, unknown>> };
    spawns.push(rec);

    let buf = "";
    stdin.setEncoding("utf8");
    stdin.on("data", (chunk: string) => {
      buf += chunk;
      let idx = buf.indexOf("\n");
      while (idx !== -1) {
        const line = buf.slice(0, idx).replace(/\r$/u, "");
        buf = buf.slice(idx + 1);
        if (line.trim()) {
          const msg = JSON.parse(line) as Record<string, unknown>;
          rec.sent.push(msg);
          if (msg.type === "prompt") {
            stdout.write(`${JSON.stringify({ id: msg.id, type: "response", command: "prompt", success: true })}\n`);
            stdout.write(`${JSON.stringify({ type: "message_update", assistantMessageEvent: { type: "thinking_delta", delta: "plan..." } })}\n`);
            stdout.write(`${JSON.stringify({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "Hi from Pi" } })}\n`);
            stdout.write(`${JSON.stringify({ type: "agent_end", willRetry: false })}\n`);
          }
        }
        idx = buf.indexOf("\n");
      }
    });

    const fakeChild = Object.assign(emitter, {
      stdin,
      stdout,
      stderr,
      killed: false,
      exitCode: null as number | null,
      kill() {
        fakeChild.killed = true;
        fakeChild.exitCode = 0;
        emitter.emit("close", 0);
        return true;
      },
    });
    return fakeChild as unknown as ChildProcessWithoutNullStreams;
  };

  const pool = new PiRpcClientPool({ spawnProcess, idleTtlMs: 60_000 });
  const t1 = createRunInput({ profileId: "cli:pi" });
  const res = await pool.runTurn(t1.input, {
    agentName: "Pi",
    binaryPath: "pi.cmd",
    cwd: "/repo",
    env: {},
    extraArgs: [],
    selectedModel: "claude-sonnet",
    reasoningEffort: "medium",
  });

  assert.equal(res.content, "Hi from Pi");
  assert.deepEqual(spawns[0]!.args, ["--mode", "rpc", "--model", "claude-sonnet", "--thinking", "medium"]);
  assert.ok(t1.events.some((e) => e.type === "delta" && e.kind === "reasoning" && e.text === "plan..."));
  assert.ok(t1.events.some((e) => e.type === "delta" && e.kind === "text" && e.text === "Hi from Pi"));

  // 同一会话第二轮复用进程
  const t2 = createRunInput({ runId: "run-2", profileId: "cli:pi" });
  await pool.runTurn(t2.input, {
    agentName: "Pi",
    binaryPath: "pi.cmd",
    cwd: "/repo",
    env: {},
    extraArgs: [],
    selectedModel: "claude-sonnet",
    reasoningEffort: "medium",
  });
  assert.equal(spawns.length, 1);
  pool.invalidateAll();
});
