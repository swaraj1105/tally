"use client";

import { useEffect, useRef, useState } from "react";

const WAIT = 300; // a quicker reply shows no spinner
const HOLD = 300; // once shown, it does not just flash

function useSlow(busy: boolean) {
  const [slow, setSlow] = useState(false);
  const since = useRef(0);
  useEffect(() => {
    if (busy === slow) return;
    const t = setTimeout(() => {
      since.current = Date.now();
      setSlow(busy);
    }, busy ? WAIT : Math.max(0, HOLD - (Date.now() - since.current)));
    return () => clearTimeout(t);
  }, [busy, slow]);
  return slow;
}

/** A button's label, which stays put while a ring beside it shows that a reply is slow. */
export default function BusyLabel({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  const slow = useSlow(busy);
  return (
    <span className="relative">
      {slow && <span aria-hidden className="absolute right-full top-1/2 mr-2 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin motion-reduce:animate-pulse" />}
      {children}
    </span>
  );
}
