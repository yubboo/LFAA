// 验证聊天标签的旧状态迁移、草稿提升、活动选择和失效会话清理。
import assert from "node:assert/strict";
import test from "node:test";
import type { ChatSessionItem, ChatStoreSnapshot } from "../client/store/chat-types";
import type { ChatStorePort } from "../client/store/chat-store-port";
import { ChatWorkspaceTabActions, createDraftTab, createInitialChatTabs, createSessionTab, readStoredChatTabs, reconcileChatTabs, writeStoredChatTabs } from "../client/store/chat-workspace-tabs";
import { resolveChatWorkspaceScope, restoreChatWorkspaceTabState, syncChatWorkspaceTabPatch } from "../client/store/chat-workspace-tab-state";
import { filterTabsForWorkspace, workspaceKeyFor } from "../client/store/workspace-scope";
import { clearComposerDraft, composerDraftScope, readComposerDraftSync, writeComposerDraft } from "../client/composer/composer-draft-memory";
import { createChatProvider } from "../client/workbench-provider";
import { zhMessages } from "../client/locales.zh";
import type { ChatClientStore } from "../client/store/chat-store";
import type { WorkbenchClientService } from "@lfaa/ui-layout/client";
import type { SessionMenuStore } from "../client/session/session-menu-store";

test("工作树草稿与主工作区会话切换时只投影各自的运行根", () => {
  const worktree = { id: "tree-a", projectId: "project-a", branch: "feature", path: "/repo-feature", repositoryRoot: "/repo" };
  const draft = createDraftTab({ projectId: "project-a", worktree });
  const sessionTab = createSessionTab("session-a");
  const mainSession = { ...session("session-a"), projectId: "project-a", messages: [] };
  const base = { chatTabs: [draft, sessionTab], activeSession: mainSession } as unknown as ChatStoreSnapshot;
  assert.deepEqual(resolveChatWorkspaceScope({ ...base, activeChatTabId: draft.id }), { projectId: "project-a", worktree });
  assert.deepEqual(resolveChatWorkspaceScope({ ...base, activeChatTabId: sessionTab.id }), { projectId: "project-a", worktree: undefined });
  assert.equal(resolveChatWorkspaceScope({ ...base, activeChatTabId: sessionTab.id, activeSession: null }), null);
});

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

test("多个项目草稿在侧栏保留各自身份、目录与唯一活动选择", async () => {
  const firstWorktree = { id: "wt-a", projectId: "p1", branch: "a", path: "E:/a", repositoryRoot: "E:/p1" };
  const secondWorktree = { id: "wt-b", projectId: "p2", branch: "b", path: "E:/b", repositoryRoot: "E:/p2" };
  const first = createDraftTab({ id: "draft:a", draftId: "a", projectId: "p1", worktree: firstWorktree });
  const second = createDraftTab({ id: "draft:b", draftId: "b", projectId: "p2", worktree: secondWorktree });
  let state = { chatTabs: [first, second], activeChatTabId: second.id, activeSessionId: null, sessions: [],
    generalSettings: { enableDotNotification: true }, runningSessionIds: [], attention: [] } as unknown as ChatStoreSnapshot;
  const listeners = new Set<() => void>();
  const activated: string[] = [];
  const store = {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); },
    activateChatTab: async (id: string) => { activated.push(id); state = { ...state, activeChatTabId: id }; for (const listener of listeners) listener(); },
  } as unknown as ChatClientStore;
  const selectedProjects: Array<string | null> = [];
  const workbench = { navigate: () => {}, setActiveProject: (id: string | null) => { selectedProjects.push(id); } } as unknown as WorkbenchClientService;
  const menuStore = { closeAll: () => {}, subscribe: () => () => {} } as unknown as SessionMenuStore;
  const provider = createChatProvider({ store, workbench, menuStore, locale: zhMessages });
  const rows = provider.getSessions();
  assert.deepEqual(rows.map((row) => [row.id, row.projectId, row.worktree?.id, row.title]), [
    [first.id, "p1", "wt-a", zhMessages.newChat], [second.id, "p2", "wt-b", zhMessages.newChat],
  ]);
  assert.equal(provider.getActiveDraftId?.(), second.id);
  let notifications = 0;
  const unsubscribe = provider.subscribe(() => { notifications += 1; });
  await provider.openSession(first.id);
  assert.deepEqual(activated, [first.id]);
  assert.equal(provider.getActiveDraftId?.(), first.id);
  assert.deepEqual(selectedProjects, ["p1"]);
  assert.equal(notifications, 1);
  state = { ...state, chatTabs: [{ ...first, hasDraft: true }, second] };
  for (const listener of listeners) listener();
  assert.equal(notifications, 1);
  assert.equal(provider.getSessions()[0], rows[0]);
  unsubscribe();
});

test("多个草稿的标签上下文和输入分区独立恢复", async () => {
  const first = createDraftTab({ id: "draft:a", draftId: "a", projectId: "p1", worktree: { id: "wt-a", projectId: "p1", branch: "a", path: "E:/a", repositoryRoot: "E:/p1" } });
  const second = createDraftTab({ id: "draft:b", draftId: "b", projectId: "p2", worktree: { id: "wt-b", projectId: "p2", branch: "b", path: "E:/b", repositoryRoot: "E:/p2" } });
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  } } });
  const firstScope = composerDraftScope({ draftId: first.draftId, projectId: first.projectId });
  const secondScope = composerDraftScope({ draftId: second.draftId, projectId: second.projectId });
  try {
    writeStoredChatTabs([first, second], second.id);
    await writeComposerDraft(firstScope, { text: "草稿 A", attachments: [] });
    await writeComposerDraft(secondScope, { text: "草稿 B", attachments: [] });
    const restored = readStoredChatTabs();
    assert.deepEqual(restored, { tabs: [first, second], activeTabId: second.id });
    assert.equal(readComposerDraftSync(firstScope)?.text, "草稿 A");
    assert.equal(readComposerDraftSync(secondScope)?.text, "草稿 B");
  } finally {
    await clearComposerDraft(firstScope);
    await clearComposerDraft(secondScope);
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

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

test("按 Orca 模型隔离不同工作区标签，切换工作区恢复上次标签且关闭不跨工作区串跳", async () => {
  const worktreeA = { id: "wt-a", projectId: "p1", branch: "feat/a", path: "/repo-a", repositoryRoot: "/repo" };
  const worktreeB = { id: "wt-b", projectId: "p1", branch: "feat/b", path: "/repo-b", repositoryRoot: "/repo" };
  const mainSession = { ...session("s-main"), projectId: "p1", updatedAt: 10 };
  const wtASession = { ...session("s-wta"), projectId: "p1", worktree: worktreeA, updatedAt: 20 };
  const mainTab = createSessionTab("s-main", workspaceKeyFor("p1"));
  const wtATab = createSessionTab("s-wta", workspaceKeyFor("p1", "wt-a"));

  let state = {
    sessions: [mainSession, wtASession],
    chatTabs: [mainTab, wtATab],
    activeChatTabId: mainTab.id,
    activeWorkspaceKey: workspaceKeyFor("p1"),
    activeTabIdByWorkspace: { [workspaceKeyFor("p1")]: mainTab.id, [workspaceKeyFor("p1", "wt-a")]: wtATab.id },
    activeSessionId: "s-main",
    activeSession: { ...mainSession, messages: [] },
  } as unknown as ChatStoreSnapshot;

  const opened: string[] = [];
  const startedDrafts: Array<{ projectId?: string | null; worktree?: typeof worktreeA }> = [];
  const port = {
    getState: () => state,
    patchState: (patch: Partial<ChatStoreSnapshot>) => { state = { ...state, ...patch }; },
    openSession: async (id: string) => {
      opened.push(id);
      const found = state.sessions.find((item) => item.id === id) ?? null;
      state = { ...state, activeSessionId: id, activeSession: found ? { ...found, messages: [] } : null };
    },
    startNewChatDraft: (options?: { projectId?: string | null; worktree?: typeof worktreeA }) => {
      startedDrafts.push(options ?? {});
      const draft = createDraftTab({ projectId: options?.projectId ?? null, worktree: options?.worktree });
      const key = workspaceKeyFor(options?.projectId ?? null, options?.worktree?.id);
      state = {
        ...state,
        chatTabs: [...state.chatTabs, draft],
        activeChatTabId: draft.id,
        activeWorkspaceKey: key,
        activeWorkspaceWorktree: options?.worktree,
        activeTabIdByWorkspace: { ...(state.activeTabIdByWorkspace ?? {}), [key]: draft.id },
        activeSessionId: null,
        activeSession: null,
      };
    },
    trackLeavingActiveRun: () => {},
    detachActiveStream: () => {},
    cancelPendingSessionOpen: () => {},
  } as unknown as ChatStorePort;

  const actions = new ChatWorkspaceTabActions(port);

  // 主工作区顶栏只看到主工作区的标签，不混入 wt-a。
  assert.deepEqual(
    filterTabsForWorkspace(state.chatTabs, workspaceKeyFor("p1"), state.sessions, state.activeSession).map((t) => t.id),
    [mainTab.id],
  );

  // 切换到 wt-a 工作区：恢复 wt-a 记忆的标签。
  await actions.activateWorkspace({ projectId: "p1", worktree: worktreeA });
  assert.equal(state.activeWorkspaceKey, workspaceKeyFor("p1", "wt-a"));
  assert.equal(state.activeChatTabId, wtATab.id);
  assert.deepEqual(opened, ["s-wta"]);

  // 关闭 wt-a 唯一标签：只清空 wt-a，保留主工作区标签与当前 wt-a 工作区上下文。
  actions.close(wtATab.id);
  assert.equal(state.activeChatTabId, "");
  assert.equal(state.activeWorkspaceKey, workspaceKeyFor("p1", "wt-a"));
  assert.deepEqual(state.chatTabs.map((t) => t.id), [mainTab.id]);
  assert.deepEqual(resolveChatWorkspaceScope(state), { projectId: "p1", worktree: worktreeA });

  // 切换到全新空白工作树 wt-b：自动新建归属 wt-b 的草稿标签。
  await actions.activateWorkspace({ projectId: "p1", worktree: worktreeB });
  assert.equal(state.activeWorkspaceKey, workspaceKeyFor("p1", "wt-b"));
  assert.equal(startedDrafts.length, 1);
  assert.equal(startedDrafts[0]?.worktree?.id, "wt-b");
});

test("持久化并恢复各工作区上次激活的标签，并过滤失效标签记忆", () => {
  const mainTab = createSessionTab("s-main", workspaceKeyFor("p1"));
  const wtTab = createSessionTab("s-wt", workspaceKeyFor("p1", "wt-a"));
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
      },
    },
  });
  try {
    writeStoredChatTabs([mainTab, wtTab], wtTab.id, {
      activeWorkspaceKey: workspaceKeyFor("p1", "wt-a"),
      activeTabIdByWorkspace: {
        [workspaceKeyFor("p1")]: mainTab.id,
        [workspaceKeyFor("p1", "wt-a")]: wtTab.id,
        [workspaceKeyFor("p2")]: "session:removed",
      },
      splitToolByWorkspace: {
        [workspaceKeyFor("p1", "wt-a")]: "terminal",
      },
    });
    const restored = readStoredChatTabs();
    assert.equal(restored?.activeWorkspaceKey, workspaceKeyFor("p1", "wt-a"));
    assert.deepEqual(restored?.activeTabIdByWorkspace, {
      [workspaceKeyFor("p1")]: mainTab.id,
      [workspaceKeyFor("p1", "wt-a")]: wtTab.id,
    });
    assert.deepEqual(restored?.splitToolByWorkspace, {
      [workspaceKeyFor("p1", "wt-a")]: "terminal",
    });
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("支持按工作区打开终端与代码审查中央标签，同工作区同类型幂等复用且不跨工作区串跳", async () => {
  const worktreeA = { id: "wt-a", projectId: "p1", branch: "feat/a", path: "/repo-a", repositoryRoot: "/repo" };
  const mainDraft = createDraftTab({ id: "draft:m", draftId: "m", projectId: "p1" });
  let state = {
    sessions: [],
    chatTabs: [mainDraft],
    activeChatTabId: mainDraft.id,
    activeWorkspaceKey: workspaceKeyFor("p1"),
    activeTabIdByWorkspace: { [workspaceKeyFor("p1")]: mainDraft.id },
    activeSessionId: null,
    activeSession: null,
  } as unknown as ChatStoreSnapshot;

  const port = {
    getState: () => state,
    patchState: (patch: Partial<ChatStoreSnapshot>) => { state = { ...state, ...patch }; },
    cancelPendingSessionOpen: () => {},
    trackLeavingActiveRun: () => {},
    detachActiveStream: () => {},
  } as unknown as ChatStorePort;

  const actions = new ChatWorkspaceTabActions(port);
  actions.openToolTab({ contentType: "terminal", projectId: "p1" });
  actions.openToolTab({ contentType: "terminal", projectId: "p1" });
  assert.equal(state.chatTabs.length, 2);
  assert.equal(state.activeChatTabId, `tool:${workspaceKeyFor("p1")}:terminal`);

  // 在另一工作树打开代码审查标签，与主工作区严格隔离。
  actions.openToolTab({ contentType: "diff", projectId: "p1", worktree: worktreeA });
  assert.equal(state.activeWorkspaceKey, workspaceKeyFor("p1", "wt-a"));
  assert.deepEqual(
    filterTabsForWorkspace(state.chatTabs, workspaceKeyFor("p1"), [], null).map((t) => t.id),
    [mainDraft.id, `tool:${workspaceKeyFor("p1")}:terminal`],
  );
  assert.deepEqual(
    filterTabsForWorkspace(state.chatTabs, workspaceKeyFor("p1", "wt-a"), [], null).map((t) => t.id),
    [`tool:${workspaceKeyFor("p1", "wt-a")}:diff`],
  );
  assert.deepEqual(resolveChatWorkspaceScope(state), { projectId: "p1", worktree: worktreeA });
});

test("激活工作区时同步打开该工作区的全部未归档会话标签", async () => {
  const opened: string[] = [];
  let state = {
    sessions: [
      { id: "s1", title: "会话 1", projectId: "p1", updatedAt: 100, archived: false },
      { id: "s2", title: "会话 2", projectId: "p1", updatedAt: 300, archived: false },
      { id: "s3", title: "会话 3", projectId: "p1", updatedAt: 200, archived: false },
      { id: "s-archived", title: "已归档", projectId: "p1", updatedAt: 400, archived: true },
      { id: "s-other", title: "其他项目", projectId: "p2", updatedAt: 500, archived: false },
    ],
    activeSessionId: null,
    activeSession: null,
    chatTabs: [],
    activeChatTabId: "",
    activeWorkspaceKey: "",
    activeTabIdByWorkspace: {},
  } as unknown as ChatStoreSnapshot;

  const port = {
    getState: () => state,
    patchState: (patch: Partial<ChatStoreSnapshot>) => { state = { ...state, ...patch }; },
    openSession: async (id: string) => { opened.push(id); },
    startNewChatDraft: () => {},
    trackLeavingActiveRun: () => {},
    detachActiveStream: () => {},
    cancelPendingSessionOpen: () => {},
  } as unknown as ChatStorePort;

  const actions = new ChatWorkspaceTabActions(port);
  await actions.activateWorkspace({ projectId: "p1" });

  const p1Tabs = filterTabsForWorkspace(state.chatTabs, workspaceKeyFor("p1"), state.sessions, state.activeSession);
  assert.deepEqual(
    p1Tabs.map((t) => (t.kind === "session" ? t.sessionId : t.id)),
    ["s2", "s3", "s1"],
  );
  assert.equal(state.activeChatTabId, "session:s2");
  assert.deepEqual(opened, ["s2"]);
});
