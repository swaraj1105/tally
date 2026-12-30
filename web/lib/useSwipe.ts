import { useRef } from "react";

const FAR = 60; // how far a finger has to travel, in pixels

/** Sideways swipes on the element these props are spread on. Swiping right goes back, like turning a page. */
export function useSwipe(onPrev: () => void, onNext: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      // Not from a text box or a sheet, and not a pinch.
      const skip = e.touches.length !== 1 || (e.target as Element).closest('input, textarea, [role="dialog"], [data-noswipe]');
      start.current = skip ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y;
      // Mostly sideways, so that scrolling the page is never taken for a swipe.
      if (Math.abs(dx) < FAR || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      (dx > 0 ? onPrev : onNext)();
    },
    onTouchCancel: () => { start.current = null; },
    style: { touchAction: "pan-y pinch-zoom" },
  };
}
