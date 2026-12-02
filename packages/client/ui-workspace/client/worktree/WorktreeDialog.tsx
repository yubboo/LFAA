// 创建工作树弹窗：对标 Orca 结构，支持项目切换、4 种创建来源、代理选择、高级配置（分支/父工作树/备注）与连续创建。
// 关联：packages/client/ui-workspace/client/project/ProjectOverlays.tsx；运行环境：浏览器。
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import type { WorkbenchProjectItem } from "@lfaa/ui-layout";
import { buildLinkedRefFromInput, saveWorkspaceDetails } from "@lfaa/ui-layout/client";
import { ModalDialog, UiSwitch } from "@lfaa/ui-primitives/client";
import type { LocalProjectStore } from "../store/local-project-store";
import type { WorkspaceLocaleMessages } from "../locales";
import type { ProjectRepositoryInfo, ProjectWorktreeItem } from "../shared/worktree-types";
import { ProjectDialog } from "../project/ProjectDialog";
import { AddHostModal, type RemoteHostKind, type RemoteHostPublic } from "./AddHostModal";
import { WorktreeAdvancedPanel } from "./WorktreeAdvancedPanel";
import { WorktreeAgentPicker, type WorktreeAgentSelection } from "./WorktreeAgentPicker";
import { WorktreeHeaderSelectors } from "./WorktreeHeaderSelectors";
import { WorktreeSourcePicker, type WorktreeSourceTab } from "./WorktreeSourcePicker";
import {
  addSparseCheckoutPreset,
  readProjectWorktreePresets,
  removeSparseCheckoutPreset,
  saveProjectSetupPrefs,
  type SparseCheckoutPreset,
  type WorktreeSetupPrefs,
} from "./worktree-presets";
import styles from "./WorktreeDialog.module.css";

function defaultBranch(): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const suffix = Math.random().toString(36).slice(2, 6);
  return `lfaa/${stamp}-${suffix}`;
}

function slugifyBranch(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const ghMatch = /github\.com\/[^/]+\/[^/]+\/(?:pull|issues)\/(\d+)/iu.exec(trimmed);
  if (ghMatch?.[1]) return `gh-${ghMatch[1]}`;
  if (/^#\d+$/u.test(trimmed)) return `issue-${trimmed.slice(1)}`;
  const cleaned = trimmed
    .toLowerCase()
    .replace(/^https?:\/\//iu, "")
    .replace(/[^a-z0-9/_-]+/gu, "-")
    .replace(/-+/gu, "-")
    .replace(/^[-/]+|[-/]+$/gu, "")
    .slice(0, 48);
  return cleaned || "";
}

export function WorktreeDialog({
  locale,
  project,
  projects,
  store,
  onClose,
  onCreated,
}: {
  locale: WorkspaceLocaleMessages;
  project: WorkbenchProjectItem;
  projects?: WorkbenchProjectItem[];
  store: LocalProjectStore;
  onClose: () => void;
  onCreated: (targetProject: WorkbenchProjectItem, worktree: ProjectWorktreeItem) => void;
}) {
  const isZh = locale.close === "关闭";
  const [addedProjects, setAddedProjects] = useState<WorkbenchProjectItem[]>([]);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const gitProjects = useMemo(() => {
    const merged = [...(projects ?? [project]), ...addedProjects];
    const seen = new Set<string>();
    const list = merged.filter((item) => {
      if (seen.has(item.id) || item.kind === "canvas" || !item.rootPath) return false;
      seen.add(item.id);
      return true;
    });
    return list.some((item) => item.id === project.id) ? list : [project, ...list];
  }, [addedProjects, project, projects]);

  const [projectId, setProjectId] = useState(project.id);
  const selectedProject = gitProjects.find((item) => item.id === projectId) ?? project;
  const [hosts, setHosts] = useState<RemoteHostPublic[]>([]);
  const [selectedHostId, setSelectedHostId] = useState("local");
  const [addHostKind, setAddHostKind] = useState<RemoteHostKind | null>(null);
  const [remoteNotice, setRemoteNotice] = useState("");
  const [sourceTab, setSourceTab] = useState<WorktreeSourceTab>("smart");
  const [sourceInput, setSourceInput] = useState("");
  const [baseBranch, setBaseBranch] = useState("");
  const [customBranch, setCustomBranch] = useState("");
  const [agentSelection, setAgentSelection] = useState<WorktreeAgentSelection>({
    agentId: "xiaoyu",
    openMode: "chat",
    modelId: null,
    reasoningEffort: null,
    serviceTier: null,
  });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [parentWorktreeId, setParentWorktreeId] = useState("");
  const [note, setNote] = useState("");
  const [setupPrefs, setSetupPrefs] = useState<WorktreeSetupPrefs>(() => readProjectWorktreePresets(project.id).setup);
  const [sparsePresets, setSparsePresets] = useState<SparseCheckoutPreset[]>(() => readProjectWorktreePresets(project.id).sparsePresets);
  const [selectedSparseId, setSelectedSparseId] = useState("");
  const [createMore, setCreateMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [repoInfo, setRepoInfo] = useState<ProjectRepositoryInfo | null>(null);
  const [existingWorktrees, setExistingWorktrees] = useState<ProjectWorktreeItem[]>([]);
  const [loadingRepo, setLoadingRepo] = useState(true);

  useEffect(() => {
    let alive = true;
    void fetch("/api/hosts")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { hosts?: RemoteHostPublic[] } | null) => {
        if (alive && Array.isArray(data?.hosts)) setHosts(data.hosts);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingRepo(true);
    setError("");
    setBaseBranch("");
    setExistingWorktrees([]);
    const stored = readProjectWorktreePresets(selectedProject.id);
    setSetupPrefs(stored.setup);
    setSparsePresets(stored.sparsePresets);
    setSelectedSparseId("");
    void store.getWorktreeRepository(selectedProject.id).then(
      (info) => { if (!cancelled) { setRepoInfo(info); setLoadingRepo(false); } },
      (err: unknown) => {
        if (!cancelled) {
          setRepoInfo(null);
          setError(err instanceof Error ? err.message : locale.worktreeLoadFailed);
          setLoadingRepo(false);
        }
      },
    );
    void store.listWorktrees(selectedProject.id)
      .then((list) => { if (!cancelled) setExistingWorktrees(list); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [locale.worktreeLoadFailed, selectedProject.id, store]);

  const derivedBranch = customBranch.trim() || slugifyBranch(sourceInput) || defaultBranch();
  const selectedRef = baseBranch.trim();
  const selectedCommit = !selectedRef || selectedRef === "HEAD"
    ? repoInfo?.headCommit
    : repoInfo?.branches.find((item) => item.name === selectedRef)?.commit;

  const submitCreate = async () => {
    if (busy || (selectedHostId === "local" && (loadingRepo || !repoInfo))) return;
    setBusy(true);
    setError("");
    setRemoteNotice("");
    try {
      const finalBranch = customBranch.trim() || slugifyBranch(sourceInput) || defaultBranch();
      if (selectedHostId !== "local") {
        const res = await fetch(`/api/hosts/${encodeURIComponent(selectedHostId)}/worktrees`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: selectedProject.id,
            branch: finalBranch,
            ...(selectedRef ? { from: selectedRef } : {}),
          }),
        });
        const json = (await res.json().catch(() => null)) as { remoteWorktree?: { hostName: string; branch: string; path: string }; error?: string } | null;
        if (!res.ok || !json?.remoteWorktree) {
          throw new Error(json?.error ?? `远程创建工作树失败（HTTP ${res.status}）`);
        }
        setRemoteNotice(isZh
          ? `已在 ${json.remoteWorktree.hostName} 创建工作树：${json.remoteWorktree.branch}（${json.remoteWorktree.path}）`
          : `Created remote worktree on ${json.remoteWorktree.hostName}: ${json.remoteWorktree.branch}`);
        if (!createMore) onClose();
        return;
      }
      const sparsePreset = sparsePresets.find((p) => p.id === selectedSparseId);
      const created = await store.createWorktree(selectedProject.id, finalBranch, selectedRef, selectedCommit, {
        ...(sparsePreset ? { sparsePaths: sparsePreset.paths } : {}),
        ...(setupPrefs.runSetup && setupPrefs.setupCommand.trim()
          ? { setupCommand: setupPrefs.setupCommand.trim(), waitForSetup: setupPrefs.waitForSetup }
          : {}),
      });
      if (agentSelection.agentId.startsWith("cli:")) {
        const cliId = agentSelection.agentId.slice(4);
        await fetch(`/api/cli-agents/${encodeURIComponent(cliId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            openMode: agentSelection.openMode,
            ...(agentSelection.modelId ? { selectedModel: agentSelection.modelId } : {}),
            selectedReasoningEffort: agentSelection.reasoningEffort,
            selectedServiceTier: agentSelection.serviceTier,
          }),
        }).catch(() => undefined);
      }
      const workspaceKey = `project:${selectedProject.id}:wt:${created.id}`;
      const displayName = sourceTab === "name" ? sourceInput.trim() : "";
      const ref = (sourceTab === "smart" || sourceTab === "github") && sourceInput.trim()
        ? buildLinkedRefFromInput(sourceInput, sourceTab === "github" ? "github" : "smart")
        : null;
      if (displayName || ref || note.trim()) {
        saveWorkspaceDetails(workspaceKey, {
          displayName,
          links: ref ? [ref] : [],
          note: note.trim(),
        });
      }
      onCreated(selectedProject, created);
      if (createMore) {
        setSourceInput("");
        setCustomBranch("");
        setNote("");
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : locale.worktreeCreateFailed);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitCreate();
  };

  return (
    <>
      <ModalDialog
        open
        title={isZh ? "创建工作树" : "Create worktree"}
        closeLabel={locale.close}
        size="md"
        onClose={() => {
          if (createProjectOpen) { setCreateProjectOpen(false); return; }
          if (addHostKind) { setAddHostKind(null); return; }
          if (!busy) onClose();
        }}
      >
      <form
        className={styles.form}
        onSubmit={handleSubmit}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submitCreate();
          }
        }}
      >
        <WorktreeHeaderSelectors
          isZh={isZh}
          projects={gitProjects}
          selectedProject={selectedProject}
          hosts={hosts}
          selectedHostId={selectedHostId}
          disabled={busy}
          onSelectProject={setProjectId}
          onOpenCreateProject={() => setCreateProjectOpen(true)}
          onSelectHost={setSelectedHostId}
          onOpenAddHost={setAddHostKind}
          onDeleteHost={(hostId) => {
            void fetch(`/api/hosts/${encodeURIComponent(hostId)}`, { method: "DELETE" })
              .then((res) => (res.ok ? res.json() : null))
              .then((json: { hosts?: RemoteHostPublic[] } | null) => {
                if (json?.hosts) setHosts(json.hosts);
                if (selectedHostId === hostId) setSelectedHostId("local");
              })
              .catch(() => undefined);
          }}
        />

        <WorktreeSourcePicker
          isZh={isZh}
          repoInfo={repoInfo}
          baseBranch={baseBranch}
          sourceTab={sourceTab}
          sourceInput={sourceInput}
          disabled={busy}
          onBaseBranchChange={setBaseBranch}
          onSourceTabChange={setSourceTab}
          onSourceInputChange={setSourceInput}
          onPickBranch={(branchName) => {
            setBaseBranch(branchName);
            setSourceInput(branchName);
          }}
        />

        <WorktreeAgentPicker
          isZh={isZh}
          value={agentSelection}
          disabled={busy}
          onChange={setAgentSelection}
        />

        <button
          type="button"
          className={styles.advancedToggle}
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((prev) => !prev)}
        >
          <span>{isZh ? "高级" : "Advanced"}</span>
          {advancedOpen ? <IconChevronUp size={14} aria-hidden="true" /> : <IconChevronDown size={14} aria-hidden="true" />}
        </button>

        {advancedOpen && (
          <WorktreeAdvancedPanel
            isZh={isZh}
            projectName={selectedProject.name}
            mainBranch={repoInfo?.branch ?? "main"}
            derivedBranch={derivedBranch}
            customBranch={customBranch}
            parentWorktreeId={parentWorktreeId}
            existingWorktrees={existingWorktrees}
            note={note}
            setupPrefs={setupPrefs}
            sparsePresets={sparsePresets}
            selectedSparseId={selectedSparseId}
            busy={busy}
            onCustomBranchChange={setCustomBranch}
            onParentWorktreeChange={setParentWorktreeId}
            onNoteChange={setNote}
            onSetupPrefsChange={(next) => {
              setSetupPrefs(next);
              saveProjectSetupPrefs(selectedProject.id, next);
            }}
            onSelectSparseId={setSelectedSparseId}
            onAddSparsePreset={(name, paths) => {
              const next = addSparseCheckoutPreset(selectedProject.id, name, paths);
              setSparsePresets(next);
              const last = next[next.length - 1];
              if (last) setSelectedSparseId(last.id);
            }}
            onRemoveSparsePreset={(presetId) => {
              setSparsePresets(removeSparseCheckoutPreset(selectedProject.id, presetId));
              if (selectedSparseId === presetId) setSelectedSparseId("");
            }}
          />
        )}

        {repoInfo && repoInfo.dirtyCount > 0 && (
          <p className={styles.dirtyWarning} role="status">
            {locale.worktreeDirtyWarning.replace("{count}", String(repoInfo.dirtyCount))}
          </p>
        )}

        {remoteNotice && <p className={styles.mutedText} role="status">{remoteNotice}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}

        <footer className={styles.footer}>
          <label className={styles.createMore}>
            <UiSwitch
              checked={createMore}
              aria-label={isZh ? "创建更多" : "Create more"}
              onCheckedChange={setCreateMore}
            />
            <span>{isZh ? "创建更多" : "Create more"}</span>
          </label>

          <button className={styles.submitBtn} type="submit" disabled={busy || (selectedHostId === "local" && (loadingRepo || !repoInfo))}>
            <span>{busy ? locale.creatingWorktree : (isZh ? "创建" : "Create")}</span>
            {!busy && <span className={styles.kbdHint}>Ctrl ↵</span>}
          </button>
        </footer>
      </form>
      </ModalDialog>

      {addHostKind && (
        <AddHostModal
          kind={addHostKind}
          isZh={isZh}
          onClose={() => setAddHostKind(null)}
          onAdded={(host, nextHosts) => {
            setHosts(nextHosts);
            setSelectedHostId(host.id);
          }}
        />
      )}

      {createProjectOpen && (
        <ProjectDialog
          locale={locale}
          store={store}
          onClose={() => setCreateProjectOpen(false)}
          onCreated={(created) => {
            setAddedProjects((prev) => [...prev, created]);
            setProjectId(created.id);
            setCreateProjectOpen(false);
          }}
        />
      )}
    </>
  );
}
