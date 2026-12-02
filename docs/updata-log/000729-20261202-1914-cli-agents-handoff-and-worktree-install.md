# 000729｜CLI 代理 Phase C：跨 Agent 无损上下文交接（Handoff）与 Worktree 一键安装闭环

- 日期：2026-12-02 19:14（UTC+08:00）
- 对应日志：`DEV-000730`（`docs/dev-log/000601-000800.md`）
- 关联方案：`docs/plans/multi-agent-host-repositioning.md`

## 变更摘要

- **跨 Agent 无损上下文交接（Lossless Handoff）**：新增 `packages/host/web-server/src/cli-agents/handoff.ts` 并接入 `runner.ts` / `runtime.ts`；在会话中途切换外部 CLI Agent 且目标 Agent 尚无原生会话线程时，首轮自动装配会话摘要、未完成待办、最近去重对话记录与 `git status --short` 摘要，实现“换脑不失忆”，同一 Agent 后续轮次不重复注入。
- **Composer 发言者标签完善**：补全 `SessionMembersPicker.tsx` 中 `DeepSeek Harness`、`Goose`、`Pi`、`GitHub Copilot CLI`、`ZCode (GLM)` 等外部 CLI 代理显示名。
- **Worktree 派活一键安装闭环**：在创建工作树弹窗 `WorktreeAgentPicker` 底部新增 `WorktreeQuickInstallStrip`，可直接触发未安装 CLI 代理的一键受管安装（复用 Phase A SSE 进度流），安装完成后自动启用并选中。

## 验证结果

- CLI 代理单元测试 15/15 通过；`pnpm check`、`pnpm check:arch`、`pnpm typecheck`、`pnpm lint`（957 文件 0 问题）与 `pnpm build` 全量通过。
- 已重启最新 `pnpm lfaa web`（`http://127.0.0.1:5173/`）并通过内置浏览器完成创建工作树弹窗深浅双主题实测（0 控制台报错、0 失败请求）。
