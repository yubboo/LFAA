// 设置中心「已安装 CLI 代理」单行条目：展示来源/版本/更新徽章、行内打开方式开关、安装日志与配置折叠区。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { IconArrowUpCircle, IconChevronDown, IconChevronRight, IconTerminal2 } from "@tabler/icons-react";
import { HoverTip, SettingSegmented, SettingSwitch } from "@lfaa/ui-primitives/client";
import { CliAgentAccountEditor } from "./CliAgentAccountEditor";
import { CliAgentMoreMenu } from "./CliAgentMoreMenu";
import { CliAgentRuntimeSettings, type CliAgentRuntimePatch } from "./CliAgentRuntimeSettings";
import { CliInstallLogBar } from "./CliInstallLogBar";
import type {
  CliAgentInstallTaskSnapshot,
  CliAgentOpenModePreference,
  CliAgentSnapshot,
} from "./cli-agents-client";
import styles from "./CliAgentsPanel.module.css";

interface CliInstalledAgentRowProps {
  agent: CliAgentSnapshot;
  isZh: boolean;
  isDefault: boolean;
  expanded: boolean;
  highlightOverrides: boolean;
  task: CliAgentInstallTaskSnapshot | null;
  newAccountLabel: string;
  extraArgsDraft: string;
  onToggleExpand: () => void;
  onChangeMode: (mode: CliAgentOpenModePreference) => void;
  onToggleEnabled: (enabled: boolean) => void;
  onSetDefault: () => void;
  onClearDefault: () => void;
  onUpdate: () => void;
  onUninstall: () => void;
  onCancelTask: (taskId: string) => void;
  onDismissTask: (agentId: string) => void;
  onCopyTerminalCommand: () => void;
  onCopyLoginCommand: () => void;
  onNewAccountLabelChange: (value: string) => void;
  onExtraArgsChange: (value: string) => void;
  onSelectAccount: (accountId: string | null) => void;
  onAddAccount: () => void;
  onRemoveAccount: (accountId: string) => void;
  onPatchRuntime: (patch: CliAgentRuntimePatch) => void;
  onSaveExtraArgs: () => void;
  onRemoveCustom?: () => void;
}

export function CliInstalledAgentRow({
  agent,
  isZh,
  isDefault,
  expanded,
  highlightOverrides,
  task,
  newAccountLabel,
  extraArgsDraft,
  onToggleExpand,
  onChangeMode,
  onToggleEnabled,
  onSetDefault,
  onClearDefault,
  onUpdate,
  onUninstall,
  onCancelTask,
  onDismissTask,
  onCopyTerminalCommand,
  onCopyLoginCommand,
  onNewAccountLabelChange,
  onExtraArgsChange,
  onSelectAccount,
  onAddAccount,
  onRemoveAccount,
  onPatchRuntime,
  onSaveExtraArgs,
  onRemoveCustom,
}: CliInstalledAgentRowProps) {
  const isOverridden = agent.supportsChat && agent.openModePreference !== "inherit";
  const isTaskRunning = task?.status === "running";
  const isManaged = agent.installSource === "managed";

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
            {isDefault && (
              <span className={styles.badge}>{isZh ? "默认" : "Default"}</span>
            )}
            {isOverridden && (
              <button
                type="button"
                className={styles.overridePill}
                title={isZh ? "点击恢复跟随默认打开方式" : "Click to reset to default open mode"}
                onClick={() => onChangeMode("inherit")}
              >
                {isZh ? "已覆盖" : "Override"}
              </button>
            )}
            {agent.installSource && agent.installSource !== "none" && (
              <span className={`${styles.badge} ${isManaged ? styles.badgeAccent : ""}`}>
                {isManaged ? (isZh ? "受管" : "Managed") : (isZh ? "系统" : "System")}
              </span>
            )}
            {agent.systemLoginDetected && (
              <span className={`${styles.badge} ${styles.badgeSuccess}`}>{isZh ? "已检测本机登录" : "System login"}</span>
            )}
            {agent.version && <span className={styles.badge}>{agent.version}</span>}
          </div>
          <HoverTip label={agent.binaryPath ?? agent.terminalCommand} multiline>
            <span className={styles.cmdLine}>{agent.binaryPath ?? agent.terminalCommand}</span>
          </HoverTip>
        </div>

        <div className={styles.controls}>
          {agent.hasUpdate && agent.canAutoInstall && (
            <button
              type="button"
              className={`${styles.smallBtn} ${styles.updateBtn}`}
              disabled={isTaskRunning}
              onClick={onUpdate}
            >
              <IconArrowUpCircle size={14} aria-hidden="true" />
              <span>
                {isZh ? `更新到 v${agent.latestVersion}` : `Update v${agent.latestVersion}`}
              </span>
            </button>
          )}
          {agent.supportsChat ? (
            <div className={highlightOverrides ? styles.modeToggleHighlight : styles.modeToggleWrap}>
              <SettingSegmented
                value={agent.openMode}
                label={isZh ? `${agent.name} 打开方式` : `${agent.name} open mode`}
                options={[
                  { value: "chat", label: isZh ? "聊天" : "Chat" },
                  { value: "terminal", label: "CLI" },
                ]}
                onChange={(mode) => onChangeMode(mode)}
              />
            </div>
          ) : (
            <span className={styles.modeStaticPill}>
              {isZh ? "仅 CLI" : "CLI only"}
            </span>
          )}
          <button
            type="button"
            className={styles.smallBtn}
            onClick={onCopyTerminalCommand}
          >
            <IconTerminal2 size={14} aria-hidden="true" />
            <span>{isZh ? "复制命令" : "Copy CLI"}</span>
          </button>
          <button
            type="button"
            className={styles.smallBtn}
            aria-expanded={expanded}
            onClick={onToggleExpand}
          >
            {expanded ? <IconChevronDown size={14} aria-hidden="true" /> : <IconChevronRight size={14} aria-hidden="true" />}
            <span>{isZh ? "配置" : "Config"}</span>
          </button>
          <SettingSwitch
            checked={agent.enabled}
            label={agent.name}
            onChange={onToggleEnabled}
          />
          <CliAgentMoreMenu
            isZh={isZh}
            agentName={agent.name}
            docsUrl={agent.docsUrl}
            isDefault={isDefault}
            canAutoInstall={Boolean(agent.canAutoInstall)}
            isManaged={isManaged}
            isCustom={Boolean(agent.isCustom)}
            taskRunning={isTaskRunning}
            onSetDefault={onSetDefault}
            onClearDefault={onClearDefault}
            onUpdate={onUpdate}
            onUninstall={onUninstall}
            {...(onRemoveCustom ? { onRemoveCustom } : {})}
          />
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

      {expanded && (
        <>
          <CliAgentRuntimeSettings
            agent={agent}
            isZh={isZh}
            onPatch={onPatchRuntime}
          />
          <CliAgentAccountEditor
            agent={agent}
            isZh={isZh}
            newAccountLabel={newAccountLabel}
            extraArgsDraft={extraArgsDraft}
            onNewAccountLabelChange={onNewAccountLabelChange}
            onExtraArgsChange={onExtraArgsChange}
            onSelectAccount={onSelectAccount}
            onAddAccount={onAddAccount}
            onRemoveAccount={onRemoveAccount}
            onSaveExtraArgs={onSaveExtraArgs}
            onCopyLoginCommand={onCopyLoginCommand}
          />
        </>
      )}
    </div>
  );
}
