// 品牌卡片下的「本地订阅 / CLI 账号接入」弹窗：支持真实浏览器 OAuth 登录、授权码回填、启用开关与隔离账户管理。
// 关联：packages/client/ui-chat/client/settings/AgentSettingsView.tsx；运行环境：浏览器。
import { useCallback, useEffect, useState } from "react";
import { IconArrowLeft, IconCopy, IconExternalLink, IconRefresh, IconX } from "@tabler/icons-react";
import { ModalDialog, SettingRow, UiSwitch } from "@lfaa/ui-primitives/client";
import {
  cancelCliAgentLogin,
  fetchCliAgentLoginStatus,
  fetchCliAgentsOverview,
  refreshCliAgentsOverview,
  removeCliAgentAccount,
  startCliAgentLogin,
  submitCliAgentLoginCode,
  subscribeCliAgentsChanged,
  updateCliAgentConfig,
  type CliAgentSnapshot,
  type CliLoginSessionSnapshot,
} from "../settings/cli-agents-client";
import { CliAgentAccountEditor } from "../settings/CliAgentAccountEditor";
import { AntigravityAuthSection } from "./AntigravityAuthSection";
import type { ProviderCliLink } from "./provider-cli-links";
import styles from "../settings/CliAgentsPanel.module.css";

/** 渲染某品牌关联的官方 CLI 本地订阅账号配置弹窗（内置真实浏览器 OAuth 登录闭环）。 */
export function ProviderCliAccountModal({
  open,
  isZh,
  providerName,
  link,
  onBack,
  onClose,
  onNotify,
}: {
  open: boolean;
  isZh: boolean;
  providerName: string;
  link: ProviderCliLink;
  onBack: () => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}) {
  const [agent, setAgent] = useState<CliAgentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [newAccountLabel, setNewAccountLabel] = useState("");
  const [extraArgsDraft, setExtraArgsDraft] = useState("");
  const [loginSession, setLoginSession] = useState<CliLoginSessionSnapshot | null>(null);
  const [authCodeDraft, setAuthCodeDraft] = useState("");
  const [startingLogin, setStartingLogin] = useState(false);

  const applyList = useCallback((list: CliAgentSnapshot[]) => {
    const found = list.find((item) => item.id === link.cliAgentId) ?? null;
    setAgent(found);
    if (found) setExtraArgsDraft(found.extraArgs);
  }, [link.cliAgentId]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    void fetchCliAgentsOverview()
      .then((overview) => { if (alive) applyList(overview.agents); })
      .finally(() => { if (alive) setLoading(false); });
    const unsub = subscribeCliAgentsChanged((overview) => {
      if (overview) applyList(overview.agents);
    });
    return () => { alive = false; unsub(); };
  }, [applyList, open]);

  // 登录进行中时轮询后端真实子进程状态，捕获 OAuth URL 并在完成后自动刷新检测。
  useEffect(() => {
    if (!loginSession || (loginSession.status !== "starting" && loginSession.status !== "waiting_browser")) return;
    let alive = true;
    const timer = window.setInterval(() => {
      void fetchCliAgentLoginStatus(loginSession.id)
        .then((next) => {
          if (!alive) return;
          setLoginSession(next);
          if (next.status === "succeeded") {
            onNotify(next.message);
            void refreshCliAgentsOverview().then((ov) => applyList(ov.agents)).catch(() => undefined);
          } else if (next.status === "failed") {
            onNotify(next.message);
          }
        })
        .catch(() => undefined);
    }, 1500);
    return () => { alive = false; window.clearInterval(timer); };
  }, [applyList, loginSession, onNotify]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const overview = await refreshCliAgentsOverview();
      applyList(overview.agents);
      onNotify(isZh ? "已刷新本机 CLI 检测状态。" : "Refreshed local CLI detection.");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setRefreshing(false);
    }
  };

  const handleStartLogin = async (options?: { label?: string; accountId?: string | null }) => {
    if (!agent) return;
    setStartingLogin(true);
    setAuthCodeDraft("");
    try {
      const session = await startCliAgentLogin(agent.id, options);
      setLoginSession(session);
      if (options?.label) {
        setNewAccountLabel("");
        const overview = await fetchCliAgentsOverview();
        applyList(overview.agents);
      }
      onNotify(isZh ? `已发起 ${agent.name} 登录，请在打开的浏览器页面完成授权。` : `Started ${agent.name} login.`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setStartingLogin(false);
    }
  };

  const handleSubmitCode = async () => {
    if (!loginSession || !authCodeDraft.trim()) return;
    try {
      const next = await submitCliAgentLoginCode(loginSession.id, authCodeDraft);
      setLoginSession(next);
      setAuthCodeDraft("");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCancelLogin = async () => {
    if (!loginSession) return;
    const id = loginSession.id;
    setLoginSession(null);
    await cancelCliAgentLogin(id).catch(() => undefined);
  };

  const handleToggleEnabled = async (next: boolean) => {
    if (!agent) return;
    try {
      const overview = await updateCliAgentConfig(agent.id, { enabled: next });
      applyList(overview.agents);
      onNotify(next
        ? (isZh ? `已启用 ${agent.name}，可在聊天底栏直接切换使用。` : `Enabled ${agent.name}.`)
        : (isZh ? `已停用 ${agent.name}。` : `Disabled ${agent.name}.`));
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleCopyInstall = async () => {
    if (!agent) return;
    try {
      await navigator.clipboard.writeText(agent.installHint);
      onNotify(isZh ? `已复制安装命令：${agent.installHint}` : `Copied install command: ${agent.installHint}`);
    } catch {
      onNotify(agent.installHint);
    }
  };

  const title = `${providerName} · ${isZh ? link.titleZh : link.titleEn}`;
  const isLoginRunning = loginSession?.status === "starting" || loginSession?.status === "waiting_browser";

  return (
    <ModalDialog open={open} title={title} closeLabel={isZh ? "关闭" : "Close"} size="lg" onClose={onClose}>
      <div className={styles.subSection}>
        <div className={styles.subHeader}>
          <button type="button" className={styles.smallBtn} onClick={onBack}>
            <IconArrowLeft size={13} aria-hidden="true" />
            <span>{isZh ? "返回选择接入方式" : "Back to access methods"}</span>
          </button>
          <button type="button" className={styles.smallBtn} disabled={refreshing} onClick={() => void handleRefresh()}>
            <IconRefresh size={13} aria-hidden="true" />
            <span>{refreshing ? (isZh ? "检测中…" : "Checking…") : (isZh ? "刷新检测" : "Refresh")}</span>
          </button>
        </div>

        {loginSession && (
          <div className={styles.detail}>
            <div className={styles.subHeader}>
              <span className={styles.subTitle}>
                {isLoginRunning ? (isZh ? "正在浏览器中登录" : "Browser sign-in in progress") : (isZh ? "登录结果" : "Sign-in status")}
              </span>
              <button type="button" className={styles.smallBtn} onClick={() => void handleCancelLogin()}>
                <IconX size={13} aria-hidden="true" />
                <span>{isLoginRunning ? (isZh ? "取消" : "Cancel") : (isZh ? "收起" : "Dismiss")}</span>
              </button>
            </div>
            <p className={styles.emptyText}>{loginSession.message}</p>
            {isLoginRunning && (
              <>
                <div className={styles.inlineForm}>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder={isZh ? "如页面要求粘贴授权码，请粘贴到此处" : "Paste authorization code if prompted"}
                    value={authCodeDraft}
                    onChange={(e) => setAuthCodeDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") void handleSubmitCode(); }}
                  />
                  <button
                    type="button"
                    className={styles.smallBtn}
                    disabled={!authCodeDraft.trim()}
                    onClick={() => void handleSubmitCode()}
                  >
                    <span>{isZh ? "继续" : "Continue"}</span>
                  </button>
                </div>
                {loginSession.authUrl && (
                  <div className={styles.controls}>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      onClick={() => window.open(loginSession.authUrl!, "_blank", "noopener,noreferrer")}
                    >
                      <IconExternalLink size={13} aria-hidden="true" />
                      <span>{isZh ? "打开登录链接" : "Open login URL"}</span>
                    </button>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      onClick={() => {
                        void navigator.clipboard.writeText(loginSession.authUrl!);
                        onNotify(isZh ? "已复制官方登录链接。" : "Copied login URL.");
                      }}
                    >
                      <IconCopy size={13} aria-hidden="true" />
                      <span>{isZh ? "复制登录链接" : "Copy URL"}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {loading || !agent ? (
          <p className={styles.emptyText}>{isZh ? "正在读取本机 CLI 订阅状态…" : "Loading local CLI status…"}</p>
        ) : !agent.installed ? (
          <div className={styles.detail}>
            <p className={styles.emptyText}>
              {isZh
                ? `本机尚未检测到 ${agent.name}（${agent.binary}）。安装并登录后点击上方「刷新检测」即可直接启用。`
                : `${agent.name} (${agent.binary}) is not detected on this machine. Install and sign in, then click Refresh.`}
            </p>
            <div className={styles.subHeader}>
              <span className={styles.installCmd}>{agent.installHint}</span>
              <button type="button" className={styles.smallBtn} onClick={() => void handleCopyInstall()}>
                <IconCopy size={13} aria-hidden="true" />
                <span>{isZh ? "复制安装命令" : "Copy install"}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <SettingRow
              title={isZh ? `启用 ${agent.name}` : `Enable ${agent.name}`}
              description={
                agent.systemAccountLabel
                  ? `${isZh ? "已登录账号：" : "Signed in: "}${agent.systemAccountLabel}${agent.version ? ` · ${agent.version}` : ""}`
                  : agent.systemLoginDetected
                    ? `${isZh ? "已检测到本机默认登录" : "System login detected"}${agent.version ? ` · ${agent.version}` : ""}`
                    : `${isZh ? "未检测到登录凭证，点击下方「+ 添加账户」即可跳转浏览器登录" : "No local login detected yet"}${agent.version ? ` · ${agent.version}` : ""}`
              }
              control={(
                <UiSwitch
                  checked={agent.enabled}
                  aria-label={isZh ? `启用 ${agent.name}` : `Enable ${agent.name}`}
                  onCheckedChange={(checked: boolean) => void handleToggleEnabled(checked)}
                />
              )}
            />

            {agent.id === "agy" ? (
              <AntigravityAuthSection
                agent={agent}
                isZh={isZh}
                extraArgsDraft={extraArgsDraft}
                startingLogin={startingLogin}
                onExtraArgsChange={setExtraArgsDraft}
                onSaveExtraArgs={() => {
                  void updateCliAgentConfig(agent.id, { extraArgs: extraArgsDraft })
                    .then((overview) => {
                      applyList(overview.agents);
                      onNotify(isZh ? "已保存附加参数。" : "Saved extra arguments.");
                    })
                    .catch((error) => onNotify(error instanceof Error ? error.message : String(error)));
                }}
                onStartBrowserLogin={() => void handleStartLogin()}
                onAgentUpdated={applyList}
                onNotify={onNotify}
              />
            ) : (
              <CliAgentAccountEditor
                agent={agent}
                isZh={isZh}
                newAccountLabel={newAccountLabel}
                extraArgsDraft={extraArgsDraft}
                directLogin
                addingAccount={startingLogin}
                onNewAccountLabelChange={setNewAccountLabel}
                onExtraArgsChange={setExtraArgsDraft}
                onSelectAccount={(accountId) => {
                  void updateCliAgentConfig(agent.id, { activeAccountId: accountId })
                    .then((overview) => {
                      applyList(overview.agents);
                      onNotify(isZh ? "已切换当前账户。" : "Switched active account.");
                    })
                    .catch((error) => onNotify(error instanceof Error ? error.message : String(error)));
                }}
                onAddAccount={() => {
                  if (!agent.supportsAccounts) {
                    void handleStartLogin();
                    return;
                  }
                  const customLabel = newAccountLabel.trim();
                  const label = customLabel || `${isZh ? "账户" : "Account"} ${agent.accounts.length + 2}`;
                  void handleStartLogin({ label });
                }}
                onRemoveAccount={(accountId) => {
                  void removeCliAgentAccount(agent.id, accountId)
                    .then((overview) => {
                      applyList(overview.agents);
                      onNotify(isZh ? "已删除隔离账户。" : "Removed account.");
                    })
                    .catch((error) => onNotify(error instanceof Error ? error.message : String(error)));
                }}
                onSaveExtraArgs={() => {
                  void updateCliAgentConfig(agent.id, { extraArgs: extraArgsDraft })
                    .then((overview) => {
                      applyList(overview.agents);
                      onNotify(isZh ? "已保存附加参数。" : "Saved extra arguments.");
                    })
                    .catch((error) => onNotify(error instanceof Error ? error.message : String(error)));
                }}
              />
            )}
          </>
        )}
      </div>
    </ModalDialog>
  );
}
