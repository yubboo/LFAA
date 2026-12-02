// 侧栏行首图标与状态标记：支持工作区会话并排「智能体状态图标 + 品牌图标」及普通行状态占位。
// 关联：packages/ui/layout/client/panels/SidebarSectionList.tsx；运行环境：浏览器。
import { IconCircleCheck, IconCircleX, IconMessageCircleQuestion } from "@tabler/icons-react";
import { AgentBrandIcon } from "@lfaa/ui-icons/client";
import { NavigationIcon } from "../navigation/NavigationIcon";
import type { SidebarItemConfig } from "./SidebarSectionList";
import statusStyles from "./SidebarStatus.module.css";

/** 解析普通行行首状态：运行中优先，其次完成未读；没有状态时返回 null。 */
function statusState(item: SidebarItemConfig): "working" | "done" | null {
  if (item.icon === "working") return "working";
  return item.unread ? "done" : null;
}

/** 绝对定位的普通行状态标记（工作区卡片会话使用并排 agentStatus，不再叠加此位）。 */
export function SidebarStatusMarker({ item }: { item: SidebarItemConfig }) {
  if (item.agentStatus) return null;
  const state = statusState(item);
  if (!state) return null;
  return (
    <span
      className={statusStyles.statusMarker}
      data-state={state}
      aria-label={state === "working" ? "运行中" : "未读"}
    >
      {state === "working" && <NavigationIcon name="working" className={statusStyles.workingIcon} />}
    </span>
  );
}

function AgentStatusGlyph({ status }: { status: NonNullable<SidebarItemConfig["agentStatus"]> }) {
  if (status === "working") {
    return <NavigationIcon name="working" className={`${statusStyles.agentStatusIcon} ${statusStyles.workingIcon}`} />;
  }
  if (status === "attention") {
    return <IconMessageCircleQuestion size={14} className={`${statusStyles.agentStatusIcon} ${statusStyles.agentStatusAttention}`} aria-hidden="true" />;
  }
  if (status === "failed") {
    return <IconCircleX size={14} className={`${statusStyles.agentStatusIcon} ${statusStyles.agentStatusFailed}`} aria-hidden="true" />;
  }
  return <IconCircleCheck size={14} className={`${statusStyles.agentStatusIcon} ${statusStyles.agentStatusDone}`} aria-hidden="true" />;
}

/** 行首图标：工作区卡片会话并排显示「状态图标 + 品牌图标」；其余行沿用状态位占位。 */
export function SidebarRowIcon({ item }: { item: SidebarItemConfig }) {
  if (item.hideIcon) return null;
  if (item.agentStatus && item.agentId) {
    return (
      <span className={statusStyles.agentIconGroup} data-agent-status={item.agentStatus}>
        <AgentStatusGlyph status={item.agentStatus} />
        <AgentBrandIcon agentId={item.agentId} size={15} />
      </span>
    );
  }
  if (item.agentId) {
    return <AgentBrandIcon agentId={item.agentId} size={15} className={statusState(item) ? statusStyles.iconSlotTaken : undefined} />;
  }
  return (
    <NavigationIcon
      name={item.icon === "working" ? "newChat" : item.icon}
      className={statusState(item) ? statusStyles.iconSlotTaken : undefined}
    />
  );
}
