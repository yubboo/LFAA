// 渲染「模型管理」多提供商卡片网格：使用真实品牌 SVG 图标与克制的高级双层卡片布局，支持识别 API/套餐/本地订阅状态。
// 关联：packages/client/ui-chat/client/settings/AgentSettingsView.tsx；运行环境：浏览器。
import { useEffect, useState } from "react";
import { IconCheck, IconPlus } from "@tabler/icons-react";
import { ProviderBrandIcon } from "@lfaa/ui-icons/client";
import type { PublicLlmProfileItem } from "../store/chat-types";
import {
  fetchCliAgentsOverview,
  subscribeCliAgentsChanged,
  type CliAgentSnapshot,
} from "../settings/cli-agents-client";
import {
  findProfileForProvider,
  MODEL_PROVIDER_CATALOG,
  type ModelProviderPreset,
} from "./provider-catalog";
import { findProviderCliLink } from "./provider-cli-links";
import { getProviderPlans } from "./provider-plans";
import styles from "./ModelProviderGrid.module.css";

/** 汇总品牌的 API、套餐与本机 CLI 本地订阅配置状态，打开哪一步弹窗由设置页决定。 */
export function ModelProviderGrid({
  isZh,
  profiles,
  activeProfileId,
  onSelectProvider,
}: {
  isZh: boolean;
  profiles: PublicLlmProfileItem[];
  activeProfileId: string;
  onSelectProvider: (provider: ModelProviderPreset) => void;
}) {
  const [cliAgents, setCliAgents] = useState<CliAgentSnapshot[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void fetchCliAgentsOverview()
        .then((overview) => { if (alive) setCliAgents(overview.agents ?? []); })
        .catch(() => undefined);
    };
    load();
    const unsub = subscribeCliAgentsChanged((overview) => {
      if (!alive) return;
      if (overview) setCliAgents(overview.agents ?? []);
      else load();
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  return (
    <div className={styles.sectionWrap}>
      <div className={styles.grid} role="list" aria-label={isZh ? "模型提供商列表" : "Model Providers"}>
        {MODEL_PROVIDER_CATALOG.map((provider) => {
          // 同一个品牌卡片汇总标准 API、套餐档案与关联的官方 CLI 本地订阅状态。
          const matches = [provider, ...getProviderPlans(provider.id)]
            .map((preset) => findProfileForProvider(profiles, preset));
          const matched = matches.find((item) => item?.id === activeProfileId)
            ?? matches.find((item) => item?.hasApiKey)
            ?? matches.find(Boolean);
          const cliLink = findProviderCliLink(provider.id);
          const cliSnap = cliLink ? cliAgents.find((item) => item.id === cliLink.cliAgentId) ?? null : null;
          const cliReady = Boolean(cliSnap && cliSnap.installed && cliSnap.enabled);
          const apiConfigured = Boolean(matched && (matched.hasApiKey || matched.kind === "ollama"));
          const isActive = Boolean(matched && matched.id === activeProfileId);
          const isConfigured = apiConfigured || cliReady;
          const isCustomAdd = provider.id === "custom";
          const descText = apiConfigured && matched
            ? `${matched.model} · ${isZh ? provider.descZh : provider.descEn}`
            : cliReady && cliSnap
              ? (cliSnap.systemAccountLabel
                ? `${cliSnap.name} · ${cliSnap.systemAccountLabel}`
                : `${cliSnap.name} · ${isZh ? "本机订阅已启用" : "Local subscription enabled"}`)
              : (isZh ? provider.descZh : provider.descEn);

          return (
            <button
              key={provider.id}
              type="button"
              role="listitem"
              aria-label={isZh ? provider.nameZh : provider.nameEn}
              className={`${styles.card} ${isActive ? styles.cardActive : ""} ${isCustomAdd ? styles.cardDashed : ""}`}
              onClick={() => onSelectProvider(provider)}
            >
              <div className={styles.cardTop}>
                <span className={styles.logoBox} aria-hidden="true">
                  {isCustomAdd
                    ? <IconPlus size={18} stroke={1.9} />
                    : <ProviderBrandIcon providerId={provider.id} size={20} />}
                </span>

                <div className={styles.cardHeaderMeta}>
                  <span className={styles.cardTitle}>{isZh ? provider.nameZh : provider.nameEn}</span>
                  {cliLink && (
                    <span className={styles.subHint}>{isZh ? "API · 本地订阅" : "API · Local CLI"}</span>
                  )}
                </div>

                {isActive ? (
                  <span className={styles.activeBadge} aria-label={isZh ? "当前使用" : "Active"}>
                    <IconCheck size={11} stroke={2.4} aria-hidden="true" />
                    <span>{isZh ? "使用中" : "Active"}</span>
                  </span>
                ) : isConfigured ? (
                  <span className={styles.configuredBadge} title={isZh ? "已配置可用" : "Configured"}>
                    <span className={styles.configuredDot} />
                    <span>{isZh ? "已配置" : "Ready"}</span>
                  </span>
                ) : null}
              </div>

              <span className={styles.cardDesc}>{descText}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
