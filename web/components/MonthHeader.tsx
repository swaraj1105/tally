"use client";

import { monthLabel, monthOf, shiftMonth } from "@/lib/format";
import ThemeButton from "./ThemeButton";

/** Month switcher plus the theme and account buttons, shared by Month and Insights. */
export default function MonthHeader({ month, today, onChange, initials, onAccount, subtitle }: {
  month: string; today: string; onChange: (m: string) => void;
  initials: string; onAccount: () => void; subtitle?: string;
}) {
  const arrow = "flex h-8 w-8 items-center justify-center rounded-lg text-[16px] font-bold text-muted disabled:opacity-30";
  return (
    <header className="mb-4 flex items-center justify-between">
      <div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Previous month" className={arrow}>‹</button>
          <h1 className="text-[19px] font-bold tracking-tight">{monthLabel(month)}</h1>
          <button type="button" disabled={month >= monthOf(today)} onClick={() => onChange(shiftMonth(month, 1))} aria-label="Next month" className={arrow}>›</button>
        </div>
        {subtitle && <div className="pl-2 text-[12px] text-muted">{subtitle}</div>}
      </div>
      <div className="flex items-center gap-2">
        <ThemeButton className="h-9 w-9 rounded-full border border-line bg-muted-bg" />
        <button type="button" onClick={onAccount} aria-label="Account"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-muted-bg text-[11.5px] font-bold">{initials}</button>
      </div>
    </header>
  );
}
