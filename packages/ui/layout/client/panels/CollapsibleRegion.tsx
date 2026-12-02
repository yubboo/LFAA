// 侧栏平滑折叠容器：纯 CSS Grid 0fr/1fr 状态驱动，零定时器与零重排闪烁，快速连点自动平滑反转。
// 关联：packages/ui/layout/client/panels/SidebarSectionList.tsx；运行环境：浏览器。
import { useRef, type ReactNode } from "react";
import styles from "./CollapsibleRegion.module.css";

interface CollapsibleRegionProps {
  open: boolean;
  children: ReactNode;
  className?: string;
}

/** 轻量级零状态机折叠容器：首次收起不挂载，展开后保留轨道供纯 CSS 双向平滑过渡。 */
export function CollapsibleRegion({ open, children, className }: CollapsibleRegionProps) {
  const cachedRef = useRef<ReactNode>(null);

  if (open && children !== null && children !== undefined && children !== false) {
    cachedRef.current = children;
  }

  const content = open ? children : cachedRef.current;
  if (!open && !content) return null;

  return (
    <div
      className={`${styles.region} ${className ?? ""}`}
      data-collapsed={open ? "false" : "true"}
      aria-hidden={!open || undefined}
    >
      <div className={styles.inner} {...(!open ? { inert: true } : {})}>
        {content}
      </div>
    </div>
  );
}
