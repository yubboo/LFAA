// Antigravity 企业版（Gemini Enterprise）、API 密钥与 Google Agent Platform（ADC）三种模式的表单字段区。
// 关联：packages/client/ui-chat/client/models/AntigravityAuthSection.tsx；运行环境：浏览器。
import type { AntigravityAuthMethod, AntigravityAuthSnapshot } from "../settings/cli-agents-client";
import panelStyles from "../settings/CliAgentsPanel.module.css";
import styles from "./AntigravityAuthSection.module.css";

export function AntigravityMethodFields({
  method,
  auth,
  isZh,
  gcpProject,
  gcpLocation,
  apiKeyDraft,
  saving,
  startingLogin,
  onGcpProjectChange,
  onGcpLocationChange,
  onApiKeyChange,
  onSaveFields,
  onStartBrowserLogin,
}: {
  method: Exclude<AntigravityAuthMethod, "oauth-personal">;
  auth: AntigravityAuthSnapshot | undefined;
  isZh: boolean;
  gcpProject: string;
  gcpLocation: string;
  apiKeyDraft: string;
  saving: boolean;
  startingLogin: boolean;
  onGcpProjectChange: (value: string) => void;
  onGcpLocationChange: (value: string) => void;
  onApiKeyChange: (value: string) => void;
  onSaveFields: (patch: { gcpProject?: string; gcpLocation?: string; apiKey?: string }) => void;
  onStartBrowserLogin: () => void;
}) {
  if (method === "oauth-business") {
    return (
      <div className={panelStyles.subSection}>
        <div className={styles.fieldGrid}>
          <div className={styles.fieldCol}>
            <span className={styles.fieldLabel}>{isZh ? "Google Cloud 项目 ID（必填）" : "GCP Project ID"}</span>
            <input
              type="text"
              className={panelStyles.input}
              placeholder="my-enterprise-project"
              value={gcpProject}
              onChange={(e) => onGcpProjectChange(e.target.value)}
            />
          </div>
          <div className={styles.fieldCol}>
            <span className={styles.fieldLabel}>{isZh ? "区域（Location）" : "Location"}</span>
            <input
              type="text"
              className={panelStyles.input}
              placeholder="global"
              value={gcpLocation}
              onChange={(e) => onGcpLocationChange(e.target.value)}
            />
          </div>
        </div>
        <div className={panelStyles.controls}>
          <button
            type="button"
            className={panelStyles.smallBtn}
            disabled={saving || !gcpProject.trim()}
            onClick={() => onSaveFields({ gcpProject, gcpLocation })}
          >
            <span>{isZh ? "保存组织配置" : "Save"}</span>
          </button>
          <button
            type="button"
            className={panelStyles.smallBtn}
            disabled={startingLogin}
            onClick={onStartBrowserLogin}
          >
            <span>{isZh ? "浏览器登录组织账户" : "Sign in via browser"}</span>
          </button>
        </div>
      </div>
    );
  }

  if (method === "gemini-api-key") {
    return (
      <div className={panelStyles.subSection}>
        <span className={panelStyles.subTitle}>
          {auth?.hasApiKey
            ? (isZh ? "Gemini API 密钥（已配置，重新输入可覆盖）" : "Gemini API Key (configured)")
            : (isZh ? "Gemini API 密钥（来自 Google AI Studio）" : "Gemini API Key")}
        </span>
        <div className={panelStyles.inlineForm}>
          <input
            type="password"
            className={panelStyles.input}
            placeholder={auth?.hasApiKey ? "••••••••••••••••" : "AIza..."}
            value={apiKeyDraft}
            onChange={(e) => onApiKeyChange(e.target.value)}
          />
          <button
            type="button"
            className={panelStyles.smallBtn}
            disabled={saving || !apiKeyDraft.trim()}
            onClick={() => onSaveFields({ apiKey: apiKeyDraft })}
          >
            <span>{isZh ? "保存密钥" : "Save key"}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={panelStyles.subSection}>
      <p className={panelStyles.emptyText}>
        {auth?.adcDetected
          ? (isZh
            ? `已检测到本机 gcloud ADC 凭据${auth.detectedGcpProject ? `（默认项目：${auth.detectedGcpProject}）` : ""}。`
            : `Local gcloud ADC detected${auth.detectedGcpProject ? ` (${auth.detectedGcpProject})` : ""}.`)
          : (isZh
            ? "未检测到本机 gcloud ADC 凭据，请先在终端运行：gcloud auth application-default login"
            : "No local gcloud ADC found. Run: gcloud auth application-default login")}
      </p>
      <div className={styles.fieldGrid}>
        <div className={styles.fieldCol}>
          <span className={styles.fieldLabel}>{isZh ? "GCP 项目（留空则自动读取 gcloud）" : "GCP Project (optional)"}</span>
          <input
            type="text"
            className={panelStyles.input}
            placeholder={auth?.detectedGcpProject ?? "auto-detect"}
            value={gcpProject}
            onChange={(e) => onGcpProjectChange(e.target.value)}
          />
        </div>
        <div className={styles.fieldCol}>
          <span className={styles.fieldLabel}>{isZh ? "区域（Location）" : "Location"}</span>
          <input
            type="text"
            className={panelStyles.input}
            placeholder="global"
            value={gcpLocation}
            onChange={(e) => onGcpLocationChange(e.target.value)}
          />
        </div>
      </div>
      <div className={panelStyles.controls}>
        <button
          type="button"
          className={panelStyles.smallBtn}
          disabled={saving}
          onClick={() => onSaveFields({ gcpProject, gcpLocation })}
        >
          <span>{isZh ? "保存 ADC 配置" : "Save ADC"}</span>
        </button>
      </div>
    </div>
  );
}
