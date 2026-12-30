"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Screen } from "./BottomNav";

const EVENT = "tally:tour";
export const replayTour = () => window.dispatchEvent(new Event(EVENT));

const STEPS: { target: string; screen: Screen; on?: "submit" | "click"; text: string }[] = [
  { target: "note", screen: "add", on: "submit", text: "Type an expense in plain words, like “chai 20”." },
  { target: "tab-month", screen: "add", on: "click", text: "Browse and edit your entries by month." },
  { target: "budgets", screen: "month", on: "click", text: "Set a monthly limit for each category." },
  { target: "insights", screen: "insights", text: "Your spending trends show up here." },
];
// Any dialog that is not the tour's own tooltip. The tour waits while one is open.
const OTHER = '[role="dialog"]:not([data-tour-tip])';
const PAD = 6;

type View = { x: number; y: number; w: number; h: number; vw: number; vh: number; found: boolean; blocked: boolean };

function visible(name: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)).find((el) => el.getClientRects().length > 0);
}

export default function Tour({ userId, screen, setScreen }: { userId?: number; screen: Screen; setScreen: (s: Screen) => void }) {
  const [step, setStep] = useState<number | null>(null);
  const [view, setView] = useState<View | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const key = userId === undefined ? null : `tally_tour_v1:${userId}`;

  // Read on the client only. If storage is blocked, never start by itself.
  useEffect(() => {
    if (!key) return;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(`${key}:probe`, "1");
      localStorage.removeItem(`${key}:probe`);
      setStep(0);
    } catch {}
  }, [key]);

  useEffect(() => {
    const start = () => setStep(0);
    window.addEventListener(EVENT, start);
    return () => window.removeEventListener(EVENT, start);
  }, []);

  const close = useCallback(() => {
    try { if (key) localStorage.setItem(key, "1"); } catch {}
    setStep(null);
    setView(null);
  }, [key]);

  const go = useCallback((to: number) => {
    if (to >= STEPS.length) close();
    else setStep(Math.max(0, to));
  }, [close]);

  const blocked = view?.blocked ?? false;
  useEffect(() => {
    if (step === null || document.querySelector(OTHER)) return;
    if (screen !== STEPS[step].screen) setScreen(STEPS[step].screen);
    tip.current?.focus({ preventScroll: true });
    // Only a change of step moves the app; `screen` is left out on purpose.
  }, [step, blocked]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow the live element every frame: covers scroll, resize, rotation, keyboards and late data.
  useEffect(() => {
    if (step === null) return;
    let frame = 0, last = "", scrolled = false;
    const tick = () => {
      const el = visible(STEPS[step].target);
      const other = Boolean(document.querySelector(OTHER));
      if (el && !scrolled && !other) {
        scrolled = true;
        el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      const r = el?.getBoundingClientRect();
      const next: View = {
        x: r ? r.left - PAD : vw / 2, y: r ? r.top - PAD : vh / 2,
        w: r ? r.width + PAD * 2 : 0, h: r ? r.height + PAD * 2 : 0,
        vw, vh, found: Boolean(r), blocked: other,
      };
      const json = JSON.stringify(next);
      if (json !== last) { last = json; setView(next); }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [step]);

  useEffect(() => {
    if (step === null) return;
    const s = STEPS[step];
    // Advance after the app has handled the real click or submit.
    const done = (e: Event) => {
      const host = (e.target as Element).closest(`[data-tour="${s.target}"]`);
      if (!host || (e.type === "submit" && !/\d/.test(host.querySelector("input")?.value ?? ""))) return;
      setTimeout(() => go(step + 1), 0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector(OTHER)) return;
      if (e.key === "Escape") close();
      else if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      else if (e.key === "ArrowRight") go(step + 1);
      else if (e.key === "ArrowLeft") go(step - 1);
    };
    if (s.on) document.addEventListener(s.on, done, true);
    // Capture phase: see an open dialog before its own Escape handler removes it.
    window.addEventListener("keydown", onKey, true);
    return () => {
      if (s.on) document.removeEventListener(s.on, done, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [step, go, close]);

  if (step === null || !view || view.blocked) return null;

  const { x, y, w, h, vw, vh, found } = view;
  const width = Math.min(270, vw - 24);
  const left = Math.min(Math.max(12, x + w / 2 - width / 2), vw - width - 12);
  const below = y + h + 160 < vh;
  const above = !below && y > 160;
  const pos = !found ? { top: vh / 2 - 60 } : below ? { top: y + h + 12 } : above ? { bottom: vh - y + 12 } : { bottom: 12 };
  const move = "fixed z-50 transition-all duration-200 motion-reduce:transition-none";
  const shield = "fixed z-50";

  return (
    <>
      <div aria-hidden className={`${move} pointer-events-none`}
        style={{ left: x, top: y, width: w, height: h, borderRadius: 16, boxShadow: "0 0 0 200vmax rgba(0,0,0,.5)", outline: found ? "2px solid var(--accent)" : "none" }} />
      <div className={shield} style={{ left: 0, top: 0, right: 0, height: Math.max(0, y) }} />
      <div className={shield} style={{ left: 0, top: y + h, right: 0, bottom: 0 }} />
      <div className={shield} style={{ left: 0, top: y, width: Math.max(0, x), height: h }} />
      <div className={shield} style={{ left: x + w, top: y, right: 0, height: h }} />

      <div ref={tip} tabIndex={-1} role="dialog" data-tour-tip aria-label="Welcome tour"
        className={`${move} rounded-2xl border border-line bg-card p-3 text-ink shadow-lg outline-none`} style={{ left, width, ...pos }}>
        {found && (below || above) && (
          <span aria-hidden className={`absolute h-3 w-3 rotate-45 border-line bg-card ${below ? "-top-[7px] border-l border-t" : "-bottom-[7px] border-b border-r"}`}
            style={{ left: Math.min(Math.max(14, x + w / 2 - left - 6), width - 26) }} />
        )}
        <p className="text-[13px] font-medium leading-snug" aria-live="polite">{STEPS[step].text}</p>
        <div className="mt-2.5 flex items-center gap-2 text-[12px] font-semibold">
          <span className="tnum mr-auto text-muted">{step + 1}/{STEPS.length}</span>
          <button type="button" onClick={close} className="px-2 py-1 text-muted">Skip</button>
          {step > 0 && <button type="button" onClick={() => go(step - 1)} className="rounded-lg border border-line px-2.5 py-1">Back</button>}
          <button type="button" onClick={() => go(step + 1)} className="rounded-lg bg-accent px-3 py-1 text-accent-ink">{step === STEPS.length - 1 ? "Done" : "Next"}</button>
        </div>
      </div>
    </>
  );
}
