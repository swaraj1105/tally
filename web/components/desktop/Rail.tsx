"use client";

import { inr, monthLabel, monthOf } from "@/lib/format";
import { useMonthData } from "@/lib/hooks";
import { useLogger } from "@/lib/logger";
import { toggleTheme, useDarkTheme } from "@/lib/theme";
import type { Screen } from "../BottomNav";
import { TABS } from "../BottomNav";

export default function Rail({ email, today, screen, onChange, onAccount, onBudgets }: {
  email: string; today: string; screen: Screen; onChange: (s: Screen) => void; onAccount: () => void; onBudgets: () => void;
}) {
  const month = monthOf(today);
  const { data, budgets, ready } = useMonthData(month, today);
  const { offline, waiting } = useLogger();
  const dark = useDarkTheme();

  const limited = Object.entries(budgets);
  const limit = limited.reduce((n, [, v]) => n + (v ?? 0), 0);
  // Compare like with like: only spending in categories that have a limit counts against the limits.
  const spent = limited.reduce((n, [c]) => n + ((ready && data?.category_totals[c]) || 0), 0);
  const pct = limit ? Math.round((spent * 100) / limit) : 0;

  const status = offline ? `Offline${waiting ? ` (${waiting})` : ""}` : waiting ? `Syncing (${waiting})` : "Online";
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <aside className="sticky top-0 z-20 flex h-dvh flex-col overflow-y-auto border-r border-line bg-rail px-3.5 pb-4 pt-5">
      <div className="mb-7 flex items-center justify-between px-2">
        <div className="flex items-center gap-2">
          <span aria-hidden className="grid grid-cols-2 gap-[2px]">
            {[1, 3, 2, 4].map((t) => <span key={t} className="h-2 w-2 rounded-[2px]" style={{ background: `var(--h${t})` }} />)}
          </span>
          <span className="text-[16px] font-bold tracking-tight">tally</span>
        </div>
        <span className="flex items-center gap-1.5 rounded-full border border-line bg-card px-2 py-0.5 text-[11px] font-medium text-muted">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: offline || waiting ? "#d97706" : "#16a34a" }} />
          {status}
        </span>
      </div>

      <nav aria-label="Screens" className="space-y-1">
        {TABS.map((t, i) => {
          const on = screen === t.id;
          return (
            <button key={t.id} type="button" onClick={() => onChange(t.id)} aria-current={on ? "page" : undefined}
              className={`flex w-full items-center justify-between rounded-[10px] border px-3 py-2 text-[13.5px] ${on ? "border-line bg-card font-semibold text-ink" : "border-transparent font-medium text-muted hover:bg-muted-bg hover:text-ink"}`}>
              <span className="flex items-center gap-2.5">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden>{t.icon}</svg>
                {t.label}
              </span>
              <kbd className="kbd">{i + 1}</kbd>
            </button>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3 pt-4">
        <div className="rounded-2xl border border-line bg-card p-3">
          <div className="flex justify-between text-[11px] text-muted">
            <span>{monthLabel(month)}</span>
            <span className="tnum">{ready ? `${data?.days_counted}d` : ""}</span>
          </div>
          <div className="tnum mt-0.5 text-[19px] font-bold tracking-tight">{ready ? inr(data?.total ?? 0) : "–"}</div>
          {limit > 0 ? (
            <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted-bg">
                <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
              <div className="tnum mt-1 flex justify-between text-[10px] text-muted"><span>{pct}% of budgets</span><span>{inr(limit)}</span></div>
            </>
          ) : <div className="mt-1 text-[10.5px] text-muted">No budgets set</div>}
        </div>

        <div className="flex gap-1.5">
          <button type="button" onClick={onBudgets} className="min-w-0 flex-1 rounded-lg bg-muted-bg px-2.5 py-1.5 text-left text-[12px] font-medium">Budgets</button>
          <button type="button" onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"}
            className="flex w-8 shrink-0 items-center justify-center rounded-lg bg-muted-bg">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {dark
                ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
                : <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />}
            </svg>
          </button>
        </div>

        <button type="button" onClick={onAccount} aria-label="Account" className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-card p-2 text-left">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted-bg text-[11.5px] font-semibold">{email.slice(0, 2).toUpperCase()}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-semibold">{email.split("@")[0]}</span>
            <span className="block truncate text-[10.5px] text-muted">{email}</span>
          </span>
        </button>

        <div className="flex items-center justify-between px-1 pt-1 text-[10px] text-muted">
          <span><kbd className="kbd">/</kbd> focus</span>
          <span><kbd className="kbd">↵</kbd> log</span>
          <span><kbd className="kbd">{mac ? "⌘Z" : "Ctrl Z"}</kbd> undo</span>
        </div>
      </div>
    </aside>
  );
}
