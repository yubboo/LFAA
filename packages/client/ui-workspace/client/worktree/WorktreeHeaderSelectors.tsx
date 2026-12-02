// 创建工作树弹窗顶部双列自定义下拉选择器：项目（带快捷添加图标）与运行于（本地主机 + 远程 SSH/LFAA 主机 + 「+ 添加主机」二级菜单）。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeDialog.tsx；运行环境：浏览器。
import { useEffect, useRef, useState } from "react";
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
  onSelectHost: (hostId: string) => void;
  onOpenAddHost: (kind: RemoteHostKind) => void;
  onDeleteHost: (hostId: string) => void;
}) {
  const [openMenu, setOpenMenu] = useState<"project" | "host" | null>(null);
  const [addSubOpen, setAddSubOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) {
      setAddSubOpen(false);
      return;
    }
    const onDown = (event: MouseEvent) => {
      if (gridRef.current && !gridRef.current.contains(event.target as Node)) {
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
          <span className={dialogStyles.mutedText} title={selectedProject.rootPath ?? selectedProject.name}>
            <IconFolderPlus size={14} aria-hidden="true" />
          </span>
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
                    <span className={styles.dropdownTriggerMain}>
                      <IconFolder size={14} aria-hidden="true" />
                      <span>{item.name}</span>
                    </span>
                    {active && <IconCheck size={14} aria-hidden="true" />}
                  </button>
                );
              })}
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
                onMouseEnter={() => setAddSubOpen(true)}
                onMouseLeave={() => setAddSubOpen(false)}
              >
                <button
                  type="button"
                  className={styles.dropdownOption}
                  aria-expanded={addSubOpen}
                  onClick={() => setAddSubOpen((prev) => !prev)}
                >
                  <span className={styles.dropdownTriggerMain}>
                    <IconPlus size={14} aria-hidden="true" />
                    <span>{isZh ? "添加主机" : "Add host"}</span>
                  </span>
                  <IconChevronRight size={14} aria-hidden="true" />
                </button>

                {addSubOpen && (
                  <div className={styles.submenuPanel} role="menu" aria-label={isZh ? "添加主机方式" : "Add host type"}>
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
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
