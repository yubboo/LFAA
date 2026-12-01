// 提供聊天标签的启动迁移与 Store 快照同步，避免主 Store 混入标签细节。
import type { ChatStoreSnapshot, ChatWorkspaceTab } from "./chat-types";
import { createInitialChatTabs, createSessionTab, readStoredChatTabs, writeStoredChatTabs } from "./chat-workspace-tabs";
import { parseWorkspaceKey, resolveTabWorkspaceKey, sessionWorkspaceKey, workspaceKeyFor } from "./workspace-scope";

/** 仅当标签或工作区焦点记忆变化时写盘，避免流式正文更新触发 localStorage 写入。 */
export function persistChatTabsIfChanged(patch: Partial<ChatStoreSnapshot>, state: ChatStoreSnapshot): void {
  if (
    patch.chatTabs === undefined
    && patch.activeChatTabId === undefined
    && patch.activeWorkspaceKey === undefined
    && patch.activeTabIdByWorkspace === undefined
    && patch.splitToolByWorkspace === undefined
  ) return;
  writeStoredChatTabs(state.chatTabs, state.activeChatTabId, {
    activeWorkspaceKey: state.activeWorkspaceKey,
    activeTabIdByWorkspace: state.activeTabIdByWorkspace,
    splitToolByWorkspace: state.splitToolByWorkspace,
  });
}

/** 只投影活动标签自己的上下文；会话详情尚未加载时不借用其他标签的草稿。 */
export function resolveChatWorkspaceScope(
  state: Pick<ChatStoreSnapshot, "chatTabs" | "activeChatTabId" | "activeSession" | "activeWorkspaceKey" | "activeWorkspaceWorktree">,
) {
  const tab = state.chatTabs.find((item) => item.id === state.activeChatTabId);
  if (!tab) {
    if (!state.activeChatTabId && state.activeWorkspaceKey) {
      const parsed = parseWorkspaceKey(state.activeWorkspaceKey);
      return {
        projectId: parsed.projectId,
        worktree: parsed.worktreeId && state.activeWorkspaceWorktree?.id === parsed.worktreeId
          ? state.activeWorkspaceWorktree
          : undefined,
      };
    }
    return null;
  }
  if (tab.kind === "draft" || tab.kind === "tool") return { projectId: tab.projectId, worktree: tab.worktree };
  if (state.activeSession?.id !== tab.sessionId) return null;
  return { projectId: state.activeSession.projectId, worktree: state.activeSession.worktree };
}

/** 旧单会话偏好与新标签持久化的统一恢复结果。 */
export function restoreChatWorkspaceTabState(input: {
  stored: ReturnType<typeof readStoredChatTabs>;
  legacySessionId: string | null;
  legacyDraftActive: boolean;
  projectId: string | null;
  sectionId: string | null;
}) {
  const tabsState = input.stored ?? createInitialChatTabs({
    sessionId: input.legacySessionId,
    projectId: input.projectId,
    sectionId: input.sectionId,
  });
  const active = tabsState.tabs.find((tab) => tab.id === tabsState.activeTabId);
  return {
    tabsState,
    sessionId: active?.kind === "session" ? active.sessionId : null,
    activeDraftTab: active?.kind === "draft" ? active : undefined,
    restoreDraftLine: active?.kind === "draft" && (Boolean(input.stored) || input.legacyDraftActive),
  };
}

/** 新会话落库时把草稿标签替换为会话标签，并同步工作区焦点与记忆表。 */
export function syncChatWorkspaceTabPatch(
  current: ChatStoreSnapshot,
  input: Partial<ChatStoreSnapshot>,
): Partial<ChatStoreSnapshot> {
  let patch = input;
  const sessions = patch.sessions ?? current.sessions ?? [];
  const activeSession = "activeSession" in patch ? patch.activeSession : current.activeSession;
  if (patch.activeSessionId) {
    const tabs = patch.chatTabs ?? current.chatTabs;
    const sessionMeta = activeSession?.id === patch.activeSessionId
      ? activeSession
      : sessions.find((item) => item.id === patch.activeSessionId);
    const key = sessionMeta ? sessionWorkspaceKey(sessionMeta) : undefined;
    const existing = tabs.find(
      (tab): tab is Extract<ChatWorkspaceTab, { kind: "session" }> => tab.kind === "session" && tab.sessionId === patch.activeSessionId,
    );
    if (existing) {
      const updated = key && existing.workspaceKey !== key ? { ...existing, workspaceKey: key } : existing;
      const nextTabs = updated === existing ? tabs : tabs.map((item) => item.id === existing.id ? updated : item);
      const resolvedKey = key ?? resolveTabWorkspaceKey(updated, sessions, activeSession);
      patch = {
        ...patch,
        ...(nextTabs !== tabs ? { chatTabs: nextTabs } : {}),
        activeChatTabId: updated.id,
        activeWorkspaceKey: resolvedKey,
        ...(sessionMeta ? { activeWorkspaceWorktree: sessionMeta.worktree } : {}),
        activeTabIdByWorkspace: { ...(patch.activeTabIdByWorkspace ?? current.activeTabIdByWorkspace ?? {}), [resolvedKey]: updated.id },
      };
    } else {
      const activeId = patch.activeChatTabId ?? current.activeChatTabId;
      const activeTab = tabs.find((tab) => tab.id === activeId);
      const sessionTab = createSessionTab(patch.activeSessionId, key);
      const nextTabs = activeTab?.kind === "draft"
        ? tabs.map((tab) => tab.id === activeTab.id ? sessionTab : tab)
        : [...tabs, sessionTab];
      const resolvedKey = key ?? resolveTabWorkspaceKey(sessionTab, sessions, activeSession);
      patch = {
        ...patch,
        chatTabs: nextTabs,
        activeChatTabId: sessionTab.id,
        activeWorkspaceKey: resolvedKey,
        ...(sessionMeta ? { activeWorkspaceWorktree: sessionMeta.worktree } : {}),
        activeTabIdByWorkspace: { ...(patch.activeTabIdByWorkspace ?? current.activeTabIdByWorkspace ?? {}), [resolvedKey]: sessionTab.id },
      };
    }
  }

  const activeTabId = patch.activeChatTabId ?? current.activeChatTabId;
  const draftFieldsChanged = "draftProjectId" in patch
    || "draftSectionId" in patch
    || "draftWorktree" in patch
    || "draftSessionPreset" in patch
    || "draftTeam" in patch;
  if (!draftFieldsChanged) return patch;
  const tabs = patch.chatTabs ?? current.chatTabs;
  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  if (activeTab?.kind !== "draft") return patch;
  const nextDraft: Extract<ChatWorkspaceTab, { kind: "draft" }> = {
    ...activeTab,
    ...(patch.draftProjectId !== undefined ? { projectId: patch.draftProjectId } : {}),
    ...(patch.draftSectionId !== undefined ? { sectionId: patch.draftSectionId } : {}),
    ...("draftWorktree" in patch ? { worktree: patch.draftWorktree } : {}),
    ...("draftSessionPreset" in patch ? { sessionPreset: patch.draftSessionPreset } : {}),
    ...("draftTeam" in patch ? { team: patch.draftTeam } : {}),
  };
  const nextKey = workspaceKeyFor(nextDraft.projectId, nextDraft.worktree?.id);
  return {
    ...patch,
    chatTabs: tabs.map((tab) => tab.id !== activeTab.id ? tab : nextDraft),
    activeWorkspaceKey: nextKey,
    activeWorkspaceWorktree: nextDraft.worktree,
    activeTabIdByWorkspace: { ...(patch.activeTabIdByWorkspace ?? current.activeTabIdByWorkspace ?? {}), [nextKey]: nextDraft.id },
  };
}

