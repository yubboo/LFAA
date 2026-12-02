// 会话标签右键菜单：支持在终端继续、固定标签、复制 ID、关闭/关闭其他、更改标题与标签颜色。
// 关联：packages/client/ui-chat/client/conversation/ChatSessionTabs.tsx；运行环境：浏览器。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  IconBan,
  IconCopy,
  IconPencil,
  IconPin,
  IconPinnedOff,
  IconSquareX,
  IconTerminal2,
  IconX,
} from "@tabler/icons-react";
import { TAB_COLOR_OPTIONS, type TabAccentColor } from "./chat-tab-prefs";
import styles from "./ChatTabContextMenu.module.css";

export interface ChatTabContextMenuProps {
  isZh: boolean;
  x: number;
  y: number;
  title: string;
  pinned: boolean;
  color: TabAccentColor;
  canForkTerminal: boolean;
  canCloseOthers: boolean;
  onForkTerminal: () => void;
  onTogglePin: () => void;
  onCopyId: () => void;
  onCloseTab: () => void;
  onCloseOthers: () => void;
  onRename: (nextTitle: string) => void;
  onSelectColor: (color: TabAccentColor) => void;
  onDismiss: () => void;
}

/** Portal 到 body 的标签右键菜单：自动夹紧在视口内、透明遮罩拦截首次点击、Esc 关闭。 */
export function ChatTabContextMenu({
  isZh,
  x,
  y,
  title,
  pinned,
  color,
  canForkTerminal,
  canCloseOthers,
  onForkTerminal,
  onTogglePin,
  onCopyId,
  onCloseTab,
  onCloseOthers,
  onRename,
  onSelectColor,
  onDismiss,
}: ChatTabContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    setPos({ left, top });
  }, [x, y, renaming]);

  useEffect(() => {
    if (renaming) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [renaming]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onDismiss]);

  const commitRename = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== title) onRename(trimmed);
    onDismiss();
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      <div
        className={styles.scrim}
        aria-hidden="true"
        onMouseDown={onDismiss}
        onContextMenu={(event) => {
          event.preventDefault();
          onDismiss();
        }}
      />

      <div
        ref={menuRef}
        className={styles.menu}
        role="menu"
        aria-label={isZh ? "标签页操作" : "Tab actions"}
        style={{ left: pos.left, top: pos.top }}
      >
        {canForkTerminal && (
          <>
            <button
              type="button"
              role="menuitem"
              className={styles.item}
              onClick={() => {
                onDismiss();
                onForkTerminal();
              }}
            >
              <IconTerminal2 size={15} className={styles.icon} aria-hidden="true" />
              <span className={styles.label}>{isZh ? "在终端中继续" : "Continue in terminal"}</span>
            </button>
            <div className={styles.divider} role="separator" />
          </>
        )}

        <button
          type="button"
          role="menuitem"
          className={styles.item}
          onClick={() => {
            onTogglePin();
            onDismiss();
          }}
        >
          {pinned
            ? <IconPinnedOff size={15} className={styles.icon} aria-hidden="true" />
            : <IconPin size={15} className={styles.icon} aria-hidden="true" />}
          <span className={styles.label}>
            {pinned ? (isZh ? "取消固定标签" : "Unpin tab") : (isZh ? "固定标签" : "Pin tab")}
          </span>
        </button>

        <button
          type="button"
          role="menuitem"
          className={styles.item}
          onClick={() => {
            onCopyId();
            onDismiss();
          }}
        >
          <IconCopy size={15} className={styles.icon} aria-hidden="true" />
          <span className={styles.label}>{isZh ? "复制标签页 ID" : "Copy tab ID"}</span>
        </button>

        <div className={styles.divider} role="separator" />

        <button
          type="button"
          role="menuitem"
          className={styles.item}
          onClick={() => {
            onDismiss();
            onCloseTab();
          }}
        >
          <IconX size={15} className={styles.icon} aria-hidden="true" />
          <span className={styles.label}>{isZh ? "关闭" : "Close"}</span>
          <span className={styles.shortcut}>Ctrl+W</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className={styles.item}
          disabled={!canCloseOthers}
          onClick={() => {
            onDismiss();
            onCloseOthers();
          }}
        >
          <IconSquareX size={15} className={styles.icon} aria-hidden="true" />
          <span className={styles.label}>{isZh ? "关闭其他" : "Close others"}</span>
        </button>

        <div className={styles.divider} role="separator" />

        {renaming ? (
          <form
            className={styles.renameForm}
            onSubmit={(event) => {
              event.preventDefault();
              commitRename();
            }}
          >
            <input
              ref={inputRef}
              type="text"
              className={styles.renameInput}
              value={draftTitle}
              aria-label={isZh ? "输入新标题" : "New tab title"}
              onChange={(event) => setDraftTitle(event.currentTarget.value)}
              onBlur={commitRename}
            />
          </form>
        ) : (
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            onClick={() => {
              setDraftTitle(title);
              setRenaming(true);
            }}
          >
            <IconPencil size={15} className={styles.icon} aria-hidden="true" />
            <span className={styles.label}>{isZh ? "更改标题" : "Rename"}</span>
          </button>
        )}

        <div className={styles.colorBlock}>
          <span className={styles.colorHeading}>{isZh ? "标签颜色" : "Tab color"}</span>
          <div className={styles.swatches} role="radiogroup" aria-label={isZh ? "标签颜色" : "Tab color"}>
            {TAB_COLOR_OPTIONS.map((option) => {
              const active = color === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={isZh ? option.labelZh : option.labelEn}
                  title={isZh ? option.labelZh : option.labelEn}
                  className={styles.swatch}
                  data-color={option.id}
                  data-selected={active || undefined}
                  onClick={() => {
                    onSelectColor(option.id);
                    onDismiss();
                  }}
                >
                  {option.id === "none" && <IconBan size={12} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
