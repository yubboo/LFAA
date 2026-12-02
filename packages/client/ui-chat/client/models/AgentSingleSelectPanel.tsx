// 图一风格的极简单选 Agent 列表视图：纯图标 + 名称 + 选中勾 + 折叠「更多 Agent」，点选即切，无多选与分工表单。
// 关联：packages/client/ui-chat/client/models/ModelReasoningPicker.tsx、CliAgentModelPicker.tsx；运行环境：浏览器。
import { useEffect, useState, type RefObject } from "react";
import { IconCheck, IconChevronDown, IconChevronLeft, IconChevronRight, IconExclamationMark } from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import { PopoverCard } from "@lfaa/ui-primitives/client";
import type { TeamMemberOption } from "../composer/SessionMembersPicker";
import { fetchCliAgentsOverview, type CliAgentSnapshot } from "../settings/cli-agents-client";
import styles from "./ModelReasoningPicker.module.css";

/** 在统一浮窗内渲染纯单选 Agent 切换弹窗（含可折叠的未安装/未启用更多 Agent）。 */
export function AgentSingleSelectPopover({
  open,
  anchorRef,
  isZh,
  options,
  activeAgentId,
  onClose,
  onBack,
  onSelectAgent,
  onOpenSettings,
}: {
  open: boolean;
  anchorRef: RefObject<HTMLDivElement | null>;
  isZh: boolean;
  options: TeamMemberOption[];
  activeAgentId: string;
  onClose: () => void;
  onBack: () => void;
  onSelectAgent: (agentId: string) => void;
  onOpenSettings: () => void;
}) {
  return (
    <PopoverCard
      open={open}
      label={isZh ? "切换 Agent" : "Switch Agent"}
      placement="top-end"
      className={styles.pickerPopover ?? ""}
      anchorRef={anchorRef}
      onClose={onClose}
    >
      <AgentSingleSelectPanel
        isZh={isZh}
        options={options}
        activeAgentId={activeAgentId}
        onBack={onBack}
        onSelectAgent={onSelectAgent}
        onOpenSettings={onOpenSettings}
      />
    </PopoverCard>
  );
}

/** 渲染纯单选 Agent 列表内容。 */
export function AgentSingleSelectPanel({
  isZh,
  options,
  activeAgentId,
  onBack,
  onSelectAgent,
  onOpenSettings,
}: {
  isZh: boolean;
  options: TeamMemberOption[];
  activeAgentId: string;
  onBack: () => void;
  onSelectAgent: (agentId: string) => void;
  onOpenSettings: () => void;
}) {
  const [moreAgents, setMoreAgents] = useState<CliAgentSnapshot[]>([]);
  const [moreExpanded, setMoreExpanded] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchCliAgentsOverview()
      .then((overview) => {
        if (!alive) return;
        const availableIds = new Set(options.map((o) => o.id));
        setMoreAgents((overview.agents ?? []).filter((cli) => !availableIds.has(`cli:${cli.id}`)));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [options]);

  return (
    <div className={styles.modelPopoverCard}>
      <div className={styles.modelHeaderRow}>
        <button type="button" className={styles.iconActionBtn} onClick={onBack}>
          <IconChevronLeft size={13} stroke={1.9} />
          <span>{isZh ? "返回模型" : "Back"}</span>
        </button>
        <span className={styles.modelHeader}>{isZh ? "切换 Agent" : "Switch Agent"}</span>
      </div>

      <div className={styles.modelList} role="listbox" aria-label={isZh ? "选择 Agent" : "Select Agent"}>
        {options.map((option) => {
          const selected = option.id === activeAgentId;
          return (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={selected}
              className={`${styles.modelItem} ${selected ? styles.modelItemActive : ""}`}
              onClick={() => onSelectAgent(option.id)}
            >
              <span className={styles.agentOptionMain}>
                <AgentBrandIcon agentId={option.id} size={17} variant="badge" />
                <span>{option.name}</span>
              </span>
              {selected && <IconCheck size={15} stroke={2} aria-hidden="true" />}
            </button>
          );
        })}

        {moreAgents.length > 0 && (
          <>
            <div className={styles.popoverDivider} />
            <button
              type="button"
              className={styles.popoverFooterBtn}
              aria-expanded={moreExpanded}
              onClick={() => setMoreExpanded((prev) => !prev)}
            >
              <span className={styles.agentOptionMain}>
                {moreExpanded ? <IconChevronDown size={13} /> : <IconChevronRight size={13} />}
                <span>{isZh ? `更多 Agent (${moreAgents.length})` : `More Agents (${moreAgents.length})`}</span>
              </span>
            </button>
            {moreExpanded && moreAgents.map((cli) => (
              <button
                key={cli.id}
                type="button"
                className={`${styles.modelItem} ${styles.agentItemMuted}`}
                title={isZh ? "未安装或未连接，点击前往设置中心配置" : "Not installed or connected, click to configure"}
                onClick={onOpenSettings}
              >
                <span className={styles.agentOptionMain}>
                  <AgentBrandIcon agentId={`cli:${cli.id}`} size={16} variant="badge" />
                  <span>{cli.name}</span>
                </span>
                <IconExclamationMark size={14} stroke={2.2} className={styles.agentWarnIcon} aria-hidden="true" />
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
