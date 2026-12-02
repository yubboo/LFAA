// 项目工作区卡片：展示工作树、真实会话数量及可折叠会话列表。
import type { ReactNode } from "react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import { NavigationIcon } from "../navigation/NavigationIcon";
import { CollapsibleRegion } from "./CollapsibleRegion";
import type { SidebarItemConfig } from "./SidebarSectionList";
import styles from "./SidebarWorkspaceCard.module.css";

/** 复用现有侧栏行与动作，卡片只负责工作区层级和折叠入口。 */
export function SidebarWorkspaceCard({ item, renderRow }: {
  item: SidebarItemConfig;
  renderRow: (row: SidebarItemConfig) => ReactNode;
}) {
  const card = item.workspaceCard;
  if (!card) return null;
  // 对标 Orca WorktreeCard：0 条会话时不显示冗余「0 个会话」，仅 1 条会话时直接展示该会话行不套一层折叠标题。
  const hideCountToggle = card.sessionCount === 0 || (card.sessionCount === 1 && card.items.length > 0);
  const showSessions = card.sessionCount === 1 ? card.items.length > 0 : Boolean(item.expanded);
  const isActive = card.active || card.items.some((row) => row.active);
  // 无任何活动会话/智能体时统一呈暗色休眠态；一旦打开标签或产生会话立即恢复亮态。
  const isEmpty = card.sessionCount === 0;
  return (
    <div
      className={styles.card}
      data-workspace-card={item.id}
      data-active={isActive || undefined}
      data-empty={isEmpty || undefined}
    >
      {renderRow(item)}
      {!hideCountToggle && (
        <button type="button" className={styles.count} aria-expanded={item.expanded} aria-label={card.countLabel} onClick={card.onToggleExpand ?? item.onClick}>
          {!item.expanded && card.sessionIcons.length > 0 ? (
            <span className={styles.summary} aria-hidden="true">
              {card.sessionIcons.map((session) => <AgentBrandIcon key={session.id} agentId={session.agentId} size={16} />)}
            </span>
          ) : <span>{card.countLabel}</span>}
          <NavigationIcon name="chevronRight" className={styles.chevron} />
        </button>
      )}
      <CollapsibleRegion open={showSessions && card.items.length > 0}>
        <div className={styles.sessions}>{card.items.map(renderRow)}</div>
      </CollapsibleRegion>
    </div>
  );
}
