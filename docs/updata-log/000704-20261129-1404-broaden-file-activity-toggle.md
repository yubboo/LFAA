# DEV-000704 扩大文件活动行展开热区

- 日期：2026-11-29 14:04–14:08（Asia/Shanghai，UTC+08:00）
- 类型：交互优化
- 变更：文件名芯片（图标、文件名、行号）仍打开右侧预览；活动行其余可见区域点击都展开/收起行内详情，并显示整行悬停反馈。
- 调研与参考：关键词 `LFAA FileActivityRow click target`、`file activity row open preview toggle disclosure`。检查本仓 `File-Activity-Row.tsx`、`File-Activity-Row.module.css`、`StepTraceList.module.css`，确认原实现只有左右两个窄按钮触发展开，路径芯片已独立负责右栏预览。候选方案：A. 将点击处理放在行容器，路径按钮作为唯一排除区；B. 继续扩大左右两个按钮的命中框，容易覆盖或挤压文件名预览芯片。采用 A，复用现有 React 状态与按钮，没加依赖。无外部参考：该点击分区由负责人给出的截图和现有组件契约直接确定，外部交互模式无法优于本地规格。
- 验证：`pnpm --filter @lfaa/client-ui-chat typecheck` 通过；`pnpm lint` 检查 880 个文件、0 个问题。未运行测试或浏览器截图验收。
- 文件：`docs/architecture/repository-map.md`、`docs/dev-log/000601-000800.md`、`docs/features/file-activity-disclosure.md`、`docs/updata-log/000704-20261129-1404-broaden-file-activity-toggle.md`、`packages/client/ui-chat/client/conversation/File-Activity-Row.module.css`、`packages/client/ui-chat/client/conversation/File-Activity-Row.tsx`。
