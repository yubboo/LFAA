# 000728｜CLI 代理 Phase B：通用 ACP 协议适配层与自定义 CLI 注册

- 日期：2026-12-02 19:06（UTC+08:00）
- 对应日志：`DEV-000729`（`docs/dev-log/000601-000800.md`）
- 关联方案：`docs/plans/multi-agent-host-repositioning.md`

## 变更摘要

- **通用 ACP 进程池与协议适配器**：将 `agy-acp-pool.ts` 抽象为通用 `AcpClientPool`（`adapters/acp-client-pool.ts`）与 `CliAgentAdapter` 注册表（`adapters/registry.ts`），统一路由 `native-app-server`、`acp`、`stream-json` 与 `pty-only` 四条协议轨。
- **多 Agent 聊天直连**：为 `OpenCode`（`opencode acp`）、`DeepSeek Harness`（`dsh --profile acp`）与 `Goose`（`goose acp`）打通原生 ACP 流式聊天直连（`supportsChat: true`），设置页展示 `ACP` 协议徽章。
- **自定义 CLI 代理注册**：支持通过 `~/.lfaa/cli-agents.json` 与设置中心「自定义代理」表单注册/移除任意 ACP 或仅终端 CLI 代理（兼容 PATH 命令与绝对路径），无需改代码即可接入新 Agent。

## 验证结果

- CLI 代理单元测试 12/12 通过；`pnpm check`、`pnpm check:arch`、`pnpm typecheck`、`pnpm lint`（955 文件 0 问题）与 `pnpm build` 全量通过。
- 已重启本地 `pnpm lfaa web`（`http://127.0.0.1:5173/`）并通过内置浏览器完成深浅双主题与自定义代理增删闭环实测（0 控制台报错）。
