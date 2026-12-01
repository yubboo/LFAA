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
import { resolveActiveWorkspaceKey } from "./store/workspace-scope";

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
      const drafts = tabs.map((tab) => {
        let row = draftRows.get(tab.id);
        if (!row || row.projectId !== tab.projectId || row.sectionId !== tab.sectionId || row.worktree !== tab.worktree) {
          const previous = { ...(row ?? createDraftSession(tab.projectId, tab.sectionId, tab.id)) };
          delete previous.worktree;
          row = { ...previous, title: locale.newChat,
            projectId: tab.projectId, sectionId: tab.sectionId, ...(tab.worktree ? { worktree: tab.worktree } : {}) };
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
    activateWorkspace: (target) => {
      menuStore.closeAll();
      workbench.navigate("workspace", target.projectId);
      return store.activateWorkspace(target);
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
