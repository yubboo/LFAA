---
description: "Four-column shell: navigation, sidebars, context panel, and the workbench contribution service."
kind: "package"
---

# @lfaa/ui-layout

English | [中文](README.zh.md)

## Summary

Four-column shell: navigation, sidebars, context panel, and the workbench contribution service.

This package lives in `packages/ui/layout`.

## Exports

| Entry | Target | Purpose |
|---|---|---|
| `.` | `./lib/index.js` | Host entry (default-exports the plugin) |
| `./contract` | `./lib/types/contract/index.js` | Public contract with no Node or DOM dependency |
| `./src/*` | `./src/*` | Source escape hatch for this repository's tooling |
| `./client` | `./client/index.tsx` | Browser entry consumed by Vite |
| `./package.json` | `./package.json` | Package manifest |

## Dependencies

- `@lfaa/ui-primitives`

## Dev Note

The second-column project and conversation list keeps a stable inline-end scrollbar gutter. Long lists can start scrolling without narrowing or shifting the shared project/session title columns.

The central workspace bar exposes a disposable center contribution slot between its left and right control groups; the chat client uses it for session tabs.
