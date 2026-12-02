// Antigravity（agy）本机多 Google 账户凭据快照仓库：读写 Windows 凭据管理器（gemini:antigravity）或降级文件，支持一键保存与切号。
// 关联：packages/host/web-server/src/cli-agents/login-manager.ts、handlers-cli-agents.ts；运行环境：Node Host。
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const WINDOWS_CRED_TARGET = "gemini:antigravity";
const WINDOWS_CRED_USER = "antigravity";

export interface AntigravityAccountSnapshotView {
  id: string;
  label: string;
  savedAt: number;
  isCurrent: boolean;
}

export interface AntigravityVaultOverview {
  currentDetected: boolean;
  currentSaved: boolean;
  snapshots: AntigravityAccountSnapshotView[];
}

interface StoredVaultEntry {
  id: string;
  label: string;
  fingerprint: string;
  rawBase64: string;
  savedAt: number;
}

interface StoredVaultFile {
  version: 1;
  entries: StoredVaultEntry[];
}

const WIN_CRED_CS = `
using System;
using System.Runtime.InteropServices;
public static class LfaaWinCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public uint Flags;
    public uint Type;
    public string TargetName;
    public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize;
    public IntPtr CredentialBlob;
    public uint Persist;
    public uint AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool CredReadW(string target, uint type, uint flags, out IntPtr credPtr);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool CredWriteW(ref CREDENTIAL cred, uint flags);
  [DllImport("advapi32.dll", SetLastError = true)]
  public static extern void CredFree(IntPtr buffer);
  public static string ReadBase64(string target) {
    IntPtr ptr;
    if (!CredReadW(target, 1, 0, out ptr)) return "";
    try {
      var cred = Marshal.PtrToStructure<CREDENTIAL>(ptr);
      if (cred.CredentialBlobSize == 0 || cred.CredentialBlob == IntPtr.Zero) return "";
      var bytes = new byte[cred.CredentialBlobSize];
      Marshal.Copy(cred.CredentialBlob, bytes, 0, (int)cred.CredentialBlobSize);
      return Convert.ToBase64String(bytes);
    } finally {
      CredFree(ptr);
    }
  }
  public static bool WriteBase64(string target, string user, string b64) {
    var bytes = Convert.FromBase64String(b64);
    var blob = Marshal.AllocHGlobal(bytes.Length);
    try {
      Marshal.Copy(bytes, 0, blob, bytes.Length);
      var cred = new CREDENTIAL {
        Type = 1,
        TargetName = target,
        UserName = user,
        CredentialBlobSize = (uint)bytes.Length,
        CredentialBlob = blob,
        Persist = 2
      };
      return CredWriteW(ref cred, 0);
    } finally {
      Marshal.FreeHGlobal(blob);
    }
  }
}
`;

function fallbackTokenFilePath(): string {
  return join(homedir(), ".gemini", "antigravity-cli", "antigravity-oauth-token");
}

function vaultFilePath(): string {
  return join(homedir(), ".lfaa", "antigravity-accounts.json");
}

function sha256(base64: string): string {
  return createHash("sha256").update(Buffer.from(base64, "base64")).digest("hex");
}

/** 读取当前宿主机 agy 凭据原文（Base64），优先 Windows 凭据管理器，其次降级文件。 */
async function readCurrentCredentialBase64(): Promise<string | null> {
  if (process.platform === "win32") {
    try {
      const script = `Add-Type -TypeDefinition @'\n${WIN_CRED_CS}\n'@; [LfaaWinCred]::ReadBase64('${WINDOWS_CRED_TARGET}')`;
      const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
        windowsHide: true,
        timeout: 6000,
      });
      const b64 = stdout.trim();
      if (b64) return b64;
    } catch {
      // 忽略并尝试降级文件
    }
  }
  try {
    const raw = await readFile(fallbackTokenFilePath());
    return raw.length > 0 ? raw.toString("base64") : null;
  } catch {
    return null;
  }
}

/** 将指定快照凭据写回宿主机 agy 凭据槽位（Windows 凭据管理器或降级文件）。 */
async function writeCurrentCredentialBase64(rawBase64: string): Promise<void> {
  if (process.platform === "win32") {
    const script = `Add-Type -TypeDefinition @'\n${WIN_CRED_CS}\n'@; if (-not [LfaaWinCred]::WriteBase64('${WINDOWS_CRED_TARGET}','${WINDOWS_CRED_USER}','${rawBase64}')) { exit 1 }`;
    await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
      timeout: 6000,
    });
    return;
  }
  const target = fallbackTokenFilePath();
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, Buffer.from(rawBase64, "base64"), { mode: 0o600 });
}

async function readVault(): Promise<StoredVaultFile> {
  try {
    const raw = await readFile(vaultFilePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<StoredVaultFile>;
    if (parsed.version === 1 && Array.isArray(parsed.entries)) {
      return { version: 1, entries: parsed.entries };
    }
  } catch {
    // 首次创建
  }
  return { version: 1, entries: [] };
}

async function writeVault(vault: StoredVaultFile): Promise<void> {
  const path = vaultFilePath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(vault, null, 2), { encoding: "utf8", mode: 0o600 });
}

/** 从凭据 JSON/JWT 载荷中尽力提取非敏感邮箱展示名（提取不到则返回 null）。 */
function tryExtractEmailLabel(rawBase64: string): string | null {
  try {
    const text = Buffer.from(rawBase64, "base64").toString("utf8");
    const match = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu.exec(text);
    return match?.[0] ?? null;
  } catch {
    return null;
  }
}

/** 列出已保存的 Antigravity Google 账户快照与当前激活状态。 */
export async function listAntigravityVaultAccounts(): Promise<AntigravityVaultOverview> {
  const [vault, currentBase64] = await Promise.all([readVault(), readCurrentCredentialBase64()]);
  const currentFp = currentBase64 ? sha256(currentBase64) : null;
  const snapshots: AntigravityAccountSnapshotView[] = vault.entries.map((entry) => ({
    id: entry.id,
    label: entry.label,
    savedAt: entry.savedAt,
    isCurrent: Boolean(currentFp && entry.fingerprint === currentFp),
  }));
  return {
    currentDetected: Boolean(currentBase64),
    currentSaved: snapshots.some((s) => s.isCurrent),
    snapshots,
  };
}

/** 将当前宿主机 agy 登录凭据保存为可切换的账户快照。 */
export async function saveCurrentAntigravityAccount(label?: string): Promise<AntigravityVaultOverview> {
  const currentBase64 = await readCurrentCredentialBase64();
  if (!currentBase64) {
    throw new Error("未检测到本机 agy 登录凭据，请先通过浏览器完成 Google 登录。");
  }
  const vault = await readVault();
  const fp = sha256(currentBase64);
  const existing = vault.entries.find((item) => item.fingerprint === fp);
  const resolvedLabel = label?.trim()
    || existing?.label
    || tryExtractEmailLabel(currentBase64)
    || `Google 账户 ${vault.entries.length + 1}`;
  if (existing) {
    existing.label = resolvedLabel;
    existing.rawBase64 = currentBase64;
    existing.savedAt = Date.now();
  } else {
    vault.entries.push({
      id: randomUUID().slice(0, 8),
      label: resolvedLabel,
      fingerprint: fp,
      rawBase64: currentBase64,
      savedAt: Date.now(),
    });
  }
  await writeVault(vault);
  return listAntigravityVaultAccounts();
}

/** 将已保存的某个 Google 账户快照写回本机 agy 凭据槽位实现切号。 */
export async function switchAntigravityVaultAccount(snapshotId: string): Promise<AntigravityVaultOverview> {
  const vault = await readVault();
  const target = vault.entries.find((item) => item.id === snapshotId);
  if (!target) {
    throw new Error("未找到对应的 Antigravity 账户快照。");
  }
  await writeCurrentCredentialBase64(target.rawBase64);
  return listAntigravityVaultAccounts();
}

/** 从本地快照库移除指定账户（不清除当前系统凭据）。 */
export async function removeAntigravityVaultAccount(snapshotId: string): Promise<AntigravityVaultOverview> {
  const vault = await readVault();
  vault.entries = vault.entries.filter((item) => item.id !== snapshotId);
  await writeVault(vault);
  return listAntigravityVaultAccounts();
}
