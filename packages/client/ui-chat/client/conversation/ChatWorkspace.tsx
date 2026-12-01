// 渲染中央聊天工作区：空会话引导、流式回复、Agent 思考/行动/检查轨迹卡片与底部输入栏。
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { WorkbenchProjectItem, WorkbenchProjectProvider } from "@lfaa/ui-layout";
import type { ChatClientStore } from "../store/chat-store";
import { useChatSelector } from "../store/use-chat-selector";
import type { ChatLocaleMessages } from "../locales";
import { summarizeTurnChanges } from "../shared/file-activity";
import { useStarterSuggestions } from "./useStarterSuggestions";
import { useChatGutterReclaim } from "./useChatLayoutInsets";
import { useChatScroll } from "./useChatScroll";
import { ChatAnchorBar, buildTurnAnchors } from "./ChatAnchorBar";
import { ChatEmptyState } from "./ChatEmptyState";
import { WorkspaceToolPane } from "./Workspace-Tool-Pane";
import { WorkspaceSplitLayout } from "./Workspace-Split-Layout";
import { ChatTopBar } from "./ChatTopBar";
import { CHAT_WORKSPACE_PANEL_ID, chatWorkspaceTabDomId } from "./ChatSessionTabs";
import { resolveSessionTeam, useTeamMemberOptions } from "../composer/SessionMembersPicker";
import { ChatFlowArea } from "./ChatFlowArea";
import { ComposerDock } from "./ComposerDock";
import { selectWorkspaceSlice } from "./workspace-slice";
import type { ThreadWindowHandle } from "./use-thread-window";
import { ChatComposer } from "../composer/ChatComposer";
import { ChatMessageList, buildHeroProject } from "./ChatMessageList";
import { ConversationTrace } from "./Conversation-Trace";
import { HandoffBar } from "../session/HandoffBar";
import { latestSessionTodos } from "../session/session-todos";
import { useChatComposer } from "../composer/useChatComposer";
import { useMessageActions } from "./useMessageActions";
import { WorkspaceDialogs } from "./WorkspaceDialogs";
import { ChatErrorBanner } from "./ChatErrorBanner";
import { useTurnAnchorScan } from "./useTurnAnchorScan";
import styles from "./ChatWorkspace.module.css";
import composerStyles from "./ChatWorkspace.composer.module.css";

/** 装配会话时间线、流式反馈和输入栏，将发送、停止与历史操作交给聊天 Store。 */
export function ChatWorkspace({
  locale,
  store,
  projects,
  projectProvider,
  onProjectContextChange,
  onOpenSettings,
  onOpenTurnChanges,
  onOpenFilePreview,
  onOpenBrowser, onOpenCanvas, onOpenSkills, onOpenConnectors,
}: {
  locale: ChatLocaleMessages;
  store: ChatClientStore;
  projects: WorkbenchProjectItem[];
  projectProvider?: WorkbenchProjectProvider<ReactNode> | null | undefined;
  /** 在输入框切换或解绑项目时回写工作台项目上下文，供左二高亮与顶部「新聊天」沿用。 */
  onProjectContextChange?: ((projectId: string | null) => void) | undefined;
  onOpenSettings: () => void;
  onOpenTurnChanges?: ((messageId: string) => void) | undefined;
  onOpenFilePreview: (messageId: string, stepId: string) => void;
  onOpenBrowser?: (() => void) | undefined; onOpenCanvas?: (() => void) | undefined; onOpenSkills?: (() => void) | undefined; onOpenConnectors?: (() => void) | undefined;
}) {
  const state = useChatSelector(store, selectWorkspaceSlice);
  const [view, setView] = useState<"chat" | "trace">("chat");
  const [traceTarget, setTraceTarget] = useState<{ messageId: string; stepId: string } | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [bindingProject, setBindingProject] = useState(false);
  const projectBindingPending = useRef(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const activeSession = state.activeSession;
  const team = resolveSessionTeam(activeSession, state.draftTeam);
  const agentOptions = useTeamMemberOptions();
  const messages = activeSession?.messages ?? [];
  // 没有消息时不存在可用轨迹：视图立即按「对话」渲染，避免先闪一帧空轨迹再被 effect 收回。
  const currentView = messages.length === 0 ? "chat" : view;
  const lastMessage = messages.at(-1);
  const clarification = lastMessage?.status === "done" ? lastMessage.clarification : undefined;
  const turnChanges = useMemo(() => summarizeTurnChanges(lastMessage), [lastMessage]);
  // 新会话没有可看的轨迹：清空消息时回到「对话」，避免停在无入口的空轨迹页。
  useEffect(() => { if (messages.length === 0) setView("chat"); }, [messages.length]);

  const activeProjectId = state.workspaceProjectId;
  const activeProject = activeProjectId ? projects.find((item) => item.id === activeProjectId) ?? null : null;
  // 已绑定或草稿绑定的工作树；发送前由草稿状态展示，发送后以服务端会话为准。
  const activeWorktree = state.workspaceWorktree ?? null;
  const clearWorktree = () => {
    if (activeSession) void store.updateSessionMeta(activeSession.id, { worktreeId: null });
    else store.clearDraftWorktree();
  };
  const activeProfile = state.profiles.find((p) => p.id === state.activeProfileId) ?? state.profiles[0];
  const activeKind = activeProfile?.availableModels?.find((model) => model.id === activeProfile.model)?.modelKind;
  const starterSuggestions = useStarterSuggestions({
    messages,
    activeProjectId,
    activeKind,
    homeSuggestions: state.generalSettings.homeSuggestions,
  });

  const needsApiKey = Boolean(activeProfile && activeProfile.kind !== "ollama" && !activeProfile.hasApiKey);
  const isRunning = Boolean(state.runningRunId);
  const paused = !isRunning
    && lastMessage?.role === "assistant"
    && lastMessage.status === "aborted"
    && Boolean(lastMessage.content.trim());
  const selectedFile = state.filePreviewTabs?.find((tab) => tab.id === state.activeFilePreviewId);

  const turnAnchors = useMemo(() => buildTurnAnchors(messages), [messages]);
  // 任务清单由 Agent 写入会话记录；旧会话没有该字段时回落到步骤里的最近一次。
  const sessionTodos = useMemo(
    () => (activeSession?.todos && activeSession.todos.length > 0 ? activeSession.todos : latestSessionTodos(messages)),
    [activeSession?.todos, messages],
  );
  const { scrollAreaRef, threadRef, showScrollBottom, scrollToLatest, pauseFollowing, trackScroll, handleWheel } =
    useChatScroll(activeSession?.id ?? null, turnAnchors.at(-1)?.anchorMsgId, isRunning);
  const { activeTurnIndex, setActiveTurnIndex, handleScroll: handleTurnAnchorScroll } = useTurnAnchorScan(
    turnAnchors.length,
    trackScroll,
  );
  const rootRef = useRef<HTMLElement>(null);
  const activeTabLabelId = chatWorkspaceTabDomId(state.activeChatTabId);
  const composerDockRef = useRef<HTMLDivElement>(null);
  /** 消息列窗口化句柄：长会话里目标消息可能还没渲染，跳转要先经它滚进窗口。 */
  const threadWindowRef = useRef<ThreadWindowHandle | null>(null);

  // 外层工作区视口给「长页面」常驻预留的滚动条槽与输入区高度都由下面两个 hook 实测，
// 会话页自己收回槽位、正文末端让出输入区高度。
  useChatGutterReclaim(rootRef);
  const handleOpenTrace = useCallback((messageId: string, stepId: string) => {
    setTraceTarget({ messageId, stepId });
    setView("trace");
  }, []);
  // 子智能体入口必须是稳定引用：行组件用 memo 隔离历史消息，内联箭头会让每次输入/滚动都重渲染全部消息行。
  const handleOpenSubagent = useCallback((subagentId: string, role?: string) => {
    store.requestRightPanel("subagent", subagentId, { autoExpand: true, ...(role ? { subagentRole: role } : {}) });
  }, [store]);

  // 搜索结果打开会话后暂停触底跟随，滚动到命中的消息并短暂高亮；定位完成即消费请求。
  const pendingJump = state.pendingMessageJump;
  useEffect(() => {
    if (!pendingJump || state.activeSessionId !== pendingJump.sessionId) return;
    if (!activeSession?.messages.some((message) => message.id === pendingJump.messageId)) return;
    pauseFollowing();
    const highlight = (attempt: number) => {
      // 窗口化时目标消息可能不在窗口里：先把它滚进窗口，再按 DOM 精调并高亮。
      threadWindowRef.current?.scrollToMessage(pendingJump.messageId);
      const element = document.getElementById(`chat-message-${pendingJump.messageId}`);
      if (!element) {
        if (attempt < 3) window.setTimeout(() => highlight(attempt + 1), 180);
        return;
      }
      element.scrollIntoView({ block: "center", behavior: "smooth" });
      element.setAttribute("data-search-hit", "true");
      window.setTimeout(() => element.removeAttribute("data-search-hit"), 3200);
      store.consumeMessageJump(pendingJump.nonce);
    };
    const timer = window.setTimeout(() => highlight(0), 260);
    return () => window.clearTimeout(timer);
  }, [activeSession, pendingJump, state.activeSessionId, store]);

  const composer = useChatComposer({
    store, locale, state, activeSession, activeProjectId, isRunning, needsApiKey, onOpenSettings, projectBindingPending,
    agentOptions, sessionTeam: team,
  });

  const draftDirty = Boolean(composer.draft.trim() || composer.attachments.length);
  const sessionReady = !state.activeSessionId || Boolean(activeSession);
  useEffect(() => {
    if (!sessionReady) return;
    store.markActiveComposerDraft(draftDirty);
  }, [draftDirty, sessionReady, state.activeChatTabId, store]);

  // 等待项目绑定写回，避免用户立即发送时沿用旧目录，并同步左二项目上下文。
  const changeProjectBinding = async (projectId: string | null) => {
    if (isRunning || projectBindingPending.current) return;
    projectBindingPending.current = true;
    setBindingProject(true);
    composer.setContextNotice("");
    try {
      await store.setActiveProjectBinding(projectId);
      onProjectContextChange?.(projectId);
    } catch (error) {
      composer.setContextNotice(error instanceof Error ? error.message : String(error));
    } finally {
      projectBindingPending.current = false;
      setBindingProject(false);
    }
  };

  // 消息区动作（编辑、分叉、继续中断、提问、审批、媒体再生成）统一由 useMessageActions 提供。
  const messageActions = useMessageActions({
    store,
    composer,
    locale,
    activeSession,
    activeProjectId,
    busy: isRunning || state.submittingMessage === true || bindingProject,
  });

  // 刷新后已记住会话但详情尚未回来：先按会话骨架渲染，避免闪一下新会话空态再跳到历史对话。
  // 只有确定没有活动会话（全是新会话）时才展示中心引导区，输入栏位置不会来回跳。
  const restoringSession = !sessionReady;
  // 空会话时输入栏并入中心引导区，有消息后回到底部停靠位；停靠时统一用「占位行 + 工具行」的宽卡片。
  const composerInHero = messages.length === 0 && !restoringSession && currentView === "chat";
  // 仅已落盘的历史会话绑定的项目被删时展示告警；空白草稿的失效项目会在项目加载后自动回退到可用默认项目。
  const missingProject = Boolean(activeSession && activeProjectId && projectProvider?.hasLoaded?.() && !activeProject);
  const dockHasNotices = Boolean(missingProject || state.errorMessage || state.streamStatusNotice || state.handoffs.length > 0);
  const composerNode = (
    <ChatComposer
      locale={locale}
      store={store}
      state={state}
      composer={composer}
      agentOptions={agentOptions}
      sessionTeam={team}
      projects={projects}
      workspaceMode="codex"
      docked={composerInHero === false}
      canCreateProject={Boolean(projectProvider)}
      activeProjectId={activeProjectId}
      activeSession={activeSession}
      messages={messages}
      messagesCount={messages.length}
      isRunning={isRunning}
      needsApiKey={needsApiKey}
      clarification={clarification}
      lastMessageId={lastMessage?.id}
      bindingProject={bindingProject}
      stats={turnChanges}
      worktree={activeWorktree ? { branch: activeWorktree.branch, path: activeWorktree.path } : null}
      {...(activeWorktree ? { onClearWorktree: clearWorktree } : {})}
      onSelectProject={(projectId) => void changeProjectBinding(projectId)}
      onCreateProject={() => setCreateDialogOpen(true)}
      onAnswerClarification={(answer) => void store.sendMessage(answer).catch((error: unknown) => composer.setContextNotice(String(error)))}
      onSkipClarification={() => {
        const sessionId = activeSession?.id;
        if (!sessionId) return;
        void store.dismissClarification(sessionId).catch((error: unknown) => composer.setContextNotice(String(error)));
      }}
      onOpenSettings={onOpenSettings}
      onSetSessionTeam={composer.setSessionTeam}
      onOpenBrowser={onOpenBrowser} onOpenCanvas={onOpenCanvas} onOpenSkills={onOpenSkills} onOpenConnectors={onOpenConnectors}
      onDeleteRequest={() => setDeleteConfirmOpen(true)}
      onOpenTurnChanges={onOpenTurnChanges}
    />
  );

  if (!state.hasOpenChat) return <ChatEmptyState id={CHAT_WORKSPACE_PANEL_ID} label={locale.newChat} projectId={state.workspaceProjectId ?? state.draftProjectId} worktree={state.workspaceWorktree} store={store} workspaceLabel={locale.workspaceTitle} />;
  if (state.activeToolTab) return <WorkspaceToolPane id={CHAT_WORKSPACE_PANEL_ID} tab={state.activeToolTab} store={store} contextSessionId={state.activeSession?.id} isZh={locale.isZh} />;

  return (
    <WorkspaceSplitLayout splitTool={state.splitTool} workspaceKey={state.workspaceKey} projectId={state.workspaceProjectId ?? state.draftProjectId} worktree={state.workspaceWorktree} contextSessionId={activeSession?.id} store={store} isZh={locale.isZh} onSelectTool={(tool) => store.setWorkspaceSplitTool(state.workspaceKey, tool)} onClose={() => store.setWorkspaceSplitTool(state.workspaceKey, null)}>
    <section ref={rootRef} id={CHAT_WORKSPACE_PANEL_ID} role="tabpanel" aria-labelledby={activeTabLabelId} className={styles.root} aria-label={locale.workspaceTitle}>
      <ChatTopBar
        view={currentView}
        onChange={setView}
        isZh={locale.isZh}
        showTabs={messages.length > 0}
      />
      {currentView === "trace" && (
        <div className={styles.traceBox}>
          <ConversationTrace key={activeSession?.id ?? "draft"} messages={messages} locale={locale} target={traceTarget} pendingApproval={state.pendingApproval} onResolveApproval={(approved) => void store.resolveApproval(approved)} />
        </div>
      )}
      <ChatFlowArea
        scrollAreaRef={scrollAreaRef}
        hidden={currentView !== "chat"}
        onWheel={handleWheel}
        fade={messages.length > 0}
        onScroll={handleTurnAnchorScroll}
      >
        <ChatMessageList
          locale={locale}
          messages={messages}
          lastMessage={lastMessage}
          clarification={clarification}
          starterSuggestions={starterSuggestions}
          heroProject={buildHeroProject(activeProject, projects, Boolean(projectProvider), changeProjectBinding, () => setCreateDialogOpen(true))}
          restoring={restoringSession}
          heroComposer={composerInHero ? composerNode : null}
          selectedFile={selectedFile}
          pendingApproval={state.pendingApproval}
          memoriesCount={state.memoriesCount}
          isRunning={isRunning}
          showHomeSuggestions={state.generalSettings.homeSuggestions}
          brandWatermark={state.generalSettings.imageWatermark}
          activeSessionId={activeSession?.id ?? ""}
          assistantBodyClass={styles.assistantBody}
          noticeLinkClass={composerStyles.noticeLink}
          threadRef={threadRef}
          scrollElementRef={scrollAreaRef}
          windowHandleRef={threadWindowRef}
          onOpenFilePreview={onOpenFilePreview}
          onOpenTurnChanges={onOpenTurnChanges}
          onOpenBrowser={onOpenBrowser}
          onOpenSubagent={handleOpenSubagent}
          onOpenSession={(sessionId) => void store.openSessionTab(sessionId)}
          onEditContent={messageActions.onEditContent}
          onOpenTrace={handleOpenTrace}
          onBranchToNewChat={messageActions.onBranchToNewChat}
          onContinueInterrupted={messageActions.onContinueInterrupted}
          onSubmitQuestion={messageActions.onSubmitQuestion}
          onResolveApproval={messageActions.onResolveApproval}
          mediaActions={messageActions.mediaActions}
        />
      </ChatFlowArea>

      {currentView === "chat" && <ChatAnchorBar
        turns={turnAnchors}
        activeTurnIndex={activeTurnIndex}
        onJumpToTurn={(anchorMsgId, idx) => {
          setActiveTurnIndex(idx);
          pauseFollowing();
          // 长会话窗口化后目标行可能尚未渲染：先按索引滚进窗口，再由下面的 DOM 分支精调落点。
          threadWindowRef.current?.scrollToMessage(anchorMsgId);
          const viewport = scrollAreaRef.current;
          const target = viewport?.querySelector<HTMLElement>(`[data-turn-anchor="${anchorMsgId}"]`);
          if (!viewport || !target) return;
          viewport.scrollTo({
            top: viewport.scrollTop + target.getBoundingClientRect().top - viewport.getBoundingClientRect().top,
            behavior: isRunning ? "instant" : "smooth",
          });
        }}
      />}

      {/* 输入框大盒子：空会话时输入卡片并入引导区，这里只保留提示条，不留空行。 */}
      {(composerInHero === false || dockHasNotices) && <ComposerDock
        dockRef={composerDockRef}
        isZh={locale.isZh}
        view={currentView}
        todos={sessionTodos}
        paused={paused}
        settled={!isRunning && lastMessage?.role === "assistant" && lastMessage.status === "done"}
        goal={state.activeGoal}
        showScrollBottom={showScrollBottom && messages.length > 0}
        onScrollToLatest={scrollToLatest}
        onEditGoal={(objective) => store.editGoal(objective)}
        onToggleGoalAuto={(next) => store.setGoalAutoContinue(next)}
        notices={(
          <>
            {missingProject && (
              <ChatErrorBanner
                message={locale.isZh ? "绑定的项目不存在，请重新选择项目。" : "The bound project is unavailable. Choose a project again."}
                isZh={locale.isZh}
                showIsolate={false}
                onIsolate={() => {}}
              />
            )}
            {state.errorMessage && (
              <ChatErrorBanner
                message={state.errorMessage}
                isZh={locale.isZh}
                showIsolate={state.workspaceConflict === true}
                onIsolate={() => void store.isolateWorkspace()}
              />
            )}
            {state.streamStatusNotice && (
              <div className={composerStyles.noticeBar} role="status">
                <span>{state.streamStatusNotice}</span>
                {state.degradedStream && (
                  <button type="button" className={composerStyles.noticeLink} onClick={() => store.retryDegradedStream()}>
                    {locale.isZh ? "立即重试恢复" : "Retry now"}
                  </button>
                )}
              </div>
            )}
            {state.handoffs.length > 0 && (
              <div className={styles.composerStack}>
                <HandoffBar
                  handoff={state.handoffs[0]!}
                  isZh={locale.isZh}
                  onAccept={() => void store.acceptHandoff(state.handoffs[0]!.id)}
                  onDismiss={() => store.dismissHandoff(state.handoffs[0]!.id)}
                />
              </div>
            )}
          </>
        )}
      >
        {!composerInHero && composerNode}
      </ComposerDock>}

      <WorkspaceDialogs
        locale={locale}
        store={store}
        activeSession={activeSession}
        projectProvider={projectProvider}
        projectDialogOpen={createDialogOpen}
        deleteDialogOpen={deleteConfirmOpen}
        onCreatedProject={(project) => {
          setCreateDialogOpen(false);
          void changeProjectBinding(project.id);
        }}
        onCloseProjectDialog={() => setCreateDialogOpen(false)}
        onCloseDeleteDialog={() => setDeleteConfirmOpen(false)}
      />
    </section>
    </WorkspaceSplitLayout>
  );
}
