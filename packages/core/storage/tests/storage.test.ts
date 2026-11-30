// 验证资料库资产的保存、列出、读取与删除。
import assert from "node:assert/strict";
import { createCipheriv } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AssetLibraryStore, readEncryptedJson, VAULT_DIRS, writeEncryptedJson } from "../src";

test("资产可保存、列出、读取并删除", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-storage-"));
  try {
    const store = new AssetLibraryStore(root);
    const saved = await store.save({
      category: "artifact",
      title: "验收报告",
      fileName: "report.txt",
      content: "hello storage",
      tags: ["验收"],
    });
    assert.ok(saved.relativePath.startsWith(VAULT_DIRS.artifacts));
    const list = await store.list({});
    assert.equal(list[0]?.id, saved.id);
    const read = await store.readContent(saved.id);
    assert.equal(read?.isText, true);
    assert.equal(read?.content, "hello storage");
    assert.equal(await store.remove(saved.id), true);
    assert.equal((await store.list({})).length, 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("加密 JSON 保留 version/data 格式并在文件缺失时返回 undefined", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-encrypted-json-"));
  const file = path.join(root, "nested", "config.json");
  const value = { service: { token: "fixture-secret", enabled: true } };
  try {
    assert.equal(await readEncryptedJson(file, "Invalid test configuration."), undefined);
    await writeEncryptedJson(file, value);

    const envelope = JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>;
    assert.equal(envelope.version, 1);
    assert.equal(typeof envelope.data, "string");
    assert.doesNotMatch(await fs.readFile(file, "utf8"), /fixture-secret/u);
    assert.equal((await fs.readFile(file + ".key")).byteLength, 32);
    assert.deepEqual(await readEncryptedJson(file, "Invalid test configuration."), value);
    if (process.platform !== "win32") {
      assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
      assert.equal((await fs.stat(file + ".key")).mode & 0o777, 0o600);
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("加密 JSON 拒绝不兼容的外层格式", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-encrypted-json-invalid-"));
  const file = path.join(root, "config.json");
  try {
    await fs.writeFile(file, JSON.stringify({ version: 2, data: "ignored" }));
    await assert.rejects(() => readEncryptedJson(file, "Invalid test configuration."), /Invalid test configuration/u);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test("加密 JSON 可读取旧版 AES-GCM 文件", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lfaa-encrypted-json-legacy-"));
  const file = path.join(root, "config.json");
  const key = Buffer.alloc(32, 4);
  const nonce = Buffer.alloc(12, 9);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify({ token: "legacy-secret" }), "utf8"), cipher.final()]);
  const data = Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString("base64");
  try {
    await fs.writeFile(file + ".key", key, { mode: 0o600 });
    await fs.writeFile(file, JSON.stringify({ version: 1, data }) + "\n");
    assert.deepEqual(await readEncryptedJson(file, "Invalid test configuration."), { token: "legacy-secret" });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
