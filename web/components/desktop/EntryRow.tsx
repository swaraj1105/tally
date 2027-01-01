"use client";

import type { Entry } from "@/lib/api";
import { inr } from "@/lib/format";
import { useLogger } from "@/lib/logger";
import CategoryPill from "../CategoryPill";

/** One saved expense as a hairline row. Edit and delete show on hover or keyboard focus. */
export default function EntryRow({ entry, showRaw, onCategory, onEdit }: {
  entry: Entry; showRaw?: boolean; onCategory: () => void; onEdit: () => void;
}) {
  const { remove, rowClass } = useLogger();
  const action = "flex h-7 w-7 items-center justify-center rounded-lg text-muted opacity-0 hover:bg-muted-bg focus-visible:opacity-100 group-hover:opacity-100";
  return (
    <li data-flip={entry.id} className={`group flex items-center justify-between gap-4 ${showRaw ? "py-3.5" : "py-2.5"} ${rowClass(entry.id)}`}>
      <div className="flex min-w-0 items-center gap-3">
        {showRaw && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--h3)" }} />}
        <div className="min-w-0">
          <div className="truncate text-[14px] font-medium">{entry.merchant}</div>
          {showRaw && <div className="truncate text-[12px] text-muted">“{entry.raw}”</div>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <CategoryPill category={entry.category} onClick={onCategory} aria-label={`Category ${entry.category}. Change`}
          className="mr-1.5 rounded-full bg-muted-bg px-2.5 py-1 text-[12px] font-medium" />
        <span className="tnum w-[76px] text-right text-[14px] font-semibold">{inr(entry.amount)}</span>
        <button type="button" onClick={onEdit} aria-label={`Edit ${entry.merchant} ${inr(entry.amount)}`} className={action}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></svg>
        </button>
        <button type="button" onClick={() => remove(entry)} aria-label={`Delete ${entry.merchant} ${inr(entry.amount)}`} className={`${action} text-[16px]`}>×</button>
      </div>
    </li>
  );
}
