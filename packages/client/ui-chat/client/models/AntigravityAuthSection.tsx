// Antigravity 专属认证配置区：支持 4 种登录方式下拉切换（Google 账户 / Gemini Enterprise / Gemini API 密钥 / Google Agent Platform ADC）与多 Google 账户凭据快照切换。
// 关联：packages/client/ui-chat/client/models/ProviderCliAccountModal.tsx；运行环境：浏览器。
import { useEffect, useRef, useState } from "react";
import { IconCheck, IconChevronDown, IconDeviceFloppy, IconPlus, IconTrash } from "@tabler/icons-react";
import {
  fetchAntigravityVaultAccounts,
  removeAntigravityVaultAccount,
  saveCurrentAntigravityVaultAccount,
  switchAntigravityVaultAccount,
  updateCliAgentConfig,
  type AntigravityAuthMethod,
  type AntigravityVaultOverview,
  type CliAgentSnapshot,
} from "../settings/cli-agents-client";
import panelStyles from "../settings/CliAgentsPanel.module.css";
import { AntigravityMethodFields } from "./AntigravityMethodFields";
import styles from "./AntigravityAuthSection.module.css";

interface AuthMethodItem {
  id: AntigravityAuthMethod;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
}

const AUTH_METHODS: readonly AuthMethodItem[] = [
  {
    id: "oauth-personal",
    titleZh: "Google 账户",
    titleEn: "Google Account",
    descZh: "你的个人 Google AI 套餐",
    descEn: "Your personal Google AI plan",
  },
  {
    id: "oauth-business",
    titleZh: "Gemini Enterprise",
    titleEn: "Gemini Enterprise",
    descZh: "你所在组织的许可证",
    descEn: "Your organization's license",
  },
  {
    id: "gemini-api-key",
    titleZh: "Gemini API 密钥",
    titleEn: "Gemini API Key",
    descZh: "来自 Google AI Studio 的密钥",
    descEn: "API key from Google AI Studio",
  },
  {
    id: "agent-platform",
    titleZh: "Google Agent Platform",
    titleEn: "Google Agent Platform",
    descZh: "你的 gcloud 登录凭据（ADC）",
    descEn: "Your gcloud credentials (ADC)",
  },
];

export function AntigravityAuthSection({
  agent,
  isZh,
  extraArgsDraft,
  startingLogin,
  onExtraArgsChange,
  onSaveExtraArgs,
  onStartBrowserLogin,
  onAgentUpdated,
  onNotify,
}: {
  agent: CliAgentSnapshot;
  isZh: boolean;
  extraArgsDraft: string;
  startingLogin: boolean;
  onExtraArgsChange: (value: string) => void;
  onSaveExtraArgs: () => void;
  onStartBrowserLogin: () => void;
  onAgentUpdated: (agents: CliAgentSnapshot[]) => void;
  onNotify: (message: string) => void;
}) {
  const auth = agent.antigravityAuth;
  const method: AntigravityAuthMethod = auth?.method ?? "oauth-personal";
  const [menuOpen, setMenuOpen] = useState(false);
  const [gcpProject, setGcpProject] = useState(auth?.gcpProject ?? "");
  const [gcpLocation, setGcpLocation] = useState(auth?.gcpLocation || "global");
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [vault, setVault] = useState<AntigravityVaultOverview | null>(null);
  const [saving, setSaving] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setGcpProject(auth?.gcpProject ?? "");
    setGcpLocation(auth?.gcpLocation || "global");
  }, [auth?.gcpLocation, auth?.gcpProject]);

  useEffect(() => {
    let alive = true;
    void fetchAntigravityVaultAccounts()
      .then((data) => { if (alive) setVault(data); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [agent.systemLoginDetected]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  const currentOption = AUTH_METHODS.find((item) => item.id === method) ?? AUTH_METHODS[0]!;

  const handleSelectMethod = async (nextMethod: AntigravityAuthMethod) => {
    setMenuOpen(false);
    if (nextMethod === method) return;
    setSaving(true);
    try {
      const overview = await updateCliAgentConfig(agent.id, {
        antigravityAuth: { method: nextMethod },
      });
      onAgentUpdated(overview.agents);
      onNotify(isZh ? "已切换 Antigravity 登录方式。" : "Updated Antigravity sign-in method.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAuthFields = async (patch: { gcpProject?: string; gcpLocation?: string; apiKey?: string }) => {
    setSaving(true);
    try {
      const overview = await updateCliAgentConfig(agent.id, {
        antigravityAuth: { method, ...patch },
      });
      onAgentUpdated(overview.agents);
      if (patch.apiKey !== undefined) setApiKeyDraft("");
      onNotify(isZh ? "已保存 Antigravity 认证配置。" : "Saved Antigravity auth settings.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCurrentAccount = async () => {
    setSaving(true);
    try {
      const nextVault = await saveCurrentAntigravityVaultAccount();
      setVault(nextVault);
      onNotify(isZh ? "已保存当前 Google 账户，随时可一键切换。" : "Saved current Google account.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchVaultAccount = async (snapshotId: string) => {
    setSaving(true);
    try {
      const nextVault = await switchAntigravityVaultAccount(snapshotId);
      setVault(nextVault);
      onNotify(isZh ? "已切换本机 Antigravity 登录账户。" : "Switched active Antigravity account.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveVaultAccount = async (snapshotId: string) => {
    setSaving(true);
    try {
      const nextVault = await removeAntigravityVaultAccount(snapshotId);
      setVault(nextVault);
      onNotify(isZh ? "已移除该保存的账户快照。" : "Removed saved account snapshot.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={panelStyles.detail}>
      <div className={styles.methodRow}>
        <span className={panelStyles.subTitle}>{isZh ? "登录方式" : "Sign-in method"}</span>
        <div className={styles.methodDropdownWrap} ref={menuRef}>
          <button
            type="button"
            className={styles.methodTrigger}
            disabled={saving}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span>{isZh ? currentOption.titleZh : currentOption.titleEn}</span>
            <IconChevronDown size={14} aria-hidden="true" />
          </button>
          {menuOpen && (
            <div className={styles.methodMenu} role="listbox" aria-label={isZh ? "登录方式" : "Sign-in method"}>
              {AUTH_METHODS.map((item) => {
                const active = item.id === method;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`${styles.methodOption} ${active ? styles.methodOptionActive : ""}`}
                    onClick={() => void handleSelectMethod(item.id)}
                  >
                    <span className={styles.methodOptionText}>
                      <span className={styles.methodOptionTitle}>{isZh ? item.titleZh : item.titleEn}</span>
                      <span className={styles.methodOptionDesc}>{isZh ? item.descZh : item.descEn}</span>
                    </span>
                    {active && <IconCheck size={14} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {method === "oauth-personal" && (
        <div className={panelStyles.subSection}>
          <div className={panelStyles.subHeader}>
            <span className={panelStyles.subTitle}>
              {isZh ? "Google 账户（可保存多个账号并一键切换）" : "Google Accounts"}
            </span>
            <button
              type="button"
              className={panelStyles.smallBtn}
              disabled={startingLogin}
              onClick={onStartBrowserLogin}
            >
              <IconPlus size={13} aria-hidden="true" />
              <span>{startingLogin ? (isZh ? "正在跳转登录…" : "Opening…") : (isZh ? "登录另一个账户" : "Sign in another")}</span>
            </button>
          </div>

          <div className={panelStyles.accountList}>
            {vault?.currentDetected && !vault.currentSaved && (
              <div className={`${panelStyles.accountRow} ${panelStyles.accountRowActive}`}>
                <div className={panelStyles.accountMeta}>
                  <span className={panelStyles.accountLabel}>
                    {isZh ? "当前 agy 登录账户" : "Current agy account"}
                    <span className={`${panelStyles.badge} ${panelStyles.badgeAccent}`}>{isZh ? "当前" : "Active"}</span>
                  </span>
                  <span className={panelStyles.accountPath}>
                    {isZh ? "来自本机系统凭据管理器 · 尚未保存到切换列表" : "From OS keyring · Not saved yet"}
                  </span>
                </div>
                <button
                  type="button"
                  className={panelStyles.smallBtn}
                  disabled={saving}
                  onClick={() => void handleSaveCurrentAccount()}
                >
                  <IconDeviceFloppy size={13} aria-hidden="true" />
                  <span>{isZh ? "保存当前账户" : "Save"}</span>
                </button>
              </div>
            )}

            {vault?.snapshots.map((item) => (
              <div key={item.id} className={`${panelStyles.accountRow} ${item.isCurrent ? panelStyles.accountRowActive : ""}`}>
                <div className={panelStyles.accountMeta}>
                  <span className={panelStyles.accountLabel}>
                    {item.label}
                    {item.isCurrent && <span className={`${panelStyles.badge} ${panelStyles.badgeAccent}`}>{isZh ? "当前" : "Active"}</span>}
                  </span>
                  <span className={panelStyles.accountPath}>
                    {isZh ? "系统凭据快照 · 切换将同步至本机 agy" : "OS keyring snapshot"}
                  </span>
                </div>
                <div className={panelStyles.controls}>
                  {!item.isCurrent && (
                    <button
                      type="button"
                      className={panelStyles.smallBtn}
                      disabled={saving}
                      onClick={() => void handleSwitchVaultAccount(item.id)}
                    >
                      <IconCheck size={13} aria-hidden="true" />
                      <span>{isZh ? "切换" : "Switch"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${panelStyles.smallBtn} ${panelStyles.dangerBtn}`}
                    disabled={saving}
                    onClick={() => void handleRemoveVaultAccount(item.id)}
                  >
                    <IconTrash size={13} aria-hidden="true" />
                    <span>{isZh ? "删除" : "Delete"}</span>
                  </button>
                </div>
              </div>
            ))}

            {(!vault || (!vault.currentDetected && vault.snapshots.length === 0)) && (
              <p className={panelStyles.emptyText}>
                {isZh ? "尚未检测到本机 agy 登录，点击上方「+ 登录另一个账户」即可跳转 Google 授权。" : "No agy login detected yet."}
              </p>
            )}
          </div>
        </div>
      )}

      {method !== "oauth-personal" && (
        <AntigravityMethodFields
          method={method}
          auth={auth}
          isZh={isZh}
          gcpProject={gcpProject}
          gcpLocation={gcpLocation}
          apiKeyDraft={apiKeyDraft}
          saving={saving}
          startingLogin={startingLogin}
          onGcpProjectChange={setGcpProject}
          onGcpLocationChange={setGcpLocation}
          onApiKeyChange={setApiKeyDraft}
          onSaveFields={(patch) => void handleSaveAuthFields(patch)}
          onStartBrowserLogin={onStartBrowserLogin}
        />
      )}

      <div className={panelStyles.subSection}>
        <span className={panelStyles.subTitle}>{isZh ? "附加启动参数（可选）" : "Extra CLI arguments (optional)"}</span>
        <div className={panelStyles.inlineForm}>
          <input
            type="text"
            className={panelStyles.input}
            placeholder={isZh ? "例如：--mode auto" : "e.g. --mode auto"}
            value={extraArgsDraft}
            onChange={(e) => onExtraArgsChange(e.target.value)}
          />
          <button type="button" className={panelStyles.smallBtn} onClick={onSaveExtraArgs}>
            <span>{isZh ? "保存" : "Save"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
