// 聊天 Store 的启动与刷新编排：并发拉取会话、模型、规则、记忆、资料库与存储快照，再一次性写入状态。
// 与 Store 类分开，保持核心壳只负责状态与动作分派。
import type { GeneralSettingsConfig } from "../shared/general-settings";
import { fetchJson } from "./chat-http";
import {
  writeStoredDraftProjectId,
  writeStoredDraftSectionId,
  writeStoredSessionId,
} from "./chat-preferences";
import type {
  ChatSessionAttention,
  ChatSessionDetail,
  ChatSessionItem,
  ChatStoreSnapshot,
  LongTermMemoryItem,
  MemoryStatsItem,
  PublicLlmProfileItem,
  RuleDocumentItem,
} from "./chat-types";

/** 启动引导需要的 Store 能力。 */
export interface ChatStoreBootstrapHost {
  getState(): ChatStoreSnapshot;
  patchState(patch: Partial<ChatStoreSnapshot>): void;
  /** 恢复上次仍在后台运行的会话。 */
  resumeRun(sessionId: string): Promise<void>;
  /** 同步后台运行与待处理徽标。 */
  syncBackground(sessionIds: string[], attention: ChatSessionAttention[]): void;
}

/** 首次进入工作台时拉取初始快照；失败时只记录错误，不阻塞界面。 */
export async function hydrateChatStore(host: ChatStoreBootstrapHost): Promise<void> {
  if (typeof window === "undefined") return;
  const currentId = host.getState().activeSessionId;
  const currentTabId = host.getState().activeChatTabId;
  try {
    // 会话详情与列表并行请求：刷新时先恢复对话，不再等列表回来才发第二次请求。
    const detailPromise = currentId
      ? fetchJson<{ session: ChatSessionDetail }>(`/api/chat/sessions/${encodeURIComponent(currentId)}`).catch(() => null)
      : Promise.resolve(null);
    // 首屏仅拉取当前工作区渲染必需数据；/api/storage、/api/library、/api/rules 延迟到进入对应视图或空闲时按需拉取，避免 F5 抢占连接。
    const [sessRes, activeRes, attentionRes, llmRes, memRes, trustRes, generalRes, detailRes] = await Promise.all([
      fetchJson<{ sessions: ChatSessionItem[] }>("/api/chat/sessions"),
      fetchJson<{ sessionIds: string[] }>("/api/agent/active-sessions").catch(() => ({ sessionIds: [] })),
      fetchJson<{ items: ChatSessionAttention[] }>("/api/agent/attention").catch(() => ({ items: [] })),
      fetchJson<{ activeProfileId: string; profiles: PublicLlmProfileItem[] }>("/api/llm/profiles"),
      fetchJson<{ memories: LongTermMemoryItem[]; stats?: MemoryStatsItem }>("/api/memory"),
      fetchJson<{ counts: Record<string, number> }>("/api/agent/trust").catch(() => ({ counts: {} })),
      fetchJson<{ settings: GeneralSettingsConfig }>("/api/chat/general-settings").catch(() => null),
      detailPromise,
    ]);
    const targetId = currentId && sessRes.sessions.some((session) => session.id === currentId) ? currentId : null;
    const activeSession: ChatSessionDetail | null = targetId ? (detailRes?.session ?? null) : null;
    // 初始化期间用户可能已经切换标签；迟到的恢复结果不能覆盖新的选择。
    const stillRestoring = host.getState().activeChatTabId === currentTabId && host.getState().activeSessionId === currentId;
    // 记住的会话已被删除或归档时清掉本地记录，避免下次刷新继续先画恢复骨架。
    if (stillRestoring && currentId && !targetId) {
      writeStoredSessionId(null);
    }
    if (stillRestoring && activeSession) {
      writeStoredDraftProjectId(activeSession.projectId);
      writeStoredDraftSectionId(activeSession.sectionId);
    }
    host.patchState({
      loaded: true,
      sessions: sessRes.sessions,
      ...(stillRestoring ? {
        activeSessionId: targetId,
        activeSession,
        ...(activeSession ? { draftProjectId: activeSession.projectId, draftSectionId: activeSession.sectionId } : {}),
      } : {}),
      smartTrustCounts: trustRes.counts,
      activeProfileId: llmRes.activeProfileId,
      profiles: llmRes.profiles,
      memories: memRes.memories,
      memoryStats: memRes.stats ?? null,
      ...(generalRes ? { generalSettings: generalRes.settings } : {}),
    });
    if (stillRestoring && targetId && activeSession) {
      void host.resumeRun(targetId);
    }
    // 刷新后仍有 Agent 在后台运行的会话继续显示转圈；待确认/待回答也会恢复成侧栏徽标。
    host.syncBackground(activeRes.sessionIds, attentionRes.items);
    // 规则文档在首屏绘制完成后异步补齐，不阻塞首屏交互。
    void fetchJson<{ documents: RuleDocumentItem[] }>("/api/rules")
      .then((rulesRes) => host.patchState({ rules: rulesRes.documents }))
      .catch(() => {});
  } catch (error) {
    host.patchState({
      loaded: true,
      errorMessage: error instanceof Error ? error.message : String(error),
    });
  }
}

/** 重新拉取列表与配置元数据，用于项目切换或外部变更后的轻量刷新（不扫描磁盘存储统计）。 */
export async function refreshChatMeta(
  host: Pick<ChatStoreBootstrapHost, "patchState">,
  projectPath?: string,
): Promise<void> {
  const query = projectPath ? `?projectPath=${encodeURIComponent(projectPath)}` : "";
  const [sessRes, llmRes, rulesRes, memRes, trustRes] = await Promise.all([
    fetchJson<{ sessions: ChatSessionItem[] }>("/api/chat/sessions"),
    fetchJson<{ activeProfileId: string; profiles: PublicLlmProfileItem[] }>("/api/llm/profiles"),
    fetchJson<{ documents: RuleDocumentItem[] }>(`/api/rules${query}`),
    fetchJson<{ memories: LongTermMemoryItem[]; stats?: MemoryStatsItem }>("/api/memory"),
    fetchJson<{ counts: Record<string, number> }>("/api/agent/trust").catch(() => ({ counts: {} })),
  ]);
  host.patchState({
    sessions: sessRes.sessions,
    smartTrustCounts: trustRes.counts,
    activeProfileId: llmRes.activeProfileId,
    profiles: llmRes.profiles,
    rules: rulesRes.documents,
    memories: memRes.memories,
    memoryStats: memRes.stats ?? null,
  });
}
