// 将 Base UI Popover 作为共享锚点浮层原语导出，统一 Portal、定位、Esc 关闭与焦点恢复。
import type { ReactElement, ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import styles from "./BasePrimitives.module.css";

/** 锚点式内容面板契约；打开状态由调用方掌握，便于按需挂载重型内容。 */
export interface AnchoredPopoverProps {
  trigger: ReactElement;
  children: ReactNode;
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  sideOffset?: number;
  collisionBoundary?: Element | Element[] | { x: number; y: number; width: number; height: number };
  popupClassName?: string;
}

/** 内容浮层使用 Dialog 语义，允许搜索框、结果列表等非 menu 控件保持原生键盘行为。 */
export function AnchoredPopover({
  trigger,
  children,
  label,
  open,
  onOpenChange,
  align = "start",
  side = "bottom",
  sideOffset = 6,
  collisionBoundary,
  popupClassName,
}: AnchoredPopoverProps) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner
          className={styles.positioner}
          align={align}
          side={side}
          sideOffset={sideOffset}
          {...(collisionBoundary ? { collisionBoundary } : {})}
        >
          <Popover.Popup className={popupClassName} aria-label={label}>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
