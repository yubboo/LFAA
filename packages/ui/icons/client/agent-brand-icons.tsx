// Agent 品牌图标组件：为 Claude、Codex、Pi、DeepSeek Harness、Copilot、OpenCode、Grok、Antigravity 等提供内联 SVG 品牌标志。
// 关联：packages/ui/icons/client/index.tsx（Claude/OpenAI/Pi/OMP/Copilot/OpenCode/Kilo/Aider/Droid 字形改编自 MIT 开源 Orca）。
// 运行环境：浏览器与 SSR。
import { useId, type CSSProperties } from "react";

export interface AgentBrandIconProps {
  /** Agent 标识（支持 cli:codex / claude / xiaoyu 等形式）。 */
  agentId?: string | null | undefined;
  /** 图标边长（px），默认 16。 */
  size?: number;
  /** codex 等支持在输入框选择器展示彩色圆角徽标样式。 */
  variant?: "glyph" | "badge" | undefined;
  className?: string | undefined;
}

const BASE_STYLE: CSSProperties = { flex: "0 0 auto", display: "block" };

/** 标准化 Agent 标识，去掉 cli: 前缀并归并常见别名。 */
export function normalizeAgentIconId(rawId?: string | null): string {
  const raw = (rawId ?? "").trim().toLowerCase();
  if (!raw) return "xiaoyu";
  const stripped = raw.startsWith("cli:") ? raw.slice(4) : raw;
  const aliases: Record<string, string> = {
    "claude-code": "claude",
    "claude-agent-teams": "claude",
    openai: "codex",
    "github-copilot": "copilot",
    "cursor-agent": "cursor",
    "deepseek-harness": "dsh",
    deepseek: "dsh",
    dsb: "dsh",
    antigravity: "agy",
    opencode2: "opencode",
    mimo: "mimo-code",
    glm: "zcode",
    "qwen-code": "qwen",
    "kimi-code": "kimi",
  };
  return aliases[stripped] ?? stripped;
}

function ClaudeGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <path
        d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"
        fill="#D97757"
      />
    </svg>
  );
}

function CodexBadgeGlyph({ size, className }: { size: number; className?: string }) {
  const gradId = `${useId().replace(/:/g, "")}-codex`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C9BFF" />
          <stop offset="55%" stopColor="#4F6BFF" />
          <stop offset="100%" stopColor="#2F46E5" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.2c2.2 0 4.1 1.2 5.1 3a5.4 5.4 0 014.4 5.3c0 2.5-1.7 4.6-4 5.2a5.5 5.5 0 01-5.5 6.1c-2.2 0-4.1-1.2-5.1-3a5.4 5.4 0 01-4.4-5.3c0-2.5 1.7-4.6 4-5.2A5.5 5.5 0 0112 2.2z"
        fill={`url(#${gradId})`}
      />
      <path d="M8.5 9.6l2.7 2.4-2.7 2.4" fill="none" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12.6 14.4h3.2" fill="none" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function OpenAiGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" className={className} style={BASE_STYLE} aria-hidden="true">
      <path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z" />
    </svg>
  );
}

function PiGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 800 800" className={className} style={BASE_STYLE} aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" d="M165.29 165.29 H517.36 V400 H400 V517.36 H282.65 V634.72 H165.29 Z M282.65 282.65 V400 H400 V282.65 Z" />
      <path fill="currentColor" d="M517.36 400 H634.72 V634.72 H517.36 Z" />
    </svg>
  );
}

function DeepSeekGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <path
        d="M21.4 9.7c-.6-.3-1.4-.1-1.9.4-.4.4-.9.7-1.4.8-.6-2.5-2.7-4.5-5.6-4.9-2.2-.3-4.3.4-5.7 1.7-.7-.8-1.8-1.2-2.9-1.1-.4 0-.7.4-.6.8.2.9.8 1.7 1.6 2.1-.6 1.1-.8 2.4-.6 3.8.6 3.4 3.8 5.8 7.6 5.8 4.1 0 7.4-2.8 8-6.4.8-.4 1.5-1.1 1.8-2 .1-.4 0-.8-.3-1z"
        fill="#4D6BFE"
      />
      <circle cx="9.6" cy="11.3" r="1.05" fill="#FFFFFF" />
      <path d="M12.5 14.3c1.2.4 2.5.1 3.3-.8" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

function CopilotGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" className={className} style={BASE_STYLE} aria-hidden="true">
      <path d="M7.998 15.035c-4.562 0-7.873-2.914-7.998-3.749V9.338c.085-.628.677-1.686 1.588-2.065.013-.07.024-.143.036-.218.029-.183.06-.384.126-.612-.201-.508-.254-1.084-.254-1.656 0-.87.128-1.769.693-2.484.579-.733 1.494-1.124 2.724-1.261 1.206-.134 2.262.034 2.944.765.05.053.096.108.139.165.044-.057.094-.112.143-.165.682-.731 1.738-.899 2.944-.765 1.23.137 2.145.528 2.724 1.261.566.715.693 1.614.693 2.484 0 .572-.053 1.148-.254 1.656.066.228.098.429.126.612.012.076.024.148.037.218.924.385 1.522 1.471 1.591 2.095v1.872c0 .766-3.351 3.795-8.002 3.795Zm0-1.485c2.28 0 4.584-1.11 5.002-1.433V7.862l-.023-.116c-.49.21-1.075.291-1.727.291-1.146 0-2.059-.327-2.71-.991A3.222 3.222 0 0 1 8 6.303a3.24 3.24 0 0 1-.544.743c-.65.664-1.563.991-2.71.991-.652 0-1.236-.081-1.727-.291l-.023.116v4.255c.419.323 2.722 1.433 5.002 1.433ZM6.762 2.83c-.193-.206-.637-.413-1.682-.297-1.019.113-1.479.404-1.713.7-.247.312-.369.789-.369 1.554 0 .793.129 1.171.308 1.371.162.181.519.379 1.442.379.853 0 1.339-.235 1.638-.54.315-.322.527-.827.617-1.553.117-.935-.037-1.395-.241-1.614Zm4.155-.297c-1.044-.116-1.488.091-1.681.297-.204.219-.359.679-.242 1.614.091.726.303 1.231.618 1.553.299.305.784.54 1.638.54.922 0 1.28-.198 1.442-.379.179-.2.308-.578.308-1.371 0-.765-.123-1.242-.37-1.554-.233-.296-.693-.587-1.713-.7Z" />
      <path d="M6.25 9.037a.75.75 0 0 1 .75.75v1.501a.75.75 0 0 1-1.5 0V9.787a.75.75 0 0 1 .75-.75Zm4.25.75v1.501a.75.75 0 0 1-1.5 0V9.787a.75.75 0 0 1 1.5 0Z" />
    </svg>
  );
}

function OpenCodeGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="none" className={className} style={BASE_STYLE} aria-hidden="true">
      <path d="M320 224V352H192V224H320Z" fill="currentColor" fillOpacity="0.28" />
      <path fillRule="evenodd" clipRule="evenodd" d="M384 416H128V96H384V416ZM320 160H192V352H320V160Z" fill="currentColor" />
    </svg>
  );
}

function OmpGlyph({ size, className }: { size: number; className?: string }) {
  const gradId = `${useId().replace(/:/g, "")}-omp`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#EC4899" />
          <stop offset="50%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <path fill={`url(#${gradId})`} d="M10 14h44v9H43v33h-9V23h-9v22h-9V23H10z" />
    </svg>
  );
}

function AntigravityGlyph({ size, className }: { size: number; className?: string }) {
  const gradId = `${useId().replace(/:/g, "")}-agy`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="3" y1="20" x2="21" y2="4" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="50%" stopColor="#EA4335" />
          <stop offset="80%" stopColor="#FBBC05" />
          <stop offset="100%" stopColor="#34A853" />
        </linearGradient>
      </defs>
      <path d="M12 3.2L4.2 20h3.6l1.7-3.9h5l1.7 3.9h3.6L12 3.2zm0 5.6l1.7 4.2h-3.4L12 8.8z" fill={`url(#${gradId})`} />
    </svg>
  );
}

function GrokGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <rect width="24" height="24" rx="5" fill="#18181B" />
      <path d="M15.8 7.5a5.8 5.8 0 101.5 5.4h-4.6v-2h6.8c.1.5.2 1 .2 1.5a7.7 7.7 0 11-2.5-5.7l-1.4 1.4z" fill="#FFFFFF" />
      <path d="M6.5 18.2L18 6" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function MimoGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} style={BASE_STYLE} aria-hidden="true">
      <rect x="3" y="6.5" width="18" height="2.6" rx="1.3" />
      <rect x="3" y="10.8" width="13" height="2.6" rx="1.3" fillOpacity="0.72" />
      <rect x="3" y="15.1" width="18" height="2.6" rx="1.3" />
    </svg>
  );
}

function GooseGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="currentColor" fillOpacity="0.16" />
      <path d="M15.8 8.2c-1.8-1.5-4.7-1.1-6.1.9-1.2 1.7-1.1 4.1.2 5.6 1.5 1.8 4.4 2.1 6.3.7l-1.5-1.6c-.9.6-2.2.4-2.9-.4-.6-.7-.6-1.9 0-2.7.7-.9 2-1.1 2.9-.3l1.1-2.2z" fill="currentColor" />
      <circle cx="14.5" cy="9.7" r="1.1" fill="currentColor" />
    </svg>
  );
}

function CursorGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <path d="M12 2.5L20.5 7.4v9.2L12 21.5 3.5 16.6V7.4L12 2.5z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 7.2l5.2 9.4-5.2-2.6-5.2 2.6L12 7.2z" fill="currentColor" />
    </svg>
  );
}

function AiderGlyph({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} style={BASE_STYLE} aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" rx="4" fill="none" stroke="currentColor" strokeWidth="2.1" />
      <path d="M8.5 16.5L12 7.5l3.5 9M9.7 13.8h4.6" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function XiaoyuGlyph({ size, className }: { size: number; className?: string }) {
  const gradId = `${useId().replace(/:/g, "")}-xiaoyu`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="9.5" fill={`url(#${gradId})`} />
      <path d="M12 6.8l1.35 3.85L17.2 12l-3.85 1.35L12 17.2l-1.35-3.85L6.8 12l3.85-1.35L12 6.8z" fill="#FFFFFF" />
    </svg>
  );
}

function LetterGlyph({ letter, size, className }: { letter: string; size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={className} style={BASE_STYLE} aria-hidden="true">
      <rect width="16" height="16" rx="4" fill="currentColor" fillOpacity="0.18" />
      <text x="8" y="11.5" textAnchor="middle" fontSize="9.5" fill="currentColor" fontWeight="700" fontFamily="system-ui, sans-serif">
        {letter}
      </text>
    </svg>
  );
}

/** 渲染对应 Agent 的品牌内联 SVG 图标；未知自定义 Agent 回退到首字母圆角图标。 */
export function AgentBrandIcon({ agentId, size = 16, variant = "glyph", className }: AgentBrandIconProps) {
  const id = normalizeAgentIconId(agentId);
  if (id === "claude") return <ClaudeGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "codex") {
    return variant === "badge"
      ? <CodexBadgeGlyph size={size} {...(className ? { className } : {})} />
      : <OpenAiGlyph size={size} {...(className ? { className } : {})} />;
  }
  if (id === "pi") return <PiGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "dsh") return <DeepSeekGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "copilot") return <CopilotGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "opencode") return <OpenCodeGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "omp") return <OmpGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "agy") return <AntigravityGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "grok") return <GrokGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "mimo-code") return <MimoGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "goose") return <GooseGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "cursor") return <CursorGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "aider") return <AiderGlyph size={size} {...(className ? { className } : {})} />;
  if (id === "xiaoyu" || id === "lfaa") return <XiaoyuGlyph size={size} {...(className ? { className } : {})} />;
  return <LetterGlyph letter={(id.charAt(0) || "A").toUpperCase()} size={size} {...(className ? { className } : {})} />;
}
