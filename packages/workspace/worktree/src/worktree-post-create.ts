// 工作树创建后的可选步骤：Git 部分检出（sparse-checkout cone）与本地设置脚本执行。
// 关联：packages/workspace/worktree/src/worktree-service.ts；运行环境：Node Host。
import { spawn } from "node:child_process";
import { hardenedGitArgs, runGit } from "./git-command";

const SETUP_TIMEOUT_MS = 5 * 60_000;

/** 清洗并校验部分检出目录列表，拒绝目录穿越与选项注入。 */
export function normalizeSparsePaths(raw?: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().replace(/\\/gu, "/").replace(/^\/+|\/+$/gu, "");
    if (!trimmed || trimmed.startsWith("-") || trimmed.includes("..")) continue;
    if (!cleaned.includes(trimmed)) cleaned.push(trimmed);
  }
  return cleaned;
}

/** 在 --no-checkout 创建的工作树上初始化 cone 模式 sparse-checkout 并检出目标路径。 */
export async function applySparseCheckout(
  worktreePath: string,
  sparsePaths: readonly string[],
  filterKeys: readonly string[],
): Promise<void> {
  await runGit(worktreePath, hardenedGitArgs(["sparse-checkout", "init", "--cone"], filterKeys), { timeoutMs: 30_000 });
  await runGit(worktreePath, hardenedGitArgs(["sparse-checkout", "set", "--", ...sparsePaths], filterKeys), { timeoutMs: 30_000 });
  await runGit(worktreePath, hardenedGitArgs(["checkout"], filterKeys), { timeoutMs: 60_000 });
}

/** 在新建工作树目录中运行本地设置命令；waitForSetup 为 false 时后台异步执行不阻塞返回。 */
export function runWorktreeSetupCommand(
  worktreePath: string,
  command: string,
  waitForSetup: boolean,
): Promise<void> {
  const trimmed = command.trim();
  if (!trimmed) return Promise.resolve();
  const isWin = process.platform === "win32";
  const program = isWin ? "cmd.exe" : "/bin/sh";
  const args = isWin ? ["/d", "/s", "/c", trimmed] : ["-lc", trimmed];

  if (!waitForSetup) {
    try {
      const child = spawn(program, args, {
        cwd: worktreePath,
        detached: true,
        windowsHide: true,
        stdio: "ignore",
      });
      child.unref();
    } catch {
      // 后台设置脚本启动失败不阻断工作树创建
    }
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let stderr = "";
    const child = spawn(program, args, {
      cwd: worktreePath,
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    const timer = setTimeout(() => {
      try { child.kill(); } catch { /* ignore */ }
      reject(new Error("设置脚本执行超时（超过 5 分钟）。"));
    }, SETUP_TIMEOUT_MS);
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-600);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`无法运行设置脚本：${err.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`设置脚本执行失败（退出码 ${String(code)}）${stderr.trim() ? `：${stderr.trim()}` : ""}`));
    });
  });
}
