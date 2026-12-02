# CLI 代理一键安装、一键更新与版本管理（Phase A）

- 设置中心「CLI 代理」新增 **一键安装**（Codex、Claude Code、OpenCode、DeepSeek Harness、Grok、Copilot、ZCode、Pi、MiMo Code、OMP 等 npm 生态代理），默认隔离安装至 `~/.lfaa/cli-runtime/`，不污染系统全局环境，同时自动识别复用本机 PATH 已安装的 CLI。
- 新增顶部 **检查更新** 与行内 **更新到 vX.Y.Z** 快捷升级按钮，已安装代理自动展示来源徽章（`受管` / `系统`）与当前版本号。
- 安装、升级与卸载过程在行内实时展示可折叠日志流并支持中途取消；受管版本可在行尾「…」菜单中一键升级或安全卸载（不会误删系统全局 CLI）。
