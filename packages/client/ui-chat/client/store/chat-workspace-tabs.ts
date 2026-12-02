// 管理中间聊天区的标签状态、旧版本迁移、工作区切换、会话激活与关闭行为。
import type { ChatSessionItem, ChatSessionWorktree, ChatWorkspaceTab } from "./chat-types";
import type { ChatStorePort } from "./chat-store-port";
import { writeStoredDraftActive, writeStoredDraftProjectId, writeStoredDraftSectionId, writeStoredSessionId } from "./chat-preferences";
import { beginDraftExit, cancelDraftExitTimer } from "./draft-session-exit";
import { filterTabsForWorkspace, resolveActiveWorkspaceKey, resolveTabWorkspaceKey, sessionWorkspaceKey, workspaceKeyFor } from "./workspace-scope";
import { createAgentTerminalTab } from "./agent-terminal";

const CHAT_TABS_KEY = "lfaa:chat-workspace-tabs";
let draftSequence = 0;

/** 新草稿使用稳定且独立的 id，避免两个空白聊天共用输入草稿。 */
export function createDraftTabId(): string {
  const suffix = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${(++draftSequence).toString(36)}`;
  return `draft:${suffix}`;
}

/** 创建带项目上下文的空白聊天标签。 */
export function createDraftTab(input: {
  id?: string;
  draftId?: string;
  projectId?: string | null;
  sectionId?: string | null;
  worktree?: ChatSessionWorktree | undefined;
} = {}): Extract<ChatWorkspaceTab, { kind: "draft" }> {
  const id = input.id ?? createDraftTabId();
  const draftId = input.draftId ?? id.slice("draft:".length);
  return {
    id,
    kind: "draft",
    draftId,
    projectId: input.projectId ?? null,
    sectionId: input.sectionId ?? null,
    ...(input.worktree ? { worktree: input.worktree } : {}),
    hasDraft: false,
  };
}

/** 草稿标签对应的左侧虚拟会话行。 */
export function createDraftSession(projectId: string | null, sectionId: string | null, id: string): ChatSessionItem {
  const now = Date.now();
  return {
    id,
    title: "新聊天",
    projectId,
    sectionId,
    pinned: false,
    archived: false,
    draft: true,
    messageCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

/** 会话标签 id 由会话 id 唯一决定，同一会话不会重复打开。 */
export function createSessionTab(sessionId: string, workspaceKey?: string): Extract<ChatWorkspaceTab, { kind: "session" }> {
  return workspaceKey
    ? { id: `session:${sessionId}`, kind: "session", sessionId, hasDraft: false, workspaceKey }
    : { id: `session:${sessionId}`, kind: "session", sessionId, hasDraft: false };
}

/** 工作区级工具标签（终端 / 代码审查 / 浏览器）：同一工作区同类型幂等复用。 */
export function createToolTab(input: {
  contentType: "terminal" | "diff" | "browser";
  projectId: string | null;
  worktree?: ChatSessionWorktree | undefined;
}): Extract<ChatWorkspaceTab, { kind: "tool" }> {
  const workspaceKey = workspaceKeyFor(input.projectId, input.worktree?.id);
  return {
    id: `tool:${workspaceKey}:${input.contentType}`,
    kind: "tool",
    contentType: input.contentType,
    workspaceKey,
    projectId: input.projectId,
    ...(input.worktree ? { worktree: input.worktree } : {}),
    hasDraft: false,
  };
}

/** 从旧版单活动会话偏好迁移到首个工作区标签；旧输入草稿仍由 legacy scope 读取。 */
export function createInitialChatTabs(input: {
  sessionId: string | null;
  projectId: string | null;
  sectionId: string | null;
}): { tabs: ChatWorkspaceTab[]; activeTabId: string } {
  if (input.sessionId) {
    const tab = createSessionTab(input.sessionId);
    return { tabs: [tab], activeTabId: tab.id };
  }
  const tab = createDraftTab({ id: "draft:legacy", draftId: "legacy", projectId: input.projectId, sectionId: input.sectionId });
  return { tabs: [tab], activeTabId: tab.id };
}

function isWorkspaceTab(value: unknown): value is ChatWorkspaceTab {
  if (!value || typeof value !== "object") return false;
  const tab = value as Record<string, unknown>;
  if (typeof tab.id !== "string") return false;
  if (tab.kind === "session") return typeof tab.sessionId === "string" && tab.id === `session:${tab.sessionId}` && typeof tab.hasDraft === "boolean";
  if (tab.kind === "tool") {
    const agent = tab.agentTerminal as Record<string, unknown> | undefined;
    return (tab.contentType === "terminal" || tab.contentType === "diff" || tab.contentType === "browser")
      && typeof tab.workspaceKey === "string"
      && (tab.projectId === null || typeof tab.projectId === "string")
      && (agent === undefined || (tab.contentType === "terminal" && typeof agent === "object" && agent !== null
        && typeof agent.terminalId === "string" && tab.id === `agent-terminal:${agent.terminalId}`
        && typeof agent.agentId === "string" && typeof agent.agentName === "string"))
      && tab.hasDraft === false;
  }
  return tab.kind === "draft"
    && typeof tab.draftId === "string"
    && (tab.projectId === null || typeof tab.projectId === "string")
    && (tab.sectionId === null || typeof tab.sectionId === "string")
    && typeof tab.hasDraft === "boolean";
}

export interface StoredChatTabsState {
  tabs: ChatWorkspaceTab[];
  activeTabId: string;
  activeWorkspaceKey?: string | undefined;
  activeTabIdByWorkspace?: Record<string, string> | undefined;
  splitToolByWorkspace?: Record<string, "terminal" | "diff" | "browser"> | undefined;
}

/** 读取并验证持久化标签；兼容 v1 与带工作区焦点记忆的 v2 结构。 */
export function readStoredChatTabs(): StoredChatTabsState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CHAT_TABS_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    if (!Array.isArray(record.tabs) || !record.tabs.every(isWorkspaceTab) || typeof record.activeTabId !== "string") return null;
    const seen = new Set<string>();
    const tabs = record.tabs.filter((tab) => {
      if (seen.has(tab.id)) return false;
      seen.add(tab.id);
      return true;
    });
    const activeWorkspaceKey = typeof record.activeWorkspaceKey === "string" && record.activeWorkspaceKey
      ? record.activeWorkspaceKey
      : undefined;
    let activeTabIdByWorkspace: Record<string, string> | undefined;
    if (record.activeTabIdByWorkspace && typeof record.activeTabIdByWorkspace === "object") {
      const cleaned: Record<string, string> = {};
      for (const [key, tabId] of Object.entries(record.activeTabIdByWorkspace as Record<string, unknown>)) {
        if (typeof tabId === "string" && seen.has(tabId)) cleaned[key] = tabId;
      }
      if (Object.keys(cleaned).length > 0) activeTabIdByWorkspace = cleaned;
    }
    let splitToolByWorkspace: Record<string, "terminal" | "diff" | "browser"> | undefined;
    if (record.splitToolByWorkspace && typeof record.splitToolByWorkspace === "object") {
      const cleanedSplit: Record<string, "terminal" | "diff" | "browser"> = {};
      for (const [key, tool] of Object.entries(record.splitToolByWorkspace as Record<string, unknown>)) {
        if (tool === "terminal" || tool === "diff" || tool === "browser") cleanedSplit[key] = tool;
      }
      if (Object.keys(cleanedSplit).length > 0) splitToolByWorkspace = cleanedSplit;
    }
    if (tabs.length === 0) {
      if (record.activeTabId !== "") return null;
      return {
        tabs,
        activeTabId: "",
        ...(activeWorkspaceKey ? { activeWorkspaceKey } : {}),
        ...(splitToolByWorkspace ? { splitToolByWorkspace } : {}),
      };
    }
    const activeTabId = tabs.some((tab) => tab.id === record.activeTabId) ? record.activeTabId : tabs[0]!.id;
    return {
      tabs,
      activeTabId,
      ...(activeWorkspaceKey ? { activeWorkspaceKey } : {}),
      ...(activeTabIdByWorkspace ? { activeTabIdByWorkspace } : {}),
      ...(splitToolByWorkspace ? { splitToolByWorkspace } : {}),
    };
  } catch {
    return null;
  }
}

/** 持久化当前顺序、活动标签与各工作区上次激活的标签，浏览器存储不可用时静默降级。 */
export function writeStoredChatTabs(
  tabs: ChatWorkspaceTab[],
  activeTabId: string,
  workspace?: {
    activeWorkspaceKey?: string | undefined;
    activeTabIdByWorkspace?: Record<string, string> | undefined;
    splitToolByWorkspace?: Record<string, "terminal" | "diff" | "browser"> | undefined;
  },
): void {
  if (typeof window === "undefined") return;
  try {
    const payload = {
      version: 2,
      tabs,
      activeTabId,
      ...(workspace?.activeWorkspaceKey ? { activeWorkspaceKey: workspace.activeWorkspaceKey } : {}),
      ...(workspace?.activeTabIdByWorkspace && Object.keys(workspace.activeTabIdByWorkspace).length > 0
        ? { activeTabIdByWorkspace: workspace.activeTabIdByWorkspace }
        : {}),
      ...(workspace?.splitToolByWorkspace && Object.keys(workspace.splitToolByWorkspace).length > 0
        ? { splitToolByWorkspace: workspace.splitToolByWorkspace }
        : {}),
    };
    window.localStorage.setItem(CHAT_TABS_KEY, JSON.stringify(payload));
  } catch {
    // 忽略存储配额限制。
  }
}

/** 把会话详情列表应用到标签：移除失效项，并恢复一个仍有效的活动标签。 */
export function reconcileChatTabs(tabs: ChatWorkspaceTab[], activeTabId: string, sessions: ChatSessionItem[]) {
  const sessionIds = new Set(sessions.filter((item) => !item.archived).map((item) => item.id));
  const nextTabs = tabs.filter((tab) => tab.kind !== "session" || sessionIds.has(tab.sessionId));
  if (nextTabs.length === 0) return { tabs: nextTabs, activeTabId: "", active: undefined };
  const active = nextTabs.find((tab) => tab.id === activeTabId) ?? nextTabs[0]!;
  return { tabs: nextTabs, activeTabId: active.id, active };
}

/** 标签动作只调用 Store 内部端口；按 Orca 模型以工作区为边界管理标签组与焦点。 */
export class ChatWorkspaceTabActions {
  constructor(private readonly port: ChatStorePort) {}

  /** 切换当前激活的工作区：把该工作区全部未归档会话同步为顶部标签，并激活记忆标签或最新会话。 */
  async activateWorkspace(target: { projectId: string | null; worktree?: ChatSessionWorktree | undefined }): Promise<void> {
    const state = this.port.getState();
    const key = workspaceKeyFor(target.projectId, target.worktree?.id);
    const workspaceSessions = [...state.sessions]
      .filter((item) => !item.archived && sessionWorkspaceKey(item) === key)
      .sort((left, right) => right.updatedAt - left.updatedAt);

    // 补齐该工作区尚未挂在标签栏的会话：工作区有多少条会话，顶栏就同步有多少个标签。
    const existingSessionIds = new Set(
      state.chatTabs.flatMap((tab) => (tab.kind === "session" ? [tab.sessionId] : [])),
    );
    const missingTabs = workspaceSessions
      .filter((session) => !existingSessionIds.has(session.id))
      .map((session) => createSessionTab(session.id, key));
    const nextTabs = missingTabs.length > 0 ? [...state.chatTabs, ...missingTabs] : state.chatTabs;

    const workspaceTabs = filterTabsForWorkspace(nextTabs, key, state.sessions, state.activeSession);
    const rememberedId = state.activeTabIdByWorkspace?.[key];
    const targetTab = (rememberedId ? workspaceTabs.find((tab) => tab.id === rememberedId) : undefined)
      ?? (workspaceSessions[0] ? workspaceTabs.find((tab) => tab.kind === "session" && tab.sessionId === workspaceSessions[0]!.id) : undefined)
      ?? workspaceTabs[workspaceTabs.length - 1];

    if (targetTab) {
      this.port.patchState({
        ...(missingTabs.length > 0 ? { chatTabs: nextTabs } : {}),
        activeWorkspaceKey: key,
        activeWorkspaceWorktree: target.worktree ?? workspaceSessions[0]?.worktree,
      });
      await this.activate(targetTab.id);
      return;
    }

    this.port.startNewChatDraft({
      projectId: target.projectId,
      ...(target.worktree ? { worktree: target.worktree } : {}),
    });
  }

  /** 设置或关闭指定工作区的中央右半屏分屏工具（对标 Orca Split Pane）。 */
  setSplitTool(workspaceKey: string, tool: "terminal" | "diff" | "browser" | null): void {
    const state = this.port.getState();
    const next = { ...(state.splitToolByWorkspace ?? {}) };
    if (tool) next[workspaceKey] = tool;
    else delete next[workspaceKey];
    this.port.patchState({ splitToolByWorkspace: next });
  }

  /** 在指定工作区打开或激活工作区级工具标签（终端 / 变更审查 / 浏览器）。 */
  openToolTab(input: {
    contentType: "terminal" | "diff" | "browser";
    projectId: string | null;
    worktree?: ChatSessionWorktree | undefined;
  }): void {
    const state = this.port.getState();
    const tab = createToolTab(input);
    const existing = state.chatTabs.find((item) => item.id === tab.id);
    const nextTabs = existing ? state.chatTabs : [...state.chatTabs, tab];
    this.port.cancelPendingSessionOpen?.();
    this.port.patchState({
      chatTabs: nextTabs,
      activeChatTabId: tab.id,
      activeWorkspaceKey: tab.workspaceKey,
      activeWorkspaceWorktree: tab.worktree,
      activeTabIdByWorkspace: { ...(state.activeTabIdByWorkspace ?? {}), [tab.workspaceKey]: tab.id },
    });
  }

  /** 每次创建独立 CLI 标签，允许同一工作区并行打开多个 Agent。 */
  openAgentTerminalTab(input: Parameters<typeof createAgentTerminalTab>[0]): void {
    const state = this.port.getState();
    const tab = createAgentTerminalTab(input);
    this.port.cancelPendingSessionOpen?.();
    this.port.patchState({
      chatTabs: [...state.chatTabs.filter((item) => item.id !== tab.id), tab],
      activeChatTabId: tab.id,
      activeWorkspaceKey: tab.workspaceKey,
      activeWorkspaceWorktree: tab.worktree,
      activeTabIdByWorkspace: { ...(state.activeTabIdByWorkspace ?? {}), [tab.workspaceKey]: tab.id },
    });
  }

  async openSession(sessionId: string): Promise<void> {
    const state = this.port.getState();
    const session = state.sessions.find((item) => item.id === sessionId);
    const key = session ? sessionWorkspaceKey(session) : undefined;
    const existing = state.chatTabs.find(
      (tab): tab is Extract<ChatWorkspaceTab, { kind: "session" }> => tab.kind === "session" && tab.sessionId === sessionId,
    );
    const tab = existing
      ? (key && existing.workspaceKey !== key ? { ...existing, workspaceKey: key } : existing)
      : createSessionTab(sessionId, key);
    const resolvedKey = key ?? resolveTabWorkspaceKey(tab, state.sessions, state.activeSession);
    const nextTabs = existing
      ? (tab === existing ? state.chatTabs : state.chatTabs.map((item) => item.id === existing.id ? tab : item))
      : [...state.chatTabs, tab];
    this.port.patchState({
      chatTabs: nextTabs,
      activeChatTabId: tab.id,
      activeWorkspaceKey: resolvedKey,
      ...(session ? { activeWorkspaceWorktree: session.worktree } : {}),
      activeTabIdByWorkspace: { ...(state.activeTabIdByWorkspace ?? {}), [resolvedKey]: tab.id },
    });
    if (state.activeSessionId !== sessionId) await this.port.openSession(sessionId);
  }

  async activate(tabId: string): Promise<void> {
    const state = this.port.getState();
    const tab = state.chatTabs.find((item) => item.id === tabId);
    if (!tab) return;
    const key = resolveTabWorkspaceKey(tab, state.sessions, state.activeSession);
    const targetSession = tab.kind === "session" ? state.sessions.find((item) => item.id === tab.sessionId) : undefined;
    const worktree = tab.kind === "session" ? targetSession?.worktree : tab.worktree;
    this.port.cancelPendingSessionOpen?.();
    this.port.patchState({
      activeChatTabId: tab.id,
      activeWorkspaceKey: key,
      activeWorkspaceWorktree: worktree,
      activeTabIdByWorkspace: { ...(state.activeTabIdByWorkspace ?? {}), [key]: tab.id },
    });
    if (tab.kind === "tool") return;
    if (tab.kind === "session") {
      if (state.activeSessionId !== tab.sessionId) await this.port.openSession(tab.sessionId);
      return;
    }
    if (state.activeChatTabId === tab.id && state.activeSessionId === null) return;
    this.activateDraft(tab);
  }

  close(tabId: string): void {
    const state = this.port.getState();
    const closingTab = state.chatTabs.find((tab) => tab.id === tabId);
    if (!closingTab) return;
    const closingKey = resolveTabWorkspaceKey(closingTab, state.sessions, state.activeSession);
    const beforeInWorkspace = filterTabsForWorkspace(state.chatTabs, closingKey, state.sessions, state.activeSession);
    const workspaceIndex = beforeInWorkspace.findIndex((tab) => tab.id === tabId);
    const tabs = state.chatTabs.filter((tab) => tab.id !== tabId);
    const remainingInWorkspace = beforeInWorkspace.filter((tab) => tab.id !== tabId);
    const nextByWorkspace = { ...(state.activeTabIdByWorkspace ?? {}) };
    if (nextByWorkspace[closingKey] === tabId) delete nextByWorkspace[closingKey];
    if (tabId !== state.activeChatTabId) {
      this.port.patchState({ chatTabs: tabs, activeTabIdByWorkspace: nextByWorkspace });
      return;
    }
    if (remainingInWorkspace.length === 0) {
      this.clearActiveChat(tabs, nextByWorkspace, closingKey);
      return;
    }
    this.port.cancelPendingSessionOpen?.();
    const next = remainingInWorkspace[Math.min(Math.max(workspaceIndex, 0), remainingInWorkspace.length - 1)]!;
    nextByWorkspace[closingKey] = next.id;
    this.port.patchState({
      chatTabs: tabs,
      activeChatTabId: next.id,
      activeWorkspaceKey: closingKey,
      activeTabIdByWorkspace: nextByWorkspace,
    });
    if (next.kind === "tool") return;
    if (next.kind === "session") {
      if (state.activeSessionId !== next.sessionId) void this.port.openSession(next.sessionId);
    } else {
      this.activateDraft(next);
    }
  }

  markActiveDraft(hasDraft: boolean): void {
    const state = this.port.getState();
    const active = state.chatTabs.find((tab) => tab.id === state.activeChatTabId);
    if (!active || active.kind === "tool" || active.hasDraft === hasDraft) return;
    this.port.patchState({ chatTabs: state.chatTabs.map((tab) => tab.id === active.id ? { ...active, hasDraft } : tab) });
  }

  async reconcile(sessions: ChatSessionItem[]): Promise<void> {
    const state = this.port.getState();
    const result = reconcileChatTabs(state.chatTabs, state.activeChatTabId, sessions);
    // 同步会话标签缓存的工作区键，确保重启恢复后能按真实工作区分桶。
    const enrichedTabs = result.tabs.map((tab) => {
      if (tab.kind !== "session") return tab;
      const found = sessions.find((item) => item.id === tab.sessionId);
      if (!found) return tab;
      const key = sessionWorkspaceKey(found);
      return tab.workspaceKey === key ? tab : { ...tab, workspaceKey: key };
    });
    if (!result.active) {
      this.clearActiveChat(enrichedTabs, {}, resolveActiveWorkspaceKey(state));
      return;
    }
    const activeTab = enrichedTabs.find((tab) => tab.id === result.activeTabId) ?? result.active;
    const activeKey = resolveTabWorkspaceKey(activeTab, sessions, state.activeSession);
    this.port.patchState({
      chatTabs: enrichedTabs,
      activeChatTabId: result.activeTabId,
      activeWorkspaceKey: activeKey,
      activeTabIdByWorkspace: { ...(state.activeTabIdByWorkspace ?? {}), [activeKey]: result.activeTabId },
    });
    if (activeTab.kind === "session" && (state.activeSessionId !== activeTab.sessionId || state.activeSession?.id !== activeTab.sessionId)) {
      await this.port.openSession(activeTab.sessionId);
    } else if (activeTab.kind === "draft" && (state.activeSessionId !== null || state.activeChatTabId !== result.activeTabId)) {
      this.activateDraft(activeTab);
    }
  }

  private activateDraft(tab: Extract<ChatWorkspaceTab, { kind: "draft" }>): void {
    const state = this.port.getState();
    const key = workspaceKeyFor(tab.projectId, tab.worktree?.id);
    this.port.trackLeavingActiveRun(null);
    this.port.detachActiveStream?.();
    writeStoredSessionId(null);
    writeStoredDraftActive(true);
    writeStoredDraftProjectId(tab.projectId);
    writeStoredDraftSectionId(tab.sectionId);
    cancelDraftExitTimer();
    const exitingDraft = state.draftSession?.id !== tab.id ? beginDraftExit(this.port, state.draftSession) : null;
    this.port.patchState({
      activeSessionId: null,
      activeSession: null,
      activeGoal: null,
      activeChatTabId: tab.id,
      activeWorkspaceKey: key,
      activeWorkspaceWorktree: tab.worktree,
      activeTabIdByWorkspace: { ...(state.activeTabIdByWorkspace ?? {}), [key]: tab.id },
      draftSession: createDraftSession(tab.projectId, tab.sectionId, tab.id),
      exitingDraftSession: exitingDraft,
      draftProjectId: tab.projectId,
      draftSectionId: tab.sectionId,
      draftWorktree: tab.worktree,
      draftSessionPreset: tab.sessionPreset,
      draftTeam: tab.team,
      runningRunId: null,
      pendingApproval: null,
      streamStatusNotice: "",
      degradedStream: null,
      errorMessage: "",
      workspaceConflict: false,
      handoffs: [],
    });
  }

  /** 收起当前工作区的最后一个标签后清除活动上下文，保留其他工作区标签与当前工作区位置。 */
  private clearActiveChat(
    remainingTabs: ChatWorkspaceTab[] = [],
    activeTabIdByWorkspace: Record<string, string> = {},
    activeWorkspaceKey?: string,
  ): void {
    this.port.cancelPendingSessionOpen?.();
    if (this.port.getState().activeSessionId) {
      this.port.trackLeavingActiveRun(null);
      this.port.detachActiveStream?.();
    }
    writeStoredSessionId(null);
    writeStoredDraftActive(false);
    this.port.patchState({
      chatTabs: remainingTabs,
      activeChatTabId: "",
      ...(activeWorkspaceKey ? { activeWorkspaceKey } : {}),
      activeTabIdByWorkspace,
      activeSessionId: null,
      activeSession: null,
      activeGoal: null,
      draftSession: null,
      exitingDraftSession: null,
      runningRunId: null,
      pendingApproval: null,
      pendingMessageJump: null,
      streamStatusNotice: "",
      degradedStream: null,
      errorMessage: "",
      workspaceConflict: false,
      handoffs: [],
    });
  }
}
