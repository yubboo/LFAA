// 验证项目工作树侧栏使用 Host 结果，并忽略较晚返回的过期请求。
import assert from "node:assert/strict";
import test from "node:test";
import { WorktreeSidebarStore } from "../client/store/worktree-sidebar-store";
import type { ProjectWorktreeItem } from "../client/shared/worktree-types";

function item(id: string): ProjectWorktreeItem {
  return { id, projectId: "p1", repositoryRoot: "repo", path: id, branch: id, baseCommit: "a", createdAt: 1, exists: true, dirtyCount: 0, ahead: 0, behind: 0, sessionCount: 0 };
}

test("项目工作树加载结果来自 Host，失败保留已有结果", async () => {
  let fail = false;
  const store = new WorktreeSidebarStore(async () => {
    if (fail) throw new Error("offline");
    return [item("first")];
  });
  await store.load("p1");
  assert.deepEqual(store.get("p1"), { status: "ready", items: [item("first")] });
  fail = true;
  await store.load("p1");
  assert.deepEqual(store.get("p1"), { status: "error", items: [item("first")] });
  store.dispose();
});

test("重复加载时只采用最新响应，卸载后不再通知", async () => {
  const pending: Array<(items: ProjectWorktreeItem[]) => void> = [];
  const store = new WorktreeSidebarStore(() => new Promise((resolve) => pending.push(resolve)));
  let notifications = 0;
  store.subscribe(() => { notifications += 1; });
  const oldRequest = store.load("p1");
  const newRequest = store.load("p1");
  pending[1]?.([item("new")]);
  await newRequest;
  pending[0]?.([item("old")]);
  await oldRequest;
  assert.equal(store.get("p1").items[0]?.id, "new");
  const lastRequest = store.load("p1");
  const beforeDispose = notifications;
  store.dispose();
  pending[2]?.([item("late")]);
  await lastRequest;
  assert.equal(notifications, beforeDispose);
});

test("工作树列表不等待分支，过期或失败的分支响应不覆盖当前状态", async () => {
  const branches: Array<{ resolve: (branch: string | null) => void; reject: (error: Error) => void }> = [];
  const store = new WorktreeSidebarStore(
    async () => [item("current")],
    () => new Promise((resolve, reject) => branches.push({ resolve, reject })),
  );
  await store.load("p1");
  assert.deepEqual(store.get("p1"), { status: "ready", items: [item("current")] });
  await store.load("p1");
  branches[1]?.resolve("release/stable");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.get("p1").mainBranch, "release/stable");
  branches[0]?.resolve("stale");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.get("p1").mainBranch, "release/stable");
  await store.load("p1");
  branches[2]?.reject(new Error("offline"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(store.get("p1"), { status: "ready", items: [item("current")] });
  store.dispose();
});

test("主工作区状态同时记录分支名与未提交改动数，干净仓库不写入零值", async () => {
  const store = new WorktreeSidebarStore(
    async () => [item("wt-1")],
    async (projectId) => (projectId === "dirty"
      ? { branch: "main", dirtyCount: 4 }
      : { branch: "main", dirtyCount: 0 }),
  );
  await store.load("dirty");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.get("dirty").mainBranch, "main");
  assert.equal(store.get("dirty").mainDirtyCount, 4);
  await store.load("clean");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.get("clean").mainBranch, "main");
  assert.equal(store.get("clean").mainDirtyCount, undefined);
  store.dispose();
});
