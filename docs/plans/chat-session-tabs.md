# 聊天工作区会话标签方案

- 状态：会话标签与 Orca 风格启动面板已实施；DEV-000713 修复关闭叉首次点击无效和最后一个标签无法关闭的问题，内置浏览器首次点击与刷新恢复验收通过；全仓测试仍有既有失败（见 DEV-000712）
- 日期：2026-12-01（Asia/Shanghai）
- 实施级别：A1（新增聊天标签与会话导航状态）
- 开工确认：负责人指示“先做”，并要求边做边看测试。
- 范围：LFAA 中间聊天区域及 Shell 顶栏的内容贡献插槽；不改右侧工作台标签、Host API 或导航状态契约。

## 1. 目标与边界

- 把会话标签放进现有中央顶栏胶囊的左右控件之间，让多个聊天会话可保持打开并快速切换；聊天正文不额外增加一行。
- `+` 创建空白聊天标签；每个已发送会话占一个标签。
- 从左侧历史列表打开会话时，已打开则激活原标签，否则新增标签；关闭标签只移出标签栏，不删除历史会话。
- 刷新后恢复已打开标签和当前标签；聊天草稿按标签隔离。
- 标签显示会话标题，并复用现有运行中/待处理状态。保留现有「对话 / 轨迹」视图切换，作为当前会话内部视图。
- 新标签沿用现有「新聊天」草稿默认值；第一阶段不复制旧会话的工作树、历史消息或团队配置。
- 不做：拖拽排序、固定标签、分屏、跨设备同步、终端/浏览器等右侧工作台标签改动。

## 1.1 Orca 风格的新标签启动面板

- 中央聊天标签栏的 `+` 打开锚定式启动面板，不再立即创建空白草稿。
- 面板可搜索已打开聊天、历史会话与已启用 Agent；选中历史会话时复用或新开对应聊天标签，选中 Agent 时新建草稿并绑定该 Agent。
- 顶部快捷动作提供新聊天、终端、浏览器和代码审查，分别复用当前 ChatStore 与 Workbench 现有入口；底部设置入口导航到 CLI Agent 设置。
- 面板只显示 LFAA 当前可运行的 Agent。不可用 CLI 的安装状态留在现有 Agent 设置页处理，不在菜单里绘制尚未接通的安装操作。
- 第一阶段不做 Orca 的菜单项排序/隐藏配置，不加入 LFAA 尚无对应新建契约的 URL、文件、移动设备入口，也不把右侧工作台内容改造成聊天会话标签。

## 2. 调研与参考（§1.1）

- **问题与关键词**：`LFAA chat session tabs`、`Orca new chat tab`、`React preserving state tabs`、`ARIA tabs keyboard interaction`。
- **项目内实现**：
  - `packages/client/ui-chat/client/conversation/ChatTopBar.tsx` 已有「对话 / 轨迹」视图标签；其语义是单个会话内部切换，不承载多个会话。
  - `packages/client/ui-chat/client/store/chat-session-actions.ts` 的 `openSession` 会替换唯一 `activeSessionId`；`chat-preferences.ts` 只持久化一个活动会话。标签需要存储会话引用，再复用现有会话加载流程。
  - `packages/client/ui-chat/client/store/chat-background-runs.ts` 已能在切走会话时保留后台运行状态；重新激活时复用 `openSession` / `resumeRun`。
  - `packages/client/ui-chat/client/composer/composer-draft-memory.ts` 已用 IndexedDB 保存草稿，但新会话当前按项目共用一个 scope。多草稿标签需要增加唯一 tab scope，并迁移旧 `new:<project>` 草稿到首次恢复的草稿标签。
  - `packages/client/ui-chat/client/workbench/WorkspaceFileTabs.tsx` 已实现可关闭标签、`tablist` 语义和方向键/Home/End 导航，可作为本包交互基线。`packages/ui/primitives/client/base/UiTabs.tsx` 依赖锁定的 `@base-ui/react@1.9.0`，但定位是无关闭操作的分段切换控件，不直接满足会话标签栏。
  - 中央顶栏 `WorkspaceBar` 已用 `CapsuleBar` 分左右控件组，`WorkbenchClientService` 已用可撤销贡献管理标题动作与右侧动作；新增中央插槽沿用相同的注册、排序和卸载生命周期。
- **外部来源（查阅日期：2026-12-01）**：
  1. Orca 官方 [Tabs, panes & split layouts](https://orca.dev/docs/model/tabs-panes-splits)，滚动文档（`main` 为 <https://github.com/stablyai/orca/tree/1e7102792549689d203e949a6034f6036a5af8f1>，查阅日期 2026-12-01）：标签按工作区内容组织，作为交互方向参考，不复用代码。
  2. React [Passing Props to a Component](https://react.dev/learn/passing-props-to-a-component)，React 文档（仓库 `@lfaa/ui-layout` 使用 React `^19.3.1`，查阅日期 2026-12-01）：父级通过 JSX props 组合区域内容，支持 Shell 持有布局、聊天插件提供标签的显式插槽。
  3. React [createPortal](https://react.dev/reference/react-dom/createPortal)，React DOM API 文档（同上版本，查阅日期 2026-12-01）：Portal 需要已存在的目标 DOM 节点，因此它可作为把聊天组件传入顶栏的另一种候选，但会要求跨包查找或传递 Shell DOM 节点。
  4. W3C [WAI-ARIA APG Tabs Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)，当前规范版，查阅日期 2026-12-01：定义标签与面板语义及键盘导航；会话加载有网络延迟，因此方向键移动焦点，Enter/Space 激活。
  5. Orca 仓库 [README](https://github.com/stablyai/orca/blob/1e7102792549689d203e949a6034f6036a5af8f1/README.md)，commit `1e7102792549689d203e949a6034f6036a5af8f1`，查阅日期 2026-12-01：说明 Agent 工作区及聊天/终端切换；不据此扩张本任务范围。
- **标签状态候选方案**：
  - A. 每个标签都挂载一整份 `ChatWorkspace`，切换时只隐藏面板：局部状态保留自然，但会重复大型消息列表和订阅；当前 Store、活动会话和右侧工作台仍是单一所有者，直接套用会造成状态错位。
  - B. 标签只保存会话/草稿标识，聊天区一次只渲染当前会话：复用 `openSession`、`resumeRun`、现有右侧工作台 per-session 恢复和草稿库；需要补齐标签状态和草稿唯一 scope。**采用 B。**
- **顶栏集成候选方案**：
  - A. 在 `WorkbenchClientService` 增加中央顶栏内容贡献，Shell 把节点放在胶囊左右组之间，聊天插件按路由贡献标签；复用现有 `registerContribution` 生命周期并由 Shell 持有 DOM 布局。
  - B. 从聊天视图用 React Portal 挂到顶栏 DOM 目标；可以保持聊天插件创建标签 UI，但需要稳定暴露/传递目标节点并处理目标挂载时序。
- **结论**：采用 A，并改造适配本仓 `WorkspaceFileTabs` 交互、`ChatStore` 加载路径和现有 workbench 可撤销贡献注册；不新增依赖，不复制 Orca 代码。
- **新标签面板调研与方案**：
  - Orca [TabBarNewTabMenuContent.tsx](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/src/renderer/src/components/tab-bar/create-menu/TabBarNewTabMenuContent.tsx)、[use-tab-bar-create-menu-controller.ts](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/src/renderer/src/components/tab-bar/create-menu/use-tab-bar-create-menu-controller.ts) 与 [new-tab-menu-layout.ts](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/src/shared/new-tab-menu/new-tab-menu-layout.ts)，当前 `main` commit `7307d4484dede24131e6fa8ab24994d5fc826b3a`（通过 `git ls-remote` 核对，查阅日期 2026-12-01）：面板组合搜索、Agent picker、静态创建入口和用户可配置菜单布局；Agent 清单在打开时读取，创建动作集中由 controller 编排。
  - 本仓 `packages/client/ui-chat/client/conversation/ChatSessionTabs.tsx`、`packages/client/ui-chat/client/store/chat-session-actions.ts`、`chat-workspace-tabs.ts`、`packages/ui/layout/client/panels/SearchDialog.tsx`：已有聊天标签、历史全文搜索、Agent/CLI 清单、右侧终端/浏览器/审查入口可以复用，无需新增 Host 契约。
  - Base UI [Popover 文档](https://base-ui.com/react/components/popover)，仓库锁定 `@base-ui/react@1.9.0`，查阅日期 2026-12-01：已安装的 Popover 提供锚点定位、portal、碰撞调整与关闭行为，适合嵌入搜索输入和快捷动作。
  - **候选方案对比**：A. 复用 `DropdownMenu`，适用于离散菜单项，但本仓薄封装以 menu item 为主体，搜索输入不属于其既定键盘焦点模型；B. 通过 `@lfaa/ui-primitives/client` 新导出的 `AnchoredPopover` 构造搜索启动面板，保留文本输入焦点与可滚动结果。采用 B；共享层内部复用锁定版本的 Base UI Popover，不新增第三方依赖，并遵循 LFAA `floating-cards.md` 的主题令牌、宽度上限、Portal、Escape/焦点恢复要求。
  - **适配取舍**：保留 Orca 的“搜索 + 快捷创建 + Agent 列表 + 设置”结构；Agent 搜索只读取 LFAA 已启用 Agent 和本机已安装且支持聊天的 CLI；搜索已打开/历史聊天复用 LFAA Store；快捷面板动作接到现有 Workbench 路由。未采用 Orca 的自定义排序/隐藏、URL/文件/模拟器创建配置，因为当前 LFAA 没有对应统一工作台创建契约；不照搬 Orca 代码。
- **许可、维护与安全**：Orca 在所查 commit 的 [LICENSE](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/LICENSE) 为 MIT；外部资料仅用于交互与无障碍参考，无外部代码拷贝。沿用现有 `@base-ui/react@1.9.0`，无新增包、许可证或运行时攻击面。
- **未采用项**：不复用右侧浏览器/文件标签状态作为聊天标签；两者数据对象和生命周期不同。不把 `UiTabs` 扩成通用可关闭标签组件，避免共享原语被单一功能定制。

## 3. 交互与状态设计

1. `ChatSessionTabs` 由聊天插件注册到 Shell 中央顶栏插槽，显示在现有 `CapsuleBar` 的左右控件之间；聊天正文保留 `ChatTopBar`，不因会话标签多占一行。选中标签使用主题 `--color-active` 填充，与外层胶囊分开；关闭叉默认收起，悬停或键盘聚焦时淡入放大，同时保留完整点击热区。
2. 每个标签引用一个现有 `sessionId`，或一个本地 `draftId`。`+` 新建独立草稿标签；草稿首次发送并创建服务端会话后，将该标签的 `draftId` 替换为返回的 `sessionId`，标题随会话标题更新。
3. 从左侧列表打开会话时，先查找同一 `sessionId` 的标签：存在则激活，不存在则新增并激活。禁止同一会话重复开多个标签。
4. 关闭已有会话标签不删除服务端会话。关闭活动标签后激活相邻标签；关闭最后一个标签后保留空工作区和新建入口，刷新时继续保持空状态。
5. 切换到另一聊天标签时，原会话的后台任务继续运行；激活时重新加载最新详情并调用现有运行恢复路径。标签读取现有 running/attention 状态显示轻量提示。
6. 标签列表和活动 tab id 持久化到 `localStorage`；初始化时按 `/api/chat/sessions` 校验会话 id，清理已删除/归档的失效项。旧版单活动会话键迁移为一个会话标签；旧新聊天草稿迁移到首个草稿标签。
7. 草稿 `composerDraftScope` 增加 `draftId` 维度。标签关闭前若有未发送文字或附件，提示用户确认丢弃；切换标签不丢草稿。
8. 使用本包现有 closable tabs 模式实现键盘方向键/Home/End 焦点导航，Enter/Space 激活；标签带可访问名称，关闭按钮不嵌套在 tab 按钮中。窄屏标签横向滚动，`+` 保持可见。
9. 现有 `session.new-chat` 动作和 `Ctrl+Alt+N` 进入新草稿标签；右侧工作台的 `Ctrl+Alt+B` 新建浏览器标签保持原样。

## 4. 实际改动文件

- 新增 `packages/client/ui-chat/client/conversation/ChatSessionTabs.tsx` 与 `.module.css`：中央顶栏聊天标签、关闭确认和键盘焦点导航。
- 新增 `packages/client/ui-chat/client/store/chat-workspace-tabs.ts`、`chat-workspace-tab-state.ts`、`chat-workspace-tab-facade.ts`：标签创建、打开/激活/关闭、持久化恢复、草稿转会话及 Store 接线。
- 修改 `packages/client/ui-chat/client/store/chat-types.ts`、`chat-store.ts`、`chat-store-data-facade.ts`、`chat-session-actions.ts`：保存标签状态并接入原会话加载与草稿流程。
- 修改 `packages/client/ui-chat/client/composer/composer-draft-memory.ts`、`composer/useChatComposer.ts`：草稿按标签隔离并沿用旧版草稿 scope 迁移。
- 修改 `packages/client/ui-chat/client/conversation/ChatWorkspace.tsx`、`workspace-slice.ts`、`workbench-provider.tsx` 与相关布局样式：聊天正文保留原网格，草稿状态仍同步到 Store，左侧导航复用/激活标签。
- 修改 `ChatSessionTabs.module.css`：选中态使用 `--color-active`，在浅色与深色主题下都形成可辨识的独立胶囊；关闭叉按右侧工作台交互在悬停/聚焦时展开。
- 修改 `ChatSessionTabs.module.css` 与 `chat-workspace-tabs.ts`：关闭热区不再随透明态收缩；支持持久化零标签，并在最后一项关闭后清除活动上下文、不再创建替代草稿。
- 新增 `ChatEmptyState.tsx` 与 `.module.css`：零标签时显示工作区新建入口。
- 扩展 `packages/ui/layout/contract/index.ts`、`workbench-service.ts`、`workbench-snapshot.ts` 和中央 `WorkspaceBar`：增加可卸载的顶栏中央内容插槽，由 Shell 负责布局，聊天插件负责标签行为。
- 修改 `packages/client/ui-chat/client/locales.data.ts`：补充标签名称、关闭确认与丢弃提示的中英文文案。
- 新增 `packages/client/ui-chat/tests/chat-workspace-tabs.test.ts`，并更新 Store、项目绑定和网格布局测试；`scripts/ui-shot-tasks.ts` 增加深色、浅色、窄屏截图任务。
- 未新增包或依赖；双语 README 配对记录及仓库地图由对应脚本生成更新。

## 5. 验收标准

- 新建多个空白标签，各自输入的文字/附件独立；切换后再回来草稿完整。
- 左侧打开一个已打开会话时切到原标签；打开未在标签栏的会话时新增标签；同一 session 不重复。
- 发送新标签首条消息后标签与新会话正确绑定；会话自动标题更新。
- 关闭标签只关闭视图，不删除会话记录；含未发送内容时用户确认后才丢弃。
- 两个标签的 Agent 回合可先后运行；切走时后台状态保留，切回来显示最新消息和运行状态。
- 刷新后恢复标签次序、当前标签、草稿及运行状态；失效 session 不阻止其余标签恢复；标签持续位于中央顶栏胶囊内。
- 现有「对话 / 轨迹」、左侧历史导航、右侧工作台文件/浏览器标签及其快捷键保持可用。
- 深色/浅色主题和窄屏通过内置浏览器目视验收，tab 键盘交互符合 WAI-ARIA APG；`pnpm verify:web` 与 chat 包相关检查通过。

## 6. 风险、回滚与遗留验收项

- 风险：单 Store 一次只能呈现一个活动会话；并发运行需依靠现有 detach/resume 路径，实施中必须验证不会把后台流写入错误标签。
- 风险：旧草稿 scope 按项目共享，迁移必须只运行一次并保留已有输入/附件，避免刷新后丢失未发送内容。
- 回滚：删除会话标签组件与新标签状态，恢复现有 `openSession` / `startNewChatDraft` 导航；保留旧 `active-chat-session-id` 与 IndexedDB 草稿键，忽略新增 localStorage 标签键即可。
- 首条发送后的标签重绑定由 Store 状态同步测试覆盖；内置浏览器验收未向 Agent 实际发送请求。
- Orca 的 `+` 是面向工作台内容的搜索/创建启动器；当前 LFAA 版本在中央聊天标签范围内搜索打开聊天、历史会话和可运行 Agent，并接入现有终端、浏览器、代码审查与 Agent 设置入口。URL、文件、菜单排序和右侧标签合并仍不在本阶段范围。
- `pnpm test` 当前有 12 项基线失败，包括 `@xterm/xterm` 导出、文件活动 aria、待办摘要文案、右侧顶栏源码断言、长期记忆临时目录清理竞态和内置技能数量；新加的启动器与共享浮层测试通过。详见 DEV-000712。按仓库验收规则，全仓测试未全绿，因此不标记为最终验收完成。
