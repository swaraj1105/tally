"use client";

import { useLogger } from "@/lib/logger";

export default function Toast() {
  const { toast, undo } = useLogger();
  if (!toast) return null;
  return (
    <div role="status" className="anim-in fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[430px] px-4 lg:left-auto lg:right-6 lg:bottom-6 lg:mx-0 lg:px-0">
      <div className="flex w-full items-center justify-between gap-4 rounded-2xl bg-ink px-3.5 py-2.5 text-[13px] font-semibold text-bg lg:w-auto lg:rounded-full lg:px-5 lg:shadow-lg">
        <span>{toast.text}</span>
        {(toast.undoIds || toast.deleted) && <button type="button" onClick={undo} className="font-bold underline">Undo</button>}
      </div>
    </div>
  );
}
