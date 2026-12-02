// 验证 Agent 品牌图标标识归一化与核心品牌（Claude / Codex / Pi / DeepSeek / Antigravity / Copilot / OpenCode）SVG 渲染。
import assert from "node:assert/strict";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

const { AgentBrandIcon, normalizeAgentIconId } = await import("../client/index");

test("normalizeAgentIconId 正确去除 cli: 前缀并归并别名", () => {
  assert.equal(normalizeAgentIconId("cli:claude"), "claude");
  assert.equal(normalizeAgentIconId("claude-code"), "claude");
  assert.equal(normalizeAgentIconId("cli:codex"), "codex");
  assert.equal(normalizeAgentIconId("cli:dsh"), "dsh");
  assert.equal(normalizeAgentIconId("deepseek-harness"), "dsh");
  assert.equal(normalizeAgentIconId("antigravity"), "agy");
  assert.equal(normalizeAgentIconId("github-copilot"), "copilot");
  assert.equal(normalizeAgentIconId(null), "xiaoyu");
});

test("核心品牌 Agent 渲染真实品牌 SVG 字形，未知 Agent 回退首字母图标", () => {
  const claude = renderToStaticMarkup(createElement(AgentBrandIcon, { agentId: "cli:claude", size: 16 }));
  assert.match(claude, /#D97757/u);

  const codexGlyph = renderToStaticMarkup(createElement(AgentBrandIcon, { agentId: "cli:codex", size: 16 }));
  assert.match(codexGlyph, /viewBox="0 0 24 24"/u);

  const codexBadge = renderToStaticMarkup(createElement(AgentBrandIcon, { agentId: "cli:codex", size: 16, variant: "badge" }));
  assert.match(codexBadge, /fill="currentColor"/u);

  const pi = renderToStaticMarkup(createElement(AgentBrandIcon, { agentId: "cli:pi", size: 16 }));
  assert.match(pi, /viewBox="0 0 800 800"/u);

  const dsh = renderToStaticMarkup(createElement(AgentBrandIcon, { agentId: "cli:dsh", size: 16 }));
  assert.match(dsh, /#4D6BFE/u);

  const custom = renderToStaticMarkup(createElement(AgentBrandIcon, { agentId: "my-bot", size: 16 }));
  assert.match(custom, />M<\/text>/u);
});
