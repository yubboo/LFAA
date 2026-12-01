// 渲染左二工作树卡片右侧的行内管理图标（复制合并命令、删除工作树），复用项目行动作按钮视觉风格。
import { useState } from "react";
import { IconCheck, IconCopy, IconTrash } from "@tabler/icons-react";
import type { WorkbenchProjectItem, WorkbenchSessionWorktree } from "@lfaa/ui-layout";
import type { WorkspaceLocaleMessages } from "../locales";
import type { LocalProjectStore } from "../store/local-project-store";
import styles from "./WorktreeRowActions.module.css";

/** 为左二 linked worktree 卡片提供就地复制合并命令与受保护删除操作。 */
export function WorktreeRowActions({
  locale,
  project,
  worktree,
  store,
  onRemoved,
}: {
  locale: WorkspaceLocaleMessages;
  project: WorkbenchProjectItem;
  worktree: WorkbenchSessionWorktree;
  store: LocalProjectStore;
  onRemoved: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState(false);

  const handleCopyMerge = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const command = `git merge --no-ff ${worktree.branch}`;
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // 剪贴板不可用时静默降级。
    }
  };

  const handleRemove = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (removing) return;
    if (typeof window !== "undefined" && !window.confirm(`${locale.worktreeRemoveConfirm}\n\n${project.name} · ${worktree.branch}`)) {
      return;
    }
    setRemoving(true);
    try {
      await store.removeWorktree(worktree.id, false);
      onRemoved();
    } catch (error) {
      const msg = error instanceof Error ? error.message : locale.worktreeDeleteFailed;
      if (typeof window !== "undefined" && /未提交|dirty|modified/iu.test(msg)) {
        if (window.confirm(`${msg}\n\n是否强制删除该工作树？`)) {
          try {
            await store.removeWorktree(worktree.id, true);
            onRemoved();
          } catch (forceError) {
            window.alert(forceError instanceof Error ? forceError.message : locale.worktreeDeleteFailed);
          }
        }
      } else if (typeof window !== "undefined") {
        window.alert(msg);
      }
    } finally {
      setRemoving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={styles.actionBtn}
        aria-label={`${locale.worktreeCopyMerge}: ${worktree.branch}`}
        data-worktree-copy-merge={worktree.id}
        title={copied ? locale.worktreeCopied : locale.worktreeCopyMerge}
        onClick={(event) => void handleCopyMerge(event)}
      >
        {copied ? <IconCheck aria-hidden="true" /> : <IconCopy aria-hidden="true" />}
      </button>
      <button
        type="button"
        className={styles.actionBtn}
        aria-label={`${locale.worktreeRemove}: ${worktree.branch}`}
        data-worktree-remove={worktree.id}
        title={locale.worktreeRemove}
        disabled={removing}
        onClick={(event) => void handleRemove(event)}
      >
        <IconTrash aria-hidden="true" />
      </button>
    </>
  );
}
