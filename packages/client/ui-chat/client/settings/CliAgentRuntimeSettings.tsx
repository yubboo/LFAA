// 单代理展开运行配置面板：提供命令覆盖、模型/推理强度/权限下拉、参数标签化编辑与环境变量设置。
// 关联：packages/client/ui-chat/client/settings/CliInstalledAgentRow.tsx；运行环境：浏览器。
import { useEffect, useState } from "react";
import { IconX } from "@tabler/icons-react";
import { CliAgentRuntimeDropdowns } from "./CliAgentRuntimeDropdowns";
import type { CliAgentPermissionOverride, CliAgentSnapshot } from "./cli-agents-client";
import styles from "./CliAgentRuntimeSettings.module.css";

export interface CliAgentRuntimePatch {
  commandOverride?: string | null;
  selectedModel?: string | null;
  selectedReasoningEffort?: string | null;
  permissionMode?: CliAgentPermissionOverride;
  extraArgs?: string;
  envVars?: Record<string, string>;
}

function parseArgTokens(raw: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const token = m[1] ?? m[2] ?? m[3] ?? "";
    if (token) out.push(token);
  }
  return out;
}

function formatArgTokens(tokens: string[]): string {
  return tokens
    .map((t) => (/\s/u.test(t) ? JSON.stringify(t) : t))
    .join(" ");
}

export function CliAgentRuntimeSettings({
  agent,
  isZh,
  onPatch,
}: {
  agent: CliAgentSnapshot;
  isZh: boolean;
  onPatch: (patch: CliAgentRuntimePatch) => void;
}) {
  const [cmdDraft, setCmdDraft] = useState(agent.commandOverride ?? agent.binary);
  const [argInput, setArgInput] = useState("");
  const [envInput, setEnvInput] = useState("");

  useEffect(() => {
    setCmdDraft(agent.commandOverride ?? agent.binary);
  }, [agent.binary, agent.commandOverride]);

  const argTokens = parseArgTokens(agent.extraArgs);
  const envEntries = Object.entries(agent.envVars ?? {});

  const commitCommand = () => {
    const clean = cmdDraft.trim();
    const nextOverride = !clean || clean === agent.binary ? null : clean;
    if (nextOverride !== (agent.commandOverride ?? null)) {
      onPatch({ commandOverride: nextOverride });
    }
  };

  const addArgToken = (raw: string) => {
    const tokens = parseArgTokens(raw);
    if (tokens.length === 0) return;
    onPatch({ extraArgs: formatArgTokens([...argTokens, ...tokens]) });
    setArgInput("");
  };

  const removeArgAt = (index: number) => {
    const next = argTokens.filter((_, i) => i !== index);
    onPatch({ extraArgs: formatArgTokens(next) });
  };

  const addEnvEntry = (raw: string) => {
    const eq = raw.indexOf("=");
    if (eq <= 0) return;
    const key = raw.slice(0, eq).trim();
    const value = raw.slice(eq + 1).trim();
    if (!key) return;
    onPatch({ envVars: { ...(agent.envVars ?? {}), [key]: value } });
    setEnvInput("");
  };

  const removeEnvKey = (key: string) => {
    const next = { ...(agent.envVars ?? {}) };
    delete next[key];
    onPatch({ envVars: next });
  };

  return (
    <div className={styles.panel}>
      <div className={styles.runtimeHead}>
        <span className={styles.runtimeTitle}>{isZh ? "聊天运行时" : "Chat runtime"}</span>
        <span className={styles.runtimeSub}>
          {agent.installSource === "managed"
            ? (isZh ? "使用 LFAA 受管版本" : "Using LFAA managed runtime")
            : (isZh ? "使用你自己安装的版本" : "Using your own installed version")}
        </span>
      </div>

      <div className={styles.fieldBlock}>
        <label className={styles.fieldLabel}>{isZh ? "命令" : "Command"}</label>
        <input
          type="text"
          className={styles.textInput}
          value={cmdDraft}
          onChange={(e) => setCmdDraft(e.target.value)}
          onBlur={commitCommand}
          onKeyDown={(e) => { if (e.key === "Enter") commitCommand(); }}
        />
      </div>

      <CliAgentRuntimeDropdowns agent={agent} isZh={isZh} onPatch={onPatch} />

      <div className={styles.fieldBlock}>
        <label className={styles.fieldLabel}>{isZh ? "参数" : "Arguments"}</label>
        <div className={styles.chipBox}>
          {argTokens.map((token, idx) => (
            <span key={`${token}-${idx}`} className={styles.chip}>
              <span>{token}</span>
              <button
                type="button"
                className={styles.chipRemove}
                aria-label={isZh ? `移除参数 ${token}` : `Remove ${token}`}
                onClick={() => removeArgAt(idx)}
              >
                <IconX size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
          <input
            type="text"
            className={styles.chipInput}
            placeholder={argTokens.length === 0 ? (isZh ? "输入启动参数后回车添加" : "Type flag and press Enter") : ""}
            value={argInput}
            onChange={(e) => setArgInput(e.target.value)}
            onBlur={() => { if (argInput.trim()) addArgToken(argInput); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addArgToken(argInput);
              } else if (e.key === "Backspace" && !argInput && argTokens.length > 0) {
                removeArgAt(argTokens.length - 1);
              }
            }}
          />
        </div>
      </div>

      <div className={styles.fieldBlock}>
        <label className={styles.fieldLabel}>{isZh ? "环境" : "Environment"}</label>
        <div className={styles.chipBox}>
          {envEntries.map(([key, val]) => (
            <span key={key} className={styles.chip}>
              <span>{`${key}=${val}`}</span>
              <button
                type="button"
                className={styles.chipRemove}
                aria-label={isZh ? `移除环境变量 ${key}` : `Remove ${key}`}
                onClick={() => removeEnvKey(key)}
              >
                <IconX size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
          <input
            type="text"
            className={styles.chipInput}
            placeholder={envEntries.length === 0 ? (isZh ? "无默认环境（输入 KEY=VALUE 回车添加）" : "No default env (KEY=VALUE + Enter)") : ""}
            value={envInput}
            onChange={(e) => setEnvInput(e.target.value)}
            onBlur={() => { if (envInput.includes("=")) addEnvEntry(envInput); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addEnvEntry(envInput);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
