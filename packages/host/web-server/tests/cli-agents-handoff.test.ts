// 跨 Agent 无损上下文交接（Handoff）单元测试：验证交接包装配、历史去重、Git 状态附加与首轮注入后不再重复注入。
// 关联：packages/host/web-server/src/cli-agents/handoff.ts；运行环境：Node 测试。
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import type { ExternalBackendRunInput } from "@lfaa/agent";
import type { ChatSessionRecord } from "@lfaa/memory";
import { AcpClientPool, type AcpSpawnProcess } from "../src/cli-agents/adapters/acp-client-pool";
import {
  buildCrossAgentHandoffPrompt,
  CrossAgentHandoffTracker,
  selectPriorMessages,
} from "../src/cli-agents/handoff";
import { createCliAgentBackendRunner } from "../src/cli-agents/runner";
import { CliAgentsStore } from "../src/cli-agents/store";

function createSampleSession(overrides: Partial<ChatSessionRecord> = {}): ChatSessionRecord {
  return {
    id: "sess-handoff-1",
    title: "重构登录流程",
    projectId: null,
    sectionId: null,
    pinned: false,
    archived: false,
    messageCount: 3,
    createdAt: 1000,
    updatedAt: 2000,
    contextSummary: "已完成 OAuth 回调路由设计，下一步补单测。",
    todos: [
      { id: "t1", content: "补充 OAuth 回调单元测试", status: "in_progress" },
      { id: "t2", content: "设计回调路由", status: "completed" },
    ],
    messages: [
      { id: "m1", role: "user", content: "帮我设计 OAuth 回调", status: "done", createdAt: 1001 },
      { id: "m2", role: "assistant", content: "已设计完成，入口位于 auth.ts。", model: "Claude Code", status: "done", createdAt: 1002 },
      { id: "m3", role: "user", content: "现在切给你补单测", status: "done", createdAt: 1003 },
    ],
    ...overrides,
  };
}

test("buildCrossAgentHandoffPrompt 装配会话摘要、未完成待办、历史对话与 Git 状态，并去重当前提问", async () => {
  const session = createSampleSession();
  const prior = selectPriorMessages(session.messages, "现在切给你补单测");
  assert.equal(prior.length, 2);

  const prompt = await buildCrossAgentHandoffPrompt({
    session,
    incomingAgentName: "OpenCode",
    currentUserMessage: "现在切给你补单测",
    cwd: process.cwd(),
    gitStatusProvider: async () => " M src/auth.ts\n?? tests/auth.test.ts",
  });

  assert.ok(prompt);
  assert.match(prompt, /<lfaa_agent_handoff>/u);
  assert.match(prompt, /OpenCode/u);
  assert.match(prompt, /已完成 OAuth 回调路由设计/u);
  assert.match(prompt, /补充 OAuth 回调单元测试/u);
  assert.doesNotMatch(prompt, /设计回调路由/u);
  assert.match(prompt, /Assistant \(Claude Code\): 已设计完成/u);
  assert.match(prompt, /M src\/auth\.ts/u);
  assert.ok(prompt.endsWith("现在切给你补单测"));
});

test("buildCrossAgentHandoffPrompt 在无历史助手消息时返回 null（新会话不注入）", async () => {
  const session = createSampleSession({
    messages: [{ id: "m1", role: "user", content: "你好", status: "done", createdAt: 1001 }],
  });
  const prompt = await buildCrossAgentHandoffPrompt({
    session,
    incomingAgentName: "Codex",
    currentUserMessage: "你好",
    cwd: process.cwd(),
    gitStatusProvider: async () => null,
  });
  assert.equal(prompt, null);
});

test("createCliAgentBackendRunner 仅在接棒首轮注入 Handoff，同一 Agent 第二轮不重复注入", async () => {
  const dir = await mkdtemp(join(tmpdir(), "lfaa-handoff-runner-"));
  const sentPrompts: string[] = [];

  const spawnProcess: AcpSpawnProcess = () => {
    const emitter = new EventEmitter();
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const stderr = new PassThrough();
    let lineBuf = "";
    const send = (payload: Record<string, unknown>) => stdout.write(`${JSON.stringify(payload)}\n`);

    stdin.setEncoding("utf8");
    stdin.on("data", (chunk: string) => {
      lineBuf += chunk;
      const lines = lineBuf.split(/\r?\n/u);
      lineBuf = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line) as Record<string, unknown>;
        const method = typeof msg.method === "string" ? msg.method : "";
        const id = typeof msg.id === "number" ? msg.id : undefined;
        if (method === "initialize" && id !== undefined) {
          send({ jsonrpc: "2.0", id, result: { protocolVersion: 1, authMethods: [] } });
        } else if (method === "session/new" && id !== undefined) {
          send({ jsonrpc: "2.0", id, result: { sessionId: "acp-s1", models: { currentModelId: "m1" } } });
        } else if (method === "session/prompt" && id !== undefined) {
          const promptBlocks = (msg.params as { prompt?: Array<{ text?: string }> })?.prompt ?? [];
          sentPrompts.push(promptBlocks[0]?.text ?? "");
          send({
            jsonrpc: "2.0",
            method: "session/update",
            params: { sessionId: "acp-s1", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "OK" } } },
          });
          send({ jsonrpc: "2.0", id, result: { stopReason: "end_turn" } });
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
        fakeChild.killed = true;
        fakeChild.exitCode = 0;
        emitter.emit("close", 0);
        return true;
      },
    });
    return fakeChild as unknown as ChildProcessWithoutNullStreams;
  };

  try {
    const fakeBin = join(dir, "custom-acp.cmd");
    await writeFile(fakeBin, "@echo off\r\necho custom-acp 1.0.0\r\n", "utf8");
    const store = new CliAgentsStore({
      configPath: join(dir, "cli-agents.json"),
      accountsRoot: join(dir, "accounts"),
      runtimeRoot: join(dir, "runtime"),
    });
    await store.addCustomAgent({ name: "Custom ACP", binary: fakeBin, protocol: "acp" });

    const acpPool = new AcpClientPool({ spawnProcess, idleTtlMs: 60_000 });
    const tracker = new CrossAgentHandoffTracker();
    const runner = createCliAgentBackendRunner(store, {
      acpPool,
      handoffTracker: tracker,
      getSession: async () => createSampleSession(),
      gitStatusProvider: async () => " M src/auth.ts",
    });

    const baseInput: ExternalBackendRunInput = {
      runId: "r1",
      sessionId: "sess-handoff-1",
      profileId: "cli:custom-acp",
      cwd: dir,
      userMessage: "现在切给你补单测",
      permissionMode: "full",
      signal: new AbortController().signal,
      emit: () => undefined,
      requestApproval: async () => true,
    };

    await runner(baseInput);
    await runner({ ...baseInput, runId: "r2", userMessage: "再顺便跑一下 lint" });

    assert.equal(sentPrompts.length, 2);
    assert.match(sentPrompts[0]!, /<lfaa_agent_handoff>/u);
    assert.equal(sentPrompts[1], "再顺便跑一下 lint");

    acpPool.invalidateAll();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
