---
description: "LFAA 工作区与本地项目插件包，提供 Host 服务契约与 Client 侧栏/工作区/右侧上下文面板贡献。（浏览器半，已从 @lfaa/workspace 拆出）。"
kind: "package"
---

# @lfaa/client-ui-workspace

[English](README.md) | 中文

## 摘要

LFAA 工作区与本地项目插件包，提供 Host 服务契约与 Client 侧栏/工作区/右侧上下文面板贡献。（浏览器半，已从 @lfaa/workspace 拆出）。

本包位于 `packages/client/ui-workspace`。

## 导出

| 子路径 | 目标 | 用途 |
|---|---|---|
| `.` | `./lib/index.js` | Host 半：只导出入口说明符 |
| `./src/*` | `./src/*` | 源码逃生口，仅供本仓工具链 |
| `./client` | `./client/index.tsx` | 浏览器入口，由 `apps/web` 挂载 |
| `./package.json` | `./package.json` | 清单文件 |

## 依赖

- `@lfaa/ui-layout`
- `@lfaa/ui-primitives`
- `@deepseek-ai/cordis`
- `@tabler/icons-react`
- `react`
- `react-dom`

## 开发说明

渲染与客户端状态在 `client/` 下；能力包 `@lfaa/workspace` 只保留 Host 侧。

新建工作树表单提供本地分支候选，并显示已知起点提交和目标父目录。仓库信息不可用时禁止创建；展示的起点发生变化时提示用户重新确认。

左二工作区卡片读取真实主分支；分支不可用时仍可查看已加载的工作树与会话。
