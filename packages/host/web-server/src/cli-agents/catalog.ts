// 官方外部 CLI 代理目录与公共类型定义：供本机探测、账户隔离、终端启动与聊天后端路由共用。
// 关联：packages/host/web-server/src/cli-agents/；运行环境：Node Host。
import type { AntigravityAuthConfig, AntigravityAuthSnapshot } from "./antigravity-auth";

export type CliAgentMode = "chat" | "terminal";
/** 单个智能体可覆盖全局默认，或选择跟随默认值。 */
export type CliAgentOpenModePreference = CliAgentMode | "inherit";
/** 单个智能体权限覆盖模式：跟随全局、显式覆盖或沿用 CLI 自身配置。 */
export type CliAgentPermissionOverride = "inherit" | "ask" | "smart" | "full" | "agent-default";
/** CLI 二进制安装来源：LFAA 受管目录、系统 PATH 或未安装。 */
export type CliAgentInstallSource = "managed" | "system" | "none";
/** 自动化安装策略：支持 npm 受管隔离安装、官方安装脚本（PowerShell/Bash）与 Python pip 安装。 */
export type CliAgentInstallStrategy = "npm" | "script" | "pip" | "manual";
/** CLI 代理聊天协议轨：原生 app-server、通用 ACP、Pi RPC、stream-json 或仅终端 PTY。 */
export type CliAgentProtocol = "native-app-server" | "acp" | "pi-rpc" | "stream-json" | "pty-only";

export interface CustomCliAgentRecord {
  id: string;
  name: string;
  vendor?: string;
  binary: string;
  protocol: "acp" | "pty-only";
  acpArgs?: string[];
  terminalCommand?: string;
  loginCommand?: string;
  description?: string;
  createdAt: number;
}

export interface CustomCliAgentInput {
  id?: string;
  name: string;
  vendor?: string;
  binary: string;
  protocol?: "acp" | "pty-only";
  acpArgs?: string[];
  terminalCommand?: string;
  loginCommand?: string;
  description?: string;
}

export interface CliAgentInstallSpec {
  strategy: CliAgentInstallStrategy;
  /** npm 或 pip 包名（npm 策略同时用于最新版本查询）。 */
  packageName?: string;
  /** script 策略在 Windows（PowerShell）下的官方安装脚本命令。 */
  win32Command?: string;
  /** script 策略在 macOS/Linux（bash）下的官方安装脚本命令。 */
  unixCommand?: string;
  /** pip 安装后可选执行的初始化命令（如 aider-install）。 */
  postInstallCommand?: string;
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

export interface CliAgentAccount {
  id: string;
  label: string;
  /** 隔离的本地配置/登录上下文目录（位于 ~/.lfaa/cli-accounts/<agentId>/<accountId>）。 */
  homeDir: string;
  createdAt: number;
}

export interface CliAgentUserConfig {
  enabled: boolean;
  openMode: CliAgentOpenModePreference;
  /** 可选覆盖可执行命令或二进制路径（空值表示使用探测路径）。 */
  commandOverride?: string | null;
  /** 权限覆盖模式：inherit / ask / smart / full / agent-default。 */
  permissionMode?: CliAgentPermissionOverride;
  /** 自定义环境变量键值表，运行时合并注入子进程。 */
  envVars?: Record<string, string>;
  extraArgs: string;
  /** 空字符串或 null 表示跟随该 CLI 自身默认模型；非空为显式选中的模型 ID。 */
  selectedModel?: string | null;
  /** 空字符串或 null 表示跟随该 CLI/模型默认推理强度；非空为显式选中的强度档位（如 low/medium/high/xhigh/max/ultra）。 */
  selectedReasoningEffort?: string | null;
  /** 空字符串或 null 表示标准速度档；非空为加速服务档（如 Codex 的 priority）。 */
  selectedServiceTier?: string | null;
  /** 空字符串或 null 表示复用系统默认登录；非空为受管账户 id。 */
  activeAccountId: string | null;
  accounts: CliAgentAccount[];
  /** Antigravity 专属的 4 种登录方式与 GCP/API Key 配置（服务端持久化）。 */
  antigravityAuth?: AntigravityAuthConfig;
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

export interface CliAgentDefinition {
  id: string;
  name: string;
  vendor: string;
  binary: string;
  /** 备选可执行文件名（如 Windows 下的 .cmd 包装或别名）。 */
  aliases?: readonly string[];
  descriptionZh: string;
  descriptionEn: string;
  /** 是否支持在 LFAA 聊天框直接流式对话。 */
  supportsChat: boolean;
  /** 执行协议轨：native-app-server / acp / stream-json / pty-only。 */
  protocol: CliAgentProtocol;
  /** ACP 协议启动子命令与固定参数（如 ["acp"] 或 ["--profile", "acp"]）。 */
  acpArgs?: readonly string[];
  /** ACP 全自动权限模式下追加的 CLI 参数（如 agy 的 --dangerously-skip-permissions）。 */
  acpAutoApproveArgs?: readonly string[];
  /** 是否为用户在 ~/.lfaa/cli-agents.json 中自定义的 CLI 代理。 */
  isCustom?: boolean;
  /** 支持通过独立目录做多账户隔离时对应的环境变量名（如 CODEX_HOME、CLAUDE_CONFIG_DIR）。 */
  accountEnvVar?: string;
  /** 登录命令提示，用于一键在集成终端引导官方网页/OAuth 登录。 */
  loginCommand: string;
  /** 终端交互模式默认命令。 */
  terminalCommand: string;
  /** 未安装时的官方安装命令或文档链接。 */
  installHint: string;
  /** 结构化安装/升级清单；strategy 为 npm 时支持在 LFAA 内一键安装、升级与卸载。 */
  installSpec?: CliAgentInstallSpec;
  docsUrl: string;
}

export interface CliAgentDetection {
  installed: boolean;
  installSource: CliAgentInstallSource;
  binaryPath: string | null;
  managedBinaryPath: string | null;
  systemBinaryPath: string | null;
  version: string | null;
  /** 是否检测到系统默认登录凭证文件（只读判定，不读取密钥内容）。 */
  systemLoginDetected: boolean;
  /** 可选：只读提取的非敏感账号展示标签（如邮箱），不暴露任何密钥。 */
  systemAccountLabel?: string | null;
  checkedAt: number;
}

export interface CliAgentSnapshot {
  id: string;
  name: string;
  vendor: string;
  binary: string;
  descriptionZh: string;
  descriptionEn: string;
  supportsChat: boolean;
  protocol: CliAgentProtocol;
  acpArgs?: string[];
  acpAutoApproveArgs?: string[];
  isCustom: boolean;
  supportsAccounts: boolean;
  accountEnvVar: string | null;
  loginCommand: string;
  terminalCommand: string;
  installHint: string;
  docsUrl: string;
  installed: boolean;
  installSource: CliAgentInstallSource;
  binaryPath: string | null;
  managedBinaryPath: string | null;
  systemBinaryPath: string | null;
  canAutoInstall: boolean;
  packageName: string | null;
  version: string | null;
  latestVersion: string | null;
  hasUpdate: boolean;
  activeTask: CliAgentInstallTaskSnapshot | null;
  systemLoginDetected: boolean;
  systemAccountLabel: string | null;
  enabled: boolean;
  /** 解析全局默认和单项覆盖后的实际打开方式。 */
  openMode: CliAgentMode;
  /** 单项的原始偏好，供设置页区分继承与覆盖。 */
  openModePreference: CliAgentOpenModePreference;
  commandOverride: string | null;
  permissionMode: CliAgentPermissionOverride;
  envVars: Record<string, string>;
  extraArgs: string;
  selectedModel: string | null;
  selectedReasoningEffort: string | null;
  selectedServiceTier: string | null;
  activeAccountId: string | null;
  accounts: CliAgentAccount[];
  /** Antigravity 专属的 4 种登录方式脱敏快照。 */
  antigravityAuth?: AntigravityAuthSnapshot;
}

export interface CliAgentsOverview {
  defaultOpenMode: CliAgentMode;
  defaultAgentId: string | null;
  agents: CliAgentSnapshot[];
}

/** 内置官方 CLI 代理目录：Codex（app-server）、Claude（stream-json）、Antigravity/OpenCode/DSH/Goose（ACP）支持聊天流式直连。 */
export const CLI_AGENT_CATALOG: readonly CliAgentDefinition[] = [
  {
    id: "codex",
    name: "Codex",
    vendor: "OpenAI",
    binary: "codex",
    descriptionZh: "OpenAI 官方编码代理，支持 ChatGPT Plus/Pro 订阅网页登录与多账户隔离。",
    descriptionEn: "OpenAI official coding agent with ChatGPT subscription login and isolated local accounts.",
    supportsChat: true,
    protocol: "native-app-server",
    accountEnvVar: "CODEX_HOME",
    loginCommand: "codex login",
    terminalCommand: "codex",
    installHint: "npm install -g @openai/codex",
    installSpec: { strategy: "npm", packageName: "@openai/codex" },
    docsUrl: "https://github.com/openai/codex",
  },
  {
    id: "claude",
    name: "Claude Code",
    vendor: "Anthropic",
    binary: "claude",
    descriptionZh: "Anthropic 官方终端代理，支持 Claude Pro/Max 订阅登录与独立配置目录切换。",
    descriptionEn: "Anthropic official coding CLI with Claude subscription login and isolated config dirs.",
    supportsChat: true,
    protocol: "stream-json",
    accountEnvVar: "CLAUDE_CONFIG_DIR",
    loginCommand: "claude login",
    terminalCommand: "claude",
    installHint: "npm install -g @anthropic-ai/claude-code",
    installSpec: { strategy: "npm", packageName: "@anthropic-ai/claude-code" },
    docsUrl: "https://docs.anthropic.com/en/docs/claude-code",
  },
  {
    id: "agy",
    name: "Antigravity",
    vendor: "Google",
    binary: "agy",
    descriptionZh: "Google Antigravity 官方 CLI，通过 ACP 协议直连对话并共用本机 Google 账户。",
    descriptionEn: "Google Antigravity CLI connected via ACP, sharing your local Google account via OS credential manager.",
    supportsChat: true,
    protocol: "acp",
    acpArgs: ["acp"],
    acpAutoApproveArgs: ["--dangerously-skip-permissions"],
    loginCommand: "agy acp --login",
    terminalCommand: "agy",
    installHint: "irm https://antigravity.google/cli/install.ps1 | iex",
    installSpec: {
      strategy: "script",
      win32Command: "irm https://antigravity.google/cli/install.ps1 | iex",
      unixCommand: "curl -fsSL https://antigravity.google/cli/install.sh | sh",
    },
    docsUrl: "https://antigravity.google",
  },
  {
    id: "opencode",
    name: "OpenCode",
    vendor: "OpenCode",
    binary: "opencode",
    descriptionZh: "开源多模型编码代理，支持通过 ACP 协议在聊天框流式对话或在集成终端启动。",
    descriptionEn: "Open-source multi-model coding agent supporting ACP chat streaming and integrated terminal.",
    supportsChat: true,
    protocol: "acp",
    acpArgs: ["acp"],
    loginCommand: "opencode auth login",
    terminalCommand: "opencode",
    installHint: "npm install -g opencode-ai",
    installSpec: { strategy: "npm", packageName: "opencode-ai" },
    docsUrl: "https://opencode.ai",
  },
  {
    id: "grok",
    name: "Grok CLI",
    vendor: "xAI",
    binary: "grok",
    descriptionZh: "xAI Grok 命令行代理，支持在集成终端登录与运行。",
    descriptionEn: "xAI Grok CLI for terminal login and agent sessions.",
    supportsChat: false,
    protocol: "pty-only",
    loginCommand: "grok login",
    terminalCommand: "grok",
    installHint: "npm install -g @vibe-kit/grok-cli",
    installSpec: { strategy: "npm", packageName: "@vibe-kit/grok-cli" },
    docsUrl: "https://docs.x.ai",
  },
  {
    id: "cursor-agent",
    name: "Cursor Agent",
    vendor: "Cursor",
    binary: "cursor-agent",
    aliases: ["agent"],
    descriptionZh: "Cursor 官方 CLI 代理，复用本机 Cursor 订阅登录。",
    descriptionEn: "Cursor official CLI agent reusing your local Cursor subscription.",
    supportsChat: false,
    protocol: "pty-only",
    loginCommand: "cursor-agent login",
    terminalCommand: "cursor-agent",
    installHint: "irm 'https://cursor.com/install?win32=true' | iex",
    installSpec: {
      strategy: "script",
      win32Command: "irm 'https://cursor.com/install?win32=true' | iex",
      unixCommand: "curl -fsSL https://cursor.com/install | bash",
    },
    docsUrl: "https://cursor.com",
  },
  {
    id: "copilot",
    name: "GitHub Copilot CLI",
    vendor: "GitHub",
    binary: "copilot",
    descriptionZh: "GitHub Copilot 官方命令行代理。",
    descriptionEn: "GitHub Copilot official CLI agent.",
    supportsChat: false,
    protocol: "pty-only",
    loginCommand: "copilot auth login",
    terminalCommand: "copilot",
    installHint: "npm install -g @github/copilot",
    installSpec: { strategy: "npm", packageName: "@github/copilot" },
    docsUrl: "https://github.com/features/copilot",
  },
  {
    id: "zcode",
    name: "ZCode (GLM)",
    vendor: "Z.AI / 智谱",
    binary: "zcode",
    aliases: ["zai-cli"],
    descriptionZh: "智谱 / Z.AI GLM Coding Plan 官方命令行代理。",
    descriptionEn: "Z.AI / BigModel GLM Coding Plan official CLI agent.",
    supportsChat: false,
    protocol: "pty-only",
    loginCommand: "zai-cli login",
    terminalCommand: "zai-cli",
    installHint: "npm install -g @z_ai/zai-cli",
    installSpec: { strategy: "npm", packageName: "@z_ai/zai-cli" },
    docsUrl: "https://z.ai",
  },
  {
    id: "pi",
    name: "Pi",
    vendor: "Pi",
    binary: "pi",
    descriptionZh: "轻量多模型编码代理，支持通过 RPC 协议在聊天框流式对话或在集成终端运行。",
    descriptionEn: "Lightweight multi-model coding agent supporting RPC chat streaming and integrated terminal.",
    supportsChat: true,
    protocol: "pi-rpc",
    loginCommand: "pi auth login",
    terminalCommand: "pi",
    installHint: "npm install -g @earendil-works/pi-coding-agent",
    installSpec: { strategy: "npm", packageName: "@earendil-works/pi-coding-agent" },
    docsUrl: "https://pi.dev",
  },
  {
    id: "dsh",
    name: "DeepSeek Harness",
    vendor: "DeepSeek",
    binary: "dsh",
    descriptionZh: "DeepSeek Harness 官方编码代理，支持通过 ACP 协议在聊天框流式对话或在终端启动。",
    descriptionEn: "DeepSeek Harness official coding agent supporting ACP chat streaming and terminal mode.",
    supportsChat: true,
    protocol: "acp",
    acpArgs: ["--profile", "acp"],
    loginCommand: "dsh login",
    terminalCommand: "dsh",
    installHint: "npm install -g @deepseek-ai/dsh",
    installSpec: { strategy: "npm", packageName: "@deepseek-ai/dsh" },
    docsUrl: "https://github.com/deepseek-ai/deepseek-harness",
  },
  {
    id: "mimo-code",
    name: "MiMo Code",
    vendor: "Xiaomi",
    binary: "mimo",
    descriptionZh: "MiMo Code 终端编码代理。",
    descriptionEn: "MiMo Code terminal coding agent.",
    supportsChat: false,
    protocol: "pty-only",
    loginCommand: "mimo login",
    terminalCommand: "mimo",
    installHint: "npm install -g @mimo-ai/cli",
    installSpec: { strategy: "npm", packageName: "@mimo-ai/cli" },
    docsUrl: "https://mimo.xiaomi.com",
  },
  {
    id: "omp",
    name: "OMP",
    vendor: "OMP",
    binary: "omp",
    descriptionZh: "Oh My Pi 终端编码代理。",
    descriptionEn: "Oh My Pi terminal coding agent.",
    supportsChat: false,
    protocol: "pty-only",
    loginCommand: "omp login",
    terminalCommand: "omp",
    installHint: "npm install -g @oh-my-pi/pi-coding-agent",
    installSpec: { strategy: "npm", packageName: "@oh-my-pi/pi-coding-agent" },
    docsUrl: "https://omp.sh",
  },
  {
    id: "goose",
    name: "Goose",
    vendor: "Block",
    binary: "goose",
    descriptionZh: "开源本地开发者代理 Goose CLI，支持通过 ACP 协议聊天直连或在终端运行。",
    descriptionEn: "Open-source local developer agent Goose CLI supporting ACP chat streaming and terminal mode.",
    supportsChat: true,
    protocol: "acp",
    acpArgs: ["acp"],
    loginCommand: "goose configure",
    terminalCommand: "goose session",
    installHint: "irm https://raw.githubusercontent.com/block/goose/main/download_cli.ps1 | iex",
    installSpec: {
      strategy: "script",
      win32Command: "irm https://raw.githubusercontent.com/block/goose/main/download_cli.ps1 | iex",
      unixCommand: "curl -fsSL https://github.com/block/goose/releases/download/stable/download_cli.sh | bash",
    },
    docsUrl: "https://block.github.io/goose",
  },
  {
    id: "aider",
    name: "Aider",
    vendor: "Aider",
    binary: "aider",
    descriptionZh: "开源 Git 结对编程命令行代理。",
    descriptionEn: "Open-source Git pair programming CLI.",
    supportsChat: false,
    protocol: "pty-only",
    loginCommand: "aider --help",
    terminalCommand: "aider",
    installHint: "python -m pip install -U aider-install && aider-install",
    installSpec: {
      strategy: "pip",
      packageName: "aider-install",
      postInstallCommand: "aider-install",
    },
    docsUrl: "https://aider.chat",
  },
];

/** 将 ~/.lfaa/cli-agents.json 中的自定义记录转为标准目录定义。 */
export function toCustomCliAgentDefinition(record: CustomCliAgentRecord): CliAgentDefinition {
  const protocol: CliAgentProtocol = record.protocol === "acp" ? "acp" : "pty-only";
  const acpArgs = protocol === "acp"
    ? (Array.isArray(record.acpArgs) && record.acpArgs.length > 0 ? record.acpArgs : ["acp"])
    : undefined;
  const desc = record.description?.trim()
    || (protocol === "acp" ? `自定义 ACP 代理（${record.binary}）` : `自定义终端 CLI 代理（${record.binary}）`);
  return {
    id: record.id,
    name: record.name,
    vendor: record.vendor?.trim() || "Custom",
    binary: record.binary,
    descriptionZh: desc,
    descriptionEn: record.description?.trim() || `Custom ${protocol === "acp" ? "ACP" : "terminal"} CLI agent (${record.binary}).`,
    supportsChat: protocol === "acp",
    protocol,
    ...(acpArgs ? { acpArgs } : {}),
    isCustom: true,
    loginCommand: record.loginCommand?.trim() || `${record.binary} login`,
    terminalCommand: record.terminalCommand?.trim() || record.binary,
    installHint: record.binary,
    installSpec: { strategy: "manual" },
    docsUrl: "",
  };
}

export function findCliAgentDefinition(
  id: string,
  extraDefinitions: readonly CliAgentDefinition[] = [],
): CliAgentDefinition | undefined {
  return CLI_AGENT_CATALOG.find((item) => item.id === id)
    ?? extraDefinitions.find((item) => item.id === id);
}
