// 缓存 Host 返回的项目工作树，供左二侧栏订阅；不从会话记录猜测目录。
import type { WorkbenchSessionWorktree } from "@lfaa/ui-layout";
import type { ProjectWorktreeItem } from "../shared/worktree-types";

interface WorktreeSidebarSnapshot {
  status: "loading" | "ready" | "error";
  items: WorkbenchSessionWorktree[];
  mainBranch?: string;
  mainDirtyCount?: number;
}

type MainStatusResult = string | null | { branch: string | null; dirtyCount?: number };

const INITIAL: WorktreeSidebarSnapshot = { status: "loading", items: [] };

/** 管理按项目加载、重试与过期请求，避免旧请求覆盖最新工作树快照。 */
export class WorktreeSidebarStore {
  private readonly snapshots = new Map<string, WorktreeSidebarSnapshot>();
  private readonly generations = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private disposed = false;

  constructor(
    private readonly list: (projectId: string) => Promise<ProjectWorktreeItem[]>,
    private readonly getMainStatus: (projectId: string) => Promise<MainStatusResult> = async () => null,
  ) {}

  get = (projectId: string): WorktreeSidebarSnapshot => this.snapshots.get(projectId) ?? INITIAL;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private emit(): void {
    if (!this.disposed) for (const listener of this.listeners) listener();
  }

  load = async (projectId: string): Promise<void> => {
    const generation = (this.generations.get(projectId) ?? 0) + 1;
    this.generations.set(projectId, generation);
    this.snapshots.set(projectId, { ...this.get(projectId), status: "loading" });
    this.emit();
    // 分支与列表独立完成；较慢或失败的分支读取不阻塞列表展示。
    void this.getMainStatus(projectId).catch(() => null).then((result) => {
      if (this.disposed || this.generations.get(projectId) !== generation) return;
      const snapshot = this.get(projectId);
      const mainBranch = typeof result === "string" ? result : result?.branch ?? null;
      const mainDirtyCount = typeof result === "object" && result !== null && typeof result.dirtyCount === "number" && result.dirtyCount > 0
        ? result.dirtyCount
        : undefined;
      this.snapshots.set(projectId, {
        status: snapshot.status,
        items: snapshot.items,
        ...(mainBranch ? { mainBranch } : {}),
        ...(mainDirtyCount !== undefined ? { mainDirtyCount } : {}),
      });
      this.emit();
    });
    try {
      const items = await this.list(projectId);
      if (this.disposed || this.generations.get(projectId) !== generation) return;
      this.snapshots.set(projectId, { ...this.get(projectId), status: "ready", items });
    } catch {
      if (this.disposed || this.generations.get(projectId) !== generation) return;
      this.snapshots.set(projectId, { ...this.get(projectId), status: "error" });
    }
    this.emit();
  };

  /** 创建、删除等操作后刷新已请求过的项目，不触发未展开项目的网络请求。 */
  refreshLoaded = (): void => {
    for (const projectId of this.snapshots.keys()) void this.load(projectId);
  };

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
    this.snapshots.clear();
    this.generations.clear();
  }
}
