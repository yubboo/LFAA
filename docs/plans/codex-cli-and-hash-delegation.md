# Codex CLI 持久会话与输入框 Agent 派委

> 状态：负责人已确认实施；Codex CLI 优先，Antigravity ACP 后续接入。

## 1. 目标

完成两条连续能力：

1. 用 Codex 官方 `app-server` 替换 LFAA 中 Codex 的单轮 `codex exec` 聊天适配，保留 `codex exec` 给其他 CLI 的既有路径；Codex thread 与 LFAA 会话关联，支持多轮、流式事件、停止和既有审批 UI。
2. 把 Agent 成员选择移入聊天输入框工具栏；输入 `#` 搜索/选择成员，并复用现有 Agent 群会话、群聊流、Codex runner 与右侧子 Agent 活动展示，按 `#` 指定的成员顺序派发。

不在本轮重写 LFAA 子 Agent 调度，也不实现 Antigravity；Antigravity 后续按官方 ACP 接入。

## 2. 调研与参考

- 问题与关键词：`Codex app-server thread resume approval stdio`、`CodexHost harness agent selector composer`、`DeepSeek Harness Cordis session agent loop`、本仓 `cli-agents`、`agent-group`、`subagent` 与 composer `#`/`@` 触发链。查阅日期：2026-11-30。
- 本仓现有代码：`packages/host/web-server/src/cli-agents/runner.ts` 当前每轮启动 `codex exec --json`，不传历史或 thread id；`packages/core/agent-group` 和 `packages/client/ui-chat/client/store/group-turn-stream.ts` 已有共享会话、按成员顺序调度、SSE 流和停止；`SessionMembersPicker` 已能读写会话成员；子 Agent 已有隔离、并发上限、停止与流式状态。
- Codex 官方 app-server 文档：https://developers.openai.com/codex/app-server/，查阅日期 2026-11-30；本机 `codex-cli 0.172.0` 生成的协议定义确认存在 `thread/start`、`thread/resume`、`turn/start`、`turn/interrupt`、模型列表及命令/文件审批请求。Codex 模型目录含 `gpt-6-luna`，本机当前 Codex 配置也使用该模型。
- OpenAI Codex 平台文章：https://developers.openai.com/blog/codex-as-a-platform，查阅日期 2026-11-30；用于确认交互式产品应走 app-server 持久线程，而非将一次性 exec 包装成长期会话。
- CodexHost：仓库 https://github.com/BytePioneer-AI/codex-host ，查阅 commit `ae26a1b385865bedacff18e68b714937ee374f48`（2026-11-30），LGPL-3.0。只参考在输入框选择 Harness、分离 Agent 与模型选择、复用原生 Harness 会话的做法；不复制其实现代码，避免把 LGPL 代码引入 LFAA。
- DeepSeek Harness：仓库 https://github.com/deepseek-ai/deepseek-harness ，查阅 commit `841f76d3c51966375ebed9b25512ebce4ac02079`（2026-11-30），MIT。参考 Cordis 插件边界、既有 Agent Loop / session event 的组织，不导入 DSH 代码或增加平行调度包。
- Antigravity 官方 ACP 文档：https://antigravity.google/docs/cli/acp，查阅日期 2026-11-30。后续作为 Antigravity CLI 的标准协议入口；本轮 Codex 优先。

### 候选方案与取舍

| 问题 | 方案 A | 方案 B | 结论 |
| --- | --- | --- | --- |
| Codex 对话 | 继续调用 `codex exec` 并自行重放历史 | 官方 `app-server` thread/resume + turn 协议 | 选 B；直接复用 Codex 的持久会话、模型、流式、取消和审批能力，不造 transcript/session 层 |
| Agent 派委 | 新建调度 API / 队列 / 子 Agent store | 复用现有 Agent 群会话、SSE 与子 Agent 展示 | 选 B；仅为 `#` 补齐输入触发和已有群聊 mention 解析 |
| Agent 入口 | 保留顶栏成员弹窗 | 移入 composer，与输入区内的 Agent / 模型选择并列 | 选 B；对应负责人截图中的 CodexHost 交互 |
| 外部依赖 | 引入新的 Codex SDK 或复制 CodexHost 适配代码 | 调用已安装 Codex CLI 的官方 app-server 协议 | 选 B；不增加依赖，不引入 LGPL 实现 |

### 适配、安全与维护

- Codex CLI 未安装或协议握手失败时，显示清晰错误；不退化为伪流式文本或静默切到其他模型。
- 把 LFAA 权限映射到 Codex sandbox / approval policy；命令与文件审批通过现有会话审批事件交给用户，禁止把 `ask` 改成自动放行。
- 线程键包含 LFAA session、工作目录与受管账户标识，切换账户或项目不会接错上下文；凭据继续由 Codex CLI 自己读取，不读取或复制 token。
- `#` 候选只显示可用的已启用 Agent；提交只把有效的当前会话成员 id 交给群聊编排。
- CodexHost 采用 LGPL-3.0，因此只借鉴交互/架构，不拷贝文件或代码。DSH 采用 MIT，但 LFAA 已有 Cordis 与同类流程，本轮只参考边界与事件组织，不新增 DSH 依赖。

## 3. 实施范围

1. 扩展现有 Codex runner：app-server 初始化、thread start/resume、turn stream、AbortSignal → `turn/interrupt`、当前 Codex 模型/推理强度、命令与文件审批回传、thread id 持久化。
2. 用独立协议适配器解析 JSON-RPC 行帧；只声明本轮用到的最小本机协议类型，不把 CLI 生成的整套代码复制进仓库。
3. 为 `ExternalBackendRunInput` 接入运行模型/推理强度与审批回调；继续通过现有 AgentRun 事件、取消和审批管理器收口。
4. 移动 `SessionMembersPicker` 到 composer 工具栏；新增 `#` Agent 搜索、上下键/回车选择与插入；`#` 与已有 `@` 都解析为当前群成员，按显式顺序复用 `/api/group/runs`。
5. 保留小屏容器查询、现有成员持久化、会话消息与右侧团队活动，不新建调度层。Antigravity ACP 不在本轮。

## 4. 验收

- Codex app-server 多轮复用同一 thread；模型为 `gpt-6-luna` 时创建/续接都保持该模型；delta 与最终回复进入原聊天时间线。
- 停止会中断当前 Codex turn；ask 模式中的命令/文件操作触发现有审批 UI，允许与拒绝均能正确收口。
- 重新打开 LFAA 会话后续接对应 Codex thread；切换 Codex 受管账户或项目后不复用错误 thread。
- composer 内选择 Agent 与输入 `#` 都可完成成员选择；`#Codex #小鱼` 按标记顺序走现有群聊通道并在聊天/工作台显示实际发言者；无效标签不会创建任意成员。
- 内置浏览器边做边验收：可见页面检查候选开合、键盘选择、发送/流式/停止与浅色/深色；自动截图覆盖深色、浅色、窄宽；控制台无新增错误。
- 执行相关单测、类型检查、Lint、Web 构建、`pnpm verify:web` 与必要门禁；报告实际结果，不掩盖既有失败。
