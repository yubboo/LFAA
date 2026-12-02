// 创建工作树弹窗的「创建来源」分区：支持基础分支选择与 智能 / GitHub / 分支 / 名称 4 种来源切换。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeDialog.tsx；运行环境：浏览器。
import { useMemo } from "react";
import { IconBrandGithub, IconGitBranch, IconSearch, IconSparkles } from "@tabler/icons-react";
import type { ProjectRepositoryInfo } from "../shared/worktree-types";
import styles from "./WorktreeDialog.module.css";

export type WorktreeSourceTab = "smart" | "github" | "branch" | "name";

export function WorktreeSourcePicker({
  isZh,
  repoInfo,
  baseBranch,
  sourceTab,
  sourceInput,
  disabled,
  onBaseBranchChange,
  onSourceTabChange,
  onSourceInputChange,
  onPickBranch,
}: {
  isZh: boolean;
  repoInfo: ProjectRepositoryInfo | null;
  baseBranch: string;
  sourceTab: WorktreeSourceTab;
  sourceInput: string;
  disabled: boolean;
  onBaseBranchChange: (value: string) => void;
  onSourceTabChange: (tab: WorktreeSourceTab) => void;
  onSourceInputChange: (value: string) => void;
  onPickBranch: (branchName: string) => void;
}) {
  const branches = repoInfo?.branches ?? [];
  const filteredBranches = useMemo(() => {
    const q = sourceInput.trim().toLowerCase();
    if (!q) return branches.slice(0, 8);
    return branches.filter((b) => b.name.toLowerCase().includes(q)).slice(0, 8);
  }, [branches, sourceInput]);

  const placeholder =
    sourceTab === "github"
      ? (isZh ? "输入 GitHub PR / 议题链接或 #编号" : "Paste GitHub PR/Issue URL or #number")
      : sourceTab === "branch"
        ? (isZh ? "搜索分支" : "Search branches")
        : sourceTab === "name"
          ? (isZh ? "工作区名称" : "Workspace name")
          : (isZh ? "输入名称、#1234、分支、GitHub、GitLab 或 Jira URL" : "Enter name, #1234, branch, GitHub, GitLab or Jira URL");

  return (
    <div className={styles.section}>
      <div className={styles.sectionHeader}>
        <span className={styles.label}>
          {isZh ? "创建来源" : "Create from"}
          <span className={styles.optionalTag}>{isZh ? " [可选]" : " [optional]"}</span>
        </span>
        <label className={styles.baseBranchWrap} aria-label={isZh ? "基础分支" : "Base branch"}>
          <IconGitBranch size={13} aria-hidden="true" />
          <select
            className={styles.baseBranchSelect}
            value={baseBranch}
            disabled={disabled || !repoInfo}
            onChange={(e) => onBaseBranchChange(e.target.value)}
          >
            {repoInfo && <option value="">{repoInfo.branch}</option>}
            {branches
              .filter((b) => b.name !== repoInfo?.branch)
              .map((b) => (
                <option key={b.name} value={b.name}>{b.name}</option>
              ))}
          </select>
        </label>
      </div>

      <div className={styles.tabBar} role="tablist" aria-label={isZh ? "创建来源类型" : "Source type"}>
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === "smart"}
          aria-label={isZh ? "智能" : "Smart"}
          title={isZh ? "智能" : "Smart"}
          className={`${styles.tabBtn} ${sourceTab === "smart" ? styles.tabBtnActive : ""}`}
          onClick={() => onSourceTabChange("smart")}
        >
          <IconSparkles size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === "github"}
          aria-label="GitHub"
          title="GitHub"
          className={`${styles.tabBtn} ${sourceTab === "github" ? styles.tabBtnActive : ""}`}
          onClick={() => onSourceTabChange("github")}
        >
          <IconBrandGithub size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === "branch"}
          aria-label={isZh ? "分支" : "Branch"}
          title={isZh ? "分支" : "Branch"}
          className={`${styles.tabBtn} ${sourceTab === "branch" ? styles.tabBtnActive : ""}`}
          onClick={() => onSourceTabChange("branch")}
        >
          <IconGitBranch size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sourceTab === "name"}
          aria-label={isZh ? "名称" : "Name"}
          title={isZh ? "名称" : "Name"}
          className={`${styles.tabBtn} ${sourceTab === "name" ? styles.tabBtnActive : ""}`}
          onClick={() => onSourceTabChange("name")}
        >
          <span className={styles.tabTextIcon}>Aa</span>
        </button>
      </div>

      <div className={styles.inputWrap}>
        {sourceTab === "name" ? (
          <span className={styles.inputPrefixText} aria-hidden="true">Aa</span>
        ) : (
          <IconSearch size={14} className={styles.inputPrefixIcon} aria-hidden="true" />
        )}
        <input
          type="text"
          className={`${styles.input} ${styles.inputWithPrefix}`}
          value={sourceInput}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(e) => onSourceInputChange(e.target.value)}
        />
      </div>

      {sourceTab === "branch" && filteredBranches.length > 0 && (
        <div className={styles.branchList} role="listbox" aria-label={isZh ? "候选分支" : "Branches"}>
          {filteredBranches.map((item) => {
            const active = baseBranch === item.name || (!baseBranch && item.name === repoInfo?.branch);
            return (
              <button
                key={item.name}
                type="button"
                role="option"
                aria-selected={active}
                className={`${styles.branchOption} ${active ? styles.branchOptionActive : ""}`}
                onClick={() => onPickBranch(item.name)}
              >
                <IconGitBranch size={13} aria-hidden="true" />
                <span>{item.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
