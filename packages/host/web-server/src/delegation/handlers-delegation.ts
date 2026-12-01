// 持久 Worker 委派 HTTP 处理器：提供 /api/delegations 查询、启动与停止接口。
// 关联：packages/host/web-server/src/delegation/worker-delegation-service.ts；运行环境：Node Host。
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiHandler } from "@lfaa/api-gateway";
import type { WorkerDelegationService } from "./worker-delegation-service";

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

/** 注册 /api/delegations 路由，供前端工作区与外部工具查询和控制持久子会话委派。 */
export function createDelegationHttpHandler(service: WorkerDelegationService): ApiHandler {
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;
    if (pathname === "/api/delegations" && req.method === "GET") {
      const parentSessionId = url.searchParams.get("parentSessionId") ?? undefined;
      const workers = await service.listWorkers(parentSessionId);
      sendJson(res, 200, { workers });
      return true;
    }

    if (pathname === "/api/delegations" && req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        const worker = await service.startWorker({
          parentSessionId: typeof body.parentSessionId === "string" ? body.parentSessionId : "",
          task: typeof body.task === "string" ? body.task : "",
          title: typeof body.title === "string" ? body.title : undefined,
          agentId: typeof body.agentId === "string" ? body.agentId : undefined,
          requestId: typeof body.requestId === "string" ? body.requestId : undefined,
          worktreeBranch: typeof body.worktreeBranch === "string" ? body.worktreeBranch : undefined,
          baseBranch: typeof body.baseBranch === "string" ? body.baseBranch : undefined,
          wait: body.wait === true,
        });
        sendJson(res, 201, { worker });
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
      return true;
    }

    const stopMatch = /^\/api\/delegations\/([^/]+)\/stop$/u.exec(pathname);
    if (stopMatch && req.method === "POST") {
      const id = decodeURIComponent(stopMatch[1]!);
      const worker = await service.stopWorker(id);
      if (!worker) {
        sendJson(res, 404, { error: "未找到对应的子会话委派记录。" });
        return true;
      }
      sendJson(res, 200, { worker });
      return true;
    }

    return false;
  };
}
