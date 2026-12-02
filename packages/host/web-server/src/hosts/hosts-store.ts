// 远程执行主机存储与实测服务：管理 SSH 主机与远程 LFAA 服务器（保存于 ~/.lfaa/hosts.json），支持连通性校验与远端创建工作树。
// 关联：packages/host/web-server/src/handlers/handlers-hosts.ts；运行环境：Node Host。
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type RemoteHostKind = "ssh" | "lfaa-server";

export interface RemoteHostPublic {
  id: string;
  kind: RemoteHostKind;
  name: string;
  sshTarget?: string;
  sshPort?: number;
  remoteRepoPath?: string;
  serverUrl?: string;
  hasToken: boolean;
  createdAt: number;
}

interface StoredRemoteHost extends Omit<RemoteHostPublic, "hasToken"> {
  token?: string;
}

interface HostsFile {
  version: 1;
  hosts: StoredRemoteHost[];
}

export interface AddRemoteHostInput {
  kind: RemoteHostKind;
  name: string;
  sshTarget?: string;
  sshPort?: number;
  remoteRepoPath?: string;
  serverUrl?: string;
  token?: string;
}

function defaultHostsPath(): string {
  return join(homedir(), ".lfaa", "hosts.json");
}

function toPublic(item: StoredRemoteHost): RemoteHostPublic {
  const { token, ...rest } = item;
  return { ...rest, hasToken: Boolean(token?.trim()) };
}

function sanitizeSshTarget(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || /[\s;&|`$<>]/u.test(trimmed) || trimmed.startsWith("-")) {
    throw new Error("SSH 目标格式无效，请填写如 user@192.168.1.20。");
  }
  return trimmed;
}

function sanitizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/u, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("远程服务器地址格式无效，请填写完整的 http:// 或 https:// 地址。");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("仅支持 http:// 或 https:// 远程服务器地址。");
  }
  return trimmed;
}

function shellQuotePosix(value: string): string {
  return `'${value.replace(/'/gu, "'\\''")}'`;
}

/** 管理本地保存的远程 SSH 主机与远程 LFAA 服务器。 */
export class RemoteHostsStore {
  private readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath = filePath ?? defaultHostsPath();
  }

  private async readFile(): Promise<HostsFile> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<HostsFile>;
      if (parsed.version === 1 && Array.isArray(parsed.hosts)) {
        return { version: 1, hosts: parsed.hosts };
      }
    } catch {
      // 首次初始化
    }
    return { version: 1, hosts: [] };
  }

  private async writeFile(data: HostsFile): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  }

  async list(): Promise<RemoteHostPublic[]> {
    const data = await this.readFile();
    return data.hosts.map(toPublic);
  }

  async add(input: AddRemoteHostInput): Promise<{ host: RemoteHostPublic; hosts: RemoteHostPublic[] }> {
    const name = input.name.trim();
    if (!name) throw new Error("请填写主机名称。");

    const record: StoredRemoteHost = {
      id: `host-${randomUUID().slice(0, 8)}`,
      kind: input.kind === "lfaa-server" ? "lfaa-server" : "ssh",
      name,
      createdAt: Date.now(),
    };

    if (record.kind === "ssh") {
      record.sshTarget = sanitizeSshTarget(input.sshTarget ?? "");
      const port = Number(input.sshPort ?? 22);
      record.sshPort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 22;
      if (input.remoteRepoPath?.trim()) record.remoteRepoPath = input.remoteRepoPath.trim();
    } else {
      record.serverUrl = sanitizeServerUrl(input.serverUrl ?? "");
      if (input.token?.trim()) record.token = input.token.trim();
    }

    const data = await this.readFile();
    data.hosts.push(record);
    await this.writeFile(data);
    return { host: toPublic(record), hosts: data.hosts.map(toPublic) };
  }

  async remove(id: string): Promise<RemoteHostPublic[]> {
    const data = await this.readFile();
    data.hosts = data.hosts.filter((item) => item.id !== id);
    await this.writeFile(data);
    return data.hosts.map(toPublic);
  }

  /** 实测 SSH 主机或远程 LFAA 服务器连通性。 */
  async testConnection(input: AddRemoteHostInput): Promise<{ ok: boolean; message: string }> {
    if (input.kind === "ssh") {
      const target = sanitizeSshTarget(input.sshTarget ?? "");
      const port = Number(input.sshPort ?? 22);
      const safePort = Number.isInteger(port) && port > 0 && port <= 65535 ? port : 22;
      try {
        const { stdout } = await execFileAsync(
          "ssh",
          ["-o", "BatchMode=yes", "-o", "ConnectTimeout=5", "-p", String(safePort), target, "echo LFAA_SSH_OK"],
          { windowsHide: true, timeout: 8000 },
        );
        if (stdout.includes("LFAA_SSH_OK")) {
          return { ok: true, message: `SSH 连接成功（${target}:${safePort}）。` };
        }
        return { ok: false, message: "SSH 已响应，但未收到预期回执。" };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return { ok: false, message: `SSH 连接失败：${msg.split(/\r?\n/u)[0]}` };
      }
    }

    const url = sanitizeServerUrl(input.serverUrl ?? "");
    const headers: Record<string, string> = {};
    if (input.token?.trim()) headers.Authorization = `Bearer ${input.token.trim()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${url}/api/workspace/projects`, { headers, signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) return { ok: true, message: `远程 LFAA 服务器连接成功（HTTP ${res.status}）。` };
      return { ok: false, message: `远程服务器返回 HTTP ${res.status}，请检查地址或访问令牌。` };
    } catch (err) {
      clearTimeout(timer);
      return { ok: false, message: `无法连接远程服务器：${err instanceof Error ? err.message : String(err)}` };
    }
  }

  /** 在指定的远程主机上创建工作树（SSH 直接跑 git worktree add；远程 LFAA 服务器转发 /api/worktrees）。 */
  async createRemoteWorktree(
    hostId: string,
    payload: { projectId: string; branch: string; from?: string; remoteRepoPath?: string },
  ): Promise<{ hostName: string; branch: string; path: string }> {
    const data = await this.readFile();
    const host = data.hosts.find((item) => item.id === hostId);
    if (!host) throw new Error("未找到指定的远程主机。");

    const branch = payload.branch.trim();
    if (!branch || /[\s;&|`$<>]/u.test(branch) || branch.startsWith("-")) {
      throw new Error("分支名称格式无效。");
    }

    if (host.kind === "ssh") {
      const repoPath = payload.remoteRepoPath?.trim() || host.remoteRepoPath?.trim();
      if (!repoPath) throw new Error("请先为该 SSH 主机配置远端仓库路径。");
      const slug = branch.replace(/[^a-zA-Z0-9._-]+/gu, "-").slice(0, 40);
      const targetDir = `${repoPath.replace(/\/+$/u, "")}-wt-${slug}`;
      const baseRef = payload.from?.trim() || "HEAD";
      const remoteCmd = `git -C ${shellQuotePosix(repoPath)} worktree add -b ${shellQuotePosix(branch)} ${shellQuotePosix(targetDir)} ${shellQuotePosix(baseRef)}`;
      await execFileAsync(
        "ssh",
        ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "-p", String(host.sshPort ?? 22), host.sshTarget!, remoteCmd],
        { windowsHide: true, timeout: 60_000 },
      );
      return { hostName: host.name, branch, path: targetDir };
    }

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (host.token?.trim()) headers.Authorization = `Bearer ${host.token.trim()}`;
    const res = await fetch(`${host.serverUrl}/api/worktrees`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        projectId: payload.projectId,
        branch,
        ...(payload.from?.trim() ? { from: payload.from.trim() } : {}),
      }),
    });
    const json = (await res.json().catch(() => null)) as { worktree?: { branch: string; path: string }; error?: string } | null;
    if (!res.ok || !json?.worktree) {
      throw new Error(json?.error ?? `远程 LFAA 服务器创建工作树失败（HTTP ${res.status}）。`);
    }
    return { hostName: host.name, branch: json.worktree.branch, path: json.worktree.path };
  }
}
