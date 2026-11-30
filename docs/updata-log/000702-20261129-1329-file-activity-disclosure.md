# 文件活动行分区展开与右栏预览

- 任务编号：DEV-000702
- 日期：2026-11-29 13:29–13:36（Asia/Shanghai，UTC+08:00）
- 类型：功能改造

## 用户可见变化

- 点击文件名/路径芯片只在右侧菜单栏打开文件预览；悬停仍显示完整路径与行号。
- 点击左侧文件动作区，或右侧行数/箭头区，可展开或收起同一份行内详情；两处状态同步。
- 编辑、创建、删除等文件变更展示会话中保存的修改前后内容；读取/分析行展示已保存结果，没有快照时明确提示。

## 调研与参考

- 关键词：`LFAA file activity row inline expand right sidebar preview`、`DSH changed-file row review sidebar`、`WAI-ARIA disclosure aria-expanded`、`React useState component`。
- 本仓候选：复用 `Turn-Changes.tsx` 的前后快照、`Tool-Step-Row.tsx` 的行内展开、`ChatFileActions.openFilePreview` 的右侧预览契约；原文件活动行只有整行打开右栏，无法表达两种独立操作。
- 外部来源（查阅日期：2026-11-29）：DSH 文件交付说明（`master` commit `841f76d3c51966375ebed9b25512ebce4ac02079`）说明变更文件进入审查侧栏并有悬停预览：https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-deliverables/README.md；W3C Disclosure pattern：https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/；React `useState` 官方参考：https://react.dev/reference/react/useState；DSH MIT 许可：https://github.com/deepseek-ai/deepseek-harness/blob/master/LICENSE。
- 方案对比：A. 左侧与右侧各有共享状态的展开按钮、路径芯片单独打开右栏；B. 整行继续打开右栏并靠悬停/整行点击查看详情。采用 A，符合负责人提供的图示分区。
- 适配结论：复用 LFAA 保存的 `fileChange` / `resultPreview` 和现有右栏预览服务，按 W3C disclosure 语义实现，不复制 DSH 代码、不新增依赖、不为旧会话重新读磁盘。

## 实施与验收

- 覆盖创建、编辑、删除、写入、分析文件活动；双主题、窄屏及右栏路径入口有专用截图样例。
- 通过 `pnpm test:pkg file-activity-row`（4/4）、`pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm probe:boot`（3/3）、`pnpm probe:loader`（13/13）、`pnpm verify:web`（34/34）和内置浏览器交互验收。
- `pnpm check` 被未修改的 `RightBrowserPane.tsx` 415 行超出 400 行硬上限阻塞；全仓测试 1062 项中 1044 通过、18 失败，新增文件活动用例通过，其他失败涉及既有聊天/右栏、依赖导出、群聊、主题与插件用例。
