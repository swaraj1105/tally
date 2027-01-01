"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Keeps a value on screen for a moment after it goes, so that it can animate out. */
export function useLinger<T>(value: T | null, ms: number) {
  const [kept, setKept] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setKept(value), value === null ? ms : 0);
    return () => clearTimeout(t);
  }, [value, ms]);
  return { shown: value ?? kept, leaving: value === null && kept !== null };
}

/** Counts to a new value. A change of `key` (another day) jumps straight there. */
export function useCountUp(value: number, key: string) {
  const [state, setState] = useState({ key, n: value });
  const at = useRef({ key, n: value });
  useEffect(() => {
    const show = (n: number) => { at.current = { key, n }; setState(at.current); };
    const from = at.current;
    if (from.key !== key || from.n === value || still()) { show(value); return; }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const p = Math.min(1, Math.max(0, (now - start) / 400));
      show(p < 1 ? Math.round(from.n + (value - from.n) * (1 - (1 - p) ** 3)) : value);
      if (p < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, key]);
  return state.key === key ? state.n : value;
}

/** A sheet that slides out before it closes, and can be pulled down by its handle. */
export function useSheet(onClose: () => void) {
  const [closing, setClosing] = useState(false);
  const [pulled, setPulled] = useState(0);
  const from = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function close() {
    if (timer.current !== undefined) return;
    setClosing(true);
    timer.current = setTimeout(onClose, still() ? 0 : 200);
  }
  function release(shut: boolean) {
    from.current = null;
    if (shut) close();
    else setPulled(0);
  }
  const handle = {
    onTouchStart: (e: React.TouchEvent) => { from.current = e.touches[0].clientY; },
    onTouchMove: (e: React.TouchEvent) => { if (from.current !== null) setPulled(Math.max(0, e.touches[0].clientY - from.current)); },
    onTouchEnd: () => release(pulled > 80),
    onTouchCancel: () => release(false),
  };
  const drag: React.CSSProperties = pulled ? { transform: `translateY(${pulled}px)` } : { transition: "transform 0.2s ease-out" };
  return { closing, close, drag, handle };
}

export function SheetHandle(props: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} aria-hidden className="-mx-5 -mt-5 mb-1 flex touch-none justify-center py-4 lg:hidden">
      <div className="h-1 w-10 rounded-full bg-ink opacity-25" />
    </div>
  );
}

/** Rows that change place glide there instead of jumping. Put the ref on a positioned list and data-flip on each row or group. */
export function useFlip<T extends HTMLElement>() {
  const list = useRef<T>(null);
  const was = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const root = list.current;
    const now = new Map<string, number>();
    // Layout positions, so a row that is still moving does not count as moved.
    const top = (el: HTMLElement) => {
      let y = 0;
      for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
      return y;
    };
    root?.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const group = el.parentElement!.closest<HTMLElement>("[data-flip]");
      const y = top(el) - (group ? top(group) : 0);
      const id = el.dataset.flip!;
      now.set(id, y);
      const before = was.current.get(id);
      if (before === undefined || before === y || still()) return;
      const running = el.getAnimations().find((a) => a.id === "flip");
      const offset = running ? new DOMMatrix(getComputedStyle(el).transform).m42 : 0;
      running?.cancel();
      el.animate([{ transform: `translateY(${before - y + offset}px)` }, { transform: "none" }],
        { id: "flip", duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    });
    was.current = now;
  });
  return list;
}

/** A class for content that has been swapped since it appeared, so opening a screen does not animate it too. */
export function useSwapClass(key: string, className: string) {
  const [first] = useState(key);
  const [swapped, setSwapped] = useState(false);
  if (!swapped && key !== first) setSwapped(true);
  return swapped || key !== first ? className : "";
}
