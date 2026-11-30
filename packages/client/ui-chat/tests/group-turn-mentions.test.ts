// 验证群聊派委解析：标签只映射当前成员，按文本顺序去重并兼容既有 @ 提及。
import assert from "node:assert/strict";
import test from "node:test";
import { extractGroupMentions } from "../client/store/group-turn-stream";

const members = ["cli:codex", "xiaoyu"];

test("按文本顺序把 # Agent 标签映射到当前会话成员", () => {
  assert.deepEqual(extractGroupMentions("先由 #codex 分析，再让 #小鱼", members), ["cli:codex", "xiaoyu"]);
});

test("重复标签只派发一次", () => {
  assert.deepEqual(extractGroupMentions("#codex #小鱼 #codex", members), ["cli:codex", "xiaoyu"]);
});

test("未知标签不接受任意成员 ID", () => {
  assert.deepEqual(extractGroupMentions("#admin #unknown-agent", members), []);
});

test("继续支持按文本顺序解析既有 @ 提及", () => {
  assert.deepEqual(extractGroupMentions("@小鱼 先看一下，@codex 再实现", members), ["xiaoyu", "cli:codex"]);
});
