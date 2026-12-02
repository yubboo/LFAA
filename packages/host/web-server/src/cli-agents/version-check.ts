// CLI 代理版本号解析、语义化比较与 npm 最新版本查询缓存。
// 关联：packages/host/web-server/src/cli-agents/store.ts；运行环境：Node Host。

const VERSION_CACHE_TTL_MS = 10 * 60_000;
const REGISTRY_TIMEOUT_MS = 5_000;

interface CachedVersionEntry {
  latestVersion: string | null;
  checkedAt: number;
}

/** 从 CLI `--version` 输出文本中提取标准语义化版本号（如 `codex-cli 0.42.0` → `0.42.0`）。 */
export function extractSemver(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /\bv?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/u.exec(raw);
  return match?.[1] ?? null;
}

function parseSemverParts(version: string): { core: [number, number, number]; pre: string } | null {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/u.exec(version.trim());
  if (!match) return null;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ?? "",
  };
}

/** 比较两个语义化版本号：current < latest 返回 -1，相等返回 0，current > latest 返回 1。 */
export function compareSemver(current: string, latest: string): number {
  const a = parseSemverParts(current);
  const b = parseSemverParts(latest);
  if (!a || !b) return 0;

  for (let i = 0; i < 3; i += 1) {
    const diff = (a.core[i] ?? 0) - (b.core[i] ?? 0);
    if (diff !== 0) return diff < 0 ? -1 : 1;
  }

  if (a.pre === b.pre) return 0;
  if (!a.pre && b.pre) return 1;
  if (a.pre && !b.pre) return -1;
  return a.pre < b.pre ? -1 : 1;
}

/** 判断远端最新版本是否高于本地已安装版本。 */
export function isUpdateAvailable(
  currentVersionRaw: string | null | undefined,
  latestVersionRaw: string | null | undefined,
): boolean {
  const current = extractSemver(currentVersionRaw);
  const latest = extractSemver(latestVersionRaw);
  if (!current || !latest) return false;
  return compareSemver(current, latest) < 0;
}

/** 查询 npm registry 指定包的 `latest` 版本号；网络超时或失败时静默返回 null。 */
export async function fetchNpmLatestVersion(
  packageName: string,
  options?: { timeoutMs?: number; fetchImpl?: typeof fetch; registryUrl?: string },
): Promise<string | null> {
  const cleanName = packageName.trim();
  if (!cleanName) return null;

  const baseUrl = (options?.registryUrl ?? process.env.npm_config_registry ?? "https://registry.npmjs.org")
    .replace(/\/+$/u, "");
  const encoded = cleanName.startsWith("@")
    ? `@${encodeURIComponent(cleanName.slice(1)).replace(/%2F/giu, "%2f")}`
    : encodeURIComponent(cleanName);
  const url = `${baseUrl}/${encoded}/latest`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? REGISTRY_TIMEOUT_MS);
  try {
    const fetchFn = options?.fetchImpl ?? fetch;
    const response = await fetchFn(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { version?: unknown };
    return typeof data.version === "string" && data.version.trim() ? data.version.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 带 10 分钟内存缓存的 CLI 代理版本检查器，避免频繁请求外部 registry。 */
export class CliVersionChecker {
  private readonly cache = new Map<string, CachedVersionEntry>();

  constructor(private readonly fetchImpl?: typeof fetch) {}

  getCachedLatest(agentId: string): string | null {
    const entry = this.cache.get(agentId);
    if (!entry) return null;
    if (Date.now() - entry.checkedAt > VERSION_CACHE_TTL_MS) return null;
    return entry.latestVersion;
  }

  async checkPackages(
    targets: ReadonlyArray<{ agentId: string; packageName: string }>,
    options?: { force?: boolean },
  ): Promise<Record<string, string | null>> {
    const now = Date.now();
    const results: Record<string, string | null> = {};

    await Promise.all(targets.map(async ({ agentId, packageName }) => {
      const existing = this.cache.get(agentId);
      if (!options?.force && existing && now - existing.checkedAt <= VERSION_CACHE_TTL_MS) {
        results[agentId] = existing.latestVersion;
        return;
      }
      const latest = await fetchNpmLatestVersion(
        packageName,
        this.fetchImpl ? { fetchImpl: this.fetchImpl } : undefined,
      );
      this.cache.set(agentId, { latestVersion: latest, checkedAt: Date.now() });
      results[agentId] = latest;
    }));

    return results;
  }
}
