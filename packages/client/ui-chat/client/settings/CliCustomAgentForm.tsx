// 设置中心「添加自定义 CLI 代理」纵向表单：支持注册自定义 ACP 或终端 CLI 代理到 ~/.lfaa/cli-agents.json。
// 关联：packages/client/ui-chat/client/settings/CliAgentsPanel.tsx；运行环境：浏览器。
import { type FormEvent, useId, useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { SettingSegmented } from "@lfaa/ui-primitives/client";
import type { CustomCliAgentInput } from "./cli-agents-client";
import styles from "./CliCustomAgentForm.module.css";

interface CliCustomAgentFormProps {
  isZh: boolean;
  onSubmit: (input: CustomCliAgentInput) => Promise<void>;
}

export function CliCustomAgentForm({ isZh, onSubmit }: CliCustomAgentFormProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [binary, setBinary] = useState("");
  const [protocol, setProtocol] = useState<"acp" | "pty-only">("acp");
  const [acpArgsText, setAcpArgsText] = useState("acp");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameId = useId();
  const binaryId = useId();
  const acpArgsId = useId();

  const reset = () => {
    setName("");
    setBinary("");
    setProtocol("acp");
    setAcpArgsText("acp");
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanBinary = binary.trim();
    if (!cleanName || !cleanBinary) {
      setError(isZh ? "请填写代理名称与可执行命令。" : "Please enter agent name and command.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const acpArgs = protocol === "acp"
        ? acpArgsText.trim().split(/\s+/u).filter(Boolean)
        : undefined;
      await onSubmit({
        name: cleanName,
        binary: cleanBinary,
        protocol,
        ...(acpArgs && acpArgs.length > 0 ? { acpArgs } : {}),
      });
      reset();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      {!open ? (
        <div className={styles.toggleRow}>
          <button
            type="button"
            className={styles.toggleBtn}
            onClick={() => setOpen(true)}
          >
            <IconPlus size={14} aria-hidden="true" />
            <span>{isZh ? "添加自定义 CLI 代理" : "Add custom CLI agent"}</span>
          </button>
        </div>
      ) : (
        <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
          <div className={styles.field}>
            <label htmlFor={nameId} className={styles.label}>
              {isZh ? "名称" : "Name"}
            </label>
            <input
              id={nameId}
              className={styles.input}
              type="text"
              required
              placeholder={isZh ? "例如：Kiro CLI" : "e.g. Kiro CLI"}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor={binaryId} className={styles.label}>
              {isZh ? "命令或可执行路径" : "Command or executable path"}
            </label>
            <input
              id={binaryId}
              className={styles.input}
              type="text"
              required
              placeholder={isZh ? "例如：kiro-cli 或 C:\\tools\\agent.cmd" : "e.g. kiro-cli or /usr/local/bin/agent"}
              value={binary}
              onChange={(e) => setBinary(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <span className={styles.label}>{isZh ? "接入协议" : "Protocol"}</span>
            <SettingSegmented
              value={protocol}
              onChange={(value) => setProtocol(value === "pty-only" ? "pty-only" : "acp")}
              label={isZh ? "接入协议" : "Protocol"}
              options={[
                { value: "acp", label: isZh ? "ACP（支持聊天直连）" : "ACP (Chat + CLI)" },
                { value: "pty-only", label: isZh ? "仅终端" : "Terminal only" },
              ]}
            />
          </div>

          {protocol === "acp" && (
            <div className={styles.field}>
              <label htmlFor={acpArgsId} className={styles.label}>
                {isZh ? "ACP 启动参数" : "ACP arguments"}
              </label>
              <input
                id={acpArgsId}
                className={styles.input}
                type="text"
                placeholder="acp"
                value={acpArgsText}
                onChange={(e) => setAcpArgsText(e.target.value)}
              />
            </div>
          )}

          {error && <p className={styles.errorText} role="alert">{error}</p>}

          <div className={styles.actions}>
            <button type="submit" className={styles.submitBtn} disabled={submitting}>
              <span>{submitting ? (isZh ? "保存中…" : "Saving…") : (isZh ? "保存并检测" : "Save & detect")}</span>
            </button>
            <button
              type="button"
              className={styles.cancelBtn}
              disabled={submitting}
              onClick={() => {
                reset();
                setOpen(false);
              }}
            >
              {isZh ? "取消" : "Cancel"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
