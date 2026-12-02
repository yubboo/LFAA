// 展示中间聊天区的会话标签，处理键盘焦点、标签关闭与未发送内容确认。
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { IconAlertCircle, IconBrandChrome, IconGitPullRequest, IconLayoutColumns, IconLoader2, IconTerminal2, IconX } from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import { ConfirmDialog } from "@lfaa/ui-primitives/client";
import { ChatNewTabMenu } from "./ChatNewTabMenu";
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
    splitTool: snapshot.splitToolByWorkspace?.[workspaceKey] ?? null,
    tabs: filterTabsForWorkspace(snapshot.chatTabs, workspaceKey, snapshot.sessions, snapshot.activeSession),
    activeTabId: snapshot.activeChatTabId,
    sessions: snapshot.sessions,
    runningSessionIds: snapshot.runningSessionIds,
    attention: snapshot.attention,
    showAttention: snapshot.generalSettings.enableDotNotification,
    draftAgentId: snapshot.draftTeam?.agentIds?.[0] ?? null,
  };
}

/** 通过显式焦点移动支持手动激活：方向键只移动焦点，Enter/Space 才加载会话。 */
function moveTabFocus(event: KeyboardEvent<HTMLButtonElement>, index: number, count: number, strip: HTMLDivElement | null): void {
  const nextIndex = event.key === "Home" ? 0
    : event.key === "End" ? count - 1
      : event.key === "ArrowRight" ? (index + 1) % count
        : event.key === "ArrowLeft" ? (index + count - 1) % count : -1;
  if (nextIndex < 0) return;
  event.preventDefault();
  strip?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
}

function tabScope(tab: ChatWorkspaceTab): string {
  if (tab.kind === "tool") return "";
  return tab.kind === "session"
    ? composerDraftScope({ sessionId: tab.sessionId })
    : composerDraftScope({ draftId: tab.draftId, projectId: tab.projectId });
}

function toolTabTitle(contentType: "terminal" | "diff" | "browser", isZh: boolean): string {
  if (contentType === "terminal") return isZh ? "终端" : "Terminal";
  if (contentType === "diff") return isZh ? "代码审查" : "Diff";
  return isZh ? "浏览器" : "Browser";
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
    setClosingTab(null);
  };

  return (
    <>
      <div ref={menuBoundaryRef} className={styles.bar}>
        <div ref={tabStrip} id={tablistId} className={styles.tabs} role="tablist" aria-label={labels.chatTabs}>
          {state.tabs.map((tab, index) => {
            const selected = tab.id === state.activeTabId;
            const session = tab.kind === "session" ? state.sessions.find((item) => item.id === tab.sessionId) : null;
            const title = tab.kind === "tool"
              ? tab.agentTerminal?.agentName ?? toolTabTitle(tab.contentType, isZh)
              : (session?.title || newChatLabel);
            const running = tab.kind === "session" && state.runningSessionIds.includes(tab.sessionId);
            const attention = tab.kind === "session"
              && state.showAttention
              && !session?.muted
              && state.attention.some((item) => item.sessionId === tab.sessionId);
            const ToolIcon = tab.kind === "tool"
              ? (tab.agentTerminal ? null : tab.contentType === "terminal" ? IconTerminal2 : tab.contentType === "diff" ? IconGitPullRequest : IconBrandChrome)
              : null;
            return (
              <div key={tab.id} className={styles.group} data-selected={selected}>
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
                  onKeyDown={(event) => moveTabFocus(event, index, state.tabs.length, tabStrip.current)}
                >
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
        <ChatNewTabMenu
          store={store}
          isZh={isZh}
          newChatLabel={newChatLabel}
          {...(menuBoundary ? { collisionBoundary: menuBoundary } : {})}
          onOpenWorkbenchPanel={onOpenWorkbenchPanel}
          onOpenAgentSettings={onOpenAgentSettings}
        />
        {forkQueryId && forkSessionId === forkQueryId && (
          <button
            type="button"
            className={styles.splitBtn}
            disabled={terminalBusy}
            aria-label={isZh ? "在新 CLI 中继续" : "Continue in a new CLI"}
            title={isZh ? "在新 CLI 中继续" : "Continue in a new CLI"}
            onClick={() => void forkToTerminal()}
          >
            <IconTerminal2 size={15} aria-hidden="true" />
          </button>
        )}
        {terminalError && <span className={styles.terminalError} role="alert" title={terminalError}>{terminalError}</span>}
        <button
          type="button"
          className={styles.splitBtn}
          data-split-toggle
          data-active={Boolean(state.splitTool) || undefined}
          aria-pressed={Boolean(state.splitTool)}
          aria-label={state.splitTool ? (isZh ? "关闭分屏" : "Close split") : (isZh ? "分屏终端" : "Split terminal")}
          title={state.splitTool ? (isZh ? "关闭分屏" : "Close split") : (isZh ? "分屏终端" : "Split terminal")}
          onClick={() => store.setWorkspaceSplitTool(state.workspaceKey, state.splitTool ? null : "terminal")}
        >
          <IconLayoutColumns size={15} aria-hidden="true" />
        </button>
      </div>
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
