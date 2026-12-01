// 验证外部 CLI runner 接入当前推理强度与 AgentService 会话审批事件。
// 关联：src/run/run-begin.ts、src/run/run-approval.ts；运行环境：Node 测试。
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Context } from "@deepseek-ai/cordis";
import { llmPlugin } from "@lfaa/llm";
import { memoryPlugin } from "@lfaa/memory";
import { rulesPlugin } from "@lfaa/rules";
import { toolsPlugin } from "@lfaa/tools";
import { agentPlugin } from "../src/index";

test("外部 CLI 审批复用 AgentService 并转发推理强度", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-external-cli-"));
  const ctx = new Context();
  await ctx.plugin(llmPlugin, {
    storeFilePath: path.join(root, "llm.json"),
    adapter: async () => ({ model: "mock", provider: "openai-compatible", content: "", toolCalls: [], finishReason: "stop" }),
  });
  await ctx.plugin(rulesPlugin, { storeFilePath: path.join(root, "rules.json") });
  await ctx.plugin(memoryPlugin, {
    sessionsDir: path.join(root, "sessions"),
    memoryFilePath: path.join(root, "memory.json"),
  });
  await ctx.plugin(toolsPlugin);
  await ctx.plugin(agentPlugin, { smartTrustFilePath: path.join(root, "trust.json") });

  try {
    const session = await ctx.memory.createSession({ title: "外部 CLI 审批测试" });
    const resolved: boolean[] = [];
    ctx.agent.setExternalBackendRunner(async (input) => {
      assert.equal(input.profileId, "cli:codex");
      assert.equal(input.permissionMode, "ask");
      assert.equal(input.reasoningEffort, "high");
      const approval = await input.requestApproval({
        approvalId: "codex-approval-1",
        toolName: "run_command",
        permissionLevel: "exec",
        argsPreview: "pwd",
        permissionMode: input.permissionMode,
      });
      resolved.push(approval === true);
      return { content: "Codex 只读核查完成。", steps: [], model: "Codex" };
    });

    const started = await ctx.agent.startRun({
      sessionId: session.id,
      userMessage: "请等待命令审批。",
      profileId: "cli:codex",
      permissionMode: "ask",
      reasoningEffort: "high",
      workspaceRoots: [root],
    });
    const events: string[] = [];
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("外部 CLI 审批测试超时。")), 5000);
      const unsubscribe = ctx.agent.subscribeRun(started.runId, (event) => {
        events.push(event.type);
        if (event.type === "approval_required") {
          assert.equal(event.toolName, "run_command");
          assert.equal(ctx.agent.resolveApproval(started.runId, event.approvalId, true), true);
        }
        if (event.type === "run_finished") {
          clearTimeout(timeout);
          unsubscribe();
          resolve();
        }
      });
    });

    assert.deepEqual(resolved, [true]);
    assert.ok(events.includes("approval_required"));
    assert.ok(events.includes("approval_resolved"));
    assert.equal((await ctx.memory.getSession(session.id))?.messages.at(-1)?.content, "Codex 只读核查完成。");
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("外部执行器取消后正常返回时，运行仍须保存为已中止", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-external-abort-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ctx = new Context();
  await ctx.plugin(llmPlugin, { storeFilePath: path.join(root, "llm.json"), adapter: async () => ({ model: "mock", provider: "openai-compatible", content: "", toolCalls: [], finishReason: "stop" }) });
  await ctx.plugin(rulesPlugin, { storeFilePath: path.join(root, "rules.json") });
  await ctx.plugin(memoryPlugin, { sessionsDir: path.join(root, "sessions"), dataRoot: path.join(root, "data"), storageConfigFilePath: path.join(root, "storage.json") });
  await ctx.plugin(toolsPlugin);
  await ctx.plugin(agentPlugin, { smartTrustFilePath: path.join(root, "trust.json") });
  const session = await ctx.memory.createSession();
  let runnerStarted = () => {};
  const runnerReady = new Promise<void>((resolve) => { runnerStarted = resolve; });
  ctx.agent.setExternalBackendRunner(async ({ signal }) => {
    runnerStarted();
    if (!signal.aborted) await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    return { content: "部分结果", steps: [] };
  });
  const started = await ctx.agent.startRun({ sessionId: session.id, userMessage: "检查", profileId: "cli:codex", workspaceRoots: [root] });
  const finished = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("等待中止超时")), 5000);
    const off = ctx.agent.subscribeRun(started.runId, (event) => {
      if (event.type === "run_finished") { clearTimeout(timer); off(); resolve(event.status); }
    });
  });
  await runnerReady;
  assert.equal(ctx.agent.abortRun(started.runId), true);
  assert.equal(await finished, "aborted");
  assert.equal((await ctx.memory.getSession(session.id))?.messages.at(-1)?.status, "aborted");
});

test("指定 CLI 但执行器不可用时明确失败，不回退内建模型", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-external-missing-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ctx = new Context();
  let modelCalls = 0;
  await ctx.plugin(llmPlugin, { storeFilePath: path.join(root, "llm.json"), adapter: async () => {
    modelCalls += 1;
    return { model: "mock", provider: "openai-compatible", content: "错误回退", toolCalls: [], finishReason: "stop" };
  } });
  await ctx.plugin(rulesPlugin, { storeFilePath: path.join(root, "rules.json") });
  await ctx.plugin(memoryPlugin, { sessionsDir: path.join(root, "sessions"), dataRoot: path.join(root, "data"), storageConfigFilePath: path.join(root, "storage.json") });
  await ctx.plugin(toolsPlugin);
  await ctx.plugin(agentPlugin, { smartTrustFilePath: path.join(root, "trust.json") });
  const session = await ctx.memory.createSession();
  const started = await ctx.agent.startRun({ sessionId: session.id, userMessage: "检查", profileId: "cli:codex", workspaceRoots: [root] });
  const status = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("等待运行结束超时")), 5000);
    const off = ctx.agent.subscribeRun(started.runId, (event) => {
      if (event.type === "run_finished") { clearTimeout(timer); off(); resolve(event.status); }
    });
  });
  assert.equal(status, "error");
  assert.equal(modelCalls, 0);
  assert.match((await ctx.memory.getSession(session.id))?.messages.at(-1)?.content ?? "", /外部 CLI 执行器不可用/u);
});

test("项目外旧 CLI 会话未配置工作根时保留原进程目录", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-external-legacy-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const ctx = new Context();
  await ctx.plugin(llmPlugin, { storeFilePath: path.join(root, "llm.json"), adapter: async () => ({ model: "mock", provider: "openai-compatible", content: "", toolCalls: [], finishReason: "stop" }) });
  await ctx.plugin(rulesPlugin, { storeFilePath: path.join(root, "rules.json") });
  await ctx.plugin(memoryPlugin, { sessionsDir: path.join(root, "sessions"), dataRoot: path.join(root, "data"), storageConfigFilePath: path.join(root, "storage.json") });
  await ctx.plugin(toolsPlugin);
  await ctx.plugin(agentPlugin, { smartTrustFilePath: path.join(root, "trust.json") });
  let cwd = "";
  ctx.agent.setExternalBackendRunner(async (input) => { cwd = input.cwd; return { content: "已完成", steps: [] }; });
  const session = await ctx.memory.createSession();
  const started = await ctx.agent.startRun({ sessionId: session.id, userMessage: "检查", profileId: "cli:codex", workspaceRoots: [] });
  const status = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("等待运行结束超时")), 5000);
    const off = ctx.agent.subscribeRun(started.runId, (event) => {
      if (event.type === "run_finished") { clearTimeout(timer); off(); resolve(event.status); }
    });
  });
  assert.equal(status, "done");
  assert.equal(cwd, process.cwd());
});
