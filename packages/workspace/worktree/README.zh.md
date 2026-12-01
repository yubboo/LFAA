---
description: "Git 工作树隔离：按会话创建独立检出目录、读取状态并在安全校验后清理。"
kind: "package"
---

# @lfaa/worktree

[English](README.md) | 中文

## 摘要

Git 工作树隔离：按会话创建独立检出目录、读取状态并在安全校验后清理。

本包位于 `packages/workspace/worktree`。

## 导出

| 子路径 | 目标 | 用途 |
|---|---|---|
| `.` | `./lib/index.js` | Host 入口（默认导出插件本体） |
| `./contract` | `./lib/types/contract/index.js` | 公开契约，无 Node 或 DOM 依赖 |
| `./src/*` | `./src/*` | 源码逃生口，仅供本仓工具链 |
| `./package.json` | `./package.json` | 清单文件 |

## 依赖

- `@lfaa/workspace`

## 开发说明

仓库信息包含当前提交、本地分支对应提交和目标父目录。客户端提供预期起点提交时，若引用已变化则拒绝创建，避免静默使用不同基线。未提交改动保留在原检出目录。

仓库信息接口的可选查询用于侧栏：无法确定分支时返回空值；默认查询仍保留原有错误响应。
