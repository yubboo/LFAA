// 验证工作树中的文件活动预览通过会话级授权根读取，而不是误用项目主目录。
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { AgentService } from "../src/index";
import { createAgentHttpHandler } from "../src/http-handler";
import { readActivitySource } from "../src/run/activity-file";

function fakeRequest(url: string): IncomingMessage {
  return { url, method: "GET" } as unknown as IncomingMessage;
}

function fakeResponse() {
  let statusCode = 200;
  let body = "";
  const res = {
    setHeader() {},
    end(chunk?: string | Uint8Array) {
      body = typeof chunk === "string" ? chunk : chunk ? Buffer.from(chunk).toString("utf8") : "";
    },
    get statusCode() { return statusCode; },
    set statusCode(value: number) { statusCode = value; },
  } as unknown as ServerResponse;
  return { res, status: () => statusCode, text: () => body };
}

test("工作树文件活动预览使用会话授权根，而非项目主目录", async () => {
  const base = await mkdtemp(join(tmpdir(), "lfaa-file-activity-roots-"));
  const projectRoot = join(base, "project");
  const worktreeRoot = join(base, "worktree");
  const outsideRoot = join(base, "outside");
  const filePath = join(worktreeRoot, "src", "app.ts");
  const outsidePath = join(outsideRoot, "secret.ts");
  let previewTarget = filePath;
  await mkdir(projectRoot, { recursive: true });
  await mkdir(join(worktreeRoot, "src"), { recursive: true });
  await mkdir(outsideRoot, { recursive: true });
  await writeFile(filePath, "export const value = 42;\n", "utf8");
  await writeFile(outsidePath, "export const secret = true;\n", "utf8");

  try {
    const service = {
      readFileActivity: async (
        _sessionId: string,
        _messageId: string,
        _stepId: string,
        resolveRoots: (projectId: string | null) => Promise<string[]>,
      ) => readActivitySource({ path: previewTarget, resolvedPath: previewTarget }, await resolveRoots("project-1")),
    } as unknown as AgentService;
    const sessionRootsOptions = {
      resolveWorkspaceRoots: async () => [projectRoot],
      resolveSessionWorkspaceRoots: async (sessionId: string) => {
        assert.equal(sessionId, "session-worktree");
        return [worktreeRoot];
      },
    };
    const handler = createAgentHttpHandler(service, sessionRootsOptions);
    const response = fakeResponse();
    const handled = await handler(
      fakeRequest("/api/agent/sessions/session-worktree/file-activity?messageId=message-1&stepId=step-1"),
      response.res,
    );

    assert.equal(handled, true);
    assert.equal(response.status(), 200, response.text());
    assert.deepEqual(JSON.parse(response.text()), { content: "export const value = 42;\n", truncated: false });

    previewTarget = outsidePath;
    const blockedResponse = fakeResponse();
    await handler(
      fakeRequest("/api/agent/sessions/session-worktree/file-activity?messageId=message-1&stepId=step-1"),
      blockedResponse.res,
    );
    assert.equal(blockedResponse.status(), 400);
    assert.match(JSON.parse(blockedResponse.text()).error, /路径越界拦截/u);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
