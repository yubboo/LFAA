// 持久多 Agent Worker 委派步骤卡片：在主会话时间线内展示子会话执行器、工作树分支与实时状态，支持点击直达子会话或停止。
import { memo, useState } from "react";
import { IconAlertCircle, IconArrowUpRight, IconCheck, IconGitBranch, IconLoader2, IconPlayerStop, IconRobot } from "@tabler/icons-react";
import type { AgentStepItem } from "../store/chat-types";
import { fetchJson } from "../store/chat-http";
import styles from "./Worker-Delegation-Card.module.css";

export interface ParsedWorkerDelegation {
  delegationId?: string | undefined;
  childSessionId?: string | undefined;
  agentLabel: string;
  task: string;
  worktreeBranch?: string | undefined;
  status: "running" | "completed" | "failed" | "stopped" | "unknown";
  error?: string | undefined;
}

function safeParseJson(raw?: string): Record<string, unknown> | null {
  if (!raw?.trim()) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function formatExecutorLabel(agentId: unknown, isZh: boolean): string {
  if (typeof agentId !== "string" || !agentId.trim()) return isZh ? "内建 Agent" : "Built-in Agent";
  const trimmed = agentId.trim();
  if (trimmed.startsWith("cli:")) {
    const raw = trimmed.slice(4);
    if (raw === "codex") return "Codex";
    if (raw === "claude") return "Claude Code";
    return raw.toUpperCase();
  }
  return trimmed;
}

/** 从 delegate_worker 工具步骤的参数与返回预览中提取可展示的子会话信息。 */
export function parseWorkerDelegationStep(step: AgentStepItem, isZh: boolean): ParsedWorkerDelegation {
  const args = safeParseJson(step.argsPreview);
  const result = safeParseJson(step.resultPreview);
  const worktreeObj = result?.worktree && typeof result.worktree === "object"
    ? (result.worktree as Record<string, unknown>)
    : null;
  const worktreeBranch = (typeof worktreeObj?.branch === "string" && worktreeObj.branch)
    || (typeof args?.worktreeBranch === "string" && args.worktreeBranch)
    || undefined;
  const rawStatus = typeof result?.status === "string" ? result.status : "";
  const status: ParsedWorkerDelegation["status"] =
    rawStatus === "completed" || rawStatus === "failed" || rawStatus === "stopped" || rawStatus === "running" || rawStatus === "unknown"
      ? rawStatus
      : step.status === "error"
        ? "failed"
        : step.status === "done"
          ? "completed"
          : "running";
  const task = (typeof result?.task === "string" && result.task.trim())
    || (typeof args?.task === "string" && args.task.trim())
    || step.title
    || (isZh ? "子会话任务" : "Worker task");
  return {
    delegationId: typeof result?.delegationId === "string" ? result.delegationId : undefined,
    childSessionId: typeof result?.childSessionId === "string" ? result.childSessionId : undefined,
    agentLabel: formatExecutorLabel(result?.agentId ?? args?.agentId, isZh),
    task,
    worktreeBranch,
    status,
    error: typeof result?.error === "string" && result.error ? result.error : undefined,
  };
}

export function isWorkerDelegationStep(step: AgentStepItem): boolean {
  return step.toolName === "delegate_worker";
}

/** 主会话时间线里的持久 Worker 卡片：点击打开子会话标签，运行中可直接停止。 */
export const WorkerDelegationCard = memo(function WorkerDelegationCard({
  step,
  isZh,
  onOpenSession,
}: {
  step: AgentStepItem;
  isZh: boolean;
  onOpenSession?: ((sessionId: string) => void) | undefined;
}) {
  const parsed = parseWorkerDelegationStep(step, isZh);
  const [stopping, setStopping] = useState(false);
  const [stoppedLocally, setStoppedLocally] = useState(false);

  const status = stoppedLocally ? "stopped" : parsed.status;
  const running = status === "running";
  const statusText = status === "running"
    ? (isZh ? "运行中" : "Running")
    : status === "completed"
      ? (isZh ? "已完成" : "Completed")
      : status === "failed"
        ? (isZh ? "失败" : "Failed")
        : status === "stopped"
          ? (isZh ? "已停止" : "Stopped")
          : (isZh ? "状态未知" : "Unknown");

  const handleStop = async () => {
    if (!parsed.delegationId || stopping) return;
    setStopping(true);
    try {
      await fetchJson(`/api/delegations/${encodeURIComponent(parsed.delegationId)}/stop`, { method: "POST" });
      setStoppedLocally(true);
    } catch {
      // 失败时保持原状态，等待轮询校正。
    } finally {
      setStopping(false);
    }
  };

  return (
    <div className={styles.card} data-worker-card={parsed.delegationId ?? step.id} data-status={status}>
      <div className={styles.main}>
        <span className={styles.iconWrap} aria-hidden="true">
          {running ? <IconLoader2 size={15} className={styles.spin} /> : <IconRobot size={15} />}
        </span>
        <div className={styles.body}>
          <div className={styles.header}>
            <span className={styles.executor}>{parsed.agentLabel}</span>
            {parsed.worktreeBranch && (
              <span className={styles.branch}>
                <IconGitBranch size={12} aria-hidden="true" />
                <span>{parsed.worktreeBranch}</span>
              </span>
            )}
            <span className={styles.status} data-status={status}>
              {status === "completed" && <IconCheck size={12} aria-hidden="true" />}
              {status === "failed" && <IconAlertCircle size={12} aria-hidden="true" />}
              <span>{statusText}</span>
            </span>
          </div>
          <p className={styles.task} title={parsed.task}>{parsed.task}</p>
          {parsed.error && <p className={styles.error}>{parsed.error}</p>}
        </div>
      </div>

      <div className={styles.actions}>
        {running && parsed.delegationId && (
          <button
            type="button"
            className={styles.stopBtn}
            disabled={stopping}
            onClick={() => void handleStop()}
          >
            <IconPlayerStop size={13} aria-hidden="true" />
            <span>{isZh ? "停止" : "Stop"}</span>
          </button>
        )}
        {parsed.childSessionId && onOpenSession && (
          <button
            type="button"
            className={styles.openBtn}
            onClick={() => onOpenSession(parsed.childSessionId!)}
          >
            <span>{isZh ? "打开会话" : "Open session"}</span>
            <IconArrowUpRight size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
});
