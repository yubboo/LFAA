// 设置中心「CLI 代理」面板：提供聊天/终端双模式默认选择、已安装代理行内模式覆盖与本地隔离账户管理。
// 关联：packages/client/ui-chat/client/settings/AgentSettingsView.tsx；运行环境：浏览器。
import { useCallback, useEffect, useRef, useState } from "react";
import { SettingGroup } from "@lfaa/ui-primitives/client";
import { CliAvailableAgentRow } from "./CliAvailableAgentRow";
import { CliInstalledAgentRow } from "./CliInstalledAgentRow";
import { CliOpenModePicker } from "./CliOpenModePicker";
import { CliOpenModeToast, type CliOpenModeToastState } from "./CliOpenModeToast";
import {
  addCliAgentAccount,
  buildCliAgentCommand,
  cancelCliAgentTask,
  checkCliAgentUpdates,
  fetchCliAgentsOverview,
  refreshCliAgentsOverview,
  removeCliAgentAccount,
  startCliAgentInstall,
  startCliAgentUninstall,
  startCliAgentUpdate,
  subscribeCliAgentTask,
  updateCliAgentConfig,
  updateCliAgentsGlobal,
  type CliAgentInstallTaskSnapshot,
  type CliAgentMode,
  type CliAgentOpenModePreference,
  type CliAgentSnapshot,
  type CliAgentsOverview,
} from "./cli-agents-client";
import styles from "./CliAgentsPanel.module.css";

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CliAgentsPanel({
  isZh,
  onNotify,
}: {
  isZh: boolean;
  onNotify: (message: string) => void;
}) {
  const [overview, setOverview] = useState<CliAgentsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [newAccountLabel, setNewAccountLabel] = useState<Record<string, string>>({});
  const [extraArgsDraft, setExtraArgsDraft] = useState<Record<string, string>>({});
  const [tasksByAgent, setTasksByAgent] = useState<Record<string, CliAgentInstallTaskSnapshot>>({});
  const [highlightOverrides, setHighlightOverrides] = useState(false);
  const [modeToast, setModeToast] = useState<CliOpenModeToastState | null>(null);
  const [applyingAll, setApplyingAll] = useState(false);
  const installedSectionRef = useRef<HTMLDivElement>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const taskUnsubsRef = useRef<Map<string, () => void>>(new Map());

  useEffect(() => () => {
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    for (const unsub of taskUnsubsRef.current.values()) unsub();
    taskUnsubsRef.current.clear();
  }, []);

  const trackInstallTask = useCallback((task: CliAgentInstallTaskSnapshot) => {
    setTasksByAgent((prev) => ({ ...prev, [task.agentId]: task }));
    if (task.status !== "running") {
      if (task.status === "succeeded") {
        void refreshCliAgentsOverview().then(setOverview).catch(() => undefined);
      }
      return;
    }
    taskUnsubsRef.current.get(task.agentId)?.();
    const unsub = subscribeCliAgentTask(task.id, (nextTask) => {
      setTasksByAgent((prev) => ({ ...prev, [nextTask.agentId]: nextTask }));
      if (nextTask.status !== "running") {
        taskUnsubsRef.current.delete(nextTask.agentId);
        if (nextTask.status === "succeeded") {
          void refreshCliAgentsOverview().then(setOverview).catch(() => undefined);
        }
      }
    });
    taskUnsubsRef.current.set(task.agentId, unsub);
  }, []);

  const load = useCallback(async (forceRefresh = false) => {
    try {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      const data = forceRefresh ? await refreshCliAgentsOverview() : await fetchCliAgentsOverview();
      setOverview(data);
      const drafts: Record<string, string> = {};
      for (const a of data.agents) {
        drafts[a.id] = a.extraArgs;
        if (a.activeTask?.status === "running") {
          trackInstallTask(a.activeTask);
        }
      }
      setExtraArgsDraft(drafts);
      if (forceRefresh) {
        onNotify(isZh ? "已刷新本机 CLI 代理检测结果。" : "Refreshed local CLI agent detection.");
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isZh, onNotify, trackInstallTask]);

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const next = await checkCliAgentUpdates();
      setOverview(next);
      const count = next.agents.filter((a) => a.hasUpdate).length;
      onNotify(
        count > 0
          ? (isZh ? `检测到 ${count} 个 CLI 代理有新版本。` : `${count} CLI agent update(s) available.`)
          : (isZh ? "所有已安装的受支持 CLI 代理均为最新版本。" : "All supported installed CLI agents are up to date."),
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleInstallAction = async (agent: CliAgentSnapshot, action: "install" | "update" | "uninstall") => {
    try {
      const task = action === "install"
        ? await startCliAgentInstall(agent.id)
        : action === "update"
          ? await startCliAgentUpdate(agent.id)
          : await startCliAgentUninstall(agent.id);
      trackInstallTask(task);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCancelTask = async (taskId: string) => {
    try {
      const task = await cancelCliAgentTask(taskId);
      setTasksByAgent((prev) => ({ ...prev, [task.agentId]: task }));
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleDismissTask = (agentId: string) => {
    setTasksByAgent((prev) => {
      const next = { ...prev };
      delete next[agentId];
      return next;
    });
  };

  useEffect(() => {
    void load(false);
  }, [load]);

  const handleGlobalMode = async (defaultOpenMode: CliAgentMode) => {
    try {
      const next = await updateCliAgentsGlobal({ defaultOpenMode });
      setOverview(next);
      const overriddenNames = next.agents
        .filter((agent) => agent.installed && agent.supportsChat && agent.openMode !== defaultOpenMode)
        .map((agent) => agent.name);
      setModeToast({ mode: defaultOpenMode, overriddenNames });
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleApplyModeToAll = async (defaultOpenMode: CliAgentMode) => {
    setApplyingAll(true);
    try {
      const next = await updateCliAgentsGlobal({ defaultOpenMode, applyToAll: true });
      setOverview(next);
      setModeToast(null);
      onNotify(
        defaultOpenMode === "terminal"
          ? (isZh ? "已将全部智能体设为终端模式。" : "Set all agents to terminal mode.")
          : (isZh ? "已将全部智能体设为聊天模式。" : "Set all agents to chat mode."),
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setApplyingAll(false);
    }
  };

  const handleDefaultAgent = async (defaultAgentId: string | null, agentName?: string) => {
    try {
      setOverview(await updateCliAgentsGlobal({ defaultAgentId }));
      onNotify(
        defaultAgentId
          ? (isZh ? `已将 ${agentName ?? defaultAgentId} 设为默认代理。` : `Set ${agentName ?? defaultAgentId} as default agent.`)
          : (isZh ? "已清除默认代理。" : "Cleared default agent."),
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleAgentMode = async (agentId: string, openMode: CliAgentOpenModePreference) => {
    try {
      setOverview(await updateCliAgentConfig(agentId, { openMode }));
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  /** 滚到已安装列表并短暂高亮各代理行内的「聊天 / CLI」覆盖开关。 */
  const handleJumpToOverrides = () => {
    installedSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlightOverrides(true);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightOverrides(false), 1400);
  };

  const handleToggleEnabled = async (agent: CliAgentSnapshot, enabled: boolean) => {
    try {
      setOverview(await updateCliAgentConfig(agent.id, { enabled }));
      onNotify(
        enabled
          ? (isZh ? `已启用 ${agent.name}。` : `Enabled ${agent.name}.`)
          : (isZh ? `已停用 ${agent.name}。` : `Disabled ${agent.name}.`),
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSelectAccount = async (agentId: string, activeAccountId: string | null) => {
    try {
      setOverview(await updateCliAgentConfig(agentId, { activeAccountId }));
      onNotify(isZh ? "已切换当前账户上下文。" : "Switched active account context.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleAddAccount = async (agent: CliAgentSnapshot) => {
    const label = (newAccountLabel[agent.id] ?? "").trim();
    if (!label) return;
    try {
      setOverview(await addCliAgentAccount(agent.id, label));
      setNewAccountLabel((prev) => ({ ...prev, [agent.id]: "" }));
      onNotify(isZh ? `已添加隔离账户「${label}」，请复制登录命令在终端完成登录。` : `Added account "${label}". Run the login command in terminal.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleRemoveAccount = async (agentId: string, accountId: string) => {
    try {
      setOverview(await removeCliAgentAccount(agentId, accountId));
      onNotify(isZh ? "已移除受管账户。" : "Removed managed account.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleSaveExtraArgs = async (agentId: string) => {
    try {
      setOverview(await updateCliAgentConfig(agentId, { extraArgs: extraArgsDraft[agentId] ?? "" }));
      onNotify(isZh ? "已保存附加参数。" : "Saved extra arguments.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCopyCommand = async (agent: CliAgentSnapshot, action: "login" | "terminal") => {
    try {
      const res = await buildCliAgentCommand(agent.id, action);
      const ok = await copyToClipboard(res.command);
      onNotify(
        ok
          ? (isZh ? `已复制命令：${res.command}` : `Copied command: ${res.command}`)
          : res.command,
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  if (loading && !overview) {
    return <p className={styles.emptyText}>{isZh ? "正在检测本机已安装的官方 CLI 代理…" : "Detecting local official CLI agents…"}</p>;
  }

  const agents = overview?.agents ?? [];
  const installed = agents.filter((a) => a.installed);
  const available = agents.filter((a) => !a.installed);

  const defaultOpenMode: CliAgentMode = overview?.defaultOpenMode ?? "chat";

  return (
    <>
      <CliOpenModePicker
        isZh={isZh}
        value={defaultOpenMode}
        refreshing={refreshing}
        checkingUpdates={checkingUpdates}
        hasInstalled={installed.length > 0}
        onChange={(mode) => void handleGlobalMode(mode)}
        onRefresh={() => void load(true)}
        onCheckUpdates={() => void handleCheckUpdates()}
        onJumpToOverrides={handleJumpToOverrides}
      />

      <div ref={installedSectionRef}>
        <SettingGroup title={isZh ? `已安装 (${installed.length})` : `Installed (${installed.length})`}>
          {installed.length === 0 ? (
            <p className={styles.emptyText}>
              {isZh ? "未在 PATH 中检测到官方 CLI，可在下方复制安装命令后点击「刷新检测」。" : "No official CLIs detected in PATH. Install one below and click Refresh."}
            </p>
          ) : (
            <div className={styles.list}>
              {installed.map((agent) => (
                <CliInstalledAgentRow
                  key={agent.id}
                  agent={agent}
                  isZh={isZh}
                  isDefault={overview?.defaultAgentId === agent.id}
                  expanded={expandedId === agent.id}
                  highlightOverrides={highlightOverrides}
                  task={tasksByAgent[agent.id] ?? null}
                  newAccountLabel={newAccountLabel[agent.id] ?? ""}
                  extraArgsDraft={extraArgsDraft[agent.id] ?? ""}
                  onToggleExpand={() => setExpandedId(expandedId === agent.id ? null : agent.id)}
                  onChangeMode={(mode) => void handleAgentMode(agent.id, mode)}
                  onToggleEnabled={(checked) => void handleToggleEnabled(agent, checked)}
                  onSetDefault={() => void handleDefaultAgent(agent.id, agent.name)}
                  onClearDefault={() => void handleDefaultAgent(null)}
                  onUpdate={() => void handleInstallAction(agent, "update")}
                  onUninstall={() => void handleInstallAction(agent, "uninstall")}
                  onCancelTask={(taskId) => void handleCancelTask(taskId)}
                  onDismissTask={handleDismissTask}
                  onCopyTerminalCommand={() => void handleCopyCommand(agent, "terminal")}
                  onCopyLoginCommand={() => void handleCopyCommand(agent, "login")}
                  onNewAccountLabelChange={(value) => setNewAccountLabel((prev) => ({ ...prev, [agent.id]: value }))}
                  onExtraArgsChange={(value) => setExtraArgsDraft((prev) => ({ ...prev, [agent.id]: value }))}
                  onSelectAccount={(accountId) => void handleSelectAccount(agent.id, accountId)}
                  onAddAccount={() => void handleAddAccount(agent)}
                  onRemoveAccount={(accountId) => void handleRemoveAccount(agent.id, accountId)}
                  onSaveExtraArgs={() => void handleSaveExtraArgs(agent.id)}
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
              task={tasksByAgent[agent.id] ?? null}
              onInstall={(item) => void handleInstallAction(item, "install")}
              onCopyInstallHint={async (item) => {
                const ok = await copyToClipboard(item.installHint);
                onNotify(ok ? (isZh ? `已复制安装命令：${item.installHint}` : `Copied: ${item.installHint}`) : item.installHint);
              }}
              onCancelTask={(taskId) => void handleCancelTask(taskId)}
              onDismissTask={handleDismissTask}
            />
          ))}
        </div>
      </SettingGroup>

      <CliOpenModeToast
        isZh={isZh}
        toast={modeToast}
        busy={applyingAll}
        onApplyAll={(mode) => void handleApplyModeToAll(mode)}
        onClose={() => setModeToast(null)}
      />
    </>
  );
}
