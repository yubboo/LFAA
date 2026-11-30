// 文件活动截图夹具：通过 Playwright API 路由提供隔离的已保存会话，不读写负责人本机数据。
import type { Page } from "playwright-core";

const SESSION_ID = "ui-shot-file-activity";
const MESSAGE_ID = "message-file-activity";

/** 为文件活动截图提供一条编辑快照、读取结果与缺少快照的完成记录。 */
export async function installFileActivityShotFixture(page: Page, baseUrl: string): Promise<string> {
  const now = Date.now();
  const session = {
    id: SESSION_ID,
    title: "文件活动展开查看",
    projectId: null,
    sectionId: null,
    pinned: false,
    archived: false,
    messageCount: 2,
    createdAt: now - 10_000,
    updatedAt: now,
  };
  const detail = {
    ...session,
    messages: [
      {
        id: "user-file-activity",
        role: "user",
        content: "检查最近一次改动是否正确",
        createdAt: now - 5_000,
      },
      {
        id: MESSAGE_ID,
        role: "assistant",
        content: "已完成文件检查和一处小型修改。",
        status: "done",
        createdAt: now,
        steps: [
          {
            id: "step-edit",
            iteration: 1,
            phase: "act",
            status: "done",
            title: "编辑 HTTP 连接清理",
            toolName: "edit_file",
            toolTarget: "src/http-handler.ts",
            addedLines: 2,
            removedLines: 1,
            fileChange: {
              path: "src/http-handler.ts",
              operation: "edited",
              firstLine: 126,
              before: 'req.on("close", cleanup);',
              after: 'res.on("close", cleanup);',
              truncated: false,
            },
            timestamp: now - 2_000,
          },
          {
            id: "step-read-package",
            iteration: 1,
            phase: "act",
            status: "done",
            title: "读取 package.json",
            toolName: "read_file",
            toolTarget: "package.json",
            resultPreview: '{\n  "name": "sample-app",\n  "type": "module"\n}',
            timestamp: now - 1_800,
          },
          {
            id: "step-read-component",
            iteration: 1,
            phase: "act",
            status: "done",
            title: "读取 HelloWorld.tsx",
            toolName: "read_file",
            toolTarget: "src/HelloWorld.tsx",
            readRange: { startLine: 1, endLine: 3, totalLines: 3 },
            resultPreview: "export function HelloWorld() {\n  return <h1>Hello, world!</h1>;\n}",
            timestamp: now - 1_500,
          },
          {
            id: "step-delete",
            iteration: 1,
            phase: "act",
            status: "done",
            title: "删除 legacy.ts",
            toolName: "delete_file",
            toolTarget: "src/legacy.ts",
            timestamp: now - 1_000,
          },
        ],
      },
    ],
  };

  await page.addInitScript((sessionId: string) => {
    localStorage.setItem("lfaa:active-chat-session-id", sessionId);
  }, SESSION_ID);

  await page.route("**/api/chat/sessions**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET") return route.continue();
    if (url.pathname === "/api/chat/sessions") return route.fulfill({ json: { sessions: [session] } });
    if (url.pathname === "/api/chat/sessions/" + SESSION_ID) return route.fulfill({ json: { session: detail } });
    return route.continue();
  });

  await page.route("**/api/agent/sessions/" + SESSION_ID + "/file-activity**", (route) => {
    const stepId = new URL(route.request().url()).searchParams.get("stepId");
    const content = stepId === "step-edit"
      ? 'req.on("close", cleanup);\nres.on("close", cleanup);'
      : "export function HelloWorld() {\n  return <h1>Hello, world!</h1>;\n}";
    return route.fulfill({ json: { content, truncated: false } });
  });

  return baseUrl;
}
