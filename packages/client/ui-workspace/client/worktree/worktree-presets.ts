// 创建工作树高级配置（每项目设置脚本与部分检出预设）的本地持久化。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeAdvancedPanel.tsx；运行环境：浏览器。

export interface WorktreeSetupPrefs {
  setupCommand: string;
  runSetup: boolean;
  waitForSetup: boolean;
}

export interface SparseCheckoutPreset {
  id: string;
  name: string;
  paths: string[];
}

interface ProjectWorktreePresets {
  setup: WorktreeSetupPrefs;
  sparsePresets: SparseCheckoutPreset[];
}

const STORAGE_KEY = "lfaa:worktree-presets:v1";

const DEFAULT_SETUP: WorktreeSetupPrefs = {
  setupCommand: "",
  runSetup: false,
  waitForSetup: false,
};

function readAll(): Record<string, ProjectWorktreePresets> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<ProjectWorktreePresets>>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, ProjectWorktreePresets> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || typeof v !== "object") continue;
      out[k] = {
        setup: {
          setupCommand: typeof v.setup?.setupCommand === "string" ? v.setup.setupCommand : "",
          runSetup: Boolean(v.setup?.runSetup),
          waitForSetup: Boolean(v.setup?.waitForSetup),
        },
        sparsePresets: Array.isArray(v.sparsePresets)
          ? v.sparsePresets.filter((p): p is SparseCheckoutPreset => Boolean(p && typeof p.id === "string" && typeof p.name === "string" && Array.isArray(p.paths)))
          : [],
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, ProjectWorktreePresets>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略存储配额限制
  }
}

export function readProjectWorktreePresets(projectId: string): ProjectWorktreePresets {
  const all = readAll();
  return all[projectId] ?? { setup: { ...DEFAULT_SETUP }, sparsePresets: [] };
}

export function saveProjectSetupPrefs(projectId: string, setup: WorktreeSetupPrefs): void {
  const all = readAll();
  const current = all[projectId] ?? { setup: { ...DEFAULT_SETUP }, sparsePresets: [] };
  all[projectId] = { ...current, setup };
  writeAll(all);
}

export function addSparseCheckoutPreset(projectId: string, name: string, rawPaths: string): SparseCheckoutPreset[] {
  const paths = rawPaths
    .split(/[\n,]+/u)
    .map((s) => s.trim().replace(/\\/gu, "/").replace(/^\/+|\/+$/gu, ""))
    .filter(Boolean);
  if (!name.trim() || paths.length === 0) return readProjectWorktreePresets(projectId).sparsePresets;
  const all = readAll();
  const current = all[projectId] ?? { setup: { ...DEFAULT_SETUP }, sparsePresets: [] };
  const next: SparseCheckoutPreset = {
    id: `sparse-${Date.now().toString(36)}`,
    name: name.trim(),
    paths,
  };
  const sparsePresets = [...current.sparsePresets, next];
  all[projectId] = { ...current, sparsePresets };
  writeAll(all);
  return sparsePresets;
}

export function removeSparseCheckoutPreset(projectId: string, presetId: string): SparseCheckoutPreset[] {
  const all = readAll();
  const current = all[projectId] ?? { setup: { ...DEFAULT_SETUP }, sparsePresets: [] };
  const sparsePresets = current.sparsePresets.filter((p) => p.id !== presetId);
  all[projectId] = { ...current, sparsePresets };
  writeAll(all);
  return sparsePresets;
}
