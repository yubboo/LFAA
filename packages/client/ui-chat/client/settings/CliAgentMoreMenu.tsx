// 已安装 CLI 代理行尾「…」操作菜单：提供「设置为默认值 / 清除默认代理」与「文档」入口。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconDots, IconExternalLink } from "@tabler/icons-react";
import styles from "./CliAgentMoreMenu.module.css";

interface CliAgentMoreMenuProps {
  isZh: boolean;
  agentName: string;
  docsUrl: string;
  isDefault: boolean;
  canAutoInstall: boolean;
  isManaged: boolean;
  isCustom?: boolean;
  taskRunning: boolean;
  onSetDefault: () => void;
  onClearDefault: () => void;
  onUpdate: () => void;
  onUninstall: () => void;
  onRemoveCustom?: () => void;
}

/** 遵循悬浮卡片统一规范：Portal 到 body、透明遮罩拦截首次点击、Esc 关闭并回焦触发按钮。 */
export function CliAgentMoreMenu({
  isZh,
  agentName,
  docsUrl,
  isDefault,
  canAutoInstall,
  isManaged,
  isCustom,
  taskRunning,
  onSetDefault,
  onClearDefault,
  onUpdate,
  onUninstall,
  onRemoveCustom,
}: CliAgentMoreMenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeAndRefocus = () => {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  };

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuWidth = 176;
    const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const top = Math.min(rect.bottom + 6, window.innerHeight - 96);
    setPos({ top, left });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAndRefocus();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={isZh ? `${agentName} 更多操作` : `${agentName} more actions`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <IconDots size={15} aria-hidden="true" />
      </button>

      {open && typeof document !== "undefined" && createPortal(
        <>
          <div className={styles.scrim} aria-hidden="true" onMouseDown={() => setOpen(false)} />
          <div
            ref={menuRef}
            className={styles.menu}
            role="menu"
            style={{ top: pos.top, left: pos.left }}
          >
            <button
              type="button"
              role="menuitem"
              className={styles.item}
              onClick={() => {
                setOpen(false);
                if (isDefault) onClearDefault();
                else onSetDefault();
              }}
            >
              <span>
                {isDefault
                  ? (isZh ? "清除默认代理" : "Clear default agent")
                  : (isZh ? "设置为默认值" : "Set as default")}
              </span>
            </button>

            {docsUrl && (
              <a
                role="menuitem"
                className={styles.item}
                href={docsUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
              >
                <span>{isZh ? "文档" : "Docs"}</span>
                <IconExternalLink size={13} className={styles.extIcon} aria-hidden="true" />
              </a>
            )}

            {canAutoInstall && (
              <>
                <div className={styles.divider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.item}
                  disabled={taskRunning}
                  onClick={() => {
                    setOpen(false);
                    onUpdate();
                  }}
                >
                  <span>
                    {isManaged
                      ? (isZh ? "升级到最新版" : "Update to latest")
                      : (isZh ? "安装受管最新版" : "Install managed latest")}
                  </span>
                </button>
              </>
            )}

            {isManaged && (
              <button
                type="button"
                role="menuitem"
                className={`${styles.item} ${styles.itemDanger}`}
                disabled={taskRunning}
                onClick={() => {
                  setOpen(false);
                  onUninstall();
                }}
              >
                <span>{isZh ? "卸载受管版本" : "Uninstall managed"}</span>
              </button>
            )}

            {isCustom && onRemoveCustom && (
              <>
                <div className={styles.divider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={`${styles.item} ${styles.itemDanger}`}
                  onClick={() => {
                    setOpen(false);
                    onRemoveCustom();
                  }}
                >
                  <span>{isZh ? "移除自定义代理" : "Remove custom agent"}</span>
                </button>
              </>
            )}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
