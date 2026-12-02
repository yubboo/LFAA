// 外部 CLI 智能体专属模型与推理强度选择器：仅在选中 Codex / Claude Code / Antigravity 等 CLI 时渲染，严格按模型真实能力展示档位与加速开关。
// 关联：packages/client/ui-chat/client/models/ModelReasoningPicker.tsx；运行环境：浏览器。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconCheck, IconChevronRight, IconSettings } from "@tabler/icons-react";
import { PopoverCard, StepSliderPopover } from "@lfaa/ui-primitives/client";
import type { ReasoningLevelOption } from "../store/chat-types";
import type { TeamMemberOption } from "../composer/SessionMembersPicker";
import {
  fetchCliAgentModels,
  fetchCliAgentsOverview,
  readCachedCliAgentModels,
  requestCliAgentsSettingsTab,
  subscribeCliAgentsChanged,
  updateCliAgentConfig,
  type CliAgentModelOption,
  type CliAgentSnapshot,
} from "../settings/cli-agents-client";
import { provideComposerCommand } from "../composer/composer-commands";
import {
  describeCliModel,
  formatAgentFallbackName,
  formatCliEffortLabel,
  formatServiceTierTooltip,
  groupCliModels,
} from "./cli-agent-model-labels";
import { AgentSingleSelectPopover } from "./AgentSingleSelectPanel";
import { ModelPopoverTopRow, ModelReasoningTrigger } from "./ModelReasoningTrigger";
import styles from "./ModelReasoningPicker.module.css";

type CliPickerPanelMode = "closed" | "models" | "agents" | "reasoning";

/** 渲染当前外部 CLI 智能体的真实模型目录、单选 Agent 切换、刷新按钮、真实思考档位与加速开关。 */
export function CliAgentModelPicker({
  isZh,
  agentId,
  agentOptions = [],
  disabled = false,
  reasoningLevel,
  compact = false,
  panelMode,
  onChangePanelMode: setPanelMode,
  onSelectAgent,
  onOpenSettings,
}: {
  isZh: boolean;
  agentId: string;
  agentOptions?: TeamMemberOption[];
  disabled?: boolean;
  reasoningLevel: ReasoningLevelOption;
  compact?: boolean;
  panelMode: CliPickerPanelMode;
  onChangePanelMode: (next: CliPickerPanelMode) => void;
  onSelectAgent?: (agentId: string) => void;
  onOpenSettings: () => void;
}) {
  const initialCached = readCachedCliAgentModels(agentId);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [agent, setAgent] = useState<CliAgentSnapshot | null>(null);
  const [models, setModels] = useState<CliAgentModelOption[]>(() => initialCached?.models ?? []);
  const [source, setSource] = useState<"live" | "builtin">(() => initialCached?.source ?? "live");
  const [selectedModel, setSelectedModel] = useState<string | null>(() => initialCached?.selectedModel ?? null);
  const [selectedEffort, setSelectedEffort] = useState<string | null>(() => initialCached?.selectedReasoningEffort ?? null);
  const [selectedServiceTier, setSelectedServiceTier] = useState<string | null>(() => initialCached?.selectedServiceTier ?? null);
  const [loading, setLoading] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ tone: "success" | "error"; message?: string } | null>(null);

  const loadModels = useCallback(async (refresh = false) => {
    setLoading(true);
    if (refresh) setSyncFeedback(null);
    try {
      const result = await fetchCliAgentModels(agentId, { refresh });
      setModels(result.models);
      setSource(result.source);
      setSelectedModel(result.selectedModel);
      setSelectedEffort(result.selectedReasoningEffort);
      setSelectedServiceTier(result.selectedServiceTier);
      if (refresh) setSyncFeedback({ tone: "success" });
    } catch (error) {
      setSyncFeedback({ tone: "error", message: error instanceof Error ? error.message : String(error) });
    } finally {
      setLoading(false);
    }
  }, [agentId]);

  useEffect(() => {
    let alive = true;
    const applyOverview = (list: CliAgentSnapshot[]) => {
      if (!alive) return;
      const found = list.find((item) => item.id === agentId) ?? null;
      setAgent(found);
      if (found) {
        setSelectedModel(found.selectedModel ?? null);
        setSelectedEffort(found.selectedReasoningEffort ?? null);
        setSelectedServiceTier(found.selectedServiceTier ?? null);
      }
    };
    const refreshOverview = () => void fetchCliAgentsOverview().then((o) => applyOverview(o.agents)).catch(() => undefined);
    refreshOverview();
    const unsub = subscribeCliAgentsChanged((o) => (o ? applyOverview(o.agents) : refreshOverview()));
    return () => {
      alive = false;
      unsub();
    };
  }, [agentId]);

  useEffect(() => {
    setSyncFeedback(null);
    const cached = readCachedCliAgentModels(agentId);
    if (cached) {
      setModels(cached.models);
      setSource(cached.source);
      return;
    }
    setModels([]);
    void loadModels(false);
  }, [agentId, loadModels]);

  useEffect(() => {
    if (panelMode === "closed") {
      setSyncFeedback(null);
      return;
    }
    if (syncFeedback?.tone !== "success") return;
    const timer = window.setTimeout(() => setSyncFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [panelMode, syncFeedback]);

  const activeModel = useMemo(() => {
    if (selectedModel) {
      const matched = models.find((item) => item.id === selectedModel);
      if (matched) return matched;
    }
    return models.find((item) => item.isDefault) ?? models[0] ?? null;
  }, [models, selectedModel]);

  // 严格按当前模型真实返回的 supportedReasoningEfforts 生成档位，不做人为裁剪。
  const effortLevels = useMemo(
    () => (activeModel?.reasoningEfforts ?? []).filter(Boolean),
    [activeModel?.reasoningEfforts],
  );
  const levelOptions = useMemo(
    () => effortLevels.map((id) => ({ id, label: formatCliEffortLabel(id, isZh, effortLevels) })),
    [effortLevels, isZh],
  );
  const modelSections = useMemo(
    () => groupCliModels(agentId, models, isZh),
    [agentId, isZh, models],
  );
  const effectiveEffort = useMemo(() => {
    if (selectedEffort && effortLevels.includes(selectedEffort)) return selectedEffort;
    if (activeModel?.defaultReasoningEffort && effortLevels.includes(activeModel.defaultReasoningEffort)) {
      return activeModel.defaultReasoningEffort;
    }
    if (effortLevels.includes(reasoningLevel)) return reasoningLevel;
    return effortLevels[0] ?? "";
  }, [activeModel?.defaultReasoningEffort, effortLevels, reasoningLevel, selectedEffort]);

  // 仅当当前模型真实具备 serviceTiers（如 Codex priority / Fast）时暴露闪电加速开关。
  const fastTier = useMemo(() => {
    const tiers = activeModel?.serviceTiers ?? [];
    return tiers.find((t) => t.id === "priority") ?? tiers[0] ?? null;
  }, [activeModel?.serviceTiers]);
  const fastActive = Boolean(fastTier && selectedServiceTier === fastTier.id);

  const activeLevelLabel = levelOptions.find((item) => item.id === effectiveEffort)?.label ?? "";
  const supportsEffort = levelOptions.length >= 2;
  const agentName = agent?.name ?? formatAgentFallbackName(agentId);
  const activeAccountLabel = agent?.activeAccountId
    ? agent.accounts.find((acc) => acc.id === agent.activeAccountId)?.label ?? null
    : null;
  const triggerModelLabel = activeModel?.displayName
    ?? selectedModel
    ?? (isZh ? `${agentName} 默认` : `${agentName} default`);

  useEffect(() => {
    return provideComposerCommand("reasoning", () => {
      setPanelMode(supportsEffort ? "reasoning" : "models");
    });
  }, [supportsEffort]);

  const persistPatch = (patch: Partial<{ selectedModel: string | null; selectedReasoningEffort: string | null; selectedServiceTier: string | null }>) => {
    void updateCliAgentConfig(agentId, patch).catch((error) => {
      setSyncFeedback({ tone: "error", message: error instanceof Error ? error.message : String(error) });
    });
  };

  const handleSelectModel = (model: CliAgentModelOption) => {
    setSelectedModel(model.id);
    const nextPatch: {
      selectedModel: string;
      selectedReasoningEffort?: string | null;
      selectedServiceTier?: string | null;
    } = { selectedModel: model.id };

    // 若新模型不支持原先的思考档位或加速服务档，立即对齐到新模型真实能力。
    const nextEfforts = model.reasoningEfforts ?? [];
    if (selectedEffort && nextEfforts.length > 0 && !nextEfforts.includes(selectedEffort)) {
      const fallbackEffort = model.defaultReasoningEffort && nextEfforts.includes(model.defaultReasoningEffort)
        ? model.defaultReasoningEffort
        : nextEfforts[0] ?? null;
      setSelectedEffort(fallbackEffort);
      nextPatch.selectedReasoningEffort = fallbackEffort;
    }
    const nextTiers = model.serviceTiers ?? [];
    if (selectedServiceTier && !nextTiers.some((t) => t.id === selectedServiceTier)) {
      setSelectedServiceTier(null);
      nextPatch.selectedServiceTier = null;
    }

    setPanelMode("closed");
    persistPatch(nextPatch);
  };

  const handleSelectEffort = (nextLevel: string) => {
    setSelectedEffort(nextLevel);
    persistPatch({ selectedReasoningEffort: nextLevel });
  };

  const handleToggleFast = () => {
    if (!fastTier) return;
    const nextTier = fastActive ? null : fastTier.id;
    setSelectedServiceTier(nextTier);
    persistPatch({ selectedServiceTier: nextTier });
  };

  const fastToggle = fastTier
    ? { active: fastActive, ...formatServiceTierTooltip(fastTier, isZh), onToggle: handleToggleFast }
    : undefined;

  return (
    <div ref={anchorRef} className={styles.anchor}>
      <ModelReasoningTrigger
        isZh={isZh}
        isOpen={panelMode !== "closed"}
        agentId={`cli:${agentId}`}
        agentName={agentName}
        activeModelId={triggerModelLabel}
        activeLevelLabel={supportsEffort ? activeLevelLabel : ""}
        reasoningMode={supportsEffort ? "effort" : "none"}
        compact={compact}
        disabled={disabled}
        onToggle={() => setPanelMode(panelMode === "closed" ? "models" : "closed")}
      />

      <PopoverCard
        open={panelMode === "models"}
        label={isZh ? `${agentName} 模型` : `${agentName} models`}
        placement="top-end"
        className={styles.pickerPopover ?? ""}
        anchorRef={anchorRef}
        onClose={() => setPanelMode("closed")}
      >
        <div className={styles.modelPopoverCard}>
          <ModelPopoverTopRow
            isZh={isZh}
            agentId={`cli:${agentId}`}
            agentName={agentName}
            onOpenAgents={() => setPanelMode("agents")}
            {...(agentId === "codex" || agentId === "agy" ? {
              syncAction: {
                busy: loading,
                feedback: syncFeedback,
                idleLabel: isZh ? "刷新模型" : "Refresh",
                busyLabel: isZh ? "获取中…" : "Loading…",
                count: models.length,
                onSync: () => void loadModels(true),
              },
            } : {})}
          />

          {syncFeedback?.tone === "error" && syncFeedback.message && (
            <div className={styles.syncErrorHint} role="alert">{syncFeedback.message}</div>
          )}

          <div className={styles.modelSubHeaderRow}>
            <span className={styles.modelGroupLabel}>
              {activeAccountLabel ?? (isZh ? "系统默认登录" : "System default")}
            </span>
            <span className={styles.protocolTag}>
              {source === "live" ? (isZh ? "实时模型" : "Live") : (isZh ? "CLI 别名" : "CLI Alias")}
            </span>
          </div>

          <div className={styles.modelList}>
            {loading && models.length === 0 ? (
              <div className={styles.staticInfoRow}>
                {isZh ? `正在从 ${agentName} 获取可用模型…` : `Loading models from ${agentName}…`}
              </div>
            ) : models.length === 0 ? (
              <div className={styles.staticInfoRow}>
                {isZh ? `${agentName} 将使用本机默认模型` : `${agentName} uses its local default model`}
              </div>
            ) : (
              modelSections.map((section) => (
                <div key={section.key} className={styles.modelSection} role="group" aria-label={section.label}>
                  <div className={styles.modelSectionLabel}>{section.label}</div>
                  {section.items.map((item) => {
                    const selected = activeModel?.id === item.id;
                    const subtitle = describeCliModel(item, isZh);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`${styles.modelItem} ${selected ? styles.modelItemActive : ""}`}
                        onClick={() => handleSelectModel(item)}
                      >
                        <div className={styles.modelMeta}>
                          <span>{item.displayName}</span>
                          {subtitle && <span className={styles.modelCap}>{subtitle}</span>}
                        </div>
                        {selected && <IconCheck size={15} stroke={2} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className={styles.popoverDivider} />

          {supportsEffort ? (
            <button
              type="button"
              className={styles.popoverFooterBtn}
              onClick={() => setPanelMode("reasoning")}
            >
              <span>
                {isZh
                  ? `推理强度：${activeLevelLabel}${fastActive ? " · 加速" : ""}`
                  : `Reasoning: ${activeLevelLabel}${fastActive ? " · Fast" : ""}`}
              </span>
              <IconChevronRight size={13} stroke={1.9} />
            </button>
          ) : !loading && models.length > 0 ? (
            <div className={styles.staticInfoRow}>
              {isZh ? "当前模型不支持独立推理强度档位" : "No separate reasoning effort options"}
            </div>
          ) : null}

          <div className={styles.popoverDivider} />

          <button
            type="button"
            className={styles.popoverFooterBtn}
            onClick={() => { requestCliAgentsSettingsTab(); setPanelMode("closed"); onOpenSettings(); }}
          >
            <span>{isZh ? "管理 CLI 代理..." : "Manage CLI Agents..."}</span>
            <IconSettings size={13} stroke={1.8} />
          </button>
        </div>
      </PopoverCard>

      <AgentSingleSelectPopover
        open={panelMode === "agents"}
        anchorRef={anchorRef}
        isZh={isZh}
        options={agentOptions}
        activeAgentId={`cli:${agentId}`}
        onClose={() => setPanelMode("closed")}
        onBack={() => setPanelMode("models")}
        onSelectAgent={(nextId) => { if (nextId !== `cli:${agentId}`) onSelectAgent?.(nextId); setPanelMode("models"); }}
        onOpenSettings={() => { requestCliAgentsSettingsTab(); setPanelMode("closed"); onOpenSettings(); }}
      />

      <PopoverCard
        open={panelMode === "reasoning" && supportsEffort}
        label={isZh ? "选择推理强度" : "Select Reasoning Intensity"}
        placement="top-end"
        className={styles.pickerPopover ?? ""}
        anchorRef={anchorRef}
        onClose={() => setPanelMode("closed")}
      >
        <StepSliderPopover
          options={levelOptions}
          value={effectiveEffort}
          subtitle={triggerModelLabel}
          onSubtitleClick={() => setPanelMode("models")}
          resetLabel={isZh ? "恢复默认强度" : "Reset default effort"}
          fastToggle={fastToggle}
          onReset={() => {
            const def = activeModel?.defaultReasoningEffort;
            const fallback = def && effortLevels.includes(def) ? def : (effortLevels[0] ?? "medium");
            handleSelectEffort(fallback);
            if (selectedServiceTier) {
              setSelectedServiceTier(null);
              persistPatch({ selectedServiceTier: null });
            }
          }}
          onChange={handleSelectEffort}
        />
      </PopoverCard>
    </div>
  );
}
