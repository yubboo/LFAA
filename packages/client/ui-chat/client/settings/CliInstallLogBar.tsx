// CLI 代理安装/升级/卸载流式日志条：展示实时进度、可折叠终端输出、取消与关闭操作。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { useEffect, useRef, useState } from "react";
import { IconAlertCircle, IconCheck, IconChevronDown, IconChevronRight, IconLoader2, IconX } from "@tabler/icons-react";
import type { CliAgentInstallTaskSnapshot } from "./cli-agents-client";
import styles from "./CliInstallLogBar.module.css";

interface CliInstallLogBarProps {
  isZh: boolean;
  task: CliAgentInstallTaskSnapshot;
  onCancel: (taskId: string) => void;
  onDismiss: (agentId: string) => void;
}

function actionLabel(action: CliAgentInstallTaskSnapshot["action"], isZh: boolean): string {
  if (action === "update") return isZh ? "升级" : "Update";
  if (action === "uninstall") return isZh ? "卸载" : "Uninstall";
  return isZh ? "安装" : "Install";
}

function statusText(task: CliAgentInstallTaskSnapshot, isZh: boolean): string {
  const act = actionLabel(task.action, isZh);
  if (task.status === "running") return isZh ? `正在${act}…` : `${act}ing…`;
  if (task.status === "succeeded") return isZh ? `${act}完成` : `${act} succeeded`;
  if (task.status === "cancelled") return isZh ? `${act}已取消` : `${act} cancelled`;
  return isZh ? `${act}失败${task.error ? `：${task.error}` : ""}` : `${act} failed${task.error ? `: ${task.error}` : ""}`;
}

export function CliInstallLogBar({ isZh, task, onCancel, onDismiss }: CliInstallLogBarProps) {
  const [showLogs, setShowLogs] = useState(task.status === "running" || task.status === "failed");
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (task.status === "failed") setShowLogs(true);
  }, [task.status]);

  useEffect(() => {
    if (showLogs && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [showLogs, task.logs.length]);

  const barClass = task.status === "failed"
    ? `${styles.bar} ${styles.barFailed}`
    : task.status === "succeeded"
      ? `${styles.bar} ${styles.barSucceeded}`
      : styles.bar;

  return (
    <div className={barClass} role="status" aria-live="polite">
      <div className={styles.header}>
        <span className={styles.status}>
          {task.status === "running" && <IconLoader2 size={14} className={styles.spinner} aria-hidden="true" />}
          {task.status === "succeeded" && <IconCheck size={14} className={styles.okIcon} aria-hidden="true" />}
          {(task.status === "failed" || task.status === "cancelled") && (
            <IconAlertCircle size={14} className={styles.errIcon} aria-hidden="true" />
          )}
          <span>{statusText(task, isZh)}</span>
        </span>

        <div className={styles.actions}>
          {task.logs.length > 0 && (
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => setShowLogs((prev) => !prev)}
            >
              {showLogs ? <IconChevronDown size={12} aria-hidden="true" /> : <IconChevronRight size={12} aria-hidden="true" />}
              <span>{isZh ? "日志" : "Logs"}</span>
            </button>
          )}
          {task.status === "running" ? (
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => onCancel(task.id)}
            >
              <IconX size={12} aria-hidden="true" />
              <span>{isZh ? "取消" : "Cancel"}</span>
            </button>
          ) : (
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => onDismiss(task.agentId)}
            >
              <IconX size={12} aria-hidden="true" />
              <span>{isZh ? "关闭" : "Dismiss"}</span>
            </button>
          )}
        </div>
      </div>

      {showLogs && task.logs.length > 0 && (
        <pre ref={logRef} className={styles.logBox}>
          {task.logs.join("\n")}
        </pre>
      )}
    </div>
  );
}
