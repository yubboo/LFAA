// 声明 @lfaa/chat/client 浏览器端状态与 API 数据模型（无 Node 专有依赖）。
import type { GeneralSettingsConfig, ReasoningLevelOption } from "../shared/general-settings";
import type { AgentRunMetrics, AgentStepTrace, ChatMessageAttachment, ChatMessageReference, PendingQuestion, UserClarification } from "@lfaa/memory";
import type { QueuedMessage } from "./chat-queue";

export type { GeneralSettingsConfig, OpenSourcePackageInfo, ReasoningLevelOption } from "../shared/general-settings";
export type AgentPermissionMode = "ask" | "smart" | "full";
/** 统一时间线上思考、操作和检查步骤的公开状态。 */
export type AgentStepItem = AgentStepTrace;
export type AgentPhase = AgentStepItem["phase"];
export type AgentStepStatus = AgentStepItem["status"];

/** 单次运行的耗时与上下文构成，字段与 Host 的 AgentRunMetrics 对应。 */
export type ChatRunMetrics = AgentRunMetrics;

/** 提供聊天界面所需的消息内容、时间及运行信息。 */
export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  reasoning?: string;
  reasoningDurationMs?: number;
  runDurationMs?: number;
  progressText?: string;
  steps?: AgentStepItem[];
  status?: "streaming" | "done" | "error" | "aborted";
  model?: string;
  clarification?: UserClarification;
  /** 用户消息上传的图片引用，旧消息与助手消息可缺省。 */
  attachments?: ChatMessageAttachment[];
  /** 用户消息引用过的会话内生成图片，旧消息可缺省。 */
  references?: ChatMessageReference[];
  /** 媒体生成中的占位消息：消息区按目标比例显示生成卡片，完成前没有正文。 */
  mediaGenerating?: { kind: "image" | "video" | "audio"; ratio?: string };
  /** 本轮运行累计的模型用量，供应商未返回时缺省。 */
  tokenUsage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    cachedPromptTokens?: number;
  };
  /** 本轮运行的耗时与上下文构成，旧消息可能缺省。 */
  metrics?: ChatRunMetrics;
  /** 本轮按模型单价换算的人民币成本。 */
  cost?: { amount: number; currency: "CNY"; input: number; cachedInput: number; output: number };
  /** 多 Agent 协作会话里的发言者 id 与分工摘要。 */
  authorAgentId?: string;
  speakerTask?: string;
  createdAt: number;
}

/** 描述侧栏定位与排序使用的会话摘要。 */
/** 会话绑定的 Git 工作树摘要；路径由 Host 解析，界面只负责展示。 */
export interface ChatSessionWorktree {
  id: string;
  projectId: string;
  path: string;
  branch: string;
  repositoryRoot: string;
}

export interface ChatSessionItem {
  id: string;
  title: string;
  projectId: string | null;
  sectionId: string | null;
  /** 绑定工作树时由 Host 返回；旧会话缺省。 */
  worktree?: ChatSessionWorktree;
  pinned: boolean;
  archived: boolean;
  unread?: boolean;
  /** 静音该会话的通知与侧栏待处理徽标。 */
  muted?: boolean;
  /** 客户端临时草稿：没有 Host 会话记录，只用于左二项目下的可返回行。 */
  draft?: boolean;
  /** 草稿正在收起：侧栏保留一个动画时长后由 store 移除。 */
  draftExiting?: boolean;
  messageCount: number;
  summary?: string;
  sessionPreset?: string;
  /** 单聊指定的 agent id；缺省为内置小鱼。 */
  agentId?: string;
  /** 独立子会话委派的父会话 ID、委派 ID、状态与任务摘要。 */
  parentSessionId?: string;
  delegationId?: string;
  delegationStatus?: "queued" | "running" | "waiting_user" | "completed" | "failed" | "stopped" | "unknown";
  delegationTask?: string;
  /** 会话形态与多 Agent 协作配置（N≥2 自动进入群协作）。 */
  kind?: "single" | "group";
  group?: {
    agentIds: string[];
    memberRoles?: Record<string, string>;
    hostAgentId?: string;
    maxSpeakersPerRound?: number;
    memberMaxSteps?: number;
  };
  /** 等待用户回答的澄清问题；回答或开始新一轮后清除。 */
  pendingQuestion?: PendingQuestion;
  createdAt: number;
  updatedAt: number;
}

/** 会话需要用户处理的状态，供左二栏徽标与通知使用。 */
export interface ChatSessionAttention {
  sessionId: string;
  kind: "approval" | "question";
  toolName?: string;
  question?: string;
  options?: string[];
  messageId?: string;
}

/** 会话全文搜索命中项；与 Host `/api/chat/search` 返回结构一致。 */
export interface ChatSearchResult {
  sessionId: string;
  sessionTitle: string;
  archived: boolean;
  projectId: string | null;
  messageId?: string;
  role?: "user" | "assistant";
  snippet: string;
  match: "title" | "message";
  updatedAt: number;
}

/** 待滚动到并高亮的目标消息；跨搜索弹窗与聊天视图共享。 */
export interface MessageJumpRequest {
  sessionId: string;
  messageId: string;
  nonce: number;
}

/** 返回选中会话及其消息，供中央工作区渲染。 */
export interface ChatSessionDetail extends ChatSessionItem {
  messages: ChatMessageItem[];
  /** 会话当前任务清单；旧会话缺省，界面按「没有清单」处理。 */
  todos?: AgentStepItem["todos"];
}

/** 目标状态：进行中、已完成、受阻；与 Host 的 @lfaa/goal 契约保持一致。 */
export type ChatGoalStatus = "active" | "complete" | "blocked";

/** 当前会话的目标摘要；只取输入框目标条需要的字段，不复制完整进展日志。 */
export interface ChatGoalItem {
  id: string;
  title: string;
  objective: string;
  status: ChatGoalStatus;
  progress: { done: number; total: number };
  updatedAt: number;
  /** 已自动续跑的轮次。 */
  rounds: number;
  /** 自动续跑轮数上限。 */
  maxRounds: number;
  /** 是否允许自动续跑；用户可在 GoalBar 暂停。 */
  autoContinue: boolean;
  /** 最近一次自动续跑时间。 */
  lastContinuedAt?: number;
}

/** 定义模型目录中可供浏览器识别的思考档位元数据。 */
export interface ModelCapabilityItem {
  id: string;
  displayName?: string;
  /** 模型用途：对话 / 生图 / 生视频 / 语音 / 向量化。 */
  modelKind?: "chat" | "image" | "video" | "audio" | "embedding";
  supportsReasoning: boolean;
  reasoningMode: "none" | "fixed" | "effort";
  reasoningLevels: ReasoningLevelOption[];
  defaultReasoningLevel?: ReasoningLevelOption;
}

export type LlmApiProtocolOption =
  | "openai-chat"
  | "openai-responses"
  | "anthropic-messages"
  | "gemini-generate-content";

/** 表示浏览器可见的模型档案，密钥只以脱敏形式出现。 */
export interface PublicLlmProfileItem {
  id: string;
  providerId?: string;
  name: string;
  kind: "openai-compatible" | "deepseek" | "ollama";
  apiProtocol?: LlmApiProtocolOption;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  configured: boolean;
  /** 火山方舟 Agent Plan 档位；Small / Medium 不展示 Seedance 视频模型。 */
  agentPlanTier?: "small" | "medium" | "large" | "max";
  availableModels: ModelCapabilityItem[];
  temperature?: number;
  maxTokens?: number;
  contextWindowTokens?: number;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  cachedInputPricePerMillion?: number;
  updatedAt: number;
}

export interface RuleDocumentItem {
  id: string;
  layer: "system" | "project" | "user";
  title: string;
  source: string;
  content: string;
  readOnly: boolean;
}

export type MemoryKindItem = "preference" | "fact" | "decision" | "pitfall" | "convention";

export interface LongTermMemoryItem {
  id: string;
  kind: MemoryKindItem;
  scope: "global" | "project" | "team" | "session";
  projectId: string | null;
  content: string;
  tags: string[];
  confidence: number;
  hits: number;
  lastUsedAt: number;
  source?: { sessionId?: string; toolName?: string; runId?: string };
  agentId?: string;
  supersededBy?: string;
  createdAt: number;
  updatedAt: number;
}

/** 记忆库统计：活跃/已替代/归档条数与各类型分布。 */
export interface MemoryStatsItem {
  total: number;
  active: number;
  superseded: number;
  archived: number;
  byKind: Record<MemoryKindItem, number>;
}

/** 承载正在等待用户决策的工具请求及其提示。 */
export interface PendingApprovalBanner {
  runId: string;
  approvalId: string;
  toolName: string;
  permissionLevel: "write" | "exec";
  argsPreview: string;
  permissionMode?: AgentPermissionMode;
  approvalPattern?: string;
  approvalCount?: number;
  approvalThreshold?: number;
  highRisk?: boolean;
  riskReason?: string;
}

export type LibraryItemCategory = "artifact" | "asset";
export type StorageLocationMode = "default" | "project" | "custom";

/** 定义资料库列表与预览使用的资产索引信息。 */
export interface LibraryAssetItem {
  id: string;
  category: LibraryItemCategory;
  title: string;
  fileName: string;
  relativePath: string;
  mimeType: string;
  sizeBytes: number;
  summary?: string;
  tags: string[];
  projectId: string | null;
  sourceSessionId?: string;
  sourceRunId?: string;
  createdAt: number;
  updatedAt: number;
}

/** 向设置表单提供当前存储模式、目录与迁移相关状态。 */
export interface StorageConfigState {
  dataRoot: string;
  defaultDataRoot: string;
  recommendedProjectDataRoot: string;
  appDataRoot?: string;
  sessionsRoot?: string;
  mode: StorageLocationMode;
  updatedAt: number;
}

export interface StorageStats {
  dataRoot: string;
  memoryCount: number;
  sessionCount: number;
  artifactCount: number;
  assetCount: number;
  totalBytes: number;
}

export interface StorageMigrationResult {
  fromRoot: string;
  toRoot: string;
  copiedFiles: number;
  copiedBytes: number;
  verified: boolean;
  state: StorageConfigState;
  stats: StorageStats;
}

/** 约定聊天 Store 向 React 订阅者提交的会话、设置和运行快照。 */
export interface FilePreviewTab {
  id: string;
  path: string;
  relativePath?: string;
  projectId?: string | null;
  /** 打开文件时所在的工作树；缺省表示项目主目录。 */
  worktreeId?: string;
  messageId?: string;
  stepId?: string;
  targetLine?: number;
  endLine?: number;
}

/** 交接条展示的待接手任务；字段与 @lfaa/handoff 的列表接口一致。 */
export interface ChatHandoffItem {
  id: string;
  title: string;
  summary: string;
  nextSteps: string[];
  fromSessionId: string;
  toSessionId?: string;
  projectId: string | null;
  createdAt: number;
}

/** 中间工作区标签类型，对齐 Orca TabContentType。 */
export type WorkspaceTabContentType = "agent-session" | "terminal" | "diff" | "browser";

/** 中间工作区打开的会话、本地草稿或工作区级工具标签（终端 / 变更审查 / 浏览器）。 */
export type ChatWorkspaceTab =
  | {
      id: string;
      kind: "session";
      sessionId: string;
      hasDraft: boolean;
      /** 缓存所属工作区键，便于会话列表加载前按工作区隔离显示。 */
      workspaceKey?: string | undefined;
      contentType?: WorkspaceTabContentType | undefined;
    }
  | {
      id: string;
      kind: "draft";
      draftId: string;
      projectId: string | null;
      sectionId: string | null;
      worktree?: ChatSessionWorktree | undefined;
      sessionPreset?: string | undefined;
      team?: { agentIds: string[]; memberRoles?: Record<string, string> } | undefined;
      hasDraft: boolean;
      contentType?: WorkspaceTabContentType | undefined;
    }
  | {
      id: string;
      kind: "tool";
      contentType: "terminal" | "diff" | "browser";
      workspaceKey: string;
      projectId: string | null;
      worktree?: ChatSessionWorktree | undefined;
      /** CLI 智能体终端拥有独立进程身份，不与普通终端共用。 */
      agentTerminal?: { terminalId: string; agentId: string; agentName: string } | undefined;
      hasDraft: false;
    };

export interface ChatStoreSnapshot {
  loaded: boolean;
  sessions: ChatSessionItem[];
  /** 所有工作区已打开的会话与草稿标签；顶栏按 activeWorkspaceKey 投影。 */
  chatTabs: ChatWorkspaceTab[];
  activeChatTabId: string;
  /** 当前激活的工作区键（project:<id>:main / project:<id>:wt:<wtId> / standalone）。 */
  activeWorkspaceKey?: string | undefined;
  /** 当前激活工作区的工作树快照（无活动会话或空工作区时仍保持右栏与新建草稿绑定）。 */
  activeWorkspaceWorktree?: ChatSessionWorktree | undefined;
  /** 各工作区最后激活的标签 id，切换回工作区时自动恢复。 */
  activeTabIdByWorkspace?: Record<string, string> | undefined;
  /** 各工作区中央右半屏分屏工具（终端 / 代码审查 / 浏览器），随工作区独立记忆。 */
  splitToolByWorkspace?: Record<string, "terminal" | "diff" | "browser"> | undefined;
  activeSessionId: string | null;
  activeSession: ChatSessionDetail | null;
  /** 当前新会话草稿的虚拟行；只有用户主动开新会话后存在，切到历史会话即清空。 */
  draftSession?: ChatSessionItem | null;
  /** 正在收起的上一行草稿：只用于左二退场动画，超时后清空。 */
  exitingDraftSession?: ChatSessionItem | null;
  /** 当前会话最近一个未完成目标；undefined 表示尚未读取，null 表示没有目标。 */
  activeGoal?: ChatGoalItem | null | undefined;
  draftProjectId: string | null;
  draftSectionId: string | null;
  /** 新会话草稿绑定的工作树；发送时只提交 id，由 Host 解析。 */
  draftWorktree?: ChatSessionWorktree | undefined;
  draftSessionPreset?: string | undefined;
  /** 新聊天草稿态预设的协作 Agent 成员与分工；发首条消息时随会话一并创建。 */
  draftTeam?: { agentIds: string[]; memberRoles?: Record<string, string> } | undefined;
  submittingMessage?: boolean;
  runningRunId: string | null;
  /** 正在运行 Agent 的会话 id：切走会话后仍用于在左二栏显示工作转圈。 */
  runningSessionIds: string[];
  /** 当前需要用户确认或回答的会话；用于侧栏徽标与系统通知。 */
  attention: ChatSessionAttention[];
  /** 搜索结果点击后待定位的消息；聊天视图消费后清空。 */
  pendingMessageJump: MessageJumpRequest | null;
  queuedMessages: QueuedMessage[];
  /** 当前会话待接手的交接（同一项目、pending）；只在输入框上方展示第一条。 */
  handoffs: ChatHandoffItem[];
  pendingApproval: PendingApprovalBanner | null;
  filePreviewTabs: FilePreviewTab[];
  activeFilePreviewId: string | null;
  rightStageKind?: "file" | "browser" | "review" | "subagent" | null;
  /** 右侧工作台是否自动跟随 Agent 的浏览器/文件/后台任务活动（默认开启）。 */
  followAgentWorkbench: boolean;
  rightPanelRequest?: {
    tab: string;
    url?: string;
    subagentRole?: string;
    devtoolsTab?: "console" | "network";
    autoExpand?: boolean;
    refreshBrowser?: boolean;
    nonce: number;
  } | null;
  pendingComposerInsert?: { text: string; nonce: number } | null;
  permissionMode: AgentPermissionMode;
  smartTrustCounts: Record<string, number>;
  activeProfileId: string;
  profiles: PublicLlmProfileItem[];
  rules: RuleDocumentItem[];
  memories: LongTermMemoryItem[];
  memoryStats: MemoryStatsItem | null;
  libraryAssets: LibraryAssetItem[];
  storageState: StorageConfigState | null;
  storageStats: StorageStats | null;
  generalSettings: GeneralSettingsConfig;
  reasoningLevel: ReasoningLevelOption;
  streamStatusNotice: string;
  degradedStream: { runId: string; sessionId: string; assistantMessageId: string; lastSeq: number } | null;
  errorMessage: string;
  /** 启动被工作区租约拒绝：显示「用工作树并行」入口，下一次发送或隔离成功后清除。 */
  workspaceConflict?: boolean;
}
