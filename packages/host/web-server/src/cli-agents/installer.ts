// LFAA 受管 CLI 代理安装、一键升级与安全卸载任务管理器：所有受管包隔离在 ~/.lfaa/cli-runtime/npm/<agentId>。
// 关联：packages/host/web-server/src/cli-agents/catalog.ts、handlers-cli-agents.ts；运行环境：Node Host。
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import {
  findCliAgentDefinition,
  type CliAgentDefinition,
  type CliAgentInstallTaskSnapshot,
} from "./catalog";
import { resolveManagedRuntimeRoot } from "./detector";

const MAX_LOG_LINES = 200;
const TASK_RETENTION_MS = 15 * 60_000;

export type SpawnInstallProcess = (
  command: string,
  args: string[],
  options: { cwd: string; windowsHide: boolean },
) => ChildProcess;

interface ManagedTaskRecord {
  snapshot: CliAgentInstallTaskSnapshot;
  child: ChildProcess | null;
  listeners: Set<(snapshot: CliAgentInstallTaskSnapshot) => void>;
}

/** 校验目标目录是否严格位于受管根目录下，防止卸载越界误删系统文件。 */
export function isPathStrictlyInside(parentDir: string, targetDir: string): boolean {
  const rel = relative(resolve(parentDir), resolve(targetDir));
  return Boolean(rel) && !rel.startsWith("..") && !rel.includes(`..${sep}`) && rel !== ".";
}

/** 构造跨平台 npm 受管安装命令与参数（不拼接用户 shell 输入，防止注入）。 */
export function buildNpmManagedInstallCommand(
  targetDir: string,
  packageName: string,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[]; displayCommand: string } {
  const pkgSpec = `${packageName}@latest`;
  const npmArgs = ["install", "--prefix", targetDir, pkgSpec, "--no-audit", "--no-fund"];
  const displayCommand = `npm install --prefix ${targetDir} ${pkgSpec}`;
  if (platform === "win32") {
    return {
      command: "cmd.exe",
      args: ["/d", "/s", "/c", "npm.cmd", ...npmArgs],
      displayCommand,
    };
  }
  return {
    command: "npm",
    args: npmArgs,
    displayCommand,
  };
}

/** 构造跨平台官方脚本（PowerShell/Bash）或 Python pip 安装命令。 */
export function buildExternalInstallCommand(
  def: CliAgentDefinition,
  platform: NodeJS.Platform = process.platform,
): { command: string; args: string[]; displayCommand: string } | null {
  const spec = def.installSpec;
  if (!spec) return null;
  if (spec.strategy === "script") {
    const raw = platform === "win32" ? spec.win32Command : spec.unixCommand;
    if (!raw?.trim()) return null;
    if (platform === "win32") {
      return {
        command: "powershell.exe",
        args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", raw.trim()],
        displayCommand: raw.trim(),
      };
    }
    return {
      command: "bash",
      args: ["-c", raw.trim()],
      displayCommand: raw.trim(),
    };
  }
  if (spec.strategy === "pip" && spec.packageName) {
    const post = spec.postInstallCommand?.trim();
    const displayCommand = post
      ? `python -m pip install -U ${spec.packageName} && ${post}`
      : `python -m pip install -U ${spec.packageName}`;
    if (platform === "win32") {
      return {
        command: "cmd.exe",
        args: ["/d", "/s", "/c", displayCommand],
        displayCommand,
      };
    }
    return {
      command: "bash",
      args: ["-c", displayCommand],
      displayCommand,
    };
  }
  return null;
}

function defaultSpawn(
  command: string,
  args: string[],
  options: { cwd: string; windowsHide: boolean },
): ChildProcess {
  return spawn(command, args, {
    cwd: options.cwd,
    windowsHide: options.windowsHide,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function terminateChildTree(child: ChildProcess): void {
  if (!child.pid) {
    child.kill("SIGTERM");
    return;
  }
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
    return;
  }
  child.kill("SIGTERM");
}

function cloneTask(task: CliAgentInstallTaskSnapshot): CliAgentInstallTaskSnapshot {
  return { ...task, logs: [...task.logs] };
}

/** 管理 CLI 代理的受管安装、一键升级、安全卸载与流式日志订阅。 */
export class CliAgentInstaller {
  private readonly runtimeRoot: string;
  private readonly npmRoot: string;
  private readonly spawnImpl: SpawnInstallProcess;
  private readonly onComplete: ((agentId: string) => Promise<void> | void) | undefined;
  private readonly tasks = new Map<string, ManagedTaskRecord>();

  constructor(options?: {
    runtimeRoot?: string;
    spawnImpl?: SpawnInstallProcess;
    onComplete?: (agentId: string) => Promise<void> | void;
  }) {
    this.runtimeRoot = resolve(resolveManagedRuntimeRoot(options?.runtimeRoot));
    this.npmRoot = join(this.runtimeRoot, "npm");
    this.spawnImpl = options?.spawnImpl ?? defaultSpawn;
    this.onComplete = options?.onComplete;
  }

  getRuntimeRoot(): string {
    return this.runtimeRoot;
  }

  getTask(taskId: string): CliAgentInstallTaskSnapshot | null {
    const rec = this.tasks.get(taskId);
    return rec ? cloneTask(rec.snapshot) : null;
  }

  /** 返回指定代理当前进行中的任务（若无则返回 null）。 */
  getActiveTaskForAgent(agentId: string): CliAgentInstallTaskSnapshot | null {
    for (const rec of this.tasks.values()) {
      if (rec.snapshot.agentId === agentId && rec.snapshot.status === "running") {
        return cloneTask(rec.snapshot);
      }
    }
    return null;
  }

  subscribe(taskId: string, listener: (snapshot: CliAgentInstallTaskSnapshot) => void): () => void {
    const rec = this.tasks.get(taskId);
    if (!rec) return () => {};
    rec.listeners.add(listener);
    return () => {
      rec.listeners.delete(listener);
    };
  }

  async startInstall(agentId: string): Promise<CliAgentInstallTaskSnapshot> {
    return this.startNpmTask(agentId, "install");
  }

  async startUpdate(agentId: string): Promise<CliAgentInstallTaskSnapshot> {
    return this.startNpmTask(agentId, "update");
  }

  async startUninstall(agentId: string): Promise<CliAgentInstallTaskSnapshot> {
    const def = this.requireAgent(agentId);
    const active = this.getActiveTaskForAgent(agentId);
    if (active) return active;

    const targetDir = resolve(this.npmRoot, def.id);
    if (!isPathStrictlyInside(this.npmRoot, targetDir)) {
      throw new Error("拒绝卸载受管目录之外的路径。");
    }

    const rec = this.createTaskRecord(def.id, "uninstall", `rm -rf ${targetDir}`);
    this.appendLog(rec, `正在移除 LFAA 受管目录：${targetDir}`);
    try {
      if (!existsSync(targetDir)) {
        this.appendLog(rec, "受管目录不存在（可能为系统全局安装，未做修改）。");
      } else {
        await rm(targetDir, { recursive: true, force: true });
        this.appendLog(rec, `已卸载 ${def.name} 的受管运行时。`);
      }
      this.finishTask(rec, "succeeded", null);
      await this.onComplete?.(def.id);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.appendLog(rec, `卸载失败：${msg}`);
      this.finishTask(rec, "failed", msg);
    }
    return cloneTask(rec.snapshot);
  }

  cancelTask(taskId: string): CliAgentInstallTaskSnapshot {
    const rec = this.tasks.get(taskId);
    if (!rec) throw new Error("未找到安装任务。");
    if (rec.snapshot.status === "running") {
      if (rec.child) terminateChildTree(rec.child);
      this.appendLog(rec, "任务已由用户取消。");
      this.finishTask(rec, "cancelled", "已取消");
    }
    return cloneTask(rec.snapshot);
  }

  private requireAgent(agentId: string): CliAgentDefinition {
    const def = findCliAgentDefinition(agentId);
    if (!def) throw new Error(`未知的 CLI 代理：${agentId}`);
    return def;
  }

  private async startNpmTask(
    agentId: string,
    action: "install" | "update",
  ): Promise<CliAgentInstallTaskSnapshot> {
    const def = this.requireAgent(agentId);
    const spec = def.installSpec;
    if (!spec || spec.strategy === "manual") {
      throw new Error(`${def.name} 暂不支持自动安装，请按官方说明手动安装。`);
    }
    const active = this.getActiveTaskForAgent(agentId);
    if (active) return active;

    let command: string;
    let args: string[];
    let displayCommand: string;
    let cwd: string;

    if (spec.strategy === "npm") {
      if (!spec.packageName) {
        throw new Error(`${def.name} 缺少 npm 包名配置。`);
      }
      const targetDir = resolve(this.npmRoot, def.id);
      if (!isPathStrictlyInside(this.npmRoot, targetDir)) {
        throw new Error("受管安装目标路径异常。");
      }
      await mkdir(targetDir, { recursive: true });
      const pkgJsonPath = join(targetDir, "package.json");
      if (!existsSync(pkgJsonPath)) {
        await writeFile(pkgJsonPath, JSON.stringify({ name: `lfaa-cli-${def.id}`, private: true }, null, 2), "utf8");
      }
      ({ command, args, displayCommand } = buildNpmManagedInstallCommand(targetDir, spec.packageName));
      cwd = targetDir;
    } else {
      const built = buildExternalInstallCommand(def);
      if (!built) {
        throw new Error(`${def.name} 当前系统暂不支持自动脚本安装，请复制命令手动执行。`);
      }
      ({ command, args, displayCommand } = built);
      cwd = this.runtimeRoot;
      await mkdir(cwd, { recursive: true });
    }

    const rec = this.createTaskRecord(def.id, action, displayCommand);
    const pkgTag = spec.packageName ? `（${spec.packageName}）` : "";
    this.appendLog(rec, `开始${action === "update" ? "升级" : "安装"} ${def.name}${pkgTag}…`);
    this.appendLog(rec, `$ ${displayCommand}`);

    let child: ChildProcess;
    try {
      child = this.spawnImpl(command, args, { cwd, windowsHide: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.appendLog(rec, `启动安装进程失败：${msg}`);
      this.finishTask(rec, "failed", msg);
      return cloneTask(rec.snapshot);
    }

    rec.child = child;
    this.attachOutputStream(rec, child.stdout);
    this.attachOutputStream(rec, child.stderr);

    child.on("error", (err) => {
      if (rec.snapshot.status !== "running") return;
      this.appendLog(rec, `进程错误：${err.message}`);
      this.finishTask(rec, "failed", err.message);
    });

    child.on("close", (code) => {
      rec.child = null;
      if (rec.snapshot.status !== "running") return;
      if (code === 0) {
        this.appendLog(rec, `${def.name} ${action === "update" ? "升级" : "安装"}完成。`);
        this.finishTask(rec, "succeeded", null);
        void Promise.resolve(this.onComplete?.(def.id)).catch(() => undefined);
      } else {
        const msg = `npm 退出码 ${String(code ?? -1)}`;
        this.appendLog(rec, `执行失败：${msg}`);
        this.finishTask(rec, "failed", msg);
      }
    });

    return cloneTask(rec.snapshot);
  }

  private createTaskRecord(
    agentId: string,
    action: "install" | "update" | "uninstall",
    command: string,
  ): ManagedTaskRecord {
    this.pruneOldTasks();
    const now = Date.now();
    const snapshot: CliAgentInstallTaskSnapshot = {
      id: randomUUID().slice(0, 12),
      agentId,
      action,
      status: "running",
      command,
      logs: [],
      error: null,
      startedAt: now,
      updatedAt: now,
    };
    const rec: ManagedTaskRecord = { snapshot, child: null, listeners: new Set() };
    this.tasks.set(snapshot.id, rec);
    return rec;
  }

  private attachOutputStream(rec: ManagedTaskRecord, stream: NodeJS.ReadableStream | null): void {
    if (!stream) return;
    let buf = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/u);
      buf = lines.pop() ?? "";
      for (const line of lines) {
        const clean = line.trim();
        if (clean) this.appendLog(rec, clean);
      }
    });
    stream.on("end", () => {
      const clean = buf.trim();
      if (clean) this.appendLog(rec, clean);
    });
  }

  private appendLog(rec: ManagedTaskRecord, line: string): void {
    rec.snapshot.logs.push(line.slice(0, 400));
    if (rec.snapshot.logs.length > MAX_LOG_LINES) {
      rec.snapshot.logs.splice(0, rec.snapshot.logs.length - MAX_LOG_LINES);
    }
    rec.snapshot.updatedAt = Date.now();
    this.emit(rec);
  }

  private finishTask(
    rec: ManagedTaskRecord,
    status: "succeeded" | "failed" | "cancelled",
    error: string | null,
  ): void {
    rec.snapshot.status = status;
    rec.snapshot.error = error;
    rec.snapshot.updatedAt = Date.now();
    this.emit(rec);
  }

  private emit(rec: ManagedTaskRecord): void {
    const copy = cloneTask(rec.snapshot);
    for (const listener of rec.listeners) {
      try {
        listener(copy);
      } catch {
        // 忽略单个订阅者异常
      }
    }
  }

  private pruneOldTasks(): void {
    const cutoff = Date.now() - TASK_RETENTION_MS;
    for (const [id, rec] of this.tasks) {
      if (rec.snapshot.status !== "running" && rec.snapshot.updatedAt < cutoff) {
        this.tasks.delete(id);
      }
    }
  }
}
