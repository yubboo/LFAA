---
description: "Library layout, asset and artifact storage, encrypted JSON configuration persistence, and cross-directory data-root migration."
kind: "package"
---

# @lfaa/storage

English | [中文](README.zh.md)

## Summary

Library layout, asset and artifact storage, encrypted JSON configuration persistence, and cross-directory data-root migration.

This package lives in `packages/core/storage`.

## Exports

| Entry | Target | Purpose |
|---|---|---|
| `.` | `./lib/index.js` | Host entry (default-exports the plugin) |
| `./src/*` | `./src/*` | Source escape hatch for this repository's tooling |
| `./package.json` | `./package.json` | Package manifest |

## Dependencies

No workspace dependencies.

## Dev Note

Host packages use `readEncryptedJson` and `writeEncryptedJson` for local AES-256-GCM JSON files. The versioned `version` / `data` envelope and sibling `.key` file remain compatible with the MCP and CLI connector stores.
