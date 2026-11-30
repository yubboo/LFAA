// 监听聊天视口滚动并更新当前回合刻度，避免把锚点测量塞进工作区装配组件。
import { useCallback, useEffect, useRef, useState, type UIEvent } from "react";

/** 延后一帧扫描已可见的回合锚点，并跳过贴底 Hook 自己发出的滚动事件。 */
export function useTurnAnchorScan(turnCount: number, trackScroll: (viewport: HTMLDivElement) => boolean) {
  const [activeTurnIndex, setActiveTurnIndex] = useState(0);
  const scanRafRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (scanRafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(scanRafRef.current);
    }
  }, []);

  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const viewport = event.currentTarget;
    if (turnCount === 0 || trackScroll(viewport) || scanRafRef.current !== null) return;
    scanRafRef.current = requestAnimationFrame(() => {
      scanRafRef.current = null;
      const anchorTop = viewport.getBoundingClientRect().top + 96;
      let bestIndex = 0;
      viewport.querySelectorAll<HTMLElement>("[data-turn-anchor]").forEach((node, index) => {
        if (node.getBoundingClientRect().top <= anchorTop) bestIndex = index;
      });
      setActiveTurnIndex((previous) => (previous === bestIndex ? previous : bestIndex));
    });
  }, [trackScroll, turnCount]);

  return { activeTurnIndex, setActiveTurnIndex, handleScroll };
}
