// Antigravity（agy acp）兼容包装层：复用通用 AcpClientPool，保留 agy 模型强度后缀与外部调用签名。
// 关联：packages/host/web-server/src/cli-agents/adapters/acp-client-pool.ts；运行环境：Node Host。
import type { ExternalBackendRunInput, ExternalBackendRunResult } from "@lfaa/agent";
import { sharedAcpClientPool } from "./adapters/acp-client-pool";
import type { AntigravityAuthMethod } from "./antigravity-auth";

export interface AgyAcpTurnOptions {
  binaryPath: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  authMethod: AntigravityAuthMethod;
  extraArgs: string[];
  selectedModel: string | null;
  reasoningEffort: string | null;
}

/** 将基础模型 ID 与推理强度拼合为 agy 模型 ID（如 gemini-4-neon + low → gemini-4-neon-low）。 */
export function resolveAgyTargetModelId(selectedModel: string | null, effort: string | null): string | null {
  const base = selectedModel?.trim();
  if (!base) return null;
  if (/(?:^|-)(?:low|medium|high|xhigh|max)$/iu.test(base)) return base;
  const eff = effort?.trim().toLowerCase();
  if (eff && ["low", "medium", "high", "xhigh", "max"].includes(eff) && /^gemini-/iu.test(base)) {
    return `${base}-${eff}`;
  }
  return base;
}

/** 保持向后兼容的 agy 进程池门面，内部统一委托至 sharedAcpClientPool。 */
export class AgyAcpPool {
  runTurn(input: ExternalBackendRunInput, options: AgyAcpTurnOptions): Promise<ExternalBackendRunResult> {
    return sharedAcpClientPool.runTurn(input, {
      agentId: "agy",
      agentName: "Antigravity",
      binaryPath: options.binaryPath,
      acpArgs: ["acp"],
      autoApproveArgs: ["--dangerously-skip-permissions"],
      cwd: options.cwd,
      env: options.env,
      authMethod: options.authMethod,
      extraArgs: options.extraArgs,
      selectedModel: options.selectedModel,
      reasoningEffort: options.reasoningEffort,
      resolveModelId: resolveAgyTargetModelId,
    });
  }

  invalidateAll(): void {
    sharedAcpClientPool.invalidateByAgent("agy");
  }
}

export const agyAcpPool = new AgyAcpPool();
