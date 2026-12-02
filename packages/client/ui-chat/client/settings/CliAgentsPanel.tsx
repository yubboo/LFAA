// 设置中心「CLI 代理」面板：提供聊天/终端双模式默认选择、已安装代理行内模式覆盖、一键安装与自定义代理注册。
// 关联：packages/client/ui-chat/client/settings/AgentSettingsView.tsx；运行环境：浏览器。
import { SettingGroup } from "@lfaa/ui-primitives/client";
import { CliAvailableAgentRow } from "./CliAvailableAgentRow";
import { CliCustomAgentForm } from "./CliCustomAgentForm";
import { CliInstalledAgentRow } from "./CliInstalledAgentRow";
import { CliOpenModePicker } from "./CliOpenModePicker";
import { CliOpenModeToast } from "./CliOpenModeToast";
import type { CliAgentMode } from "./cli-agents-client";
import { useCliAgentsPanel } from "./useCliAgentsPanel";
import styles from "./CliAgentsPanel.module.css";

export function CliAgentsPanel({
  isZh,
  onNotify,
}: {
  isZh: boolean;
  onNotify: (message: string) => void;
}) {
  const panel = useCliAgentsPanel({ isZh, onNotify });

  if (panel.loading && !panel.overview) {
    return <p className={styles.emptyText}>{isZh ? "正在检测本机已安装的官方 CLI 代理…" : "Detecting local official CLI agents…"}</p>;
  }

  const agents = panel.overview?.agents ?? [];
  const installed = agents.filter((a) => a.installed);
  const available = agents.filter((a) => !a.installed);
  const defaultOpenMode: CliAgentMode = panel.overview?.defaultOpenMode ?? "chat";

  return (
    <>
      <CliOpenModePicker
        isZh={isZh}
        value={defaultOpenMode}
        refreshing={panel.refreshing}
        checkingUpdates={panel.checkingUpdates}
        hasInstalled={installed.length > 0}
        onChange={(mode) => void panel.handleGlobalMode(mode)}
        onRefresh={() => void panel.load(true)}
        onCheckUpdates={() => void panel.handleCheckUpdates()}
        onJumpToOverrides={panel.handleJumpToOverrides}
      />

      <div ref={panel.installedSectionRef}>
        <SettingGroup title={isZh ? `已安装 (${installed.length})` : `Installed (${installed.length})`}>
          {installed.length === 0 ? (
            <p className={styles.emptyText}>
              {isZh ? "未在 PATH 中检测到官方 CLI，可在下方安装后点击「刷新检测」。" : "No official CLIs detected in PATH. Install one below and click Refresh."}
            </p>
          ) : (
            <div className={styles.list}>
              {installed.map((agent) => (
                <CliInstalledAgentRow
                  key={agent.id}
                  agent={agent}
                  isZh={isZh}
                  isDefault={panel.overview?.defaultAgentId === agent.id}
                  expanded={panel.expandedId === agent.id}
                  highlightOverrides={panel.highlightOverrides}
                  task={panel.tasksByAgent[agent.id] ?? null}
                  newAccountLabel={panel.newAccountLabel[agent.id] ?? ""}
                  extraArgsDraft={panel.extraArgsDraft[agent.id] ?? ""}
                  onToggleExpand={() => panel.setExpandedId(panel.expandedId === agent.id ? null : agent.id)}
                  onChangeMode={(mode) => void panel.handleAgentMode(agent.id, mode)}
                  onToggleEnabled={(checked) => void panel.handleToggleEnabled(agent, checked)}
                  onSetDefault={() => void panel.handleDefaultAgent(agent.id, agent.name)}
                  onClearDefault={() => void panel.handleDefaultAgent(null)}
                  onUpdate={() => void panel.handleInstallAction(agent, "update")}
                  onUninstall={() => void panel.handleInstallAction(agent, "uninstall")}
                  onCancelTask={(taskId) => void panel.handleCancelTask(taskId)}
                  onDismissTask={panel.handleDismissTask}
                  onCopyTerminalCommand={() => void panel.handleCopyCommand(agent, "terminal")}
                  onCopyLoginCommand={() => void panel.handleCopyCommand(agent, "login")}
                  onNewAccountLabelChange={(value) => panel.setNewAccountLabel((prev) => ({ ...prev, [agent.id]: value }))}
                  onExtraArgsChange={(value) => panel.setExtraArgsDraft((prev) => ({ ...prev, [agent.id]: value }))}
                  onSelectAccount={(accountId) => void panel.handleSelectAccount(agent.id, accountId)}
                  onAddAccount={() => void panel.handleAddAccount(agent)}
                  onRemoveAccount={(accountId) => void panel.handleRemoveAccount(agent.id, accountId)}
                  onPatchRuntime={(patch) => void panel.handlePatchRuntime(agent.id, patch)}
                  onSaveExtraArgs={() => void panel.handleSaveExtraArgs(agent.id)}
                  {...(agent.isCustom ? { onRemoveCustom: () => void panel.handleRemoveCustomAgent(agent) } : {})}
                />
              ))}
            </div>
          )}
        </SettingGroup>
      </div>

      <SettingGroup title={isZh ? `可安装 (${available.length})` : `Available (${available.length})`}>
        <div className={styles.list}>
          {available.map((agent) => (
            <CliAvailableAgentRow
              key={agent.id}
              agent={agent}
              isZh={isZh}
              task={panel.tasksByAgent[agent.id] ?? null}
              onInstall={(item) => void panel.handleInstallAction(item, "install")}
              onCopyInstallHint={(item) => void panel.handleCopyInstallHint(item)}
              onCancelTask={(taskId) => void panel.handleCancelTask(taskId)}
              onDismissTask={panel.handleDismissTask}
              onRemoveCustom={(item) => void panel.handleRemoveCustomAgent(item)}
            />
          ))}
        </div>
      </SettingGroup>

      <SettingGroup title={isZh ? "自定义代理" : "Custom agents"}>
        <CliCustomAgentForm isZh={isZh} onSubmit={panel.handleAddCustomAgent} />
      </SettingGroup>

      <CliOpenModeToast
        isZh={isZh}
        toast={panel.modeToast}
        busy={panel.applyingAll}
        onApplyAll={(mode) => void panel.handleApplyModeToAll(mode)}
        onClose={() => panel.setModeToast(null)}
      />
    </>
  );
}
