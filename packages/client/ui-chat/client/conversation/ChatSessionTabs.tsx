// 展示中间聊天区的会话标签，处理键盘焦点、标签关闭与未发送内容确认。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconAlertCircle, IconBrandChrome, IconChevronLeft, IconChevronRight, IconGitPullRequest, IconLoader2, IconPin, IconTerminal2, IconX } from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import { ConfirmDialog } from "@lfaa/ui-primitives/client";
import { ChatNewTabMenu } from "./ChatNewTabMenu";
import { ChatTabContextMenu } from "./ChatTabContextMenu";
import { draftTabTitle, moveTabFocus, readChatTabPrefs, toolTabTitle, writeChatTabPref, type ChatTabPref, type TabAccentColor } from "./chat-tab-prefs";
import type { ChatClientStore } from "../store/chat-store";
import type { ChatStoreSnapshot, ChatWorkspaceTab } from "../store/chat-types";
import { useChatSelector } from "../store/use-chat-selector";
import { timelineMessages } from "../locales";
import { clearComposerDraft, composerDraftScope } from "../composer/composer-draft-memory";
import { filterTabsForWorkspace, resolveActiveWorkspaceKey } from "../store/workspace-scope";
import { canForkAgentTerminal, closeAgentTerminal, forkQuerySessionId, startAgentTerminal } from "../store/agent-terminal";
import styles from "./ChatSessionTabs.module.css";

export const CHAT_WORKSPACE_PANEL_ID = "lfaa-chat-workspace-panel";

export function chatWorkspaceTabDomId(tabId: string): string {
  return `${CHAT_WORKSPACE_PANEL_ID}-tab-${encodeURIComponent(tabId)}`;
}

function selectSessionTabs(snapshot: ChatStoreSnapshot) {
  const workspaceKey = resolveActiveWorkspaceKey(snapshot);
  return {
    workspaceKey,
    tabs: filterTabsForWorkspace(snapshot.chatTabs, workspaceKey, snapshot.sessions, snapshot.activeSession),
    activeTabId: snapshot.activeChatTabId,
    sessions: snapshot.sessions,
    runningSessionIds: snapshot.runningSessionIds,
    attention: snapshot.attention,
    showAttention: snapshot.generalSettings.enableDotNotification,
    draftAgentId: snapshot.draftTeam?.agentIds?.[0] ?? null,
  };
}

function tabScope(tab: ChatWorkspaceTab): string {
  if (tab.kind === "tool") return "";
  return tab.kind === "session"
    ? composerDraftScope({ sessionId: tab.sessionId })
    : composerDraftScope({ draftId: tab.draftId, projectId: tab.projectId });
}

/** 标签组件独立订阅会话元信息，流式正文更新不会重建整个聊天工作区。 */
export function ChatSessionTabs({
  store,
  isZh,
  newChatLabel,
  panelId,
  onOpenWorkbenchPanel,
  onOpenAgentSettings,
}: {
  store: ChatClientStore;
  isZh: boolean;
  newChatLabel: string;
  panelId: string;
  onOpenWorkbenchPanel: (kind: "terminal" | "browser" | "review") => void;
  onOpenAgentSettings: () => void;
}) {
  const state = useChatSelector(store, selectSessionTabs);
  const labels = timelineMessages[isZh ? "zh" : "en"];
  const tablistId = `${panelId}-tablist`;
  const tabStrip = useRef<HTMLDivElement>(null);
  const menuBoundaryRef = useRef<HTMLDivElement>(null);
  const [menuBoundary, setMenuBoundary] = useState<{ x: number; y: number; width: number; height: number }>();
  const [closingTab, setClosingTab] = useState<ChatWorkspaceTab | null>(null);
  const [terminalError, setTerminalError] = useState("");
  const [terminalBusy, setTerminalBusy] = useState(false);
  const [forkSessionId, setForkSessionId] = useState<string | null>(null);
  const [scrollState, setScrollState] = useState({ left: false, right: false });
  const [tabPrefs, setTabPrefs] = useState<Record<string, ChatTabPref>>(() => readChatTabPrefs());
  const [contextMenu, setContextMenu] = useState<{ tab: ChatWorkspaceTab; x: number; y: number } | null>(null);
  const terminalBusyRef = useRef(false);
  const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
  const activeSession = activeTab?.kind === "session" ? state.sessions.find((session) => session.id === activeTab.sessionId) : undefined;
  const forkQueryId = forkQuerySessionId(activeSession, state.runningSessionIds);

  useEffect(() => {
    if (!forkQueryId) return;
    let cancelled = false;
    void canForkAgentTerminal(forkQueryId).then((result) => {
      if (!cancelled) setForkSessionId(result.available ? forkQueryId : null);
    }).catch(() => {
      if (!cancelled) setForkSessionId(null);
    });
    return () => { cancelled = true; };
  }, [forkQueryId]);

  useLayoutEffect(() => {
    const element = menuBoundaryRef.current;
    if (!element) return;
    const updateBoundary = () => {
      const rect = element.getBoundingClientRect();
      const next = { x: rect.left, y: 0, width: rect.width, height: window.innerHeight };
      setMenuBoundary((previous) => previous
        && previous.x === next.x
        && previous.width === next.width
        && previous.height === next.height
        ? previous
        : next);
    };
    updateBoundary();
    const observer = new ResizeObserver(updateBoundary);
    observer.observe(element);
    window.addEventListener("resize", updateBoundary);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateBoundary);
    };
  }, []);

  // 监测标签栏横向溢出：超出宽度时左右显示 < / > 滚动箭头。
  useLayoutEffect(() => {
    const strip = tabStrip.current;
    if (!strip) return;
    const syncScroll = () => {
      const left = strip.scrollLeft > 2;
      const right = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2;
      setScrollState((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    syncScroll();
    const observer = new ResizeObserver(syncScroll);
    observer.observe(strip);
    strip.addEventListener("scroll", syncScroll, { passive: true });
    window.addEventListener("resize", syncScroll);
    return () => {
      observer.disconnect();
      strip.removeEventListener("scroll", syncScroll);
      window.removeEventListener("resize", syncScroll);
    };
  }, [state.tabs.length]);

  // 选中标签变化时自动滚入可视区域。
  useEffect(() => {
    if (!state.activeTabId) return;
    const activeEl = tabStrip.current?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(state.activeTabId)}"]`);
    activeEl?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [state.activeTabId, state.tabs.length]);

  const scrollTabsBy = (direction: -1 | 1) => {
    const strip = tabStrip.current;
    if (!strip) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const delta = Math.max(180, Math.round(strip.clientWidth * 0.65)) * direction;
    strip.scrollBy({ left: delta, behavior: reduced ? "auto" : "smooth" });
  };

  useEffect(() => {
    const selected = document.getElementById(chatWorkspaceTabDomId(state.activeTabId));
    selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [panelId, state.activeTabId]);

  const closeTab = (tab: ChatWorkspaceTab) => {
    if (tab.hasDraft) {
      setClosingTab(tab);
      return;
    }
    const scope = tabScope(tab);
    if (scope) void clearComposerDraft(scope);
    if (tab.kind === "tool" && tab.agentTerminal) {
      setTerminalError("");
      void closeAgentTerminal(tab.agentTerminal.terminalId)
        .then(() => store.closeChatTab(tab.id))
        .catch((error: unknown) => setTerminalError(error instanceof Error ? error.message : String(error)));
      return;
    }
    store.closeChatTab(tab.id);
    // 关闭会话标签时同步归档该会话，使其从左二工作区卡片即时移除（历史仍保留可恢复）。
    if (tab.kind === "session") {
      void store.updateSessionMeta(tab.sessionId, { archived: true });
    }
  };

  /** 结构化 Codex 聊天复制历史到新 CLI，原会话继续保留。 */
  const forkToTerminal = async () => {
    if (!activeSession || terminalBusyRef.current) return;
    terminalBusyRef.current = true;
    setTerminalBusy(true);
    setTerminalError("");
    try {
      const result = await startAgentTerminal({
        agentId: "codex",
        projectId: activeSession.projectId,
        ...(activeSession.worktree ? { worktreeId: activeSession.worktree.id } : {}),
        sourceSessionId: activeSession.id,
      });
      store.openAgentTerminalTab({
        terminalId: result.terminalId,
        agentId: "cli:codex",
        agentName: "Codex",
        projectId: activeSession.projectId,
        ...(activeSession.worktree ? { worktree: activeSession.worktree } : {}),
      });
    } catch (error) {
      setTerminalError(error instanceof Error ? error.message : String(error));
    } finally {
      terminalBusyRef.current = false;
      setTerminalBusy(false);
    }
  };

  const confirmClose = () => {
    if (!closingTab) return;
    void clearComposerDraft(tabScope(closingTab));
    store.closeChatTab(closingTab.id);
    if (closingTab.kind === "session") {
      void store.updateSessionMeta(closingTab.sessionId, { archived: true });
    }
    setClosingTab(null);
  };

  const updatePref = (tabId: string, patch: Partial<ChatTabPref>) => {
    setTabPrefs(writeChatTabPref(tabId, patch));
  };

  const resolveTabTitle = (tab: ChatWorkspaceTab, selected: boolean): string => {
    const custom = tabPrefs[tab.id]?.customTitle;
    if (custom) return custom;
    const session = tab.kind === "session" ? state.sessions.find((item) => item.id === tab.sessionId) : null;
    if (tab.kind === "tool") return tab.agentTerminal?.agentName ?? toolTabTitle(tab.contentType, isZh);
    if (tab.kind === "draft") return draftTabTitle(selected ? state.draftAgentId : null, newChatLabel);
    return session?.title || newChatLabel;
  };

  // 固定标签优先排在最前，保持原有相对顺序。
  const orderedTabs = [
    ...state.tabs.filter((tab) => tabPrefs[tab.id]?.pinned),
    ...state.tabs.filter((tab) => !tabPrefs[tab.id]?.pinned),
  ];

  const closeOtherTabs = (keepTab: ChatWorkspaceTab) => {
    for (const tab of orderedTabs) {
      if (tab.id === keepTab.id || tabPrefs[tab.id]?.pinned) continue;
      if (tab.kind === "tool" && tab.agentTerminal) void closeAgentTerminal(tab.agentTerminal.terminalId).catch(() => undefined);
      store.closeChatTab(tab.id);
      if (tab.kind === "session") {
        void store.updateSessionMeta(tab.sessionId, { archived: true });
      }
    }
    if (state.activeTabId !== keepTab.id) void store.activateChatTab(keepTab.id);
  };

  const showScrollArrows = scrollState.left || scrollState.right;
  const ctxTab = contextMenu?.tab ?? null;
  const ctxPref = ctxTab ? tabPrefs[ctxTab.id] : undefined;
  const ctxCanFork = Boolean(ctxTab?.kind === "session" && forkQueryId && forkSessionId === forkQueryId && ctxTab.sessionId === forkQueryId);
  const ctxCanCloseOthers = Boolean(ctxTab && orderedTabs.some((tab) => tab.id !== ctxTab.id && !tabPrefs[tab.id]?.pinned));

  return (
    <>
      <div ref={menuBoundaryRef} className={styles.bar}>
        {showScrollArrows && (
          <button
            type="button"
            className={styles.scrollBtn}
            disabled={!scrollState.left}
            aria-label={isZh ? "向左滚动标签" : "Scroll tabs left"}
            onClick={() => scrollTabsBy(-1)}
          >
            <IconChevronLeft size={14} aria-hidden="true" />
          </button>
        )}
        {orderedTabs.length > 0 && (
          <div ref={tabStrip} id={tablistId} className={styles.tabs} role="tablist" aria-label={labels.chatTabs}>
            {orderedTabs.map((tab, index) => {
            const selected = tab.id === state.activeTabId;
            const session = tab.kind === "session" ? state.sessions.find((item) => item.id === tab.sessionId) : null;
            const title = resolveTabTitle(tab, selected);
            const pref = tabPrefs[tab.id];
            const running = tab.kind === "session" && state.runningSessionIds.includes(tab.sessionId);
            const attention = tab.kind === "session"
              && state.showAttention
              && !session?.muted
              && state.attention.some((item) => item.sessionId === tab.sessionId);
            const ToolIcon = tab.kind === "tool"
              ? (tab.agentTerminal ? null : tab.contentType === "terminal" ? IconTerminal2 : tab.contentType === "diff" ? IconGitPullRequest : IconBrandChrome)
              : null;
            return (
              <div
                key={tab.id}
                className={styles.group}
                data-selected={selected}
                data-tab-color={pref?.color && pref.color !== "none" ? pref.color : undefined}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setContextMenu({ tab, x: event.clientX, y: event.clientY });
                }}
              >
                <button
                  id={chatWorkspaceTabDomId(tab.id)}
                  type="button"
                  role="tab"
                  className={styles.tab}
                  aria-controls={panelId}
                  aria-selected={selected}
                  aria-label={`${title}${running ? `, ${labels.statusRunning}` : ""}${attention ? `, ${labels.statusAttention}` : ""}`}
                  data-tab-id={tab.id}
                  tabIndex={selected ? 0 : -1}
                  title={title}
                  onClick={() => void store.activateChatTab(tab.id)}
                  onAuxClick={(event) => {
                    if (event.button === 1) {
                      event.preventDefault();
                      closeTab(tab);
                    }
                  }}
                  onKeyDown={(event) => moveTabFocus(event.key, () => event.preventDefault(), index, orderedTabs.length, tabStrip.current)}
                >
                  {pref?.pinned && <IconPin size={12} className={styles.pinIcon} aria-hidden="true" />}
                  {ToolIcon && <ToolIcon size={14} aria-hidden="true" />}
                  {running && <IconLoader2 className={styles.running} size={14} aria-hidden="true" />}
                  {!running && attention && <IconAlertCircle className={styles.attention} size={14} aria-hidden="true" />}
                  {!ToolIcon && !running && !attention && (
                    <AgentBrandIcon agentId={tab.kind === "tool" ? tab.agentTerminal?.agentId : tab.kind === "session" ? session?.agentId : state.draftAgentId} size={14} />
                  )}
                  <span className={styles.title}>{title}</span>
                </button>
                <button
                  type="button"
                  className={styles.close}
                  aria-label={labels.closeTab(title)}
                  title={labels.closeTab(title)}
                  onClick={() => closeTab(tab)}
                >
                  <IconX size={13} aria-hidden="true" />
                </button>
              </div>
            );
          })}
          </div>
        )}
        {showScrollArrows && (
          <button
            type="button"
            className={styles.scrollBtn}
            disabled={!scrollState.right}
            aria-label={isZh ? "向右滚动标签" : "Scroll tabs right"}
            onClick={() => scrollTabsBy(1)}
          >
            <IconChevronRight size={14} aria-hidden="true" />
          </button>
        )}
        <ChatNewTabMenu
          store={store}
          isZh={isZh}
          newChatLabel={newChatLabel}
          {...(menuBoundary ? { collisionBoundary: menuBoundary } : {})}
          onOpenWorkbenchPanel={onOpenWorkbenchPanel}
          onOpenAgentSettings={onOpenAgentSettings}
        />
        {terminalError && <span className={styles.terminalError} role="alert" title={terminalError}>{terminalError}</span>}
      </div>
      {contextMenu && ctxTab && (
        <ChatTabContextMenu
          isZh={isZh}
          x={contextMenu.x}
          y={contextMenu.y}
          title={resolveTabTitle(ctxTab, ctxTab.id === state.activeTabId)}
          pinned={Boolean(ctxPref?.pinned)}
          color={(ctxPref?.color ?? "none") as TabAccentColor}
          canForkTerminal={ctxCanFork}
          canCloseOthers={ctxCanCloseOthers}
          onForkTerminal={() => void forkToTerminal()}
          onTogglePin={() => updatePref(ctxTab.id, { pinned: !ctxPref?.pinned })}
          onCopyId={() => {
            const idToCopy = ctxTab.kind === "session" ? ctxTab.sessionId : ctxTab.id;
            void navigator.clipboard?.writeText(idToCopy).catch(() => undefined);
          }}
          onCloseTab={() => closeTab(ctxTab)}
          onCloseOthers={() => closeOtherTabs(ctxTab)}
          onRename={(nextTitle) => {
            if (ctxTab.kind === "session") {
              void store.updateSessionMeta(ctxTab.sessionId, { title: nextTitle });
              updatePref(ctxTab.id, { customTitle: "" });
            } else {
              updatePref(ctxTab.id, { customTitle: nextTitle });
            }
          }}
          onSelectColor={(nextColor) => updatePref(ctxTab.id, { color: nextColor })}
          onDismiss={() => setContextMenu(null)}
        />
      )}
      <ConfirmDialog
        open={Boolean(closingTab)}
        title={labels.closeDraftTitle}
        description={labels.closeDraftDescription}
        cancelLabel={labels.cancel}
        confirmLabel={labels.discard}
        closeLabel={labels.cancel}
        onConfirm={confirmClose}
        onClose={() => setClosingTab(null)}
      />
    </>
  );
}
