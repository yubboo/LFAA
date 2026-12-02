// 官方 CLI 代理的真实交互式 OAuth 登录会话管理：启动真实登录子进程、捕获官方授权链接并拉起浏览器、支持授权码 stdin 回填。
// 关联：packages/host/web-server/src/handlers/handlers-cli-agents.ts；运行环境：Node Host。
import { randomUUID } from "node:crypto";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { agyAcpPool } from "./agy-acp-pool";
import { saveCurrentAntigravityAccount } from "./antigravity-keyring";
import type { CliAgentsStore } from "./store";

export type CliLoginStatus = "starting" | "waiting_browser" | "succeeded" | "failed" | "cancelled";

export interface CliLoginSessionSnapshot {
  id: string;
  agentId: string;
  accountId: string | null;
  status: CliLoginStatus;
  authUrl: string | null;
  message: string;
  startedAt: number;
  updatedAt: number;
}

interface ActiveLoginSession {
  snapshot: CliLoginSessionSnapshot;
  child: ChildProcessWithoutNullStreams;
  openedBrowser: boolean;
  timer: NodeJS.Timeout;
}

const LOGIN_TIMEOUT_MS = 5 * 60_000;
const URL_REGEX = /https:\/\/[^\s"'<>)\]]+/iu;

/** 在宿主机默认浏览器中打开官方 OAuth 链接（仅允许 https:// 链接）。 */
function openSystemBrowser(url: string): void {
  if (!/^https:\/\//iu.test(url)) return;
  try {
    if (process.platform === "win32") {
      spawn("cmd.exe", ["/d", "/s", "/c", "start", "", url], { detached: true, windowsHide: true, stdio: "ignore" }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // 浏览器拉起失败时前端仍提供「打开/复制登录链接」兜底
  }
}

function buildLoginArgs(agentId: string): string[] {
  if (agentId === "codex") return ["login"];
  if (agentId === "claude") return ["auth", "login"];
  if (agentId === "agy") return ["acp", "--login"];
  if (agentId === "grok") return ["login"];
  return ["login"];
}

/** 管理正在进行的本机 CLI 真实浏览器 OAuth 登录流程。 */
export class CliLoginManager {
  private readonly sessions = new Map<string, ActiveLoginSession>();

  async startLogin(
    store: CliAgentsStore,
    agentId: string,
    options?: { label?: string; accountId?: string | null },
  ): Promise<CliLoginSessionSnapshot> {
    let targetAccountId = options?.accountId;
    if (options?.label && options.label.trim()) {
      const created = await store.addAccount(agentId, options.label.trim());
      targetAccountId = created.account.id;
    } else if (targetAccountId !== undefined) {
      await store.updateAgent(agentId, { activeAccountId: targetAccountId });
    }

    const { snapshot, envOverlay, activeAccount } = await store.resolveAgentExecution(agentId);
    if (!snapshot.installed || !snapshot.binaryPath) {
      throw new Error(`本机未检测到 ${snapshot.name}（${snapshot.binary}），请先安装后再登录。`);
    }

    // 同一个 agent 若已有未结束的旧登录会话，先安全终止。
    for (const [existingId, item] of this.sessions.entries()) {
      if (item.snapshot.agentId === agentId && (item.snapshot.status === "starting" || item.snapshot.status === "waiting_browser")) {
        this.cancelLogin(existingId);
      }
    }

    const id = randomUUID().slice(0, 10);
    const args = buildLoginArgs(agentId);
    const useShell = process.platform === "win32" && /\.(?:cmd|bat)$/iu.test(snapshot.binaryPath);
    const spawnEnv: NodeJS.ProcessEnv = { ...process.env, ...envOverlay };
    if (agentId === "agy") {
      for (const key of Object.keys(spawnEnv)) {
        if (key.toUpperCase() === "AGY_ADC_AUTH") delete spawnEnv[key];
      }
    }
    const child = spawn(snapshot.binaryPath, args, {
      cwd: process.cwd(),
      env: spawnEnv,
      windowsHide: true,
      shell: useShell,
      stdio: ["pipe", "pipe", "pipe"],
    });

    const now = Date.now();
    const state: CliLoginSessionSnapshot = {
      id,
      agentId,
      accountId: activeAccount?.id ?? null,
      status: "starting",
      authUrl: null,
      message: `正在启动 ${snapshot.name} 登录流程…`,
      startedAt: now,
      updatedAt: now,
    };

    const timer = setTimeout(() => {
      const current = this.sessions.get(id);
      if (!current) return;
      if (current.snapshot.status === "starting" || current.snapshot.status === "waiting_browser") {
        current.snapshot.status = "failed";
        current.snapshot.message = "登录超时（超过 5 分钟未完成），请重试。";
        current.snapshot.updatedAt = Date.now();
        try { current.child.kill(); } catch { /* ignore */ }
      }
    }, LOGIN_TIMEOUT_MS);

    // `agy acp --login` 在 Windows/macOS 本地会自动拉起系统浏览器，避免重复弹出两个标签页。
    const agyAutoOpens = agentId === "agy" && (process.platform === "win32" || process.platform === "darwin");
    const active: ActiveLoginSession = { snapshot: state, child, openedBrowser: agyAutoOpens, timer };
    this.sessions.set(id, active);

    const handleOutput = (chunk: string) => {
      const clean = chunk.replace(/\x1b\[[0-9;]*[a-zA-Z]/gu, "");
      const urlMatch = URL_REGEX.exec(clean);
      if (urlMatch?.[0] && !active.snapshot.authUrl) {
        const url = urlMatch[0].replace(/[.,;]+$/u, "");
        active.snapshot.authUrl = url;
        active.snapshot.status = "waiting_browser";
        active.snapshot.message = "已在浏览器中打开登录页面，完成授权后会自动同步；如提示输入授权码请在下方粘贴。";
        active.snapshot.updatedAt = Date.now();
        if (!active.openedBrowser) {
          active.openedBrowser = true;
          openSystemBrowser(url);
        }
      } else if (active.snapshot.status === "starting" && clean.trim()) {
        active.snapshot.status = "waiting_browser";
        active.snapshot.message = clean.trim().split(/\r?\n/u).slice(-1)[0]?.slice(0, 140) || active.snapshot.message;
        active.snapshot.updatedAt = Date.now();
      }
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", handleOutput);
    child.stderr.on("data", handleOutput);

    child.on("error", (err) => {
      clearTimeout(timer);
      active.snapshot.status = "failed";
      active.snapshot.message = `无法启动 ${snapshot.name} 登录：${err.message}`;
      active.snapshot.updatedAt = Date.now();
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      if (active.snapshot.status === "cancelled") return;
      if (code === 0) {
        active.snapshot.status = "succeeded";
        active.snapshot.message = `${snapshot.name} 登录成功。`;
        if (agentId === "agy") {
          agyAcpPool.invalidateAll();
          void saveCurrentAntigravityAccount(options?.label).catch(() => undefined);
        }
        void store.getOverview({ refresh: true }).catch(() => undefined);
      } else {
        active.snapshot.status = "failed";
        if (!active.snapshot.message || active.snapshot.message.startsWith("正在启动") || active.snapshot.message.startsWith("已在浏览器")) {
          active.snapshot.message = `${snapshot.name} 登录未完成（退出码 ${String(code)}）。`;
        }
      }
      active.snapshot.updatedAt = Date.now();
    });

    return { ...state };
  }

  getStatus(loginId: string): CliLoginSessionSnapshot | null {
    const active = this.sessions.get(loginId);
    return active ? { ...active.snapshot } : null;
  }

  submitCode(loginId: string, code: string): CliLoginSessionSnapshot {
    const active = this.sessions.get(loginId);
    if (!active) throw new Error("未找到对应的登录会话，请重新发起登录。");
    if (active.snapshot.status !== "waiting_browser" && active.snapshot.status !== "starting") {
      throw new Error("当前登录会话已结束。");
    }
    const trimmed = code.trim();
    if (!trimmed) throw new Error("请输入授权码。");
    if (active.snapshot.agentId === "agy") {
      active.child.stdin.end(`${trimmed}\n`, "utf8");
    } else {
      active.child.stdin.write(`${trimmed}\n`, "utf8");
    }
    active.snapshot.message = "已提交授权码，正在验证登录…";
    active.snapshot.updatedAt = Date.now();
    return { ...active.snapshot };
  }

  cancelLogin(loginId: string): CliLoginSessionSnapshot | null {
    const active = this.sessions.get(loginId);
    if (!active) return null;
    clearTimeout(active.timer);
    if (active.snapshot.status === "starting" || active.snapshot.status === "waiting_browser") {
      active.snapshot.status = "cancelled";
      active.snapshot.message = "已取消本次登录。";
      active.snapshot.updatedAt = Date.now();
      try { active.child.kill(); } catch { /* ignore */ }
    }
    return { ...active.snapshot };
  }
}
