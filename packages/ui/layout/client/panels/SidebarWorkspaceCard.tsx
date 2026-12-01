// 项目工作区卡片：展示工作树、真实会话数量及可折叠会话列表。
import type { ReactNode } from "react";
import { NavigationIcon } from "../navigation/NavigationIcon";
import type { SidebarItemConfig } from "./SidebarSectionList";
import styles from "./SidebarWorkspaceCard.module.css";

/** 复用现有侧栏行与动作，卡片只负责工作区层级和折叠入口。 */
export function SidebarWorkspaceCard({ item, renderRow }: {
  item: SidebarItemConfig;
  renderRow: (row: SidebarItemConfig) => ReactNode;
}) {
  const card = item.workspaceCard;
  if (!card) return null;
  return (
    <div className={styles.card} data-workspace-card={item.id} data-active={card.active || card.items.some((row) => row.active) || undefined}>
      {renderRow(item)}
      <button type="button" className={styles.count} aria-expanded={item.expanded} onClick={card.onToggleExpand ?? item.onClick}>
        <span>{card.countLabel}</span>
        <NavigationIcon name={item.expanded ? "chevronDown" : "chevronRight"} />
      </button>
      {item.expanded && <div className={styles.sessions}>{card.items.map(renderRow)}</div>}
    </div>
  );
}
