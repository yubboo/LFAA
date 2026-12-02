// 创建工作树弹窗的「代理 [可选]」选择器：对标 Orca 结构，含顶部代理切换条、实时模型搜索、推理强度档位、快速档与聊天/终端双按钮。
// 关联：packages/client/ui-workspace/client/worktree/WorktreeDialog.tsx；运行环境：浏览器。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconAdjustmentsHorizontal,
  IconBolt,
  IconCheck,
  IconChevronDown,
  IconMessage,
  IconSearch,
  IconTerminal2,
} from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import { WorktreeQuickInstallStrip, type InstallableCliOption } from "./WorktreeQuickInstallStrip";
import dialogStyles from "./WorktreeDialog.module.css";
import styles from "./WorktreeAgentPicker.module.css";

export interface WorktreeAgentSelection {
  agentId: string;
  openMode: "chat" | "terminal";
  modelId: string | null;
  reasoningEffort: string | null;
  serviceTier: string | null;
}

interface AgentItem {
  id: string;
  cliId?: string;
  name: string;
  supportsChat: boolean;
  selectedModel?: string | null;
  selectedReasoningEffort?: string | null;
  selectedServiceTier?: string | null;
}

interface ModelOption {
  id: string;
  displayName: string;
  reasoningEfforts?: string[];
  serviceTiers?: Array<{ id: string; name: string }>;
}

const EFFORT_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Med",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
  ultra: "Ultra",
};

export function WorktreeAgentPicker({
  isZh,
  value,
  disabled,
  onChange,
}: {
  isZh: boolean;
  value: WorktreeAgentSelection;
  disabled: boolean;
  onChange: (next: WorktreeAgentSelection) => void;
}) {
  const [agents, setAgents] = useState<AgentItem[]>([
    { id: "xiaoyu", name: isZh ? "小鱼" : "Xiaoyu", supportsChat: true },
  ]);
  const [installableClis, setInstallableClis] = useState<InstallableCliOption[]>([]);
  const [modelsByCli, setModelsByCli] = useState<Record<string, ModelOption[]>>({});
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const loadAgents = useCallback((selectCliId?: string) => {
    void fetch("/api/cli-agents")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {
        agents?: Array<{
          id: string;
          name: string;
          installed?: boolean;
          enabled?: boolean;
          canAutoInstall?: boolean;
          supportsChat?: boolean;
          selectedModel?: string | null;
          selectedReasoningEffort?: string | null;
          selectedServiceTier?: string | null;
        }>;
      } | null) => {
        if (!data?.agents) return;
        const enabledClis: AgentItem[] = data.agents
          .filter((item) => item.installed && item.enabled)
          .map((item) => ({
            id: `cli:${item.id}`,
            cliId: item.id,
            name: item.name,
            supportsChat: Boolean(item.supportsChat),
            selectedModel: item.selectedModel ?? null,
            selectedReasoningEffort: item.selectedReasoningEffort ?? null,
            selectedServiceTier: item.selectedServiceTier ?? null,
          }));
        const nextAgents = [{ id: "xiaoyu", name: isZh ? "小鱼" : "Xiaoyu", supportsChat: true }, ...enabledClis];
        setAgents(nextAgents);
        setInstallableClis(
          data.agents
            .filter((item) => !item.installed && item.canAutoInstall)
            .sort((a, b) => Number(Boolean(b.supportsChat)) - Number(Boolean(a.supportsChat)))
            .map((item) => ({ id: item.id, name: item.name, supportsChat: Boolean(item.supportsChat) })),
        );
        if (selectCliId) {
          const matched = enabledClis.find((item) => item.cliId === selectCliId);
          if (matched) {
            onChange({
              agentId: matched.id,
              openMode: matched.supportsChat ? "chat" : "terminal",
              modelId: matched.selectedModel ?? null,
              reasoningEffort: matched.selectedReasoningEffort ?? null,
              serviceTier: matched.selectedServiceTier ?? null,
            });
          }
        }
      })
      .catch(() => undefined);
  }, [isZh, onChange]);

  useEffect(() => {
    loadAgents();
  }, [loadAgents]);

  const current = agents.find((a) => a.id === value.agentId) ?? agents[0]!;

  useEffect(() => {
    if (!open || !current.cliId || modelsByCli[current.cliId]) return;
    let alive = true;
    setLoadingModels(true);
    void fetch(`/api/cli-agents/${encodeURIComponent(current.cliId)}/models`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { models?: ModelOption[] } | null) => {
        if (!alive || !data?.models) return;
        setModelsByCli((prev) => ({ ...prev, [current.cliId!]: data.models! }));
      })
      .catch(() => undefined)
      .finally(() => { if (alive) setLoadingModels(false); });
    return () => { alive = false; };
  }, [current.cliId, modelsByCli, open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const models = current.cliId ? (modelsByCli[current.cliId] ?? []) : [];
  const filteredModels = useMemo(() => {
    const q = modelQuery.trim().toLowerCase();
    if (!q) return models;
    return models.filter((m) => m.displayName.toLowerCase().includes(q) || m.id.toLowerCase().includes(q));
  }, [modelQuery, models]);

  const activeModel = models.find((m) => m.id === value.modelId) ?? models[0] ?? null;
  const efforts = activeModel?.reasoningEfforts ?? [];
  const fastTier = activeModel?.serviceTiers?.find((t) => t.id === "priority") ?? activeModel?.serviceTiers?.[0] ?? null;
  const modeLabel = value.openMode === "terminal" ? (isZh ? "终端" : "Terminal") : (isZh ? "聊天" : "Chat");
  const summaryParts = [
    activeModel?.displayName,
    value.reasoningEffort ? (EFFORT_LABELS[value.reasoningEffort] ?? value.reasoningEffort) : null,
  ].filter(Boolean);

  return (
    <div className={dialogStyles.section} ref={wrapRef}>
      <div className={dialogStyles.sectionHeader}>
        <span className={dialogStyles.label}>
          {isZh ? "代理" : "Agent"}
          <span className={dialogStyles.optionalTag}>{isZh ? " [可选]" : " [optional]"}</span>
        </span>
        <span className={dialogStyles.mutedText} aria-hidden="true">
          <IconAdjustmentsHorizontal size={14} />
        </span>
      </div>
      <div className={styles.dropdownWrap}>
        <button
          type="button"
          className={styles.dropdownTrigger}
          disabled={disabled}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <span className={styles.dropdownTriggerMain}>
            <AgentBrandIcon agentId={current.id} size={16} />
            <span>{current.name}</span>
            <span className={dialogStyles.mutedText}>
              （{modeLabel}）{summaryParts.length > 0 ? ` · ${summaryParts.join(" · ")}` : ""}
            </span>
          </span>
          <IconChevronDown size={14} aria-hidden="true" />
        </button>

        {open && (
          <div className={styles.dropdownMenu} role="listbox" aria-label={isZh ? "选择代理与模型" : "Select agent and model"}>
            <div className={styles.agentTabRow}>
              {agents.map((item) => {
                const active = item.id === current.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.name}
                    title={item.name}
                    className={`${styles.agentIconTab} ${active ? styles.agentIconTabActive : ""}`}
                    onClick={() => {
                      setModelQuery("");
                      onChange({
                        agentId: item.id,
                        openMode: item.supportsChat ? value.openMode : "terminal",
                        modelId: item.selectedModel ?? null,
                        reasoningEffort: item.selectedReasoningEffort ?? null,
                        serviceTier: item.selectedServiceTier ?? null,
                      });
                    }}
                  >
                    <AgentBrandIcon agentId={item.id} size={17} />
                  </button>
                );
              })}
            </div>

            {current.cliId && (
              <>
                <div className={styles.searchWrap}>
                  <IconSearch size={13} className={styles.searchIcon} aria-hidden="true" />
                  <input
                    type="text"
                    className={styles.searchInput}
                    placeholder={isZh ? `搜索 ${current.name} 模型...` : `Search ${current.name} models...`}
                    value={modelQuery}
                    onChange={(e) => setModelQuery(e.target.value)}
                  />
                </div>
                <div className={styles.modelList}>
                  {loadingModels && models.length === 0 ? (
                    <span className={dialogStyles.mutedText}>{isZh ? "正在加载可用模型…" : "Loading models…"}</span>
                  ) : filteredModels.map((model) => {
                    const selected = (value.modelId ?? models[0]?.id) === model.id;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`${styles.dropdownOption} ${selected ? styles.dropdownOptionActive : ""}`}
                        onClick={() => onChange({ ...value, modelId: model.id })}
                      >
                        <span>{model.displayName}</span>
                        {selected && <IconCheck size={14} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {(efforts.length > 0 || fastTier) && (
              <div className={styles.effortRow}>
                <div className={styles.effortPills}>
                  <button
                    type="button"
                    className={`${styles.effortBtn} ${!value.reasoningEffort ? styles.effortBtnActive : ""}`}
                    onClick={() => onChange({ ...value, reasoningEffort: null })}
                  >
                    {isZh ? "默认" : "Default"}
                  </button>
                  {efforts.map((effort) => (
                    <button
                      key={effort}
                      type="button"
                      className={`${styles.effortBtn} ${value.reasoningEffort === effort ? styles.effortBtnActive : ""}`}
                      onClick={() => onChange({ ...value, reasoningEffort: effort })}
                    >
                      {EFFORT_LABELS[effort] ?? effort}
                    </button>
                  ))}
                </div>
                {fastTier && (
                  <button
                    type="button"
                    className={`${styles.fastBtn} ${value.serviceTier === fastTier.id ? styles.fastBtnActive : ""}`}
                    onClick={() => onChange({ ...value, serviceTier: value.serviceTier === fastTier.id ? null : fastTier.id })}
                  >
                    <IconBolt size={12} aria-hidden="true" />
                    <span>{isZh ? "快速" : "Fast"}</span>
                  </button>
                )}
              </div>
            )}

            <div className={styles.modeSwitchRow}>
              <button
                type="button"
                className={`${styles.modeBtn} ${value.openMode === "terminal" ? styles.modeBtnActive : ""}`}
                onClick={() => { onChange({ ...value, openMode: "terminal" }); setOpen(false); }}
              >
                <IconTerminal2 size={13} aria-hidden="true" />
                <span>{isZh ? "以终端方式打开" : "Open in terminal"}</span>
              </button>
              <button
                type="button"
                className={`${styles.modeBtn} ${value.openMode === "chat" ? styles.modeBtnActive : ""}`}
                disabled={!current.supportsChat}
                onClick={() => { onChange({ ...value, openMode: "chat" }); setOpen(false); }}
              >
                <IconMessage size={13} aria-hidden="true" />
                <span>{isZh ? "以聊天方式打开" : "Open in chat"}</span>
              </button>
            </div>

            <WorktreeQuickInstallStrip
              isZh={isZh}
              items={installableClis}
              onInstalled={(cliId) => loadAgents(cliId)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
