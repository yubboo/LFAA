// 验收 Codex app-server 的会话续接、模型、审批和取消契约。
// 关联：codex-app-server-fixture.ts 与 cli-agents Host runner；运行环境：Node Host 测试。
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { CodexThreadStore } from "../src/cli-agents/codex-thread-store";
import { runCodexAppServerTurn } from "../src/cli-agents/codex-session-runner";
import { createInput, createSpawner, FakeAppServerProcess, getRequest, type JsonObject } from "./codex-app-server-fixture";

describe("Codex app-server runner", () => {
  it("persists and resumes a Codex thread while forwarding model, stream, and approvals", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-thread-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const threadPath = join(tempRoot, "codex-threads.json");
    const account = { id: "account-a", label: "工作号", homeDir: join(tempRoot, "codex-home"), createdAt: 1 };
    const events: unknown[] = [];
    const approvalCalls: unknown[] = [];
    const firstChild = new FakeAppServerProcess({ approvalMethod: "item/commandExecution/requestApproval" });
    const firstCalls: JsonObject[] = [];
    const first = await runCodexAppServerTurn(createInput("session-a", new AbortController().signal, events, async (request) => {
      approvalCalls.push(request);
      return true;
    }), {
      binaryPath: "codex.exe",
      cwd: "E:/lfaa",
      env: process.env,
      extraArgs: ["--model", "gpt-6-luna"],
      account,
      threadStore: new CodexThreadStore(threadPath),
      spawnProcess: createSpawner(firstChild, firstCalls),
    });

    assert.match(first.content, /Codex 测试完成/u);
    assert.match(first.model ?? "", /gpt-6-luna/u);
    const initialization = getRequest(firstChild, "initialize").params as JsonObject;
    assert.deepEqual(initialization.capabilities, {
      experimentalApi: true,
      requestAttestation: false,
      requiredHumanApproval: true,
    });
    assert.equal((getRequest(firstChild, "thread/start").params as JsonObject).model, "gpt-6-luna");
    assert.equal((getRequest(firstChild, "thread/start").params as JsonObject).sandbox, "workspace-write");
    assert.equal((getRequest(firstChild, "thread/start").params as JsonObject).ephemeral, false);
    assert.equal((getRequest(firstChild, "thread/start").params as JsonObject).allowProviderModelFallback, false);
    assert.equal((getRequest(firstChild, "turn/start").params as JsonObject).effort, "high");
    assert.equal((getRequest(firstChild, "turn/start").params as JsonObject).model, "gpt-6-luna");
    const turnInput = (getRequest(firstChild, "turn/start").params as JsonObject).input as JsonObject[];
    assert.deepEqual(turnInput[0]?.text_elements, []);
    assert.equal(firstCalls[0]?.args instanceof Array && firstCalls[0].args.includes("exec"), false);
    assert.equal(firstChild.received.some((message) => message.id === 70 && (message.result as JsonObject | undefined)?.decision === "accept"), true);
    assert.equal((approvalCalls[0] as { permissionLevel?: string }).permissionLevel, "exec");
    assert.ok(events.some((event) => (event as { type?: string }).type === "delta"));
    assert.ok(events.some((event) => (event as { type?: string }).type === "step_update"));

    const secondChild = new FakeAppServerProcess({ threadId: "codex-thread-1" });
    const secondEvents: unknown[] = [];
    const second = await runCodexAppServerTurn(createInput("session-a", new AbortController().signal, secondEvents, async () => false), {
      binaryPath: "codex.exe",
      cwd: "E:/lfaa",
      env: process.env,
      extraArgs: [],
      account,
      threadStore: new CodexThreadStore(threadPath),
      spawnProcess: createSpawner(secondChild, []),
    });
    assert.equal(second.model, "Codex · gpt-6-luna (工作号)");
    assert.equal(secondChild.received.some((message) => message.method === "turn/start"), true);
    assert.equal(secondChild.received.some((message) => message.method === "thread/start"), false);
    assert.equal((getRequest(secondChild, "thread/resume").params as JsonObject).threadId, "codex-thread-1");
  });

  it("waits for file-change approval and sends decline without approving automatically", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-approval-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const child = new FakeAppServerProcess({ approvalMethod: "item/fileChange/requestApproval" });
    const approvals: unknown[] = [];
    await runCodexAppServerTurn(createInput("session-b", new AbortController().signal, [], async (request) => {
      approvals.push(request);
      return false;
    }), {
      binaryPath: "codex.exe",
      cwd: "E:/lfaa",
      env: process.env,
      extraArgs: [],
      account: null,
      threadStore: new CodexThreadStore(join(tempRoot, "threads.json")),
      spawnProcess: createSpawner(child, []),
    });

    const approval = approvals[0] as { permissionLevel?: string; toolName?: string };
    assert.equal(approval.permissionLevel, "write");
    assert.equal(approval.toolName, "Codex CLI 文件修改");
    assert.equal(child.received.some((message) => message.id === 70 && (message.result as JsonObject | undefined)?.decision === "decline"), true);
  });

  it("cancels a stale approval when the LFAA permission mode changes", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-approval-mode-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const child = new FakeAppServerProcess({ approvalMethod: "item/commandExecution/requestApproval" });
    await runCodexAppServerTurn(createInput("session-mode-change", new AbortController().signal, [], async () => "mode_changed"), {
      binaryPath: "codex.exe",
      cwd: "E:/lfaa",
      env: process.env,
      extraArgs: [],
      account: null,
      threadStore: new CodexThreadStore(join(tempRoot, "threads.json")),
      spawnProcess: createSpawner(child, []),
    });
    assert.equal(child.received.some((message) => message.id === 70 && (message.result as JsonObject | undefined)?.decision === "cancel"), true);
  });

  it("rejects a model mismatch and does not persist the unexpected thread", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-model-mismatch-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const store = new CodexThreadStore(join(tempRoot, "threads.json"));
    const child = new FakeAppServerProcess({ actualModel: "gpt-6.1-codex" });
    await assert.rejects(() => runCodexAppServerTurn(createInput("session-mismatch", new AbortController().signal, [], async () => false), {
      binaryPath: "codex.exe",
      cwd: "E:/lfaa",
      env: process.env,
      extraArgs: ["--model", "gpt-6-luna"],
      account: null,
      threadStore: store,
      spawnProcess: createSpawner(child, []),
    }), /与请求模型 gpt-6-luna 不一致/u);
    assert.equal(await store.get("session-mismatch", null, "E:/lfaa"), null);
  });

  it("interrupts the active Codex turn when the LFAA run is aborted", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-abort-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const controller = new AbortController();
    const child = new FakeAppServerProcess({ waitForInterrupt: true });
    const run = runCodexAppServerTurn(createInput("session-c", controller.signal, [], async () => false), {
      binaryPath: "codex.exe",
      cwd: "E:/lfaa",
      env: process.env,
      extraArgs: [],
      account: null,
      threadStore: new CodexThreadStore(join(tempRoot, "threads.json")),
      spawnProcess: createSpawner(child, []),
    });
    await child.turnStarted;
    controller.abort();
    const result = await run;
    assert.equal(child.received.some((message) => message.method === "turn/interrupt"), true);
    assert.match(result.content, /已停止生成/u);
  });

  it("keeps mappings separate for different CLI accounts", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-thread-keys-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const store = new CodexThreadStore(join(tempRoot, "threads.json"));
    await store.set("same-session", "account-a", "E:\\Work\\LFAA", "thread-a");
    await store.set("same-session", "account-b", "E:\\Work\\LFAA", "thread-b");
    await store.set("same-session", "account-a", "E:/OtherProject", "thread-c");
    const restarted = new CodexThreadStore(join(tempRoot, "threads.json"));
    assert.equal(await restarted.get("same-session", "account-a", "e:/work/lfaa/"), "thread-a");
    assert.equal(await restarted.get("same-session", "account-b", "E:/Work/LFAA"), "thread-b");
    assert.equal(await restarted.get("same-session", "account-a", "E:/OtherProject"), "thread-c");
    assert.equal(await restarted.get("same-session", null, "E:/Work/LFAA"), null);
  });

  it("fails clearly when the persisted mapping is corrupt or uses an unsupported version", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-thread-invalid-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const path = join(tempRoot, "threads.json");
    const store = new CodexThreadStore(path);
    assert.equal(await store.get("missing-session", null, "E:/lfaa"), null);
    await writeFile(path, "{ invalid", "utf8");
    await assert.rejects(() => store.get("session", null, "E:/lfaa"), /映射文件损坏/u);
    await writeFile(path, JSON.stringify({ version: 2, threads: {} }), "utf8");
    await assert.rejects(() => store.get("session", null, "E:/lfaa"), /版本不受支持/u);
  });

  it("rejects unknown app-server requests instead of granting them", async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), "lfaa-codex-request-"));
    t.after(() => rm(tempRoot, { recursive: true, force: true }));
    const child = new FakeAppServerProcess({ serverRequestMethod: "item/unknown/requestApproval" });
    await runCodexAppServerTurn(createInput("session-d", new AbortController().signal, [], async () => {
      assert.fail("未知审批不能进入 LFAA 的 approve 回调");
    }), {
      binaryPath: "codex.exe",
      cwd: "E:/lfaa",
      env: process.env,
      extraArgs: [],
      account: null,
      threadStore: new CodexThreadStore(join(tempRoot, "threads.json")),
      spawnProcess: createSpawner(child, []),
    });
    const rejected = child.received.find((message) => message.id === 70);
    assert.equal((rejected?.error as JsonObject | undefined)?.code, -32601);
  });
});
