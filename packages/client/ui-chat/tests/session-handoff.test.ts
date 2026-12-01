// 验证跨 Agent 会话接力：提取最近对话记录、保留执行者/工作树元信息并注入消息上下文。
import assert from "node:assert/strict";
import test from "node:test";
import type { ChatSessionDetail } from "../client/store/chat-types";
import { buildContextualMessage } from "../client/composer/composer-context";
import { formatSessionHandoffTranscript } from "../client/composer/session-handoff";

test("formatSessionHandoffTranscript 提取执行者、工作树与最近对话，并注入到 @ 会话接力上下文", () => {
  const detail: ChatSessionDetail = {
    id: "sess-prev",
    title: "排查鉴权回归",
    projectId: "p1",
    sectionId: null,
    agentId: "cli:codex",
    worktree: { id: "wt-1", projectId: "p1", branch: "fix/auth", path: "/repo-auth", repositoryRoot: "/repo" },
    pinned: false,
    archived: false,
    messageCount: 2,
    createdAt: 1,
    updatedAt: 2,
    messages: [
      { id: "m1", role: "user", content: "先检查 token 校验边界", createdAt: 1 },
      { id: "m2", role: "assistant", content: "已定位到 refreshToken 过期未清缓存", status: "done", createdAt: 2 },
    ],
  };

  const preview = formatSessionHandoffTranscript(detail);
  assert.match(preview, /cli:codex/);
  assert.match(preview, /fix\/auth/);
  assert.match(preview, /refreshToken 过期未清缓存/);

  const contextual = buildContextualMessage("请接着补完单测并修复缓存清理", [
    { id: "session-sess-prev", kind: "session", label: detail.title, detail: "2 messages", contentPreview: preview },
  ]);
  assert.match(contextual, /跨 Agent 会话接力：排查鉴权回归/);
  assert.match(contextual, /refreshToken 过期未清缓存/);
  assert.match(contextual, /请接着补完单测并修复缓存清理/);
});
