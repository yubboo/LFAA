// 管理中间聊天区的标签状态、旧版本迁移、会话激活与关闭行为。
import type { ChatSessionItem, ChatSessionWorktree, ChatWorkspaceTab } from "./chat-types";
import type { ChatStorePort } from "./chat-store-port";
import { writeStoredDraftActive, writeStoredDraftProjectId, writeStoredDraftSectionId, writeStoredSessionId } from "./chat-preferences";
import { beginDraftExit, cancelDraftExitTimer } from "./draft-session-exit";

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
export function createSessionTab(sessionId: string): Extract<ChatWorkspaceTab, { kind: "session" }> {
  return { id: `session:${sessionId}`, kind: "session", sessionId, hasDraft: false };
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
  return tab.kind === "draft"
    && typeof tab.draftId === "string"
    && (tab.projectId === null || typeof tab.projectId === "string")
    && (tab.sectionId === null || typeof tab.sectionId === "string")
    && typeof tab.hasDraft === "boolean";
}

/** 读取并验证持久化标签；损坏或不支持的记录交给旧版迁移路径处理。 */
export function readStoredChatTabs(): { tabs: ChatWorkspaceTab[]; activeTabId: string } | null {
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
    if (tabs.length === 0) return record.activeTabId === "" ? { tabs, activeTabId: "" } : null;
    return { tabs, activeTabId: tabs.some((tab) => tab.id === record.activeTabId) ? record.activeTabId : tabs[0]!.id };
  } catch {
    return null;
  }
}

/** 持久化当前顺序和活动标签，浏览器存储不可用时静默降级。 */
export function writeStoredChatTabs(tabs: ChatWorkspaceTab[], activeTabId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHAT_TABS_KEY, JSON.stringify({ version: 1, tabs, activeTabId }));
  } catch {
    // 忽略存储配额限制。
  }
}

/** 把会话详情列表应用到标签：移除失效项，并恢复一个仍有效的活动标签。 */
export function reconcileChatTabs(tabs: ChatWorkspaceTab[], activeTabId: string, sessions: ChatSessionItem[]) {
  const sessionIds = new Set(sessions.filter((item) => !item.archived).map((item) => item.id));
  const nextTabs = tabs.filter((tab) => tab.kind === "draft" || sessionIds.has(tab.sessionId));
  if (nextTabs.length === 0) return { tabs: nextTabs, activeTabId: "", active: undefined };
  const active = nextTabs.find((tab) => tab.id === activeTabId) ?? nextTabs[0]!;
  return { tabs: nextTabs, activeTabId: active.id, active };
}

/** 标签动作只调用 Store 内部端口；中间聊天区与服务端会话列表保持单一状态所有者。 */
export class ChatWorkspaceTabActions {
  constructor(private readonly port: ChatStorePort) {}

  async openSession(sessionId: string): Promise<void> {
    const state = this.port.getState();
    const existing = state.chatTabs.find((tab) => tab.kind === "session" && tab.sessionId === sessionId);
    const tab = existing ?? createSessionTab(sessionId);
    this.port.patchState({
      chatTabs: existing ? state.chatTabs : [...state.chatTabs, tab],
      activeChatTabId: tab.id,
    });
    if (state.activeSessionId !== sessionId) await this.port.openSession(sessionId);
  }

  async activate(tabId: string): Promise<void> {
    const state = this.port.getState();
    const tab = state.chatTabs.find((item) => item.id === tabId);
    if (!tab) return;
    this.port.patchState({ activeChatTabId: tab.id });
    if (tab.kind === "session") {
      if (state.activeSessionId !== tab.sessionId) await this.port.openSession(tab.sessionId);
      return;
    }
    if (state.activeChatTabId === tab.id && state.activeSessionId === null) return;
    this.activateDraft(tab);
  }

  close(tabId: string): void {
    const state = this.port.getState();
    const index = state.chatTabs.findIndex((tab) => tab.id === tabId);
    if (index < 0) return;
    const tabs = state.chatTabs.filter((tab) => tab.id !== tabId);
    if (tabs.length === 0) {
      this.clearActiveChat();
      return;
    }
    if (tabId !== state.activeChatTabId) {
      this.port.patchState({ chatTabs: tabs });
      return;
    }
    const next = tabs[Math.min(index, tabs.length - 1)]!;
    this.port.patchState({ chatTabs: tabs, activeChatTabId: next.id });
    if (next.kind === "session") {
      if (state.activeSessionId !== next.sessionId) void this.port.openSession(next.sessionId);
    } else {
      this.activateDraft(next);
    }
  }

  markActiveDraft(hasDraft: boolean): void {
    const state = this.port.getState();
    const active = state.chatTabs.find((tab) => tab.id === state.activeChatTabId);
    if (!active || active.hasDraft === hasDraft) return;
    this.port.patchState({ chatTabs: state.chatTabs.map((tab) => tab.id === active.id ? { ...active, hasDraft } : tab) });
  }

  async reconcile(sessions: ChatSessionItem[]): Promise<void> {
    const state = this.port.getState();
    const result = reconcileChatTabs(state.chatTabs, state.activeChatTabId, sessions);
    if (!result.active) {
      this.clearActiveChat();
      return;
    }
    this.port.patchState({ chatTabs: result.tabs, activeChatTabId: result.activeTabId });
    if (result.active.kind === "session" && state.activeSessionId !== result.active.sessionId) {
      await this.port.openSession(result.active.sessionId);
    } else if (result.active.kind === "draft" && (state.activeSessionId !== null || state.activeChatTabId !== result.activeTabId)) {
      this.activateDraft(result.active);
    }
  }

  private activateDraft(tab: Extract<ChatWorkspaceTab, { kind: "draft" }>): void {
    const state = this.port.getState();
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

  /** 收起唯一聊天标签后清除活动上下文，但保留会话历史与后台运行。 */
  private clearActiveChat(): void {
    if (this.port.getState().activeSessionId) {
      this.port.trackLeavingActiveRun(null);
      this.port.detachActiveStream?.();
    }
    writeStoredSessionId(null);
    writeStoredDraftActive(false);
    this.port.patchState({
      chatTabs: [],
      activeChatTabId: "",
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
