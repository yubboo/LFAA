// 浏览器端模型接入选择弹窗，根据品牌套餐目录、本机官方 CLI 订阅和已保存档案显示可用入口。
import { useEffect, useId, useState } from "react";
import { ModalDialog } from "@lfaa/ui-primitives/client";
import type { PublicLlmProfileItem } from "../store/chat-types";
import { providerAccessMessages } from "../locales";
import { fetchCliAgentsOverview, type CliAgentSnapshot } from "../settings/cli-agents-client";
import { findProfileForProvider, type ModelProviderPreset } from "./provider-catalog";
import { findProviderCliLink, type ProviderCliLink } from "./provider-cli-links";
import { getProviderPlans } from "./provider-plans";
import styles from "./Provider-Access.module.css";

/** 选择要进入的 API、套餐表单或本机 CLI 订阅账号管理，并在返回时恢复上一个选项的焦点。 */
export function ProviderAccess({
  isZh,
  ordinary,
  profiles,
  focusPresetId,
  onSelect,
  onSelectCli,
  onClose,
}: {
  isZh: boolean;
  ordinary: ModelProviderPreset;
  profiles: PublicLlmProfileItem[];
  focusPresetId?: string | undefined;
  onSelect: (preset: ModelProviderPreset) => void;
  onSelectCli?: (link: ProviderCliLink) => void;
  onClose: () => void;
}) {
  const headingId = useId();
  const labels = providerAccessMessages[isZh ? "zh" : "en"];
  const providerName = isZh ? ordinary.nameZh : ordinary.nameEn;
  const plans = getProviderPlans(ordinary.id);
  const cliLink = findProviderCliLink(ordinary.id);
  const [cliSnapshot, setCliSnapshot] = useState<CliAgentSnapshot | null>(null);

  useEffect(() => {
    if (!cliLink) return;
    let alive = true;
    void fetchCliAgentsOverview()
      .then((overview) => {
        if (!alive) return;
        setCliSnapshot(overview.agents.find((item) => item.id === cliLink.cliAgentId) ?? null);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [cliLink]);

  // 已保存的各接入方式都可以直接重开对应档案。
  const choice = (preset: ModelProviderPreset, title: string, description: string) => (
    <button
      key={preset.id}
      type="button"
      className={styles.choice}
      autoFocus={(focusPresetId ?? ordinary.id) === preset.id}
      onClick={() => onSelect(preset)}
    >
      <span className={styles.choiceHeader}>
        <strong>{title}</strong>
        {findProfileForProvider(profiles, preset) && (
          <span className={styles.reconfigure}>{labels.reconfigure}</span>
        )}
      </span>
      <span className={styles.description}>{description}</span>
    </button>
  );

  const cliStatusLabel = !cliSnapshot
    ? null
    : !cliSnapshot.installed
      ? (isZh ? "未安装 CLI" : "CLI not installed")
      : cliSnapshot.enabled
        ? (isZh ? "已启用" : "Enabled")
        : cliSnapshot.systemLoginDetected
          ? (isZh ? "已登录 · 未启用" : "Signed in · Off")
          : (isZh ? "已安装 · 未启用" : "Installed · Off");

  return (
    <ModalDialog
      open
      title={`${providerName} · ${labels.title}`}
      closeLabel={labels.close}
      size="md"
      onClose={onClose}
    >
      <div className={styles.choices}>
        {choice(ordinary, labels.api, labels.apiDescription)}
        {(plans.length > 0 || cliLink) && (
          <section className={styles.choices} aria-labelledby={headingId}>
            <h3 id={headingId} className={styles.heading}>
              {cliLink && plans.length === 0 ? (isZh ? "本地订阅账号接入" : "Local Subscription") : labels.subscription}
            </h3>
            {plans.map((preset) => choice(
              preset,
              preset.accessLabel,
              isZh ? preset.descZh : preset.descEn,
            ))}
            {cliLink && onSelectCli && (
              <button
                key={`cli:${cliLink.cliAgentId}`}
                type="button"
                className={styles.choice}
                autoFocus={focusPresetId === `cli:${cliLink.cliAgentId}`}
                onClick={() => onSelectCli(cliLink)}
              >
                <span className={styles.choiceHeader}>
                  <strong>{isZh ? cliLink.titleZh : cliLink.titleEn}</strong>
                  {cliStatusLabel && <span className={styles.reconfigure}>{cliStatusLabel}</span>}
                </span>
                <span className={styles.description}>
                  {cliSnapshot?.systemAccountLabel
                    ? `${isZh ? "当前系统账号：" : "System account: "}${cliSnapshot.systemAccountLabel}`
                    : (isZh ? cliLink.descZh : cliLink.descEn)}
                </span>
              </button>
            )}
          </section>
        )}
      </div>
    </ModalDialog>
  );
}
