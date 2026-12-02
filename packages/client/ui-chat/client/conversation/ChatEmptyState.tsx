// 所有聊天标签关闭后的居中欢迎空态页：展示品牌标识、引导文案、快捷新建按钮与快捷键提示。
// 关联：packages/client/ui-chat/client/conversation/ChatWorkspace.tsx；运行环境：浏览器。
import { IconMessagePlus, IconSparkles } from "@tabler/icons-react";
import type { ChatClientStore } from "../store/chat-store";
import type { ChatSessionWorktree } from "../store/chat-types";
import { fetchCliAgentsOverview } from "../settings/cli-agents-client";
import { startAgentTerminal } from "../store/agent-terminal";
import styles from "./ChatEmptyState.module.css";

/** 显式空标签状态：对标 Orca 居中欢迎页，提供按默认代理一键开新标签与快捷键提示。 */
export function ChatEmptyState({
  id,
  label,
  projectId,
  worktree,
  store,
  workspaceLabel,
}: {
  id: string;
  label: string;
  projectId: string | null;
  worktree?: ChatSessionWorktree | undefined;
  store: ChatClientStore;
  workspaceLabel: string;
}) {
  const isZh = /[\u4e00-\u9fa5]/u.test(label);

  const handleCreateDefault = async () => {
    const overview = await fetchCliAgentsOverview().catch(() => null);
    const defaultAgent = overview?.defaultAgentId
      ? overview.agents.find((agent) => agent.id === overview.defaultAgentId && agent.installed)
      : undefined;

    if (defaultAgent && defaultAgent.openMode === "terminal" && defaultAgent.enabled) {
      try {
        const result = await startAgentTerminal({
          agentId: defaultAgent.id,
          projectId,
          ...(worktree ? { worktreeId: worktree.id } : {}),
        });
        store.openAgentTerminalTab({
          terminalId: result.terminalId,
          agentId: `cli:${defaultAgent.id}`,
          agentName: defaultAgent.name,
          projectId,
          ...(worktree ? { worktree } : {}),
        });
        return;
      } catch {
        // 终端启动失败时回退为聊天草稿
      }
    }

    store.startNewChatDraft({ projectId, ...(worktree ? { worktree } : {}) });
    if (defaultAgent && defaultAgent.supportsChat && defaultAgent.enabled) {
      void store.setSessionTeam({ agentIds: [`cli:${defaultAgent.id}`], memberRoles: {} });
    }
  };

  const shortcuts = [
    { label: isZh ? "新建会话" : "New chat", keys: ["Ctrl", "N"] },
    { label: isZh ? "全局搜索" : "Quick search", keys: ["Ctrl", "K"] },
    { label: isZh ? "切换侧栏" : "Toggle sidebar", keys: ["Ctrl", "B"] },
  ];

  return (
    <section id={id} className={styles.root} role="region" aria-label={workspaceLabel}>
      <div className={styles.hero}>
        <div className={styles.badge} aria-hidden="true">
          <IconSparkles size={22} stroke={1.7} />
        </div>

        <h2 className={styles.brand}>LFAA</h2>
        <p className={styles.subtitle}>
          {isZh ? "从侧边栏选择一个工作区，或直接新建智能体会话" : "Select a workspace from the sidebar, or start a new agent session"}
        </p>

        <div className={styles.actions}>
          <button type="button" className={styles.action} onClick={() => void handleCreateDefault()}>
            <IconMessagePlus size={15} aria-hidden="true" />
            <span>{label}</span>
          </button>
        </div>

        <div className={styles.shortcuts}>
          {shortcuts.map((item) => (
            <div key={item.label} className={styles.shortcutRow}>
              <span className={styles.shortcutLabel}>{item.label}</span>
              <span className={styles.keys}>
                {item.keys.map((key) => (
                  <kbd key={key} className={styles.kbd}>{key}</kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
