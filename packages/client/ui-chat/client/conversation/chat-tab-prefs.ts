// 会话标签本地偏好存储：管理标签固定（pinned）、自定义语义色（color）与非会话标签标题覆盖。
// 关联：packages/client/ui-chat/client/conversation/ChatTabContextMenu.tsx；运行环境：浏览器。
export type TabAccentColor = "none" | "info" | "violet" | "accent" | "danger" | "orange" | "warning" | "success" | "teal" | "slate";

export interface ChatTabPref {
  pinned?: boolean;
  color?: TabAccentColor;
  customTitle?: string;
}

const STORAGE_KEY = "lfaa:chat-tab-prefs:v1";

export const TAB_COLOR_OPTIONS: readonly { id: TabAccentColor; labelZh: string; labelEn: string }[] = [
  { id: "none", labelZh: "无颜色", labelEn: "None" },
  { id: "info", labelZh: "蓝色", labelEn: "Blue" },
  { id: "violet", labelZh: "紫色", labelEn: "Purple" },
  { id: "accent", labelZh: "强调色", labelEn: "Accent" },
  { id: "danger", labelZh: "红色", labelEn: "Red" },
  { id: "orange", labelZh: "橙色", labelEn: "Orange" },
  { id: "warning", labelZh: "琥珀色", labelEn: "Amber" },
  { id: "success", labelZh: "绿色", labelEn: "Green" },
  { id: "teal", labelZh: "青色", labelEn: "Teal" },
  { id: "slate", labelZh: "灰色", labelEn: "Gray" },
];

export function readChatTabPrefs(): Record<string, ChatTabPref> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, ChatTabPref>) : {};
  } catch {
    return {};
  }
}

export function writeChatTabPref(tabId: string, patch: Partial<ChatTabPref>): Record<string, ChatTabPref> {
  const current = readChatTabPrefs();
  const merged: ChatTabPref = { ...current[tabId], ...patch };
  if (!merged.pinned) delete merged.pinned;
  if (!merged.color || merged.color === "none") delete merged.color;
  if (!merged.customTitle?.trim()) delete merged.customTitle;

  const next = { ...current };
  if (Object.keys(merged).length === 0) delete next[tabId];
  else next[tabId] = merged;

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 忽略无痕模式或存储受限
  }
  return next;
}

const CLI_DRAFT_TAB_TITLES: Record<string, string> = {
  "cli:codex": "Codex Chat",
  "cli:claude": "Claude Chat",
  "cli:agy": "Antigravity Chat",
  "cli:pi": "Pi Chat",
};

export function draftTabTitle(agentId: string | null, fallback: string): string {
  if (!agentId) return fallback;
  if (CLI_DRAFT_TAB_TITLES[agentId]) return CLI_DRAFT_TAB_TITLES[agentId];
  if (agentId.startsWith("cli:")) {
    const raw = agentId.slice(4);
    return `${raw.charAt(0).toUpperCase()}${raw.slice(1)} Chat`;
  }
  return fallback;
}

export function toolTabTitle(contentType: "terminal" | "diff" | "browser", isZh: boolean): string {
  if (contentType === "terminal") return isZh ? "终端" : "Terminal";
  if (contentType === "diff") return isZh ? "代码审查" : "Diff";
  return isZh ? "浏览器" : "Browser";
}

/** 通过显式焦点移动支持手动激活：方向键只移动焦点，Enter/Space 才加载会话。 */
export function moveTabFocus(
  key: string,
  preventDefault: () => void,
  index: number,
  count: number,
  strip: HTMLDivElement | null,
): void {
  const nextIndex = key === "Home" ? 0
    : key === "End" ? count - 1
      : key === "ArrowRight" ? (index + 1) % count
        : key === "ArrowLeft" ? (index + count - 1) % count : -1;
  if (nextIndex < 0) return;
  preventDefault();
  strip?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
}
