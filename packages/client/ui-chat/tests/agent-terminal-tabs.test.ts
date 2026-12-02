// 验证 CLI 标签的工作区隔离、持久化及受控 Host 请求。
import assert from "node:assert/strict";
import test from "node:test";
import { closeAgentTerminal, startAgentTerminal } from "../client/store/agent-terminal";
import type { ChatStorePort } from "../client/store/chat-store-port";
import type { ChatStoreSnapshot } from "../client/store/chat-types";
import { ChatWorkspaceTabActions, readStoredChatTabs, writeStoredChatTabs } from "../client/store/chat-workspace-tabs";
import { filterTabsForWorkspace, workspaceKeyFor } from "../client/store/workspace-scope";

test("多个 CLI 标签保持终端身份及工作树隔离并可恢复", () => {
  const worktree = { id: "wt-a", projectId: "p1", path: "/repo-wt", branch: "feat", repositoryRoot: "/repo" };
  let state = { chatTabs: [], activeChatTabId: "", sessions: [], activeSession: null } as unknown as ChatStoreSnapshot;
  const port = {
    getState: () => state,
    patchState: (patch: Partial<ChatStoreSnapshot>) => { state = { ...state, ...patch }; },
    cancelPendingSessionOpen: () => {},
  } as unknown as ChatStorePort;
  const actions = new ChatWorkspaceTabActions(port);
  actions.openAgentTerminalTab({ terminalId: "one", agentId: "cli:codex", agentName: "Codex", projectId: "p1" });
  actions.openAgentTerminalTab({ terminalId: "two", agentId: "cli:codex", agentName: "Codex", projectId: "p1" });
  actions.openAgentTerminalTab({ terminalId: "three", agentId: "cli:claude", agentName: "Claude", projectId: "p1", worktree });
  assert.deepEqual(filterTabsForWorkspace(state.chatTabs, workspaceKeyFor("p1")).map((tab) => tab.id), ["agent-terminal:one", "agent-terminal:two"]);
  assert.deepEqual(filterTabsForWorkspace(state.chatTabs, workspaceKeyFor("p1", "wt-a")).map((tab) => tab.id), ["agent-terminal:three"]);

  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  } } });
  try {
    writeStoredChatTabs(state.chatTabs, state.activeChatTabId);
    assert.deepEqual(readStoredChatTabs()?.tabs, state.chatTabs);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("CLI 终端使用 Agent 身份和工作区请求 Host，失败保留真实错误", async () => {
  const previousFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ url: String(input), method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(calls.length === 1 ? { terminalId: "agent-cli:test" } : {}), { status: 200 });
  };
  try {
    const result = await startAgentTerminal({ agentId: "codex", projectId: "p1", worktreeId: "wt-a", sourceSessionId: "s1" });
    await closeAgentTerminal(result.terminalId);
    assert.deepEqual(calls, [
      { url: "/api/agent-terminals", method: "POST", body: { agentId: "codex", projectId: "p1", worktreeId: "wt-a", sourceSessionId: "s1" } },
      { url: "/api/agent-terminals/agent-cli%3Atest", method: "DELETE", body: null },
    ]);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: "会话无法恢复" }), { status: 409 });
    await assert.rejects(startAgentTerminal({ agentId: "codex", projectId: "p1" }), /会话无法恢复/u);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
