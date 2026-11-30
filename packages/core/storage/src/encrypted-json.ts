// 为 Host 配置提供 AES-256-GCM JSON 加密、私有密钥创建与原子文件替换。
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { link, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const WINDOWS_RENAME_ERRORS = new Set(["EACCES", "EBUSY", "EPERM"]);

function hasCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function record(value: unknown, invalidMessage: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(invalidMessage);
  return value as Record<string, unknown>;
}

/** 通过同目录临时密钥与硬链接处理并发首次启动，只让一个密钥成为正式文件。 */
async function readOrCreateKey(file: string): Promise<Buffer> {
  const keyFile = file + ".key";
  try {
    return await readFile(keyFile);
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error;
  }

  const temporary = keyFile + "." + randomUUID();
  await writeFile(temporary, randomBytes(32), { mode: 0o600, flag: "wx" });
  try {
    await link(temporary, keyFile);
  } catch (error) {
    if (!hasCode(error, "EEXIST")) throw error;
  } finally {
    await rm(temporary, { force: true });
  }
  return readFile(keyFile);
}

/**
 * 参考 DSH atomic-write 0.2.3-alpha.2（commit 4b399c3）：适配 Windows 有界重试，不引入跨进程锁。
 */
async function renameWithRetry(temporary: string, file: string): Promise<void> {
  let delay = 20;
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(temporary, file);
      return;
    } catch (error) {
      if (process.platform !== "win32" || !WINDOWS_RENAME_ERRORS.has((error as NodeJS.ErrnoException).code ?? "") || attempt >= 8) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay = Math.min(delay * 2, 200);
    }
  }
}

/** 与目标同目录独占创建临时文件，权限随新 inode 一起生效，再以 rename 提交。 */
async function writeFileAtomic(file: string, content: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = file + "." + randomUUID();
  try {
    await writeFile(temporary, content, { mode: 0o600, flag: "wx" });
    await renameWithRetry(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** 读取现有加密 JSON；文件尚不存在时返回 undefined，便于沿用调用方的空值策略。 */
export async function readEncryptedJson(file: string, invalidMessage: string): Promise<unknown | undefined> {
  let data: Buffer;
  try {
    data = await readFile(file);
  } catch (error) {
    if (hasCode(error, "ENOENT")) return undefined;
    throw error;
  }

  const envelope = record(JSON.parse(data.toString("utf8")), invalidMessage);
  if (envelope.version !== 1 || typeof envelope.data !== "string") throw new Error(invalidMessage);
  const encrypted = Buffer.from(envelope.data, "base64");
  const key = await readFile(file + ".key");
  const decipher = createDecipheriv("aes-256-gcm", key, encrypted.subarray(0, 12));
  decipher.setAuthTag(encrypted.subarray(12, 28));
  const plain = Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]);
  return JSON.parse(plain.toString("utf8")) as unknown;
}

/** 按既有 version/data 格式加密 JSON，并用同目录替换保证读者只看到完整文件。 */
export async function writeEncryptedJson(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const key = await readOrCreateKey(file);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const plaintext = JSON.stringify(value);
  if (plaintext === undefined) throw new TypeError("Encrypted JSON value is not serializable.");
  const bytes = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const data = Buffer.concat([nonce, cipher.getAuthTag(), bytes]).toString("base64");
  await writeFileAtomic(file, JSON.stringify({ version: 1, data }) + "\n");
}
