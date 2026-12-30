"use client";

import { useEffect, useState } from "react";

const KEY = "tally_tip_category";

/** Whether to show the category tip, and how to put it away for good. */
export function useCategoryTip() {
  const [show, setShow] = useState(false);
  // Read on the client only. If storage is blocked, stay quiet rather than repeat on every visit.
  useEffect(() => { try { setShow(!localStorage.getItem(KEY)); } catch {} }, []);
  function dismiss() {
    setShow(false);
    try { localStorage.setItem(KEY, "1"); } catch {}
  }
  return [show, dismiss] as const;
}

export default function CategoryTip({ verb, onDismiss }: { verb: "Tap" | "Click"; onDismiss: () => void }) {
  return (
    <div role="note" className="anim-in mb-2 flex items-center justify-between gap-3 rounded-xl bg-muted-bg px-3 py-2 text-[12.5px] leading-snug">
      <span>{verb} a category label to change it. The change applies to every entry from that shop.</span>
      <button type="button" onClick={onDismiss} className="shrink-0 py-1 font-semibold text-accent">Got it</button>
    </div>
  );
}
