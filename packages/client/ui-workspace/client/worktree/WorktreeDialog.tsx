// 新建工作树会话弹窗：填写分支与可选起点，创建同级工作树后直接打开绑定的新会话。
import { useEffect, useState, type FormEvent } from "react";
import { IconGitBranch } from "@tabler/icons-react";
import type { WorkbenchProjectItem } from "@lfaa/ui-layout";
import { ModalDialog } from "@lfaa/ui-primitives/client";
import type { LocalProjectStore } from "../store/local-project-store";
import type { WorkspaceLocaleMessages } from "../locales";
import type { ProjectRepositoryInfo, ProjectWorktreeItem } from "../shared/worktree-types";
import styles from "./WorktreeDialog.module.css";

/** 生成默认分支名：日期 + 4 位随机，避免同一天多次创建冲突。 */
function defaultBranch(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const suffix = Math.random().toString(36).slice(2, 6);
  return `lfaa/${stamp}-${suffix}`;
}

export function WorktreeDialog({
  locale,
  project,
  store,
  onClose,
  onCreated,
}: {
  locale: WorkspaceLocaleMessages;
  project: WorkbenchProjectItem;
  store: LocalProjectStore;
  onClose: () => void;
  onCreated: (worktree: ProjectWorktreeItem) => void;
}) {
  const [branch, setBranch] = useState(defaultBranch);
  const [from, setFrom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [repoInfo, setRepoInfo] = useState<ProjectRepositoryInfo | null>(null);
  const [loadingRepo, setLoadingRepo] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void store.getWorktreeRepository(project.id).then(
      (info) => { if (!cancelled) { setRepoInfo(info); setLoadingRepo(false); } },
      (err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : locale.worktreeLoadFailed);
          setLoadingRepo(false);
        }
      },
    );
    return () => { cancelled = true; };
  }, [project.id, store]);

  const selectedRef = from.trim();
  const selectedCommit = !selectedRef || selectedRef === "HEAD"
    ? repoInfo?.headCommit
    : repoInfo?.branches.find((item) => item.name === selectedRef)?.commit;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedBranch = branch.trim();
    if (!trimmedBranch) {
      setError(locale.worktreeBranchLabel);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await store.createWorktree(project.id, trimmedBranch, from, selectedCommit);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : locale.worktreeCreateFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open
      title={locale.worktreeDialogTitle}
      subtitle={project.name}
      closeLabel={locale.close}
      size="sm"
      onClose={() => { if (!busy) onClose(); }}
    >
        {repoInfo && (
          <p className={styles.baseInfo}>
            {locale.worktreeBasedOn} <code>{selectedRef || repoInfo.branch}</code>
            {selectedCommit && <> · <code>{selectedCommit.slice(0, 12)}</code></>}
          </p>
        )}
        {repoInfo && repoInfo.dirtyCount > 0 && (
          <p className={styles.dirtyWarning} role="status">
            {locale.worktreeDirtyWarning.replace("{count}", String(repoInfo.dirtyCount))}
          </p>
        )}

        <form onSubmit={(event) => { void handleSubmit(event); }}>
          <label className={styles.field}>
            <span className={styles.label}>{locale.worktreeBranchLabel}</span>
            <input
              autoFocus
              maxLength={120}
              value={branch}
              placeholder="lfaa/20261122-abcd"
              aria-label={locale.worktreeBranchLabel}
              disabled={busy}
              onChange={(event) => {
                setBranch(event.currentTarget.value);
                if (repoInfo) setError("");
              }}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>{locale.worktreeFromLabel}</span>
            <input
              value={from}
              list="lfaa-worktree-branches"
              placeholder={locale.worktreeFromPlaceholder}
              aria-label={locale.worktreeFromLabel}
              disabled={busy}
              onChange={(event) => {
                setFrom(event.currentTarget.value);
                if (repoInfo) setError("");
              }}
            />
          </label>
          <datalist id="lfaa-worktree-branches">
            {repoInfo?.branches.map((item) => <option key={item.name} value={item.name} />)}
          </datalist>

          <div className={styles.preview}>
            <IconGitBranch aria-hidden="true" />
            <div>
              <p>{locale.worktreeTargetLabel}</p>
              <small>{repoInfo?.targetDirectory || locale.worktreeTargetHint}</small>
            </div>
          </div>

          {error && <p className={styles.error} role="alert">{error}</p>}

          <footer className={styles.actions}>
            <button className={styles.cancel} type="button" disabled={busy} onClick={onClose}>
              {locale.cancel}
            </button>
            <button className={styles.submit} type="submit" disabled={busy || loadingRepo || !repoInfo || !branch.trim()}>
              {busy ? locale.creatingWorktree : locale.worktreeCreate}
            </button>
          </footer>
        </form>
    </ModalDialog>
  );
}
