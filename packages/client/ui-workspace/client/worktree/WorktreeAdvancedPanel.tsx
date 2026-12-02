// 创建工作树弹窗的「高级」折叠区：分支名称、父工作树、备注、本地设置脚本与 Git 部分检出（sparse-checkout）预设。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeDialog.tsx；运行环境：浏览器。
import { useState } from "react";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { UiSwitch } from "@lfaa/ui-primitives/client";
import type { ProjectWorktreeItem } from "../shared/worktree-types";
import type { SparseCheckoutPreset, WorktreeSetupPrefs } from "./worktree-presets";
import styles from "./WorktreeDialog.module.css";

export function WorktreeAdvancedPanel({
  isZh,
  projectName,
  mainBranch,
  derivedBranch,
  customBranch,
  parentWorktreeId,
  existingWorktrees,
  note,
  setupPrefs,
  sparsePresets,
  selectedSparseId,
  busy,
  onCustomBranchChange,
  onParentWorktreeChange,
  onNoteChange,
  onSetupPrefsChange,
  onSelectSparseId,
  onAddSparsePreset,
  onRemoveSparsePreset,
}: {
  isZh: boolean;
  projectName: string;
  mainBranch: string;
  derivedBranch: string;
  customBranch: string;
  parentWorktreeId: string;
  existingWorktrees: ProjectWorktreeItem[];
  note: string;
  setupPrefs: WorktreeSetupPrefs;
  sparsePresets: SparseCheckoutPreset[];
  selectedSparseId: string;
  busy: boolean;
  onCustomBranchChange: (value: string) => void;
  onParentWorktreeChange: (value: string) => void;
  onNoteChange: (value: string) => void;
  onSetupPrefsChange: (next: WorktreeSetupPrefs) => void;
  onSelectSparseId: (id: string) => void;
  onAddSparsePreset: (name: string, paths: string) => void;
  onRemoveSparsePreset: (id: string) => void;
}) {
  const [addingPreset, setAddingPreset] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [presetPaths, setPresetPaths] = useState("");

  const handleSavePreset = () => {
    if (!presetName.trim() || !presetPaths.trim()) return;
    onAddSparsePreset(presetName, presetPaths);
    setPresetName("");
    setPresetPaths("");
    setAddingPreset(false);
  };

  return (
    <div className={styles.advancedPanel}>
      <div className={styles.section}>
        <span className={styles.label}>{isZh ? "分支名称" : "Branch name"}</span>
        <input
          type="text"
          className={styles.input}
          value={customBranch}
          placeholder={derivedBranch}
          disabled={busy}
          onChange={(e) => onCustomBranchChange(e.target.value)}
        />
      </div>

      <div className={styles.section}>
        <span className={styles.label}>{isZh ? "父工作树" : "Parent worktree"}</span>
        <div className={styles.selectBox}>
          <select
            className={styles.nativeSelect}
            value={parentWorktreeId}
            disabled={busy}
            aria-label={isZh ? "父工作树" : "Parent worktree"}
            onChange={(e) => onParentWorktreeChange(e.target.value)}
          >
            <option value="">{isZh ? "无父工作树" : "No parent worktree"}</option>
            <option value="main">{`${projectName} · ${mainBranch}`}</option>
            {existingWorktrees.map((wt) => (
              <option key={wt.id} value={wt.id}>{`${projectName} · ${wt.branch}`}</option>
            ))}
          </select>
        </div>
        <span className={styles.mutedText}>
          {isZh ? "在侧边栏中将此工作区嵌套到另一个工作树下，不会更改基础分支" : "Nests under another worktree in sidebar without changing base branch"}
        </span>
      </div>

      <div className={styles.section}>
        <span className={styles.label}>{isZh ? "备注" : "Notes"}</span>
        <input
          type="text"
          className={styles.input}
          value={note}
          placeholder={isZh ? "写备注" : "Add a note"}
          disabled={busy}
          onChange={(e) => onNoteChange(e.target.value)}
        />
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.label}>{isZh ? "设置脚本" : "Setup script"}</span>
          <span className={styles.mutedText}>{isZh ? "本地设置" : "Local setting"}</span>
        </div>
        <input
          type="text"
          className={styles.input}
          value={setupPrefs.setupCommand}
          placeholder="pnpm install"
          disabled={busy}
          onChange={(e) => onSetupPrefsChange({ ...setupPrefs, setupCommand: e.target.value })}
        />
        <div className={styles.sectionHeader}>
          <span className={styles.mutedText}>{isZh ? "运行设置命令" : "Run setup command"}</span>
          <UiSwitch
            checked={setupPrefs.runSetup}
            aria-label={isZh ? "运行设置命令" : "Run setup command"}
            onCheckedChange={(checked) => onSetupPrefsChange({ ...setupPrefs, runSetup: checked })}
          />
        </div>
        <div className={styles.sectionHeader}>
          <span className={styles.mutedText}>{isZh ? "等待设置完成后再启动代理" : "Wait for setup before starting agent"}</span>
          <UiSwitch
            checked={setupPrefs.waitForSetup}
            aria-label={isZh ? "等待设置完成后再启动代理" : "Wait for setup before starting agent"}
            onCheckedChange={(checked) => onSetupPrefsChange({ ...setupPrefs, waitForSetup: checked })}
          />
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <span className={styles.label}>{isZh ? "部分检出" : "Sparse checkout"}</span>
          <button
            type="button"
            className={styles.advancedToggle}
            onClick={() => setAddingPreset((prev) => !prev)}
          >
            <IconPlus size={13} aria-hidden="true" />
            <span>{isZh ? "新预设" : "New preset"}</span>
          </button>
        </div>
        <div className={styles.selectBox}>
          <select
            className={styles.nativeSelect}
            value={selectedSparseId}
            disabled={busy}
            aria-label={isZh ? "部分检出" : "Sparse checkout"}
            onChange={(e) => onSelectSparseId(e.target.value)}
          >
            <option value="">{isZh ? "完整检出（仓库中的所有文件）" : "Full checkout (all repository files)"}</option>
            {sparsePresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {`${preset.name} (${preset.paths.join(", ")})`}
              </option>
            ))}
          </select>
          {selectedSparseId && (
            <button
              type="button"
              className={styles.advancedToggle}
              aria-label={isZh ? "删除当前预设" : "Delete preset"}
              onClick={() => onRemoveSparsePreset(selectedSparseId)}
            >
              <IconTrash size={13} aria-hidden="true" />
            </button>
          )}
        </div>

        {addingPreset && (
          <div className={styles.advancedPanel}>
            <input
              type="text"
              className={styles.input}
              placeholder={isZh ? "预设名称（如：仅前端）" : "Preset name (e.g. Frontend only)"}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
            />
            <input
              type="text"
              className={styles.input}
              placeholder={isZh ? "目录路径，逗号分隔（如：packages/client/ui-chat, apps/web）" : "Paths separated by comma"}
              value={presetPaths}
              onChange={(e) => setPresetPaths(e.target.value)}
            />
            <button
              type="button"
              className={styles.submitBtn}
              disabled={!presetName.trim() || !presetPaths.trim()}
              onClick={handleSavePreset}
            >
              <span>{isZh ? "保存预设" : "Save preset"}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
