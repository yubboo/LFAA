# 开发方案：LFAA 重新定位为「本地多 Agent 工程工作台与 CLI Agent 宿主」

> 状态：待负责人评审确认后按 Phase A → Phase B → Phase C 分阶段开工。
> 审批级别：**A1（中风险，跨阶段新功能与服务端进程/包管理能力）**；每个 Phase 开工前可按本方案范围逐步实施。

---

## 1. 定位与目标

将 LFAA 从「全栈自研单体重型 Agent」重新定位为：**本地多 Agent 工程工作台（轻量内置原生 Agent + 外部 CLI Agent 一键生态宿主）**。

- **核心原则**：不重复造各家前沿 Agent 的推理循环、上下文压缩与特化工具链轮子，而是把 LFAA 的工程投入集中在**工作台容器、Agent 一键生命周期管理、统一协议适配层与多 Agent 协作体验**。
- **内置 LFAA Agent（小鱼）定位**：保留现有可用能力，定位为「零外部依赖的开箱即用轻量原生 Agent + 多 Agent 协调/兜底角色」，后续不再与 Codex / Claude Code / DeepSeek Harness 等竞争重型编码引擎。
- **外部 CLI Agent 一等公民化**：用户可在 LFAA 内一键安装、一键升级、多账号隔离登录、自由切换与并行协作，直接获得 Codex、Claude Code、Antigravity、DeepSeek Harness（`dsh`）、OpenCode、Goose、Pi、Aider 等原生全能性能。

---

## 2. 调研与参考（强制 §0）

- **问题与关键词**：`stablyai/orca agent cli architecture`、`BytePioneer-AI/codex-host architecture agent cli`、`Agent Client Protocol ACP zed claude codex cli adapter`、本仓既有 `packages/host/web-server/src/cli-agents/` 与 `docs/plans/unified-multi-agent-chat.md`。
- **独立来源（查阅日期：2026-12-02）**：
  1. **Orca（`stablyai/orca`）**：https://github.com/stablyai/orca — Git Worktree 沙盒隔离 + `node-pty` 原生终端 + `orca` CLI 编排（Runs / Tasks / Inter-Agent Messaging / Decision Gates）。
  2. **Codex Host（`BytePioneer-AI/codex-host`）**：https://github.com/BytePioneer-AI/codex-host — 共享本地宿主架构、自动发现 18+ CLI Agent、Harness Adapter 统一协议翻译、`#` 并行委派以及会话中途跨 Agent 无损交接（Lossless Handoff）。
  3. **Agent Client Protocol（ACP）**：https://zed.dev/acp / https://github.com/agentclientprotocol — Zed 牵头的开源 JSON-RPC 2.0 over stdio 标准，已有 `agy acp`、`@agentclientprotocol/claude-agent-acp`、`@agentclientprotocol/codex-acp`、OpenCode、Goose 等生态适配器。
  4. **本仓既有实现**：`packages/host/web-server/src/cli-agents/` 已实现 14 个代理目录（`catalog.ts`）、本机探测与版本读取（`detector.ts`）、多账户隔离（`store.ts`）、OAuth 登录引导（`login-manager.ts`）、`codex app-server` 与 `agy acp` 持久进程池及 `claude stream-json` 执行器（`runner.ts`）。
- **候选方案与取舍**：
  - **安装隔离方案**：
    - 候选 1：全部走系统全局安装（`npm install -g` / `pip`）。缺点：易污染用户系统环境、受全局权限/版本冲突影响，卸载升级不可控。
    - 候选 2（**选定**）：**LFAA 受管运行时目录优先（`~/.lfaa/cli-runtime/<agentId>`）+ 自动兼容复用系统已安装 CLI**。未安装时一键装进受管目录（`npm install --prefix` / `uv tool` / 独立二进制目录），既不污染全局环境又能精确管理版本与一键卸载/升级；若用户本机 PATH 已装过同名 CLI，默认直接识别复用，同时允许在设置中切换「使用受管版本 / 使用系统版本」。
  - **协议接入方案**：
    - 候选 1：为 14+ 个 CLI 逐个编写私有 stdout 正则解析器。缺点：上游一改输出格式就坏，维护成本高。
    - 候选 2（**选定**）：**三轨并存（原生专精协议 + 通用 ACP 协议 + PTY 终端兜底）**。Codex 保持 `app-server` 原生直连、Claude 保持 `stream-json` 或可选 ACP；将现有 `agy-acp-pool.ts` 抽象为通用 **ACP Client Pool**，一次性承接 `agy`、`dsh`（若支持 ACP/JSON 流）、`opencode`、`goose` 及 ACP Registry 适配器；暂不支持结构化协议的 CLI 自动走集成 PTY 终端模式。
  - **许可与维护安全**：不复制粘贴外部闭源或 GPL/AGPL 代码；所有外部 CLI 均以独立子进程（`spawn` / PTY）方式按用户指令安装并调用，遵守各上游工具官方许可与用户自有订阅/凭据，LFAA 不存储或转发任何第三方密钥明文。

---

## 3. 分阶段实施路线（A → B → C）

### Phase A：一键安装、一键更新、卸载与版本管理（首阶段优先）

**目标**：让用户在 LFAA 界面里点一下就能安装、检测更新、一键升级、卸载任意目录内的 CLI Agent，不再需要手动打开终端复制粘贴命令。

1. **结构化安装清单（扩展 `catalog.ts`）**
   - 在 `CliAgentDefinition` 增加 `installSpec`：
     - `strategy`: `"npm" | "uv" | "pip" | "script" | "manual"`
     - `packageName`（如 `@openai/codex`、`@anthropic-ai/claude-code`、`@deepseek-ai/harness`、`opencode-ai`、`@mariozechner/pi-coding-agent` 等）
     - `registryLookup`: 用于查询最新稳定版本号（如 npm registry `latest` tag，带本地缓存与超时降级）
     - `updateStrategy` / `uninstallSupported`
   - 保留 `installHint` 与 `docsUrl` 作为人工兜底提示。

2. **受管安装与探测融合（新增 `installer.ts`，升级 `detector.ts`）**
   - 受管目录布局：`~/.lfaa/cli-runtime/npm/<agentId>`（通过 `npm install --prefix <dir> <pkg>@latest --no-audit --no-fund` 独立隔离安装，避免不同 CLI 依赖冲突）。
   - `detector.ts` 同时探测两处来源：
     - `managedBinaryPath`（受管目录 `node_modules/.bin/<binary>`）
     - `systemBinaryPath`（系统 `PATH`）
   - `CliAgentSnapshot` 新增字段：
     - `installSource: "managed" | "system" | "none"`
     - `preferredSource: "auto" | "managed" | "system"`（默认 `auto`：优先受管版本，无受管版本则复用系统版本）
     - `latestVersion: string | null`、`hasUpdate: boolean`、`canAutoInstall: boolean`
     - `activeTask: CliAgentInstallTask | null`（安装/升级/卸载进行态）

3. **后台任务流式日志与 HTTP/SSE 契约（扩展 `handlers-cli-agents.ts`）**
   - `POST /api/cli-agents/:id/install`：启动受管安装（支持可选 `source: "managed" | "global"`，默认 `managed`），返回 `taskId`。
   - `POST /api/cli-agents/:id/update`：升级到最新稳定版，返回 `taskId`。
   - `POST /api/cli-agents/:id/uninstall`：卸载受管目录中的 CLI（绝不误删用户系统全局安装），返回 `taskId`。
   - `POST /api/cli-agents/check-updates`：并发查询已安装 CLI 的最新版本（带 10 分钟缓存）。
   - `GET /api/cli-agents/tasks/:taskId/events`（SSE）：实时推送安装/升级命令的标准输出日志、进度阶段与终态结果；结束后自动触发 `store.getOverview({ refresh: true })`。
   - `POST /api/cli-agents/tasks/:taskId/cancel`：中止卡住的安装任务。

4. **前端体验升级（`ui-chat` 设置中心 + 工作台快捷入口）**
   - 遵循 `docs/standards/settings-ui.md` 与 `docs/standards/floating-cards.md`：
     - 未安装的 CLI 行直接显示 **「一键安装」** 按钮（仅 `manual` 类如无法自动下载的保留「查看安装说明」）。
     - 已安装的 CLI 显示当前版本与来源徽章（`受管` / `系统`）；检测到新版本时显示 **「更新到 vX.Y.Z」** 按钮；顶部提供 **「检查更新」**。
     - 安装/更新过程中行内展开紧凑的流式日志折叠条（支持取消），完成后自动刷新为可用状态并可直接「登录」或「开始对话」。

---

### Phase B：统一协议适配层（通用 ACP 客户端 + DSH 等聊天直连）

**目标**：打破「只有 Codex / Claude / AGY 支持聊天」的限制，让 DSH、OpenCode、Goose、Pi 等主流开源 Agent 也能以低维护成本在 LFAA 聊天区原生流式对话。

1. **抽象 `CliAgentAdapter` 契约**
   - 在 `packages/host/web-server/src/cli-agents/adapters/` 建立统一适配器接口：
     - `id`、`protocol`: `"native-app-server" | "acp" | "stream-json" | "pty-only"`
     - `runTurn(input, emitEvent)`、`listModels()`、`abort(sessionId)`、`dispose()`
   - 将现有 `agy-acp-pool.ts` 中与 Antigravity 无关的 JSON-RPC 2.0 / ACP 握手、会话复用、流式 `session/update`、权限审批回调抽离为通用 **`acp-client-pool.ts`**。
2. **多 Agent 协议接入**
   - `agy`、`opencode`、`goose` 以及社区 ACP 包装器（如 `@agentclientprotocol/claude-agent-acp`、`@agentclientprotocol/codex-acp`）统一复用 `acp-client-pool.ts`。
   - 为 **DeepSeek Harness（`dsh`）** 核实其最新版本 CLI 协议（优先 ACP 或结构化 JSON 流，无法直连时提供无缝内嵌终端模式），打通 `supportsChat: true`。
3. **支持自定义 / 扩展 CLI 注册**
   - 允许在 `~/.lfaa/cli-agents.json` 注册自定义 ACP / CLI Agent（名称、命令、参数、工作目录策略），使新出现的开源 Agent 无需改代码即可接入。

---

### Phase C：跨 Agent 自由切换与上下文无损交接（Handoff）

**目标**：让用户在同一个项目、同一条任务线里自由切换不同 Agent，同时保持上下文连贯（参考 `codex-host` Lossless Handoff 与 `orca` Worktree 隔离）。

1. **会话内一键切换主 Agent**
   - 在主聊天输入框（Composer）与会话标签栏直接切换当前对话的 Agent（如：先用 Claude Code 做方案 → 切 Codex 写代码 → 切 DSH 或 Antigravity 做审查）。
2. **跨 Agent 上下文交接包（Handoff Context Builder）**
   - 当会话从 Agent A 切换到 Agent B 且 Agent B 尚未拥有原生线程 ID 时，Host 自动将最近轮次摘要、关键变更文件清单（`git status` / diff 摘要）与当前任务目标装配为结构化交接上下文注入首轮提示词，实现“换脑不失忆”。
3. **多 Worktree 并行派活闭环**
   - 强化 `WorktreeAgentPicker`：新建 Worktree 时直接选定目标 CLI Agent（若未安装可直接触发 Phase A 一键安装），在左二栏清晰标识每个 Worktree 对应的 Agent 徽章与运行状态。

---

## 4. 预计涉及包与文件

### Phase A（本轮首阶段）

- **Host 侧（`packages/host/web-server`）**：
  - 修改：`src/cli-agents/catalog.ts`、`src/cli-agents/detector.ts`、`src/cli-agents/store.ts`、`src/handlers/handlers-cli-agents.ts`
  - 新增：`src/cli-agents/installer.ts`（受管安装/升级/卸载任务管理器与流式日志）
  - 新增：`src/cli-agents/version-check.ts`（npm/上游最新版本查询与缓存）
  - 新增测试：`tests/cli-agents-installer.test.ts`
- **Client 侧（`packages/client/ui-chat`）**：
  - 修改：`client/settings/cli-agents-client.ts`、`client/settings/CliAgentsPanel.tsx`、`client/settings/CliAgentsPanel.module.css`、`client/settings/CliAgentMoreMenu.tsx`
  - 新增：`client/settings/CliInstallLogBar.tsx` + `CliInstallLogBar.module.css`（安装/升级流式日志与取消控件）

### Phase B & C（后续阶段，各自按子计划细化）

- `packages/host/web-server/src/cli-agents/adapters/*`（通用 ACP 客户端与协议路由）
- `packages/core/session` & `packages/host/web-server/src/cli-agents/handoff.ts`（跨 Agent 上下文交接）
- `packages/client/ui-chat` & `packages/client/ui-workspace`（主界面 Agent 切换与 Worktree 联动）

---

## 5. 不修改的范围

- **不删除现有内置 Agent 及其核心包**（`packages/core/*` 保持稳定运行，作为开箱即用原生 Agent 与公共底座，仅冻结重型重复造轮子的新投入）。
- **不触碰当前工作区已有的未提交业务改动**（开工前先保护现有 `git status` 中的用户修改）。
- **不引入新的顶层目录或破坏 `docs/architecture/dependency-rules.json` 的依赖方向**；所有安装器逻辑留在 `packages/host/web-server`，前端仅通过 HTTP/SSE 契约通信。

---

## 6. 风险与回滚办法

- **主要风险**：
  1. Windows 下 `npm.cmd` / `cmd.exe` 路径空格、权限与编码问题，以及子进程取消时可能残留进程树。
     - 缓解：统一使用 `spawn` + `windowsHide: true`、非 shell 注入参数数组、取消时在 Windows 走 `taskkill /T /F`，并通过单测覆盖命令构造与超时/取消路径。
  2. 国内/受限网络下 npm registry 拉取超时。
     - 缓解：继承用户本机 npm registry 配置、实时输出安装日志便于排查、支持随时取消与回退到手动安装提示。
  3. 误删用户系统已安装的全局 CLI。
     - 缓解：卸载接口严格校验目标路径位于 `~/.lfaa/cli-runtime/` 内，系统路径只读不删。
- **回滚办法**：
  - Phase A 的安装状态与受管二进制全部隔离在 `~/.lfaa/cli-runtime/`，若需回滚只需还原对应 PR/提交并删除 `~/.lfaa/cli-runtime/`，完全不影响现有 `~/.lfaa/cli-agents.json` 与用户系统 PATH。

---

## 7. 验证计划与验收条件（Phase A）

1. **单元测试**：覆盖安装命令构造、受管/系统双源探测优先级、版本比较（`semver`）、卸载路径越界防护、任务取消与错误态。
2. **静态与架构门禁**：`pnpm check`、`pnpm check:arch`、`pnpm typecheck`、`pnpm lint`、`pnpm build` 全部通过。
3. **实测验收（含深色/浅色双主题）**：
   - 重启本地 `pnpm lfaa web`（5173），运行 `pnpm verify:web`。
   - 内置浏览器打开设置中心「CLI 代理」：验证未安装代理显示一键安装、触发安装/检查更新能看到真实状态与流式日志、已安装代理正确展示来源（受管/系统）与版本号、深浅主题及窄屏下无排版错乱且控制台 0 报错。
