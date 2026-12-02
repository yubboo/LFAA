// 添加远程执行主机弹窗：支持添加 SSH 主机与远程 LFAA 服务器，内置真实连通性测试与本地加密保存。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeDialog.tsx；运行环境：浏览器。
import { useState, type FormEvent } from "react";
import { ModalDialog } from "@lfaa/ui-primitives/client";
import styles from "./WorktreeDialog.module.css";

export type RemoteHostKind = "ssh" | "lfaa-server";

export interface RemoteHostPublic {
  id: string;
  kind: RemoteHostKind;
  name: string;
  sshTarget?: string;
  sshPort?: number;
  remoteRepoPath?: string;
  serverUrl?: string;
  hasToken: boolean;
  createdAt: number;
}

export function AddHostModal({
  kind,
  isZh,
  onClose,
  onAdded,
}: {
  kind: RemoteHostKind;
  isZh: boolean;
  onClose: () => void;
  onAdded: (host: RemoteHostPublic, hosts: RemoteHostPublic[]) => void;
}) {
  const [name, setName] = useState("");
  const [sshTarget, setSshTarget] = useState("");
  const [sshPort, setSshPort] = useState("22");
  const [remoteRepoPath, setRemoteRepoPath] = useState("");
  const [serverUrl, setServerUrl] = useState("");
  const [token, setToken] = useState("");
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testNotice, setTestNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState("");

  const buildPayload = () => ({
    kind,
    name: name.trim() || (kind === "ssh" ? sshTarget.trim() : serverUrl.trim()),
    ...(kind === "ssh"
      ? {
          sshTarget: sshTarget.trim(),
          sshPort: Number(sshPort) || 22,
          ...(remoteRepoPath.trim() ? { remoteRepoPath: remoteRepoPath.trim() } : {}),
        }
      : {
          serverUrl: serverUrl.trim(),
          ...(token.trim() ? { token: token.trim() } : {}),
        }),
  });

  const handleTest = async () => {
    setTesting(true);
    setError("");
    setTestNotice(null);
    try {
      const res = await fetch("/api/hosts/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; error?: string } | null;
      if (!res.ok) {
        setTestNotice({ ok: false, text: json?.error ?? `测试失败（HTTP ${res.status}）` });
      } else {
        setTestNotice({ ok: Boolean(json?.ok), text: json?.message ?? "" });
      }
    } catch (err) {
      setTestNotice({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/hosts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload()),
      });
      const json = (await res.json().catch(() => null)) as { host?: RemoteHostPublic; hosts?: RemoteHostPublic[]; error?: string } | null;
      if (!res.ok || !json?.host || !json.hosts) {
        throw new Error(json?.error ?? `保存失败（HTTP ${res.status}）`);
      }
      onAdded(json.host, json.hosts);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const canSubmit = kind === "ssh" ? Boolean(sshTarget.trim()) : Boolean(serverUrl.trim());
  const title = kind === "ssh"
    ? (isZh ? "添加 SSH 主机" : "Add SSH host")
    : (isZh ? "添加远程 LFAA 服务器" : "Add remote LFAA server");

  return (
    <ModalDialog open title={title} closeLabel={isZh ? "关闭" : "Close"} size="sm" onClose={onClose}>
      <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
        <div className={styles.section}>
          <span className={styles.label}>{isZh ? "主机名称" : "Host name"}</span>
          <input
            type="text"
            className={styles.input}
            placeholder={kind === "ssh" ? (isZh ? "例如：开发机 Linux" : "e.g. Dev Linux") : (isZh ? "例如：工作室主机" : "e.g. Studio Host")}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        {kind === "ssh" ? (
          <>
            <div className={styles.topGrid}>
              <div className={styles.section}>
                <span className={styles.label}>{isZh ? "SSH 目标（必填）" : "SSH target"}</span>
                <input
                  type="text"
                  className={styles.input}
                  placeholder="user@192.168.1.20"
                  value={sshTarget}
                  onChange={(e) => setSshTarget(e.target.value)}
                />
              </div>
              <div className={styles.section}>
                <span className={styles.label}>{isZh ? "端口" : "Port"}</span>
                <input
                  type="number"
                  className={styles.input}
                  value={sshPort}
                  onChange={(e) => setSshPort(e.target.value)}
                />
              </div>
            </div>
            <div className={styles.section}>
              <span className={styles.label}>{isZh ? "远端仓库路径（可选）" : "Remote repo path (optional)"}</span>
              <input
                type="text"
                className={styles.input}
                placeholder="/home/user/lfaa"
                value={remoteRepoPath}
                onChange={(e) => setRemoteRepoPath(e.target.value)}
              />
            </div>
          </>
        ) : (
          <>
            <div className={styles.section}>
              <span className={styles.label}>{isZh ? "服务器地址（必填）" : "Server URL"}</span>
              <input
                type="url"
                className={styles.input}
                placeholder="http://192.168.1.20:5173"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
              />
            </div>
            <div className={styles.section}>
              <span className={styles.label}>{isZh ? "访问令牌（可选）" : "Access token (optional)"}</span>
              <input
                type="password"
                className={styles.input}
                placeholder="Bearer token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>
          </>
        )}

        {testNotice && (
          <p className={testNotice.ok ? styles.mutedText : styles.error} role="status">
            {testNotice.text}
          </p>
        )}
        {error && <p className={styles.error} role="alert">{error}</p>}

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.advancedToggle}
            disabled={testing || saving || !canSubmit}
            onClick={() => void handleTest()}
          >
            <span>{testing ? (isZh ? "测试中…" : "Testing…") : (isZh ? "测试连接" : "Test connection")}</span>
          </button>
          <button
            type="submit"
            className={styles.submitBtn}
            disabled={saving || !canSubmit}
          >
            <span>{saving ? (isZh ? "保存中…" : "Saving…") : (isZh ? "保存主机" : "Save host")}</span>
          </button>
        </footer>
      </form>
    </ModalDialog>
  );
}
