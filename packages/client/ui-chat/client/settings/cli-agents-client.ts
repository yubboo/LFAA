// 浏览器端官方 CLI 代理管理客户端：封装 /api/cli-agents/* 请求与公共类型，供设置页与聊天模型选择器共用。
// 关联：packages/host/web-server/src/handlers/handlers-cli-agents.ts；运行环境：浏览器。
import { fetchJson } from "../store/chat-http";

export type CliAgentMode = "chat" | "terminal";
/** 单项打开方式可以跟随全局默认或显式覆盖。 */
export type CliAgentOpenModePreference = CliAgentMode | "inherit";
/** 单个智能体权限覆盖模式。 */
export type CliAgentPermissionOverride = "inherit" | "ask" | "smart" | "full" | "agent-default";
/** CLI 安装来源：LFAA 受管目录、系统 PATH 或未安装。 */
export type CliAgentInstallSource = "managed" | "system" | "none";
/** CLI 代理聊天协议轨：原生 app-server、通用 ACP、Pi RPC、stream-json 或仅终端 PTY。 */
export type CliAgentProtocol = "native-app-server" | "acp" | "pi-rpc" | "stream-json" | "pty-only";

export interface CustomCliAgentInput {
  id?: string;
  name: string;
  binary: string;
  protocol: "acp" | "pty-only";
  acpArgs?: string[];
  terminalCommand?: string;
  loginCommand?: string;
  description?: string;
}

export interface CliAgentInstallTaskSnapshot {
  id: string;
  agentId: string;
  action: "install" | "update" | "uninstall";
  status: "running" | "succeeded" | "failed" | "cancelled";
  command: string;
  logs: string[];
  error: string | null;
  startedAt: number;
  updatedAt: number;
}

export type AntigravityAuthMethod =
  | "oauth-personal"
  | "oauth-business"
  | "gemini-api-key"
  | "agent-platform";

export interface AntigravityAuthSnapshot {
  method: AntigravityAuthMethod;
  gcpProject: string;
  gcpLocation: string;
  hasApiKey: boolean;
  adcDetected: boolean;
  detectedGcpProject: string | null;
}

export interface AntigravityAccountSnapshotView {
  id: string;
  label: string;
  savedAt: number;
  isCurrent: boolean;
}

export interface AntigravityVaultOverview {
  currentDetected: boolean;
  currentSaved: boolean;
  snapshots: AntigravityAccountSnapshotView[];
}

export interface CliAgentAccount {
  id: string;
  label: string;
  homeDir: string;
  createdAt: number;
}

export interface CliAgentSnapshot {
  id: string;
  name: string;
  vendor: string;
  binary: string;
  descriptionZh: string;
  descriptionEn: string;
  supportsChat: boolean;
  protocol?: CliAgentProtocol;
  acpArgs?: string[];
  isCustom?: boolean;
  supportsAccounts: boolean;
  accountEnvVar: string | null;
  loginCommand: string;
  terminalCommand: string;
  installHint: string;
  docsUrl: string;
  installed: boolean;
  installSource?: CliAgentInstallSource;
  binaryPath: string | null;
  managedBinaryPath?: string | null;
  systemBinaryPath?: string | null;
  canAutoInstall?: boolean;
  packageName?: string | null;
  version: string | null;
  latestVersion?: string | null;
  hasUpdate?: boolean;
  activeTask?: CliAgentInstallTaskSnapshot | null;
  systemLoginDetected: boolean;
  systemAccountLabel?: string | null;
  enabled: boolean;
  openMode: CliAgentMode;
  openModePreference: CliAgentOpenModePreference;
  commandOverride?: string | null;
  permissionMode?: CliAgentPermissionOverride;
  envVars?: Record<string, string>;
  extraArgs: string;
  selectedModel: string | null;
  selectedReasoningEffort: string | null;
  selectedServiceTier: string | null;
  activeAccountId: string | null;
  accounts: CliAgentAccount[];
  antigravityAuth?: AntigravityAuthSnapshot;
}

export interface CliAgentServiceTier {
  id: string;
  name: string;
  description?: string;
}

export interface CliAgentModelOption {
  id: string;
  displayName: string;
  description?: string;
  isDefault?: boolean;
  reasoningEfforts?: string[];
  defaultReasoningEffort?: string | null;
  serviceTiers?: CliAgentServiceTier[];
}

export interface CliAgentModelsResult {
  agentId: string;
  source: "live" | "builtin";
  models: CliAgentModelOption[];
  selectedModel: string | null;
  selectedReasoningEffort: string | null;
  selectedServiceTier: string | null;
  fetchedAt: number;
}

export interface CliAgentsOverview {
  defaultOpenMode: CliAgentMode;
  defaultAgentId?: string | null;
  agents: CliAgentSnapshot[];
}

export interface CliAgentCommandResponse {
  agentId: string;
  action: "login" | "terminal";
  command: string;
  envOverlay: Record<string, string>;
  accountLabel: string | null;
}

export interface CliLoginSessionSnapshot {
  id: string;
  agentId: string;
  accountId: string | null;
  status: "starting" | "waiting_browser" | "succeeded" | "failed" | "cancelled";
  authUrl: string | null;
  message: string;
  startedAt: number;
  updatedAt: number;
}

const CLI_AGENTS_CHANGE_EVENT = "lfaa:cli-agents-changed";
const CLI_MODELS_CACHE_PREFIX = "lfaa:cli-agent-models:v3:";
const cliModelsMemoryCache = new Map<string, CliAgentModelsResult>();
const cliModelsInFlight = new Map<string, Promise<CliAgentModelsResult>>();

/** 在跳转设置中心前预设目标子页为「CLI 代理」，确保直达 CLI 代理管理面板而不是落回默认模型卡片。 */
export function requestCliAgentsSettingsTab(): void {
  try {
    window.sessionStorage.setItem("lfaa:settings-config-tab", "cli-agents");
  } catch {
    // 忽略无痕模式或存储受限
  }
  window.dispatchEvent(new CustomEvent("lfaa:settings-config-tab", { detail: "cli-agents" }));
}

/** 同步读取某个 CLI 代理已缓存的模型列表（先读内存再读 localStorage），避免切换 Agent 时反复加载。 */
export function readCachedCliAgentModels(agentId: string): CliAgentModelsResult | null {
  const inMemory = cliModelsMemoryCache.get(agentId);
  if (inMemory) return inMemory;
  try {
    const raw = window.localStorage.getItem(`${CLI_MODELS_CACHE_PREFIX}${agentId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CliAgentModelsResult;
    if (parsed && Array.isArray(parsed.models) && parsed.models.length > 0) {
      cliModelsMemoryCache.set(agentId, parsed);
      return parsed;
    }
  } catch {
    // 忽略存储受限或历史脏数据
  }
  return null;
}

function writeCachedCliAgentModels(agentId: string, result: CliAgentModelsResult): void {
  cliModelsMemoryCache.set(agentId, result);
  try {
    if (result.models.length > 0) {
      window.localStorage.setItem(`${CLI_MODELS_CACHE_PREFIX}${agentId}`, JSON.stringify(result));
    }
  } catch {
    // 忽略存储配额限制
  }
}

/** 广播 CLI 代理配置变化，通知输入栏模型选择器同步刷新。 */
export function notifyCliAgentsChanged(overview?: CliAgentsOverview): void {
  window.dispatchEvent(new CustomEvent(CLI_AGENTS_CHANGE_EVENT, { detail: overview ?? null }));
}

export function subscribeCliAgentsChanged(listener: (overview: CliAgentsOverview | null) => void): () => void {
  const handler = (event: Event) => {
    listener((event as CustomEvent<CliAgentsOverview | null>).detail ?? null);
  };
  window.addEventListener(CLI_AGENTS_CHANGE_EVENT, handler);
  return () => window.removeEventListener(CLI_AGENTS_CHANGE_EVENT, handler);
}

export function fetchCliAgentsOverview(): Promise<CliAgentsOverview> {
  return fetchJson<CliAgentsOverview>("/api/cli-agents");
}

export async function fetchCliAgentModels(
  agentId: string,
  options?: { refresh?: boolean },
): Promise<CliAgentModelsResult> {
  if (!options?.refresh) {
    const cached = readCachedCliAgentModels(agentId);
    if (cached) return cached;
    const pending = cliModelsInFlight.get(agentId);
    if (pending) return pending;
  }
  const suffix = options?.refresh ? "?refresh=1" : "";
  const request = fetchJson<CliAgentModelsResult>(`/api/cli-agents/${encodeURIComponent(agentId)}/models${suffix}`)
    .then((fresh) => {
      writeCachedCliAgentModels(agentId, fresh);
      return fresh;
    })
    .finally(() => {
      cliModelsInFlight.delete(agentId);
    });
  cliModelsInFlight.set(agentId, request);
  return request;
}

/** 在后台静默预热已安装 CLI 的模型缓存（已缓存或正在拉取则直接跳过），确保首次切入秒开。 */
export function prefetchCliAgentModels(agentIds: readonly string[]): void {
  for (const agentId of agentIds) {
    if (readCachedCliAgentModels(agentId) || cliModelsInFlight.has(agentId)) continue;
    void fetchCliAgentModels(agentId).catch(() => undefined);
  }
}

export async function refreshCliAgentsOverview(): Promise<CliAgentsOverview> {
  const overview = await fetchJson<CliAgentsOverview>("/api/cli-agents/refresh", { method: "POST" });
  notifyCliAgentsChanged(overview);
  return overview;
}

export async function updateCliAgentsGlobal(patch: {
  defaultOpenMode?: CliAgentMode;
  defaultAgentId?: string | null;
  applyToAll?: boolean;
}): Promise<CliAgentsOverview> {
  const overview = await fetchJson<CliAgentsOverview>("/api/cli-agents/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  notifyCliAgentsChanged(overview);
  return overview;
}

export async function updateCliAgentConfig(
  agentId: string,
  patch: Partial<{
    enabled: boolean;
    openMode: CliAgentOpenModePreference;
    commandOverride: string | null;
    permissionMode: CliAgentPermissionOverride;
    envVars: Record<string, string>;
    extraArgs: string;
    selectedModel: string | null;
    selectedReasoningEffort: string | null;
    selectedServiceTier: string | null;
    activeAccountId: string | null;
    antigravityAuth: Partial<{
      method: AntigravityAuthMethod;
      gcpProject: string;
      gcpLocation: string;
      apiKey: string;
    }>;
  }>,
): Promise<CliAgentsOverview> {
  const overview = await fetchJson<CliAgentsOverview>(`/api/cli-agents/${encodeURIComponent(agentId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  notifyCliAgentsChanged(overview);
  return overview;
}

export async function addCliAgentAccount(agentId: string, label: string): Promise<CliAgentsOverview> {
  const res = await fetchJson<{ overview: CliAgentsOverview }>(`/api/cli-agents/${encodeURIComponent(agentId)}/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label }),
  });
  notifyCliAgentsChanged(res.overview);
  return res.overview;
}

export async function removeCliAgentAccount(agentId: string, accountId: string): Promise<CliAgentsOverview> {
  const overview = await fetchJson<CliAgentsOverview>(
    `/api/cli-agents/${encodeURIComponent(agentId)}/accounts/${encodeURIComponent(accountId)}`,
    { method: "DELETE" },
  );
  notifyCliAgentsChanged(overview);
  return overview;
}

export function buildCliAgentCommand(agentId: string, action: "login" | "terminal"): Promise<CliAgentCommandResponse> {
  return fetchJson<CliAgentCommandResponse>(`/api/cli-agents/${encodeURIComponent(agentId)}/command`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
}

export async function startCliAgentLogin(
  agentId: string,
  options?: { label?: string; accountId?: string | null },
): Promise<CliLoginSessionSnapshot> {
  const res = await fetchJson<{ loginSession: CliLoginSessionSnapshot }>(
    `/api/cli-agents/${encodeURIComponent(agentId)}/login/start`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options ?? {}),
    },
  );
  return res.loginSession;
}

export async function fetchCliAgentLoginStatus(loginId: string): Promise<CliLoginSessionSnapshot> {
  const res = await fetchJson<{ loginSession: CliLoginSessionSnapshot }>(
    `/api/cli-agents/login/${encodeURIComponent(loginId)}`,
  );
  return res.loginSession;
}

export async function submitCliAgentLoginCode(loginId: string, code: string): Promise<CliLoginSessionSnapshot> {
  const res = await fetchJson<{ loginSession: CliLoginSessionSnapshot }>(
    `/api/cli-agents/login/${encodeURIComponent(loginId)}/code`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    },
  );
  return res.loginSession;
}

export async function cancelCliAgentLogin(loginId: string): Promise<void> {
  await fetchJson(`/api/cli-agents/login/${encodeURIComponent(loginId)}`, { method: "DELETE" });
}

export function fetchAntigravityVaultAccounts(): Promise<AntigravityVaultOverview> {
  return fetchJson<AntigravityVaultOverview>("/api/cli-agents/agy/accounts");
}

export function saveCurrentAntigravityVaultAccount(label?: string): Promise<AntigravityVaultOverview> {
  return fetchJson<AntigravityVaultOverview>("/api/cli-agents/agy/accounts/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(label ? { label } : {}),
  });
}

export function switchAntigravityVaultAccount(snapshotId: string): Promise<AntigravityVaultOverview> {
  return fetchJson<AntigravityVaultOverview>(
    `/api/cli-agents/agy/accounts/${encodeURIComponent(snapshotId)}/select`,
    { method: "POST" },
  );
}

export function removeAntigravityVaultAccount(snapshotId: string): Promise<AntigravityVaultOverview> {
  return fetchJson<AntigravityVaultOverview>(
    `/api/cli-agents/agy/accounts/${encodeURIComponent(snapshotId)}`,
    { method: "DELETE" },
  );
}

export async function checkCliAgentUpdates(): Promise<CliAgentsOverview> {
  const overview = await fetchJson<CliAgentsOverview>("/api/cli-agents/check-updates", {
    method: "POST",
  });
  notifyCliAgentsChanged(overview);
  return overview;
}

export async function addCustomCliAgent(input: CustomCliAgentInput): Promise<CliAgentsOverview> {
  const overview = await fetchJson<CliAgentsOverview>("/api/cli-agents/custom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  notifyCliAgentsChanged(overview);
  return overview;
}

export async function removeCustomCliAgent(agentId: string): Promise<CliAgentsOverview> {
  const overview = await fetchJson<CliAgentsOverview>(
    `/api/cli-agents/custom/${encodeURIComponent(agentId)}`,
    { method: "DELETE" },
  );
  notifyCliAgentsChanged(overview);
  return overview;
}

export async function startCliAgentInstall(agentId: string): Promise<CliAgentInstallTaskSnapshot> {
  const res = await fetchJson<{ task: CliAgentInstallTaskSnapshot }>(
    `/api/cli-agents/${encodeURIComponent(agentId)}/install`,
    { method: "POST" },
  );
  return res.task;
}

export async function startCliAgentUpdate(agentId: string): Promise<CliAgentInstallTaskSnapshot> {
  const res = await fetchJson<{ task: CliAgentInstallTaskSnapshot }>(
    `/api/cli-agents/${encodeURIComponent(agentId)}/update`,
    { method: "POST" },
  );
  return res.task;
}

export async function startCliAgentUninstall(agentId: string): Promise<CliAgentInstallTaskSnapshot> {
  const res = await fetchJson<{ task: CliAgentInstallTaskSnapshot }>(
    `/api/cli-agents/${encodeURIComponent(agentId)}/uninstall`,
    { method: "POST" },
  );
  return res.task;
}

export async function cancelCliAgentTask(taskId: string): Promise<CliAgentInstallTaskSnapshot> {
  const res = await fetchJson<{ task: CliAgentInstallTaskSnapshot }>(
    `/api/cli-agents/tasks/${encodeURIComponent(taskId)}/cancel`,
    { method: "POST" },
  );
  return res.task;
}

/** 订阅受管 CLI 安装/升级/卸载任务的 SSE 实时日志流，任务终态时自动关闭连接。 */
export function subscribeCliAgentTask(
  taskId: string,
  onUpdate: (task: CliAgentInstallTaskSnapshot) => void,
  onError?: () => void,
): () => void {
  const source = new EventSource(`/api/cli-agents/tasks/${encodeURIComponent(taskId)}/events`);
  source.onmessage = (event) => {
    try {
      const task = JSON.parse(event.data) as CliAgentInstallTaskSnapshot;
      onUpdate(task);
      if (task.status !== "running") {
        source.close();
      }
    } catch {
      // 忽略格式异常的事件块
    }
  };
  source.onerror = () => {
    source.close();
    onError?.();
  };
  return () => {
    source.close();
  };
}
