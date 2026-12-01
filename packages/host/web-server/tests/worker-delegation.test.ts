// 验证持久多 Agent Worker 委派：独立子会话、跨执行器路由、工作树隔离、并发回收、停止与重启恢复。
import assert from "node:assert/strict";
import test from "node:test";
import type { ChatSessionRecord, CreateSessionInput, UpdateSessionInput } from "@lfaa/memory";
import { WorkerDelegationService } from "../src/delegation/worker-delegation-service";

function createFakeMemory(initial: ChatSessionRecord[]) {
  const store = new Map(initial.map((item) => [item.id, item]));
  let seq = 0;
  return {
    store,
    getSession: async (id: string) => store.get(id) ?? null,
    listSessions: async () => [...store.values()],
    createSession: async (input: CreateSessionInput = {}) => {
      const id = `child-${++seq}`;
      const now = Date.now();
      const record: ChatSessionRecord = {
        id,
        title: input.title ?? "新聊天",
        projectId: input.projectId ?? null,
        sectionId: input.sectionId ?? null,
        ...(input.worktree ? { worktree: input.worktree } : {}),
        ...(input.agentId ? { agentId: input.agentId } : {}),
        ...(input.parentSessionId ? { parentSessionId: input.parentSessionId } : {}),
        ...(input.delegationId ? { delegationId: input.delegationId } : {}),
        ...(input.delegationStatus ? { delegationStatus: input.delegationStatus } : {}),
        ...(input.delegationTask ? { delegationTask: input.delegationTask } : {}),
        pinned: false,
        archived: false,
        messageCount: 0,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      store.set(id, record);
      return record;
    },
    updateSession: async (id: string, patch: UpdateSessionInput) => {
      const existing = store.get(id);
      if (!existing) return null;
      const updated = { ...existing, ...patch, updatedAt: Date.now() } as ChatSessionRecord;
      store.set(id, updated);
      return updated;
    },
  };
}

test("派发跨执行器 Worker 会创建持久子会话、可选独立工作树并支持幂等去重", async () => {
  const parent: ChatSessionRecord = {
    id: "parent-1",
    title: "主任务",
    projectId: "proj-1",
    sectionId: null,
    pinned: false,
    archived: false,
    messageCount: 1,
    createdAt: 1,
    updatedAt: 1,
    messages: [],
  };
  const memory = createFakeMemory([parent]);
  const startedRuns: Array<{ sessionId: string; profileId?: string | undefined; roots?: string[] | undefined }> = [];
  let worktreeCreates = 0;

  const service = new WorkerDelegationService({
    memory,
    agent: {
      startRun: async (input) => {
        startedRuns.push({ sessionId: input.sessionId, profileId: input.profileId, roots: input.workspaceRoots });
        const child = memory.store.get(input.sessionId)!;
        child.messages.push({ id: "m1", role: "assistant", content: "Codex 审查通过", status: "done", createdAt: Date.now() });
        return { runId: `run-${input.sessionId}` } as never;
      },
      waitForRun: async () => {},
      abortRun: () => true,
    },
    resolveSessionWorkspace: async (sessionId) => {
      const s = memory.store.get(sessionId);
      return { roots: [s?.worktree?.path ?? "/repo"] };
    },
    createWorktree: async (input) => {
      worktreeCreates += 1;
      return {
        id: "wt-review",
        projectId: input.projectId,
        branch: input.branch,
        path: `/repo-worktrees/${input.branch}`,
        repositoryRoot: "/repo",
        baseCommit: "abc123",
        createdAt: Date.now(),
        exists: true,
        dirtyCount: 0,
        ahead: 0,
        behind: 0,
        sessionCount: 0,
      };
    },
  });

  const first = await service.startWorker({
    parentSessionId: "parent-1",
    task: "独立审查当前改动",
    agentId: "cli:codex",
    worktreeBranch: "review-auth",
    requestId: "req-1",
    wait: true,
  });

  assert.equal(first.status, "completed");
  assert.equal(first.agentId, "cli:codex");
  assert.equal(first.worktree?.branch, "review-auth");
  assert.equal(first.output, "Codex 审查通过");
  assert.equal(startedRuns[0]?.profileId, "cli:codex");
  assert.deepEqual(startedRuns[0]?.roots, ["/repo-worktrees/review-auth"]);

  // 相同 requestId 幂等返回，不重复建会话和工作树。
  const duplicate = await service.startWorker({
    parentSessionId: "parent-1",
    task: "独立审查当前改动",
    agentId: "cli:codex",
    worktreeBranch: "review-auth",
    requestId: "req-1",
    wait: true,
  });
  assert.equal(duplicate.delegationId, first.delegationId);
  assert.equal(worktreeCreates, 1);
  assert.equal(memory.store.size, 2);
});

test("支持并发派发、统一等待回收、显式停止与重启后未知状态还原", async () => {
  const parent: ChatSessionRecord = {
    id: "parent-2",
    title: "并发协调",
    projectId: "proj-1",
    sectionId: null,
    pinned: false,
    archived: false,
    messageCount: 0,
    createdAt: 1,
    updatedAt: 1,
    messages: [],
  };
  const memory = createFakeMemory([parent]);
  const resolvers = new Map<string, () => void>();
  const aborted: string[] = [];

  const service = new WorkerDelegationService({
    memory,
    agent: {
      startRun: async (input) => ({ runId: `run-${input.sessionId}` } as never),
      waitForRun: async (runId) => new Promise<void>((resolve) => { resolvers.set(runId, resolve); }),
      abortRun: (runId) => {
        aborted.push(runId);
        resolvers.get(runId)?.();
        return true;
      },
    },
    resolveSessionWorkspace: async () => ({ roots: ["/repo"] }),
  });

  const w1 = await service.startWorker({ parentSessionId: "parent-2", task: "任务一", wait: false });
  const w2 = await service.startWorker({ parentSessionId: "parent-2", task: "任务二", wait: false });
  assert.equal(w1.status, "running");
  assert.equal(w2.status, "running");

  // 停止 w2，完成 w1。
  const stopped = await service.stopWorker(w2.delegationId);
  assert.equal(stopped?.status, "stopped");
  assert.deepEqual(aborted, [w2.runId]);

  memory.store.get(w1.childSessionId)!.messages.push({ id: "m-done", role: "assistant", content: "任务一完成", status: "done", createdAt: Date.now() });
  resolvers.get(w1.runId)?.();

  const listed = await service.listWorkers("parent-2", [w1.delegationId]);
  assert.equal(listed.find((item) => item.delegationId === w1.delegationId)?.status, "completed");
  assert.equal(listed.find((item) => item.delegationId === w1.delegationId)?.output, "任务一完成");
  assert.equal(listed.find((item) => item.delegationId === w2.delegationId)?.status, "stopped");

  // 模拟进程重启：新建空内存协调器，历史上残留 running 的子会话应如实标为 unknown。
  await memory.updateSession(w1.childSessionId, { delegationStatus: "running" });
  const restarted = new WorkerDelegationService({
    memory,
    agent: { startRun: async () => ({ runId: "" } as never), waitForRun: async () => {}, abortRun: () => false },
    resolveSessionWorkspace: async () => ({ roots: ["/repo"] }),
  });
  const recovered = await restarted.listWorkers("parent-2");
  assert.equal(recovered.find((item) => item.childSessionId === w1.childSessionId)?.status, "unknown");
});
