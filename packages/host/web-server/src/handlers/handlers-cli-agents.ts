// @lfaa/web-server：官方 CLI 代理管理 HTTP 路由（本机探测、配置、多账户隔离与终端命令生成）。
// 关联：packages/host/web-server/src/cli-agents/store.ts；运行环境：Node Host。
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiHandler } from "@lfaa/api-gateway";
import { sharedAcpClientPool } from "../cli-agents/adapters/acp-client-pool";
import { agyAcpPool } from "../cli-agents/agy-acp-pool";
import type { AntigravityAuthConfig } from "../cli-agents/antigravity-auth";
import {
  listAntigravityVaultAccounts,
  removeAntigravityVaultAccount,
  saveCurrentAntigravityAccount,
  switchAntigravityVaultAccount,
} from "../cli-agents/antigravity-keyring";
import type {
  CliAgentInstallTaskSnapshot,
  CliAgentOpenModePreference,
  CliAgentPermissionOverride,
} from "../cli-agents/catalog";
import { CliAgentInstaller } from "../cli-agents/installer";
import { CliLoginManager } from "../cli-agents/login-manager";
import { listCliAgentModels } from "../cli-agents/models";
import type { CliAgentsStore } from "../cli-agents/store";

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
}

/** 构造可供用户在 PowerShell / Bash 终端一键粘贴或自动执行的命令串（含隔离账户环境变量）。 */
function formatShellCommand(
  baseCommand: string,
  extraArgs: string,
  envOverlay: Record<string, string>,
): string {
  const fullCmd = extraArgs.trim() ? `${baseCommand} ${extraArgs.trim()}` : baseCommand;
  const entries = Object.entries(envOverlay);
  if (entries.length === 0) return fullCmd;
  if (process.platform === "win32") {
    const prefix = entries
      .map(([k, v]) => `$env:${k}="${v.replace(/"/gu, "`\"")}"`)
      .join("; ");
    return `${prefix}; ${fullCmd}`;
  }
  const prefix = entries
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
    .join(" ");
  return `${prefix} ${fullCmd}`;
}

export function createCliAgentsHandler(
  store: CliAgentsStore,
  options?: { installer?: CliAgentInstaller },
): ApiHandler {
  const loginManager = new CliLoginManager();
  const installer = options?.installer ?? new CliAgentInstaller({
    runtimeRoot: store.getRuntimeRoot(),
    onComplete: async () => {
      store.invalidateDetectionCache();
      await store.getOverview({ refresh: true });
    },
  });
  store.setActiveTaskResolver((agentId) => installer.getActiveTaskForAgent(agentId));

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const pathname = (req.url ?? "").split("?")[0] ?? "";
    if (!pathname.startsWith("/api/cli-agents")) return false;
    const method = (req.method ?? "GET").toUpperCase();

    try {
      if (method === "GET" && pathname === "/api/cli-agents") {
        sendJson(res, 200, await store.getOverview());
        return true;
      }

      if (method === "POST" && pathname === "/api/cli-agents/refresh") {
        sendJson(res, 200, await store.getOverview({ refresh: true }));
        return true;
      }

      if (method === "POST" && pathname === "/api/cli-agents/check-updates") {
        sendJson(res, 200, await store.checkUpdates({ force: true }));
        return true;
      }

      if (method === "POST" && pathname === "/api/cli-agents/custom") {
        const body = await readJsonBody(req);
        const rawAcpArgs = Array.isArray(body.acpArgs)
          ? body.acpArgs.map((s) => String(s).trim()).filter(Boolean)
          : typeof body.acpArgs === "string"
            ? body.acpArgs.trim().split(/\s+/u).filter(Boolean)
            : undefined;
        const overview = await store.addCustomAgent({
          ...(typeof body.id === "string" ? { id: body.id } : {}),
          name: typeof body.name === "string" ? body.name : "",
          binary: typeof body.binary === "string" ? body.binary : "",
          ...(typeof body.vendor === "string" ? { vendor: body.vendor } : {}),
          protocol: body.protocol === "pty-only" ? "pty-only" : "acp",
          ...(rawAcpArgs ? { acpArgs: rawAcpArgs } : {}),
          ...(typeof body.terminalCommand === "string" ? { terminalCommand: body.terminalCommand } : {}),
          ...(typeof body.loginCommand === "string" ? { loginCommand: body.loginCommand } : {}),
          ...(typeof body.description === "string" ? { description: body.description } : {}),
        });
        sendJson(res, 200, overview);
        return true;
      }

      const customDelMatch = /^\/api\/cli-agents\/custom\/([^/]+)$/u.exec(pathname);
      if (method === "DELETE" && customDelMatch?.[1]) {
        const agentId = decodeURIComponent(customDelMatch[1]);
        const overview = await store.removeCustomAgent(agentId);
        sharedAcpClientPool.invalidateByAgent(agentId);
        sendJson(res, 200, overview);
        return true;
      }

      const taskEventsMatch = /^\/api\/cli-agents\/tasks\/([^/]+)\/events$/u.exec(pathname);
      if (method === "GET" && taskEventsMatch?.[1]) {
        const taskId = decodeURIComponent(taskEventsMatch[1]);
        const current = installer.getTask(taskId);
        if (!current) {
          sendJson(res, 404, { error: "未找到安装任务。" });
          return true;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");

        const sendTask = (task: CliAgentInstallTaskSnapshot) => {
          res.write(`data: ${JSON.stringify(task)}\n\n`);
          if (task.status !== "running") {
            unsubscribe();
            res.end();
          }
        };
        let unsubscribe = () => {};
        if (current.status === "running") {
          unsubscribe = installer.subscribe(taskId, sendTask);
          req.on("close", () => unsubscribe());
        }
        sendTask(current);
        return true;
      }

      const taskCancelMatch = /^\/api\/cli-agents\/tasks\/([^/]+)\/cancel$/u.exec(pathname);
      if (method === "POST" && taskCancelMatch?.[1]) {
        const taskId = decodeURIComponent(taskCancelMatch[1]);
        sendJson(res, 200, { task: installer.cancelTask(taskId) });
        return true;
      }

      const taskGetMatch = /^\/api\/cli-agents\/tasks\/([^/]+)$/u.exec(pathname);
      if (method === "GET" && taskGetMatch?.[1]) {
        const taskId = decodeURIComponent(taskGetMatch[1]);
        const task = installer.getTask(taskId);
        if (!task) {
          sendJson(res, 404, { error: "未找到安装任务。" });
          return true;
        }
        sendJson(res, 200, { task });
        return true;
      }

      const installMatch = /^\/api\/cli-agents\/([^/]+)\/(install|update|uninstall)$/u.exec(pathname);
      if (method === "POST" && installMatch?.[1] && installMatch?.[2]) {
        const agentId = decodeURIComponent(installMatch[1]);
        const action = installMatch[2];
        const task = action === "install"
          ? await installer.startInstall(agentId)
          : action === "update"
            ? await installer.startUpdate(agentId)
            : await installer.startUninstall(agentId);
        sendJson(res, 200, { task });
        return true;
      }

      if (method === "PATCH" && pathname === "/api/cli-agents/settings") {
        const body = await readJsonBody(req);
        const mode = body.defaultOpenMode === "terminal" ? "terminal" : body.defaultOpenMode === "chat" ? "chat" : undefined;
        const applyToAll = body.applyToAll === true;
        const hasDefaultAgent = "defaultAgentId" in body && (body.defaultAgentId === null || typeof body.defaultAgentId === "string");
        sendJson(res, 200, await store.updateGlobal({
          ...(mode ? { defaultOpenMode: mode } : {}),
          ...(hasDefaultAgent ? { defaultAgentId: body.defaultAgentId as string | null } : {}),
          ...(applyToAll ? { applyToAll: true } : {}),
        }));
        return true;
      }

      const modelsMatch = /^\/api\/cli-agents\/([^/]+)\/models$/u.exec(pathname);
      if (method === "GET" && modelsMatch?.[1]) {
        const agentId = decodeURIComponent(modelsMatch[1]);
        const query = (req.url ?? "").split("?")[1] ?? "";
        const refresh = new URLSearchParams(query).get("refresh") === "1" || new URLSearchParams(query).get("refresh") === "true";
        sendJson(res, 200, await listCliAgentModels(store, agentId, { refresh }));
        return true;
      }

      const agentMatch = /^\/api\/cli-agents\/([^/]+)$/u.exec(pathname);
      if (method === "PATCH" && agentMatch?.[1]) {
        const agentId = decodeURIComponent(agentMatch[1]);
        const body = await readJsonBody(req);
        const openMode: CliAgentOpenModePreference | undefined = body.openMode === "terminal"
          ? "terminal"
          : body.openMode === "chat"
            ? "chat"
            : body.openMode === "inherit" ? "inherit" : undefined;
        const permissionMode: CliAgentPermissionOverride | undefined =
          body.permissionMode === "inherit"
          || body.permissionMode === "ask"
          || body.permissionMode === "smart"
          || body.permissionMode === "full"
          || body.permissionMode === "agent-default"
            ? body.permissionMode
            : undefined;
        const envVars = typeof body.envVars === "object" && body.envVars !== null && !Array.isArray(body.envVars)
          ? (body.envVars as Record<string, string>)
          : undefined;
        const rawAgyAuth = typeof body.antigravityAuth === "object" && body.antigravityAuth !== null
          ? (body.antigravityAuth as Partial<AntigravityAuthConfig>)
          : undefined;
        const overview = await store.updateAgent(agentId, {
          ...(typeof body.enabled === "boolean" ? { enabled: body.enabled } : {}),
          ...(openMode ? { openMode } : {}),
          ...(body.commandOverride === null || typeof body.commandOverride === "string"
            ? { commandOverride: body.commandOverride }
            : {}),
          ...(permissionMode ? { permissionMode } : {}),
          ...(envVars ? { envVars } : {}),
          ...(typeof body.extraArgs === "string" ? { extraArgs: body.extraArgs } : {}),
          ...(body.selectedModel === null || typeof body.selectedModel === "string"
            ? { selectedModel: body.selectedModel }
            : {}),
          ...(body.selectedReasoningEffort === null || typeof body.selectedReasoningEffort === "string"
            ? { selectedReasoningEffort: body.selectedReasoningEffort }
            : {}),
          ...(body.selectedServiceTier === null || typeof body.selectedServiceTier === "string"
            ? { selectedServiceTier: body.selectedServiceTier }
            : {}),
          ...(body.activeAccountId === null || typeof body.activeAccountId === "string"
            ? { activeAccountId: body.activeAccountId }
            : {}),
          ...(rawAgyAuth ? { antigravityAuth: rawAgyAuth } : {}),
        });
        if (agentId === "agy" && rawAgyAuth) {
          agyAcpPool.invalidateAll();
        }
        sendJson(res, 200, overview);
        return true;
      }

      if (method === "GET" && pathname === "/api/cli-agents/agy/accounts") {
        sendJson(res, 200, await listAntigravityVaultAccounts());
        return true;
      }

      if (method === "POST" && pathname === "/api/cli-agents/agy/accounts/save") {
        const body = await readJsonBody(req);
        const label = typeof body.label === "string" ? body.label : undefined;
        sendJson(res, 200, await saveCurrentAntigravityAccount(label));
        return true;
      }

      const agySelectMatch = /^\/api\/cli-agents\/agy\/accounts\/([^/]+)\/select$/u.exec(pathname);
      if (method === "POST" && agySelectMatch?.[1]) {
        const snapshotId = decodeURIComponent(agySelectMatch[1]);
        const result = await switchAntigravityVaultAccount(snapshotId);
        agyAcpPool.invalidateAll();
        sendJson(res, 200, result);
        return true;
      }

      const agyDelMatch = /^\/api\/cli-agents\/agy\/accounts\/([^/]+)$/u.exec(pathname);
      if (method === "DELETE" && agyDelMatch?.[1]) {
        const snapshotId = decodeURIComponent(agyDelMatch[1]);
        sendJson(res, 200, await removeAntigravityVaultAccount(snapshotId));
        return true;
      }

      const addAccountMatch = /^\/api\/cli-agents\/([^/]+)\/accounts$/u.exec(pathname);
      if (method === "POST" && addAccountMatch?.[1]) {
        const agentId = decodeURIComponent(addAccountMatch[1]);
        const body = await readJsonBody(req);
        const label = typeof body.label === "string" ? body.label : "";
        const result = await store.addAccount(agentId, label);
        sendJson(res, 200, result);
        return true;
      }

      const delAccountMatch = /^\/api\/cli-agents\/([^/]+)\/accounts\/([^/]+)$/u.exec(pathname);
      if (method === "DELETE" && delAccountMatch?.[1] && delAccountMatch?.[2]) {
        const agentId = decodeURIComponent(delAccountMatch[1]);
        const accountId = decodeURIComponent(delAccountMatch[2]);
        sendJson(res, 200, await store.removeAccount(agentId, accountId));
        return true;
      }

      const loginStartMatch = /^\/api\/cli-agents\/([^/]+)\/login\/start$/u.exec(pathname);
      if (method === "POST" && loginStartMatch?.[1]) {
        const agentId = decodeURIComponent(loginStartMatch[1]);
        const body = await readJsonBody(req);
        const session = await loginManager.startLogin(store, agentId, {
          ...(typeof body.label === "string" ? { label: body.label } : {}),
          ...(body.accountId === null || typeof body.accountId === "string" ? { accountId: body.accountId } : {}),
        });
        sendJson(res, 200, { loginSession: session });
        return true;
      }

      const loginCodeMatch = /^\/api\/cli-agents\/login\/([^/]+)\/code$/u.exec(pathname);
      if (method === "POST" && loginCodeMatch?.[1]) {
        const loginId = decodeURIComponent(loginCodeMatch[1]);
        const body = await readJsonBody(req);
        const code = typeof body.code === "string" ? body.code : "";
        sendJson(res, 200, { loginSession: loginManager.submitCode(loginId, code) });
        return true;
      }

      const loginStatusMatch = /^\/api\/cli-agents\/login\/([^/]+)$/u.exec(pathname);
      if (loginStatusMatch?.[1]) {
        const loginId = decodeURIComponent(loginStatusMatch[1]);
        if (method === "GET") {
          const session = loginManager.getStatus(loginId);
          if (!session) {
            sendJson(res, 404, { error: "未找到登录会话。" });
            return true;
          }
          sendJson(res, 200, { loginSession: session });
          return true;
        }
        if (method === "DELETE") {
          sendJson(res, 200, { loginSession: loginManager.cancelLogin(loginId) });
          return true;
        }
      }

      const cmdMatch = /^\/api\/cli-agents\/([^/]+)\/command$/u.exec(pathname);
      if (method === "POST" && cmdMatch?.[1]) {
        const agentId = decodeURIComponent(cmdMatch[1]);
        const body = await readJsonBody(req);
        const action = body.action === "login" ? "login" : "terminal";
        const { snapshot, envOverlay, activeAccount } = await store.resolveAgentExecution(agentId);
        const base = action === "login" ? snapshot.loginCommand : snapshot.terminalCommand;
        const command = formatShellCommand(base, action === "terminal" ? snapshot.extraArgs : "", envOverlay);
        sendJson(res, 200, {
          agentId,
          action,
          command,
          envOverlay,
          accountLabel: activeAccount?.label ?? null,
        });
        return true;
      }

      sendJson(res, 404, { error: "未找到 CLI 代理接口。" });
      return true;
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      return true;
    }
  };
}
