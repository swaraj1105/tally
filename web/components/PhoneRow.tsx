"use client";

import type { Entry } from "@/lib/api";
import { inr } from "@/lib/format";
import { useLogger } from "@/lib/logger";
import CategoryPill from "./CategoryPill";

/** One saved expense on a phone, with its category, edit and delete. */
export default function PhoneRow({ entry, choosing, onCategory, onEdit, className, style }: {
  entry: Entry; choosing: boolean; onCategory: () => void; onEdit: () => void;
  className: string; style?: React.CSSProperties;
}) {
  const { remove, rowClass } = useLogger();
  return (
    <li data-flip={entry.id} className={`flex items-center justify-between gap-2 ${className} ${rowClass(entry.id)}`} style={style}>
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[14px] font-semibold">{entry.merchant}</span>
        <CategoryPill category={entry.category} onClick={onCategory}
          aria-label={`Category ${entry.category}. Change`} aria-expanded={choosing}
          className="shrink-0 rounded-full bg-muted-bg px-2 py-0.5 text-[12px] font-semibold text-muted" />
      </div>
      <div className="flex shrink-0 items-center">
        <span className="tnum mr-0.5 text-[14px] font-bold">{inr(entry.amount)}</span>
        <button type="button" onClick={onEdit} aria-label={`Edit ${entry.merchant} ${inr(entry.amount)}`}
          className="flex h-8 w-8 items-center justify-center text-muted">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></svg>
        </button>
        <button type="button" onClick={() => remove(entry)} aria-label={`Delete ${entry.merchant} ${inr(entry.amount)}`}
          className="flex h-8 w-8 items-center justify-center text-[16px] leading-none text-muted">×</button>
      </div>
    </li>
  );
}
