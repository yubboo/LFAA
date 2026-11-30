# DEV-000708 Codex 持久会话与输入框 Agent 派委

- 日期：2026-11-30 17:13（Asia/Shanghai，UTC+08:00）
- 类型：功能完善
- 状态：Codex CLI 与输入框顺序派委已在本地 LFAA 页面实测；Web 自动验收 34/34 通过。完整仓库门禁结果见对应 dev-log。

## 调研与参考

- 检索本仓 `cli-agents`、`agent-group`、composer `#` / `@` 与已有成员选择器；确认已有群聊编排、SSE、审批和活动流可复用，不需另建调度器。
- Codex 官方 app-server 文档：https://developers.openai.com/codex/app-server/；本机 CLI 0.172.0 的协议定义核对 `thread/start`、`thread/resume`、`turn/start`、`turn/interrupt` 与审批事件。
- CodexHost：https://github.com/BytePioneer-AI/codex-host，commit `ae26a1b385865bedacff18e68b714937ee374f48`，LGPL-3.0。借鉴 composer 内选择 Agent 的交互，不复制实现代码。
- DeepSeek Harness：https://github.com/deepseek-ai/deepseek-harness，commit `841f76d3c51966375ebed9b25512ebce4ac02079`，MIT。核对 Cordis 与 Agent Loop 边界，不引入其代码或依赖。

## 更新内容

- Codex CLI 使用官方 app-server 持久 thread，支持多轮、流式回复、停止与现有审批 UI；测试模型 `gpt-6-luna`。
- Agent 成员入口放进聊天输入框，输入 `#` 可选成员；`#` 与 `@` 按文本顺序复用 LFAA 现有群聊与 SSE 通道。
- 选择器支持 Portal、首帧定位、Esc/外部点击关闭与回焦，并通过 390px 窄屏验收。

## 验收记录

- LFAA 内置浏览器中，连续两轮 Codex 分别返回 `CODEX-LUNA-1` 与 `CODEX-LUNA-2`，消息模型均显示 `gpt-6-luna`。
- `#codex #小鱼` 按顺序完成 Codex 与小鱼两位成员的实际发言。
- Agent 选择器与 `#codex` 在深色、浅色及 390px 截图均正常；`pnpm ui:shot --only=app-agent-picker,app-agent-dispatch` 6/6、`pnpm verify:web` 34/34 通过。
- 热更新期间曾出现一次 Hook 顺序提示，冷刷新后消失且最终冷刷新未复现；重启后首个快照也曾短暂显示本机令牌提示，随后原会话恢复，Console 无错误或警告。最新页面中输入框协作选择器可正常打开、收起。细节与限制见 DEV-000708 验收记录。
- 17:59 收尾复验发现单选 Codex CLI 曾被默认 `deepseek-flash` 覆盖；修复后真实页面返回 `CODEX-SINGLE-ROUTED-LUNA`，显示 `Codex · gpt-6-luna`。另补了默认模型省略和显式 CLI 覆盖回归（9/9）。这次真实页面运行发生在最后一处显式 CLI 优先级保护之前；该保护后的浏览器复核和 Codex + 小鱼最终复测留待次日，不将它们记作已验收。

详细方案、实现边界、测试与完整变更文件清单见 `docs/plans/codex-cli-and-hash-delegation.md` 和 `docs/dev-log/000601-000800.md` 的 DEV-000708。
