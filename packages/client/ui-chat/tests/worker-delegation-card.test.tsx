// 验证持久多 Agent Worker 委派卡片的参数解析、状态文案与按钮渲染。
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AgentStepItem } from "../client/store/chat-types";
import { WorkerDelegationCard, isWorkerDelegationStep, parseWorkerDelegationStep } from "../client/conversation/Worker-Delegation-Card";

// Node tsx 测试环境兼容经典 JSX 全局 React 引用。
(globalThis as unknown as { React?: typeof React }).React = React;

test("parseWorkerDelegationStep 正确解析跨执行器、工作树分支与子会话 ID", () => {
  const step: AgentStepItem = {
    id: "step-1",
    iteration: 1,
    phase: "act",
    status: "done",
    title: "派发持久子会话 Worker",
    toolName: "delegate_worker",
    argsPreview: JSON.stringify({ task: "审查鉴权改动", agentId: "cli:codex", worktreeBranch: "review-auth" }),
    resultPreview: JSON.stringify({
      delegationId: "del_abc",
      childSessionId: "child-99",
      agentId: "cli:codex",
      task: "审查鉴权改动",
      worktree: { branch: "review-auth" },
      status: "running",
    }),
    timestamp: Date.now(),
  };
  assert.equal(isWorkerDelegationStep(step), true);
  const parsed = parseWorkerDelegationStep(step, true);
  assert.equal(parsed.delegationId, "del_abc");
  assert.equal(parsed.childSessionId, "child-99");
  assert.equal(parsed.agentLabel, "Codex");
  assert.equal(parsed.worktreeBranch, "review-auth");
  assert.equal(parsed.status, "running");

  const html = renderToStaticMarkup(<WorkerDelegationCard step={step} isZh onOpenSession={() => {}} />);
  assert.match(html, /Codex/);
  assert.match(html, /review-auth/);
  assert.match(html, /审查鉴权改动/);
  assert.match(html, /停止/);
  assert.match(html, /打开会话/);
});
