// 工作区详情（自定义显示名称、关联评审/任务/GitHub 引用与 Markdown 备注）本地持久化与订阅通知。
// 关联：packages/ui/layout/client/navigation/WorkspaceDetailsModal.tsx；运行环境：浏览器。

export type WorkspaceRefSource = "smart" | "github";

export interface WorkspaceLinkedRef {
  id: string;
  source: WorkspaceRefSource;
  title: string;
  url?: string;
  sessionId?: string;
  addedAt: number;
}

export interface WorkspaceDetailsEntry {
  displayName: string;
  links: WorkspaceLinkedRef[];
  note: string;
  updatedAt: number;
}

export interface WorkspaceDetailsTarget {
  workspaceKey: string;
  projectId: string;
  projectName: string;
  branchLabel: string;
  path: string;
}

const STORAGE_KEY = "lfaa:workspace-details:v1";
const listeners = new Set<() => void>();

function emptyEntry(): WorkspaceDetailsEntry {
  return { displayName: "", links: [], note: "", updatedAt: 0 };
}

function readAll(): Record<string, WorkspaceDetailsEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const result: Record<string, WorkspaceDetailsEntry> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object") continue;
      const item = value as Partial<WorkspaceDetailsEntry>;
      result[key] = {
        displayName: typeof item.displayName === "string" ? item.displayName : "",
        links: Array.isArray(item.links) ? item.links.filter((r): r is WorkspaceLinkedRef => Boolean(r && typeof r === "object" && typeof r.title === "string")) : [],
        note: typeof item.note === "string" ? item.note : "",
        updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : 0,
      };
    }
    return result;
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, WorkspaceDetailsEntry>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // 忽略存储配额限制
  }
  for (const listener of listeners) listener();
}

export function readWorkspaceDetails(workspaceKey: string): WorkspaceDetailsEntry {
  const all = readAll();
  return all[workspaceKey] ?? emptyEntry();
}

export function saveWorkspaceDetails(
  workspaceKey: string,
  patch: Pick<WorkspaceDetailsEntry, "displayName" | "links" | "note">,
): WorkspaceDetailsEntry {
  const all = readAll();
  const entry: WorkspaceDetailsEntry = {
    displayName: patch.displayName.trim(),
    links: patch.links,
    note: patch.note,
    updatedAt: Date.now(),
  };
  if (!entry.displayName && entry.links.length === 0 && !entry.note.trim()) {
    delete all[workspaceKey];
  } else {
    all[workspaceKey] = entry;
  }
  writeAll(all);
  return entry;
}

export function subscribeWorkspaceDetails(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 将用户输入的链接、GitHub #编号或任务标题规整为可展示的关联引用条目。 */
export function buildLinkedRefFromInput(raw: string, source: WorkspaceRefSource): WorkspaceLinkedRef | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const id = `ref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const isUrl = /^https?:\/\/\S+$/iu.test(trimmed);
  if (isUrl) {
    const ghMatch = /^https?:\/\/github\.com\/([^/]+\/[^/]+)\/(pull|issues)\/(\d+)/iu.exec(trimmed);
    const title = ghMatch
      ? `${ghMatch[1]}#${ghMatch[3]}`
      : trimmed.replace(/^https?:\/\//iu, "").slice(0, 64);
    return {
      id,
      source: ghMatch ? "github" : source,
      title,
      url: trimmed,
      addedAt: Date.now(),
    };
  }
  if (source === "github" && /^#?\d+$/u.test(trimmed)) {
    const num = trimmed.replace(/^#/u, "");
    return {
      id,
      source: "github",
      title: `GitHub #${num}`,
      addedAt: Date.now(),
    };
  }
  return {
    id,
    source,
    title: trimmed.slice(0, 80),
    addedAt: Date.now(),
  };
}
