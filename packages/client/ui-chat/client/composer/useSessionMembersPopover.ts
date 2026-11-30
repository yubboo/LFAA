// 协作成员选择浮层：复用共享关闭监听，量取输入栏锚点并管理 Portal 与焦点。
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useDismissibleLayer, usePanePresence } from "@lfaa/ui-primitives/client";

interface PopoverPosition {
  left: number;
  top: number;
}

/** 管理选择器浮层的呈现、视口夹紧、外部点击关闭和键盘回焦。 */
export function useSessionMembersPopover(layoutKey: string) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const focusOnOpenRef = useRef(false);
  const mounted = usePanePresence(open, 140);
  const layerRefs = useMemo(() => [popoverRef, triggerRef, scrimRef], []);
  const closePopover = useCallback(() => setOpen(false), []);

  useDismissibleLayer({ open, refs: layerRefs, onClose: closePopover, returnFocusRef: triggerRef });

  /** 参照布局浮层的视口夹紧口径，保持卡片右缘贴合输入栏触发器。 */
  const measurePopover = useCallback(() => {
    const trigger = triggerRef.current?.getBoundingClientRect();
    const popover = popoverRef.current?.getBoundingClientRect();
    if (!trigger || !popover) return;

    const viewportEdge = 8;
    const anchorGap = 8;
    const maxLeft = Math.max(viewportEdge, window.innerWidth - viewportEdge - popover.width);
    const left = Math.min(maxLeft, Math.max(viewportEdge, trigger.right - popover.width));
    const maxTop = Math.max(viewportEdge, window.innerHeight - viewportEdge - popover.height);
    const top = Math.max(viewportEdge, Math.min(trigger.top - anchorGap - popover.height, maxTop));
    setPosition((previous) => previous?.left === left && previous.top === top ? previous : { left, top });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    measurePopover();
    window.addEventListener("resize", measurePopover);
    window.addEventListener("scroll", measurePopover, true);
    return () => {
      window.removeEventListener("resize", measurePopover);
      window.removeEventListener("scroll", measurePopover, true);
    };
  }, [layoutKey, measurePopover, open]);

  useLayoutEffect(() => {
    if (!open || !position || !focusOnOpenRef.current) return;
    focusOnOpenRef.current = false;
    popoverRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [open, position]);

  const openPopover = useCallback(() => {
    focusOnOpenRef.current = true;
    setPosition(null);
    setOpen(true);
  }, []);

  const onScrimPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    closePopover();
    triggerRef.current?.focus();
  }, [closePopover]);

  return {
    open,
    mounted,
    position,
    popoverRef,
    scrimRef,
    triggerRef,
    openPopover,
    closePopover,
    onScrimPointerDown,
  };
}
