// 聊天区状态切片：只挑中央会话区真正用到的字段，会话列表、提醒、规则等变化不再带动整块聊天区重渲染。
// 单独成文件是为了让 ChatWorkspace 只保留装配逻辑，切片字段与订阅口径在一处维护。
import type { ChatStoreSnapshot, ChatWorkspaceTab } from "../store/chat-types";
import { resolveChatWorkspaceScope } from "../store/chat-workspace-tab-state";
import { resolveActiveWorkspaceKey } from "../store/workspace-scope";

/** 中央聊天区的订阅切片；`activeSession` 仍会随流式增量变化，正文必须重绘。 */
export function selectWorkspaceSlice(s: ChatStoreSnapshot) {
  const scope = resolveChatWorkspaceScope(s);
  const workspaceKey = resolveActiveWorkspaceKey(s);
  const activeTab = s.chatTabs.find((tab) => tab.id === s.activeChatTabId);
  const sessionId = activeTab?.kind === "session" ? activeTab.sessionId : null;
  const session = sessionId && s.activeSession?.id === sessionId ? s.activeSession : null;
  return {
    activeSession: session,
    activeSessionId: sessionId,
    activeChatTabId: s.activeChatTabId,
    workspaceKey,
    splitTool: s.splitToolByWorkspace?.[workspaceKey] ?? null,
    workspaceProjectId: scope?.projectId ?? null,
    workspaceWorktree: scope?.worktree,
    hasOpenChat: s.chatTabs.some((tab) => tab.id === s.activeChatTabId),
    activeToolTab: activeTab?.kind === "tool" ? activeTab : null,
    activeDraftId: s.chatTabs.find((tab): tab is Extract<ChatWorkspaceTab, { kind: "draft" }> => tab.id === s.activeChatTabId && tab.kind === "draft")?.draftId ?? null,
    loaded: s.loaded,
    draftProjectId: s.draftProjectId,
    draftWorktree: s.draftWorktree,
    draftTeam: s.draftTeam,
    // 快照里 submittingMessage 声明为可选；切片收窄成布尔，供只接受 boolean 的输入栏切片复用。
    submittingMessage: s.submittingMessage === true,
    runningRunId: session ? s.runningRunId : null,
    filePreviewTabs: s.filePreviewTabs,
    activeFilePreviewId: s.activeFilePreviewId,
    profiles: s.profiles,
    activeProfileId: s.activeProfileId,
    // 输入栏的 @ 提及、外部插入与排队消息都由这几项驱动，缺一会让输入框在挂载时报错。
    sessions: s.sessions,
    // 可选字段在切片里收窄成可空值：输入栏只接受 `null` 表示空，不接受 `undefined`。
    pendingComposerInsert: s.pendingComposerInsert ?? null,
    queuedMessages: s.queuedMessages,
    permissionMode: s.permissionMode,
    reasoningLevel: s.reasoningLevel,
    memoriesCount: s.memories.length,
    generalSettings: s.generalSettings,
    pendingApproval: s.pendingApproval,
    pendingMessageJump: s.pendingMessageJump,
    handoffs: s.handoffs,
    activeGoal: s.activeGoal,
    streamStatusNotice: s.streamStatusNotice,
    degradedStream: s.degradedStream,
    errorMessage: s.errorMessage,
    workspaceConflict: s.workspaceConflict,
  };
}

/** 切片类型，供组件内部标注使用。 */
export type WorkspaceSlice = ReturnType<typeof selectWorkspaceSlice>;
