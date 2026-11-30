// 为本机 Web 服务提供 /api/agent/* 任务启动、SSE 轨迹推送、人工审批与任务中止接口。
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ChatMessageAttachment, ChatMessageReference } from "@lfaa/memory";
import type { AgentService } from "./index";
import { undoTurnChanges } from "./run/turn-snapshot";
import { WorkspaceBusyError } from "./run/workspace-lease";

/** 把客户端来源与宿主解析出的路径配对成可落库的引用图，数量或字段不符时丢弃。 */
function buildMessageReferences(sources: unknown, paths: string[] | undefined): ChatMessageReference[] {
  if (!Array.isArray(sources) || !paths?.length || sources.length !== paths.length) return [];
  return sources.flatMap((source, index) => {
    const messageId = (source as Partial<ChatMessageReference> | null)?.messageId;
    const path = paths[index];
    return typeof messageId === "string" && messageId.trim() && path ? [{ messageId, path }] : [];
  });
}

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

/** 由应用提供工作区路径解析，使 HTTP 层不直接依赖具体项目存储实现。 */
export interface AgentHttpBridgeOptions {
  resolveWorkspaceRoots?: (projectId: string | null) => Promise<string[]>;
  /** 文件活动预览按会话实际执行根校验，确保工作树会话与运行时沙箱边界一致。 */
  resolveSessionWorkspaceRoots?: (sessionId: string) => Promise<string[]>;
  resolveReferenceImages?: (sessionId: string, prompt: string, sources: unknown) => Promise<string[]>;
  /** 校验上传附件属于当前会话且是图片，返回可写入用户消息的引用。 */
  resolveAttachments?: (sessionId: string, ids: unknown) => Promise<ChatMessageAttachment[]>;
}

/** 桥接运行创建、控制与 SSE 订阅，将未匹配的请求留给其他 Host 插件。 */
export function createAgentHttpHandler(service: AgentService, options: AgentHttpBridgeOptions = {}) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const pathname = (req.url ?? "").split("?")[0] ?? "";
    if (!pathname.startsWith("/api/agent/")) return false;
    const method = (req.method ?? "GET").toUpperCase();

    try {
      const fileRoute = /^\/api\/agent\/sessions\/([^/]+)\/file-activity$/u.exec(pathname);
      if (method === "GET" && fileRoute?.[1]) {
        const params = new URL(req.url ?? pathname, "http://localhost").searchParams;
        const sessionId = decodeURIComponent(fileRoute[1]);
        const resolveSessionWorkspaceRoots = options.resolveSessionWorkspaceRoots;
        const resolveRoots = resolveSessionWorkspaceRoots
          ? async () => resolveSessionWorkspaceRoots(sessionId)
          : options.resolveWorkspaceRoots ?? (async () => []);
        const preview = await service.readFileActivity(
          sessionId,
          params.get("messageId") ?? "",
          params.get("stepId") ?? "",
          resolveRoots,
        );
        sendJson(res, preview ? 200 : 404, preview ?? { error: "这条活动没有可定位的源文件。" });
        return true;
      }

      if (method === "POST" && pathname === "/api/agent/runs") {
        const body = await readJsonBody(req);
        const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
        const userMessage = typeof body.userMessage === "string" ? body.userMessage : "";
        const rawContinuation = body.continuation;
        const continuation = typeof rawContinuation === "object" && rawContinuation !== null
          && typeof (rawContinuation as { assistantMessageId?: unknown }).assistantMessageId === "string"
          ? { assistantMessageId: (rawContinuation as { assistantMessageId: string }).assistantMessageId }
          : undefined;

        const reasoningEffort =
          body.reasoningEffort === "minimal" ||
          body.reasoningEffort === "low" ||
          body.reasoningEffort === "medium" ||
          body.reasoningEffort === "high" ||
          body.reasoningEffort === "max"
            ? body.reasoningEffort
            : undefined;
        const skillIds = Array.isArray(body.skillIds)
          ? body.skillIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)
          : undefined;
        const repeatToolThresholds = Array.isArray(body.repeatToolThresholds)
          ? body.repeatToolThresholds.filter((value): value is number => typeof value === "number" && Number.isInteger(value) && value >= 2)
          : undefined;
        let started: Awaited<ReturnType<typeof service.startRun>>;
        try {
          const referenceImages = await options.resolveReferenceImages?.(sessionId, userMessage, body.referenceSources);
          const references = buildMessageReferences(body.referenceSources, referenceImages);
          const attachments = await options.resolveAttachments?.(sessionId, body.attachmentIds) ?? [];
          started = await service.startRun({
            sessionId,
            ...(continuation ? { continuation } : { userMessage }),
            ...(referenceImages?.length ? { referenceImages } : {}),
            ...(attachments.length ? { attachments } : {}),
            ...(references.length ? { references } : {}),
            ...(typeof body.profileId === "string" ? { profileId: body.profileId } : {}),
            ...(typeof body.agentId === "string" && body.agentId.trim() ? { agentId: body.agentId.trim() } : {}),
            ...(typeof body.bindingId === "string" && body.bindingId.trim() ? { bindingId: body.bindingId.trim() } : {}),
            ...(typeof body.authorAgentId === "string" && body.authorAgentId.trim() ? { authorAgentId: body.authorAgentId.trim() } : {}),
            ...(typeof body.turnId === "string" && body.turnId.trim() ? { turnId: body.turnId.trim() } : {}),
            ...(typeof body.speakerTask === "string" && body.speakerTask.trim() ? { speakerTask: body.speakerTask.trim() } : {}),
            ...(body.skipUserMessage === true ? { skipUserMessage: true } : {}),
            ...(reasoningEffort ? { reasoningEffort } : {}),
            ...(skillIds && skillIds.length > 0 ? { skillIds } : {}),
            ...(typeof body.maxSteps === "number" ? { maxSteps: body.maxSteps } : {}),
            ...(repeatToolThresholds ? { repeatToolThresholds } : {}),
            ...(body.permissionMode === "ask" || body.permissionMode === "smart" || body.permissionMode === "full"
              ? { permissionMode: body.permissionMode }
              : {}),
            withSuggestions: body.withSuggestions === true,
            autoApproveTools: body.autoApproveTools === true,
          }, options.resolveWorkspaceRoots ?? (async () => []));
        } catch (error) {
          if (error instanceof WorkspaceBusyError) {
            sendJson(res, 409, { error: error.message, code: error.code, scope: error.scope, holder: error.holder });
            return true;
          }
          sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
          return true;
        }
        sendJson(res, 201, started);
        return true;
      }

      if (method === "GET" && pathname.startsWith("/api/agent/runs/") && pathname.endsWith("/events")) {
        const urlObj = new URL(req.url ?? "", "http://127.0.0.1");
        const runId = decodeURIComponent(pathname.slice("/api/agent/runs/".length, -"/events".length));
        const run = service.getRunStatus(runId);
        if (!run) {
          sendJson(res, 404, { error: "运行任务不存在。" });
          return true;
        }
        const afterSeqParam = urlObj.searchParams.get("afterSeq") ?? (typeof req.headers["last-event-id"] === "string" ? req.headers["last-event-id"] : null);
        const afterSeq = afterSeqParam !== null && /^\d+$/u.test(afterSeqParam) ? Number(afterSeqParam) : 0;
        const isReconnect = urlObj.searchParams.has("afterSeq") || typeof req.headers["last-event-id"] === "string";

        // 代理层兼容头：关闭缓冲与压缩，确保流式分片实时直达客户端
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.setHeader("Content-Encoding", "identity");

        const writeEvent = (payload: Record<string, unknown>, id?: number) => {
          if (id !== undefined) res.write(`id: ${id}\n`);
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        };

        if (isReconnect && run.status === "running") {
          const replayed = service.getReplayChunks(runId, afterSeq);
          service.recordReconnect(runId, afterSeq, replayed);
          writeEvent({
            type: "snapshot",
            run: {
              ...run,
              content: "",
              reasoning: "",
            },
            reconnect: true,
            afterSeq,
          });
          for (const chunk of replayed) {
            writeEvent({
              type: "delta",
              runId,
              seq: chunk.seq,
              kind: chunk.kind,
              text: chunk.text,
              ...(chunk.iteration !== undefined ? { iteration: chunk.iteration } : {}),
            }, chunk.seq);
          }
        } else if (run.status === "running" || !run.message) {
          writeEvent({ type: "snapshot", run, reconnect: false, afterSeq: 0 });
        }

        if (run.status !== "running") {
          writeEvent({
            type: "run_finished",
            runId: run.runId,
            sessionId: run.sessionId,
            assistantMessageId: run.assistantMessageId,
            status: run.status,
            ...(run.message ? { message: run.message } : {}),
            ...(run.error ? { error: run.error } : {}),
          });
          res.end();
          return true;
        }

        const heartbeatTimer = setInterval(() => {
          res.write(`event: heartbeat\ndata: ${JSON.stringify({ type: "heartbeat", ts: Date.now() })}\n\n`);
        }, 10_000);

        const off = service.subscribeRun(runId, (evt) => {
          const seqId = evt.type === "delta" ? evt.seq : undefined;
          writeEvent(evt as Record<string, unknown>, seqId);
          if (evt.type === "run_finished") {
            clearInterval(heartbeatTimer);
            off();
            res.end();
          }
        });
        req.on("close", () => {
          clearInterval(heartbeatTimer);
          off();
        });
        return true;
      }

      const undoTurnRoute = /^\/api\/agent\/sessions\/([^/]+)\/messages\/([^/]+)\/undo$/u.exec(pathname);
      if (method === "POST" && undoTurnRoute) {
        const sessionId = decodeURIComponent(undoTurnRoute[1] ?? "");
        const messageId = decodeURIComponent(undoTurnRoute[2] ?? "");
        const result = await undoTurnChanges(sessionId, messageId);
        sendJson(res, 200, result);
        return true;
      }

      const dismissClarificationRoute = /^\/api\/agent\/sessions\/([^/]+)\/clarification\/dismiss$/u.exec(pathname);
      if (method === "POST" && dismissClarificationRoute?.[1]) {
        const ok = await service.dismissPendingQuestion(decodeURIComponent(dismissClarificationRoute[1]));
        sendJson(res, ok ? 200 : 404, { ok });
        return true;
      }

      if (method === "GET" && pathname === "/api/agent/attention") {
        // 只暴露需要用户处理的会话与简短原因，供侧栏「待确认/待回答」和通知使用。
        sendJson(res, 200, { items: await service.listAttention() });
        return true;
      }

      if (method === "GET" && pathname === "/api/agent/active-sessions") {
        // 只暴露会话 id：客户端据此在左二栏给后台仍在工作的会话显示转圈。
        sendJson(res, 200, { sessionIds: service.listRunningSessionIds() });
        return true;
      }

      if (method === "GET" && pathname.startsWith("/api/agent/sessions/") && pathname.endsWith("/active-run")) {
        const sessionId = decodeURIComponent(pathname.slice("/api/agent/sessions/".length, -"/active-run".length));
        const run = service.getActiveRunForSession(sessionId);
        sendJson(res, 200, { run });
        return true;
      }

      if (method === "GET" && pathname === "/api/agent/metrics") {
        sendJson(res, 200, { metrics: service.getStreamMetrics() });
        return true;
      }

      if (method === "POST" && pathname === "/api/agent/metrics/render") {
        const body = await readJsonBody(req);
        if (typeof body.fps === "number") {
          service.recordClientFps(body.fps);
        }
        sendJson(res, 200, { ok: true });
        return true;
      }

      if (method === "PATCH" && pathname.startsWith("/api/agent/runs/") && pathname.endsWith("/permission")) {
        const runId = decodeURIComponent(pathname.slice("/api/agent/runs/".length, -"/permission".length));
        const { mode } = await readJsonBody(req);
        if (mode !== "ask" && mode !== "smart" && mode !== "full") {
          sendJson(res, 400, { error: "无效的权限模式。" });
          return true;
        }
        sendJson(res, 200, { applied: service.setRunPermissionMode(runId, mode) });
        return true;
      }

      if (method === "POST" && pathname.startsWith("/api/agent/runs/") && pathname.endsWith("/approve")) {
        const runId = decodeURIComponent(pathname.slice("/api/agent/runs/".length, -"/approve".length));
        const body = await readJsonBody(req);
        const approvalId = typeof body.approvalId === "string" ? body.approvalId : "";
        const resolved = service.resolveApproval(runId, approvalId, body.approved === true);
        sendJson(res, resolved ? 200 : 404, { resolved });
        return true;
      }

      if (method === "POST" && pathname.startsWith("/api/agent/runs/") && pathname.endsWith("/steer")) {
        const runId = decodeURIComponent(pathname.slice("/api/agent/runs/".length, -"/steer".length));
        const body = await readJsonBody(req);
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (!text) {
          sendJson(res, 400, { error: "缺少插话内容 text。" });
          return true;
        }
        const steered = await service.steerRun(runId, text);
        sendJson(res, steered ? 200 : 404, { steered });
        return true;
      }

      if (method === "POST" && pathname.startsWith("/api/agent/runs/") && pathname.endsWith("/abort")) {
        const runId = decodeURIComponent(pathname.slice("/api/agent/runs/".length, -"/abort".length));
        const aborted = service.abortRun(runId);
        sendJson(res, aborted ? 200 : 404, { aborted });
        return true;
      }

      if (method === "GET" && pathname === "/api/agent/trust") {
        const counts = await service.getSmartTrustCounts();
        sendJson(res, 200, { counts });
        return true;
      }

      if (method === "DELETE" && pathname === "/api/agent/trust") {
        await service.resetSmartTrust();
        sendJson(res, 200, { counts: {} });
        return true;
      }

      if (method === "POST" && pathname === "/api/agent/side-ask") {
        const body = await readJsonBody(req);
        const question = typeof body.question === "string" ? body.question.trim() : "";
        if (!question) {
          sendJson(res, 400, { error: "提问内容不能为空。" });
          return true;
        }
        const answer = await service.answerSideQuestion(
          question,
          typeof body.contextHint === "string" ? body.contextHint : "",
          typeof body.profileId === "string" ? body.profileId : undefined,
        );
        sendJson(res, 200, { answer });
        return true;
      }

      sendJson(res, 404, { error: "未找到 Agent 接口路由。" });
      return true;
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
      return true;
    }
  };
}
