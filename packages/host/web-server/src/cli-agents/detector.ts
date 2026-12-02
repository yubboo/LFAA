// 本机官方 CLI 代理探测器：跨平台定位可执行文件、读取版本号并只读判定系统默认登录态。
// 关联：packages/host/web-server/src/cli-agents/catalog.ts；运行环境：Node Host。
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { CLI_AGENT_CATALOG, type CliAgentDefinition, type CliAgentDetection } from "./catalog";

const execFileAsync = promisify(execFile);
const PROBE_TIMEOUT_MS = 3_000;

/** 返回 LFAA 受管 CLI 运行时根目录（默认 ~/.lfaa/cli-runtime）。 */
export function resolveManagedRuntimeRoot(customRoot?: string): string {
  return customRoot ? customRoot : join(homedir(), ".lfaa", "cli-runtime");
}

/** 查找指定代理在 LFAA 受管 npm 目录中的可执行文件。 */
export function locateManagedBinary(
  agentId: string,
  names: readonly string[],
  runtimeRoot?: string,
): string | null {
  const binDir = join(resolveManagedRuntimeRoot(runtimeRoot), "npm", agentId, "node_modules", ".bin");
  const suffixes = process.platform === "win32" ? [".cmd", ".exe", ".bat", ""] : [""];
  for (const name of names) {
    for (const suffix of suffixes) {
      const candidate = join(binDir, `${name}${suffix}`);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/** 查找可执行文件在系统 PATH 中的真实路径；Windows 优先 .cmd/.exe。 */
async function locateBinary(name: string): Promise<string | null> {
  const cmd = process.platform === "win32" ? "where.exe" : "which";
  try {
    const { stdout } = await execFileAsync(cmd, [name], {
      timeout: PROBE_TIMEOUT_MS,
      windowsHide: true,
    });
    const candidates = stdout
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter(Boolean);
    if (candidates.length === 0) return null;
    if (process.platform === "win32") {
      const preferred = candidates.find((p) => /\.(?:exe|cmd|bat)$/iu.test(p));
      return preferred ?? candidates[0] ?? null;
    }
    return candidates[0] ?? null;
  } catch {
    return null;
  }
}

/** 读取 CLI 版本号（仅取首行可读版本串，超时或报错静默返回 null）。 */
async function probeVersion(binaryPath: string): Promise<string | null> {
  try {
    const isWinScript = process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(binaryPath);
    const { stdout, stderr } = isWinScript
      ? await execFileAsync("cmd.exe", ["/d", "/s", "/c", `"${binaryPath}" --version`], {
          timeout: PROBE_TIMEOUT_MS,
          windowsHide: true,
        })
      : await execFileAsync(binaryPath, ["--version"], {
          timeout: PROBE_TIMEOUT_MS,
          windowsHide: true,
        });
    const combined = `${stdout}\n${stderr}`.trim();
    const firstLine = combined.split(/\r?\n/u).map((l) => l.trim()).find(Boolean) ?? "";
    return firstLine ? firstLine.slice(0, 64) : null;
  } catch {
    return null;
  }
}

/** 只读判定系统默认登录凭证是否存在（不读取或解析任何敏感 token）。 */
function detectSystemLogin(agentId: string): boolean {
  const home = homedir();
  switch (agentId) {
    case "codex":
      return existsSync(join(home, ".codex", "auth.json")) || existsSync(join(home, ".codex", "config.toml"));
    case "claude":
      return existsSync(join(home, ".claude", ".credentials.json"))
        || existsSync(join(home, ".claude.json"))
        || existsSync(join(home, ".claude", "settings.json"));
    case "agy":
      return existsSync(join(home, ".gemini", "antigravity"))
        || existsSync(join(home, ".config", "antigravity"));
    case "grok":
      return existsSync(join(home, ".grok", "auth.json"));
    case "cursor-agent":
      return existsSync(join(home, ".cursor"));
    default:
      return false;
  }
}

/** 只读提取 JWT 的非敏感邮箱声明，绝不返回或记录 token 本身。 */
function extractEmailFromJwt(token: unknown): string | null {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(json) as Record<string, unknown>;
    if (typeof payload.email === "string" && payload.email.includes("@")) return payload.email;
    const profile = payload["https://api.openai.com/profile"];
    if (profile && typeof profile === "object") {
      const email = (profile as Record<string, unknown>).email;
      if (typeof email === "string" && email.includes("@")) return email;
    }
  } catch {
    // 忽略无法解析的非 JWT 内容
  }
  return null;
}

/** 只读提取系统默认登录的非敏感账号标签（如邮箱），供设置中心展示当前登录账号。 */
function detectSystemAccountLabel(agentId: string): string | null {
  const home = homedir();
  try {
    if (agentId === "codex") {
      const authPath = join(home, ".codex", "auth.json");
      if (!existsSync(authPath)) return null;
      const data = JSON.parse(readFileSync(authPath, "utf8")) as Record<string, unknown>;
      const tokens = data.tokens && typeof data.tokens === "object" ? (data.tokens as Record<string, unknown>) : null;
      return extractEmailFromJwt(tokens?.id_token) ?? extractEmailFromJwt(tokens?.access_token);
    }
    if (agentId === "claude") {
      const claudeJson = join(home, ".claude.json");
      if (!existsSync(claudeJson)) return null;
      const data = JSON.parse(readFileSync(claudeJson, "utf8")) as Record<string, unknown>;
      const oauth = data.oauthAccount && typeof data.oauthAccount === "object"
        ? (data.oauthAccount as Record<string, unknown>)
        : null;
      if (typeof oauth?.emailAddress === "string" && oauth.emailAddress.includes("@")) return oauth.emailAddress;
    }
  } catch {
    // 读取失败时静默回退
  }
  return null;
}

/** 在常见用户级安装目录兜底定位二进制（如官方脚本刚安装完但当前进程尚未刷新 PATH）。 */
function locateUserInstallBinary(names: readonly string[]): string | null {
  const home = homedir();
  const localAppData = process.env.LOCALAPPDATA ?? join(home, "AppData", "Local");
  const dirs = process.platform === "win32"
    ? [
        join(localAppData, "agy", "bin"),
        join(localAppData, "Programs", "cursor-agent"),
        join(localAppData, "cursor-agent"),
        join(home, ".local", "bin"),
        join(home, ".cargo", "bin"),
      ]
    : [join(home, ".local", "bin"), join(home, ".cargo", "bin"), "/usr/local/bin"];
  const suffixes = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const dir of dirs) {
    for (const name of names) {
      for (const suffix of suffixes) {
        const candidate = join(dir, `${name}${suffix}`);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

export async function detectSingleCliAgent(
  def: CliAgentDefinition,
  options?: { runtimeRoot?: string },
): Promise<CliAgentDetection> {
  const names = [def.binary, ...(def.aliases ?? [])];
  const managedBinaryPath = def.isCustom
    ? null
    : locateManagedBinary(def.id, names, options?.runtimeRoot);
  let systemBinaryPath: string | null = null;
  for (const name of names) {
    if ((name.includes("/") || name.includes("\\")) && existsSync(name)) {
      systemBinaryPath = name;
      break;
    }
    systemBinaryPath = await locateBinary(name);
    if (systemBinaryPath) break;
  }
  if (!systemBinaryPath) {
    systemBinaryPath = locateUserInstallBinary(names);
  }

  const binaryPath = managedBinaryPath ?? systemBinaryPath;
  const installSource = managedBinaryPath ? "managed" : systemBinaryPath ? "system" : "none";
  const version = binaryPath ? await probeVersion(binaryPath) : null;
  const systemLoginDetected = detectSystemLogin(def.id);
  return {
    installed: Boolean(binaryPath),
    installSource,
    binaryPath,
    managedBinaryPath,
    systemBinaryPath,
    version,
    systemLoginDetected,
    systemAccountLabel: systemLoginDetected ? detectSystemAccountLabel(def.id) : null,
    checkedAt: Date.now(),
  };
}

export async function detectAllCliAgents(
  options?: { runtimeRoot?: string; definitions?: readonly CliAgentDefinition[] },
): Promise<Record<string, CliAgentDetection>> {
  const defs = options?.definitions ?? CLI_AGENT_CATALOG;
  const entries = await Promise.all(
    defs.map(async (def) => [def.id, await detectSingleCliAgent(def, options)] as const),
  );
  return Object.fromEntries(entries);
}
