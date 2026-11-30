// Codex app-server 线程映射：以 LFAA 会话和 CLI 账户为键保存 Codex 持久 threadId。
// 关联：codex-session-runner.ts；运行环境：Node Host。
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve, win32 } from "node:path";

interface PersistedCodexThreads {
  version: 1;
  threads: Record<string, { threadId: string; updatedAt: number }>;
}

const EMPTY_THREADS: PersistedCodexThreads = { version: 1, threads: {} };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

/** 规整工作目录标识，避免 Windows 大小写和分隔符差异拆成多条线程。 */
function normalizeWorkingDirectory(cwd: string): string {
  if (/^[a-z]:[\\/]/iu.test(cwd) || /^\\\\/u.test(cwd)) {
    const normalized = win32.normalize(cwd).replaceAll("\\", "/").toLowerCase();
    return /^[a-z]:\/$/u.test(normalized) ? normalized : normalized.replace(/\/+$/u, "");
  }
  const absolute = resolve(cwd).replaceAll("\\", "/");
  const normalized = process.platform === "win32" ? absolute.toLowerCase() : absolute;
  return /^[a-z]:\/$/u.test(normalized) ? normalized : normalized.replace(/\/+$/u, "");
}

/** 将账户和工作目录纳入键，避免跨账号或跨项目误续接线程。 */
export function createCodexThreadKey(sessionId: string, accountId: string | null, cwd: string): string {
  return JSON.stringify(["codex", accountId ?? "system", normalizeWorkingDirectory(cwd), sessionId]);
}

/** 保存 app-server 提供的 threadId；线程内容本身由 Codex CLI 持久化。 */
export class CodexThreadStore {
  private readonly path: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(path = join(homedir(), ".lfaa", "codex-threads.json")) {
    this.path = resolve(path);
  }

  async get(sessionId: string, accountId: string | null, cwd: string): Promise<string | null> {
    await this.writeQueue;
    const data = await this.read();
    return data.threads[createCodexThreadKey(sessionId, accountId, cwd)]?.threadId ?? null;
  }

  async set(sessionId: string, accountId: string | null, cwd: string, threadId: string): Promise<void> {
    const key = createCodexThreadKey(sessionId, accountId, cwd);
    const write = this.writeQueue.then(async () => {
      const data = await this.read();
      data.threads[key] = { threadId, updatedAt: Date.now() };
      await this.write(data);
    });
    this.writeQueue = write.catch(() => undefined);
    await write;
  }

  private async read(): Promise<PersistedCodexThreads> {
    let raw: string;
    try {
      raw = await readFile(this.path, "utf8");
    } catch (error) {
      if (isRecord(error) && error.code === "ENOENT") return { ...EMPTY_THREADS, threads: {} };
      throw new Error(`读取 Codex 会话映射失败：${error instanceof Error ? error.message : String(error)}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new Error(`Codex 会话映射文件损坏：${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isRecord(parsed) || parsed.version !== 1 || !isRecord(parsed.threads)) {
      throw new Error("Codex 会话映射文件格式无效或版本不受支持。");
    }
    const threads: PersistedCodexThreads["threads"] = {};
    for (const [key, value] of Object.entries(parsed.threads)) {
      if (!isRecord(value) || typeof value.threadId !== "string" || !value.threadId.trim() || typeof value.updatedAt !== "number") {
        throw new Error("Codex 会话映射包含无效的 threadId 记录。");
      }
      threads[key] = { threadId: value.threadId, updatedAt: value.updatedAt };
    }
    return { version: 1, threads };
  }

  private async write(data: PersistedCodexThreads): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const tempPath = `${this.path}.${process.pid}.${randomUUID()}.tmp`;
    try {
      await writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
      await rename(tempPath, this.path);
    } catch (error) {
      await rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }
}
