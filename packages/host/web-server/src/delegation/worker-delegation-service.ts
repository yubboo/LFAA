// 持久多 Agent Worker 委派协调器：对标 Orca Orchestration Worker 与 codex-host 跨执行器子会话委派。
// 关联：packages/host/web-server/src/runtime.ts；运行环境：Node Host。
import { randomUUID } from "node:crypto";
import type { AgentService } from "@lfaa/agent";
import type { ChatSessionRecord, MemoryService, SessionWorktree } from "@lfaa/memory";
import type { CreateWorktreeInput, WorktreeStatus } from "@lfaa/worktree";

type DelegationStatus = NonNullable<ChatSessionRecord["delegationStatus"]>;

/** 最小工具注册端口，避免 web-server 为类型额外引入 @lfaa/tools 依赖。 */
interface WorkerToolRegistrar {
  registerTool(definition: {
    moduleName: string;
    name: string;
    title: string;
    description: string;
    permissionLevel: "read" | "write" | "exec";
    parameters: Record<string, unknown>;
    execute: (args: Record<string, unknown>, ctx: { sessionId: string }) => Promise<{ ok: boolean; output: string; summary: string }>;
  }): () => void;
}

/** 启动一个持久子会话 Worker 的输入契约。 */
export interface StartWorkerDelegationInput {
  parentSessionId: string;
  task: string;
  title?: string | undefined;
  /** 目标执行器（如 "cli:codex"、"cli:claude" 或自定义 agent id）；缺省使用内建默认执行器。 */
  agentId?: string | undefined;
  /** 可选幂等去重键：同一父会话重复提交同一 requestId 时返回既有委派记录。 */
  requestId?: string | undefined;
  /** 可选独立工作树分支名；需要并行写入隔离时由 Host 创建真实 Git worktree。 */
  worktreeBranch?: string | undefined;
  /** 创建工作树的起点本地 ref 或 commit；缺省由 Host 解析为 HEAD。 */
  baseBranch?: string | undefined;
  /** 是否等待子会话完成再返回，默认 true；并行派发多个 Worker 时传 false。 */
  wait?: boolean | undefined;
}

/** 对外暴露的持久委派记录摘要。 */
export interface WorkerDelegationItem {
  delegationId: string;
  requestId?: string | undefined;
  parentSessionId: string;
  childSessionId: string;
  runId: string;
  agentId?: string | undefined;
  task: string;
  projectId: string | null;
  worktree?: SessionWorktree | undefined;
  status: DelegationStatus;
  output: string;
  error?: string | undefined;
  createdAt: number;
  updatedAt: number;
}

export interface WorkerDelegationDeps {
  memory: Pick<MemoryService, "getSession" | "createSession" | "updateSession" | "listSessions">;
  agent: Pick<AgentService, "startRun" | "waitForRun" | "abortRun">;
  resolveSessionWorkspace: (sessionId: string) => Promise<{ roots: string[] }>;
  createWorktree?: ((input: CreateWorktreeInput) => Promise<WorktreeStatus>) | undefined;
}

function summarizeAssistantOutput(session: ChatSessionRecord | null): string {
  if (!session) return "";
  for (let index = session.messages.length - 1; index >= 0; index -= 1) {
    const msg = session.messages[index];
    if (msg?.role === "assistant" && msg.content.trim()) return msg.content.trim();
  }
  return "";
}

function buildWorkerTitle(task: string, agentId?: string): string {
  const prefix = agentId?.startsWith("cli:") ? `[${agentId.slice(4)}] ` : "";
  const clean = task.replace(/\s+/gu, " ").trim();
  const body = clean.length > 36 ? `${clean.slice(0, 36)}…` : (clean || "子任务");
  return `${prefix}${body}`;
}

/** 协调跨执行器持久子会话委派：创建真实会话、可选独立工作树、执行并回写状态。 */
export class WorkerDelegationService {
  private readonly records = new Map<string, WorkerDelegationItem>();
  private readonly requestIndex = new Map<string, string>();
  private readonly runPromises = new Map<string, Promise<void>>();

  constructor(private readonly deps: WorkerDelegationDeps) {}

  async startWorker(input: StartWorkerDelegationInput): Promise<WorkerDelegationItem> {
    const parentSessionId = input.parentSessionId.trim();
    const task = input.task.trim();
    if (!parentSessionId) throw new Error("缺少 parentSessionId，无法发起持久子会话委派。");
    if (!task) throw new Error("委派任务描述不能为空。");

    const requestKey = input.requestId?.trim() ? `${parentSessionId}:${input.requestId.trim()}` : null;
    if (requestKey) {
      const existingId = this.requestIndex.get(requestKey);
      const existing = existingId ? this.records.get(existingId) : undefined;
      if (existing) return existing;
    }

    const parent = await this.deps.memory.getSession(parentSessionId);
    if (!parent) throw new Error(`父会话不存在：${parentSessionId}`);

    let worktree: SessionWorktree | undefined = parent.worktree;
    if (input.worktreeBranch?.trim()) {
      if (!parent.projectId) {
        throw new Error("父会话未绑定项目，无法为子任务创建独立工作树。");
      }
      if (!this.deps.createWorktree) {
        throw new Error("当前运行环境未启用工作树服务，无法创建独立工作树。");
      }
      const created = await this.deps.createWorktree({
        projectId: parent.projectId,
        branch: input.worktreeBranch.trim(),
        ...(input.baseBranch?.trim() ? { from: input.baseBranch.trim() } : {}),
      });
      worktree = {
        id: created.id,
        projectId: created.projectId,
        path: created.path,
        branch: created.branch,
        repositoryRoot: created.repositoryRoot,
      };
    }

    const delegationId = `del_${randomUUID().replace(/-/gu, "").slice(0, 12)}`;
    const agentId = input.agentId?.trim() || undefined;
    const child = await this.deps.memory.createSession({
      title: input.title?.trim() || buildWorkerTitle(task, agentId),
      projectId: parent.projectId,
      sectionId: parent.sectionId,
      ...(worktree ? { worktree } : {}),
      ...(agentId ? { agentId } : {}),
      parentSessionId: parent.id,
      delegationId,
      delegationStatus: "running",
      delegationTask: task.slice(0, 240),
    });

    const now = Date.now();
    const item: WorkerDelegationItem = {
      delegationId,
      ...(input.requestId?.trim() ? { requestId: input.requestId.trim() } : {}),
      parentSessionId: parent.id,
      childSessionId: child.id,
      runId: "",
      ...(agentId ? { agentId } : {}),
      task,
      projectId: child.projectId,
      ...(worktree ? { worktree } : {}),
      status: "running",
      output: "",
      createdAt: now,
      updatedAt: now,
    };
    this.records.set(delegationId, item);
    if (requestKey) this.requestIndex.set(requestKey, delegationId);

    try {
      const workspace = await this.deps.resolveSessionWorkspace(child.id);
      const isCli = Boolean(agentId?.startsWith("cli:"));
      const started = await this.deps.agent.startRun({
        sessionId: child.id,
        userMessage: task,
        projectId: child.projectId,
        workspaceRoots: workspace.roots,
        ...(isCli && agentId ? { profileId: agentId } : {}),
        ...(agentId && !isCli ? { agentId } : {}),
      });
      item.runId = started.runId;

      const completion = this.trackCompletion(item);
      this.runPromises.set(delegationId, completion);
      if (input.wait !== false) await completion;
      return { ...item };
    } catch (error) {
      item.status = "failed";
      item.error = error instanceof Error ? error.message : String(error);
      item.updatedAt = Date.now();
      await this.deps.memory.updateSession(child.id, { delegationStatus: "failed" }).catch(() => {});
      return { ...item };
    }
  }

  private async trackCompletion(item: WorkerDelegationItem): Promise<void> {
    try {
      await this.deps.agent.waitForRun(item.runId);
      const latest = await this.deps.memory.getSession(item.childSessionId);
      const lastAssistant = [...(latest?.messages ?? [])].reverse().find((msg) => msg.role === "assistant");
      if (item.status === "stopped") {
        // 已由外部显式停止，保留 stopped 状态。
      } else if (lastAssistant?.status === "error") {
        item.status = "failed";
        item.error = lastAssistant.content || "子会话执行失败";
      } else if (lastAssistant?.status === "aborted") {
        item.status = "stopped";
      } else {
        item.status = "completed";
      }
      item.output = summarizeAssistantOutput(latest);
      item.updatedAt = Date.now();
      await this.deps.memory.updateSession(item.childSessionId, { delegationStatus: item.status }).catch(() => {});
    } catch (error) {
      if (item.status !== "stopped") {
        item.status = "failed";
        item.error = error instanceof Error ? error.message : String(error);
      }
      item.updatedAt = Date.now();
      await this.deps.memory.updateSession(item.childSessionId, { delegationStatus: item.status }).catch(() => {});
    } finally {
      this.runPromises.delete(item.delegationId);
    }
  }

  /** 查询父会话派发的全部持久子会话；传入 waitForIds 时等待对应委派全部结束。 */
  async listWorkers(parentSessionId?: string, waitForIds?: string[]): Promise<WorkerDelegationItem[]> {
    if (waitForIds && waitForIds.length > 0) {
      const pending = waitForIds
        .map((id) => this.runPromises.get(id))
        .filter((promise): promise is Promise<void> => Boolean(promise));
      if (pending.length > 0) await Promise.allSettled(pending);
    }
    const items = [...this.records.values()];
    if (!parentSessionId) return items.map((item) => ({ ...item }));
    const fromMemory = new Map(items.filter((item) => item.parentSessionId === parentSessionId).map((item) => [item.childSessionId, { ...item }]));
    // 重启后进程内存清空，仍可从持久会话记录还原历史委派条目（运行态未知时如实标为 unknown）。
    const persisted = await this.deps.memory.listSessions();
    for (const session of persisted) {
      if (session.parentSessionId !== parentSessionId || fromMemory.has(session.id)) continue;
      const status: DelegationStatus = session.delegationStatus === "running" ? "unknown" : (session.delegationStatus ?? "unknown");
      fromMemory.set(session.id, {
        delegationId: session.delegationId ?? session.id,
        parentSessionId,
        childSessionId: session.id,
        runId: "",
        ...(session.agentId ? { agentId: session.agentId } : {}),
        task: session.delegationTask ?? session.title,
        projectId: session.projectId,
        ...(session.worktree ? { worktree: session.worktree } : {}),
        status,
        output: session.summary ?? "",
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
      });
    }
    return [...fromMemory.values()].sort((left, right) => right.createdAt - left.createdAt);
  }

  /** 显式停止指定 delegationId 或 childSessionId 的运行中子会话。 */
  async stopWorker(id: string): Promise<WorkerDelegationItem | null> {
    const key = id.trim();
    const target = this.records.get(key)
      ?? [...this.records.values()].find((item) => item.childSessionId === key);
    if (!target) return null;
    target.status = "stopped";
    target.updatedAt = Date.now();
    if (target.runId) this.deps.agent.abortRun(target.runId);
    await this.deps.memory.updateSession(target.childSessionId, { delegationStatus: "stopped" }).catch(() => {});
    return { ...target };
  }

  /** 注册自然语言可调用的持久多 Agent 委派工具，返回卸载清理函数。 */
  registerTools(tools: WorkerToolRegistrar): () => void {
    const cleanups = [
      tools.registerTool({
        moduleName: "@lfaa/web-server/delegation",
        name: "delegate_worker",
        title: "派发持久子会话 Worker",
        description: "创建一个真实持久化的独立子会话并运行子任务（支持内建 Agent 或 cli:codex / cli:claude 等外部执行器，并可选 worktreeBranch 创建独立 Git 工作树隔离并行写入）。设 wait=false 可并发派发多个 Worker 后用 list_workers 回收。",
        permissionLevel: "write",
        parameters: {
          type: "object",
          properties: {
            task: { type: "string", description: "清晰具体的子任务目标与验收要求" },
            title: { type: "string", description: "可选：子会话标题" },
            agentId: { type: "string", description: "可选：执行器 ID（如 cli:codex、cli:claude）；省略则使用内建默认 Agent" },
            worktreeBranch: { type: "string", description: "可选：为并行写入创建独立 Git 工作树的分支名" },
            baseBranch: { type: "string", description: "可选：工作树起点本地分支或提交，缺省为 HEAD" },
            requestId: { type: "string", description: "可选：幂等请求标识，避免重试产生重复子会话" },
            wait: { type: "boolean", description: "是否等待完成，默认 true；并行派发设为 false" },
          },
          required: ["task"],
        },
        execute: async (args, execCtx) => {
          const item = await this.startWorker({
            parentSessionId: execCtx.sessionId,
            task: typeof args.task === "string" ? args.task : "",
            title: typeof args.title === "string" ? args.title : undefined,
            agentId: typeof args.agentId === "string" ? args.agentId : undefined,
            worktreeBranch: typeof args.worktreeBranch === "string" ? args.worktreeBranch : undefined,
            baseBranch: typeof args.baseBranch === "string" ? args.baseBranch : undefined,
            requestId: typeof args.requestId === "string" ? args.requestId : undefined,
            wait: args.wait !== false,
          });
          return {
            ok: item.status === "running" || item.status === "completed",
            output: JSON.stringify(item, null, 2),
            summary: `${item.agentId ?? "default"} (${item.status})`,
          };
        },
      }),
      tools.registerTool({
        moduleName: "@lfaa/web-server/delegation",
        name: "list_workers",
        title: "查询或回收持久子会话",
        description: "列出当前会话派发的全部持久子会话 Worker；传入 waitForIds 可等待多个并行 Worker 完成后统一回收结果。",
        permissionLevel: "read",
        parameters: {
          type: "object",
          properties: {
            waitForIds: { type: "array", items: { type: "string" }, description: "可选：等待完成的 delegationId 列表" },
          },
        },
        execute: async (args, execCtx) => {
          const waitForIds = Array.isArray(args.waitForIds)
            ? args.waitForIds.filter((value): value is string => typeof value === "string")
            : undefined;
          const items = await this.listWorkers(execCtx.sessionId, waitForIds);
          return {
            ok: true,
            output: JSON.stringify({ workers: items }, null, 2),
            summary: `${items.length} 个子会话`,
          };
        },
      }),
      tools.registerTool({
        moduleName: "@lfaa/web-server/delegation",
        name: "stop_worker",
        title: "停止持久子会话",
        description: "显式停止一个仍在运行中的持久子会话 Worker。",
        permissionLevel: "write",
        parameters: {
          type: "object",
          properties: {
            id: { type: "string", description: "delegationId 或 childSessionId" },
          },
          required: ["id"],
        },
        execute: async (args) => {
          const stopped = await this.stopWorker(typeof args.id === "string" ? args.id : "");
          if (!stopped) return { ok: false, output: "未找到对应的子会话委派记录。", summary: "未找到" };
          return { ok: true, output: JSON.stringify(stopped, null, 2), summary: `已停止 ${stopped.delegationId}` };
        },
      }),
    ];
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }
}
