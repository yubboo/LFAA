// 验证 Windows 启动器会保留提交门禁失败码，且失败后不产生提交或远端推送。
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import test from "node:test";

const ROOT = resolve(import.meta.dirname, "..");

/** 在临时仓库执行 Git 命令，命令失败时直接给出完整输出。 */
function runGit(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  assert.equal(result.status, 0, `${args.join(" ")} failed:\n${result.stdout}${result.stderr}`);
  return `${result.stdout}${result.stderr}`.trim();
}

test("lfaa.bat 保留提交钩子失败码且不创建提交或推送", { skip: process.platform !== "win32" }, () => {
  const tempRoot = resolve(tmpdir());
  const fixture = mkdtempSync(join(tempRoot, "lfaa-launcher-"));
  const repo = join(fixture, "repo");
  const remote = join(fixture, "remote.git");

  try {
    mkdirSync(join(repo, "scripts"), { recursive: true });
    copyFileSync(join(ROOT, "lfaa.bat"), join(repo, "lfaa.bat"));
    const sourceScript = readFileSync(join(ROOT, "scripts", "lfaa.ps1"), "utf8");
    const isolatedScript = sourceScript.replace(
      '"https://github.com/yubboo/LFAA.git"',
      `"${remote.replaceAll("\\", "/")}"`,
    );
    assert.notEqual(isolatedScript, sourceScript, "test copy must point to a local-only remote");
    writeFileSync(join(repo, "scripts", "lfaa.ps1"), isolatedScript, "utf8");
    writeFileSync(join(repo, "package.json"), '{"name":"lfaa-launcher-fixture","private":true}\n', "utf8");
    writeFileSync(join(repo, "README.md"), "initial\n", "utf8");

    runGit(repo, ["init", "-b", "main"]);
    runGit(repo, ["config", "user.name", "LFAA Launcher Test"]);
    runGit(repo, ["config", "user.email", "launcher-test@example.invalid"]);
    runGit(repo, ["add", "README.md", "package.json"]);
    runGit(repo, ["commit", "-m", "fixture baseline"]);
    const baseline = runGit(repo, ["rev-parse", "HEAD"]);

    const help = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", "lfaa.bat --help"], {
      cwd: repo,
      encoding: "utf8",
      timeout: 30_000,
      windowsHide: true,
    });
    assert.equal(help.status, 0, `${help.stdout}${help.stderr}`);
    assert.match(`${help.stdout}${help.stderr}`, /LFAA 启动器/u);

    const invalid = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", "lfaa.bat --invalid"], {
      cwd: repo,
      encoding: "utf8",
      input: "",
      timeout: 30_000,
      windowsHide: true,
    });
    assert.equal(invalid.status, 1, `${invalid.stdout}${invalid.stderr}`);

    runGit(fixture, ["init", "--bare", remote]);
    runGit(repo, ["remote", "add", "origin", remote]);
    runGit(repo, ["push", "-u", "origin", "main"]);
    writeFileSync(join(repo, "README.md"), "change rejected by hook\n", "utf8");

    const hookPath = join(repo, ".git", "hooks", "pre-commit");
    writeFileSync(
      hookPath,
      "#!/bin/sh\necho SIMULATED_FULL_REPO_GATE_FAILURE\necho 'file-size: fixture violation'\nexit 1\n",
      "utf8",
    );
    chmodSync(hookPath, 0o755);

    const env = { ...process.env };
    delete env.GIT_DIR;
    delete env.GIT_WORK_TREE;
    delete env.GIT_INDEX_FILE;
    const launcher = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", "lfaa.bat 4"], {
      cwd: repo,
      encoding: "utf8",
      env,
      input: "launcher regression\r\n",
      timeout: 30_000,
      windowsHide: true,
    });
    const output = `${launcher.stdout}${launcher.stderr}`;

    assert.equal(launcher.error, undefined, launcher.error?.message);
    assert.equal(launcher.status, 1, output);
    assert.match(output, /SIMULATED_FULL_REPO_GATE_FAILURE/u);
    assert.match(output, /全仓/u);
    assert.equal(runGit(repo, ["rev-parse", "HEAD"]), baseline, "rejected commit must not move HEAD");
    assert.notEqual(spawnSync("git", ["diff", "--cached", "--quiet"], { cwd: repo }).status, 0, "failed commit should preserve staged work");
    assert.equal(runGit(remote, ["rev-parse", "refs/heads/main"]), baseline, "rejected commit must not push");

    rmSync(hookPath, { force: true });
    const successfulRun = spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", "lfaa.bat 4"], {
      cwd: repo,
      encoding: "utf8",
      env,
      input: "launcher success\r\n",
      timeout: 30_000,
      windowsHide: true,
    });
    const successOutput = `${successfulRun.stdout}${successfulRun.stderr}`;
    assert.equal(successfulRun.error, undefined, successfulRun.error?.message);
    assert.equal(successfulRun.status, 0, successOutput);
    assert.match(successOutput, /推送成功/u);
    const committedHead = runGit(repo, ["rev-parse", "HEAD"]);
    assert.notEqual(committedHead, baseline, "successful menu action should create a commit");
    assert.equal(runGit(remote, ["rev-parse", "refs/heads/main"]), committedHead, "successful menu action should push to its local remote");
  } finally {
    const resolvedFixture = resolve(fixture);
    assert.ok(resolvedFixture.startsWith(`${tempRoot}${sep}`), `refusing to clean outside temp directory: ${resolvedFixture}`);
    rmSync(fixture, { recursive: true, force: true });
  }
});
