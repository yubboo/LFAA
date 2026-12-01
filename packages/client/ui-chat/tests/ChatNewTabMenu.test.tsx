// 验证中央聊天新建入口的无障碍名称与触发器标记。
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ChatClientStore } from "../client/store/chat-store";

(globalThis as { React?: typeof React }).React = React;

const { ChatNewTabMenu } = await import("../client/conversation/ChatNewTabMenu");

test("新建标签触发器有可访问名称并使用锚点浮层语义", () => {
  const html = renderToStaticMarkup(createElement(ChatNewTabMenu, {
    store: {} as ChatClientStore,
    isZh: true,
    newChatLabel: "新聊天",
    onOpenWorkbenchPanel: () => undefined,
    onOpenAgentSettings: () => undefined,
  }));
  assert.match(html, /aria-label="新建聊天标签"/u);
  assert.match(html, /aria-haspopup="dialog"/u);
});
