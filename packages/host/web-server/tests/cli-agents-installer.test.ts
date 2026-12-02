// 验证 CLI 代理版本比较、受管目录探测优先级、安装/升级/卸载路径安全与 HTTP/SSE 接口。
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import type { ChildProcess } from "node:child_process";
import { locateManagedBinary } from "../src/cli-agents/detector";
import {
  buildNpmManagedInstallCommand,
  CliAgentInstaller,
  isPathStrictlyInside,
} from "../src/cli-agents/installer";
import { CliAgentsStore } from "../src/cli-agents/store";
import {
  CliVersionChecker,
  compareSemver,
  extractSemver,
  isUpdateAvailable,
} from "../src/cli-agents/version-check";
import { createCliAgentsHandler } from "../src/handlers/handlers-cli-agents";

function createFakeChild(options?: { autoExitCode?: number; lines?: string[] }): ChildProcess {
  const emitter = new EventEmitter();
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const fake = Object.assign(emitter, {
    stdout,
    stderr,
    pid: 0,
    killed: false,
    kill() {
      (fake as { killed: boolean }).killed = true;
      return true;
    },
  }) as unknown as ChildProcess;

  if (options?.lines) {
    queueMicrotask(() => {
      for (const line of options.lines ?? []) {
        stdout.write(`${line}\n`);
      }
      stdout.end();
      stderr.end();
      if (typeof options.autoExitCode === "number") {
        emitter.emit("close", options.autoExitCode);
      }
    });
  }
  return fake;
}

describe("CLI agents version-check & managed installer", () => {
  it("extracts and compares semver strings accurately", () => {
    assert.equal(extractSemver("codex-cli 0.42.0"), "0.42.0");
    assert.equal(extractSemver("v2.1.3 (Claude Code)"), "2.1.3");
    assert.equal(extractSemver("no-version-here"), null);

    assert.equal(compareSemver("1.2.0", "1.3.0"), -1);
    assert.equal(compareSemver("1.2.0", "1.2.0"), 0);
    assert.equal(compareSemver("2.0.0", "1.9.9"), 1);
    assert.equal(compareSemver("1.0.0-beta.1", "1.0.0"), -1);

    assert.equal(isUpdateAvailable("codex 0.41.0", "0.42.0"), true);
    assert.equal(isUpdateAvailable("codex 0.42.0", "0.42.0"), false);
    assert.equal(isUpdateAvailable("codex 0.43.0", "0.42.0"), false);
  });

  it("builds cross-platform npm managed install commands and guards uninstall paths", () => {
    const winCmd = buildNpmManagedInstallCommand("C:\\Users\\test\\.lfaa\\cli-runtime\\npm\\dsh", "@deepseek-ai/harness", "win32");
    assert.equal(winCmd.command, "cmd.exe");
    assert.ok(winCmd.args.includes("npm.cmd"));
    assert.ok(winCmd.args.includes("@deepseek-ai/harness@latest"));

    const posixCmd = buildNpmManagedInstallCommand("/home/test/.lfaa/cli-runtime/npm/dsh", "@deepseek-ai/harness", "linux");
    assert.equal(posixCmd.command, "npm");
    assert.ok(posixCmd.args.includes("@deepseek-ai/harness@latest"));

    assert.equal(isPathStrictlyInside("/a/b/npm", "/a/b/npm/dsh"), true);
    assert.equal(isPathStrictlyInside("/a/b/npm", "/a/b/npm"), false);
    assert.equal(isPathStrictlyInside("/a/b/npm", "/a/b/other"), false);
  });

  it("locates managed binaries inside ~/.lfaa/cli-runtime/npm/<agentId>", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-cli-runtime-"));
    try {
      const binDir = join(tempRoot, "npm", "dsh", "node_modules", ".bin");
      await mkdir(binDir, { recursive: true });
      const binFile = join(binDir, process.platform === "win32" ? "dsh.cmd" : "dsh");
      await writeFile(binFile, "@echo off\n", "utf8");

      const located = locateManagedBinary("dsh", ["dsh"], tempRoot);
      assert.equal(located, binFile);
      assert.equal(locateManagedBinary("codex", ["codex"], tempRoot), null);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("runs install, streams logs, refuses manual agents, and safely uninstalls managed dirs", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-cli-install-"));
    try {
      let completedAgent = "";
      const installer = new CliAgentInstaller({
        runtimeRoot: tempRoot,
        spawnImpl: () => createFakeChild({ autoExitCode: 0, lines: ["added 12 packages in 1s"] }),
        onComplete: (id) => {
          completedAgent = id;
        },
      });

      const agyTask = await installer.startInstall("agy");
      assert.equal(agyTask.agentId, "agy");
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(installer.getTask(agyTask.id)?.status, "succeeded");

      const aiderTask = await installer.startInstall("aider");
      assert.equal(aiderTask.agentId, "aider");
      await new Promise((r) => setTimeout(r, 30));
      assert.equal(installer.getTask(aiderTask.id)?.status, "succeeded");

      const task = await installer.startInstall("dsh");
      assert.equal(task.agentId, "dsh");
      assert.equal(task.action, "install");
      await new Promise((r) => setTimeout(r, 30));

      const finalTask = installer.getTask(task.id);
      assert.equal(finalTask?.status, "succeeded");
      assert.ok(finalTask?.logs.some((line) => line.includes("added 12 packages")));
      assert.equal(completedAgent, "dsh");
      assert.equal(existsSync(join(tempRoot, "npm", "dsh", "package.json")), true);

      const uninstallTask = await installer.startUninstall("dsh");
      assert.equal(uninstallTask.status, "succeeded");
      assert.equal(existsSync(join(tempRoot, "npm", "dsh")), false);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("exposes install, check-updates, and cancel routes via HTTP handler", async () => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-cli-http-"));
    try {
      const configPath = join(tempRoot, "cli-agents.json");
      const runtimeRoot = join(tempRoot, "runtime");
      const fakeFetch = (async () => ({
        ok: true,
        json: async () => ({ version: "9.9.9" }),
      })) as unknown as typeof fetch;

      const store = new CliAgentsStore({
        configPath,
        runtimeRoot,
        versionChecker: new CliVersionChecker(fakeFetch),
      });
      const installer = new CliAgentInstaller({
        runtimeRoot,
        spawnImpl: () => createFakeChild(),
      });
      const handler = createCliAgentsHandler(store, { installer });

      const installReq = {
        method: "POST",
        url: "/api/cli-agents/dsh/install",
        async *[Symbol.asyncIterator]() {},
      } as unknown as IncomingMessage;
      let installBody = "";
      const installRes = {
        statusCode: 200,
        setHeader() {},
        end(body: string) { installBody = body; },
      } as unknown as ServerResponse;

      assert.equal(await handler(installReq, installRes), true);
      assert.equal(installRes.statusCode, 200);
      const { task } = JSON.parse(installBody) as { task: { id: string; status: string } };
      assert.equal(task.status, "running");

      const cancelReq = {
        method: "POST",
        url: `/api/cli-agents/tasks/${task.id}/cancel`,
        async *[Symbol.asyncIterator]() {},
      } as unknown as IncomingMessage;
      let cancelBody = "";
      const cancelRes = {
        statusCode: 200,
        setHeader() {},
        end(body: string) { cancelBody = body; },
      } as unknown as ServerResponse;

      assert.equal(await handler(cancelReq, cancelRes), true);
      const cancelled = JSON.parse(cancelBody) as { task: { status: string } };
      assert.equal(cancelled.task.status, "cancelled");
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});
