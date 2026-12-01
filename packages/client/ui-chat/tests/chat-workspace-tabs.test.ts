// 验证聊天标签的旧状态迁移、草稿提升、活动选择和失效会话清理。
import assert from "node:assert/strict";
import test from "node:test";
import type { ChatSessionItem, ChatStoreSnapshot } from "../client/store/chat-types";
import type { ChatStorePort } from "../client/store/chat-store-port";
import { ChatWorkspaceTabActions, createDraftTab, createInitialChatTabs, createSessionTab, readStoredChatTabs, reconcileChatTabs } from "../client/store/chat-workspace-tabs";
import { restoreChatWorkspaceTabState, syncChatWorkspaceTabPatch } from "../client/store/chat-workspace-tab-state";

function session(id: string, archived = false): ChatSessionItem {
  return {
    id,
    title: id,
    projectId: null,
    sectionId: null,
    pinned: false,
    archived,
    messageCount: 0,
    createdAt: 1,
    updatedAt: 1,
  };
}

test("旧版单活动会话迁移为一个会话标签，旧草稿继续使用 legacy 标签", () => {
  assert.deepEqual(createInitialChatTabs({ sessionId: "session-a", projectId: null, sectionId: null }), {
    tabs: [createSessionTab("session-a")],
    activeTabId: "session:session-a",
  });
  const migratedDraft = createInitialChatTabs({ sessionId: null, projectId: "project-a", sectionId: "section-a" });
  assert.equal(migratedDraft.tabs[0]?.id, "draft:legacy");
  assert.equal(migratedDraft.tabs[0]?.kind, "draft");
});

test("每个空白聊天都有独立输入 scope，并在首条消息创建会话后原位提升", () => {
  const firstDraft = createDraftTab();
  const secondDraft = createDraftTab();
  assert.notEqual(firstDraft.id, secondDraft.id);
  assert.notEqual(firstDraft.draftId, secondDraft.draftId);

  const state = {
    chatTabs: [firstDraft, createSessionTab("session-b")],
    activeChatTabId: firstDraft.id,
  } as ChatStoreSnapshot;
  const next = syncChatWorkspaceTabPatch(state, { activeSessionId: "session-a" });
  assert.deepEqual(next.chatTabs?.map((tab) => tab.id), ["session:session-a", "session:session-b"]);
  assert.equal(next.activeChatTabId, "session:session-a");
});

test("打开已存在会话时复用同一标签，失效或归档会话会从恢复列表移除", () => {
  const tabs = [createSessionTab("session-a"), createSessionTab("session-b"), createDraftTab()];
  const reused = syncChatWorkspaceTabPatch({ chatTabs: tabs, activeChatTabId: "session:session-b" } as ChatStoreSnapshot, {
    activeSessionId: "session-a",
  });
  const reusedTabs = reused.chatTabs ?? tabs;
  assert.equal(reusedTabs.filter((tab) => tab.kind === "session" && tab.sessionId === "session-a").length, 1);
  assert.equal(reused.activeChatTabId, "session:session-a");

  const reconciled = reconcileChatTabs(tabs, "session:missing", [session("session-a"), session("session-b", true)]);
  assert.deepEqual(reconciled.tabs.map((tab) => tab.id), ["session:session-a", tabs[2]?.id]);
  assert.equal(reconciled.activeTabId, "session:session-a");
});

test("关闭最后一个会话标签后保留空状态，不会自动新建草稿", () => {
  const tab = createSessionTab("session-a");
  let state = {
    chatTabs: [tab],
    activeChatTabId: tab.id,
    activeSessionId: "session-a",
  } as ChatStoreSnapshot;
  let startedDraft = false;
  let detached = false;
  const leftSessions: Array<string | null> = [];
  const port = {
    getState: () => state,
    patchState: (patch: Partial<ChatStoreSnapshot>) => { state = { ...state, ...patch }; },
    trackLeavingActiveRun: (sessionId: string | null) => { leftSessions.push(sessionId); },
    detachActiveStream: () => { detached = true; },
    startNewChatDraft: () => { startedDraft = true; },
  } as unknown as ChatStorePort;

  new ChatWorkspaceTabActions(port).close(tab.id);

  assert.deepEqual(state.chatTabs, []);
  assert.equal(state.activeChatTabId, "");
  assert.equal(state.activeSessionId, null);
  assert.equal(state.activeSession, null);
  assert.equal(state.draftSession, null);
  assert.equal(startedDraft, false);
  assert.deepEqual(leftSessions, [null]);
  assert.equal(detached, true);
});

test("刷新时恢复显式空标签列表，且会话清理不会补出新草稿", () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: { getItem: () => JSON.stringify({ version: 1, tabs: [], activeTabId: "" }) } },
  });

  try {
    const stored = readStoredChatTabs();
    assert.deepEqual(stored, { tabs: [], activeTabId: "" });

    const restored = restoreChatWorkspaceTabState({
      stored,
      legacySessionId: "legacy-session",
      legacyDraftActive: true,
      projectId: "project-a",
      sectionId: null,
    });
    assert.deepEqual(restored.tabsState, { tabs: [], activeTabId: "" });
    assert.equal(restored.sessionId, null);
    assert.equal(restored.activeDraftTab, undefined);
    assert.equal(restored.restoreDraftLine, false);

    const reconciled = reconcileChatTabs([], "", [session("session-a")]);
    assert.deepEqual(reconciled.tabs, []);
    assert.equal(reconciled.activeTabId, "");
    assert.equal(reconciled.active, undefined);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
