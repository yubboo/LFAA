// @lfaa/web-server：远程主机（SSH / 远程 LFAA 服务器）管理、连通性测试与远端工作树创建 HTTP 路由。
// 关联：packages/host/web-server/src/hosts/hosts-store.ts；运行环境：Node Host。
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiHandler } from "@lfaa/api-gateway";
import { RemoteHostsStore, type AddRemoteHostInput } from "../hosts/hosts-store";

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

function parseAddInput(body: Record<string, unknown>): AddRemoteHostInput {
  return {
    kind: body.kind === "lfaa-server" ? "lfaa-server" : "ssh",
    name: typeof body.name === "string" ? body.name : "",
    ...(typeof body.sshTarget === "string" ? { sshTarget: body.sshTarget } : {}),
    ...(typeof body.sshPort === "number" ? { sshPort: body.sshPort } : {}),
    ...(typeof body.remoteRepoPath === "string" ? { remoteRepoPath: body.remoteRepoPath } : {}),
    ...(typeof body.serverUrl === "string" ? { serverUrl: body.serverUrl } : {}),
    ...(typeof body.token === "string" ? { token: body.token } : {}),
  };
}

export function createHostsHandler(store = new RemoteHostsStore()): ApiHandler {
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const pathname = (req.url ?? "").split("?")[0] ?? "";
    if (pathname !== "/api/hosts" && !pathname.startsWith("/api/hosts/")) return false;
    const method = (req.method ?? "GET").toUpperCase();

    try {
      if (method === "GET" && pathname === "/api/hosts") {
        sendJson(res, 200, { hosts: await store.list() });
        return true;
      }

      if (method === "POST" && pathname === "/api/hosts") {
        const body = await readJsonBody(req);
        sendJson(res, 201, await store.add(parseAddInput(body)));
        return true;
      }

      if (method === "POST" && pathname === "/api/hosts/test") {
        const body = await readJsonBody(req);
        sendJson(res, 200, await store.testConnection(parseAddInput(body)));
        return true;
      }

      const wtMatch = /^\/api\/hosts\/([^/]+)\/worktrees$/u.exec(pathname);
      if (method === "POST" && wtMatch?.[1]) {
        const hostId = decodeURIComponent(wtMatch[1]);
        const body = await readJsonBody(req);
        const result = await store.createRemoteWorktree(hostId, {
          projectId: typeof body.projectId === "string" ? body.projectId : "",
          branch: typeof body.branch === "string" ? body.branch : "",
          ...(typeof body.from === "string" ? { from: body.from } : {}),
          ...(typeof body.remoteRepoPath === "string" ? { remoteRepoPath: body.remoteRepoPath } : {}),
        });
        sendJson(res, 201, { remoteWorktree: result });
        return true;
      }

      const delMatch = /^\/api\/hosts\/([^/]+)$/u.exec(pathname);
      if (method === "DELETE" && delMatch?.[1]) {
        const hostId = decodeURIComponent(delMatch[1]);
        sendJson(res, 200, { hosts: await store.remove(hostId) });
        return true;
      }

      sendJson(res, 404, { error: "未找到主机接口。" });
      return true;
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      return true;
    }
  };
}
