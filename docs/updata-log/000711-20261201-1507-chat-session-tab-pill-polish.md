# 000711｜聊天标签胶囊样式修正

- 日期：2026-12-01 15:07（Asia/Shanghai，UTC+08:00）
- 类型：样式优化
- 状态：选中胶囊、关闭叉动效与标签新建/关闭交互通过截图及内置浏览器实测；全仓测试有 12 项未改动路径失败，详见 DEV-000711。

## 更新内容

- 将聊天标签选中底色改为语义变量 `--color-active`，从顶栏外壳中显出独立胶囊，浅色和深色主题均可见。
- 关闭叉默认收起；悬停或键盘聚焦时平滑展开，交互与右侧工作台标签一致。
- 聊天标签通过 Shell 中央顶栏内容插槽渲染，保留四栏 Shell 和聊天正文布局。

## 验收

- `pnpm ui:shot --only=app-chat-tabs --build`：深色、浅色、窄屏 3/3 成功，并目视检查截图。
- 内置浏览器：新建标签后出现独立活动标签；关闭后回到剩余标签；键盘聚焦时关闭叉展开；错误日志为空。
- `pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm readme:pair`、`pnpm probe:boot`、`pnpm probe:loader`、`pnpm verify:web` 通过。
- `pnpm check`：0 错误、7 条警告；布局检查通过。
- `pnpm test`：272 个测试文件、1088 项用例执行，1076 通过、12 失败；失败均位于本轮未改动文件，原因见 DEV-000711；聊天标签测试通过。

## 调研与参考

- 本仓检索：比较 `ChatSessionTabs.module.css`、`RightWorkbenchPane.module.css`、`WorkspaceFileTabs.module.css`、`CapsuleBar.module.css` 和主题令牌。
- 候选：选中态继续用与外壳同色的 `--color-surface`；或改为 `--color-active` 显示活动胶囊。采用第二种，避免写死颜色。
- 无外部参考：这是已有标签样式与主题变量之间的一处本地适配，不引入新技术或依赖；Orca/React/ARIA 调研见 DEV-000709/710。
