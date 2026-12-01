// 验证自然语言经主 Agent 触发两个只读子任务并回收真实结果；使用受控模型与临时目录。
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Context } from "@deepseek-ai/cordis";
import { agentPlugin } from "@lfaa/agent";
import { llmPlugin } from "@lfaa/llm";
import { memoryPlugin } from "@lfaa/memory";
import { rulesPlugin } from "@lfaa/rules";
import { toolsPlugin } from "@lfaa/tools";
import { subagentPlugin } from "../src/index";

test("主 Agent 接收自然语言后并行派发并读取两个只读子任务", { timeout: 15000 }, async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-delegation-flow-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const ctx = new Context();
  let childrenStarted = 0;
  let releaseChildren = () => {};
  const bothStarted = new Promise<void>((resolve) => { releaseChildren = resolve; });
  const observedResults: string[] = [];
  await ctx.plugin(llmPlugin, { storeFilePath: path.join(dir, "llm.json"), adapter: async (profile, input) => {
    const names = (input.tools ?? []).map((tool) => tool.name);
    if (!names.includes("invoke_subagent")) {
      assert.equal(names.includes("write_file"), false);
      childrenStarted += 1;
      if (childrenStarted === 2) releaseChildren();
      await bothStarted;
      const prompt = [...input.messages].reverse().find((message) => message.role === "user")?.content ?? "";
      const result = prompt.includes("检查接口") ? "接口审查结果" : "测试审查结果";
      return { model: profile.model, provider: profile.kind, content: result, toolCalls: [], finishReason: "stop" };
    }
    const toolMessages = input.messages.filter((message) => message.role === "tool");
    const collected = toolMessages.find((message) => message.toolCallId === "collect");
    if (collected) {
      observedResults.push(collected.content);
      return { model: profile.model, provider: profile.kind, content: "已读取接口和测试的审查结果。", toolCalls: [], finishReason: "stop" };
    }
    const dispatched = toolMessages.filter((message) => message.toolCallId === "first" || message.toolCallId === "second");
    if (dispatched.length === 2) {
      const ids = dispatched.map((message) => (JSON.parse(message.content) as { subagentId: string }).subagentId);
      return { model: profile.model, provider: profile.kind, content: "", finishReason: "tool_calls", toolCalls: [
        { id: "collect", name: "list_subagents", argumentsJson: JSON.stringify({ waitForIds: ids }) },
      ] };
    }
    assert.ok(input.messages.some((message) => message.role === "user" && message.content.includes("独立检查接口和测试")));
    return { model: profile.model, provider: profile.kind, content: "", finishReason: "tool_calls", toolCalls: [
      { id: "first", name: "invoke_subagent", argumentsJson: JSON.stringify({ role: "接口审查", prompt: "检查接口", kind: "reviewer", wait: false }) },
      { id: "second", name: "invoke_subagent", argumentsJson: JSON.stringify({ role: "测试审查", prompt: "检查测试", kind: "reviewer", wait: false }) },
    ] };
  } });
  await ctx.plugin(rulesPlugin, { storeFilePath: path.join(dir, "rules.json") });
  await ctx.plugin(memoryPlugin, {
    sessionsDir: path.join(dir, "sessions"), memoryFilePath: path.join(dir, "memory.json"),
    dataRoot: path.join(dir, "data"), storageConfigFilePath: path.join(dir, "storage.json"),
  });
  await ctx.plugin(toolsPlugin);
  await ctx.plugin(agentPlugin, { smartTrustFilePath: path.join(dir, "trust.json") });
  const fiber = ctx.plugin(subagentPlugin);
  await fiber;
  try {
    const session = await ctx.memory.createSession({ projectId: "delegation-test" });
    const run = await ctx.agent.startRun({
      sessionId: session.id, userMessage: "请并行独立检查接口和测试，再汇总结果。", workspaceRoots: [dir], permissionMode: "ask",
    });
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("等待主 Agent 完成超时")), 10000);
      const off = ctx.agent.subscribeRun(run.runId, (event) => {
        if (event.type === "run_finished") { clearTimeout(timeout); off(); resolve(); }
      });
    });
    const savedSession = await ctx.memory.getSession(session.id);
    assert.equal(childrenStarted, 2, JSON.stringify(savedSession?.messages.at(-1)));
    assert.equal(observedResults.length, 1);
    const results = JSON.parse(observedResults[0]!) as Array<{ status: string; output: string }>;
    assert.deepEqual(new Set(results.map((item) => item.output)), new Set(["接口审查结果", "测试审查结果"]));
    assert.ok(results.every((item) => item.status === "done"));
    assert.match((await ctx.memory.getSession(session.id))?.messages.at(-1)?.content ?? "", /已读取接口和测试/u);
  } finally {
    await fiber.dispose();
  }
});
