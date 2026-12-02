// 工作区详情弹窗：支持自定义侧栏显示名称、关联工作（智能搜索/链接 + GitHub 引用）与 Markdown 备注。
// 关联：packages/ui/layout/client/navigation/NavigationGroups.tsx；运行环境：浏览器。
import { useEffect, useMemo, useState } from "react";
import { IconBrandGithub, IconCircleX, IconLink, IconSearch, IconSparkles, IconX } from "@tabler/icons-react";
import { ModalDialog } from "@lfaa/ui-primitives/client";
import type { WorkbenchChatSessionSummary } from "../../contract";
import {
  buildLinkedRefFromInput,
  readWorkspaceDetails,
  saveWorkspaceDetails,
  type WorkspaceDetailsTarget,
  type WorkspaceLinkedRef,
  type WorkspaceRefSource,
} from "./workspace-details-store";
import styles from "./WorkspaceDetailsModal.module.css";

export function WorkspaceDetailsModal({
  target,
  isZh,
  projectSessions,
  onClose,
  onSelectSession,
}: {
  target: WorkspaceDetailsTarget | null;
  isZh: boolean;
  projectSessions: readonly WorkbenchChatSessionSummary[];
  onClose: () => void;
  onSelectSession?: ((sessionId: string) => void) | undefined;
}) {
  const [displayName, setDisplayName] = useState("");
  const [source, setSource] = useState<WorkspaceRefSource>("smart");
  const [refQuery, setRefQuery] = useState("");
  const [links, setLinks] = useState<WorkspaceLinkedRef[]>([]);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!target) return;
    const saved = readWorkspaceDetails(target.workspaceKey);
    setDisplayName(saved.displayName || target.branchLabel);
    setLinks(saved.links);
    setNote(saved.note);
    setRefQuery("");
    setSource("smart");
  }, [target]);

  const matchingSessions = useMemo(() => {
    if (!target || source !== "smart") return [];
    const q = refQuery.trim().toLowerCase();
    if (!q || /^https?:\/\//iu.test(q)) return [];
    const linkedIds = new Set(links.map((item) => item.sessionId).filter(Boolean));
    return projectSessions
      .filter((s) => !s.archived && !s.draft && !linkedIds.has(s.id) && s.title.toLowerCase().includes(q))
      .slice(0, 4);
  }, [links, projectSessions, refQuery, source, target]);

  if (!target) return null;

  const handleAddFromInput = () => {
    const built = buildLinkedRefFromInput(refQuery, source);
    if (!built) return;
    setLinks((prev) => [...prev, built]);
    setRefQuery("");
  };

  const handleAddSessionRef = (session: WorkbenchChatSessionSummary) => {
    setLinks((prev) => [
      ...prev,
      {
        id: `session-${session.id}`,
        source: "smart",
        title: session.title,
        sessionId: session.id,
        addedAt: Date.now(),
      },
    ]);
    setRefQuery("");
  };

  const handleSave = () => {
    const normalizedName = displayName.trim();
    saveWorkspaceDetails(target.workspaceKey, {
      displayName: normalizedName === target.branchLabel ? "" : normalizedName,
      links,
      note,
    });
    onClose();
  };

  return (
    <ModalDialog
      open={Boolean(target)}
      title={isZh ? "工作区详情" : "Workspace details"}
      closeLabel={isZh ? "关闭" : "Close"}
      size="md"
      onClose={onClose}
    >
      <div className={styles.form}>
        <p className={styles.subtitle}>
          {isZh ? "为此工作区关联评审和任务，并记录备注" : "Link reviews and tasks to this workspace and keep notes"}
        </p>

        <div className={styles.section}>
          <label className={styles.label} htmlFor="lfaa-ws-display-name">
            {isZh ? "显示名称" : "Display name"}
          </label>
          <div className={styles.inputWrap}>
            <input
              id="lfaa-ws-display-name"
              type="text"
              className={styles.input}
              value={displayName}
              placeholder={target.branchLabel}
              onChange={(e) => setDisplayName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) handleSave();
              }}
            />
            {displayName && (
              <button
                type="button"
                className={styles.clearBtn}
                aria-label={isZh ? "清除显示名称" : "Clear display name"}
                onClick={() => setDisplayName("")}
              >
                <IconCircleX size={14} aria-hidden="true" />
              </button>
            )}
          </div>
          <p className={styles.hint}>
            {isZh ? "显示在侧边栏中，文件夹名称保持不变" : "Shown in the sidebar; folder name stays unchanged"}
          </p>
        </div>

        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <span className={styles.label}>{isZh ? "关联工作" : "Linked work"}</span>
            <span className={styles.metaText}>
              {isZh ? `已关联 ${links.length} 项` : `${links.length} linked`}
            </span>
          </div>
          <span className={styles.metaText}>{isZh ? "添加引用" : "Add reference"}</span>
          <div className={styles.tabBar} role="tablist" aria-label={isZh ? "引用来源" : "Reference source"}>
            <button
              type="button"
              role="tab"
              aria-selected={source === "smart"}
              aria-label={isZh ? "智能" : "Smart"}
              title={isZh ? "智能" : "Smart"}
              className={`${styles.tabBtn} ${source === "smart" ? styles.tabBtnActive : ""}`}
              onClick={() => setSource("smart")}
            >
              <IconSparkles size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={source === "github"}
              aria-label="GitHub"
              title="GitHub"
              className={`${styles.tabBtn} ${source === "github" ? styles.tabBtnActive : ""}`}
              onClick={() => setSource("github")}
            >
              <IconBrandGithub size={15} aria-hidden="true" />
            </button>
          </div>
          <div className={styles.inputWrap}>
            <IconSearch size={14} className={styles.searchIcon} aria-hidden="true" />
            <input
              type="text"
              className={`${styles.input} ${styles.searchInput}`}
              value={refQuery}
              placeholder={
                source === "github"
                  ? (isZh ? "粘贴 GitHub PR / Issue 链接，或输入 #编号后回车" : "Paste GitHub PR/Issue URL or #number")
                  : (isZh ? "搜索评审和任务，或粘贴链接" : "Search reviews and tasks, or paste a link")
              }
              onChange={(e) => setRefQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddFromInput();
                }
              }}
            />
          </div>

          {matchingSessions.length > 0 && (
            <div className={styles.suggestions}>
              {matchingSessions.map((session) => (
                <button
                  key={session.id}
                  type="button"
                  className={styles.suggestionItem}
                  onClick={() => handleAddSessionRef(session)}
                >
                  <span>{session.title}</span>
                  <span className={styles.metaText}>{isZh ? "关联" : "Link"}</span>
                </button>
              ))}
            </div>
          )}

          {links.length > 0 ? (
            <div className={styles.refList}>
              {links.map((item) => (
                <span key={item.id} className={styles.refChip}>
                  {item.source === "github" ? <IconBrandGithub size={13} aria-hidden="true" /> : <IconLink size={13} aria-hidden="true" />}
                  {item.url ? (
                    <a className={styles.refLink} href={item.url} target="_blank" rel="noopener noreferrer">
                      {item.title}
                    </a>
                  ) : item.sessionId && onSelectSession ? (
                    <button
                      type="button"
                      className={styles.refRemove}
                      onClick={() => { onSelectSession(item.sessionId!); onClose(); }}
                    >
                      <span className={styles.refLink}>{item.title}</span>
                    </button>
                  ) : (
                    <span className={styles.refLink}>{item.title}</span>
                  )}
                  <button
                    type="button"
                    className={styles.refRemove}
                    aria-label={isZh ? `移除 ${item.title}` : `Remove ${item.title}`}
                    onClick={() => setLinks((prev) => prev.filter((x) => x.id !== item.id))}
                  >
                    <IconX size={12} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <span className={styles.emptyRefHint}>
              <IconLink size={13} aria-hidden="true" />
              <span>{isZh ? "将此工作区的所有评审和任务集中管理" : "Keep all reviews and tasks for this workspace in one place"}</span>
            </span>
          )}
        </div>

        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <label className={styles.label} htmlFor="lfaa-ws-note">{isZh ? "备注" : "Notes"}</label>
            <span className={styles.metaText}>{isZh ? "可选 · Markdown" : "Optional · Markdown"}</span>
          </div>
          <textarea
            id="lfaa-ws-note"
            className={styles.textarea}
            placeholder={isZh ? "关于此工作区的注释..." : "Notes about this workspace..."}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleSave();
              }
            }}
          />
          <p className={styles.hint}>
            {isZh ? "支持 Markdown，按 Ctrl+Enter 保存，Shift+Enter 换行" : "Markdown supported · Ctrl+Enter to save · Shift+Enter for newline"}
          </p>
        </div>

        <div className={styles.footer}>
          <span className={styles.metaText}>{target.path || target.projectName}</span>
          <div className={styles.actions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              {isZh ? "取消" : "Cancel"}
            </button>
            <button type="button" className={styles.saveBtn} onClick={handleSave}>
              {isZh ? "保存" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
