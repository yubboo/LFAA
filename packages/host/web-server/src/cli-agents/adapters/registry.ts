// CLI 代理协议适配器注册表：统一按 protocol 路由至 native-app-server、通用 ACP、stream-json 或终端提示。
// 关联：packages/host/web-server/src/cli-agents/runner.ts；运行环境：Node Host。
import type { ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";
import { resolveAgyTargetModelId } from "../agy-acp-pool";
import type { CliAgentProtocol } from "../catalog";
import { runCodexAppServerTurn } from "../codex-session-runner";
import { CodexThreadStore } from "../codex-thread-store";
import { AcpClientPool, sharedAcpClientPool } from "./acp-client-pool";
import { PiRpcClientPool, sharedPiRpcClientPool } from "./pi-rpc-client-pool";
import type { CliAgentAdapter, CliAgentAdapterContext } from "./types";

export interface AdapterRegistryOptions {
  acpPool?: AcpClientPool;
  piRpcPool?: PiRpcClientPool;
  runStreamJsonTurn: (
    input: ExternalBackendRunInput,
    ctx: CliAgentAdapterContext,
  ) => Promise<ExternalBackendRunResult>;
}

/** 根据协议轨构造统一适配器集合，供 runner 按 snapshot.protocol 调度。 */
export function createCliAgentAdapterRegistry(
  options: AdapterRegistryOptions,
): Record<CliAgentProtocol, CliAgentAdapter> {
  const acpPool = options.acpPool ?? sharedAcpClientPool;
  const piRpcPool = options.piRpcPool ?? sharedPiRpcClientPool;
  const fallbackThreadStore = new CodexThreadStore();

  const nativeAppServerAdapter: CliAgentAdapter = {
    protocol: "native-app-server",
    runTurn(input, ctx) {
      return runCodexAppServerTurn(input, {
        binaryPath: ctx.binaryPath,
        cwd: ctx.cwd,
        env: ctx.env,
        extraArgs: ctx.extraArgs,
        selectedModel: ctx.snapshot.selectedModel,
        selectedReasoningEffort: ctx.snapshot.selectedReasoningEffort,
        selectedServiceTier: ctx.snapshot.selectedServiceTier,
        account: ctx.activeAccount,
        threadStore: ctx.codexThreadStore ?? fallbackThreadStore,
        ...(ctx.codexSpawnProcess ? { spawnProcess: ctx.codexSpawnProcess } : {}),
      });
    },
  };

  const acpAdapter: CliAgentAdapter = {
    protocol: "acp",
    runTurn(input, ctx) {
      const effectiveEffort = ctx.snapshot.selectedReasoningEffort?.trim() || input.reasoningEffort || null;
      const isAgy = ctx.snapshot.id === "agy";
      const acpArgs = ctx.snapshot.acpArgs && ctx.snapshot.acpArgs.length > 0
        ? ctx.snapshot.acpArgs
        : ["acp"];
      const autoApproveArgs = ctx.snapshot.acpAutoApproveArgs && ctx.snapshot.acpAutoApproveArgs.length > 0
        ? ctx.snapshot.acpAutoApproveArgs
        : [];
      return acpPool.runTurn(input, {
        agentId: ctx.snapshot.id,
        agentName: ctx.snapshot.name,
        binaryPath: ctx.binaryPath,
        acpArgs,
        autoApproveArgs,
        cwd: ctx.cwd,
        env: ctx.env,
        extraArgs: ctx.extraArgs,
        ...(isAgy && ctx.antigravityAuthMethod ? { authMethod: ctx.antigravityAuthMethod } : {}),
        selectedModel: ctx.snapshot.selectedModel,
        reasoningEffort: effectiveEffort,
        ...(isAgy ? { resolveModelId: resolveAgyTargetModelId } : {}),
      });
    },
    invalidate(agentId) {
      if (agentId) acpPool.invalidateByAgent(agentId);
      else acpPool.invalidateAll();
    },
    dispose() {
      acpPool.invalidateAll();
    },
  };

  const piRpcAdapter: CliAgentAdapter = {
    protocol: "pi-rpc",
    runTurn(input, ctx) {
      const effectiveEffort = ctx.snapshot.selectedReasoningEffort?.trim() || input.reasoningEffort || null;
      return piRpcPool.runTurn(input, {
        agentName: ctx.snapshot.name,
        binaryPath: ctx.binaryPath,
        cwd: ctx.cwd,
        env: ctx.env,
        extraArgs: ctx.extraArgs,
        selectedModel: ctx.snapshot.selectedModel,
        reasoningEffort: effectiveEffort,
      });
    },
    invalidate() {
      piRpcPool.invalidateAll();
    },
    dispose() {
      piRpcPool.invalidateAll();
    },
  };

  const streamJsonAdapter: CliAgentAdapter = {
    protocol: "stream-json",
    runTurn(input, ctx) {
      return options.runStreamJsonTurn(input, ctx);
    },
  };

  const ptyOnlyAdapter: CliAgentAdapter = {
    protocol: "pty-only",
    runTurn(_input, ctx) {
      return Promise.reject(
        new Error(`${ctx.snapshot.name} 目前仅支持在集成终端中启动，暂不支持聊天框直连。`),
      );
    },
  };

  return {
    "native-app-server": nativeAppServerAdapter,
    acp: acpAdapter,
    "pi-rpc": piRpcAdapter,
    "stream-json": streamJsonAdapter,
    "pty-only": ptyOnlyAdapter,
  };
}
