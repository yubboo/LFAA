---
description: "LFAA 核心聊天与 Agent 工作台业务包，提供会话管理、流式思考/行动/检查步骤可视化与模型规则设置界面。（浏览器半，已从 @lfaa/chat 拆出）。"
kind: "package"
---

# @lfaa/client-ui-chat

[English](README.md) | 中文

## 摘要

LFAA 核心聊天与 Agent 工作台业务包，提供会话管理、流式思考/行动/检查步骤可视化与模型规则设置界面。（浏览器半，已从 @lfaa/chat 拆出）。

本包位于 `packages/client/ui-chat`。

## 导出

| 子路径 | 目标 | 用途 |
|---|---|---|
| `.` | `./lib/index.js` | Host 半：只导出入口说明符 |
| `./src/*` | `./src/*` | 源码逃生口，仅供本仓工具链 |
| `./client` | `./client/index.tsx` | 浏览器入口，由 `apps/web` 挂载 |
| `./package.json` | `./package.json` | 清单文件 |

## 依赖

- `@lfaa/client-ui-browser`
- `@lfaa/client-ui-tool-media`
- `@lfaa/llm`
- `@lfaa/memory`
- `@lfaa/metrics`
- `@lfaa/ui-icons`
- `@lfaa/ui-layout`
- `@lfaa/ui-primitives`
- `@deepseek-ai/cordis`
- `@tabler/icons-react`
- `react`
- `react-dom`

## 开发说明

渲染与客户端状态在 `client/` 下；能力包 `@lfaa/chat` 只保留 Host 侧。

工作台展开显式浏览器预览，并显示实时操作、定向验收结果及可用截图。

长期记忆页支持按类型与关键词筛选、编辑正文与类型、统计生效/已替代/已归档条数；删除动作单独放在页面最末的危险分组。

输入区图片附件点击预览时约占屏幕七成（四周留白，支持 1:1 与缩放，放大后仍保持清晰），右键菜单提供复制 / 另存为 / 移除；在草稿文字未改动前，Ctrl+Z 可撤回最近一次插入。

打开的聊天会话显示在中央工作区顶栏的可关闭标签中；同一时间只挂载活动会话视图。

活动标签向工作台提供项目和工作树上下文。草稿标签保留各自的上下文；改绑项目时会清除属于其他项目的工作树。开始页使用统一工作空间，不再提供聊天／工作模式切换。

中央标签栏的“+”启动面板可搜索已打开聊天、最近会话和可用 Agent，并快捷打开现有终端、浏览器与代码审查工作区。
