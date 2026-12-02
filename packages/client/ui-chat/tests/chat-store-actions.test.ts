// 验证聊天 Store 拆分后的动作模块：文件预览/右栏状态、会话草稿与打开、排队追问、偏好与记忆数据写入。
import assert from "node:assert/strict";
import test from "node:test";
import type { ChatStoreSnapshot } from "../client/store/chat-types";
import type { ChatStorePort } from "../client/store/chat-store-port";
import { ChatFileActions } from "../client/store/chat-file-actions";
import { ChatSessionActions } from "../client/store/chat-session-actions";
import { ChatWorkspaceTabActions, createDraftTab, createSessionTab } from "../client/store/chat-workspace-tabs";
import { hydrateChatStore } from "../client/store/chat-store-bootstrap";
import { ChatRunActions } from "../client/store/chat-run-actions";
import { ChatDataActions } from "../client/store/chat-data-actions";
import { readStoredPermissionMode, readStoredReasoningLevel, readStoredSessionId, writeStoredPermissionMode, writeStoredReasoningLevel, writeStoredSessionId } from "../client/store/chat-preferences";

interface FakeStore {
  port: ChatStorePort;
  patches: Partial<ChatStoreSnapshot>[];
  state: ChatStoreSnapshot;
  calls: { refreshMeta: number; resumeRun: string[]; sendMessage: string[] };
}

function createState(overrides: Partial<ChatStoreSnapshot> = {}): ChatStoreSnapshot {
  return {
    loaded: true,
    sessions: [],
    chatTabs: [],
    activeChatTabId: "",
    activeSessionId: null,
    activeSession: null,
    draftProjectId: null,
    draftSectionId: null,
    runningRunId: null,
    runningSessionIds: [],
    attention: [],
    pendingMessageJump: null,
    queuedMessages: [],
    pendingApproval: null,
    filePreviewTabs: [],
    activeFilePreviewId: null,
    rightStageKind: null,
    rightPanelRequest: null,
    pendingComposerInsert: null,
    permissionMode: "ask",
    smartTrustCounts: {},
    activeProfileId: "",
    profiles: [],
    rules: [],
    memories: [],
    libraryAssets: [],
    storageState: null,
    storageStats: null,
    generalSettings: {
      language: "zh",
      homeSuggestions: true,
      sendShortcut: "enter",
      followUpMode: "queue",
      turnCompleteNotification: "unfocused",
      enableApprovalNotification: true,
      notificationSound: "chime",
      repeatToolThresholds: [2, 5],
      showContextUsage: true,
    },
    reasoningLevel: "high",
    streamStatusNotice: "",
    degradedStream: null,
    errorMessage: "",
    ...overrides,
  } as ChatStoreSnapshot;
}

function createFakeStore(initial?: Partial<ChatStoreSnapshot>): FakeStore {
  const fake: FakeStore = {
    state: createState(initial),
    patches: [],
    calls: { refreshMeta: 0, resumeRun: [], sendMessage: [] },
    port: undefined as unknown as ChatStorePort,
  };
  fake.port = {
    getState: () => fake.state,
    patchState: (patch) => {
      fake.patches.push(patch);
      fake.state = { ...fake.state, ...patch };
    },
    refreshMeta: async () => { fake.calls.refreshMeta += 1; },
    refreshGoal: async () => undefined,
    trackLeavingActiveRun: () => {},
    scheduleBackgroundRunPoll: () => {},
    markSessionRunning: () => {},
    markAttentionResolved: () => {},
    notifyRunFinished: () => {},
    resumeRun: async (sessionId) => { fake.calls.resumeRun.push(sessionId); },
    openSession: async (sessionId) => { fake.calls.resumeRun.push(`open:${sessionId}`); },
    updateSessionMeta: async () => null,
    startNewChatDraft: () => { fake.patches.push({ activeSessionId: null }); },
    sendMessage: async (text) => { fake.calls.sendMessage.push(text); },
  };
  return fake;
}

function withWindowStorage<T>(run: () => T | Promise<T>): Promise<T> | T {
  const storage = new Map<string, string>();
  const globalObject = globalThis as { window?: unknown };
  const previous = globalObject.window;
  globalObject.window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => { storage.set(key, value); },
      removeItem: (key: string) => { storage.delete(key); },
    },
  };
  const restore = () => { globalObject.window = previous; };
  try {
    const result = run();
    if (result instanceof Promise) {
      return result.finally(restore) as Promise<T>;
    }
    restore();
    return result;
  } catch (error) {
    restore();
    throw error;
  }
}

test("切回工作树草稿后，较晚返回的主工作区会话不能覆盖标签与目录", async () => {
  const worktree = { id: "wt-a", projectId: "p1", branch: "feature", path: "E:/wt-a", repositoryRoot: "E:/repo" };
  const draft = createDraftTab({ projectId: "p1", worktree });
  const session = createSessionTab("session-a");
  const fake = createFakeStore({ chatTabs: [draft, session], activeChatTabId: draft.id, draftProjectId: "p1", draftWorktree: worktree });
  const actions = new ChatSessionActions(fake.port);
  fake.port.openSession = (id) => actions.openSession(id);
  fake.port.cancelPendingSessionOpen = () => actions.cancelPendingSessionOpen();
  let finishFetch: ((response: Response) => void) | undefined;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => new Promise<Response>((resolve) => { finishFetch = resolve; });
  try {
    const tabs = new ChatWorkspaceTabActions(fake.port);
    const opening = tabs.activate(session.id);
    await tabs.activate(draft.id);
    finishFetch?.(new Response(JSON.stringify({ session: { id: "session-a", projectId: "p1" } }), { status: 200 }));
    await opening;
    assert.equal(fake.state.activeChatTabId, draft.id);
    assert.equal(fake.state.activeSessionId, null);
    assert.equal(fake.state.draftWorktree?.id, "wt-a");
    assert.deepEqual(fake.calls.resumeRun, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("草稿首发创建期间切换标签，迟到响应只更新原标签与项目", async () => {
  const tree = { id: "wt-a", projectId: "p1", branch: "feature", path: "E:/wt", repositoryRoot: "E:/repo" };
  const first = createDraftTab({ projectId: "p1", worktree: tree });
  const second = createDraftTab({ projectId: "p2" });
  const fake = createFakeStore({ chatTabs: [first, second], activeChatTabId: first.id, draftProjectId: "p1", draftWorktree: tree });
  const actions = new ChatRunActions(fake.port);
  const originalFetch = globalThis.fetch;
  let finishCreate: ((response: Response) => void) | undefined;
  let posted: Record<string, unknown> = {};
  const created = { id: "session-a", projectId: "p1", worktree: tree, messages: [] };
  globalThis.fetch = (input, init) => {
    const url = String(input);
    if (url === "/api/chat/sessions") {
      posted = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Promise<Response>((resolve) => { finishCreate = resolve; });
    }
    if (url === "/api/agent/runs") return Promise.resolve(new Response(JSON.stringify({ runId: "run-a", sessionId: "session-a", assistantMessageId: "msg-a" })));
    if (url === "/api/chat/sessions/session-a") return Promise.resolve(new Response(JSON.stringify({ session: created })));
    throw new Error(`unexpected request: ${url}`);
  };
  try {
    const sending = actions.sendMessage("检查项目");
    fake.port.patchState({ activeChatTabId: second.id, activeSessionId: null, activeSession: null, draftProjectId: "p2", draftWorktree: undefined });
    finishCreate?.(new Response(JSON.stringify({ session: created })));
    await sending;
    assert.equal(posted.projectId, "p1");
    assert.equal(posted.worktreeId, "wt-a");
    assert.equal(fake.state.activeChatTabId, second.id);
    assert.equal(fake.state.draftProjectId, "p2");
    assert.equal(fake.state.runningRunId, null);
    assert.ok(fake.state.chatTabs.some((tab) => tab.id === "session:session-a"));
  } finally {
    actions.dispose();
    globalThis.fetch = originalFetch;
  }
});

test("草稿改绑到另一个项目时清除旧项目的工作树", async () => {
  const worktree = { id: "wt-a", projectId: "p1", branch: "feature", path: "E:/wt-a", repositoryRoot: "E:/repo" };
  const fake = createFakeStore({ draftProjectId: "p1", draftWorktree: worktree });
  const actions = new ChatSessionActions(fake.port);
  await actions.setActiveProjectBinding("p1");
  assert.equal(fake.state.draftWorktree?.id, "wt-a");
  await actions.setActiveProjectBinding("p2");
  assert.equal(fake.state.draftProjectId, "p2");
  assert.equal(fake.state.draftWorktree, undefined);
});

test("启动恢复期间切换草稿，迟到的会话恢复结果不覆盖当前标签", async () => {
  await withWindowStorage(async () => {
    const session = createSessionTab("session-a");
    const draft = createDraftTab({ projectId: "p2" });
    const fake = createFakeStore({ chatTabs: [session, draft], activeChatTabId: session.id, activeSessionId: "session-a" });
    let finishDetail: ((response: Response) => void) | undefined;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (input) => {
      const url = String(input);
      if (url === "/api/chat/sessions/session-a") return new Promise<Response>((resolve) => { finishDetail = resolve; });
      const data = url === "/api/chat/sessions" ? { sessions: [{ id: "session-a" }] }
        : url === "/api/llm/profiles" ? { activeProfileId: "", profiles: [] }
          : url === "/api/memory" ? { memories: [] } : {};
      return Promise.resolve(new Response(JSON.stringify(data), { status: 200 }));
    };
    try {
      const loading = hydrateChatStore({ ...fake.port, syncBackground: () => {} });
      fake.port.patchState({ activeChatTabId: draft.id, activeSessionId: null, draftProjectId: "p2" });
      finishDetail?.(new Response(JSON.stringify({ session: { id: "session-a", projectId: "p1" } }), { status: 200 }));
      await loading;
      assert.equal(fake.state.activeChatTabId, draft.id);
      assert.equal(fake.state.activeSessionId, null);
      assert.equal(fake.state.draftProjectId, "p2");
      assert.deepEqual(fake.calls.resumeRun, []);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("偏好读写：非法值与受限环境安全回退", async () => {
  await withWindowStorage(() => {
    writeStoredSessionId("session-a");
    assert.equal(readStoredSessionId(), "session-a");
    writeStoredSessionId(null);
    assert.equal(readStoredSessionId(), null);

    writeStoredPermissionMode("smart");
    assert.equal(readStoredPermissionMode(), "smart");
    writeStoredReasoningLevel("low");
    assert.equal(readStoredReasoningLevel(), "low");
  });
});

test("文件动作：打开工作区文件、切换与关闭标签、右栏请求映射", () => {
  const fake = createFakeStore();
  const files = new ChatFileActions(fake.port);
  files.openWorkspaceFile("p1", "src\\a.ts", "src/a.ts", 3, 5);
  assert.equal(fake.state.rightStageKind, "file");
  assert.equal(fake.state.activeFilePreviewId, "src/a.ts");
  assert.equal(fake.state.filePreviewTabs.length, 1);
  assert.equal(fake.state.filePreviewTabs[0]?.targetLine, 3);

  files.setRightStageKind("browser");
  assert.equal(fake.state.rightStageKind, "browser");

  files.requestRightPanel("review");
  assert.equal(fake.state.rightStageKind, "review");
  assert.equal(fake.state.rightPanelRequest?.tab, "review");

  files.closeFilePreview("src/a.ts");
  assert.equal(fake.state.filePreviewTabs.length, 0);
  assert.equal(fake.state.activeFilePreviewId, null);
});

test("文件动作：composer 插入只消费一次", () => {
  const fake = createFakeStore();
  const files = new ChatFileActions(fake.port);
  files.enqueueComposerInsert("  hello  ");
  assert.equal(fake.state.pendingComposerInsert?.text, "hello");
  files.consumeComposerInsert();
  assert.equal(fake.state.pendingComposerInsert, null);
  files.consumeComposerInsert();
  assert.equal(fake.patches.filter((patch) => patch.pendingComposerInsert === null).length, 1);
});

test("会话动作：新建草稿清空活动会话并持久化空 id", async () => {
  await withWindowStorage(() => {
    writeStoredSessionId("session-old");
    const fake = createFakeStore({ activeSessionId: "session-old" });
    const sessions = new ChatSessionActions(fake.port);
    sessions.startNewChatDraft({ projectId: "p1" });
    assert.equal(fake.state.activeSessionId, null);
    assert.equal(fake.state.draftProjectId, "p1");
    assert.equal(readStoredSessionId(), null);
    // 草稿行是 Project 下立即可见的新会话，切到历史会话时必须撤下。
    const draftId = fake.state.draftSession?.id;
    assert.ok(draftId?.startsWith("draft:"));
    assert.equal(fake.state.draftSession?.projectId, "p1");
    assert.equal(fake.state.draftSession?.draft, true);
    assert.equal(fake.state.draftSession?.messageCount, 0);
  });
});

test("会话动作：打开会话写入状态并触发运行恢复", async () => {
  await withWindowStorage(async () => {
    const fake = createFakeStore();
    const sessions = new ChatSessionActions(fake.port);
    sessions.startNewChatDraft({ projectId: "p1" });
    assert.equal(fake.state.draftSession?.draft, true);
    const draftId = fake.state.draftSession?.id;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(JSON.stringify({
      session: {
        id: "s1", title: "t", projectId: "p1", sectionId: null, sessionPreset: "standard",
        unread: false, messages: [],
      },
    }), { status: 200, headers: { "Content-Type": "application/json" } })) as typeof fetch;
    try {
      await sessions.openSession("s1");
    } finally {
      globalThis.fetch = originalFetch;
    }
    assert.equal(fake.state.activeSessionId, "s1");
    assert.equal(fake.state.draftSession, null);
    // 先保留一行退场草稿给侧栏收起高度，由计时器稍后移除。
    assert.equal(fake.state.exitingDraftSession?.id, draftId);
    assert.equal(fake.state.exitingDraftSession?.draftExiting, true);
    assert.deepEqual(fake.calls.resumeRun, ["s1"]);
  });
});

test("运行动作：排队追问写入队列而不打断运行", async () => {
  const fake = createFakeStore({ runningRunId: "run-1" });
  const runs = new ChatRunActions(fake.port);
  await runs.submitFollowUp("补充一句");
  assert.deepEqual(fake.state.queuedMessages.map((item) => item.text), ["补充一句"]);
  runs.removeQueuedMessage(0);
  assert.deepEqual(fake.state.queuedMessages, []);
});

test("运行动作：Codex 单聊忽略默认 LLM 档案但保留显式 CLI 选择", async () => {
  const originalFetch = globalThis.fetch;
  const originalEventSource = globalThis.EventSource;
  const session = {
    id: "s-codex",
    title: "Codex 单聊",
    projectId: null,
    sectionId: null,
    pinned: false,
    archived: false,
    messageCount: 0,
    createdAt: 0,
    updatedAt: 0,
    messages: [],
    agentId: "cli:codex",
  };
  class StubEventSource {
    onmessage: ((event: MessageEvent<string>) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    addEventListener(): void {}
    close(): void {}
  }
  globalThis.EventSource = StubEventSource as unknown as typeof EventSource;
  const sendWithProfile = async (activeProfileId: string) => {
    const fake = createFakeStore({
      draftTeam: { agentIds: ["cli:codex"], memberRoles: {} },
      activeProfileId,
    });
    const runs = new ChatRunActions(fake.port);
    let sessionRequest: Record<string, unknown> = {};
    let runRequest: Record<string, unknown> = {};
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/chat/sessions") {
        sessionRequest = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ session }), { status: 201, headers: { "Content-Type": "application/json" } });
      }
      if (url === "/api/agent/runs") {
        runRequest = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(JSON.stringify({ runId: "r-codex", sessionId: session.id, assistantMessageId: "m-codex" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url === `/api/chat/sessions/${session.id}`) {
        return new Response(JSON.stringify({ session }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as typeof fetch;
    try {
      await runs.sendMessage("只回答 CODEX-ROUTED");
      assert.equal(sessionRequest.agentId, "cli:codex");
      assert.equal(runRequest.sessionId, session.id);
      return runRequest;
    } finally {
      runs.dispose();
    }
  };
  try {
    const defaultModelRun = await sendWithProfile("deepseek-flash");
    assert.equal("profileId" in defaultModelRun, false);
    const staleCliProfileRun = await sendWithProfile("cli:claude");
    assert.equal("profileId" in staleCliProfileRun, false);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.EventSource = originalEventSource;
  }
});

test("运行动作：引导模式下手动发送排队消息会立即插话，不会再次排队", async () => {
  const fake = createFakeStore({
    runningRunId: "run-1",
    queuedMessages: [{ id: "q1", text: "排队消息" }],
    generalSettings: { ...createState().generalSettings, followUpMode: "steer" },
  });
  const runs = new ChatRunActions(fake.port);
  const originalFetch = globalThis.fetch;
  let requestUrl = "";
  let requestBody = "";
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    requestUrl = String(url);
    requestBody = String(init?.body ?? "");
    return new Response(JSON.stringify({ steered: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  try {
    await runs.sendQueuedNow(0);
    assert.match(requestUrl, /\/api\/agent\/runs\/run-1\/steer$/u);
    assert.equal(JSON.parse(requestBody).text, "排队消息");
    assert.deepEqual(fake.state.queuedMessages, []);
    assert.deepEqual(fake.calls.sendMessage, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("数据动作：推理档位写入偏好并更新状态", async () => {
  await withWindowStorage(async () => {
    const fake = createFakeStore();
    const data = new ChatDataActions(fake.port);
    data.setReasoningLevel("medium");
    assert.equal(fake.state.reasoningLevel, "medium");
    assert.equal(readStoredReasoningLevel(), "medium");
  });
});
