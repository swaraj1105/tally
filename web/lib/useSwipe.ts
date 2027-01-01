import { useRef } from "react";
import { still } from "./motion";

const FAR = 60; // how far a finger has to travel to change the week or month, in pixels
const LOCK = 10; // movement before a touch is read as sideways or up and down

/** Goes back to where it started, if it was dragged. */
function settle(el: HTMLElement | null) {
  if (!el?.style.transform) return;
  el.style.transition = "transform 0.25s cubic-bezier(0.32, 0.72, 0, 1)";
  el.style.transform = "";
}

/**
 * Sideways swipes on the element these props are spread on. Swiping right goes back, like turning a page.
 * A [data-drag] child follows the finger, and holds back when there is no next page.
 */
export function useSwipe(onPrev: () => void, onNext: () => void, canNext: boolean) {
  const touch = useRef<{ x: number; y: number; sideways: boolean | null; drag: HTMLElement | null } | null>(null);
  function drop() {
    settle(touch.current?.drag ?? null);
    touch.current = null;
  }
  return {
    onTouchStart: (e: React.TouchEvent) => {
      drop();
      // Not from a text box or a sheet, and not a pinch.
      if (e.touches.length !== 1 || (e.target as Element).closest('input, textarea, [role="dialog"], [data-noswipe]')) return;
      touch.current = {
        x: e.touches[0].clientX, y: e.touches[0].clientY, sideways: null,
        drag: e.currentTarget.querySelector<HTMLElement>("[data-drag]"),
      };
    },
    onTouchMove: (e: React.TouchEvent) => {
      const from = touch.current;
      if (!from) return;
      if (e.touches.length !== 1) { drop(); return; }
      const dx = e.touches[0].clientX - from.x, dy = e.touches[0].clientY - from.y;
      // Decided once, so that scrolling the page is never taken for a swipe.
      if (from.sideways === null && Math.max(Math.abs(dx), Math.abs(dy)) >= LOCK) from.sideways = Math.abs(dx) > Math.abs(dy) * 1.5;
      if (!from.sideways || !from.drag || still()) return;
      from.drag.style.transition = "none";
      from.drag.style.transform = `translateX(${dx < 0 && !canNext ? dx / 3 : dx}px)`;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const from = touch.current;
      if (!from) return;
      const dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y;
      const sideways = from.sideways ?? Math.abs(dx) >= Math.abs(dy) * 1.5;
      if (!sideways || Math.abs(dx) < FAR || (dx < 0 && !canNext)) { drop(); return; }
      touch.current = null;
      // The next page slides in by itself, so this one goes straight back.
      if (from.drag) from.drag.style.transition = from.drag.style.transform = "";
      (dx > 0 ? onPrev : onNext)();
    },
    onTouchCancel: drop,
    style: { touchAction: "pan-y pinch-zoom" },
  };
}
