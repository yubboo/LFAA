# 000712｜Orca 风格聊天标签启动面板

- 日期：2026-12-01 15:59（Asia/Shanghai，UTC+08:00）
- 类型：功能
- 状态：启动面板的搜索、Agent 新建、Esc 回焦、深浅色与窄屏验收通过；全仓测试仍有 12 项既有失败，详见 DEV-000712。

## 更新内容

- 中央聊天标签栏的“+”现在打开搜索启动面板，可找已打开聊天、最近会话与可用 Agent，并快捷创建聊天、打开终端、浏览器和代码审查。
- 选择 Agent 会新建聊天草稿并绑定该成员；菜单用已安装的 `@base-ui/react@1.9.0` Popover，Portal 到 body，并将弹窗限制在中间栏范围。
- 为需要遮挡底层内容的浮层新增主题令牌 `--color-popover-solid`，同步更新浮层规范与截图任务。

## 验收

- `pnpm ui:shot --only=app-chat-tab-launcher --build`：深色、浅色、窄屏 3/3。
- 内置浏览器 `http://127.0.0.1:5173/`：打开“+”菜单，搜索“小鱼”，新建独立聊天标签并确认协作 Agent 已选中；Esc 关闭后焦点回到“+”。临时测试标签已关闭。
- `pnpm test:pkg -- ChatNewTabMenu`：1/1；`pnpm test:pkg -- base-primitives.test.tsx`：6/6。
- `pnpm check`（0 错误、7 条警告）、`pnpm lint`（896 文件、0 问题）、`pnpm typecheck`、`pnpm build`、`pnpm probe:boot`（3/3）、`pnpm probe:loader`（13/13）、`pnpm verify:web`（34/34）、`pnpm readme:pair -- . --write`（69 包）通过。
- `pnpm test`：273 个测试文件、1088 项用例；1076 项通过、12 项失败。失败位于既有路径，包括 xterm `Terminal` 导出、文件活动 aria-label、待办摘要文案、右栏顶栏源码断言、长期记忆临时目录清理竞态和内置技能数量；本轮新增启动器与浮层测试均通过。

## 调研与参考

- Orca `main` commit `7307d4484dede24131e6fa8ab24994d5fc826b3a`（2026-12-01）：[`TabBarNewTabMenuContent.tsx`](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/src/renderer/src/components/tab-bar/create-menu/TabBarNewTabMenuContent.tsx)、[`use-tab-bar-create-menu-controller.ts`](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/src/renderer/src/components/tab-bar/create-menu/use-tab-bar-create-menu-controller.ts)、[`new-tab-menu-layout.ts`](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/src/shared/new-tab-menu/new-tab-menu-layout.ts)。Orca 的标签是跨工作内容的工作台标签，“+”打开带搜索、Agent、快捷新建和设置的启动器。
- Orca [`LICENSE`](https://github.com/stablyai/orca/blob/7307d4484dede24131e6fa8ab24994d5fc826b3a/LICENSE) 为 MIT。仅参考交互，无代码复制。
- Base UI [`Popover` 官方文档](https://base-ui.com/react/components/popover)，依赖版本 `@base-ui/react@1.9.0`（2026-12-01）：支持锚点定位、Portal 与碰撞边界；采用共享 `AnchoredPopover`，未新增依赖。
- 候选方案：A. `DropdownMenu` 适合离散 menu item，但不匹配搜索框输入焦点；B. `AnchoredPopover` 支持搜索和可滚动结果，且复用当前依赖。采用 B；搜索/创建逻辑改接 LFAA 现有 ChatStore、Agent 清单与 Workbench 入口。
- 本仓检索与适配：`SearchDialog`、`useTeamMemberOptions`、右侧终端/浏览器/代码审查贡献、`docs/standards/floating-cards.md`；不加入 Orca 的 URL/文件/移动设备入口、菜单排序配置或跨类型顶部统一标签，等待 LFAA 有对应工作台契约后再扩展。

## 文件清单

- `docs/architecture/repository-map.md`
- `docs/dev-log/000601-000800.md`
- `docs/plans/README.md`
- `docs/plans/chat-session-tabs.md`
- `docs/standards/floating-cards.md`
- `docs/updata-log/000712-20261201-1559-orca-chat-tab-launcher.md`
- `packages/client/ui-chat/README.i18n.yaml`
- `packages/client/ui-chat/README.md`
- `packages/client/ui-chat/README.zh.md`
- `packages/client/ui-chat/client/conversation/ChatNewTabMenu.module.css`
- `packages/client/ui-chat/client/conversation/ChatNewTabMenu.tsx`
- `packages/client/ui-chat/client/conversation/ChatNewTabMenuContent.module.css`
- `packages/client/ui-chat/client/conversation/ChatNewTabMenuContent.tsx`
- `packages/client/ui-chat/client/conversation/ChatSessionTabs.tsx`
- `packages/client/ui-chat/client/locales.data.ts`
- `packages/client/ui-chat/tests/ChatNewTabMenu.test.tsx`
- `packages/ui/primitives/README.i18n.yaml`
- `packages/ui/primitives/README.md`
- `packages/ui/primitives/README.zh.md`
- `packages/ui/primitives/client/base/AnchoredPopover.tsx`
- `packages/ui/primitives/client/index.tsx`
- `packages/ui/primitives/tests/base-primitives.test.tsx`
- `packages/ui/theme/client/tokens.css`
- `scripts/ui-shot-tasks.ts`
