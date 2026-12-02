// 验证左二导航的项目分组语义：置顶只在顶部增加快捷入口，项目本身仍留在「项目」或所属自定义分区里。
import assert from "node:assert/strict";
import test from "node:test";
import type { WorkbenchChatSessionSummary } from "../contract/index";
import type { LocalProject } from "../client/navigation/navigation";
import { locales } from "../client/locales";
import { buildProjectGroups } from "../client/navigation/navigation-groups-config";
import { collectWorktreeLoads } from "../client/navigation/NavigationGroups";
import { resolveRevealRows } from "../client/navigation/use-sidebar-reveal";
import { bindProjectContextOnSelect } from "../client/shell/use-workspace-mode-sync";
import type { WorkbenchClientService } from "../client/workbench-service";
import {
  createProjectSidebarItem,
  createProjectWithChatItems,
  groupNavigationProjects,
  resolveActiveGroupKey,
  resolveNewChatProject,
  sectionGroupKey,
  selectPinnedSessions,
} from "../client/navigation/navigation-items";

/** 构造最小项目对象，仅覆盖分组用到的字段。 */
function project(id: string, extra: { pinned?: boolean; sectionId?: string } = {}): LocalProject {
  return { id, name: id, createdAt: 0, ...extra };
}

const projectDeps = {
  activeProjectId: null,
  showActive: true,
  onRowActivate: () => {},
  isProjectExpanded: () => true,
  onNewChatInProject: () => {},
  onToggleProjectExpanded: () => {},
  onExpandProject: () => {},
  onToggleProjectPin: () => {},
  pinProjectLabel: "置顶项目",
  unpinProjectLabel: "取消置顶",
};

test("置顶项目同时出现在置顶快捷区与原来的项目分组", () => {
  const pinned = project("pinned-app", { pinned: true });
  const plain = project("plain-app");
  const sectioned = project("sectioned-app", { pinned: true, sectionId: "sec-1" });
  const groups = groupNavigationProjects([pinned, plain, sectioned], new Set(["sec-1"]));

  assert.deepEqual(groups.pinned.map((item) => item.id), ["pinned-app", "sectioned-app"]);
  assert.deepEqual(groups.unassigned.map((item) => item.id), ["pinned-app", "plain-app"]);
  assert.deepEqual(groups.inSection("sec-1").map((item) => item.id), ["sectioned-app"]);
});

test("置顶项目不会因为置顶被移出自定义分区", () => {
  const sectioned = project("sectioned-app", { pinned: true, sectionId: "sec-1" });
  const groups = groupNavigationProjects([sectioned], new Set(["sec-1"]));

  assert.equal(groups.unassigned.length, 0);
  assert.deepEqual(groups.inSection("sec-1").map((item) => item.id), ["sectioned-app"]);
});

test("项目行始终带图钉按钮，文案随置顶状态切换", () => {
  const pinned = project("pinned-app", { pinned: true });
  const plain = project("plain-app");
  const pinnedItem = createProjectSidebarItem(pinned, "project", projectDeps);
  const plainItem = createProjectSidebarItem(plain, "project", projectDeps);

  assert.equal(pinnedItem.pinned, true);
  assert.equal(pinnedItem.pinLabel, "取消置顶");
  assert.equal(plainItem.pinned, false);
  assert.equal(plainItem.pinLabel, "置顶项目");
  assert.equal(typeof pinnedItem.onTogglePin, "function");
  assert.equal(typeof plainItem.onTogglePin, "function");
});

test("点行内图钉只切换对应项目的置顶", () => {
  const plain = project("plain-app");
  const toggled: string[] = [];
  const item = createProjectSidebarItem(plain, "project", {
    ...projectDeps,
    onToggleProjectPin: (projectId) => toggled.push(projectId),
  });

  item.onTogglePin?.();

  assert.deepEqual(toggled, ["plain-app"]);
});

test("置顶分组只单独列出未被置顶项目带出的已置顶会话", () => {
  const session = (
    id: string,
    extra: Partial<WorkbenchChatSessionSummary> = {},
  ): WorkbenchChatSessionSummary => ({
    id,
    title: id,
    projectId: null,
    messageCount: 0,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  });
  const sessions = [
    session("pinned-outside", { pinned: true, updatedAt: 1 }),
    session("pinned-in-pinned-project", { pinned: true, projectId: "p1", updatedAt: 2 }),
    session("pinned-in-plain-project", { pinned: true, projectId: "p2", updatedAt: 3 }),
    session("archived-pinned", { pinned: true, archived: true, updatedAt: 4 }),
    session("not-pinned", { updatedAt: 5 }),
  ];

  const picked = selectPinnedSessions(sessions, new Set(["p1"]));

  assert.deepEqual(picked.map((item) => item.id), ["pinned-in-plain-project", "pinned-outside"]);
});

test("展开状态按行 id 记录，置顶副本与项目副本互不影响", () => {
  const pinned = project("pinned-app", { pinned: true });
  const expandedRows = new Set(["pinned:pinned-app"]);
  const deps = { ...projectDeps, isProjectExpanded: (rowId: string) => expandedRows.has(rowId) };

  assert.equal(createProjectSidebarItem(pinned, "pinned", deps).expanded, true);
  assert.equal(createProjectSidebarItem(pinned, "project", deps).expanded, false);
});

test("选中态只跟随用户点击的分组，回退到项目首次出现的分组", () => {
  const pinned = project("pinned-app", { pinned: true });
  const sectioned = project("sectioned-app", { sectionId: "sec-1" });
  const noSections = new Set<string>();
  const withSection = new Set(["sec-1"]);

  assert.equal(resolveActiveGroupKey(null, pinned, noSections), "pinned");
  assert.equal(resolveActiveGroupKey("project", pinned, noSections), "project");
  assert.equal(resolveActiveGroupKey("pinned", project("plain-app"), noSections), "project");
  assert.equal(resolveActiveGroupKey(sectionGroupKey("removed"), pinned, noSections), "pinned");
  assert.equal(resolveActiveGroupKey(null, sectioned, withSection), sectionGroupKey("sec-1"));
  assert.equal(resolveActiveGroupKey("project", sectioned, withSection), "project");
  assert.equal(resolveActiveGroupKey("project", null, noSections), null);
});

test("同一项目的两份副本只有 showActive 的那一行高亮", () => {
  const pinned = project("pinned-app", { pinned: true });
  const deps = { ...projectDeps, activeProjectId: pinned.id };

  assert.equal(createProjectSidebarItem(pinned, "project", { ...deps, showActive: true }).active, true);
  assert.equal(createProjectSidebarItem(pinned, "pinned", { ...deps, showActive: false }).active, false);
});

test("单击项目行时同步选中项目上下文并切换展开状态", () => {
  const app = project("app-1");
  const selected: string[] = [];
  const toggled: string[] = [];
  const item = createProjectSidebarItem(app, "project", {
    ...projectDeps,
    onSelectProjectContext: (target) => selected.push(target.id),
    onToggleProjectExpanded: (rowId) => toggled.push(rowId),
  });

  item.onClick?.();

  assert.deepEqual(selected, ["app-1"]);
  assert.deepEqual(toggled, ["project:app-1"]);
});

test("resolveNewChatProject 按当前项目上下文、活动会话与草稿绑定顺序继承项目", () => {
  const app1 = project("app-1", { sectionId: "sec-1" });
  const app2 = project("app-2");
  const sessions: WorkbenchChatSessionSummary[] = [
    { id: "s1", title: "在 app2", projectId: "app-2", messageCount: 1, createdAt: 0, updatedAt: 0 },
    { id: "s2", title: "项目外", projectId: null, messageCount: 1, createdAt: 0, updatedAt: 0 },
  ];

  // 优先沿用当前选中的项目上下文（即使处于其它会话或草稿）
  assert.equal(
    resolveNewChatProject({
      activeProjectId: "app-1",
      activeChatSessionId: "s1",
      chatSessions: sessions,
      draftProjectId: "app-2",
      projects: [app1, app2],
    })?.id,
    "app-1",
  );
  // 工作台未记录时兜底取活动会话所属项目
  assert.equal(
    resolveNewChatProject({
      activeProjectId: null,
      activeChatSessionId: "s1",
      chatSessions: sessions,
      draftProjectId: null,
      projects: [app1, app2],
    })?.id,
    "app-2",
  );
  // 活动会话为空时兜底取草稿绑定项目
  assert.equal(
    resolveNewChatProject({
      activeProjectId: null,
      activeChatSessionId: null,
      chatSessions: sessions,
      draftProjectId: "app-1",
      projects: [app1, app2],
    })?.id,
    "app-1",
  );
  // 全部为空或项目已删除时返回 null
  assert.equal(
    resolveNewChatProject({
      activeProjectId: "deleted",
      activeChatSessionId: "s2",
      chatSessions: sessions,
      draftProjectId: null,
      projects: [app1, app2],
    }),
    null,
  );
  // 旧视觉模式偏好不再改变草稿的项目归属。
  assert.equal(
    resolveNewChatProject({
      mode: "chatgpt",
      activeProjectId: "app-1",
      activeChatSessionId: null,
      chatSessions: sessions,
      draftProjectId: "app-2",
      projects: [app1, app2],
    }),
    app1,
  );
});

test("选中项目只改绑新草稿，已打开会话的项目归属不变", () => {
  const selected: string[] = [];
  const bound: Array<string | null> = [];
  let activeChatSessionId: string | null = null;
  const service = {
    getSnapshot: () => ({
      activeChatSessionId,
      chatProvider: { setActiveProjectBinding: (id: string | null) => { bound.push(id); } },
    }),
    setActiveProject: (id: string) => { selected.push(id); },
  } as unknown as WorkbenchClientService;
  bindProjectContextOnSelect(service, "draft-project");
  activeChatSessionId = "session-1";
  bindProjectContextOnSelect(service, "other-project");
  assert.deepEqual(selected, ["draft-project", "other-project"]);
  assert.deepEqual(bound, ["draft-project"]);
});

test("项目按真实工作树分组，并保留失效工作树会话", () => {
  const worktree = { id: "wt1", projectId: "p1", path: "C:/wt1", branch: "feature", repositoryRoot: "C:/repo", exists: true };
  const missing = { ...worktree, id: "wt2", branch: "missing", exists: false };
  const sessions: WorkbenchChatSessionSummary[] = [
    { id: "main-session", title: "主树会话", projectId: "p1", messageCount: 1, createdAt: 0, updatedAt: 0 },
    { id: "tree-session", title: "工作树会话", projectId: "p1", worktree, messageCount: 1, createdAt: 0, updatedAt: 0 },
    { id: "missing-session", title: "失效会话", projectId: "p1", worktree: missing, messageCount: 1, createdAt: 0, updatedAt: 0 },
    { id: "old-session", title: "旧会话", projectId: "p1", worktree: { ...missing, id: "old" }, messageCount: 1, createdAt: 0, updatedAt: 0 },
  ];
  const created: unknown[] = [];
  const deps = {
    ...projectDeps, activeView: "workspace" as const, activeChatSessionId: "tree-session", showActive: true,
    onRowActivate: () => {},
    projectProvider: { getWorktrees: () => ({ status: "ready" as const, items: [worktree, missing], mainBranch: "trunk" }) },
    chatProvider: { startNewChat: (options: unknown) => { created.push(options); } },
  } as unknown as Parameters<typeof createProjectWithChatItems>[3];
  const rows = createProjectWithChatItems([project("p1")], "project", sessions, deps);
  assert.deepEqual(rows.map((row) => row.label), ["p1", "trunk", "feature", "missing · 工作树不可用", "旧会话"]);
  assert.deepEqual(rows.find((row) => row.label === "trunk")?.workspaceCard?.items.map((row) => row.label), ["主树会话"]);
  assert.equal(rows.find((row) => row.label === "trunk")?.workspaceCard?.countLabel, "1 个会话");
  assert.equal(rows.find((row) => row.label === "trunk")?.mainWorktreeLabel, "主工作树");
  assert.equal(rows.find((row) => row.label === "feature")?.mainWorktreeLabel, undefined);
  rows.find((row) => row.label === "feature")?.onNewChat?.();
  assert.deepEqual(created, [{ projectId: "p1", worktree }]);
  assert.equal(rows.find((row) => row.label.includes("工作树不可用"))?.onNewChat, undefined);
  assert.equal(rows.find((row) => row.label === "feature")?.workspaceCard?.items[0]?.active, true);
  assert.equal(rows.find((row) => row.label.includes("工作树不可用"))?.workspaceCard?.items[0]?.label, "失效会话");
});

test("折叠摘要使用真实会话的执行者，保留重复并独立于分页", () => {
  const sessions: WorkbenchChatSessionSummary[] = Array.from({ length: 10 }, (_, index) => ({
    id: `summary-${index}`, title: `会话 ${index}`, projectId: "p1", messageCount: 1, createdAt: 0, updatedAt: 0,
    ...(index < 2 ? { agentId: "cli:codex" } : {}),
  }));
  sessions.unshift({ ...sessions[0]!, id: "draft", draft: true });
  sessions.push({ ...sessions[0]!, id: "archived", draft: false, archived: true });
  const deps = {
    ...projectDeps, activeView: "workspace" as const, activeChatSessionId: null,
    isProjectExpanded: (id: string) => !id.includes(":workspace:"), sessionVisibleCount: () => 1,
    projectProvider: { getWorktrees: () => ({ status: "ready" as const, items: [] }) },
  } as unknown as Parameters<typeof createProjectWithChatItems>[3];
  const card = createProjectWithChatItems([project("p1")], "project", sessions, deps)[1]!.workspaceCard!;

  assert.equal(card.countLabel, "11 个会话");
  assert.deepEqual(card.items, []);
  assert.deepEqual(card.sessionIcons.map((entry) => entry.id), sessions.slice(1, 9).map((entry) => entry.id));
  assert.deepEqual(card.sessionIcons.slice(0, 3).map((entry) => entry.agentId), ["cli:codex", "cli:codex", "xiaoyu"]);
});

test("恢复已展开项目时请求工作树，折叠项目与已请求项目不重复请求", () => {
  const projects = [project("one"), project("two"), project("three", { sectionId: "s1" }), project("four", { pinned: true })];
  const requested = new Set(["four"]);
  const ids = collectWorktreeLoads(projects, new Set(["s1"]), { projects: true, pinned: true }, {
    "project:two": false,
  }, {}, requested);
  assert.deepEqual(ids, ["one", "three"]);
});

test("切换不同工作树时定位各自的项目和工作区行", () => {
  const session: WorkbenchChatSessionSummary = { id: "a", title: "a", projectId: "p1", messageCount: 1, createdAt: 0, updatedAt: 0 };
  const tree = { id: "wt1", projectId: "p1", path: "C:/wt1", branch: "b", repositoryRoot: "C:/repo" };
  assert.equal(resolveRevealRows({ ...session, worktree: tree }, "project").workspaceRow, "project:p1:workspace:wt1");
  assert.equal(resolveRevealRows({ ...session, id: "b", worktree: { ...tree, id: "wt2" } }, "project").workspaceRow, "project:p1:workspace:wt2");
  assert.equal(resolveRevealRows(session, "project").workspaceRow, "project:p1:workspace:main");
});

test("定位分页外会话，取消临时定位后恢复原分页", () => {
  const sessions: WorkbenchChatSessionSummary[] = Array.from({ length: 8 }, (_, index) => ({ id: `s${index}`, title: `s${index}`, projectId: "p1", messageCount: 1, createdAt: 0, updatedAt: 0 }));
  const deps = {
    ...projectDeps, activeView: "workspace" as const, activeChatSessionId: "s7", revealSessionId: "s7", showActive: true,
    onRowActivate: () => {}, sessionVisibleCount: () => 2,
    projectProvider: { getWorktrees: () => ({ status: "ready" as const, items: [] }) },
  } as unknown as Parameters<typeof createProjectWithChatItems>[3];
  const rows = createProjectWithChatItems([project("p1")], "project", sessions, deps);
  assert.equal(rows[1]?.label, "主工作区");
  assert.equal(rows[1]?.mainWorktreeLabel, undefined);
  assert.equal(rows.some((row) => row.workspaceCard?.items.some((child) => child.id.endsWith(":s7") && child.active)), true);
  const afterCollapse = createProjectWithChatItems([project("p1")], "project", sessions, { ...deps, revealSessionId: null });
  assert.equal(afterCollapse.some((row) => row.workspaceCard?.items.some((child) => child.id.endsWith(":s7"))), false);
});

test("只有默认工作区时，项目列表末尾显示弱化的「创建新项目」而不是空态按钮", () => {
  const defaultProject: LocalProject = {
    id: "default-workspace",
    name: "默认工作区",
    createdAt: 1,
    isDefault: true,
  };
  const groups = buildProjectGroups({
    locale: locales.zh,
    pinnedProjects: [],
    unassignedProjects: [defaultProject],
    sections: [],
    sectionProjects: () => [],
    chatSessions: [],
    expanded: { pinned: true, projects: true, recent: true },
    sectionExpanded: {},
    resolvedActiveGroupKey: null,
    createItemDeps: () => ({ ...projectDeps }) as never,
    projectTools: null,
    sectionTools: () => null,
    canCreateProject: true,
    projectCount: 0,
    onCreateProject: () => {},
    onToggleSection: () => {},
    onToggleBuiltin: () => {},
    onDropProjectToSection: () => {},
    onDropProjectToPinned: () => {},
    onDropProjectToProjects: () => {},
  });

  const projectsGroup = groups.find((group) => group.id === "projects");
  assert.ok(projectsGroup);
  assert.equal(projectsGroup.items.length, 1);
  assert.equal(projectsGroup.trailingAction?.label, locales.zh.createNewProject);
  assert.equal(projectsGroup.emptyAction, undefined);
});

test("点击工作区卡片主行激活工作区并展开，点折叠按钮只切换展开，空白工作树也能高亮", () => {
  const tree = { id: "wt-feat", projectId: "p1", path: "C:/repo-feat", branch: "feat/orca", repositoryRoot: "C:/repo" };
  const activated: Array<{ projectId: string | null; worktreeId?: string }> = [];
  const expandedRows: string[] = [];
  const toggledRows: string[] = [];
  const deps = {
    ...projectDeps,
    activeView: "workspace" as const,
    activeChatSessionId: null,
    showActive: true,
    onRowActivate: () => {},
    onExpandProject: (rowId: string) => { expandedRows.push(rowId); },
    onToggleProjectExpanded: (rowId: string) => { toggledRows.push(rowId); },
    projectProvider: { getWorktrees: () => ({ status: "ready" as const, mainBranch: "main", items: [tree] }) },
    chatProvider: {
      getActiveWorkspaceKey: () => "project:p1:wt:wt-feat",
      activateWorkspace: (target: { projectId: string | null; worktree?: { id: string } }) => {
        activated.push({ projectId: target.projectId, ...(target.worktree ? { worktreeId: target.worktree.id } : {}) });
      },
    },
  } as unknown as Parameters<typeof createProjectWithChatItems>[3];

  const rows = createProjectWithChatItems([project("p1")], "project", [], deps);
  const mainCard = rows[1]!;
  const wtCard = rows[2]!;
  assert.equal(mainCard.workspaceCard?.active, false);
  assert.equal(wtCard.workspaceCard?.active, true);

  wtCard.onClick();
  assert.deepEqual(activated, [{ projectId: "p1", worktreeId: "wt-feat" }]);
  assert.deepEqual(expandedRows, ["project:p1:workspace:wt-feat"]);
  assert.deepEqual(toggledRows, []);

  wtCard.workspaceCard?.onToggleExpand?.();
  assert.deepEqual(toggledRows, ["project:p1:workspace:wt-feat"]);
});

test("工作区卡片透出运行态与折叠待处理徽标，并按父子谱系缩进展示执行器徽标", () => {
  const parentSession: WorkbenchChatSessionSummary = {
    id: "s-parent", title: "主任务", projectId: "p1", messageCount: 2, createdAt: 1, updatedAt: 10,
  };
  const childSession: WorkbenchChatSessionSummary = {
    id: "s-child", title: "审查改动", projectId: "p1", parentSessionId: "s-parent",
    agentId: "cli:codex", delegationStatus: "failed", messageCount: 1, createdAt: 2, updatedAt: 20,
  };
  const deps = {
    ...projectDeps,
    activeView: "workspace" as const,
    activeChatSessionId: "s-parent",
    showActive: true,
    onRowActivate: () => {},
    projectProvider: { getWorktrees: () => ({ status: "ready" as const, mainBranch: "main", items: [] }) },
    chatProvider: {
      isSessionRunning: (id: string) => id === "s-child",
      getSessionAttention: (id: string) => id === "s-child" ? "approval" : null,
    },
  } as unknown as Parameters<typeof createProjectWithChatItems>[3];

  const expandedRows = createProjectWithChatItems([project("p1")], "project", [parentSession, childSession], deps);
  const card = expandedRows[1]!;
  assert.equal(card.icon, "working");
  assert.equal(card.attention, undefined);
  assert.deepEqual(card.workspaceCard?.items.map((item) => [item.label, Boolean(item.nested), item.branchLabel]), [
    ["主任务", false, undefined],
    ["审查改动", true, "codex · 失败"],
  ]);

  const collapsedRows = createProjectWithChatItems([project("p1")], "project", [parentSession, childSession], {
    ...deps,
    isProjectExpanded: (rowId: string) => rowId === "project:p1",
  });
  const collapsedCard = collapsedRows[1]!;
  assert.equal(collapsedCard.icon, "working");
  assert.equal(collapsedCard.attention, "approval");
});

test("工作树卡片显示实时未提交改动数与领先提交数提示，干净工作树不显示噪音", () => {
  const dirtyTree = {
    id: "wt-dirty", projectId: "p1", path: "C:/repo-dirty", branch: "feat/dirty",
    repositoryRoot: "C:/repo", exists: true, dirtyCount: 3, ahead: 2,
  };
  const cleanTree = {
    id: "wt-clean", projectId: "p1", path: "C:/repo-clean", branch: "feat/clean",
    repositoryRoot: "C:/repo", exists: true, dirtyCount: 0, ahead: 0,
  };
  const deps = {
    ...projectDeps,
    activeView: "workspace" as const,
    activeChatSessionId: null,
    showActive: true,
    onRowActivate: () => {},
    projectProvider: { getWorktrees: () => ({ status: "ready" as const, mainBranch: "main", items: [dirtyTree, cleanTree] }) },
  } as unknown as Parameters<typeof createProjectWithChatItems>[3];

  const rows = createProjectWithChatItems([project("p1")], "project", [], deps);
  assert.equal(rows[2]?.trailingHint, "±3 ↑2");
  assert.equal(rows[3]?.trailingHint, undefined);
});
