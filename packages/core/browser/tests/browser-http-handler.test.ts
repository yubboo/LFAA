// 验证内置浏览器 SSE 连接仅在响应流断开时清理订阅。
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import test from "node:test";
import type { BrowserService } from "../src/index";
import { createBrowserHttpHandler } from "../src/http-handler";

test("SSE 请求完成后保留订阅，并在响应关闭时清理", async () => {
  let cleanupCount = 0;
  const service = {
    subscribeStream: () => () => {
      cleanupCount += 1;
    },
  } as unknown as BrowserService;
  const req = Object.assign(new EventEmitter(), {
    method: "GET",
    url: "/api/browser/stream?sessionId=sse-test",
  }) as unknown as IncomingMessage;
  const res = Object.assign(new EventEmitter(), {
    statusCode: 0,
    writableEnded: false,
    setHeader: () => undefined,
    flushHeaders: () => undefined,
    write: () => true,
  }) as unknown as ServerResponse;

  const handled = await createBrowserHttpHandler(service)(req, res);

  assert.equal(handled, true);
  req.emit("close");
  assert.equal(cleanupCount, 0);
  res.emit("close");
  assert.equal(cleanupCount, 1);
});
