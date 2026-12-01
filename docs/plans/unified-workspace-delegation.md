# 统一工作空间与自然语言多 Agent 委派方案

- 状态：负责人已确认按 Orca 开源架构升级推进（2026-12-01 确认开工）；P1、P2 与 P3 内建子运行基础已落地，当前进入 Orca 架构全面对齐阶段（Workspace-Scoped 标签模型 → WorktreeCard 激活与快捷操作 → Orchestration 跨执行器持久子会话委派 → 全量验收）。
- 日期：2026-12-01（Asia/Shanghai，UTC+08:00）。
- 审批：A1，负责人已确认按 Orca「Workspace-Scoped 标签组 + WorktreeCard + Orchestration Worker」架构分阶段实施；涉及已有记录迁移、权限和持久化时保持向后兼容，不覆盖或删除用户历史数据。
- 方向：负责人明确要求严格对标 Orca 开源架构（`E:\lfaa1\orca`，MIT）并融合 codex-host（`E:\lfaa1\codex-host`，LGPL-3.0 仅参考机制不复制代码）多 Agent 委派能力：取消顶层「聊天 / 工作」模式，中央标签按工作区（`main` / linked worktree / 无项目历史）隔离归属，左二工作区卡片驱动工作区切换与新建，多 Agent 编排以持久父子会话 + 可选独立 worktree 运行；完整保留 LFAA 既有功能、Cordis 插件机制与四栏 Shell。
- 与现有方案关系：[聊天标签](chat-session-tabs.md)、[工作树](../features/worktree.md)、[统一多 Agent 群聊](unified-multi-agent-chat.md)、[Codex CLI 与 `#` 派委](codex-cli-and-hash-delegation.md)仍是现有行为记录；本文若获批准，在本方案明确列出的范围内调整其交互和契约。实施时同步更新受影响文档，不把原有群聊发言称为新的独立会话委派。

## 1. 目标与非目标

用户在统一工作空间用自然语言开始任务，选择或继承项目、工作区与执行者；主 Agent 可在授权范围内判断并委派子任务，结果可追踪和回收。项目、主工作区或工作树、会话、中央标签和右侧上下文共享可验证的身份与运行目录。用户无需配置「审查员」等角色，也不必输入 `#` 才能派委。

保留现有历史、草稿、模型设置、角色与群聊数据，以及工具、浏览器、终端、代码审查等能力；收口重复入口不等于删除数据或底层能力。保留四栏 Shell、插件贡献与浅色/深色主题。普通非 Git 文件夹可以作为项目打开；项目外旧会话继续可访问。此方案不要求复制 Orca 界面或更换 Cordis 架构。

不在本方案中默认自动合并、推送、删除工作树、复制未提交文件、安装依赖或执行项目初始化脚本；不承诺所有第三方 Agent 都支持相同的委派、模型选择、恢复或审批功能。终端/浏览器是否统一到中央标签由后续具体设计评审，现有入口先保留。没有经验证的成本、权限或隔离能力不能在 UI 中声称支持。

## 2. 调研与参考

- 问题与关键词：`workspace worktree session tab selection`、`cross harness agent delegation parent child session`、`git worktree base uncommitted changes`、LFAA 的 `chatgpt codex mode`、`invoke_subagent` 与 `draftWorktree`；查阅日期均为 2026-12-01。
- 本仓：`packages/ui/layout/client/shell/use-workspace-mode-sync.ts` 中模式切换影响草稿项目；`packages/client/ui-chat/client/store/chat-workspace-tabs.ts` 已持久化标签及草稿上下文；`packages/workspace/worktree/src/worktree-service.ts` 已创建和保护工作树；`packages/core/subagent/src/index.ts` 注册派发、消息、查询和停止工具，`packages/core/agent/src/context/agent-context.ts` 已引导复杂任务派发。源码静态分析不能代替端到端验收。
- Orca，本地版本 1.4.214、commit `c343669a94d6c6881103512e1a982450a45ca1a0`：[标签身份](https://github.com/stablyai/orca/blob/c343669a94d6c6881103512e1a982450a45ca1a0/src/shared/workspace-layout/tab-groups/tab-types.ts)、[侧栏激活](https://github.com/stablyai/orca/blob/c343669a94d6c6881103512e1a982450a45ca1a0/src/renderer/src/components/sidebar/workspace-card/activity/use-worktree-agent-activation.ts)、[许可](https://github.com/stablyai/orca/blob/c343669a94d6c6881103512e1a982450a45ca1a0/LICENSE)。MIT；只借鉴对象关系和失败处理，不复制 Electron 实现或增加依赖。此为本地快照，不宣称为远端最新版本。
- codex-host，本地 commit `cdd2622bee19a16b549233585604c555d1fc4388`：[委派说明](https://github.com/BytePioneer-AI/codex-host/blob/cdd2622bee19a16b549233585604c555d1fc4388/apps/wiki/docs/agents/delegation.md)、[工作树边界](https://github.com/BytePioneer-AI/codex-host/blob/cdd2622bee19a16b549233585604c555d1fc4388/docs/architecture/delegation-worktrees.md)、[运行协调](https://github.com/BytePioneer-AI/codex-host/blob/cdd2622bee19a16b549233585604c555d1fc4388/packages/host-runtime/src/harness-delegation-coordinator.ts)、[许可](https://github.com/BytePioneer-AI/codex-host/blob/cdd2622bee19a16b549233585604c555d1fc4388/LICENSE)。LGPL-3.0；仅参考行为与契约，独立适配、不复制实现代码；如拟复制须先做许可审查并取得负责人批准。技术上提供模型可调用的委派接口，不能据此推断所有任务都会自主委派。
- DeepSeek Harness，本地 commit `687f282e8625c6b8d11ff58211a90524be2e4317`：[仓库](https://github.com/deepseek-ai/deepseek-harness/tree/687f282e8625c6b8d11ff58211a90524be2e4317)，MIT；参考 Cordis 服务与插件分界，不引入平行运行时。
- [Git worktree 官方文档](https://git-scm.com/docs/git-worktree)，查阅 2026-12-01：工作树关联同一仓库但有独立检出；起点可以是指定 ref，不能假设 `main` 存在。工作树是文件检出隔离，不是安全沙箱。
- 依赖与维护：本次不提议新增依赖。参考仓库的本地快照可读，但本次未完成上游维护活跃度、版本兼容和安全公告的全面核验；任何代码或依赖引入前必须补查并记录，不能把截图或本地版本当作安全证明。

### 候选方案与结论

| 问题 | 候选 A | 候选 B | 结论 |
| --- | --- | --- | --- |
| 用户入口 | 保留聊天/工作两套状态 | 一套工作空间，项目可选，聊天是工作过程 | 选 B；消除模式切换导致草稿解绑，同时保留无项目会话。 |
| 状态归属 | 左二、标签和右栏各自保存当前项目 | 会话/草稿拥有上下文，活动标签是焦点，其他区域投影 | 选 B；复用现有会话与标签 store，跨包经公开契约通讯。 |
| 多 Agent | 把群聊顺序发言改名为派委 | 保留群聊，另建立有父子关系的异步委派能力 | 选 B；先复用内部 subagent，再增量接入独立执行器，不伪装并发。 |
| 并行写入 | 所有子任务共享目录且默认可写 | 只读可共享；写入需串行/明确分工，或独立工作树 | 选 B；工作树使用需明确起点与目录，实际隔离由 Host 验证。 |
| 第三方代码 | 复制 Orca/codex-host 实现 | 学习机制，在 LFAA 现有边界中独立适配 | 选 B；避免框架耦合与 LGPL 复制风险。 |

## 3. 用户流程与状态归属

1. 左二选择项目，可打开其主工作区或已有工作树；普通文件夹没有新建工作树操作。未选择项目也可保留历史中的无项目会话。
2. 在所选工作区新建会话，中央打开草稿标签；草稿携带项目、实际工作区、执行者和能力配置。用户可以自然语言询问或交办工作，不出现「聊天 / 工作」切换。
3. 创建工作树时选择可用的本地起点，显示实际 ref、基线提交、目标分支和目录；创建成功后将草稿绑定到该工作树。不能假设主工作区的分支叫 `main`，也不能静默把主工作区未提交改动复制过去。
4. 左二点击已有会话时激活所属工作区和会话标签；中央切标签时，左二选中相应会话，右侧文件、终端和审查按有效运行根展示。不存在的项目或工作树必须明确报错，不静默切回主目录。
5. 关闭中央标签不删除会话、不自动取消后台任务；再次从左二打开应回到同一会话。关闭最后一个标签保持可恢复空态。删除会话、取消任务、移除项目、删除工作树分别是独立操作。
6. 主 Agent 根据当前工具能力与授权决定直接处理或派委；明确的用户指令优先。子任务呈现执行者、任务摘要与状态，可打开、追问、停止或处理用户审批；已完成结果需由主 Agent 实际读取，再汇总或继续处理。发起失败、不可用、等待审批和中断均应真实显示。

### 身份和状态契约（严格对齐 Orca WorkspaceLayoutModel，向后兼容现有类型）

- `workspaceKey` 唯一标识一个工作区：`project:${projectId}:main`（项目主工作区）、`project:${projectId}:wt:${worktreeId}`（独立工作树）、`standalone`（无项目历史会话）。主工作区不伪装为新建的 linked worktree。
- 中央标签按 `workspaceKey` 分桶管理（对标 Orca `workspaces[worktreeId]`）：每个工作区维护自己的打开标签列表与 `activeTabIdByWorkspace[workspaceKey]`；`activeWorkspaceKey` 为当前激活工作区的单一事实源。切换工作区卡片只切换当前工作区标签组与右侧运行根，关闭标签只在同一工作区内回退相邻标签。
- `Tab` 契约保留 `kind: "session" | "draft"` 并携带所属 `workspaceKey`（可选兼容旧版 v1 持久化自动迁移），预留 `contentType` 扩展位以承接后续工作区级终端/审查/浏览器标签。
- 持久会话拥有 `sessionId`、可选项目/工作树、执行者及已有模型/能力快照；草稿在首发创建会话成功后原子替换关联，失败保留草稿，不创建重复会话。
- 单一活动工作区与标签选择由现有 ChatStore/Workbench 公开契约协调；左二和右栏为该状态的投影，不得维护相互覆盖的第二套选中事实。标签焦点切换不重写已有会话的项目或工作树。
- 独立委派记录（对标 Orca Orchestration Dispatch/Worker + codex-host 委派）至少包含 `delegationId`、请求去重标识、父会话/父运行 ID、子会话 ID（创建后）、执行器 ID、任务、项目 ID、工作树或运行目录、状态、时间和结果引用；状态覆盖 `queued` / `running` / `waiting_user` / `completed` / `failed` / `stopped` / `unknown`。
- 不把进程内 subagent ID 当成持久会话 ID；群聊成员、内部子运行与跨执行器子会话保留各自身份。重复请求按稳定请求 ID 和参数校验去重，状态不确定时不得盲目重复执行。
- 外部 Agent 的模型选择由适配器声明可用能力；不支持时使用其自身配置并明确展示，不把内部模型选项强加给外部执行器。

## 4. 委派、权限与恢复

- **用户不用配置角色**：主 Agent 根据自然语言为一次性子任务传递任务、所需上下文和权限边界；内部已有 kind/role 是实现细节，不作为用户必须完成的表单。保留已有角色和群聊数据供既有功能使用。
- **两条真实执行路径**：先验证现有内建 `invoke_subagent` 的无 `#` 调用、并行与回收；再通过 Host 侧统一委派契约接入经验证的独立 CLI 会话。展示时标明真实执行者和状态，不把内存子运行伪装成持久会话。
- **权限不扩大**：子任务继承父任务有效目录、工具策略、沙箱与审批边界；需要用户答复或审批时转交原有交互，主 Agent 不代替用户审批。不同执行器若不能映射某项权限或待答，显示不支持并停止该路径，不自动降级为更宽权限。
- **写入隔离**：只读任务可共享工作区；同目录写入以已有租约及实际执行限制为准，不能假设子任务之间天然隔离。并行写入须经 Host 校验独立工作树或明确的冲突控制；未提交修改不自动带入新工作树。工作树不是安全沙箱。
- **重启与故障**：现有内部子运行是内存记录，不能承诺重启续跑。新持久委派在设计并验证恢复机制后恢复记录与已知状态；运行中的进程若无法确认则标记中断或状态未知，不伪报完成、不自动重放副作用。通知可能重复，消费侧应幂等；结果读取与通知分离。
- **退出与生命周期**：取消父运行时如何处理仍运行的独立子会话，采用显式级联停止并如实显示失败；关闭标签不取消任务。网络断开和刷新通过持久状态与事件重订阅恢复展示。资源注册必须在插件卸载时清理。

## 5. 预计文件与职责

下面是评审用的初步文件级范围，最终修改以实施阶段的实际契约为准；新增文件及迁移须先完成架构检查。

| 范围 | 预计文件/目录 | 变化 |
| --- | --- | --- |
| 四栏与模式 | `packages/ui/layout/contract/index.ts`、`client/shell/use-workspace-mode-sync.ts`、`client/shell/ui-preferences.ts`、`client/navigation/NavigationGroups.tsx`、`client/navigation/ModeMenu.tsx` | 移除用户可见模式切换；统一导航和上下文投影；读取旧偏好但不重写历史能力快照。 |
| 会话与标签 | `packages/client/ui-chat/client/store/chat-workspace-tabs.ts`、`chat-workspace-tab-state.ts`、`chat-session-actions.ts`、`chat-run-actions.ts`、`client/workbench-provider.tsx`、`client/conversation/`、`client/composer/` | 在现有单一状态源上联动项目、工作树、标签与执行者；保留草稿、旧历史及关闭语义。 |
| 项目与工作树 | `packages/client/ui-workspace/client/project/ProjectOverlays.tsx`、`client/worktree/WorktreeDialog.tsx`、`packages/workspace/worktree/contract/index.ts`、`src/worktree-service.ts` | 复用创建和校验，补可理解的基线选择与失败状态；禁止绕过 Host 路径校验。 |
| 会话契约与根目录 | `packages/core/session/src/types.ts`、`packages/chat/chat/src/http-handler.ts`、`packages/host/web-server/src/handlers/handlers.ts` | 向后兼容地关联子会话和工作区；保留项目/工作树权限根校验。 |
| 内建与跨执行器委派 | `packages/core/subagent/src/index.ts`、`src/subagent-service.ts`、`src/types.ts`、`packages/core/agent/src/context/agent-context.ts`、`packages/host/web-server/src/cli-agents/` | 先验证并复用内建工具；增量设计独立会话委派、状态存储、适配器与恢复；跨包接口先定义再实现，必要时先修架构规则并评审。 |
| 测试与文档 | 以上对应包的 `tests/`、`scripts/verify-web.mts`、`scripts/ui-shot-tasks.ts`、双语 README、相关 `docs/features/` 与本方案 | 端到端验证、截图与主题验收；实际实施同步文档、日志和 README 配对。 |

不在范围：移除未触及的插件或能力包、替换模型供应商、自动执行远端 Git 操作、批量重命名或重构无关代码。

## 6. 实施阶段与验收

每阶段必须保持可启动，并给出针对性回归与用户可验证结果；阶段间若改变已批准契约，更新方案再评审。

### P0：基线与兼容

- 对现有聊天/工作切换、项目外旧历史、多个未发送草稿、项目/工作树绑定、子 Agent 与 CLI 建立可重现基线；记录当前失败和能力差异。
- 备份/迁移策略需先验证：旧版本持久数据可读取，旧会话的 project/worktree/preset/group/agent 缺省值不被编造；版本化迁移失败保留原始数据并提供恢复路径。先用副本验证升级与回退，不能覆盖用户真实数据。

### P1：统一工作空间与标签

- 去掉顶层模式入口与解绑草稿的联动；保留自然语言对话及已有能力配置。将项目/工作区/会话关系呈现在左二，中央标签与右侧上下文双向同步。
- 验收：从左二打开、切换、关闭再打开及 F5 后恢复，项目内外历史、多个草稿和旧群聊保持一致；运行中的会话关标签不停止或删除；切换项目不能导致另一个会话运行根变化。

### P2：工作树端到端

- 项目内创建并绑定工作树，展示真实起点、分支和路径，工作树下的会话、终端、文件和审查使用同一个经过 Host 校验的目录。
- 验收：本地指定分支、非 `main` 默认分支、非 Git 项目、已有分支/目录、主树未提交内容、创建部分失败、工作树外部删除、绑定中删除保护及返回主树均有明确结果；不自动合并、清理或执行脚本。使用临时 Git 仓库验证，不操作用户真实项目。

### P3：自然语言委派闭环

- 实测并完善内建主 Agent 的自然语言派发、并行、消息、等待和结果回收；保持现有内部子运行能力及右侧展示。增加真实父子会话委派契约后，先对已验证的执行器（以 Codex 和内建 Agent 为首批候选）逐一接入；Claude Code 等仅在适配和验证后启用，不预设能力。
- 验收：用户无需 `#` 或配置角色即可请求独立审查；主 Agent 在复杂任务中可自主决定派委；子任务能在左二及标签中查看真实状态，结果被实际读取；覆盖不可用、拒绝/待审批、失败、停止、重复请求、刷新和重启不确定性；至少验证两个只读子任务并行和不同工作树可写入，禁止宣称同根并发写入安全。
- 端到端使用受控测试执行器及隔离临时仓库；外部真实 Agent 在已安装且有授权时单独实测，未实测者标为未验证。不同执行器/模型不兼容时应明确报错。

### P4：入口收口与完整回归

- 按各执行器实际能力展示执行者和模型；合并重复入口但保留模型管理、历史配置、终端、浏览器与审查功能。保留 `#` 或旧群聊操作的兼容策略以迁移测试结果决定，不能未经评审删除历史数据。
- 每次涉及 UI 的交付执行 `pnpm ui:shot --only=<相关任务>`，在内置浏览器验证真实交互、控制台、浅色/深色和窄屏，并执行 `pnpm verify:web`。后端变更构建后由 Agent 重启本地 `pnpm lfaa web` 并确认 5173 就绪。
- 各阶段按仓库门禁真实执行 `pnpm check`、`pnpm lint`、`pnpm readme:pair -- .`、`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm probe:boot`、`pnpm probe:loader`、`pnpm verify:web`；截图与内置浏览器不由单测替代。失败必须报告并按全仓零红灯规则处理，不把未执行项写成通过。

## 7. 迁移、风险与回滚

- 旧视觉模式偏好仅用于迁移或被忽略，不删除已保存记录；会话级 preset、模型、group、历史和实际目录分别保留。旧版标签存储按版本读取并在副本上验证多草稿与空标签恢复。
- 新字段使用兼容读取与分步写入；任何持久化结构或数据迁移实施前明确备份、升级失败恢复和旧版能否读取。若涉及不可逆删除、破坏公开 API 或权限改变，单独按 A2 提交审批。
- 目录缺失、委派半途失败、进程重启、用户审批及初始化失败应分别表达，不静默成功或回退到错误目录；创建目录与创建会话分步失败不得丢失已有修改。
- 每阶段以独立变更集交付；回滚先停止新增写入和任务，保留历史与工作树，再回退代码并按迁移备份恢复经过验证的数据。不得以回滚名义删除用户文件；涉及并发运行的会话先显示状态并由用户决定处理。
- 已知风险：同一父会话中的现有可写子任务可能共享运行根；外部 CLI 的状态、审批与上下文能力不同；新旧状态双写可能造成选中项冲突；工作树不含主目录未提交改动；完整测试的当前基线需重新实际运行确认。
