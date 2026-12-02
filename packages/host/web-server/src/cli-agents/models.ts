// 官方 CLI 代理的实时模型目录拉取与缓存：Codex 走 app-server model/list，Antigravity 走 agy models，Claude 提供官方别名。
// 关联：packages/host/web-server/src/handlers/handlers-cli-agents.ts；运行环境：Node Host。
import { spawn } from "node:child_process";
import type { CliAgentModelOption, CliAgentModelsResult, CliAgentServiceTier } from "./catalog";
import { CodexAppServerClient, type CodexAppServerSpawn } from "./codex-app-server-client";
import type { CliAgentsStore } from "./store";

const FETCH_TIMEOUT_MS = 15_000;

interface CachedModelsEntry {
  source: "live" | "builtin";
  models: CliAgentModelOption[];
  fetchedAt: number;
}

const modelListCache = new Map<string, CachedModelsEntry>();

/** Claude Code 官方 CLI `--model` 别名清单（CLI 本身不提供 models 列举子命令）。 */
const CLAUDE_BUILTIN_MODELS: readonly CliAgentModelOption[] = [
  {
    id: "sonnet",
    displayName: "Sonnet",
    description: "日常编码与均衡推理（最新 Sonnet）",
    isDefault: true,
    reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    defaultReasoningEffort: "medium",
  },
  {
    id: "opus",
    displayName: "Opus",
    description: "复杂架构与深度推理（最新 Opus）",
    reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    defaultReasoningEffort: "high",
  },
  {
    id: "haiku",
    displayName: "Haiku",
    description: "快速轻量任务（最新 Haiku）",
    reasoningEfforts: ["low", "medium", "high"],
    defaultReasoningEffort: "low",
  },
  {
    id: "opusplan",
    displayName: "OpusPlan",
    description: "规划阶段用 Opus，执行阶段切回 Sonnet",
    reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    defaultReasoningEffort: "high",
  },
  {
    id: "best",
    displayName: "Best",
    description: "自动选择当前账号可用的最高能力模型",
    reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
    defaultReasoningEffort: "high",
  },
];

/** 解析 Codex app-server `model/list` 返回的 JSON 结果，过滤隐藏项并提取推理强度元数据。 */
export function parseCodexModelListResult(raw: unknown): CliAgentModelOption[] {
  const container = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const rows = Array.isArray(container?.data) ? container.data : [];
  const items: CliAgentModelOption[] = [];

  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    if (rec.hidden === true) continue;
    const id = typeof rec.id === "string" && rec.id.trim()
      ? rec.id.trim()
      : typeof rec.model === "string" && rec.model.trim()
        ? rec.model.trim()
        : "";
    if (!id) continue;

    const displayName = typeof rec.displayName === "string" && rec.displayName.trim() ? rec.displayName.trim() : id;
    const description = typeof rec.description === "string" && rec.description.trim() ? rec.description.trim() : undefined;
    const isDefault = rec.isDefault === true;
    const defaultEffort = typeof rec.defaultReasoningEffort === "string" && rec.defaultReasoningEffort.trim()
      ? rec.defaultReasoningEffort.trim()
      : null;

    const efforts: string[] = [];
    if (Array.isArray(rec.supportedReasoningEfforts)) {
      for (const entry of rec.supportedReasoningEfforts) {
        if (typeof entry === "string" && entry.trim()) {
          efforts.push(entry.trim());
        } else if (entry && typeof entry === "object") {
          const effortValue = (entry as Record<string, unknown>).reasoningEffort;
          if (typeof effortValue === "string" && effortValue.trim()) efforts.push(effortValue.trim());
        }
      }
    }

    const serviceTiers: CliAgentServiceTier[] = [];
    if (Array.isArray(rec.serviceTiers)) {
      for (const entry of rec.serviceTiers) {
        if (!entry || typeof entry !== "object") continue;
        const tier = entry as Record<string, unknown>;
        const tierId = typeof tier.id === "string" ? tier.id.trim() : "";
        if (!tierId) continue;
        const tierName = typeof tier.name === "string" && tier.name.trim() ? tier.name.trim() : tierId;
        const tierDesc = typeof tier.description === "string" && tier.description.trim() ? tier.description.trim() : undefined;
        serviceTiers.push({ id: tierId, name: tierName, ...(tierDesc ? { description: tierDesc } : {}) });
      }
    }

    items.push({
      id,
      displayName,
      ...(description ? { description } : {}),
      ...(isDefault ? { isDefault: true } : {}),
      ...(efforts.length > 0 ? { reasoningEfforts: efforts } : {}),
      ...(defaultEffort ? { defaultReasoningEffort: defaultEffort } : {}),
      ...(serviceTiers.length > 0 ? { serviceTiers } : {}),
    });
  }

  return items;
}

const AGY_EFFORT_ORDER = ["low", "medium", "high", "xhigh", "max"] as const;
const AGY_EFFORT_SUFFIX_RE = /^(.+)-(low|medium|high|xhigh|max)$/iu;
const AGY_NAME_EFFORT_RE = /\s*\((?:Low|Medium|High|XHigh|Max)\)\s*$/iu;

/** 解析 `agy models` 标准输出并按基础模型归并思考强度变体（如 gemini-4-neon-low/medium/high/xhigh → Gemini 4 Neon + 4 档思考）。 */
export function parseAgyModelsOutput(stdout: string): CliAgentModelOption[] {
  const orderedKeys: string[] = [];
  const grouped = new Map<string, {
    id: string;
    displayName: string;
    efforts: Set<string>;
    rawVariants: Array<{ id: string; displayName: string }>;
  }>();

  for (const line of stdout.split(/\r?\n/u)) {
    if (!line.includes("\t")) continue;
    const [rawId, rawName] = line.split("\t");
    const id = rawId?.trim() ?? "";
    if (!id) continue;
    const displayName = rawName?.trim() || id;

    const match = AGY_EFFORT_SUFFIX_RE.exec(id);
    if (match?.[1] && match[2]) {
      const baseId = match[1];
      const effort = match[2].toLowerCase();
      const baseName = displayName.replace(AGY_NAME_EFFORT_RE, "").trim() || baseId;
      let bucket = grouped.get(baseId);
      if (!bucket) {
        bucket = { id: baseId, displayName: baseName, efforts: new Set(), rawVariants: [] };
        grouped.set(baseId, bucket);
        orderedKeys.push(baseId);
      }
      bucket.efforts.add(effort);
      bucket.rawVariants.push({ id, displayName });
      continue;
    }

    if (!grouped.has(id)) {
      grouped.set(id, { id, displayName, efforts: new Set(), rawVariants: [{ id, displayName }] });
      orderedKeys.push(id);
    }
  }

  const items: CliAgentModelOption[] = [];
  for (const key of orderedKeys) {
    const bucket = grouped.get(key);
    if (!bucket) continue;
    if (bucket.efforts.size >= 2) {
      const reasoningEfforts = AGY_EFFORT_ORDER.filter((level) => bucket.efforts.has(level));
      const defaultReasoningEffort = reasoningEfforts.includes("medium")
        ? "medium"
        : reasoningEfforts[0] ?? null;
      items.push({
        id: bucket.id,
        displayName: bucket.displayName,
        reasoningEfforts,
        defaultReasoningEffort,
      });
    } else {
      const only = bucket.rawVariants[0];
      if (only) {
        // Antigravity Orchestrator 同样支持 CLI --effort（低/中/高/极高），不再标记为不支持思考档位。
        const isOrchestrator = /orchestrator/iu.test(only.id) || /orchestrator/iu.test(only.displayName);
        items.push({
          id: only.id,
          displayName: only.displayName,
          ...(isOrchestrator
            ? { reasoningEfforts: ["low", "medium", "high", "xhigh"], defaultReasoningEffort: "medium" }
            : {}),
        });
      }
    }
  }

  return items;
}

async function fetchCodexLiveModels(
  binaryPath: string,
  env: NodeJS.ProcessEnv,
  spawnProcess?: CodexAppServerSpawn,
): Promise<CliAgentModelOption[]> {
  const client = CodexAppServerClient.spawn(
    binaryPath,
    ["app-server", "--listen", "stdio://"],
    {
      cwd: process.cwd(),
      env,
      shell: process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(binaryPath),
    },
    spawnProcess,
  );

  try {
    await client.initialize();
    const result = await client.request("model/list", {});
    return parseCodexModelListResult(result);
  } finally {
    await client.shutdown();
  }
}

function fetchAgyLiveModels(binaryPath: string, env: NodeJS.ProcessEnv): Promise<CliAgentModelOption[]> {
  return new Promise((resolve, reject) => {
    const useShell = process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(binaryPath);
    const child = spawn(binaryPath, ["models"], {
      cwd: process.cwd(),
      env,
      windowsHide: true,
      shell: useShell,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* ignore */ }
      reject(new Error("获取 Antigravity 模型列表超时。"));
    }, FETCH_TIMEOUT_MS);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => { stdout += chunk; });
    child.stderr.on("data", (chunk: string) => { stderr = `${stderr}${chunk}`.slice(-1000); });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const parsed = parseAgyModelsOutput(stdout);
      if (parsed.length > 0) {
        resolve(parsed);
        return;
      }
      if (code !== 0) {
        reject(new Error(stderr.trim() || `agy models 退出码 ${String(code)}`));
        return;
      }
      resolve([]);
    });
  });
}

/** 按指定 CLI 代理拉取可用模型目录，带账户维度的短时缓存与显式刷新。 */
export async function listCliAgentModels(
  store: CliAgentsStore,
  agentId: string,
  options?: { refresh?: boolean; codexSpawnProcess?: CodexAppServerSpawn },
): Promise<CliAgentModelsResult> {
  const { snapshot, envOverlay, activeAccount } = await store.resolveAgentExecution(agentId);
  const cacheKey = `${agentId}:${activeAccount?.id ?? "system"}`;
  const now = Date.now();
  const cached = modelListCache.get(cacheKey);
  if (!options?.refresh && cached && cached.models.length > 0) {
    return {
      agentId,
      source: cached.source,
      models: cached.models,
      selectedModel: snapshot.selectedModel,
      selectedReasoningEffort: snapshot.selectedReasoningEffort,
      selectedServiceTier: snapshot.selectedServiceTier,
      fetchedAt: cached.fetchedAt,
    };
  }

  let source: "live" | "builtin" = "builtin";
  let models: CliAgentModelOption[] = [];

  if (agentId === "codex") {
    if (!snapshot.installed || !snapshot.binaryPath) {
      throw new Error(`本机未检测到 ${snapshot.name}（${snapshot.binary}），无法获取模型列表。`);
    }
    models = await fetchCodexLiveModels(snapshot.binaryPath, { ...process.env, ...envOverlay }, options?.codexSpawnProcess);
    source = "live";
  } else if (agentId === "agy") {
    if (!snapshot.installed || !snapshot.binaryPath) {
      throw new Error(`本机未检测到 ${snapshot.name}（${snapshot.binary}），无法获取模型列表。`);
    }
    models = await fetchAgyLiveModels(snapshot.binaryPath, { ...process.env, ...envOverlay });
    source = "live";
  } else if (agentId === "claude") {
    models = [...CLAUDE_BUILTIN_MODELS];
    source = "builtin";
  }

  const entry: CachedModelsEntry = { source, models, fetchedAt: now };
  modelListCache.set(cacheKey, entry);

  return {
    agentId,
    source,
    models,
    selectedModel: snapshot.selectedModel,
    selectedReasoningEffort: snapshot.selectedReasoningEffort,
    selectedServiceTier: snapshot.selectedServiceTier,
    fetchedAt: now,
  };
}
