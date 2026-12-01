// 新建标签面板内容：按需搜索聊天与可运行 Agent，并把选择交给现有会话和工作台入口。
import { useEffect, useRef, useState } from "react";
import {
  IconBrandChrome,
  IconChevronRight,
  IconGitPullRequest,
  IconMessagePlus,
  IconRobot,
  IconSearch,
  IconSettings,
  IconTerminal2,
} from "@tabler/icons-react";
import type { ChatClientStore } from "../store/chat-store";
import type { ChatSearchResult, ChatStoreSnapshot, ChatWorkspaceTab } from "../store/chat-types";
import { useChatSelector } from "../store/use-chat-selector";
import { useTeamMemberOptions } from "../composer/SessionMembersPicker";
import { timelineMessages } from "../locales";
import {
  filterTabsForWorkspace,
  parseWorkspaceKey,
  resolveActiveWorkspaceKey,
  resolveActiveWorkspaceWorktree,
  sessionWorkspaceKey,
} from "../store/workspace-scope";
import styles from "./ChatNewTabMenuContent.module.css";

function selectLauncherState(snapshot: ChatStoreSnapshot) {
  const workspaceKey = resolveActiveWorkspaceKey(snapshot);
  const parsed = parseWorkspaceKey(workspaceKey);
  const activeWorktree = resolveActiveWorkspaceWorktree(snapshot);
  return {
    workspaceKey,
    tabs: filterTabsForWorkspace(snapshot.chatTabs, workspaceKey, snapshot.sessions, snapshot.activeSession),
    activeTabId: snapshot.activeChatTabId,
    sessions: snapshot.sessions,
    activeProjectId: parsed.projectId ?? snapshot.activeSession?.projectId ?? snapshot.draftProjectId,
    activeSectionId: snapshot.activeSession?.sectionId ?? snapshot.draftSectionId,
    activeWorktree,
  };
}

function tabTitle(tab: ChatWorkspaceTab, sessions: ChatStoreSnapshot["sessions"], newChatLabel: string, isZh: boolean): string {
  if (tab.kind === "tool") {
    return tab.contentType === "terminal" ? (isZh ? "终端" : "Terminal")
      : tab.contentType === "diff" ? (isZh ? "代码审查" : "Diff")
        : (isZh ? "浏览器" : "Browser");
  }
  if (tab.kind === "draft") return newChatLabel;
  return sessions.find((session) => session.id === tab.sessionId)?.title || newChatLabel;
}

/** 面板只在展开时挂载，因此 Agent 清单与全文搜索按需读取。 */
export function ChatNewTabMenuContent({
  store,
  isZh,
  newChatLabel,
  close,
  onOpenWorkbenchPanel,
  onOpenAgentSettings,
}: {
  store: ChatClientStore;
  isZh: boolean;
  newChatLabel: string;
  close: () => void;
  onOpenWorkbenchPanel: (kind: "terminal" | "browser" | "review") => void;
  onOpenAgentSettings: () => void;
}) {
  const labels = timelineMessages[isZh ? "zh" : "en"];
  const state = useChatSelector(store, selectLauncherState);
  const agents = useTeamMemberOptions();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ChatSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const normalized = query.trim().toLocaleLowerCase();
  const visibleAgents = agents.filter((agent) => agent.name.toLocaleLowerCase().includes(normalized));
  const openSessionIds = new Set(state.tabs.flatMap((tab) => tab.kind === "session" ? [tab.sessionId] : []));
  const openTabs = state.tabs.filter((tab) => tabTitle(tab, state.sessions, newChatLabel, isZh).toLocaleLowerCase().includes(normalized));
  const recentSessions = normalized
    ? buildSearchItems(searchResults, openSessionIds)
    : [...state.sessions]
      .filter((session) => !session.archived && !openSessionIds.has(session.id))
      .sort((left, right) => {
        const leftSame = sessionWorkspaceKey(left) === state.workspaceKey ? 1 : 0;
        const rightSame = sessionWorkspaceKey(right) === state.workspaceKey ? 1 : 0;
        return rightSame - leftSame || right.updatedAt - left.updatedAt;
      })
      .slice(0, 5)
      .map((session) => ({ sessionId: session.id, title: session.title, snippet: "" }));

  useEffect(() => { searchRef.current?.focus(); }, []);

  useEffect(() => {
    if (!normalized) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void store.searchChat(query.trim())
        .then((results) => { if (!cancelled) setSearchResults(results); })
        .catch(() => { if (!cancelled) setSearchResults([]); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalized, query, store]);

  const createChat = (agentId?: string) => {
    store.startNewChatDraft({
      projectId: state.activeProjectId,
      sectionId: state.activeSectionId,
      ...(state.activeWorktree ? { worktree: state.activeWorktree } : {}),
    });
    if (agentId) void store.setSessionTeam({ agentIds: [agentId], memberRoles: {} });
    close();
  };

  const openTab = (tab: ChatWorkspaceTab) => {
    if (tab.kind === "session") void store.openSessionTab(tab.sessionId);
    else void store.activateChatTab(tab.id);
    close();
  };

  const openSession = (sessionId: string) => {
    void store.openSessionTab(sessionId);
    close();
  };

  const openPanel = (kind: "terminal" | "browser" | "review") => {
    const contentType = kind === "review" ? "diff" : kind;
    if (typeof store.openWorkspaceToolTab === "function") {
      store.openWorkspaceToolTab({
        contentType,
        projectId: state.activeProjectId,
        ...(state.activeWorktree ? { worktree: state.activeWorktree } : {}),
      });
    } else {
      onOpenWorkbenchPanel(kind);
    }
    close();
  };

  return (
    <div className={styles.content}>
      <label className={styles.search}>
        <IconSearch size={16} aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          aria-label={labels.newTabSearchLabel}
          placeholder={labels.newTabSearchPlaceholder}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>

      <div className={styles.quickActions} aria-label={labels.quickActions}>
        <button type="button" aria-label={labels.newChatAction} title={labels.newChatAction} onClick={() => createChat()}>
          <IconMessagePlus size={17} aria-hidden="true" />
        </button>
        <button type="button" aria-label={labels.terminalAction} title={labels.terminalAction} onClick={() => openPanel("terminal")}>
          <IconTerminal2 size={17} aria-hidden="true" />
        </button>
        <button type="button" aria-label={labels.browserAction} title={labels.browserAction} onClick={() => openPanel("browser")}>
          <IconBrandChrome size={17} aria-hidden="true" />
        </button>
        <button type="button" aria-label={labels.reviewAction} title={labels.reviewAction} onClick={() => openPanel("review")}>
          <IconGitPullRequest size={17} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.results}>
        {openTabs.length > 0 && (
          <section className={styles.group} aria-label={labels.openChatsHeading}>
            <h2 className={styles.heading}>{labels.openChatsHeading}</h2>
            {openTabs.map((tab) => (
              <button key={tab.id} type="button" className={styles.result} data-active={tab.id === state.activeTabId} onClick={() => openTab(tab)}>
                <IconRobot size={16} aria-hidden="true" />
                <span className={styles.resultTitle}>{tabTitle(tab, state.sessions, newChatLabel, isZh)}</span>
                {tab.id === state.activeTabId && <span className={styles.activeMark}>{labels.activeTab}</span>}
              </button>
            ))}
          </section>
        )}

        {(recentSessions.length > 0 || searching) && (
          <section className={styles.group} aria-label={labels.recentChatsHeading}>
            <h2 className={styles.heading}>{labels.recentChatsHeading}</h2>
            {recentSessions.map((item) => (
              <button key={item.sessionId} type="button" className={styles.result} onClick={() => openSession(item.sessionId)}>
                <IconMessagePlus size={16} aria-hidden="true" />
                <span className={styles.resultCopy}>
                  <span className={styles.resultTitle}>{item.title || newChatLabel}</span>
                  {item.snippet && <span className={styles.snippet}>{item.snippet}</span>}
                </span>
                <IconChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
            {searching && <p className={styles.hint}>{labels.searchingChats}</p>}
          </section>
        )}

        {visibleAgents.some((agent) => !agent.isCli) && (
          <AgentSection agents={visibleAgents.filter((agent) => !agent.isCli)} title={labels.agentsHeading} onChoose={createChat} />
        )}
        {visibleAgents.some((agent) => agent.isCli) && (
          <AgentSection agents={visibleAgents.filter((agent) => agent.isCli)} title={labels.cliAgentsHeading} onChoose={createChat} isCli />
        )}

        {normalized && openTabs.length === 0 && recentSessions.length === 0 && visibleAgents.length === 0 && !searching && (
          <p className={styles.empty}>{labels.noNewTabResults}</p>
        )}
      </div>

      <div className={styles.footer}>
        <button type="button" className={styles.settings} onClick={() => { onOpenAgentSettings(); close(); }}>
          <IconSettings size={16} aria-hidden="true" />
          <span>{labels.agentSettings}</span>
        </button>
      </div>
    </div>
  );
}

function buildSearchItems(results: ChatSearchResult[], openSessionIds: Set<string>) {
  const items = new Map<string, { sessionId: string; title: string; snippet: string }>();
  for (const result of results) {
    if (openSessionIds.has(result.sessionId) || items.has(result.sessionId)) continue;
    items.set(result.sessionId, { sessionId: result.sessionId, title: result.sessionTitle, snippet: result.snippet });
  }
  return [...items.values()];
}

function AgentSection({
  agents,
  title,
  onChoose,
  isCli = false,
}: {
  agents: ReturnType<typeof useTeamMemberOptions>;
  title: string;
  onChoose: (agentId: string) => void;
  isCli?: boolean;
}) {
  return (
    <section className={styles.group} aria-label={title}>
      <h2 className={styles.heading}>{title}</h2>
      {agents.map((agent) => (
        <button key={agent.id} type="button" className={styles.result} onClick={() => onChoose(agent.id)}>
          {isCli ? <IconTerminal2 size={16} aria-hidden="true" /> : <IconRobot size={16} aria-hidden="true" />}
          <span className={styles.resultTitle}>{agent.name}</span>
          <IconChevronRight size={14} aria-hidden="true" />
        </button>
      ))}
    </section>
  );
}
