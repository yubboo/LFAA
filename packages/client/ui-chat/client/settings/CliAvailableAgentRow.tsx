// 设置中心「可安装 CLI 代理」单行条目：支持一键受管安装、实时安装日志与复制命令兜底。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { IconCopy, IconDownload, IconExternalLink, IconLoader2 } from "@tabler/icons-react";
import type { CliAgentInstallTaskSnapshot, CliAgentSnapshot } from "./cli-agents-client";
import { CliInstallLogBar } from "./CliInstallLogBar";
import styles from "./CliAgentsPanel.module.css";

interface CliAvailableAgentRowProps {
  agent: CliAgentSnapshot;
  isZh: boolean;
  task: CliAgentInstallTaskSnapshot | null;
  onInstall: (agent: CliAgentSnapshot) => void;
  onCopyInstallHint: (agent: CliAgentSnapshot) => void;
  onCancelTask: (taskId: string) => void;
  onDismissTask: (agentId: string) => void;
}

export function CliAvailableAgentRow({
  agent,
  isZh,
  task,
  onInstall,
  onCopyInstallHint,
  onCancelTask,
  onDismissTask,
}: CliAvailableAgentRowProps) {
  const isRunning = task?.status === "running";

  return (
    <div className={styles.item}>
      <div className={styles.row}>
        <div className={styles.main}>
          <div className={styles.titleLine}>
            <span className={styles.name}>{agent.name}</span>
            {agent.supportsChat && (
              <span className={`${styles.badge} ${styles.badgeAccent}`}>{isZh ? "支持聊天" : "Chat"}</span>
            )}
            <span className={styles.badge}>CLI</span>
          </div>
          <span className={styles.cmdLine}>{agent.packageName ?? agent.installHint}</span>
        </div>

        <div className={styles.controls}>
          {agent.canAutoInstall && (
            <button
              type="button"
              className={`${styles.smallBtn} ${styles.primaryBtn}`}
              disabled={isRunning}
              onClick={() => onInstall(agent)}
            >
              {isRunning
                ? <IconLoader2 size={13} className={styles.spinIcon} aria-hidden="true" />
                : <IconDownload size={13} aria-hidden="true" />}
              <span>{isRunning ? (isZh ? "安装中…" : "Installing…") : (isZh ? "一键安装" : "Install")}</span>
            </button>
          )}
          <button
            type="button"
            className={styles.smallBtn}
            onClick={() => onCopyInstallHint(agent)}
          >
            <IconCopy size={13} aria-hidden="true" />
            <span>{isZh ? "复制命令" : "Copy cmd"}</span>
          </button>
          <a
            className={styles.smallBtn}
            href={agent.docsUrl}
            target="_blank"
            rel="noreferrer"
          >
            <IconExternalLink size={13} aria-hidden="true" />
            <span>{isZh ? "文档" : "Docs"}</span>
          </a>
        </div>
      </div>

      {task && (
        <CliInstallLogBar
          isZh={isZh}
          task={task}
          onCancel={onCancelTask}
          onDismiss={onDismissTask}
        />
      )}
    </div>
  );
}
