// 外部 CLI 模型文案、分组与能力本地化：负责把 Codex / Antigravity / Claude 的模型分类、中文描述、思考档位与加速倍率转为清晰展示。
// 关联：packages/client/ui-chat/client/models/CliAgentModelPicker.tsx；运行环境：浏览器。
import type { CliAgentModelOption, CliAgentServiceTier } from "../settings/cli-agents-client";

const CODEX_DESCRIPTION_ZH: Readonly<Record<string, string>> = {
  "Fast, go-to model for coding and everyday work.": "快速主力模型，适合日常编程与常规任务",
  "Our most capable model for complex coding and professional work.": "最强旗舰模型，适合复杂编程与专业级任务",
  "Efficient model that excels at visual understanding and computer use.": "高效模型，擅长视觉理解与电脑操作",
  "Previous generation model for coding and everyday work.": "上一代主力模型，适合编程与日常任务",
  "Previous generation model for complex coding and professional work.": "上一代旗舰模型，适合复杂编程与专业任务",
  "Legacy model for coding and everyday work.": "旧版模型，适合编程与日常任务",
  "Legacy balanced model for agentic coding.": "旧版均衡模型，适合智能体编程",
  "Legacy fast model for simpler tasks.": "旧版快速模型，适合简单任务",
  "Fast and affordable model for easier tasks.": "快速实惠模型，适合较简单任务",
};

const AGY_MODEL_DESC_ZH: Readonly<Record<string, string>> = {
  "gemini-4-neon": "新一代全能旗舰，均衡推理与代码能力",
  "gemini-4-carbon": "高效轻量模型，响应快适合日常开发",
  "gemini-4-hydrogen": "极速响应模型，适合高频与轻量任务",
  "gemini-pro-orchestrator-neon": "智能编排模式 · 基于 Gemini 4 Neon",
  "gemini-pro-orchestrator": "智能编排模式 · 基于 Gemini 4 Carbon",
  "gemini-pro-orchestrator-argon": "智能编排模式 · 基于 Gemini 4 Argon",
  "claude-opus-5-5": "Anthropic 旗舰推理，擅长复杂架构",
  "claude-sonnet-5-5": "Anthropic 均衡编码，日常开发主力",
};

/** 中文界面下把 CLI 返回的模型描述或已知模型 ID 映射为自然中文，避免裸露英文 ID。 */
export function describeCliModel(model: CliAgentModelOption, isZh: boolean): string | undefined {
  if (isZh && AGY_MODEL_DESC_ZH[model.id]) return AGY_MODEL_DESC_ZH[model.id];
  const description = model.description?.trim();
  if (!description) return isZh ? undefined : (model.displayName !== model.id ? model.id : undefined);
  if (!isZh) return description;

  const exact = CODEX_DESCRIPTION_ZH[description];
  if (exact) return exact;
  if (/complex coding/iu.test(description)) return "高能力模型，适合复杂编程任务";
  if (/visual understanding|computer use/iu.test(description)) return "擅长视觉理解与电脑操作的高效模型";
  if (/agentic coding/iu.test(description)) return "适合智能体编程的均衡模型";
  if (/simpler tasks|easier tasks/iu.test(description)) return "快速轻量模型，适合简单任务";
  if (/coding and everyday work/iu.test(description)) return "适合编程与日常任务";
  return description;
}

/** 按系列/用途对外部 CLI 模型分组，避免长列表平铺杂乱。 */
export function groupCliModels(
  agentId: string,
  models: CliAgentModelOption[],
  isZh: boolean,
): Array<{ key: string; label: string; items: CliAgentModelOption[] }> {
  if (agentId === "agy") {
    const gemini: CliAgentModelOption[] = [];
    const orchestrator: CliAgentModelOption[] = [];
    const claude: CliAgentModelOption[] = [];
    const other: CliAgentModelOption[] = [];
    for (const item of models) {
      if (/orchestrator/iu.test(item.id) || /orchestrator/iu.test(item.displayName)) orchestrator.push(item);
      else if (/^gemini/iu.test(item.id)) gemini.push(item);
      else if (/^claude/iu.test(item.id)) claude.push(item);
      else other.push(item);
    }
    return [
      { key: "gemini", label: isZh ? "Gemini 系列" : "Gemini", items: gemini },
      { key: "orchestrator", label: isZh ? "Orchestrator 编排" : "Orchestrator", items: orchestrator },
      { key: "claude", label: isZh ? "Claude 系列" : "Claude", items: claude },
      { key: "other", label: isZh ? "其他模型" : "Other", items: other },
    ].filter((section) => section.items.length > 0);
  }

  if (agentId === "codex") {
    const current: CliAgentModelOption[] = [];
    const legacy: CliAgentModelOption[] = [];
    for (const item of models) {
      const isLegacy = /legacy|previous generation/iu.test(item.description ?? "") || /^gpt-5\./iu.test(item.id);
      if (isLegacy) legacy.push(item);
      else current.push(item);
    }
    return [
      { key: "current", label: isZh ? "推荐模型" : "Recommended", items: current },
      { key: "legacy", label: isZh ? "上一代 / 旧版" : "Previous & Legacy", items: legacy },
    ].filter((section) => section.items.length > 0);
  }

  return [{ key: "all", label: isZh ? "可用模型" : "Models", items: models }];
}

/** 忠实呈现 CLI 真实思考档位文案；当模型最高档为 xhigh（不含 max）时按官方习惯显示「极高」。 */
export function formatCliEffortLabel(effort: string, isZh: boolean, allEfforts?: string[]): string {
  const key = effort.trim().toLowerCase();
  if (key === "minimal") return isZh ? "极简" : "Minimal";
  if (key === "low") return isZh ? "低" : "Low";
  if (key === "medium") return isZh ? "中" : "Medium";
  if (key === "high") return isZh ? "高" : "High";
  if (key === "xhigh") {
    const hasMax = Boolean(allEfforts?.some((e) => e.trim().toLowerCase() === "max"));
    return isZh ? (hasMax ? "超高" : "极高") : "Extra High";
  }
  if (key === "max") return isZh ? "极高" : "Max";
  if (key === "ultra") return "Ultra";
  return effort;
}

/** 把 Codex `serviceTiers`（如 1.5x / 2x speed, increased usage）转为闪电按钮的双行悬浮提示。 */
export function formatServiceTierTooltip(
  tier: CliAgentServiceTier,
  isZh: boolean,
): { title: string; subtitle?: string } {
  const desc = tier.description?.trim() ?? "";
  const speedMatch = /(\d+(?:\.\d+)?)\s*x\s*speed/iu.exec(desc);
  const increasedUsage = /usage/iu.test(desc) || tier.id === "priority";

  if (speedMatch?.[1]) {
    const ratio = speedMatch[1];
    return {
      title: isZh ? `${ratio} 倍速度` : `${ratio}x speed`,
      ...(increasedUsage ? { subtitle: isZh ? "用量更多" : "Increased usage" } : {}),
    };
  }

  return {
    title: isZh ? (tier.name === "Fast" ? "快速模式" : tier.name) : tier.name,
    ...(desc ? { subtitle: desc } : {}),
  };
}

/** 未拉取到概览前，根据内置 CLI 标识提供默认展示名。 */
export function formatAgentFallbackName(agentId: string): string {
  if (agentId === "codex") return "Codex";
  if (agentId === "claude") return "Claude Code";
  if (agentId === "agy") return "Antigravity";
  return agentId;
}
