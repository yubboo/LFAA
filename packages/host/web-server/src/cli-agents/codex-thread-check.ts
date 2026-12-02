// 只读核验 Codex provider 线程仍可访问，避免对过期映射提供错误的 CLI 续接入口。
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { CodexAppServerClient } from "./codex-app-server-client";
import { asObject, asString, parseCodexArgs } from "./codex-app-server-events";
import { splitExtraArgs } from "./runner";
import { terminalInvocation } from "./terminal-handler";

/** 使用相同账户、cwd 与 app-server 配置读取线程元数据，不启动模型回合。 */
export async function checkCodexThread(options: {
  binaryPath: string;
  cwd: string;
  envOverlay: Record<string, string>;
  extraArgs: string;
  threadId: string;
}): Promise<boolean> {
  const args = ["app-server", "--listen", "stdio://", ...parseCodexArgs(splitExtraArgs(options.extraArgs)).appServerArgs];
  const invocation = terminalInvocation(options.binaryPath, args);
  const child = spawn(invocation.command, invocation.args, {
    cwd: options.cwd,
    env: { ...process.env, ...options.envOverlay },
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  const client = new CodexAppServerClient(child, 8_000);
  try {
    await client.initialize();
    const response = asObject(await client.request("thread/read", { threadId: options.threadId, includeTurns: false }));
    const thread = asObject(response.thread);
    const threadCwd = asString(thread.cwd);
    const normalize = (path: string) => process.platform === "win32" ? resolve(path).toLowerCase() : resolve(path);
    return asString(thread.id) === options.threadId && Boolean(threadCwd)
      && normalize(threadCwd!) === normalize(options.cwd)
      && thread.ephemeral !== true && asString(asObject(thread.status).type) !== "systemError";
  } catch {
    return false;
  } finally {
    await client.shutdown(500);
  }
}
