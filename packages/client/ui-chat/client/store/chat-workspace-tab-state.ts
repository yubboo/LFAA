// 提供聊天标签的启动迁移与 Store 快照同步，避免主 Store 混入标签细节。
import type { ChatStoreSnapshot, ChatWorkspaceTab } from "./chat-types";
import { createInitialChatTabs, createSessionTab, readStoredChatTabs } from "./chat-workspace-tabs";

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

/** 新会话落库时把草稿标签替换为会话标签；其余活动会话则新开一个独立标签。 */
export function syncChatWorkspaceTabPatch(
  current: ChatStoreSnapshot,
  input: Partial<ChatStoreSnapshot>,
): Partial<ChatStoreSnapshot> {
  let patch = input;
  if (patch.activeSessionId) {
    const tabs = patch.chatTabs ?? current.chatTabs;
    const existing = tabs.find((tab) => tab.kind === "session" && tab.sessionId === patch.activeSessionId);
    if (existing) {
      patch = { ...patch, activeChatTabId: existing.id };
    } else {
      const activeId = patch.activeChatTabId ?? current.activeChatTabId;
      const activeTab = tabs.find((tab) => tab.id === activeId);
      const sessionTab = createSessionTab(patch.activeSessionId);
      const nextTabs = activeTab?.kind === "draft"
        ? tabs.map((tab) => tab.id === activeTab.id ? sessionTab : tab)
        : [...tabs, sessionTab];
      patch = { ...patch, chatTabs: nextTabs, activeChatTabId: sessionTab.id };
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
  const updateDraft = (tab: ChatWorkspaceTab): ChatWorkspaceTab => tab.id !== activeTab.id ? tab : {
    ...activeTab,
    ...(patch.draftProjectId !== undefined ? { projectId: patch.draftProjectId } : {}),
    ...(patch.draftSectionId !== undefined ? { sectionId: patch.draftSectionId } : {}),
    ...("draftWorktree" in patch ? { worktree: patch.draftWorktree } : {}),
    ...("draftSessionPreset" in patch ? { sessionPreset: patch.draftSessionPreset } : {}),
    ...("draftTeam" in patch ? { team: patch.draftTeam } : {}),
  };
  return { ...patch, chatTabs: tabs.map(updateDraft) };
}

