// CLI 代理统一协议适配器契约：定义所有外部 CLI 代理执行后端的公共接口与上下文结构。
// 关联：packages/host/web-server/src/cli-agents/adapters/；运行环境：Node Host。
import type { ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";
import type { AntigravityAuthMethod } from "../antigravity-auth";
import type { CliAgentAccount, CliAgentProtocol, CliAgentSnapshot } from "../catalog";
import type { CodexAppServerSpawn } from "../codex-app-server-client";
import type { CodexThreadStore } from "../codex-thread-store";

export interface CliAgentAdapterContext {
  snapshot: CliAgentSnapshot;
  binaryPath: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  extraArgs: string[];
  activeAccount: CliAgentAccount | null;
  /** Antigravity 专属认证方式（仅 agentId === "agy" 时传入）。 */
  antigravityAuthMethod?: AntigravityAuthMethod;
  /** Codex 专属会话线程持久化存储。 */
  codexThreadStore?: CodexThreadStore;
  /** 测试注入用 Codex 子进程构造器。 */
  codexSpawnProcess?: CodexAppServerSpawn;
}

export interface CliAgentAdapter {
  readonly protocol: CliAgentProtocol;
  runTurn(input: ExternalBackendRunInput, ctx: CliAgentAdapterContext): Promise<ExternalBackendRunResult>;
  invalidate?(agentId?: string): void;
  dispose?(): void;
}
