"use client";

import { useEffect, useState } from "react";
import { api, type Budgets, type Insights, type Month } from "@/lib/api";
import { daysInMonth, fromIso, inr, monthLabel, monthOf, tierFn } from "@/lib/format";
import { useCategories } from "@/lib/categories";
import MonthHeader from "./MonthHeader";

const TIER_NAMES = ["no spend", "quiet", "light", "middling", "heavy"];

export default function InsightsScreen({ today, initials, onAccount, ruleCount }: {
  today: string; initials: string; onAccount: () => void; ruleCount: number | null;
}) {
  const { names: CATEGORIES } = useCategories();
  const [month, setMonth] = useState(monthOf(today));
  const [ins, setIns] = useState<Insights | null>(null);
  const [data, setData] = useState<Month | null>(null);
  const [failed, setFailed] = useState(false);
  const [budgets, setBudgets] = useState<Budgets>({});

  useEffect(() => {
    let stale = false;
    setIns(null); setData(null); setFailed(false);
    Promise.all([api.insights(month, today), api.month(month, today), api.budgets()])
      .then(([i, m, b]) => { if (!stale) { setIns(i); setData(m); setBudgets(b); } })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [month, today]);

  // Show data only once it belongs to the month on screen, so a switch never flashes the old month.
  const ready = ins?.month === month && data?.month === month;
  const name = monthLabel(month).split(" ")[0];
  const tier = tierFn(Object.values(data?.daily_totals ?? {}));
  const counts = [0, 0, 0, 0, 0];
  if (data) {
    for (let d = 1; d <= data.days_counted; d++) {
      counts[tier(data.daily_totals[`${month}-${String(d).padStart(2, "0")}`] ?? 0)]++;
    }
  }

  // Budget warnings only make sense while the month is still running.
  const daysLeft = daysInMonth(month) - Number(today.slice(8));
  const budgetLines = !ready || month !== monthOf(today) ? [] : CATEGORIES.flatMap((c) => {
    const limit = budgets[c];
    const spent = data?.category_totals[c] ?? 0;
    if (!limit || spent * 100 < limit * 80) return [];
    if (spent > limit) return [`${c} is over its ${inr(limit)} budget by ${inr(spent - limit)}.`];
    const left = daysLeft === 0 ? "on the last day" : `with ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
    return [`${c} is at ${Math.round((spent * 100) / limit)}% of its ${inr(limit)} budget, ${left}.`];
  });

  const cat = ready ? ins?.top_category : null;
  const dayName = (iso: string) => fromIso(iso).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    <main className="mx-auto min-h-dvh max-w-[430px] px-5 pb-40 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <MonthHeader month={month} today={today} onChange={setMonth} initials={initials} onAccount={onAccount} subtitle="Insights" />

      {failed && <p role="alert" className="py-10 text-center text-[13px] text-muted">Could not load insights. Check your connection and try again.</p>}
      {!ready && !failed && <div aria-busy="true" className="h-64" />}

      {ready && ins && !cat && (
        <p className="mt-6 text-[16px] leading-[1.6] text-muted">
          Nothing logged for {name} yet. Add a note on the Add screen and your insights appear here.
        </p>
      )}

      {ready && ins && cat && ins.top_merchant && ins.heaviest_day && (
        <>
          <div className="mt-4 space-y-5 text-[16.5px] leading-[1.6]">
            <p><strong>{cat.name}</strong> is your biggest spend at <strong className="tnum">{inr(cat.amount)}</strong>, <strong className="tnum">{cat.percent}%</strong> of {name}.</p>
            {cat.change_percent !== null && (
              <p>
                {cat.name} is <strong className="text-accent">{cat.change_percent >= 0 ? "up" : "down"} {Math.abs(cat.change_percent)}%</strong> on last month
                {" "}(<span className="tnum">{inr(cat.previous_amount)}</span> then).
              </p>
            )}
            {budgetLines.map((l) => <p key={l} className="font-semibold text-accent">{l}</p>)}
            <p><strong>{ins.top_merchant.name}</strong> leads your merchants: <strong>{ins.top_merchant.count} {ins.top_merchant.count === 1 ? "entry" : "entries"}</strong> adding up to <strong className="tnum">{inr(ins.top_merchant.amount)}</strong>.</p>
            <p>
              <strong>{dayName(ins.heaviest_day.day)}</strong> was your heaviest day at <strong className="tnum">{inr(ins.heaviest_day.amount)}</strong>
              {ins.days_counted > 0 && <>; you had <strong>{ins.no_spend_days} no-spend {ins.no_spend_days === 1 ? "day" : "days"}</strong></>}.
            </p>
          </div>

          <div className="mt-8 border-t border-line pt-5">
            <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full" role="img"
              aria-label={counts.map((c, i) => `${c} ${TIER_NAMES[i]}`).join(", ")}>
              {counts.map((c, i) => c > 0 && <div key={i} className="h-full" style={{ width: `${(c / ins.days_counted) * 100}%`, background: `var(--h${i})` }} />)}
            </div>
            <div className="tnum mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
              {counts.map((c, i) => <span key={i}>{c} {TIER_NAMES[i]}</span>)}
            </div>
          </div>
        </>
      )}

      {ruleCount !== null && ruleCount > 0 && (
        <button type="button" onClick={onAccount} className="mt-8 text-left text-[12px] font-medium text-muted underline underline-offset-4">
          Tally knows {ruleCount} {ruleCount === 1 ? "merchant" : "merchants"} you taught it
        </button>
      )}
    </main>
  );
}
