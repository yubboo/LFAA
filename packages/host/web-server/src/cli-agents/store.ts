// CLI 代理配置与本地隔离账户持久化：保存在 ~/.lfaa/cli-agents.json，账户目录隔离在 ~/.lfaa/cli-accounts/。
// 关联：packages/host/web-server/src/cli-agents/catalog.ts；运行环境：Node Host。
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  CLI_AGENT_CATALOG,
  findCliAgentDefinition,
  toCustomCliAgentDefinition,
  type CliAgentAccount,
  type CliAgentDefinition,
  type CliAgentDetection,
  type CliAgentInstallTaskSnapshot,
  type CliAgentMode,
  type CliAgentOpenModePreference,
  type CliAgentPermissionOverride,
  type CliAgentSnapshot,
  type CliAgentsOverview,
  type CliAgentUserConfig,
  type CustomCliAgentInput,
  type CustomCliAgentRecord,
} from "./catalog";
import {
  buildAntigravityExecutionOverrides,
  normalizeAntigravityAuthMethod,
  toAntigravityAuthSnapshot,
  type AntigravityAuthConfig,
} from "./antigravity-auth";
import { detectAllCliAgents, resolveManagedRuntimeRoot } from "./detector";
import { normalizeCustomAgentId, sanitizeCustomAgents } from "./custom-agents";
import { CliVersionChecker, isUpdateAvailable } from "./version-check";

interface PersistedCliAgentsFile {
  version: 1;
  defaultOpenMode: CliAgentMode;
  defaultAgentId: string | null;
  agents: Record<string, CliAgentUserConfig>;
  customAgents?: CustomCliAgentRecord[];
}

const DEFAULT_PERSISTED: PersistedCliAgentsFile = {
  version: 1,
  defaultOpenMode: "chat",
  defaultAgentId: null,
  agents: {},
  customAgents: [],
};

function defaultAgentConfig(): CliAgentUserConfig {
  return {
    enabled: false,
    openMode: "inherit",
    commandOverride: null,
    permissionMode: "inherit",
    envVars: {},
    extraArgs: "",
    selectedModel: null,
    selectedReasoningEffort: null,
    selectedServiceTier: null,
    activeAccountId: null,
    accounts: [],
  };
}

/** 规范化单代理权限覆盖值。 */
function resolvePermissionOverride(value: unknown): CliAgentPermissionOverride {
  return value === "ask" || value === "smart" || value === "full" || value === "agent-default"
    ? value
    : "inherit";
}

/** 清洗环境变量键值表，剔除空键。 */
function sanitizeEnvVars(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.trim();
    if (!key) continue;
    result[key] = typeof v === "string" ? v : String(v ?? "");
  }
  return result;
}

/** 旧配置中的显式聊天或终端选择保留，缺失或无效值回退为跟随默认。 */
function resolveModePreference(value: unknown): CliAgentOpenModePreference {
  return value === "chat" || value === "terminal" ? value : "inherit";
}

/** 管理 CLI 代理配置、本机探测缓存、版本检查与隔离账户目录。 */
export class CliAgentsStore {
  private readonly configPath: string;
  private readonly accountsRoot: string;
  private readonly runtimeRoot: string;
  private readonly versionChecker: CliVersionChecker;
  private activeTaskResolver: ((agentId: string) => CliAgentInstallTaskSnapshot | null) | null = null;
  private detectionCache: Record<string, CliAgentDetection> | null = null;

  constructor(options?: {
    configPath?: string;
    accountsRoot?: string;
    runtimeRoot?: string;
    versionChecker?: CliVersionChecker;
  }) {
    const base = join(homedir(), ".lfaa");
    this.configPath = resolve(options?.configPath ?? join(base, "cli-agents.json"));
    this.accountsRoot = resolve(options?.accountsRoot ?? join(base, "cli-accounts"));
    this.runtimeRoot = resolve(resolveManagedRuntimeRoot(options?.runtimeRoot));
    this.versionChecker = options?.versionChecker ?? new CliVersionChecker();
  }

  getRuntimeRoot(): string {
    return this.runtimeRoot;
  }

  setActiveTaskResolver(resolver: (agentId: string) => CliAgentInstallTaskSnapshot | null): void {
    this.activeTaskResolver = resolver;
  }

  invalidateDetectionCache(): void {
    this.detectionCache = null;
  }

  private listAllDefinitions(persisted: PersistedCliAgentsFile): CliAgentDefinition[] {
    const customDefs = (persisted.customAgents ?? []).map(toCustomCliAgentDefinition);
    return [...CLI_AGENT_CATALOG, ...customDefs];
  }

  /** 检查所有已安装且支持 npm 版本查询的 CLI 代理是否有上游新版本。 */
  async checkUpdates(options?: { force?: boolean }): Promise<CliAgentsOverview> {
    const persisted = await this.readConfig();
    if (!this.detectionCache) {
      this.detectionCache = await detectAllCliAgents({
        runtimeRoot: this.runtimeRoot,
        definitions: this.listAllDefinitions(persisted),
      });
    }
    const targets = CLI_AGENT_CATALOG
      .filter((def) => def.installSpec?.strategy === "npm" && def.installSpec.packageName)
      .filter((def) => this.detectionCache?.[def.id]?.installed)
      .map((def) => ({ agentId: def.id, packageName: def.installSpec!.packageName! }));
    if (targets.length > 0) {
      await this.versionChecker.checkPackages(targets, options?.force ? { force: true } : undefined);
    }
    return this.getOverview();
  }

  private async readConfig(): Promise<PersistedCliAgentsFile> {
    try {
      const raw = await readFile(this.configPath, "utf8");
      const parsed = JSON.parse(raw) as Partial<PersistedCliAgentsFile>;
      const customAgents = sanitizeCustomAgents(parsed.customAgents);
      const customDefs = customAgents.map(toCustomCliAgentDefinition);
      const defaultAgentId = typeof parsed.defaultAgentId === "string" && findCliAgentDefinition(parsed.defaultAgentId, customDefs)
        ? parsed.defaultAgentId
        : null;
      return {
        version: 1,
        defaultOpenMode: parsed.defaultOpenMode === "terminal" ? "terminal" : "chat",
        defaultAgentId,
        agents: parsed.agents && typeof parsed.agents === "object" ? parsed.agents : {},
        customAgents,
      };
    } catch {
      return { ...DEFAULT_PERSISTED, agents: {}, customAgents: [] };
    }
  }

  private async writeConfig(data: PersistedCliAgentsFile): Promise<void> {
    await mkdir(dirname(this.configPath), { recursive: true });
    await writeFile(this.configPath, JSON.stringify(data, null, 2), "utf8");
  }

  async getOverview(options?: { refresh?: boolean }): Promise<CliAgentsOverview> {
    const persisted = await this.readConfig();
    const definitions = this.listAllDefinitions(persisted);
    if (options?.refresh || !this.detectionCache) {
      this.detectionCache = await detectAllCliAgents({ runtimeRoot: this.runtimeRoot, definitions });
    }
    const agents: CliAgentSnapshot[] = await Promise.all(definitions.map(async (def) => {
      const det = this.detectionCache?.[def.id];
      const saved = persisted.agents[def.id] ?? defaultAgentConfig();
      const openModePreference = resolveModePreference(saved.openMode);
      const antigravityAuth = def.id === "agy"
        ? await toAntigravityAuthSnapshot(saved.antigravityAuth)
        : undefined;
      const latestVersion = this.versionChecker.getCachedLatest(def.id);
      const version = det?.version ?? null;
      const strategy = def.installSpec?.strategy;
      const canAutoInstall = (strategy === "npm" && Boolean(def.installSpec?.packageName))
        || strategy === "script"
        || (strategy === "pip" && Boolean(def.installSpec?.packageName));
      return {
        id: def.id,
        name: def.name,
        vendor: def.vendor,
        binary: def.binary,
        descriptionZh: def.descriptionZh,
        descriptionEn: def.descriptionEn,
        supportsChat: def.supportsChat,
        protocol: def.protocol,
        ...(def.acpArgs ? { acpArgs: [...def.acpArgs] } : {}),
        ...(def.acpAutoApproveArgs ? { acpAutoApproveArgs: [...def.acpAutoApproveArgs] } : {}),
        isCustom: Boolean(def.isCustom),
        supportsAccounts: Boolean(def.accountEnvVar),
        accountEnvVar: def.accountEnvVar ?? null,
        loginCommand: def.loginCommand,
        terminalCommand: def.terminalCommand,
        installHint: def.installHint,
        docsUrl: def.docsUrl,
        installed: det?.installed ?? false,
        installSource: det?.installSource ?? "none",
        binaryPath: det?.binaryPath ?? null,
        managedBinaryPath: det?.managedBinaryPath ?? null,
        systemBinaryPath: det?.systemBinaryPath ?? null,
        canAutoInstall,
        packageName: def.installSpec?.packageName ?? null,
        version,
        latestVersion,
        hasUpdate: Boolean(det?.installed && isUpdateAvailable(version, latestVersion)),
        activeTask: this.activeTaskResolver?.(def.id) ?? null,
        systemLoginDetected: det?.systemLoginDetected ?? false,
        systemAccountLabel: det?.systemAccountLabel ?? null,
        enabled: saved.enabled,
        openMode: def.supportsChat
          ? openModePreference === "inherit" ? persisted.defaultOpenMode : openModePreference
          : "terminal",
        openModePreference,
        commandOverride: typeof saved.commandOverride === "string" && saved.commandOverride.trim()
          ? saved.commandOverride.trim()
          : null,
        permissionMode: resolvePermissionOverride(saved.permissionMode),
        envVars: sanitizeEnvVars(saved.envVars),
        extraArgs: saved.extraArgs,
        selectedModel: typeof saved.selectedModel === "string" && saved.selectedModel.trim() ? saved.selectedModel.trim() : null,
        selectedReasoningEffort: typeof saved.selectedReasoningEffort === "string" && saved.selectedReasoningEffort.trim()
          ? saved.selectedReasoningEffort.trim()
          : null,
        selectedServiceTier: typeof saved.selectedServiceTier === "string" && saved.selectedServiceTier.trim()
          ? saved.selectedServiceTier.trim()
          : null,
        activeAccountId: saved.activeAccountId,
        accounts: saved.accounts,
        ...(antigravityAuth ? { antigravityAuth } : {}),
      };
    }));
    return {
      defaultOpenMode: persisted.defaultOpenMode,
      defaultAgentId: persisted.defaultAgentId,
      agents,
    };
  }

  async updateGlobal(patch: {
    defaultOpenMode?: CliAgentMode;
    defaultAgentId?: string | null;
    applyToAll?: boolean;
  }): Promise<CliAgentsOverview> {
    const data = await this.readConfig();
    const customDefs = (data.customAgents ?? []).map(toCustomCliAgentDefinition);
    const allDefs = [...CLI_AGENT_CATALOG, ...customDefs];
    if (patch.defaultOpenMode === "chat" || patch.defaultOpenMode === "terminal") {
      data.defaultOpenMode = patch.defaultOpenMode;
    }
    if (patch.defaultAgentId === null) {
      data.defaultAgentId = null;
    } else if (typeof patch.defaultAgentId === "string") {
      if (!findCliAgentDefinition(patch.defaultAgentId, customDefs)) {
        throw new Error(`未知的默认 CLI 代理：${patch.defaultAgentId}`);
      }
      data.defaultAgentId = patch.defaultAgentId;
    }
    if (patch.applyToAll) {
      for (const def of allDefs) {
        if (!def.supportsChat) continue;
        const current = data.agents[def.id];
        if (current && current.openMode !== "inherit") {
          data.agents[def.id] = { ...current, openMode: "inherit" };
        }
      }
    }
    await this.writeConfig(data);
    return this.getOverview();
  }

  /** 注册自定义 ACP / 终端 CLI 代理，持久化至 ~/.lfaa/cli-agents.json 并立即刷新检测。 */
  async addCustomAgent(input: CustomCliAgentInput): Promise<CliAgentsOverview> {
    const name = input.name.trim();
    const binary = input.binary.trim();
    if (!name) throw new Error("请填写代理名称。");
    if (!binary) throw new Error("请填写可执行命令或路径。");
    const id = normalizeCustomAgentId(input.id, name);
    const data = await this.readConfig();
    const existing = data.customAgents ?? [];
    if (CLI_AGENT_CATALOG.some((item) => item.id === id) || existing.some((item) => item.id === id)) {
      throw new Error(`CLI 代理 ID「${id}」已存在，请更换名称或 ID。`);
    }
    const protocol = input.protocol === "pty-only" ? "pty-only" : "acp";
    const acpArgs = protocol === "acp"
      ? (Array.isArray(input.acpArgs) && input.acpArgs.length > 0
          ? input.acpArgs.map((s) => s.trim()).filter(Boolean)
          : ["acp"])
      : undefined;
    const record: CustomCliAgentRecord = {
      id,
      name,
      ...(input.vendor?.trim() ? { vendor: input.vendor.trim() } : {}),
      binary,
      protocol,
      ...(acpArgs && acpArgs.length > 0 ? { acpArgs } : {}),
      ...(input.terminalCommand?.trim() ? { terminalCommand: input.terminalCommand.trim() } : {}),
      ...(input.loginCommand?.trim() ? { loginCommand: input.loginCommand.trim() } : {}),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      createdAt: Date.now(),
    };
    data.customAgents = [...existing, record];
    await this.writeConfig(data);
    this.invalidateDetectionCache();
    return this.getOverview({ refresh: true });
  }

  /** 移除用户自定义的 CLI 代理（禁止移除内置官方目录项）。 */
  async removeCustomAgent(agentId: string): Promise<CliAgentsOverview> {
    if (CLI_AGENT_CATALOG.some((item) => item.id === agentId)) {
      throw new Error("内置官方 CLI 代理不支持移除。");
    }
    const data = await this.readConfig();
    const existing = data.customAgents ?? [];
    if (!existing.some((item) => item.id === agentId)) {
      throw new Error(`未找到自定义 CLI 代理：${agentId}`);
    }
    data.customAgents = existing.filter((item) => item.id !== agentId);
    delete data.agents[agentId];
    if (data.defaultAgentId === agentId) data.defaultAgentId = null;
    await this.writeConfig(data);
    this.invalidateDetectionCache();
    return this.getOverview({ refresh: true });
  }

  async updateAgent(
    agentId: string,
    patch: Partial<Pick<CliAgentUserConfig, "enabled" | "openMode" | "commandOverride" | "permissionMode" | "envVars" | "extraArgs" | "selectedModel" | "selectedReasoningEffort" | "selectedServiceTier" | "activeAccountId">> & {
      antigravityAuth?: Partial<AntigravityAuthConfig>;
    },
  ): Promise<CliAgentsOverview> {
    const data = await this.readConfig();
    const customDefs = (data.customAgents ?? []).map(toCustomCliAgentDefinition);
    const def = findCliAgentDefinition(agentId, customDefs);
    if (!def) throw new Error(`未知的 CLI 代理：${agentId}`);
    const current = data.agents[agentId] ?? defaultAgentConfig();
    const next: CliAgentUserConfig = {
      ...current,
      ...(typeof patch.enabled === "boolean" ? { enabled: patch.enabled } : {}),
      ...(patch.openMode === "chat" || patch.openMode === "terminal" || patch.openMode === "inherit" ? { openMode: patch.openMode } : {}),
      ...(patch.commandOverride !== undefined
        ? {
            commandOverride: typeof patch.commandOverride === "string" && patch.commandOverride.trim()
              ? patch.commandOverride.trim()
              : null,
          }
        : {}),
      ...(patch.permissionMode !== undefined ? { permissionMode: resolvePermissionOverride(patch.permissionMode) } : {}),
      ...(patch.envVars !== undefined ? { envVars: sanitizeEnvVars(patch.envVars) } : {}),
      ...(typeof patch.extraArgs === "string" ? { extraArgs: patch.extraArgs.trim() } : {}),
      ...(patch.selectedModel !== undefined
        ? {
            selectedModel: typeof patch.selectedModel === "string" && patch.selectedModel.trim()
              ? patch.selectedModel.trim()
              : null,
          }
        : {}),
      ...(patch.selectedReasoningEffort !== undefined
        ? {
            selectedReasoningEffort: typeof patch.selectedReasoningEffort === "string" && patch.selectedReasoningEffort.trim()
              ? patch.selectedReasoningEffort.trim()
              : null,
          }
        : {}),
      ...(patch.selectedServiceTier !== undefined
        ? {
            selectedServiceTier: typeof patch.selectedServiceTier === "string" && patch.selectedServiceTier.trim()
              ? patch.selectedServiceTier.trim()
              : null,
          }
        : {}),
      ...(patch.activeAccountId !== undefined
        ? {
            activeAccountId:
              patch.activeAccountId === null || patch.activeAccountId === ""
                ? null
                : current.accounts.some((a) => a.id === patch.activeAccountId)
                  ? patch.activeAccountId
                  : current.activeAccountId,
          }
        : {}),
      ...(patch.antigravityAuth
        ? {
            antigravityAuth: {
              method: normalizeAntigravityAuthMethod(patch.antigravityAuth.method ?? current.antigravityAuth?.method),
              gcpProject: patch.antigravityAuth.gcpProject !== undefined
                ? patch.antigravityAuth.gcpProject.trim()
                : (current.antigravityAuth?.gcpProject ?? ""),
              gcpLocation: patch.antigravityAuth.gcpLocation !== undefined
                ? patch.antigravityAuth.gcpLocation.trim()
                : (current.antigravityAuth?.gcpLocation ?? "global"),
              ...(patch.antigravityAuth.apiKey !== undefined
                ? (patch.antigravityAuth.apiKey.trim() ? { apiKey: patch.antigravityAuth.apiKey.trim() } : {})
                : (current.antigravityAuth?.apiKey ? { apiKey: current.antigravityAuth.apiKey } : {})),
            },
          }
        : {}),
    };
    data.agents[agentId] = next;
    await this.writeConfig(data);
    return this.getOverview();
  }

  /** 为指定 CLI 代理创建独立本地登录上下文目录并登记为受管账户。 */
  async addAccount(agentId: string, label: string): Promise<{ account: CliAgentAccount; overview: CliAgentsOverview }> {
    const def = findCliAgentDefinition(agentId);
    if (!def) throw new Error(`未知的 CLI 代理：${agentId}`);
    if (!def.accountEnvVar) throw new Error(`${def.name} 暂不支持本地多账户隔离。`);
    const cleanLabel = label.trim() || `账户 ${Date.now().toString().slice(-4)}`;
    const accountId = randomUUID().slice(0, 8);
    const homeDir = join(this.accountsRoot, agentId, accountId);
    await mkdir(homeDir, { recursive: true });

    const data = await this.readConfig();
    const current = data.agents[agentId] ?? defaultAgentConfig();
    const account: CliAgentAccount = {
      id: accountId,
      label: cleanLabel,
      homeDir,
      createdAt: Date.now(),
    };
    data.agents[agentId] = {
      ...current,
      accounts: [...current.accounts, account],
      activeAccountId: accountId,
    };
    await this.writeConfig(data);
    return { account, overview: await this.getOverview() };
  }

  /** 删除受管账户及其隔离目录；若删除的是当前激活账户，自动回退到系统默认登录。 */
  async removeAccount(agentId: string, accountId: string): Promise<CliAgentsOverview> {
    const def = findCliAgentDefinition(agentId);
    if (!def) throw new Error(`未知的 CLI 代理：${agentId}`);
    const data = await this.readConfig();
    const current = data.agents[agentId];
    if (!current) return this.getOverview();
    const target = current.accounts.find((a) => a.id === accountId);
    if (target) {
      await rm(target.homeDir, { recursive: true, force: true }).catch(() => undefined);
    }
    const nextAccounts = current.accounts.filter((a) => a.id !== accountId);
    data.agents[agentId] = {
      ...current,
      accounts: nextAccounts,
      activeAccountId: current.activeAccountId === accountId ? null : current.activeAccountId,
    };
    await this.writeConfig(data);
    return this.getOverview();
  }

  /** 为指定 CLI 构造子进程环境变量增量（仅注入当前选定受管账户的隔离目录）。 */
  async resolveAgentExecution(agentId: string): Promise<{
    snapshot: CliAgentSnapshot;
    envOverlay: Record<string, string>;
    activeAccount: CliAgentAccount | null;
  }> {
    const overview = await this.getOverview();
    const snapshot = overview.agents.find((a) => a.id === agentId);
    if (!snapshot) throw new Error(`未知的 CLI 代理：${agentId}`);
    const activeAccount = snapshot.activeAccountId
      ? snapshot.accounts.find((a) => a.id === snapshot.activeAccountId) ?? null
      : null;
    const envOverlay: Record<string, string> = { ...snapshot.envVars };
    if (activeAccount && snapshot.accountEnvVar) {
      await mkdir(activeAccount.homeDir, { recursive: true });
      envOverlay[snapshot.accountEnvVar] = activeAccount.homeDir;
    }
    return { snapshot, envOverlay, activeAccount };
  }

  /** 为 Antigravity（agy）生成当前登录方式所需的 `--settings` 参数与环境变量覆盖。 */
  async resolveAntigravityExecution(env: NodeJS.ProcessEnv = process.env): Promise<{
    extraArgs: string[];
    envOverlay: Record<string, string>;
  }> {
    const persisted = await this.readConfig();
    return buildAntigravityExecutionOverrides(persisted.agents.agy?.antigravityAuth, env);
  }
}
