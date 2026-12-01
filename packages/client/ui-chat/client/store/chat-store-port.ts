// 聊天 Store 内部端口：核心壳向各动作模块暴露的最小状态与跨模块操作，避免模块互相直接依赖实现。
import type { AgentPermissionMode, AgentStepItem, ChatSessionDetail, ChatSessionWorktree, ChatStoreSnapshot } from "./chat-types";

export interface ChatSessionMetaPatch {
  title?: string;
  projectId?: string | null;
  sectionId?: string | null;
  /** 绑定工作树；null 表示解绑。 */
  worktreeId?: string | null;
  pinned?: boolean;
  archived?: boolean;
  unread?: boolean;
  muted?: boolean;
}

export interface ChatStorePort {
  getState(): ChatStoreSnapshot;
  patchState(patch: Partial<ChatStoreSnapshot>): void;
  refreshMeta(projectPath?: string): Promise<void>;
  trackLeavingActiveRun(nextSessionId: string | null): void;
  /** 切换会话或新建草稿时断开当前活动 SSE 流，防止后台流继续跨会话写状态。 */
  detachActiveStream?(): void;
  scheduleBackgroundRunPoll(): void;
  /** 标记会话的运行状态，用于左二栏工作转圈（开始/结束都立即反映）。 */
  markSessionRunning(sessionId: string, running: boolean): void;
  /** 用户已回应/已处理后撤掉会话的待确认/待回答徽标。 */
  markAttentionResolved(sessionId: string): void;
  /** 由 SSE 收尾触发轮次完成提醒；内部与轮询兜底去重。 */
  notifyRunFinished(sessionId: string): void;
  resumeRun(sessionId: string): Promise<void>;
  openSession(sessionId: string): Promise<void>;
  /** 切回草稿或收起活动标签时，阻止较早的会话请求覆盖当前选择。 */
  cancelPendingSessionOpen?(): void;
  updateSessionMeta(sessionId: string, patch: ChatSessionMetaPatch): Promise<ChatSessionDetail | null>;
  /** 重新读取会话目标；目标工具完成后由运行事件触发，不阻塞聊天流。 */
  refreshGoal(sessionId: string): Promise<void>;
  startNewChatDraft(options?: { projectId?: string | null; sectionId?: string | null; worktree?: ChatSessionWorktree }): void;
  sendMessage(text: string, skillIds?: string[]): Promise<void>;
  /** 根据本轮 Agent 工具/子智能体步骤自动联动右侧工作台（尊重跟随开关与本轮手动折叠）。 */
  applyAgentStepWorkbenchAction?(sessionId: string, messageId: string, step: AgentStepItem, previousStep?: AgentStepItem): void;
}

/** 供运行模块写权限时复用。 */
export type { AgentPermissionMode };
