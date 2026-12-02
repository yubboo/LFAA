// 侧栏项目分支渲染器：将可折叠父行与其归属子项（工作区卡片、子会话）组合进平滑折叠容器。
// 关联：packages/ui/layout/client/panels/SidebarSectionList.tsx；运行环境：浏览器。
import { Fragment, type ReactNode } from "react";
import { CollapsibleRegion } from "./CollapsibleRegion";
import type { SidebarItemConfig } from "./SidebarSectionList";
import { SidebarWorkspaceCard } from "./SidebarWorkspaceCard";

function renderItem(
  item: SidebarItemConfig,
  renderRow: (row: SidebarItemConfig) => ReactNode,
): ReactNode {
  return item.workspaceCard
    ? <SidebarWorkspaceCard key={item.id} item={item} renderRow={renderRow} />
    : renderRow(item);
}

/** 按 parentId 将平铺侧栏行归并到各自父行的平滑折叠容器内，不改动上游数据结构。 */
export function renderSidebarBranchItems(
  items: SidebarItemConfig[],
  renderRow: (row: SidebarItemConfig) => ReactNode,
  listClassName: string | undefined,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let index = 0;

  while (index < items.length) {
    const item = items[index]!;
    if (item.expanded !== undefined && !item.workspaceCard) {
      const children: SidebarItemConfig[] = [];
      let cursor = index + 1;
      while (cursor < items.length && items[cursor]!.parentId === item.id) {
        children.push(items[cursor]!);
        cursor += 1;
      }
      nodes.push(
        <Fragment key={item.id}>
          {renderRow(item)}
          <CollapsibleRegion open={Boolean(item.expanded) && children.length > 0}>
            <div className={listClassName}>
              {children.map((child) => renderItem(child, renderRow))}
            </div>
          </CollapsibleRegion>
        </Fragment>,
      );
      index = cursor;
      continue;
    }

    nodes.push(renderItem(item, renderRow));
    index += 1;
  }

  return nodes;
}
