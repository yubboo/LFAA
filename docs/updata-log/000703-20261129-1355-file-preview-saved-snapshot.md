# DEV-000703 文件预览回退到成功读取快照

- 日期：2026-11-29 13:55–14:03（Asia/Shanghai，UTC+08:00）
- 类型：Bug 修复
- 现象：会话在 Full 权限下成功读取授权目录外文件，但点击文件活动打开右栏时，预览接口按工作区根目录重新读取并显示「路径越界拦截」。
- 修复：右栏仍先请求当前文件；只有后端明确返回授权路径越界，且该 `read_file` 步骤已成功并保存结果时，才展示这次工具调用保存的文本快照，并告知用户该内容来自读取时。解析行号前缀、保留起始行号和截断状态。不会扩大授权根，也不会为越界路径发起新读取。
- 同步修正文件活动预览的会话根解析：工作树会话按实际会话授权根读取；其他授权目录外路径仍被拒绝。
- 调研与参考：检索词 `LFAA read_file activity resultPreview`、`file-activity session workspace roots`、`full permission file preview path boundary`。检查本仓 `packages/core/agent/src/file-activity.ts`、`packages/core/agent/src/run/activity-file.ts`、`packages/core/agent/src/run/act-runner.ts`、`packages/core/tools/src/builtin-tools.ts`、`packages/client/ui-chat/client/workbench/FileChangePreview.tsx`。读取工具结果已将正文按 `行号: 内容` 存入 `AgentStepTrace.resultPreview`；边界检查则集中在 `resolveSafeWorkspacePath`。候选方案：A. 扩大预览接口路径授权，B. 在明确越界时显示此前成功读取并保存的活动快照。采用 B，避免把一次读取授权转成新路径读取权限。无外部参考：该行为由本项目的权限模式、工具轨迹保存结构及授权根接口决定，外部实现无法替代本仓契约核对；未增加依赖或复制代码。
- 验证：`pnpm --filter @lfaa/client-ui-chat typecheck` 通过；`pnpm lint` 检查 880 个文件、0 个问题。会话根回归用例 `pnpm test:pkg agent-http-file-activity` 在本轮前序排查中通过（1/1）。本次保存快照回退尚未在内置浏览器中复验；未运行本轮全仓门禁。
- 文件：`docs/architecture/repository-map.md`、`docs/dev-log/000601-000800.md`、`docs/features/file-activity-disclosure.md`、`docs/updata-log/000703-20261129-1355-file-preview-saved-snapshot.md`、`packages/client/ui-chat/client/locales.data.ts`、`packages/client/ui-chat/client/shared/file-activity.ts`、`packages/client/ui-chat/client/workbench/FileChangePreview.tsx`、`packages/core/agent/src/http-handler.ts`、`packages/core/agent/tests/agent-http-file-activity.test.ts`、`packages/host/web-server/src/handlers/handlers-chat.ts`。
