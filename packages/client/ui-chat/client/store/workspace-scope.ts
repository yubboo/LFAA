// 按 Orca WorkspaceLayoutModel 语义计算工作区键并筛选归属当前工作区的标签。
import type { ChatSessionDetail, ChatSessionItem, ChatSessionWorktree, ChatStoreSnapshot, ChatWorkspaceTab } from "./chat-types";

export const STANDALONE_WORKSPACE_KEY = "standalone";

/** 把项目与可选工作树折叠为稳定工作区键：主工作区与 linked worktree 严格区分。 */
export function workspaceKeyFor(projectId: string | null | undefined, worktreeId?: string | null): string {
  if (!projectId) return STANDALONE_WORKSPACE_KEY;
  return worktreeId ? `project:${projectId}:wt:${worktreeId}` : `project:${projectId}:main`;
}

/** 反向解析工作区键，供恢复空工作区或同步项目上下文使用。 */
export function parseWorkspaceKey(key: string | undefined): { projectId: string | null; worktreeId?: string } {
  if (!key || key === STANDALONE_WORKSPACE_KEY) return { projectId: null };
  if (key.startsWith("project:")) {
    const body = key.slice("project:".length);
    const wtIndex = body.indexOf(":wt:");
    if (wtIndex > 0) {
      return { projectId: body.slice(0, wtIndex), worktreeId: body.slice(wtIndex + 4) };
    }
    if (body.endsWith(":main")) {
      return { projectId: body.slice(0, -":main".length) };
    }
  }
  return { projectId: null };
}

/** 解析单个会话所属的工作区键。 */
export function sessionWorkspaceKey(session: Pick<ChatSessionItem, "projectId" | "worktree">): string {
  return workspaceKeyFor(session.projectId, session.worktree?.id);
}

/** 解析标签所属的工作区键：会话标签优先取最新会话元数据，加载前退回缓存键。 */
export function resolveTabWorkspaceKey(
  tab: ChatWorkspaceTab,
  sessions: readonly ChatSessionItem[] = [],
  activeSession?: ChatSessionDetail | null,
): string {
  if (tab.kind === "tool") return tab.workspaceKey;
  if (tab.kind === "draft") return workspaceKeyFor(tab.projectId, tab.worktree?.id);
  if (activeSession?.id === tab.sessionId) return sessionWorkspaceKey(activeSession);
  const found = sessions.find((item) => item.id === tab.sessionId);
  if (found) return sessionWorkspaceKey(found);
  return tab.workspaceKey ?? STANDALONE_WORKSPACE_KEY;
}

/** 解析当前激活工作区键：显式 activeWorkspaceKey 优先，其次回退到当前活动标签归属。 */
export function resolveActiveWorkspaceKey(
  state: Pick<ChatStoreSnapshot, "chatTabs" | "activeChatTabId" | "sessions" | "activeSession" | "activeWorkspaceKey" | "draftProjectId" | "draftWorktree">,
): string {
  if (state.activeWorkspaceKey) return state.activeWorkspaceKey;
  const activeTab = state.chatTabs.find((tab) => tab.id === state.activeChatTabId);
  if (activeTab) return resolveTabWorkspaceKey(activeTab, state.sessions, state.activeSession);
  return workspaceKeyFor(state.draftProjectId, state.draftWorktree?.id);
}

/** 只保留归属指定工作区的标签，保持原有视觉顺序。 */
export function filterTabsForWorkspace(
  tabs: readonly ChatWorkspaceTab[],
  workspaceKey: string,
  sessions: readonly ChatSessionItem[] = [],
  activeSession?: ChatSessionDetail | null,
): ChatWorkspaceTab[] {
  return tabs.filter((tab) => resolveTabWorkspaceKey(tab, sessions, activeSession) === workspaceKey);
}

/** 解析指定工作区对应的工作树对象（若当前处于主工作区或无项目则返回 undefined）。 */
export function resolveActiveWorkspaceWorktree(
  state: Pick<ChatStoreSnapshot, "chatTabs" | "activeChatTabId" | "sessions" | "activeSession" | "activeWorkspaceKey" | "activeWorkspaceWorktree" | "draftWorktree">,
): ChatSessionWorktree | undefined {
  const activeTab = state.chatTabs.find((tab) => tab.id === state.activeChatTabId);
  if (activeTab?.kind === "draft" || activeTab?.kind === "tool") return activeTab.worktree;
  if (activeTab?.kind === "session") {
    if (state.activeSession?.id === activeTab.sessionId) return state.activeSession.worktree;
    const found = state.sessions.find((item) => item.id === activeTab.sessionId);
    if (found) return found.worktree;
  }
  const parsed = parseWorkspaceKey(state.activeWorkspaceKey);
  if (!parsed.worktreeId) return undefined;
  if (state.activeWorkspaceWorktree?.id === parsed.worktreeId) return state.activeWorkspaceWorktree;
  return state.sessions.find((item) => item.worktree?.id === parsed.worktreeId)?.worktree;
}
