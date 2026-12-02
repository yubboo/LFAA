// Codex app-server 常驻连接池：按「工作区 + 账户」复用已初始化的 stdio 进程，消除每轮对话的冷启动延迟。
// 关联：packages/host/web-server/src/cli-agents/codex-session-runner.ts；运行环境：Node Host。
import { CodexAppServerClient, type CodexAppServerSpawnOptions } from "./codex-app-server-client";

interface PooledClientEntry {
  key: string;
  client: CodexAppServerClient;
  busy: boolean;
  idleTimer: NodeJS.Timeout | null;
}

const IDLE_TTL_MS = 5 * 60_000;

/** 维护空闲 Codex app-server 常驻实例，支持并发隔离与空闲自动回收。 */
class CodexClientPool {
  private readonly entries = new Map<string, PooledClientEntry>();
  /** 正在初始化中的预热/首次拉起 Promise：并发 acquire 直接复用同一子进程，避免重复启动。 */
  private readonly inFlight = new Map<string, Promise<PooledClientEntry>>();

  private spawnAndRegister(
    key: string,
    binaryPath: string,
    launchArgs: string[],
    spawnOptions: CodexAppServerSpawnOptions,
    busy: boolean,
  ): Promise<PooledClientEntry> {
    const task = (async () => {
      const client = CodexAppServerClient.spawn(binaryPath, launchArgs, spawnOptions);
      try {
        await client.initialize();
      } catch (error) {
        void client.shutdown();
        throw error;
      }
      const entry: PooledClientEntry = { key, client, busy, idleTimer: null };
      this.entries.set(key, entry);
      client.onExit(() => {
        const current = this.entries.get(key);
        if (current === entry) {
          if (entry.idleTimer) clearTimeout(entry.idleTimer);
          this.entries.delete(key);
        }
      });
      if (!busy) {
        this.scheduleIdle(entry);
      }
      return entry;
    })().finally(() => {
      if (this.inFlight.get(key) === task) this.inFlight.delete(key);
    });
    this.inFlight.set(key, task);
    return task;
  }

  private scheduleIdle(entry: PooledClientEntry): void {
    if (entry.idleTimer) clearTimeout(entry.idleTimer);
    entry.idleTimer = setTimeout(() => {
      const current = this.entries.get(entry.key);
      if (current === entry && !current.busy) {
        this.entries.delete(entry.key);
        void entry.client.shutdown();
      }
    }, IDLE_TTL_MS);
  }

  /** 后台预热常驻进程（非阻塞、失败静默），消除首次发消息时的冷启动等待。 */
  prewarm(
    key: string,
    binaryPath: string,
    launchArgs: string[],
    spawnOptions: CodexAppServerSpawnOptions,
  ): void {
    if (this.entries.has(key) || this.inFlight.has(key)) return;
    void this.spawnAndRegister(key, binaryPath, launchArgs, spawnOptions, false).catch(() => undefined);
  }

  async acquire(
    key: string,
    binaryPath: string,
    launchArgs: string[],
    spawnOptions: CodexAppServerSpawnOptions,
  ): Promise<{ client: CodexAppServerClient; pooled: boolean }> {
    const existing = this.entries.get(key);
    if (existing && !existing.busy) {
      if (existing.idleTimer) {
        clearTimeout(existing.idleTimer);
        existing.idleTimer = null;
      }
      existing.busy = true;
      return { client: existing.client, pooled: true };
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      const warmed = await pending.catch(() => null);
      if (warmed && !warmed.busy && this.entries.get(key) === warmed) {
        if (warmed.idleTimer) {
          clearTimeout(warmed.idleTimer);
          warmed.idleTimer = null;
        }
        warmed.busy = true;
        return { client: warmed.client, pooled: true };
      }
    }

    // 若同 key 正在被另一并发 turn 占用，本次走独立临时连接，避免通知串台。
    if (this.entries.get(key)?.busy) {
      const client = CodexAppServerClient.spawn(binaryPath, launchArgs, spawnOptions);
      await client.initialize();
      return { client, pooled: false };
    }

    const entry = await this.spawnAndRegister(key, binaryPath, launchArgs, spawnOptions, true);
    return { client: entry.client, pooled: true };
  }

  release(key: string, client: CodexAppServerClient, healthy: boolean): void {
    const entry = this.entries.get(key);
    if (!entry || entry.client !== client) {
      void client.shutdown();
      return;
    }
    if (!healthy) {
      if (entry.idleTimer) clearTimeout(entry.idleTimer);
      this.entries.delete(key);
      void client.shutdown();
      return;
    }
    entry.busy = false;
    this.scheduleIdle(entry);
  }
}

export const codexClientPool = new CodexClientPool();
