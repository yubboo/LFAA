---
description: "LFAA 资料库与存储：数据根路径、资产与产物、加密 JSON 配置持久化和跨目录迁移。"
kind: "package"
---

# @lfaa/storage

[English](README.md) | 中文

## 摘要

LFAA 资料库与存储：数据根路径、资产与产物、加密 JSON 配置持久化和跨目录迁移。

本包位于 `packages/core/storage`。

## 导出

| 子路径 | 目标 | 用途 |
|---|---|---|
| `.` | `./lib/index.js` | Host 入口（默认导出插件本体） |
| `./src/*` | `./src/*` | 源码逃生口，仅供本仓工具链 |
| `./package.json` | `./package.json` | 清单文件 |

## 依赖

无 workspace 依赖。

## 开发说明

Host 包可通过 `readEncryptedJson` 与 `writeEncryptedJson` 保存本机 AES-256-GCM JSON 文件。版本化的 `version` / `data` 信封与同名 `.key` 密钥文件保持兼容，MCP 和 CLI 连接器可沿用现有配置。
