# 文件活动行内展开与右栏预览

- 状态：已实施
- 负责人确认：通过图一至图四确认文件名打开右栏，状态区与行尾区展开/收起行内详情。
- 范围：已完成的创建、编辑、删除、写入、读取文件活动行。

## 交互

- 点击文件路径芯片（文件图标、名称与行号）打开右侧文件预览；悬停路径芯片继续显示完整路径与真实行号。历史文件活动读取使用会话实际授权根（包含已校验的工作树目录）。如果全权限运行已成功读取授权根外文件，右栏在再次读取被拦截时展示该步骤保存的文本，并标明这是读取时快照，不放宽后续读取边界。
- 文件名芯片以外的整行区域（左侧动作、空白、耗时、行数/箭头）展开或收起同一份行内详情；整行悬停提示可点击。行点击在活动组件内消费，不向工作台其它区域冒泡。
- 文件变更行显示已保存的修改前后片段；读取/分析行显示已保存的结果预览；缺少快照时显示简短说明，不请求新的文件读取。
- 右栏打开已完成的 `read_file` 活动时优先按会话授权读取当前文件；若唯一失败原因为路径越界且步骤含成功结果，则回退显示该步骤的已保存读取文本和真实起始行号。
- 两个展开入口同步 `aria-expanded` 与 `aria-controls`，路径预览按钮独立保持右栏选中状态。

## 边界与顺序

1. 保留现有步骤数据和 `ChatFileActions.openFilePreview` 右栏契约。
2. 在 `FileActivityRow` 内加入单一展开状态；行点击排除文件路径按钮，其余区域切换状态。
3. 为两种快照形态添加双语行内内容样式，沿用主题语义令牌。
4. 补充组件契约测试与截图任务，覆盖左侧展开、右侧收起/展开、路径打开、深色/浅色/窄屏。

## 调研与参考

- 问题与关键词：`LFAA file activity row inline expand right sidebar preview`、`DSH changed-file row review sidebar`、`WAI-ARIA disclosure aria-expanded`、`React useState component`。
- 项目内已有实现：`packages/client/ui-chat/client/conversation/Turn-Changes.tsx` 已展示 `fileChange` 前后片段；`Tool-Step-Row.tsx` 已用独立活动区展开详情；`ChatFileActions.openFilePreview` 已实现右栏文件预览。原 `File-Activity-Row.tsx` 将整行绑到右栏打开，没有独立内容状态，不能直接复用为三区交互。
- 外部来源（查阅日期：2026-11-29）：
  - DSH 文件交付包说明，DeepSeek Harness `master`，查阅 commit `841f76d3c51966375ebed9b25512ebce4ac02079`：https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-deliverables/README.md
  - DSH 仓库 MIT 许可：https://github.com/deepseek-ai/deepseek-harness/blob/master/LICENSE
  - W3C WAI-ARIA APG Disclosure pattern（按钮、`aria-expanded`、可选 `aria-controls`，Enter/Space）：https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/
  - React `useState` 官方参考（仓库 React 范围为 `^19.1.0`）：https://react.dev/reference/react/useState
- 候选方案：A. 左侧与右侧各设一个同步 disclosure 按钮，路径芯片单独打开右栏；B. 文件行点击继续打开右栏，靠悬停预览或复用整行点击（不能满足负责人要求的独立展开/打开动作）。采用 A。
- 结论：改造适配。复用本仓已保存的 `fileChange` / `resultPreview` 和右栏预览服务；按 W3C disclosure 键盘语义实现本地状态，不加入第三方包。路径越界时只回退到成功步骤已有的 `read_file` 输出，不增加新的 Host 权限。
- 许可、维护活跃度与安全：仅参考 DSH 的功能说明，不复制其代码；其仓库声明 MIT。React 和 W3C 为官方文档。没有新依赖、Host 接口、文件权限或数据落盘；展开内容只读历史快照。
- 未采用项：不采用 DSH 变更审查 Tab / hover 对比的整套交互，因为这里要在流式记录行内检查；不因展开动作再次读取磁盘，以免历史记录和当前文件混淆。

## 验收

- 文件名芯片点击只打开右栏，悬停显示路径，不触发展开。
- 点击文件名以外的整行区域、左侧动作区或右侧统计/箭头区，都能展开和收起同一个内容面板；两处显式 disclosure 保留键盘操作。
- 编辑/创建/写入快照、读取结果、无快照三种内容都可见；左右主题和窄屏无溢出。
- 对全权限运行中成功读取的授权根外文件，右栏显示已保存快照并说明其时点；后续读取仍按现有根目录校验拦截。
- `pnpm test:pkg packages/client/ui-chat`、UI 截图、浏览器目视验收及仓库要求的静态/构建门禁真实执行并记录。
