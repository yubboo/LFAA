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

    const client = CodexAppServerClient.spawn(binaryPath, launchArgs, spawnOptions);
    await client.initialize();

    // 若同 key 正在被另一并发 turn 占用，本次走独立临时连接，避免通知串台。
    if (existing?.busy) {
      return { client, pooled: false };
    }

    const entry: PooledClientEntry = { key, client, busy: true, idleTimer: null };
    this.entries.set(key, entry);
    client.onExit(() => {
      const current = this.entries.get(key);
      if (current === entry) {
        if (entry.idleTimer) clearTimeout(entry.idleTimer);
        this.entries.delete(key);
      }
    });
    return { client, pooled: true };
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
    entry.idleTimer = setTimeout(() => {
      const current = this.entries.get(key);
      if (current === entry && !current.busy) {
        this.entries.delete(key);
        void entry.client.shutdown();
      }
    }, IDLE_TTL_MS);
  }
}

export const codexClientPool = new CodexClientPool();
