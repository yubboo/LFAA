// CLI 智能体终端入口：服务端按已登记的项目、工作树和账户创建独立 PTY。
// 终端命令和账户环境只在 Host 解析，客户端不能指定可执行文件、环境或磁盘路径。
import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import type { ApiHandler } from "@lfaa/api-gateway";
import type { TerminalService } from "@lfaa/terminal";
import { CodexThreadStore } from "./codex-thread-store";
import { splitExtraArgs } from "./runner";
import type { CliAgentsStore } from "./store";

interface SourceSession {
  projectId: string | null;
  agentId?: string;
  worktree?: { id: string };
}

/** 装配层只提供经项目授权和工作树记录验证的目录解析。 */
export interface AgentTerminalDeps {
  getTerminal: () => TerminalService | null;
  store: Pick<CliAgentsStore, "resolveAgentExecution">;
  resolveDirectory: (projectId: string | null, worktreeId: string | null) => Promise<string>;
  getSession: (sessionId: string) => Promise<SourceSession | null>;
  threads?: Pick<CodexThreadStore, "get">;
}

function reply(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(value));
}

/** Windows 的 npm .cmd 需要外层进程；编码脚本只包含逐参数转义后的字面量。 */
export function terminalInvocation(command: string, args: string[], platform = process.platform): { command: string; args: string[] } {
  if (platform !== "win32" || !/\.(?:cmd|bat)$/iu.test(command)) return { command, args };
  const quote = (text: string) => `'${text.replace(/'/gu, "''")}'`;
  const script = `& ${[command, ...args].map(quote).join(" ")}; exit $LASTEXITCODE`;
  return { command: "powershell.exe", args: ["-NoLogo", "-NoProfile", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")] };
}

/** 实例级处理器只接收 Agent 与工作区 ID；来源会话的 provider ID 不经过浏览器。 */
export function createAgentTerminalHandler(deps: AgentTerminalDeps): ApiHandler {
  const threads = deps.threads ?? new CodexThreadStore();
  return async (req, res) => {
    const pathname = (req.url ?? "").split("?")[0] ?? "";
    if (pathname !== "/api/agent-terminals" && !pathname.startsWith("/api/agent-terminals/")) return false;
    try {
      const service = deps.getTerminal();
      if (!service) throw new Error("终端服务不可用。");
      if (req.method === "GET" && pathname === "/api/agent-terminals/can-fork") {
        const sessionId = new URL(req.url ?? "", "http://localhost").searchParams.get("sessionId");
        const session = sessionId ? await deps.getSession(sessionId) : null;
        if (!sessionId || !session || session.agentId !== "cli:codex") {
          reply(res, 200, { available: false });
          return true;
        }
        const cwd = await deps.resolveDirectory(session.projectId, session.worktree?.id ?? null);
        const { snapshot, activeAccount } = await deps.store.resolveAgentExecution("codex");
        const available = Boolean(snapshot.installed && snapshot.enabled && snapshot.binaryPath
          && await threads.get(sessionId, activeAccount?.id ?? null, cwd));
        reply(res, 200, { available });
        return true;
      }
      if (req.method === "DELETE") {
        const id = decodeURIComponent(pathname.slice("/api/agent-terminals/".length));
        if (!/^agent-cli:[0-9a-f-]{36}$/iu.test(id)) throw new Error("无效的智能体终端标识。");
        service.kill(id);
        reply(res, 200, { ok: true });
        return true;
      }
      if (req.method !== "POST" || pathname !== "/api/agent-terminals") {
        reply(res, 405, { error: "不支持的请求方法。" });
        return true;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += bytes.length;
        if (size > 16 * 1024) throw new Error("请求内容过大。");
        chunks.push(bytes);
      }
      const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("无效的请求内容。");
      const input = body as Record<string, unknown>;
      const agentId = typeof input.agentId === "string" ? input.agentId.replace(/^cli:/u, "").trim() : "";
      const projectId = input.projectId === null ? null : typeof input.projectId === "string" && input.projectId.trim() ? input.projectId : undefined;
      const worktreeId = input.worktreeId === undefined || input.worktreeId === null ? null : typeof input.worktreeId === "string" && input.worktreeId.trim() ? input.worktreeId : undefined;
      const sourceSessionId = input.sourceSessionId === undefined ? null : typeof input.sourceSessionId === "string" && input.sourceSessionId.trim() ? input.sourceSessionId : undefined;
      if (!agentId || projectId === undefined || worktreeId === undefined || sourceSessionId === undefined) throw new Error("缺少有效的智能体或工作区标识。");
      const cwd = await deps.resolveDirectory(projectId, worktreeId);
      const { snapshot, envOverlay, activeAccount } = await deps.store.resolveAgentExecution(agentId);
      if (!snapshot.installed || !snapshot.binaryPath) throw new Error(`本机未检测到 ${snapshot.name}，请先安装并刷新检测。`);
      if (!snapshot.enabled) throw new Error(`${snapshot.name} 尚未启用，请在设置中心启用。`);
      const args = splitExtraArgs(snapshot.terminalCommand).slice(1);
      if (sourceSessionId) {
        const session = await deps.getSession(sourceSessionId);
        if (!session || session.projectId !== projectId || (session.worktree?.id ?? null) !== worktreeId) throw new Error("原会话与当前项目或工作树不一致，无法继续。");
        if (agentId !== "codex" || session.agentId !== "cli:codex") throw new Error("此智能体的聊天会话暂不支持在 CLI 中继续。");
        const threadId = await threads.get(sourceSessionId, activeAccount?.id ?? null, cwd);
        if (!threadId) throw new Error("找不到此账户和工作区对应的 Codex 会话，无法继续。");
        args.push("fork", threadId);
      }
      const extra = splitExtraArgs(snapshot.extraArgs);
      if (snapshot.selectedModel && ["codex", "claude", "agy"].includes(agentId) && !extra.some((arg) => arg === "--model" || arg === "-m" || arg.startsWith("--model="))) {
        args.push("--model", snapshot.selectedModel);
      }
      args.push(...extra);
      const invocation = terminalInvocation(snapshot.binaryPath, args);
      const terminalId = `agent-cli:${randomUUID()}`;
      service.openProcess({ sessionId: terminalId, cwd, command: invocation.command, args: invocation.args, env: envOverlay });
      reply(res, 201, { terminalId });
      return true;
    } catch (error) {
      reply(res, 400, { error: error instanceof Error ? error.message : String(error) });
      return true;
    }
  };
}
