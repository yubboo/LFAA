# 000714｜收紧聊天标签与左侧按钮的间距

- 日期：2026-12-01 16:55（Asia/Shanghai，UTC+08:00）
- 类型：界面 Bug 修复
- 状态：聊天胶囊左缘与折叠按钮间距实测由 20px 降至 6.4px；针对性测试、工作区检查、构建与生产 Web 验收通过。全仓测试仍有既有失败项。

## 更新内容

- 空白标题时不再渲染标题操作栏，避免隐藏的会话模式控件占用左侧组间距。
- 聊天标签列表取消多余的左内边距，保留胶囊栏的标准控件间距。

## 调研与参考

- 关键词：`WorkspaceBar titleActions`、`ChatSessionTabs tabs padding`、`CapsuleBar gap`；检索本仓顶栏组件、标签样式及当前页面实际元素边界。
- 复现原因：无标题的新聊天仍挂载标题操作容器，其 React 子组件最终返回空，但 `.barGroup` 的 `10.4px` 间隔仍生效；外层胶囊间隔 `6.4px` 和标签列表左内边距 `3.2px` 又叠加在一起。修改前列表边界距按钮为 `16.8px`，胶囊本身左缘为 `20px`。
- 候选方案：用负边距抵消空容器，或在无标题时不渲染标题操作区并移除标签列表重复内边距。采用后者，避免依赖补偿值。
- 无外部参考：问题由本仓 Shell、标签栏之间的 Flexbox 间距叠加造成，直接修正现有布局即可；无需引入外部实现或依赖。

## 验收

- `pnpm test:pkg workspace-bar-toggle`：6/6 通过，包含空标题不保留标题操作间距的回归断言。
- `pnpm --filter @lfaa/ui-layout typecheck`：通过。
- `pnpm ui:shot --only=app-chat-tabs --url=http://127.0.0.1:5173/`：深色、浅色、窄屏 3/3 出图。
- 内置浏览器：新聊天胶囊左缘与左侧按钮距离 `6.4px`，空标题操作容器不存在；重载后控制台错误 0 条，浅色页面显示正常。
- `pnpm check`：0 错误、7 警告；`pnpm lint`：897 个文件、0 问题；`pnpm typecheck`：通过。
- `pnpm build`、`pnpm probe:boot`（3/3）、`pnpm probe:loader`（13/13）、`pnpm verify:web`（34/34）通过。构建报告 PostCSS `from` 与大 chunk 警告。
- `pnpm test` 退出非零：本轮回归用例全部通过；全仓仍有既有工作台源码结构断言、`@xterm/xterm` 导出和内置技能数量（期望 40、实际 41）失败。
- 未提交或推送。

## 涉及文件

- `packages/ui/layout/client/shell/WorkspaceBar.tsx`
- `packages/ui/layout/tests/workspace-bar-toggle.test.tsx`
- `packages/client/ui-chat/client/conversation/ChatSessionTabs.module.css`
