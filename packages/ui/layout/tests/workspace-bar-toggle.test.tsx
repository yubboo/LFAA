// 验证工作区顶栏的展开/收起入口统一由共享 PanelToggleButton 渲染：文案、展开状态与右栏隐藏规则保持一致。
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

const { WorkspaceBar } = await import("../client/shell/WorkspaceBar");
const { locales } = await import("../client/locales");

/** 顶栏所需的最小属性集合，其余用默认值。 */
const baseProps = {
  locale: locales.zh,
  title: "首页",
  leftOpen: true,
  leftDragCollapsed: false,
  hasRightColumn: true,
  rightOpen: false,
  rightDragCollapsed: false,
  onToggleLeft: () => {},
  onToggleRight: () => {},
};

test("顶栏左栏按钮使用共享折叠组件并反映展开状态", () => {
  const markup = renderToStaticMarkup(createElement(WorkspaceBar, baseProps));
  assert.match(markup, /data-side="left"/u);
  assert.match(markup, /data-expanded="true"/u);
  assert.match(markup, /aria-label="收起左二会话项目菜单栏"/u);
  assert.match(markup, /data-side="right"/u);
});

test("收起左栏后按钮切换为展开文案", () => {
  const markup = renderToStaticMarkup(createElement(WorkspaceBar, { ...baseProps, leftOpen: false }));
  assert.match(markup, /data-expanded="false"/u);
  assert.match(markup, /aria-label="展开左二会话项目菜单栏"/u);
});

test("三栏视图不渲染右栏切换按钮", () => {
  const markup = renderToStaticMarkup(createElement(WorkspaceBar, { ...baseProps, hasRightColumn: false }));
  assert.doesNotMatch(markup, /data-side="right"/u);
});

test("顶栏复用共享胶囊外壳，不再是一条自带底分割线的平栏", () => {
  const markup = renderToStaticMarkup(createElement(WorkspaceBar, baseProps));
  // 胶囊本体来自 @lfaa/ui-primitives 的 CapsuleBar，这里只挂栏位专用的内边距类。
  assert.match(markup, /<header class="workspaceBar"><div class="capsule barCapsule">/u);
  // 左右两组动作仍各自成组，胶囊负责两端分布。
  assert.equal(markup.match(/class="barGroup"/gu)?.length, 2);
});

test("中央内容插槽位于胶囊左右两组控件之间", () => {
  const markup = renderToStaticMarkup(createElement(WorkspaceBar, {
    ...baseProps,
    centerContent: [createElement("span", { key: "tabs", "data-testid": "chat-tabs" }, "聊天标签")],
  }));
  const leftGroup = markup.indexOf('class="barGroup"');
  const centerSlot = markup.indexOf('class="barCenter"');
  const rightGroup = markup.lastIndexOf('class="barGroup"');

  assert.ok(leftGroup < centerSlot && centerSlot < rightGroup);
  assert.match(markup.slice(centerSlot, rightGroup), /data-testid="chat-tabs"/u);
});

test("空白标题不保留标题操作控件的间距", () => {
  const markup = renderToStaticMarkup(createElement(WorkspaceBar, {
    ...baseProps,
    title: "",
    titleActions: [{ id: "empty-mode", render: () => createElement("span") }],
  }));

  assert.doesNotMatch(markup, /class="barTitleActions"/u);
});
