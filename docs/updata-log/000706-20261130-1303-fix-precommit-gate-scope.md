# DEV-000706 修复提交门禁全仓报错与启动器退出码

- 日期：2026-11-30 12:34–13:04（Asia/Shanghai，UTC+08:00）
- 类型：Bug 修复
- 现象：菜单 4 暂存 24 个文件后，提交钩子报告一个不在暂存清单中的组件超过 400 行并拒绝提交；启动器只说空白检查通过，而且调用 `lfaa.bat 4` 最终返回成功码 0。
- 根因与修复：`.githooks/pre-commit` 的空白检查针对暂存内容，而 `check-workspace` 按设计扫描整个 `packages/` 与 `apps/`。`RightBrowserPane.tsx` 当时有 415 行，触发全仓 `file-size` 规则；按职责抽出导航地址/错误页纯函数后组件降至硬上限内。提交错误提示现在说明全仓扫描范围；菜单 4/5 的安全检查、提交或推送失败向 `.bat` 返回非零，保留钩子原始输出。
- 规范：根 `AGENTS.md` 与 `docs/standards/AI-Agent-Development-Standards.md` 现在要求调整门禁前检查全仓基线，错误文件即使未暂存也要同轮修复；启动器 Git 路径必须在隔离仓库和本地模拟远端验收。
- 调研与参考：检查本仓 `.githooks/pre-commit`、`scripts/check-workspace.mjs`、`scripts/check-allowlist.json` 与启动器调用链；对比「缩小到暂存文件/新增豁免」和「修复全仓违规并保留全仓门禁」，采用后者。外部参考为 [Git 官方 githooks 手册](https://git-scm.com/docs/githooks#_pre_commit)，查阅日期 2026-11-30；Git `2.54.0.windows.1` 的 pre-commit 非零状态会中止提交。无外部代码复制、无新增依赖。
- 验证：修复前 Windows 集成回归复现失败提交仍返回 0；修复后 `pnpm test --filter lfaa-launcher.test.mjs` 1/1 通过，覆盖 `--help`、非法参数、钩子拒绝且不提交/不推送/退出 1，以及正常提交并推送到本地模拟远端/退出 0。实际 `.githooks/pre-commit`、`pnpm check`、`pnpm lint`、`pnpm typecheck`、`pnpm build` 与 `pnpm verify:web` 通过。全量 `pnpm test` 另有 15 项失败；截图夹具报告 localStorage 访问错误，均如实记录于 dev-log，未宣称完整 CI 通过。
- 文件：`AGENTS.md`、`docs/architecture/repository-map.md`、`docs/dev-log/000601-000800.md`、`docs/standards/AI-Agent-Development-Standards.md`、`docs/updata-log/000706-20261130-1303-fix-precommit-gate-scope.md`、`packages/client/ui-browser/client/panes/RightBrowserPane.tsx`、`packages/client/ui-browser/client/panes/browser-navigation-utils.ts`、`scripts/README.md`、`scripts/check-workspace.test.mjs`、`scripts/lfaa-launcher.test.mjs`、`scripts/lfaa.ps1`。
