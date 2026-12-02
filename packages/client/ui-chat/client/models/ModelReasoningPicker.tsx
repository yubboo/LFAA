// 浏览器端聊天输入栏的模型选择器，连接当前模型档案、品牌切换和思考强度调节。
import { useEffect, useMemo, useRef, useState } from "react";
import { IconChevronLeft, IconChevronRight, IconSettings } from "@tabler/icons-react";
import { PopoverCard, StepSliderPopover } from "@lfaa/ui-primitives/client";
import { describeTokenPlanModel } from "@lfaa/llm/token-plan";
import { describeArkModelLine } from "@lfaa/llm/ark-plan";
import type { PublicLlmProfileItem, ReasoningLevelOption } from "../store/chat-types";
import type { TeamMemberOption } from "../composer/SessionMembersPicker";
import { arkModelMessages } from "../locales";
import { getProtocolShortLabel } from "./provider-catalog";
import { ModelOptionRow, ProfileSlotRow } from "./ModelReasoningList";
import { provideComposerCommand } from "../composer/composer-commands";
import {
  buildBrandModels,
  buildLevelOptions,
  buildModelSections,
  describeModelCapability,
  filterConfiguredProfiles,
  resolveActiveModelCap,
  resolveActiveModelId,
  resolveActiveProfile,
  resolveArkModel,
  resolveArkPlan,
  resolveEffectiveReasoning,
  resolveResetReasoning,
} from "./model-reasoning-options";
import { AgentSingleSelectPopover } from "./AgentSingleSelectPanel";
import { requestCliAgentsSettingsTab } from "../settings/cli-agents-client";
import { ModelPopoverTopRow, ModelReasoningTrigger } from "./ModelReasoningTrigger";
import { CliAgentModelPicker } from "./CliAgentModelPicker";
import styles from "./ModelReasoningPicker.module.css";

export type PickerPanelMode = "closed" | "models" | "agents" | "brands" | "reasoning";

interface ModelReasoningPickerProps {
  isZh: boolean;
  profiles: PublicLlmProfileItem[];
  activeProfileId: string;
  agentOptions?: TeamMemberOption[];
  activeAgentId?: string;
  disabled?: boolean;
  reasoningLevel: ReasoningLevelOption;
  compact?: boolean;
  onSelectAgent?: (agentId: string) => void;
  onSelectProfile: (profileId: string) => void;
  onSelectBrandModel: (profileId: string, modelId: string) => void;
  onRefreshBrandModels: (profileId: string) => Promise<void>;
  onSelectReasoning: (level: ReasoningLevelOption) => void;
  onOpenSettings: () => void;
}

/** 统一管理底栏单个品牌图标入口：浮窗开关状态由父层持有，在内置与外部 CLI Agent 间切换时浮窗保持稳定不消失。 */
export function ModelReasoningPicker(props: ModelReasoningPickerProps) {
  const [panelMode, setPanelMode] = useState<PickerPanelMode>("closed");
  const activeAgentId = props.activeAgentId || "xiaoyu";
  if (activeAgentId.startsWith("cli:")) {
    const cliMode = panelMode === "brands" ? "models" : panelMode;
    return (
      <CliAgentModelPicker
        isZh={props.isZh}
        agentId={activeAgentId.slice(4)}
        agentOptions={props.agentOptions ?? []}
        disabled={Boolean(props.disabled)}
        reasoningLevel={props.reasoningLevel}
        compact={Boolean(props.compact)}
        panelMode={cliMode}
        onChangePanelMode={(next) => setPanelMode(next)}
        {...(props.onSelectAgent ? { onSelectAgent: props.onSelectAgent } : {})}
        onOpenSettings={props.onOpenSettings}
      />
    );
  }
  return <ApiModelReasoningPicker {...props} activeAgentId={activeAgentId} panelMode={panelMode} onChangePanelMode={setPanelMode} />;
}

function ApiModelReasoningPicker({
  isZh,
  profiles,
  activeProfileId,
  agentOptions = [],
  activeAgentId = "xiaoyu",
  disabled = false,
  reasoningLevel,
  compact = false,
  panelMode,
  onChangePanelMode: setPanelMode,
  onSelectAgent,
  onSelectProfile,
  onSelectBrandModel,
  onRefreshBrandModels,
  onSelectReasoning,
  onOpenSettings,
}: ModelReasoningPickerProps & {
  panelMode: PickerPanelMode;
  onChangePanelMode: (next: PickerPanelMode) => void;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ tone: "success" | "error"; message?: string } | null>(null);

  // 成功反馈短暂显示，浮窗关闭或组件卸载时清理反馈与计时器。
  useEffect(() => {
    if (panelMode === "closed") {
      setSyncFeedback(null);
      return;
    }
    if (syncFeedback?.tone !== "success") return;
    const timer = window.setTimeout(() => setSyncFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [panelMode, syncFeedback]);

  // 仅加载在设置中心完成配置或已填凭据的提供商
  const configuredProfiles = useMemo(
    () => filterConfiguredProfiles(profiles),
    [profiles],
  );

  const activeProfile = resolveActiveProfile(configuredProfiles, activeProfileId);
  const arkPlan = resolveArkPlan(activeProfile);
  const arkModel = resolveArkModel(activeProfile, arkPlan);
  const arkLabels = arkModelMessages[isZh ? "zh" : "en"];

  // 使用当前档案下发的模型清单，让选择器与发送路由共用同一份能力信息。
  const brandModels = useMemo(
    () => buildBrandModels(activeProfile, arkPlan).map((item) => {
      // 套餐模型的副标题显示「品牌 · 能力」的中英文对应文案。
      const label = describeTokenPlanModel(item.id, isZh) ?? describeArkModelLine(item.id, isZh);
      return label ? { ...item, displayName: label } : item;
    }),
    [activeProfile, arkPlan, isZh],
  );

  const activeModelId = resolveActiveModelId(arkModel, brandModels, activeProfile);

  const activeModelCap = resolveActiveModelCap(brandModels, activeModelId);

  // 模型按用途分组：语言 / 视觉（图像与视频）/ 语音，避免所有模型挤在一个长列表里。
  const modelSections = useMemo(() => buildModelSections(brandModels, isZh), [brandModels, isZh]);

  // 只有模型支持多档强度才生成滑块选项。方舟的 minimal 若可关闭思考则显示「关闭」。
  const levelOptions = useMemo(
    () => buildLevelOptions({ activeModelCap, arkModel, arkLabels, isZh }),
    [activeModelCap.reasoningLevels, activeModelCap.reasoningMode, arkLabels, arkModel, isZh],
  );

  // 切换模型后优先保留仍受支持的档位，否则用该模型的默认档。
  const effectiveReasoning = resolveEffectiveReasoning(levelOptions, reasoningLevel, activeModelCap);
  const activeLevelLabel = levelOptions.find((o) => o.id === effectiveReasoning)?.label ?? "";

  // 快捷键「选择推理强度」：支持档位时直接打开强度面板，否则落到模型列表。
  useEffect(() => {
    if (!activeProfile) return;
    return provideComposerCommand("reasoning", () => {
      setPanelMode(activeModelCap.reasoningMode === "effort" ? "reasoning" : "models");
    });
  }, [activeModelCap.reasoningMode, activeProfile]);

  const activeAgentName = agentOptions.find((item) => item.id === activeAgentId)?.name
    ?? (activeAgentId === "xiaoyu" ? (isZh ? "小鱼" : "Xiaoyu") : activeAgentId);

  return (
    <div ref={anchorRef} className={styles.anchor}>
      <ModelReasoningTrigger
        isZh={isZh}
        isOpen={panelMode !== "closed"}
        agentId={activeAgentId}
        agentName={activeAgentName}
        activeModelId={activeProfile ? activeModelId : (isZh ? "未配置模型" : "Not configured")}
        activeLevelLabel={activeProfile ? activeLevelLabel : ""}
        reasoningMode={activeProfile ? activeModelCap.reasoningMode : "none"}
        compact={compact}
        disabled={disabled}
        onToggle={() => setPanelMode(panelMode === "closed" ? "models" : "closed")}
      />

      {/* 选模视图展示当前档案的模型，头部可一键单选切换 Agent。 */}
      <PopoverCard
        open={panelMode === "models"}
        label={isZh ? "选择模型" : "Select model"}
        placement="top-end"
        className={styles.pickerPopover ?? ""}
        anchorRef={anchorRef}
        onClose={() => setPanelMode("closed")}
      >
        <div className={styles.modelPopoverCard}>
          <ModelPopoverTopRow
            isZh={isZh}
            agentId={activeAgentId}
            agentName={activeAgentName}
            onOpenAgents={() => setPanelMode("agents")}
            {...(activeProfile ? {
              syncAction: {
                busy: refreshing,
                feedback: syncFeedback,
                idleLabel: activeProfile.kind === "ollama" ? (isZh ? "同步本地" : "Sync Local") : (isZh ? "同步官方" : "Sync"),
                busyLabel: isZh ? "同步中…" : "Syncing…",
                count: brandModels.length,
                onSync: () => {
                  setRefreshing(true);
                  setSyncFeedback(null);
                  void onRefreshBrandModels(activeProfile.id)
                    .then(() => setSyncFeedback({ tone: "success" }))
                    .catch((err) => setSyncFeedback({ tone: "error", message: err instanceof Error ? err.message : String(err) }))
                    .finally(() => setRefreshing(false));
                },
              },
            } : {})}
          />

          {syncFeedback?.tone === "error" && syncFeedback.message && (
            <div className={styles.syncErrorHint} role="alert">{syncFeedback.message}</div>
          )}

          {activeProfile ? (
            <>
              <div className={styles.modelSubHeaderRow}>
                <span className={styles.modelGroupLabel}>
                  {activeProfile.name}
                  {arkPlan ? (isZh ? " · 方舟目录" : " · Ark") : ""}
                </span>
                <span className={styles.protocolTag}>{getProtocolShortLabel(activeProfile.apiProtocol)}</span>
              </div>
              <div className={styles.modelList}>
                {modelSections.map((section) => (
                  <div key={section.key} className={styles.modelSection} role="group" aria-label={section.label}>
                    <div className={styles.modelSectionLabel}>{section.label}</div>
                    {section.items.map((item) => (
                      <ModelOptionRow
                        key={item.id}
                        item={item}
                        selected={item.id === activeModelId}
                        arkPlan={arkPlan}
                        arkLabels={arkLabels}
                        onSelect={() => {
                          onSelectBrandModel(activeProfile.id, item.id);
                          setPanelMode("closed");
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className={styles.staticInfoRow}>
              {isZh ? "尚未配置 API 模型，可点击下方配置或点击顶部切换其他 Agent" : "No API model configured yet"}
            </div>
          )}

          <div className={styles.popoverDivider} />

          {activeProfile && (activeModelCap.reasoningMode === "effort" ? (
            <button
              type="button"
              className={styles.popoverFooterBtn}
              onClick={() => setPanelMode("reasoning")}
            >
              <span>{isZh ? `推理强度：${activeLevelLabel}` : `Reasoning: ${activeLevelLabel}`}</span>
              <IconChevronRight size={13} stroke={1.9} />
            </button>
          ) : activeModelCap.reasoningMode === "fixed" ? (
            <div className={styles.staticInfoRow}>
              {arkPlan
                ? arkLabels.supported
                : (isZh ? "思考模式：官方原生固定开启（无多档强度）" : "Reasoning: Fixed native thinking")}
            </div>
          ) : activeModelCap.modelKind && activeModelCap.modelKind !== "chat" ? (
            <div className={styles.staticInfoRow}>
              {describeModelCapability(activeModelCap.modelKind, isZh)}
            </div>
          ) : (
            <div className={styles.staticInfoRow}>
              {arkModel?.status === "routed"
                ? arkLabels.routedReasoning
                : arkPlan ? arkLabels.unknownReasoning
                  : (isZh ? "当前模型为标准对话模型（无思考强度选项）" : "Standard model (no reasoning effort options)")}
            </div>
          ))}

          {configuredProfiles.length > 0 && (
            <button
              type="button"
              className={styles.popoverFooterBtn}
              onClick={() => setPanelMode("brands")}
            >
              <span>{isZh ? `模型管理（${configuredProfiles.length} 个已配置品牌）` : `Model Manager (${configuredProfiles.length})`}</span>
              <IconChevronRight size={13} stroke={1.9} />
            </button>
          )}

          <div className={styles.popoverDivider} />

          {/* 仅此一项跳转至设置中心进行新品牌首次配置 */}
          <button
            type="button"
            className={styles.popoverFooterBtn}
            onClick={() => { setPanelMode("closed"); onOpenSettings(); }}
          >
            <span>{isZh ? "配置模型卡片..." : "Configure Model Cards..."}</span>
            <IconSettings size={13} stroke={1.8} />
          </button>
        </div>
      </PopoverCard>

      <AgentSingleSelectPopover
        open={panelMode === "agents"}
        anchorRef={anchorRef}
        isZh={isZh}
        options={agentOptions}
        activeAgentId={activeAgentId}
        onClose={() => setPanelMode("closed")}
        onBack={() => setPanelMode("models")}
        onSelectAgent={(nextId) => {
          if (nextId !== activeAgentId) onSelectAgent?.(nextId);
          setPanelMode("models");
        }}
        onOpenSettings={() => {
          requestCliAgentsSettingsTab();
          setPanelMode("closed");
          onOpenSettings();
        }}
      />

      {/* 视图 2：浮窗原地「模型管理」卡槽，切换不同已配置品牌 */}
      <PopoverCard
        open={panelMode === "brands"}
        label={isZh ? "模型管理" : "Model Manager"}
        placement="top-end"
        className={styles.pickerPopover ?? ""}
        anchorRef={anchorRef}
        onClose={() => setPanelMode("closed")}
      >
        <div className={styles.modelPopoverCard}>
          <div className={styles.modelHeaderRow}>
            <button
              type="button"
              className={styles.iconActionBtn}
              onClick={() => setPanelMode("models")}
            >
              <IconChevronLeft size={13} stroke={1.9} />
              <span>{isZh ? "返回模型列表" : "Back"}</span>
            </button>
            <span className={styles.modelHeader}>{isZh ? "模型管理" : "Model Slots"}</span>
          </div>

          <div className={styles.modelGroupLabel}>{isZh ? "切换已配置品牌卡槽" : "Configured Providers"}</div>
          <div className={styles.modelList}>
            {configuredProfiles.map((p) => (
              <ProfileSlotRow
                key={p.id}
                profile={p}
                current={p.id === activeProfile?.id}
                onSelect={() => {
                  onSelectProfile(p.id);
                  setPanelMode("models");
                }}
              />
            ))}
          </div>

          <div className={styles.popoverDivider} />
          <button
            type="button"
            className={styles.popoverFooterBtn}
            onClick={() => { setPanelMode("closed"); onOpenSettings(); }}
          >
            <span>{isZh ? "配置模型卡片..." : "Configure Model Cards..."}</span>
            <IconSettings size={13} stroke={1.8} />
          </button>
        </div>
      </PopoverCard>

      {/* 视图 3：仅在支持真实 reasoning_effort 的模型上启用滑块调节 */}
      <PopoverCard
        open={panelMode === "reasoning" && activeModelCap.reasoningMode === "effort"}
        label={isZh ? "选择推理强度" : "Select Reasoning Intensity"}
        placement="top-end"
        className={styles.pickerPopover ?? ""}
        anchorRef={anchorRef}
        onClose={() => setPanelMode("closed")}
      >
        <StepSliderPopover
          options={levelOptions}
          value={effectiveReasoning}
          subtitle={activeModelId}
          onSubtitleClick={() => setPanelMode("models")}
          resetLabel={isZh ? "恢复官方默认强度" : "Reset default effort"}
          onReset={() => onSelectReasoning(resolveResetReasoning(levelOptions, activeModelCap))}
          onChange={(nextLevel) => onSelectReasoning(nextLevel)}
        />
      </PopoverCard>
    </div>
  );
}
