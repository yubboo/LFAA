// 创建工作树弹窗顶部双列自定义下拉选择器：项目（带快捷添加图标）与运行于（本地主机 + 远程 SSH/LFAA 主机 + 「+ 添加主机」二级菜单）。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeDialog.tsx；运行环境：浏览器。
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCloud,
  IconDeviceDesktop,
  IconFolder,
  IconFolderPlus,
  IconPlus,
  IconServer2,
  IconTrash,
} from "@tabler/icons-react";
import type { WorkbenchProjectItem } from "@lfaa/ui-layout";
import type { RemoteHostKind, RemoteHostPublic } from "./AddHostModal";
import dialogStyles from "./WorktreeDialog.module.css";
import styles from "./WorktreeAgentPicker.module.css";

export function WorktreeHeaderSelectors({
  isZh,
  projects,
  selectedProject,
  hosts,
  selectedHostId,
  disabled,
  onSelectProject,
  onOpenCreateProject,
  onSelectHost,
  onOpenAddHost,
  onDeleteHost,
}: {
  isZh: boolean;
  projects: WorkbenchProjectItem[];
  selectedProject: WorkbenchProjectItem;
  hosts: RemoteHostPublic[];
  selectedHostId: string;
  disabled: boolean;
  onSelectProject: (projectId: string) => void;
  onOpenCreateProject: () => void;
  onSelectHost: (hostId: string) => void;
  onOpenAddHost: (kind: RemoteHostKind) => void;
  onDeleteHost: (hostId: string) => void;
}) {
  const [openMenu, setOpenMenu] = useState<"project" | "host" | null>(null);
  const [addSubRect, setAddSubRect] = useState<{ top: number; left: number } | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const addTriggerRef = useRef<HTMLButtonElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const closeSubTimerRef = useRef<number | null>(null);

  const clearSubTimer = () => {
    if (closeSubTimerRef.current !== null) {
      window.clearTimeout(closeSubTimerRef.current);
      closeSubTimerRef.current = null;
    }
  };

  const openAddSubmenu = () => {
    clearSubTimer();
    const rect = addTriggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const panelWidth = 248;
    const preferRight = rect.right + 8;
    const left = preferRight + panelWidth <= window.innerWidth - 8
      ? preferRight
      : Math.max(8, rect.left - panelWidth - 8);
    const top = Math.max(8, Math.min(rect.top - 6, window.innerHeight - 130));
    setAddSubRect({ top, left });
  };

  const scheduleCloseSubmenu = () => {
    clearSubTimer();
    closeSubTimerRef.current = window.setTimeout(() => {
      setAddSubRect(null);
    }, 150);
  };

  useEffect(() => {
    if (!openMenu) {
      clearSubTimer();
      setAddSubRect(null);
      return;
    }
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        gridRef.current && !gridRef.current.contains(target)
        && (!submenuRef.current || !submenuRef.current.contains(target))
      ) {
        setOpenMenu(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [openMenu]);

  const activeHost = selectedHostId === "local" ? null : hosts.find((h) => h.id === selectedHostId) ?? null;

  return (
    <div className={dialogStyles.topGrid} ref={gridRef}>
      <div className={dialogStyles.section}>
        <div className={dialogStyles.sectionHeader}>
          <span className={dialogStyles.label}>{isZh ? "项目" : "Project"}</span>
          <button
            type="button"
            className={styles.hostDeleteBtn}
            disabled={disabled}
            aria-label={isZh ? "添加新项目" : "Add new project"}
            title={isZh ? "添加新项目" : "Add new project"}
            onClick={onOpenCreateProject}
          >
            <IconFolderPlus size={14} aria-hidden="true" />
          </button>
        </div>
        <div className={styles.dropdownWrap}>
          <button
            type="button"
            className={styles.dropdownTrigger}
            disabled={disabled}
            aria-expanded={openMenu === "project"}
            aria-label={isZh ? "项目" : "Project"}
            onClick={() => setOpenMenu((prev) => (prev === "project" ? null : "project"))}
          >
            <span className={styles.dropdownTriggerMain}>
              <IconFolder size={15} aria-hidden="true" />
              <span>{selectedProject.name}</span>
            </span>
            <IconChevronDown size={14} aria-hidden="true" />
          </button>
          {openMenu === "project" && (
            <div className={styles.dropdownMenu} role="listbox" aria-label={isZh ? "选择项目" : "Select project"}>
              {projects.map((item) => {
                const active = item.id === selectedProject.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`${styles.dropdownOption} ${active ? styles.dropdownOptionActive : ""}`}
                    onClick={() => {
                      onSelectProject(item.id);
                      setOpenMenu(null);
                    }}
                  >
                    <span className={styles.hostOptionText}>
                      <span className={styles.dropdownTriggerMain}>
                        <IconFolder size={14} aria-hidden="true" />
                        <span>{item.name}</span>
                      </span>
                      {item.rootPath && (
                        <span className={styles.hostOptionPath} title={item.rootPath}>{item.rootPath}</span>
                      )}
                    </span>
                    {active && <IconCheck size={14} aria-hidden="true" />}
                  </button>
                );
              })}
              <div className={styles.menuDivider} />
              <button
                type="button"
                className={styles.dropdownOption}
                onClick={() => {
                  setOpenMenu(null);
                  onOpenCreateProject();
                }}
              >
                <span className={styles.dropdownTriggerMain}>
                  <IconFolderPlus size={14} aria-hidden="true" />
                  <span>{isZh ? "添加新项目" : "Add new project"}</span>
                </span>
                <IconChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={dialogStyles.section}>
        <div className={dialogStyles.sectionHeader}>
          <span className={dialogStyles.label}>{isZh ? "运行于" : "Run on"}</span>
        </div>
        <div className={styles.dropdownWrap}>
          <button
            type="button"
            className={styles.dropdownTrigger}
            disabled={disabled}
            aria-expanded={openMenu === "host"}
            aria-label={isZh ? "运行于" : "Run on"}
            onClick={() => setOpenMenu((prev) => (prev === "host" ? null : "host"))}
          >
            <span className={styles.dropdownTriggerMain}>
              {activeHost?.kind === "lfaa-server" ? (
                <IconCloud size={15} aria-hidden="true" />
              ) : activeHost?.kind === "ssh" ? (
                <IconServer2 size={15} aria-hidden="true" />
              ) : (
                <IconDeviceDesktop size={15} aria-hidden="true" />
              )}
              <span>{activeHost ? activeHost.name : (isZh ? "本地 Windows" : "Local Windows")}</span>
            </span>
            <IconChevronDown size={14} aria-hidden="true" />
          </button>
          {openMenu === "host" && (
            <div className={styles.dropdownMenu} role="listbox" aria-label={isZh ? "运行主机" : "Execution host"}>
              <button
                type="button"
                role="option"
                aria-selected={selectedHostId === "local"}
                className={`${styles.dropdownOption} ${selectedHostId === "local" ? styles.dropdownOptionActive : ""}`}
                onClick={() => {
                  onSelectHost("local");
                  setOpenMenu(null);
                }}
              >
                <span className={styles.hostOptionText}>
                  <span className={styles.dropdownTriggerMain}>
                    <IconDeviceDesktop size={14} aria-hidden="true" />
                    <span>{isZh ? "本地 Windows" : "Local Windows"}</span>
                  </span>
                  {selectedProject.rootPath && (
                    <span className={styles.hostOptionPath} title={selectedProject.rootPath}>{selectedProject.rootPath}</span>
                  )}
                </span>
                {selectedHostId === "local" && <IconCheck size={14} aria-hidden="true" />}
              </button>

              {hosts.map((host) => {
                const active = selectedHostId === host.id;
                const sub = host.kind === "ssh"
                  ? `${host.sshTarget ?? ""}${host.remoteRepoPath ? ` · ${host.remoteRepoPath}` : ""}`
                  : (host.serverUrl ?? "");
                return (
                  <div
                    key={host.id}
                    className={`${styles.dropdownOption} ${active ? styles.dropdownOptionActive : ""}`}
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onSelectHost(host.id);
                      setOpenMenu(null);
                    }}
                  >
                    <span className={styles.hostOptionText}>
                      <span className={styles.dropdownTriggerMain}>
                        {host.kind === "lfaa-server" ? <IconCloud size={14} aria-hidden="true" /> : <IconServer2 size={14} aria-hidden="true" />}
                        <span>{host.name}</span>
                      </span>
                      {sub && <span className={styles.hostOptionPath} title={sub}>{sub}</span>}
                    </span>
                    <button
                      type="button"
                      className={styles.hostDeleteBtn}
                      aria-label={isZh ? `删除 ${host.name}` : `Delete ${host.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteHost(host.id);
                      }}
                    >
                      <IconTrash size={13} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              <div className={styles.menuDivider} />

              <div
                className={styles.submenuWrap}
                onMouseEnter={openAddSubmenu}
                onMouseLeave={scheduleCloseSubmenu}
              >
                <button
                  ref={addTriggerRef}
                  type="button"
                  className={styles.dropdownOption}
                  aria-expanded={Boolean(addSubRect)}
                  onClick={() => (addSubRect ? setAddSubRect(null) : openAddSubmenu())}
                >
                  <span className={styles.dropdownTriggerMain}>
                    <IconPlus size={14} aria-hidden="true" />
                    <span>{isZh ? "添加主机" : "Add host"}</span>
                  </span>
                  <IconChevronRight size={14} aria-hidden="true" />
                </button>

                {addSubRect && typeof document !== "undefined" && createPortal(
                  <div
                    ref={submenuRef}
                    className={styles.submenuPanel}
                    style={{ top: `${addSubRect.top}px`, left: `${addSubRect.left}px` }}
                    role="menu"
                    aria-label={isZh ? "添加主机方式" : "Add host type"}
                    onMouseEnter={clearSubTimer}
                    onMouseLeave={scheduleCloseSubmenu}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.submenuItem}
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenAddHost("ssh");
                      }}
                    >
                      <IconServer2 size={16} aria-hidden="true" />
                      <span className={styles.submenuText}>
                        <span className={styles.submenuTitle}>{isZh ? "添加 SSH 主机" : "Add SSH host"}</span>
                        <span className={styles.submenuDesc}>{isZh ? "通过 SSH 连接" : "Connect via SSH"}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.submenuItem}
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenAddHost("lfaa-server");
                      }}
                    >
                      <IconCloud size={16} aria-hidden="true" />
                      <span className={styles.submenuText}>
                        <span className={styles.submenuTitle}>{isZh ? "添加远程 LFAA 服务器" : "Add remote LFAA server"}</span>
                        <span className={styles.submenuDesc}>{isZh ? "另一台电脑上的 LFAA" : "LFAA on another machine"}</span>
                      </span>
                    </button>
                  </div>,
                  document.body,
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
