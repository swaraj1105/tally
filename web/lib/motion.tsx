"use client";

import { useEffect, useRef, useState } from "react";

const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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
