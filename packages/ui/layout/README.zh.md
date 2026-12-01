---
description: "LFAA 应用共享四栏可折叠布局契约、侧栏导航、工作区 Shell、Cordis workbench 服务与外观设置。"
kind: "package"
---

# @lfaa/ui-layout

[English](README.md) | 中文

## 摘要

LFAA 应用共享四栏可折叠布局契约、侧栏导航、工作区 Shell、Cordis workbench 服务与外观设置。

本包位于 `packages/ui/layout`。

## 导出

| 子路径 | 目标 | 用途 |
|---|---|---|
| `.` | `./lib/index.js` | Host 入口（默认导出插件本体） |
| `./contract` | `./lib/types/contract/index.js` | 公开契约，无 Node 或 DOM 依赖 |
| `./src/*` | `./src/*` | 源码逃生口，仅供本仓工具链 |
| `./client` | `./client/index.tsx` | 浏览器入口，供 Vite 消费 |
| `./package.json` | `./package.json` | 清单文件 |

## 依赖

- `@lfaa/ui-primitives`

## 开发说明

左二项目与会话列表在右侧常驻预留滚动条槽位；长列表开始滚动时不会缩窄或挤动项目/会话的共享标题列。

中央工作区顶栏在左右两组控件之间提供可撤销的内容插槽；聊天客户端用它放置会话标签。

左二导航按项目、主工作区或真实工作树及会话组织；工作树由项目插件提供，失效和加载失败有明确状态。切换标签时临时展开当前会话所在位置，不改变用户保存的折叠偏好。

每个工作区以卡片收纳其会话；卡片数量表示会话数，不推断实际运行的智能体数。主工作区分支不可用时使用通用名称。
