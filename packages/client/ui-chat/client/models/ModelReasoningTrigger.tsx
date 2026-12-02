// 统一的 Agent 与模型纯图标触发器：底栏只保留一个当前 Agent 品牌图标按钮，点击打开 Agent 单选切换 + 真实模型配置浮窗。
// 关联：packages/client/ui-chat/client/models/ModelReasoningPicker.tsx；运行环境：浏览器。
import { IconCheck, IconChevronDown, IconRefresh, IconX } from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import type { ModelCapabilityItem } from "../store/chat-types";
import { HoverTip } from "@lfaa/ui-primitives/client";
import { shortcutHint } from "@lfaa/ui-layout/client";
import styles from "./ModelReasoningPicker.module.css";

/** 渲染统一的 Agent + 模型纯品牌图标按钮：名称、当前模型与思考强度收进悬浮提示与无障碍属性。 */
export function ModelReasoningTrigger({
  isZh,
  isOpen,
  agentId = "xiaoyu",
  agentName,
  activeModelId,
  activeLevelLabel,
  reasoningMode,
  disabled = false,
  onToggle,
}: {
  isZh: boolean;
  isOpen: boolean;
  agentId?: string;
  agentName?: string;
  activeModelId: string;
  activeLevelLabel: string;
  reasoningMode: ModelCapabilityItem["reasoningMode"];
  compact?: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const displayAgent = agentName || (agentId === "xiaoyu" ? (isZh ? "小鱼" : "Xiaoyu") : agentId);
  const effortHint = reasoningMode === "effort" && activeLevelLabel
    ? activeLevelLabel
    : reasoningMode === "fixed"
      ? (isZh ? "深度思考" : "Thinking")
      : "";
  const summary = [displayAgent, activeModelId, effortHint].filter(Boolean).join(" · ");

  return (
    <HoverTip label={summary} shortcut={shortcutHint("composer.reasoning")} disabled={isOpen}>
      <button
        type="button"
        className={`${styles.triggerPill} ${styles.agentIconTrigger}`}
        data-agent-trigger="true"
        disabled={disabled}
        aria-label={isZh ? `切换 Agent 与模型：${displayAgent}` : `Agent & model: ${displayAgent}`}
        aria-description={[activeModelId, effortHint].filter(Boolean).join(" · ")}
        aria-expanded={isOpen}
        onClick={onToggle}
      >
        <AgentBrandIcon agentId={agentId} size={18} variant="badge" />
      </button>
    </HoverTip>
  );
}

/** 渲染模型浮窗顶部栏：左侧为可点击切换 Agent 的品牌按钮，右侧可选同步/刷新按钮。 */
export function ModelPopoverTopRow({
  isZh,
  agentId,
  agentName,
  onOpenAgents,
  syncAction,
}: {
  isZh: boolean;
  agentId: string;
  agentName: string;
  onOpenAgents: () => void;
  syncAction?: {
    busy: boolean;
    feedback: { tone: "success" | "error"; message?: string } | null;
    idleLabel: string;
    busyLabel: string;
    count: number;
    onSync: () => void;
  };
}) {
  return (
    <div className={styles.modelHeaderRow}>
      <button
        type="button"
        className={styles.agentHeaderSwitch}
        aria-label={isZh ? `切换 Agent（当前：${agentName}）` : `Switch Agent (current: ${agentName})`}
        onClick={onOpenAgents}
      >
        <AgentBrandIcon agentId={agentId} size={16} variant="badge" />
        <span>{agentName}</span>
        <IconChevronDown size={13} stroke={1.9} />
      </button>
      {syncAction && (
        <button
          type="button"
          className={`${styles.iconActionBtn} ${
            syncAction.feedback?.tone === "success"
              ? styles.syncBtnSuccess
              : syncAction.feedback?.tone === "error"
                ? styles.syncBtnError
                : ""
          }`}
          disabled={syncAction.busy}
          title={syncAction.feedback?.message || undefined}
          aria-live="polite"
          onClick={syncAction.onSync}
        >
          {syncAction.feedback?.tone === "success" && !syncAction.busy ? (
            <IconCheck size={12} stroke={2.2} />
          ) : syncAction.feedback?.tone === "error" && !syncAction.busy ? (
            <IconX size={12} stroke={2.2} />
          ) : (
            <IconRefresh size={12} stroke={1.9} className={syncAction.busy ? styles.spinIcon : undefined} />
          )}
          <span>
            {syncAction.busy
              ? syncAction.busyLabel
              : syncAction.feedback?.tone === "success"
                ? (isZh ? `已同步 · ${syncAction.count} 个` : `Synced · ${syncAction.count}`)
                : syncAction.feedback?.tone === "error"
                  ? (isZh ? "同步失败" : "Failed")
                  : syncAction.idleLabel}
          </span>
        </button>
      )}
    </div>
  );
}
