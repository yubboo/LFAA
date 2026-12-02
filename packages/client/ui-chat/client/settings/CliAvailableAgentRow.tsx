// 设置中心「可安装 CLI 代理」单行条目：支持一键受管安装、实时安装日志与复制命令兜底。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { IconCopy, IconDownload, IconExternalLink, IconLoader2, IconTrash } from "@tabler/icons-react";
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
  onRemoveCustom?: (agent: CliAgentSnapshot) => void;
}

export function CliAvailableAgentRow({
  agent,
  isZh,
  task,
  onInstall,
  onCopyInstallHint,
  onCancelTask,
  onDismissTask,
  onRemoveCustom,
}: CliAvailableAgentRowProps) {
  const isRunning = task?.status === "running";

  return (
    <div className={styles.item}>
      <div className={styles.row}>
        <div className={styles.main}>
          <div className={styles.titleLine}>
            <span className={styles.name}>{agent.name}</span>
            {agent.isCustom && (
              <span className={styles.badge}>{isZh ? "自定义" : "Custom"}</span>
            )}
            {agent.protocol === "acp" && (
              <span className={`${styles.badge} ${styles.badgeAccent}`}>ACP</span>
            )}
            {agent.protocol === "pi-rpc" && (
              <span className={`${styles.badge} ${styles.badgeAccent}`}>RPC</span>
            )}
            {agent.supportsChat && agent.protocol !== "acp" && agent.protocol !== "pi-rpc" && (
              <span className={`${styles.badge} ${styles.badgeAccent}`}>{isZh ? "支持聊天" : "Chat"}</span>
            )}
            <span className={styles.badge}>CLI</span>
          </div>
          <span className={styles.cmdLine}>{agent.packageName ?? agent.installHint}</span>
        </div>

        <div className={styles.controls}>
          {agent.canAutoInstall ? (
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
          ) : (
            <span className={styles.manualPill}>
              {isZh ? "手动安装" : "Manual"}
            </span>
          )}
          <button
            type="button"
            className={styles.smallBtn}
            onClick={() => onCopyInstallHint(agent)}
          >
            <IconCopy size={13} aria-hidden="true" />
            <span>{isZh ? "复制命令" : "Copy cmd"}</span>
          </button>
          {agent.docsUrl && (
            <a
              className={styles.smallBtn}
              href={agent.docsUrl}
              target="_blank"
              rel="noreferrer"
            >
              <IconExternalLink size={13} aria-hidden="true" />
              <span>{isZh ? "文档" : "Docs"}</span>
            </a>
          )}
          {agent.isCustom && onRemoveCustom && (
            <button
              type="button"
              className={styles.smallBtn}
              onClick={() => onRemoveCustom(agent)}
            >
              <IconTrash size={13} aria-hidden="true" />
              <span>{isZh ? "移除" : "Remove"}</span>
            </button>
          )}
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
