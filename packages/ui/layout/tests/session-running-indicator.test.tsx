// 验证左二会话行的任务状态联动：进行中显示转圈，完成且未读显示小圆点，两者互斥；正在查看的会话不显示完成点。
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { WorkbenchChatProvider, WorkbenchChatSessionSummary } from "../contract/index";
import type { SessionItemDeps } from "../client/navigation/navigation-items";

(globalThis as { React?: typeof React }).React = React;

const { createRecentSidebarItems, createSessionSidebarItem } = await import("../client/navigation/navigation-items");
const { SidebarSectionList } = await import("../client/panels/SidebarSectionList");
const { SidebarWorkspaceCard } = await import("../client/panels/SidebarWorkspaceCard");

/** 构造一条会话摘要，仅覆盖侧栏行用到的字段。 */
function session(id: string, extra: Partial<WorkbenchChatSessionSummary> = {}): WorkbenchChatSessionSummary {
  return {
    id,
    title: `会话 ${id}`,
    projectId: "p1",
    messageCount: 1,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  };
}

/** 构造只暴露运行与待处理状态的聊天提供方，状态由测试控制。 */
function provider(
  runningIds: string[],
  attention: Record<string, "approval" | "question"> = {},
): WorkbenchChatProvider<ReactNode> {
  return {
    getSessions: () => [],
    getActiveSessionId: () => null,
    isSessionRunning: (sessionId) => runningIds.includes(sessionId),
    getSessionAttention: (sessionId) => attention[sessionId] ?? null,
    subscribe: () => () => {},
    startNewChat: () => {},
    openSession: () => {},
  };
}

function deps(chatProvider: WorkbenchChatProvider<ReactNode>): SessionItemDeps {
  return {
    activeView: "workspace",
    activeChatSessionId: null,
    showActive: true,
    onRowActivate: () => {},
    chatProvider,
    onSelectChatSession: () => {},
  };
}

test("工作区收起显示执行者图标，展开或无图标时显示数量", () => {
  const item = {
    id: "workspace", label: "main", icon: "codeReview" as const, onClick: () => {},
    workspaceCard: {
      countLabel: "2 个会话",
      sessionIcons: [{ id: "first", agentId: "cli:codex" }, { id: "second", agentId: "cli:codex" }],
      items: [],
    },
  };
  const render = (expanded: boolean, sessionIcons = item.workspaceCard.sessionIcons) => renderToStaticMarkup(
    createElement(SidebarWorkspaceCard, {
      item: { ...item, expanded, workspaceCard: { ...item.workspaceCard, sessionIcons } },
      renderRow: () => null,
    }),
  );

  const collapsed = render(false);
  assert.match(collapsed, /aria-expanded="false" aria-label="2 个会话"/u);
  assert.match(collapsed, /class="summary" aria-hidden="true"/u);
  const summary = collapsed.match(/<span class="summary"[^>]*>(.*?)<\/span>/u)?.[1] ?? "";
  assert.equal((summary.match(/viewBox="0 0 24 24"/gu) ?? []).length, 2);
  assert.doesNotMatch(collapsed, />2 个会话</u);
  assert.match(render(true), /aria-expanded="true" aria-label="2 个会话"[^>]*><span>2 个会话<\/span>/u);
  assert.match(render(false, []), /<span>2 个会话<\/span>/u);
});

test("运行中的会话行使用旋转图标，切走会话不影响状态", () => {
  const item = createSessionSidebarItem(session("s1"), deps(provider(["s1"])));

  assert.equal(item.icon, "working");
  assert.equal(item.hideIcon, undefined);
});

test("运行中的项目子会话仍尊重隐藏图标：转圈改由行首状态位承担", () => {
  const item = createSessionSidebarItem(session("s2"), deps(provider(["s2"])), {
    nested: true,
    hideIcon: true,
  });

  // 图标位保持"隐藏"，不再因为运行中而多出一个图标把标题挤开；
  // 运行状态由行首状态位（data-state="working"）表达。
  assert.equal(item.icon, "working");
  assert.equal(item.nested, true);
  assert.equal(item.hideIcon, true);
});

test("未运行的会话保持铅笔图标与项目子行的隐藏图标设置", () => {
  const item = createSessionSidebarItem(session("s3"), deps(provider([])), {
    nested: true,
    hideIcon: true,
  });

  assert.equal(item.icon, "newChat");
  assert.equal(item.hideIcon, true);
});

test("最近分组的会话行同样跟随运行状态切换图标", () => {
  const recents = [
    { id: "recent:s1", label: "会话 s1", view: "workspace" as const, sessionId: "s1", updatedAt: 0 },
    { id: "recent:s2", label: "会话 s2", view: "workspace" as const, sessionId: "s2", updatedAt: 0 },
  ];
  const items = createRecentSidebarItems(recents, {
    projects: [],
    chatSessions: [session("s1"), session("s2")],
    activeView: "workspace",
    activeProjectId: null,
    chatProvider: provider(["s1"]),
    onOpenProject: () => {},
    onNavigate: () => {},
  });

  assert.deepEqual(items.map((item) => item.icon), ["working", "newChat"]);
});

test("进行中隐藏完成点，结束后才显示未读小圆点", () => {
  const running = createSessionSidebarItem(session("s1", { unread: true }), deps(provider(["s1"])));
  const finished = createSessionSidebarItem(session("s2", { unread: true }), deps(provider([])));

  assert.equal(running.icon, "working");
  assert.equal(running.unread, undefined);
  assert.equal(finished.unread, true);
});

test("正在查看的会话不显示完成点", () => {
  const item = createSessionSidebarItem(session("s3", { unread: true }), {
    ...deps(provider([])),
    activeChatSessionId: "s3",
  });

  assert.equal(item.active, true);
  assert.equal(item.unread, undefined);
});

test("最近分组的完成点同样遵循进行中与正在查看的隐藏规则", () => {
  const recents = [
    { id: "recent:s1", label: "会话 s1", view: "workspace" as const, sessionId: "s1", updatedAt: 0, active: false },
    { id: "recent:s2", label: "会话 s2", view: "workspace" as const, sessionId: "s2", updatedAt: 0, active: true },
    { id: "recent:s3", label: "会话 s3", view: "workspace" as const, sessionId: "s3", updatedAt: 0, active: false },
  ];
  const items = createRecentSidebarItems(recents, {
    projects: [],
    chatSessions: [session("s1", { unread: true }), session("s2", { unread: true }), session("s3", { unread: true })],
    activeView: "workspace",
    activeProjectId: null,
    chatProvider: provider(["s1"]),
    onOpenProject: () => {},
    onNavigate: () => {},
  });

  assert.equal(items[0]?.unread, undefined);
  assert.equal(items[1]?.unread, undefined);
  assert.equal(items[2]?.unread, true);
});

test("待确认/待回答的会话显示徽标并隐藏完成未读点", () => {
  const approval = createSessionSidebarItem(session("s1", { unread: true }), deps(provider([], { s1: "approval" })));
  const question = createSessionSidebarItem(session("s2", { unread: true }), deps(provider([], { s2: "question" })));

  assert.equal(approval.attention, "approval");
  assert.equal(approval.attentionLabel, "待确认");
  assert.equal(approval.unread, undefined);
  assert.equal(question.attention, "question");
  assert.equal(question.attentionLabel, "待回答");
  assert.equal(question.unread, undefined);
});

test("正在查看的会话不显示待确认/待回答徽标", () => {
  const item = createSessionSidebarItem(session("s3", { unread: true }), {
    ...deps(provider([], { s3: "question" })),
    activeChatSessionId: "s3",
  });

  assert.equal(item.active, true);
  assert.equal(item.attention, undefined);
});

test("最近分组的会话同样显示待处理徽标", () => {
  const items = createRecentSidebarItems(
    [{ id: "recent:s1", label: "会话 s1", view: "workspace" as const, sessionId: "s1", updatedAt: 0, active: false }],
    {
      projects: [],
      chatSessions: [session("s1", { unread: true })],
      activeView: "workspace",
      activeProjectId: null,
      chatProvider: provider([], { s1: "question" }),
      onOpenProject: () => {},
      onNavigate: () => {},
    },
  );

  assert.equal(items[0]?.attention, "question");
  assert.equal(items[0]?.attentionLabel, "待回答");
  assert.equal(items[0]?.unread, undefined);
});

test("侧栏渲染待确认与待回答徽标", () => {
  const markup = renderToStaticMarkup(createElement(SidebarSectionList, {
    ariaLabel: "导航",
    groups: [{
      id: "recent",
      title: "最近",
      items: [
        { id: "approval", label: "等待批准", icon: "newChat", attention: "approval", attentionLabel: "待确认", onClick: () => {} },
        { id: "question", label: "等待回答", icon: "newChat", attention: "question", attentionLabel: "待回答", onClick: () => {} },
      ],
    }],
  }));

  assert.match(markup, /待确认/u);
  assert.match(markup, /待回答/u);
  assert.match(markup, /data-attention="approval"/u);
  assert.match(markup, /data-attention="question"/u);
});

test("工作区卡片包含真实会话数量和可折叠会话", () => {
  const markup = renderToStaticMarkup(createElement(SidebarSectionList, {
    ariaLabel: "导航",
    groups: [{ id: "projects", title: "项目", items: [{
      id: "workspace", label: "main", icon: "codeReview", expanded: true, mainWorktreeLabel: "主工作树", onClick: () => {},
      workspaceCard: { countLabel: "1 个会话", sessionIcons: [], items: [{ id: "session", label: "代码检查", icon: "working", onClick: () => {} }] },
    }] }],
  }));
  assert.match(markup, /data-workspace-card="workspace"/u);
  assert.match(markup, /1 个会话/u);
  assert.match(markup, /role="img" aria-label="主工作树"/u);
  assert.match(markup, /代码检查/u);
  assert.match(markup, /data-state="working"/u);
});

test("收起工作区时保留数量而不显示会话", () => {
  const markup = renderToStaticMarkup(createElement(SidebarSectionList, {
    ariaLabel: "导航",
    groups: [{ id: "projects", title: "项目", items: [{
      id: "workspace", label: "main", icon: "codeReview", expanded: false, onClick: () => {},
      workspaceCard: { countLabel: "1 个会话", sessionIcons: [], items: [{ id: "session", label: "代码检查", icon: "newChat", onClick: () => {} }] },
    }] }],
  }));
  assert.match(markup, /1 个会话/u);
  assert.match(markup, /aria-expanded="false"/u);
  assert.doesNotMatch(markup, /代码检查/u);
});

test("侧栏渲染把 working 图标输出为带旋转样式的 svg", () => {
  const markup = renderToStaticMarkup(createElement(SidebarSectionList, {
    ariaLabel: "导航",
    groups: [{
      id: "recent",
      title: "最近",
      items: [{
        id: "recent:s1",
        label: "会话 s1",
        icon: "working",
        onClick: () => {},
      }],
    }],
  }));

  assert.match(markup, /会话 s1/u);
  assert.match(markup, /class="[^"]*working[^"]*"/u);
});

test("状态标记占用行首图标列时，常态图标只留占位、不叠图形", () => {
  const markup = renderToStaticMarkup(createElement(SidebarSectionList, {
    ariaLabel: "导航",
    groups: [{
      id: "recent",
      title: "最近",
      items: [
        { id: "done", label: "已完成", icon: "newChat", unread: true, actions: createElement("span", null, "操作"), onClick: () => {} },
        { id: "idle", label: "空闲", icon: "newChat", actions: createElement("span", null, "操作"), onClick: () => {} },
      ],
    }],
  }));
  // 有状态的行走 .iconSlotTaken（visibility: hidden）占位，图标列不会让出宽度，标题也不会右移。
  assert.equal((markup.match(/iconSlotTaken/gu) ?? []).length, 1);
  assert.match(markup, /空闲/u);
});

test("侧栏只为完成且未读的行渲染小圆点", () => {
  const markup = renderToStaticMarkup(createElement(SidebarSectionList, {
    ariaLabel: "导航",
    groups: [{
      id: "recent",
      title: "最近",
      items: [
        { id: "done", label: "已完成", icon: "newChat", unread: true, actions: createElement("span", null, "操作"), onClick: () => {} },
        { id: "working", label: "进行中", icon: "working", actions: createElement("span", null, "操作"), onClick: () => {} },
      ],
    }],
  }));

  assert.match(markup, /已完成/u);
  assert.match(markup, /进行中/u);
  // 状态位只出现在该出现的行，且位于标题之前（行首图标列），不占行内空间。
  assert.equal((markup.match(/data-state="done"/gu) ?? []).length, 1);
  assert.equal((markup.match(/data-state="working"/gu) ?? []).length, 1);
  assert.ok(markup.indexOf('data-state="done"') < markup.indexOf("已完成"));
  assert.ok(markup.indexOf('data-state="working"') < markup.indexOf("进行中"));
});
