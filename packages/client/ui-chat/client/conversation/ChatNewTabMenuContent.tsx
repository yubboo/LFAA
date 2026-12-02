// 新建标签面板内容：1:1 对标 Orca 启动菜单，包含顶部搜索、快捷工具图标条、带品牌图标的完整代理清单与底部代理设置入口。
import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconBrandChrome,
  IconChevronRight,
  IconGitPullRequest,
  IconLayoutColumns,
  IconMessagePlus,
  IconSearch,
  IconSettings,
  IconTerminal2,
} from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import type { ChatClientStore } from "../store/chat-store";
import type { ChatSearchResult, ChatStoreSnapshot, ChatWorkspaceTab } from "../store/chat-types";
import { useChatSelector } from "../store/use-chat-selector";
import { useTeamMemberOptions } from "../composer/SessionMembersPicker";
import { fetchCliAgentsOverview, type CliAgentSnapshot } from "../settings/cli-agents-client";
import { startAgentTerminal } from "../store/agent-terminal";
import { timelineMessages } from "../locales";
import {
  filterTabsForWorkspace,
  parseWorkspaceKey,
  resolveActiveWorkspaceKey,
  resolveActiveWorkspaceWorktree,
  sessionWorkspaceKey,
  workspaceKeyFor,
} from "../store/workspace-scope";
import styles from "./ChatNewTabMenuContent.module.css";

interface LauncherAgentItem {
  id: string;
  name: string;
  installed: boolean;
  isCli: boolean;
  enabled?: boolean;
  openMode?: "chat" | "terminal";
}

export function selectLauncherState(snapshot: ChatStoreSnapshot) {
  const workspaceKey = resolveActiveWorkspaceKey(snapshot);
  const parsed = parseWorkspaceKey(workspaceKey);
  const activeWorktree = resolveActiveWorkspaceWorktree(snapshot);
  const activeTab = snapshot.chatTabs.find((tab) => tab.id === snapshot.activeChatTabId);
  const sectionId = activeTab?.kind === "draft" ? activeTab.sectionId
    : snapshot.activeSession && sessionWorkspaceKey(snapshot.activeSession) === workspaceKey ? snapshot.activeSession.sectionId
      : workspaceKeyFor(snapshot.draftProjectId, snapshot.draftWorktree?.id) === workspaceKey ? snapshot.draftSectionId : null;
  return {
    workspaceKey,
    tabs: filterTabsForWorkspace(snapshot.chatTabs, workspaceKey, snapshot.sessions, snapshot.activeSession),
    activeTabId: snapshot.activeChatTabId,
    sessions: snapshot.sessions,
    activeProjectId: parsed.projectId,
    activeSectionId: sectionId,
    activeWorktree,
  };
}

function tabTitle(tab: ChatWorkspaceTab, sessions: ChatStoreSnapshot["sessions"], newChatLabel: string, isZh: boolean): string {
  if (tab.kind === "tool") {
    if (tab.agentTerminal) return tab.agentTerminal.agentName;
    return tab.contentType === "terminal" ? (isZh ? "终端" : "Terminal")
      : tab.contentType === "diff" ? (isZh ? "代码审查" : "Diff")
        : (isZh ? "浏览器" : "Browser");
  }
  if (tab.kind === "draft") return newChatLabel;
  return sessions.find((session) => session.id === tab.sessionId)?.title || newChatLabel;
}

function tabAgentId(tab: ChatWorkspaceTab, sessions: ChatStoreSnapshot["sessions"]): string | null {
  if (tab.kind !== "session") return null;
  return sessions.find((session) => session.id === tab.sessionId)?.agentId ?? null;
}

/** 面板只在展开时挂载，按需拉取完整 CLI 代理目录与全文搜索。 */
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
  const teamAgents = useTeamMemberOptions();
  const [cliCatalog, setCliCatalog] = useState<CliAgentSnapshot[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ChatSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState("");
  const launchingRef = useRef(false);

  useEffect(() => {
    searchRef.current?.focus();
    let alive = true;
    void fetchCliAgentsOverview()
      .then((overview) => { if (alive) setCliCatalog(overview.agents ?? []); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const normalized = query.trim().toLocaleLowerCase();

  // 合并本机所有 CLI 代理（含未安装项）与内置角色：已安装排前，未安装排后并带「需要安装」提示。
  const launcherAgents = useMemo<LauncherAgentItem[]>(() => {
    const cliItems: LauncherAgentItem[] = cliCatalog.map((cli) => ({
      id: `cli:${cli.id}`,
      name: cli.name,
      installed: cli.installed,
      isCli: true,
      enabled: cli.enabled,
      openMode: cli.openMode,
    }));
    const seen = new Set(cliItems.map((item) => item.id));
    const roleItems: LauncherAgentItem[] = teamAgents
      .filter((agent) => !seen.has(agent.id))
      .map((agent) => ({
        id: agent.id,
        name: agent.name,
        installed: true,
        isCli: agent.isCli,
      }));
    const installedClis = cliItems.filter((item) => item.installed);
    const uninstalledClis = cliItems.filter((item) => !item.installed);
    return [...installedClis, ...roleItems, ...uninstalledClis];
  }, [cliCatalog, teamAgents]);

  const visibleAgents = launcherAgents.filter((agent) =>
    !normalized || agent.name.toLocaleLowerCase().includes(normalized) || agent.id.toLocaleLowerCase().includes(normalized));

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
      .slice(0, 4)
      .map((session) => ({ sessionId: session.id, title: session.title, agentId: session.agentId, snippet: "" }));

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

  const handleChooseAgent = async (agent: LauncherAgentItem) => {
    if (launchingRef.current) return;
    if (!agent.installed) {
      onOpenAgentSettings();
      close();
      return;
    }
    if (agent.isCli && agent.openMode === "terminal") {
      if (!agent.enabled) {
        setLaunchError(isZh ? `请先在代理设置中启用 ${agent.name}。` : `Enable ${agent.name} in agent settings first.`);
        return;
      }
      launchingRef.current = true;
      setLaunching(true);
      setLaunchError("");
      try {
        const result = await startAgentTerminal({
          agentId: agent.id.replace(/^cli:/u, ""),
          projectId: state.activeProjectId,
          ...(state.activeWorktree ? { worktreeId: state.activeWorktree.id } : {}),
        });
        store.openAgentTerminalTab({
          terminalId: result.terminalId,
          agentId: agent.id,
          agentName: agent.name,
          projectId: state.activeProjectId,
          ...(state.activeWorktree ? { worktree: state.activeWorktree } : {}),
        });
        close();
      } catch (error) {
        setLaunchError(error instanceof Error ? error.message : String(error));
      } finally {
        launchingRef.current = false;
        setLaunching(false);
      }
      return;
    }
    createChat(agent.id);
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

  const toggleSplit = () => {
    if (typeof store.setWorkspaceSplitTool === "function") {
      store.setWorkspaceSplitTool(state.workspaceKey, "terminal");
    } else {
      onOpenWorkbenchPanel("terminal");
    }
    close();
  };

  return (
    <div className={styles.content}>
      <label className={styles.search}>
        <IconSearch size={15} aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          aria-label={labels.newTabSearchLabel}
          placeholder={isZh ? "搜索打开的标签页、历史记录、文件、URL 和代理..." : "Search open tabs, history, files, URLs, and agents..."}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>

      <div className={styles.quickActions} aria-label={labels.quickActions}>
        <button type="button" aria-label={labels.terminalAction} title={labels.terminalAction} onClick={() => openPanel("terminal")}>
          <IconTerminal2 size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={labels.newChatAction} title={labels.newChatAction} onClick={() => createChat()}>
          <IconMessagePlus size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={labels.reviewAction} title={labels.reviewAction} onClick={() => openPanel("review")}>
          <IconGitPullRequest size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={labels.browserAction} title={labels.browserAction} onClick={() => openPanel("browser")}>
          <IconBrandChrome size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={isZh ? "左右分屏" : "Split pane"} title={isZh ? "左右分屏" : "Split pane"} onClick={toggleSplit}>
          <IconLayoutColumns size={16} aria-hidden="true" />
        </button>
        <span className={styles.quickDivider} aria-hidden="true" />
        <button
          type="button"
          className={styles.quickSettings}
          aria-label={labels.agentSettings}
          title={labels.agentSettings}
          onClick={() => { onOpenAgentSettings(); close(); }}
        >
          <IconSettings size={16} aria-hidden="true" />
        </button>
      </div>

      <div className={styles.results}>
        {launchError && <p className={styles.empty} role="alert">{launchError}</p>}
        {visibleAgents.length > 0 && (
          <section className={styles.group} aria-label={labels.agentsHeading}>
            {visibleAgents.map((agent) => (
              <button
                key={agent.id}
                type="button"
                className={styles.result}
                data-uninstalled={!agent.installed || undefined}
                disabled={launching}
                onClick={() => void handleChooseAgent(agent)}
              >
                <AgentBrandIcon agentId={agent.id} size={16} />
                <span className={styles.resultTitle}>{agent.name}</span>
                {!agent.installed && (
                  <span className={styles.installHint}>{isZh ? "需要安装" : "Install"}</span>
                )}
                {agent.installed && agent.isCli && agent.openMode === "terminal" && (
                  <span className={styles.installHint}>CLI</span>
                )}
                <IconChevronRight size={14} className={styles.chevron} aria-hidden="true" />
              </button>
            ))}
          </section>
        )}

        {openTabs.length > 0 && (
          <section className={styles.group} aria-label={labels.openChatsHeading}>
            <h2 className={styles.heading}>{labels.openChatsHeading}</h2>
            {openTabs.map((tab) => (
              <button key={tab.id} type="button" className={styles.result} data-active={tab.id === state.activeTabId} onClick={() => openTab(tab)}>
                {tab.kind === "tool" && tab.agentTerminal ? (
                  <AgentBrandIcon agentId={tab.agentTerminal.agentId} size={15} />
                ) : tab.kind === "tool" ? (
                  tab.contentType === "terminal" ? <IconTerminal2 size={15} aria-hidden="true" />
                    : tab.contentType === "diff" ? <IconGitPullRequest size={15} aria-hidden="true" />
                      : <IconBrandChrome size={15} aria-hidden="true" />
                ) : (
                  <AgentBrandIcon agentId={tabAgentId(tab, state.sessions)} size={15} />
                )}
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
                <AgentBrandIcon agentId={item.agentId} size={15} />
                <span className={styles.resultCopy}>
                  <span className={styles.resultTitle}>{item.title || newChatLabel}</span>
                  {item.snippet && <span className={styles.snippet}>{item.snippet}</span>}
                </span>
                <IconChevronRight size={14} className={styles.chevron} aria-hidden="true" />
              </button>
            ))}
            {searching && <p className={styles.hint}>{labels.searchingChats}</p>}
          </section>
        )}

        {normalized && openTabs.length === 0 && recentSessions.length === 0 && visibleAgents.length === 0 && !searching && (
          <p className={styles.empty}>{labels.noNewTabResults}</p>
        )}
      </div>

      <div className={styles.footer}>
        <button type="button" className={styles.settings} onClick={() => { onOpenAgentSettings(); close(); }}>
          <IconSettings size={15} aria-hidden="true" />
          <span>{isZh ? "代理设置..." : "Agent settings..."}</span>
        </button>
      </div>
    </div>
  );
}

function buildSearchItems(results: ChatSearchResult[], openSessionIds: Set<string>) {
  const items = new Map<string, { sessionId: string; title: string; agentId?: string; snippet: string }>();
  for (const result of results) {
    if (openSessionIds.has(result.sessionId) || items.has(result.sessionId)) continue;
    items.set(result.sessionId, { sessionId: result.sessionId, title: result.sessionTitle, snippet: result.snippet });
  }
  return [...items.values()];
}
