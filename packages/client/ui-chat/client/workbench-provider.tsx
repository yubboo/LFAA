// 聊天工作台提供方：把会话列表、新会话草稿行、行内菜单与项目工作区注入四栏 Shell。
// 单独成文件是为了让聊天插件入口只负责装配，不把 provider 的全部行内视图堆在入口里。
import type { ReactNode } from "react";
import type { WorkbenchChatProvider } from "@lfaa/ui-layout";
import type { WorkbenchClientService } from "@lfaa/ui-layout/client";
import type { ChatClientStore } from "./store/chat-store";
import type { ChatWorkspaceTab } from "./store/chat-types";
import { createDraftSession } from "./store/chat-workspace-tabs";
import type { ChatLocaleMessages } from "./locales";
import { SessionRowActions } from "./session/SessionRowActions";
import { SessionOverlays } from "./session/SessionOverlays";
import { ProjectWorkspacePane } from "./workbench/ProjectWorkspacePane";
import type { SessionMenuStore } from "./session/session-menu-store";
import { resolveChatWorkspaceScope } from "./store/chat-workspace-tab-state";
import { filterTabsForWorkspace, resolveActiveWorkspaceKey, sessionWorkspaceKey, workspaceKeyFor } from "./store/workspace-scope";
import { fetchCliAgentsOverview } from "./settings/cli-agents-client";
import { startAgentTerminal } from "./store/agent-terminal";

const CLI_CHAT_TITLES: Record<string, string> = {
  "cli:codex": "Codex Chat",
  "cli:claude": "Claude Chat",
  "cli:agy": "Antigravity Chat",
  "cli:pi": "Pi Chat",
};

function formatDraftTitle(agentId: string | undefined, fallback: string): string {
  if (!agentId) return fallback;
  if (CLI_CHAT_TITLES[agentId]) return CLI_CHAT_TITLES[agentId];
  if (agentId.startsWith("cli:")) {
    const raw = agentId.slice(4);
    return `${raw.charAt(0).toUpperCase()}${raw.slice(1)} Chat`;
  }
  return fallback;
}

/** 组装聊天 provider：侧栏、搜索、菜单与项目工作区共享同一个 Store 与工作台服务。 */
export function createChatProvider({
  store,
  workbench,
  menuStore,
  locale,
}: {
  store: ChatClientStore;
  workbench: WorkbenchClientService;
  menuStore: SessionMenuStore;
  locale: ChatLocaleMessages;
}): WorkbenchChatProvider<ReactNode> {
  // 行对象只在对应草稿首次出现时创建；输入内容变化不应重排或重建侧栏。
  const draftRows = new Map<string, ReturnType<typeof createDraftSession>>();
  const draftTabs = (tabs: ChatWorkspaceTab[]) => tabs.filter((tab): tab is Extract<ChatWorkspaceTab, { kind: "draft" }> => tab.kind === "draft");
  const sameDraftRows = (before: ChatWorkspaceTab[], after: ChatWorkspaceTab[]) => {
    const left = draftTabs(before);
    const right = draftTabs(after);
    return left.length === right.length && left.every((tab, index) => {
      const next = right[index];
      return next && tab.id === next.id && tab.projectId === next.projectId
        && tab.sectionId === next.sectionId && tab.worktree === next.worktree;
    });
  };
  return {
    getSessions: () => {
      const snapshot = store.getSnapshot();
      const tabs = draftTabs(snapshot.chatTabs);
      const ids = new Set(tabs.map((tab) => tab.id));
      for (const id of draftRows.keys()) if (!ids.has(id)) draftRows.delete(id);
      const activeDraftAgentId = snapshot.draftTeam?.agentIds?.[0];
      const drafts = tabs.map((tab) => {
        const agentId = tab.id === snapshot.activeChatTabId ? activeDraftAgentId : draftRows.get(tab.id)?.agentId;
        const title = formatDraftTitle(agentId, locale.newChat);
        let row = draftRows.get(tab.id);
        if (!row || row.projectId !== tab.projectId || row.sectionId !== tab.sectionId || row.worktree !== tab.worktree || row.agentId !== agentId || row.title !== title) {
          const previous = { ...(row ?? createDraftSession(tab.projectId, tab.sectionId, tab.id)) };
          delete previous.worktree;
          delete previous.agentId;
          row = {
            ...previous,
            title,
            projectId: tab.projectId,
            sectionId: tab.sectionId,
            ...(agentId ? { agentId } : {}),
            ...(tab.worktree ? { worktree: tab.worktree } : {}),
          };
          draftRows.set(tab.id, row);
        }
        return row;
      });
      // 仅真正移除的草稿播放退场；切换到历史会话时草稿仍可从左二返回。
      const exiting = snapshot.exitingDraftSession;
      if (exiting && !ids.has(exiting.id)) drafts.push({ ...exiting, title: locale.newChat });
      return [...drafts, ...snapshot.sessions];
    },
    getActiveSessionId: () => store.getSnapshot().activeSessionId,
    getActiveDraftId: () => {
      const snapshot = store.getSnapshot();
      return snapshot.chatTabs.some((tab) => tab.kind === "draft" && tab.id === snapshot.activeChatTabId)
        ? snapshot.activeChatTabId : null;
    },
    getActiveWorkspaceKey: () => resolveActiveWorkspaceKey(store.getSnapshot()),
    activateWorkspace: async (target) => {
      menuStore.closeAll();
      workbench.navigate("workspace", target.projectId);
      const snapshot = store.getSnapshot();
      const key = workspaceKeyFor(target.projectId, target.worktree?.id);
      const workspaceTabs = filterTabsForWorkspace(snapshot.chatTabs, key, snapshot.sessions, snapshot.activeSession);
      const hasRealTabs = workspaceTabs.some((tab) => tab.kind !== "draft");
      const hasSessions = snapshot.sessions.some((item) => !item.archived && sessionWorkspaceKey(item) === key);
      if (hasRealTabs || hasSessions) {
        return store.activateWorkspace(target);
      }

      // 空白工作区（无真实会话与工具标签）点击：按设置中心的默认代理及其打开方式创建或绑定默认标签页。
      const overview = await fetchCliAgentsOverview().catch(() => null);
      const defaultAgent = overview?.defaultAgentId
        ? overview.agents.find((agent) => agent.id === overview.defaultAgentId && agent.installed)
        : undefined;

      if (defaultAgent && defaultAgent.openMode === "terminal" && defaultAgent.enabled) {
        try {
          const result = await startAgentTerminal({
            agentId: defaultAgent.id,
            projectId: target.projectId,
            ...(target.worktree ? { worktreeId: target.worktree.id } : {}),
          });
          store.openAgentTerminalTab({
            terminalId: result.terminalId,
            agentId: `cli:${defaultAgent.id}`,
            agentName: defaultAgent.name,
            projectId: target.projectId,
            ...(target.worktree ? { worktree: target.worktree } : {}),
          });
          return;
        } catch {
          // 终端启动失败时优雅回退为普通聊天草稿，避免空白页。
        }
      }

      if (workspaceTabs.length > 0) {
        await store.activateWorkspace(target);
      } else {
        store.startNewChatDraft({
          projectId: target.projectId,
          ...(target.worktree ? { worktree: target.worktree } : {}),
        });
      }
      if (defaultAgent && defaultAgent.supportsChat && defaultAgent.enabled) {
        await store.setSessionTeam({ agentIds: [`cli:${defaultAgent.id}`], memberRoles: {} });
      }
    },
    getDraftProjectId: () => store.getSnapshot().draftProjectId,
    // 左二栏据此在后台仍在工作的会话上显示转圈；与当前打开了哪条会话无关。
    isSessionRunning: (sessionId: string) => store.isSessionRunning(sessionId),
    // 会话需要确认/回答时，左二栏显示对应徽标；由通知设置控制是否展示。
    getSessionAttention: (sessionId: string) => store.getSessionAttention(sessionId),
    searchChat: (query: string) => store.searchChat(query),
    // 左二单击项目行时把未发送的草稿改绑到该项目，避免输入区绑定与高亮项目不一致。
    setActiveProjectBinding: (projectId: string | null) => store.setActiveProjectBinding(projectId),
    openSessionMessage: async (sessionId: string, messageId?: string) => {
      menuStore.closeAll();
      await store.openSession(sessionId);
      if (messageId && store.getSnapshot().activeSession?.id === sessionId) store.requestMessageJump(sessionId, messageId);
    },
    subscribe: (listener) => {
      // 只在侧栏/工作台摘要相关字段真正变化时通知 workbench，杜绝流式正文/思考增量触发整页四栏重渲染。
      let prev = store.getSnapshot();
      const u1 = store.subscribe(() => {
        const next = store.getSnapshot();
        const previousScope = resolveChatWorkspaceScope(prev);
        const nextScope = resolveChatWorkspaceScope(next);
        // 中央标签是选择事实来源；详情未返回时不把前一会话的项目投影到左二。
        if (nextScope && (prev.activeChatTabId !== next.activeChatTabId || previousScope?.projectId !== nextScope.projectId)) {
          workbench.setActiveProject(nextScope.projectId);
        }
        const sidebarChanged =
          prev.sessions !== next.sessions
          || prev.activeChatTabId !== next.activeChatTabId
          || prev.activeWorkspaceKey !== next.activeWorkspaceKey
          || !sameDraftRows(prev.chatTabs, next.chatTabs)
          || prev.activeSessionId !== next.activeSessionId
          || prev.draftSession !== next.draftSession
          || prev.draftTeam !== next.draftTeam
          || prev.exitingDraftSession !== next.exitingDraftSession
          || prev.draftProjectId !== next.draftProjectId
          || prev.runningSessionIds !== next.runningSessionIds
          || prev.attention !== next.attention
          || prev.generalSettings.enableDotNotification !== next.generalSettings.enableDotNotification;
        prev = next;
        if (sidebarChanged) listener();
      });
      const u2 = menuStore.subscribe(listener);
      return () => {
        u1();
        u2();
      };
    },
    startNewChat: (options) => {
      menuStore.closeAll();
      const projectId = options?.projectId !== undefined ? options.projectId : store.getSnapshot().draftProjectId;
      // 草稿行点击与顶部「新聊天」共用同一入口：先回到聊天工作区，并复用同工作区已有空白草稿避免堆积。
      workbench.navigate("workspace", projectId);
      store.startNewChatDraft({ ...options, projectId, reuseEmpty: true });
      // 若设置中心配置了默认代理，新建项目/工作区草稿自动绑定该默认代理（如 Codex Chat）。
      void fetchCliAgentsOverview().then((overview) => {
        const defaultAgent = overview.defaultAgentId
          ? overview.agents.find((agent) => agent.id === overview.defaultAgentId && agent.installed && agent.enabled && agent.supportsChat)
          : undefined;
        if (defaultAgent && !store.getSnapshot().activeSession) {
          void store.setSessionTeam({ agentIds: [`cli:${defaultAgent.id}`], memberRoles: {} });
        }
      }).catch(() => undefined);
    },
    openSession: (sessionId) => {
      menuStore.closeAll();
      if (sessionId.startsWith("draft:")) {
        const snapshot = store.getSnapshot();
        const tab = snapshot.chatTabs.find((item): item is Extract<ChatWorkspaceTab, { kind: "draft" }> => item.id === sessionId && item.kind === "draft");
        const draft = tab ?? snapshot.draftSession;
        workbench.navigate("workspace", draft?.projectId ?? null);
        if (tab) void store.activateChatTab(tab.id);
        else store.startNewChatDraft({ projectId: draft?.projectId ?? null, sectionId: draft?.sectionId ?? null });
        return;
      }
      const target = store.getSnapshot().sessions.find((s) => s.id === sessionId);
      if (target?.unread) {
        void store.updateSessionMeta(sessionId, { unread: false });
      }
      return store.openSession(sessionId);
    },
    onSessionRowEnter: (session, rowEl) => {
      if (!session.draft) menuStore.onRowEnter(session.id, rowEl);
    },
    onSessionRowLeave: (session) => {
      if (!session.draft) menuStore.onRowLeave(session.id);
    },
    onSessionRowDoubleClick: (session) => {
      if (!session.draft) menuStore.openRename(session.id);
    },
    closeSessionMenus: () => menuStore.closeAll(),
    isSessionRowHighlighted: (sessionId, rowKey) =>
      !sessionId.startsWith("draft:") && menuStore.isHighlighted(sessionId, rowKey),
    renderSessionRowActions: (session) => session.draft ? null : (
      <SessionRowActions
        isZh={locale.isZh}
        session={session}
        chatStore={store}
        menuStore={menuStore}
      />
    ),
    renderSessionOverlays: ({ projects, sections }) => (
      <SessionOverlays
        isZh={locale.isZh}
        chatStore={store}
        menuStore={menuStore}
        projects={projects}
        sections={sections}
      />
    ),
    // 左二「项目工作区」：把同一棵工作区文件树注入左栏，避免布局包直接依赖聊天 store。
    renderProjectWorkspace: ({ projectId }) => {
      const chatSnap = store.getSnapshot();
      const wbSnap = workbench.getSnapshot();
      const scope = resolveChatWorkspaceScope(chatSnap);
      const boundId = projectId ?? scope?.projectId ?? null;
      const boundName = boundId ? (wbSnap.projects.find((item) => item.id === boundId)?.name ?? null) : null;
      return (
        <ProjectWorkspacePane
          store={store}
          projectId={boundId}
          projectName={boundName}
          worktreeId={scope?.projectId === boundId ? scope.worktree?.id : undefined}
          isZh={locale.isZh}
          ensurePanelOpen={() => workbench.setRightPanelOpen(true, false)}
        />
      );
    },
  };
}
