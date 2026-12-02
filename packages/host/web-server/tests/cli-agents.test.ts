// 验证官方 CLI 代理配置存储、本地隔离账户环境变量注入与 Claude 流式 JSON 解析。
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CliAgentsStore } from "../src/cli-agents/store";
import { parseAgyModelsOutput, parseCodexModelListResult } from "../src/cli-agents/models";
import { extractClaudeJsonLine, splitExtraArgs } from "../src/cli-agents/runner";
import { createCliAgentsHandler } from "../src/handlers/handlers-cli-agents";

describe("CLI agents store & streaming parsers", () => {
  it("inherits the global mode, preserves overrides and never opens terminal-only agents as chat", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-cli-mode-"));
    try {
      const configPath = join(tempRoot, "cli-agents.json");
      // 旧数据无法区分自动默认和显式选择，按保存值保留。
      await writeFile(configPath, JSON.stringify({ version: 1, defaultOpenMode: "terminal", agents: {
        codex: { enabled: true, openMode: "chat", extraArgs: "", activeAccountId: null, accounts: [] },
      } }));
      const store = new CliAgentsStore({ configPath });
      let overview = await store.getOverview();
      assert.equal(overview.agents.find((agent) => agent.id === "codex")?.openModePreference, "chat");
      assert.equal(overview.agents.find((agent) => agent.id === "codex")?.openMode, "chat");
      assert.equal(overview.agents.find((agent) => agent.id === "claude")?.openModePreference, "inherit");
      assert.equal(overview.agents.find((agent) => agent.id === "claude")?.openMode, "terminal");

      overview = await store.updateAgent("codex", { openMode: "inherit" });
      assert.equal(overview.agents.find((agent) => agent.id === "codex")?.openMode, "terminal");
      overview = await store.updateGlobal({ defaultOpenMode: "chat" });
      assert.equal(overview.agents.find((agent) => agent.id === "codex")?.openMode, "chat");
      assert.equal(overview.agents.find((agent) => agent.id === "opencode")?.openMode, "chat");
      assert.equal(overview.agents.find((agent) => agent.id === "aider")?.openMode, "terminal");

      overview = await store.updateAgent("codex", { openMode: "terminal" });
      assert.equal(overview.agents.find((agent) => agent.id === "codex")?.openModePreference, "terminal");
      assert.equal((await new CliAgentsStore({ configPath }).getOverview()).agents.find((agent) => agent.id === "codex")?.openMode, "terminal");

      // 设置页通过 HTTP 清除单项覆盖后，必须重新继承全局值。
      const request = {
        method: "PATCH", url: "/api/cli-agents/codex",
        async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ openMode: "inherit" })); },
      } as unknown as IncomingMessage;
      let responseBody = "";
      const response = {
        statusCode: 200, setHeader() {}, end(body: string) { responseBody = body; },
      } as unknown as ServerResponse;
      assert.equal(await createCliAgentsHandler(store)(request, response), true);
      assert.equal(response.statusCode, 200);
      const result = JSON.parse(responseBody) as { agents: { id: string; openMode: string; openModePreference: string }[] };
      assert.equal(result.agents.find((agent) => agent.id === "codex")?.openModePreference, "inherit");
      assert.equal(result.agents.find((agent) => agent.id === "codex")?.openMode, "chat");

      // 全局切换带 applyToAll 时，一键清除各代理单独覆盖并全部统一为目标模式。
      await store.updateAgent("claude", { openMode: "chat" });
      await store.updateAgent("codex", { openMode: "chat" });
      const applyAllReq = {
        method: "PATCH", url: "/api/cli-agents/settings",
        async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ defaultOpenMode: "terminal", applyToAll: true })); },
      } as unknown as IncomingMessage;
      let applyAllBody = "";
      const applyAllRes = {
        statusCode: 200, setHeader() {}, end(body: string) { applyAllBody = body; },
      } as unknown as ServerResponse;
      assert.equal(await createCliAgentsHandler(store)(applyAllReq, applyAllRes), true);
      const applied = JSON.parse(applyAllBody) as { defaultOpenMode: string; agents: { id: string; openMode: string; openModePreference: string }[] };
      assert.equal(applied.defaultOpenMode, "terminal");
      assert.equal(applied.agents.find((agent) => agent.id === "claude")?.openModePreference, "inherit");
      assert.equal(applied.agents.find((agent) => agent.id === "claude")?.openMode, "terminal");
      assert.equal(applied.agents.find((agent) => agent.id === "codex")?.openModePreference, "inherit");
      assert.equal(applied.agents.find((agent) => agent.id === "codex")?.openMode, "terminal");

      // 设置与清除默认代理 defaultAgentId。
      const setDefault = await store.updateGlobal({ defaultAgentId: "claude" });
      assert.equal(setDefault.defaultAgentId, "claude");
      assert.equal((await new CliAgentsStore({ configPath }).getOverview()).defaultAgentId, "claude");
      const clearedDefault = await store.updateGlobal({ defaultAgentId: null });
      assert.equal(clearedDefault.defaultAgentId, null);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("persists agent settings and isolates local account homes with env overlays", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-cli-agents-"));
    try {
      const store = new CliAgentsStore({
        configPath: join(tempRoot, "cli-agents.json"),
        accountsRoot: join(tempRoot, "cli-accounts"),
      });

      const initial = await store.getOverview();
      assert.ok(initial.agents.some((a) => a.id === "codex" && a.accountEnvVar === "CODEX_HOME"));
      assert.ok(initial.agents.some((a) => a.id === "claude" && a.accountEnvVar === "CLAUDE_CONFIG_DIR"));
      assert.ok(initial.agents.some((a) => a.id === "agy"));

      const enabled = await store.updateAgent("codex", {
        enabled: true,
        extraArgs: "--model o3",
        selectedModel: "gpt-6.2-sol",
        selectedReasoningEffort: "ultra",
        selectedServiceTier: "priority",
      });
      const codexAfterEnable = enabled.agents.find((a) => a.id === "codex");
      assert.equal(codexAfterEnable?.enabled, true);
      assert.equal(codexAfterEnable?.extraArgs, "--model o3");
      assert.equal(codexAfterEnable?.selectedModel, "gpt-6.2-sol");
      assert.equal(codexAfterEnable?.selectedReasoningEffort, "ultra");
      assert.equal(codexAfterEnable?.selectedServiceTier, "priority");

      // 默认复用系统登录时，不注入 CODEX_HOME 覆盖。
      const sysExec = await store.resolveAgentExecution("codex");
      assert.deepEqual(sysExec.envOverlay, {});
      assert.equal(sysExec.activeAccount, null);

      // 添加隔离账户后自动创建独立目录并注入 CODEX_HOME。
      const { account } = await store.addAccount("codex", "工作号");
      assert.ok(existsSync(account.homeDir));
      const accExec = await store.resolveAgentExecution("codex");
      assert.equal(accExec.envOverlay.CODEX_HOME, account.homeDir);
      assert.equal(accExec.activeAccount?.label, "工作号");

      // 删除隔离账户后清理目录并自动回退系统默认。
      const afterRemove = await store.removeAccount("codex", account.id);
      assert.equal(existsSync(account.homeDir), false);
      assert.equal(afterRemove.agents.find((a) => a.id === "codex")?.activeAccountId, null);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("parses Claude stream-json deltas cleanly", () => {
    assert.deepEqual(splitExtraArgs('--model "gpt-5" --fast'), ["--model", "gpt-5", "--fast"]);

    assert.deepEqual(
      extractClaudeJsonLine(JSON.stringify({
        type: "stream_event",
        event: { delta: { type: "text_delta", text: "Hello" } },
      })),
      { delta: "Hello" },
    );
    assert.deepEqual(
      extractClaudeJsonLine(JSON.stringify({ type: "result", is_error: true, result: "auth required" })),
      { error: "auth required" },
    );
  });

  it("parses Codex app-server model/list and agy models outputs", () => {
    const codexModels = parseCodexModelListResult({
      data: [
        {
          id: "gpt-6.2-sol",
          displayName: "GPT-6.2-Sol",
          description: "Fast coding model",
          hidden: false,
          isDefault: true,
          defaultReasoningEffort: "low",
          supportedReasoningEfforts: [{ reasoningEffort: "low" }, { reasoningEffort: "xhigh" }, { reasoningEffort: "ultra" }],
          serviceTiers: [{ id: "priority", name: "Fast", description: "2x speed, increased usage" }],
        },
        {
          id: "internal-hidden",
          displayName: "Hidden",
          hidden: true,
        },
      ],
    });
    assert.equal(codexModels.length, 1);
    assert.equal(codexModels[0]?.id, "gpt-6.2-sol");
    assert.equal(codexModels[0]?.isDefault, true);
    assert.deepEqual(codexModels[0]?.reasoningEfforts, ["low", "xhigh", "ultra"]);
    assert.deepEqual(codexModels[0]?.serviceTiers, [{ id: "priority", name: "Fast", description: "2x speed, increased usage" }]);

    const agyModels = parseAgyModelsOutput(
      [
        "Fetching available models...",
        "gemini-4-neon-high\tGemini 4 Neon (High)",
        "gemini-4-neon-xhigh\tGemini 4 Neon (XHigh)",
        "gemini-4-neon-medium\tGemini 4 Neon (Medium)",
        "gemini-4-neon-low\tGemini 4 Neon (Low)",
        "gemini-pro-orchestrator\tOrchestrator (Carbon)",
      ].join("\n"),
    );
    assert.deepEqual(agyModels, [
      {
        id: "gemini-4-neon",
        displayName: "Gemini 4 Neon",
        reasoningEfforts: ["low", "medium", "high", "xhigh"],
        defaultReasoningEffort: "medium",
      },
      {
        id: "gemini-pro-orchestrator",
        displayName: "Orchestrator (Carbon)",
        reasoningEfforts: ["low", "medium", "high", "xhigh"],
        defaultReasoningEffort: "medium",
      },
    ]);
  });
});
