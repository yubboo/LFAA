# 智能体聊天与 CLI 打开方式

- 状态：负责人于 2026-12-02 确认方案并同意开工；实施与验收进行中。
- 日期：2026-12-02（Asia/Shanghai）。
- 目标：让外部 CLI 智能体按照全局默认或单独设置，在中间区域以现有聊天或真实交互式 CLI 打开；会话迁移遵循 Orca 对视图切换、fork 和恢复的区别。

## 调研与参考

- 关键词：`agent open mode`、`terminal pane chat`、`native chat CLI fork`、`PTY xterm`；查阅日期 2026-12-02。
- LFAA 现有实现：`packages/client/ui-chat/client/settings/CliAgentsPanel.tsx` 已有全局设置；`packages/host/web-server/src/cli-agents/store.ts` 已保存全局和单项模式，但启动入口尚未消费。`packages/client/ui-terminal` 与 `packages/host/terminal` 已有 xterm.js、node-pty、WebSocket 与断线重连；`Workspace-Tool-Pane.tsx` 已在中间区复用终端。当前普通终端按 sessionId 复用、默认最多四个、回放有界；关标签路径尚未验证实际回收。聊天的 Codex thread 映射包括账户和 cwd，其他聊天执行器不具备同等已验证映射。
- [Orca settings](https://github.com/stablyai/orca/blob/28efe0846743848351721a36054d68e34ab0ecee/src/renderer/src/components/settings/agents/surfaces/AgentDefaultSurfaceSection.tsx#L182-L192)、[terminal view toggle](https://github.com/stablyai/orca/blob/28efe0846743848351721a36054d68e34ab0ecee/src/renderer/src/components/terminal-pane/chat/use-terminal-pane-chat-state.ts#L196-L225)、[native chat fork](https://github.com/stablyai/orca/blob/28efe0846743848351721a36054d68e34ab0ecee/src/renderer/src/components/tab-bar/session-actions/native-chat-cli-fork-run.ts#L188-L224)、[per-agent resume arguments](https://github.com/stablyai/orca/blob/28efe0846743848351721a36054d68e34ab0ecee/src/shared/agent-launch/startup/agent-resume-argv.ts)（本机检出的 commit `28efe0846743848351721a36054d68e34ab0ecee`，MIT）：参考全局与单 Agent 设置、新启动生效，以及按底层执行模型区分视图切换与会话 fork；CLI 恢复参数和可 fork 能力按 Agent 分别核验，不照抄实现。
- [xterm.js](https://github.com/xtermjs/xterm.js)（现有 `@xterm/xterm` 6.0.0、`@xterm/addon-fit` 0.11.0，MIT）与 [node-pty](https://github.com/microsoft/node-pty)（现有 1.1.0，MIT）：前者负责终端显示及尺寸，后者提供真实双向伪终端。均已安装，复用现有版本，不新增依赖；具体 Windows ConPTY、许可及安全公告在实施前再次核验。
- 参考基座 DeepSeek Harness 本机 commit `4b399c39a6d1479cd84ca591b4d7c88e24d38a96` 的 `packages/client/ui-sidebar-terminal` 与 `packages/shell/tool-pwsh-persistent`；其 PTY 和终端有可参考的生命周期与主题测试，但不具备本需求的聊天/CLI 模式路由，不能直接替换现有实现。
- 候选比较：① 在已有 PTY/终端与智能体配置之上扩展受控启动、独立标签和恢复契约，保留 LFAA 的聊天实现；② 自建第二套终端或用普通进程管道模拟 CLI。采用①：可复用已安装依赖与组件，真正支持交互；②会重复终端能力，普通管道也无法完整承载 TUI。结构化聊天直接改为终端承载型聊天会替换现有聊天执行体系，暂不采用。

## 交互与边界

1. 设置中心复用现有行式分段控件：设置全局「聊天 / 终端」，支持聊天的每个 CLI 智能体可单独选择「跟随默认 / 聊天 / 终端」；单项优先。仅支持终端的 CLI 固定使用终端。内置非 CLI 智能体继续使用聊天。
2. 设置改变影响之后新打开的智能体，不自动转换已打开的标签。用户从启动菜单选择已安装的 Agent 时，按有效模式创建聊天，或在中间区域打开独立 CLI 标签并实际启动该 Agent。未安装、不可执行和启动失败须呈现真实错误。
3. 会话迁移按 Orca 语义区分：若同一 PTY 产生的终端承载型聊天具备可用的聊天视图，切换只改变视图；对 LFAA 已有的独立结构化聊天，只有在 Agent 支持 fork 且持有可信 provider 会话标识时，提供「在新 CLI 中继续」，建立历史副本、新 provider 会话 ID，原聊天保留。禁止无提示改成空会话。
4. CLI 向聊天续接需要 provider 标识、账户、工作树和适配器均匹配，并排除两个活动写入者；需要关闭的运行中 CLI 应先安全结束并等待退出，再恢复。只对经真实验证的 Agent 显示入口；不支持或历史缺失时说明原因。现有 Codex 映射可作为起点；Claude、Antigravity 和历史聊天是否有足够信息须逐项验证，不假定均可恢复。
5. 新 CLI 标签有独立身份，多个 Agent 和同 Agent 多个会话不得复用同一个通用终端；绑定实际项目或工作树目录及选定账户。刷新时重连存活 PTY；关闭 CLI 标签结束其进程并回收资源。Host 重启后的恢复通过受支持的 provider 会话机制进行，不声称 PTY 本身跨重启存活。
6. CLI 的权限、认证和交互由对应 CLI 的实际设置决定，不能把聊天权限模式伪装成等价保护；不自动加入跳过审批的参数。多项目、跨工作树、账户切换、Windows `.cmd`、启动失败与不支持情况都须可见且可验证。

## 预计文件与契约

- `packages/client/ui-chat/client/settings/CliAgentsPanel.tsx`、`settings/cli-agents-client.ts`：全局和单 Agent 设置及继承状态。
- `packages/host/web-server/src/cli-agents/{catalog,store,runner}.ts`、`handlers/handlers-cli-agents.ts`：配置继承、兼容旧设置、检测受支持能力与受控启动；旧配置中已有的显式值不静默覆盖。因旧数据未区分自动默认和显式选择，迁移按保留已保存值处理，并允许用户改回跟随默认。
- `packages/client/ui-chat/client/conversation/ChatNewTabMenuContent.tsx`、工作区标签 store 与类型：按设置路由、增加独立 CLI 标签及持久化，绑定项目和工作树；`Workspace-Tool-Pane.tsx` 等渲染真实终端。
- `packages/client/ui-terminal`、`packages/host/terminal`、Host 装配和网关契约：以受控 Agent ID 和服务端可信上下文建立 CLI 会话；客户端不得提交任意命令、账户凭据或任意 cwd。定义启动一次、重连、尺寸、退出和显式回收的协议，复用现有终端且不破坏普通终端。
- `packages/host/web-server/src/cli-agents/codex-thread-store.ts` 及各 Agent 适配器：按 provider 能力保存/获取恢复身份，实施前确认实际 CLI fork/resume 行为和账户隔离；不兼容的 Agent 不暴露假切换。
- 对应包的中英文 README、契约、测试、截图任务及日志按实际变更同步；涉及新增文件时执行 `pnpm map:sync`。

## 实施顺序与验收

1. 先为配置继承和旧数据迁移、Agent 启动能力及会话身份定义契约并补测试；校验并发、未安装、禁用和账户隔离。
2. 扩展 PTY 服务与标签生命周期，验证同一工作区多 Agent 隔离、项目/工作树 cwd、首次启动只执行一次、刷新重连、关闭回收和 Host 重启后的真实行为。
3. 接入设置和启动菜单；对每个已支持的聊天 Agent 验证原生聊天与 CLI 的新建、输入、输出及退出。明确测试 Windows，并按可用环境验证其他平台。
4. 实现经验证的 fork/恢复路径，覆盖原聊天保留、不同账户/工作树拒绝、缺失会话身份、正在运行、进程退出和失败不丢历史；不支持时可解释。
5. 执行项目要求的 `pnpm check`、`pnpm lint`、`pnpm readme:pair`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm probe:boot`、`pnpm probe:loader`、`pnpm verify:web`；截图与内置浏览器实测设置、双主题、窄屏、CLI 键盘交互及跨模式行为，记录真实结果。

## 风险、审批与回滚

- 级别 A1；涉及多包契约、真实本机进程和 UI 状态。现有工作树有多处并行未提交修改，实施前需重新检查并保留。
- CLI 会按用户账户和该 CLI 配置执行操作；复用现有本地终端权限边界与令牌，不扩大网络或凭据暴露面。不得从截图中的命令推断用户同意跳过权限检查。
- 回滚关闭新启动路由与迁移入口，保留原有聊天和普通终端；配置新增字段采用可兼容格式，原聊天数据和 provider 历史不删除。运行中的 CLI 回收与配置回退须实测。
