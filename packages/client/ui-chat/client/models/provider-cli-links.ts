// 品牌卡片与本机官方 CLI 订阅账号的关联映射：让 OpenAI / Gemini / Claude / Grok 像火山方舟一样在同一卡片下选择 API 或本地订阅。
// 关联：packages/client/ui-chat/client/models/Provider-Access.tsx、ProviderCliAccountModal.tsx；运行环境：浏览器。

export interface ProviderCliLink {
  providerId: string;
  cliAgentId: string;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
}

const PROVIDER_CLI_LINKS: readonly ProviderCliLink[] = [
  {
    providerId: "openai",
    cliAgentId: "codex",
    titleZh: "Codex 本地订阅账号",
    titleEn: "Codex Local Subscription",
    descZh: "复用本机 ChatGPT Plus / Pro 的 Codex CLI 登录或管理本地隔离账户",
    descEn: "Reuse your local Codex CLI ChatGPT subscription login or manage isolated accounts",
  },
  {
    providerId: "gemini",
    cliAgentId: "agy",
    titleZh: "Antigravity 本地订阅账号",
    titleEn: "Antigravity Local Subscription",
    descZh: "复用本机 Google AI 订阅的 Antigravity (agy) 登录上下文",
    descEn: "Reuse your local Google AI subscription via Antigravity (agy) CLI",
  },
  {
    providerId: "claude",
    cliAgentId: "claude",
    titleZh: "Claude Code 本地订阅账号",
    titleEn: "Claude Code Local Subscription",
    descZh: "复用本机 Claude Pro / Max 订阅登录或管理独立配置目录",
    descEn: "Reuse your local Claude Pro / Max CLI login or manage isolated profiles",
  },
  {
    providerId: "grok",
    cliAgentId: "grok",
    titleZh: "Grok CLI 本地登录",
    titleEn: "Grok CLI Local Login",
    descZh: "复用本机 Grok CLI 账号登录（会话文件 ~/.grok/auth.json）",
    descEn: "Reuse your local Grok CLI login (~/.grok/auth.json)",
  },
];

/** 根据 LLM 品牌卡片 ID 查找其对应的官方 CLI 订阅接入项。 */
export function findProviderCliLink(providerId: string): ProviderCliLink | null {
  return PROVIDER_CLI_LINKS.find((item) => item.providerId === providerId) ?? null;
}
