// 模型提供商真实品牌 SVG 图标集：用于设置中心「LLM 大脑配置」卡片网格，告别字母占位方块。
// 关联：packages/ui/icons/client/index.tsx、packages/client/ui-chat/client/models/ModelProviderGrid.tsx；运行环境：浏览器。
import { useId, type CSSProperties } from "react";

export interface ProviderBrandIconProps {
  providerId: string;
  size?: number;
  className?: string;
}

const BASE_STYLE: CSSProperties = { flex: "0 0 auto", display: "block" };

function OpenAiMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" className={className} style={BASE_STYLE} aria-hidden="true">
      <path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.761 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z" />
    </svg>
  );
}

function DeepSeekMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <path
        fill="#4D6BFE"
        fillRule="evenodd"
        d="M21.46 8.05c-.38-.22-.94.04-1.54.6-.52.49-1.08.8-1.49.75-.36-.04-.58-.34-.65-.92-.12-1.05-.65-1.92-1.15-2.06-.42-.12-.69.29-.62 1.07.07.83.24 1.67-.04 2.18-.26.47-.98.66-1.9.16-1.46-.8-3.09-1.93-4.61-2.29.27-.44.6-.86.96-1.17.32-.28.18-.68-.26-.63-1.05.12-2.19.65-2.99 1.38-2.66.08-4.78 2.02-4.88 4.91-.12 3.39 2.38 6.46 5.93 7.21 2.27.48 4.5-.02 5.94-1.07.56.34 1.4.49 2.13.26.43-.14.48-.59.07-.86-.42-.28-.85-.51-1.02-.89 1.78-1.56 2.86-3.71 3.55-5.64.96-.15 1.98-.77 2.58-1.76.34-.56.45-1.01.09-1.23zm-7.82 8.79c-1.78.93-4.23.91-6.11-.34-2.16-1.44-3.28-3.83-2.61-5.86.18-.55.58-.9 1.15-.88 1.54.05 3.34 1.3 4.89 2.84 1.24 1.23 2.16 2.79 2.68 4.24zm1.58-3.74c-.46-.22-.81-.67-.78-1.01.03-.34.43-.43.89-.21.46.22.81.67.78 1.01-.03.34-.43.43-.89.21z"
      />
    </svg>
  );
}

function ClaudeMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <path
        d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"
        fill="#D97757"
      />
    </svg>
  );
}

function GeminiMark({ size, className }: { size: number; className?: string }) {
  const base = useId().replace(/:/g, "");
  const gRed = `${base}-gm-r`;
  const gYellow = `${base}-gm-y`;
  const gGreen = `${base}-gm-g`;
  const gBlue = `${base}-gm-b`;
  const starPath = "M12 1.8C12.55 7.45 16.55 11.45 22.2 12c-5.65.55-9.65 4.55-10.2 10.2C11.45 16.55 7.45 12.55 1.8 12 7.45 11.45 11.45 7.45 12 1.8z";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <radialGradient id={gBlue} cx="88%" cy="50%" r="68%">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="100%" stopColor="#4285F4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={gRed} cx="50%" cy="10%" r="58%">
          <stop offset="0%" stopColor="#EA4335" />
          <stop offset="100%" stopColor="#EA4335" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={gYellow} cx="10%" cy="50%" r="56%">
          <stop offset="0%" stopColor="#FBBC05" />
          <stop offset="100%" stopColor="#FBBC05" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={gGreen} cx="50%" cy="90%" r="58%">
          <stop offset="0%" stopColor="#34A853" />
          <stop offset="100%" stopColor="#34A853" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={starPath} fill="#4285F4" />
      <path d={starPath} fill={`url(#${gRed})`} />
      <path d={starPath} fill={`url(#${gYellow})`} />
      <path d={starPath} fill={`url(#${gGreen})`} />
      <path d={starPath} fill={`url(#${gBlue})`} />
    </svg>
  );
}

function VolcengineMark({ size, className }: { size: number; className?: string }) {
  const id = `${useId().replace(/:/g, "")}-volc`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="2" y1="19" x2="22" y2="5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1664FF" />
          <stop offset="55%" stopColor="#2684FF" />
          <stop offset="100%" stopColor="#00C4FF" />
        </linearGradient>
      </defs>
      <path d="M11.6 3.6L3.2 19.2h4.1l4.3-8.1 3 5.7h-3.2l-1.3 2.4h10.7L11.6 3.6z" fill={`url(#${id})`} />
    </svg>
  );
}

function QwenMark({ size, className }: { size: number; className?: string }) {
  const id = `${useId().replace(/:/g, "")}-qwen`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#615CED" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.2l2.6 4.5h5.2l-2.6 4.5 2.6 4.5h-5.2L12 20.2l-2.6-4.5H4.2l2.6-4.5-2.6-4.5h5.2L12 2.2zm0 5.4a3.6 3.6 0 100 7.2 3.6 3.6 0 000-7.2z"
        fill={`url(#${id})`}
      />
    </svg>
  );
}

function MiniMaxMark({ size, className }: { size: number; className?: string }) {
  const id = `${useId().replace(/:/g, "")}-minimax`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="2" y1="12" x2="22" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="50%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#FB7185" />
        </linearGradient>
      </defs>
      <rect x="3" y="9" width="2.8" height="6" rx="1.4" fill={`url(#${id})`} />
      <rect x="7.8" y="5" width="2.8" height="14" rx="1.4" fill={`url(#${id})`} />
      <rect x="13.4" y="5" width="2.8" height="14" rx="1.4" fill={`url(#${id})`} />
      <rect x="18.2" y="9" width="2.8" height="6" rx="1.4" fill={`url(#${id})`} />
    </svg>
  );
}

function ZhipuMark({ size, className }: { size: number; className?: string }) {
  const id = `${useId().replace(/:/g, "")}-zhipu`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
      <path d="M4.5 5.5h15v3.1L10.3 15.9h9.2V19h-15v-3.1l9.2-7.3H4.5V5.5z" fill={`url(#${id})`} />
    </svg>
  );
}

function SiliconFlowMark({ size, className }: { size: number; className?: string }) {
  const id = `${useId().replace(/:/g, "")}-sf`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={BASE_STYLE} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <path d="M12 3L4 7.5v4.5l8 4.5 8-4.5V7.5L12 3zm0 2.6l5.2 2.9L12 11.4 6.8 8.5 12 5.6z" fill={`url(#${id})`} />
      <path d="M4 15.2l8 4.5 8-4.5v2.4L12 22l-8-4.4v-2.4z" fill={`url(#${id})`} fillOpacity="0.72" />
    </svg>
  );
}

function OpenRouterMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} style={BASE_STYLE} aria-hidden="true">
      <path d="M4 12h6l4-5h6" />
      <path d="M17 4l3 3-3 3" />
      <path d="M10 12l4 5h6" />
      <path d="M17 14l3 3-3 3" />
    </svg>
  );
}

function GrokMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={BASE_STYLE} aria-hidden="true">
      <path d="M15.8 7.5a5.8 5.8 0 101.5 5.4h-4.6v-2h6.8c.1.5.2 1 .2 1.5a7.7 7.7 0 11-2.5-5.7l-1.4 1.4z" fill="currentColor" />
      <path d="M6.5 18.2L18 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LocalServerMark({ size, className }: { size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} style={BASE_STYLE} aria-hidden="true">
      <rect x="3.5" y="4.5" width="17" height="6" rx="1.8" />
      <rect x="3.5" y="13.5" width="17" height="6" rx="1.8" />
      <circle cx="7.5" cy="7.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="7.5" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 渲染模型提供商卡片对应的真实品牌 SVG 图标。 */
export function ProviderBrandIcon({ providerId, size = 20, className }: ProviderBrandIconProps) {
  const key = providerId.trim().toLowerCase();
  const props = { size, ...(className ? { className } : {}) };
  if (key === "openai") return <OpenAiMark {...props} />;
  if (key === "deepseek") return <DeepSeekMark {...props} />;
  if (key === "claude") return <ClaudeMark {...props} />;
  if (key === "gemini") return <GeminiMark {...props} />;
  if (key === "volcengine") return <VolcengineMark {...props} />;
  if (key === "qwen") return <QwenMark {...props} />;
  if (key === "minimax") return <MiniMaxMark {...props} />;
  if (key === "zhipu") return <ZhipuMark {...props} />;
  if (key === "siliconflow") return <SiliconFlowMark {...props} />;
  if (key === "openrouter") return <OpenRouterMark {...props} />;
  if (key === "grok") return <GrokMark {...props} />;
  return <LocalServerMark {...props} />;
}
