// 工作区卡片辅助函数：汇总卡片运行/待处理状态、父子谱系排序与子会话执行器徽标。
import type { WorkbenchChatProvider, WorkbenchChatSessionSummary, WorkbenchSessionWorktree } from "../../contract/index";

/** 把同工作区内的子会话紧跟在父会话之后，构成 Orca 风格的父子谱系缩进。 */
export function orderSessionsWithLineage(
  sessions: WorkbenchChatSessionSummary[],
): Array<{ session: WorkbenchChatSessionSummary; isChild: boolean }> {
  const byId = new Set(sessions.map((item) => item.id));
  const childrenByParent = new Map<string, WorkbenchChatSessionSummary[]>();
  const roots: WorkbenchChatSessionSummary[] = [];
  for (const session of sessions) {
    if (session.parentSessionId && byId.has(session.parentSessionId)) {
      const list = childrenByParent.get(session.parentSessionId) ?? [];
      list.push(session);
      childrenByParent.set(session.parentSessionId, list);
    } else {
      roots.push(session);
    }
  }
  const ordered: Array<{ session: WorkbenchChatSessionSummary; isChild: boolean }> = [];
  for (const root of roots) {
    ordered.push({ session: root, isChild: false });
    const children = childrenByParent.get(root.id);
    if (children) {
      for (const child of children) ordered.push({ session: child, isChild: true });
    }
  }
  return ordered;
}

/** 汇总工作区卡片内所有会话的运行态与待确认/待回答状态，卡片折叠时仍可感知后台进度。 */
export function rollupWorkspaceCardStatus(
  sessions: readonly WorkbenchChatSessionSummary[],
  chatProvider?: Pick<WorkbenchChatProvider<unknown>, "isSessionRunning" | "getSessionAttention"> | null,
): { working: boolean; attention: "approval" | "question" | null } {
  let working = false;
  let attention: "approval" | "question" | null = null;
  for (const session of sessions) {
    if (session.draft) continue;
    if (chatProvider?.isSessionRunning?.(session.id)) working = true;
    if (!session.muted) {
      const itemAttention = chatProvider?.getSessionAttention?.(session.id) ?? null;
      if (itemAttention === "approval") attention = "approval";
      else if (itemAttention === "question" && !attention) attention = "question";
    }
  }
  return { working, attention };
}

/** 格式化子会话的执行器与异常委派短徽标（如 codex / codex · 失败），常态内建会话不额外噪音。 */
export function formatSessionExecutorBadge(session: WorkbenchChatSessionSummary): string | undefined {
  const executor = session.agentId?.startsWith("cli:") ? session.agentId.slice(4) : undefined;
  const status = session.delegationStatus === "failed"
    ? "失败"
    : session.delegationStatus === "stopped"
      ? "已停止"
      : undefined;
  if (executor && status) return `${executor} · ${status}`;
  return executor ?? status;
}

/** 格式化工作树卡片右侧的实时变更与提交领先提示（干净且无领先时返回 undefined）。 */
export function formatWorktreeStatusHint(
  worktree?: Pick<WorkbenchSessionWorktree, "exists" | "dirtyCount" | "ahead" | "behind">,
): string | undefined {
  if (!worktree || worktree.exists === false) return undefined;
  const parts: string[] = [];
  if (typeof worktree.dirtyCount === "number" && worktree.dirtyCount > 0) parts.push(`±${worktree.dirtyCount}`);
  if (typeof worktree.ahead === "number" && worktree.ahead > 0) parts.push(`↑${worktree.ahead}`);
  return parts.length > 0 ? parts.join(" ") : undefined;
}
