// 切换全局智能体打开方式后的右下角提示浮层：展示仍保留独立覆盖的代理，并提供一键「全部设为终端 / 聊天」。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { IconCircleCheck, IconX } from "@tabler/icons-react";
import type { CliAgentMode } from "./cli-agents-client";
import styles from "./CliOpenModeToast.module.css";

export interface CliOpenModeToastState {
  mode: CliAgentMode;
  overriddenNames: string[];
}

interface CliOpenModeToastProps {
  isZh: boolean;
  toast: CliOpenModeToastState | null;
  busy: boolean;
  onApplyAll: (mode: CliAgentMode) => void;
  onClose: () => void;
}

function formatAgentNames(names: string[], isZh: boolean): string {
  if (names.length <= 1) return names[0] ?? "";
  if (isZh) {
    return `${names.slice(0, -1).join("、")}和 ${names[names.length - 1]}`;
  }
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Portal 到 body 的右下角模式切换提示：层级高于设置中心弹窗，悬停暂停自动关闭。 */
export function CliOpenModeToast({
  isZh,
  toast,
  busy,
  onApplyAll,
  onClose,
}: CliOpenModeToastProps) {
  const hoveredRef = useRef(false);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setInterval(() => {
      if (!hoveredRef.current) onClose();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [toast, onClose]);

  if (!toast || typeof document === "undefined") return null;

  const isTerminal = toast.mode === "terminal";
  const title = isTerminal
    ? (isZh ? "智能体现在在终端中打开" : "Agents now open in terminal")
    : (isZh ? "智能体现在在聊天中打开" : "Agents now open in chat");

  const otherModeLabel = isTerminal
    ? (isZh ? "聊天" : "chat")
    : (isZh ? "终端" : "terminal");

  const hasOverrides = toast.overriddenNames.length > 0;
  const description = hasOverrides
    ? (isZh
        ? `${formatAgentNames(toast.overriddenNames, true)} 仍将按各自覆盖的${otherModeLabel}方式打开`
        : `${formatAgentNames(toast.overriddenNames, false)} still open in ${otherModeLabel} via per-agent overrides`)
    : (isZh
        ? `新开智能体将默认以${isTerminal ? "终端 CLI" : "聊天"}方式打开`
        : `New agents will open in ${isTerminal ? "terminal CLI" : "chat"} by default`);

  const actionLabel = isTerminal
    ? (isZh ? "全部设为终端" : "Set all to terminal")
    : (isZh ? "全部设为聊天" : "Set all to chat");

  return createPortal(
    <div
      className={styles.toast}
      role="status"
      aria-live="polite"
      onMouseEnter={() => { hoveredRef.current = true; }}
      onMouseLeave={() => { hoveredRef.current = false; }}
    >
      <button
        type="button"
        className={styles.closeBtn}
        aria-label={isZh ? "关闭提示" : "Dismiss"}
        onClick={onClose}
      >
        <IconX size={13} aria-hidden="true" />
      </button>

      <div className={styles.body}>
        <div className={styles.titleRow}>
          <IconCircleCheck size={16} className={styles.icon} aria-hidden="true" />
          <span className={styles.title}>{title}</span>
        </div>

        <p className={styles.desc}>{description}</p>

        {hasOverrides && (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.applyBtn}
              disabled={busy}
              onClick={() => onApplyAll(toast.mode)}
            >
              {actionLabel}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
