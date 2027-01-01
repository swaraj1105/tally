"use client";

import { useState } from "react";
import { fromIso, inr, monthLabel, monthOf, shiftMonth } from "@/lib/format";
import { useCategories } from "@/lib/categories";
import { useInsightsData } from "@/lib/hooks";
import { budgetWarnings, TIER_NAMES, tierCounts } from "@/lib/insights";
import Loading from "./Loading";
import MonthHeader from "./MonthHeader";
import { useSwipe } from "@/lib/useSwipe";

type Row = { name: string; amount: number };

/** Each bar is a share of the month's total, so a longer bar always means more money. */
function Bars({ title, rows, total }: { title: string; rows: Row[]; total: number }) {
  if (!total || rows.length === 0) return null;
  return (
    <section className="mt-8 border-t border-line pt-5">
      <h2 className="mb-3 text-[13px] font-semibold text-muted">{title}</h2>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.name}>
            <div className="mb-1 flex justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate font-semibold">{r.name} <span className="tnum ml-1 font-normal text-muted">{Math.round((r.amount * 100) / total)}%</span></span>
              <span className="tnum font-bold">{inr(r.amount)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted-bg">
              <div className="h-full rounded-full" style={{ width: `${(r.amount * 100) / total}%`, background: "var(--h3)" }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function InsightsScreen({ today, initials, onAccount, ruleCount }: {
  today: string; initials: string; onAccount: () => void; ruleCount: number | null;
}) {
  const { names: CATEGORIES } = useCategories();
  const [month, setMonth] = useState(monthOf(today));
  const { ins, data, entries, budgets, failed, ready } = useInsightsData(month, today);
  const [slide, setSlide] = useState("");
  function goTo(next: string) {
    if (next > monthOf(today) || next === month) return;
    setSlide(next < month ? "slide-prev" : "slide-next");
    setMonth(next);
  }
  const swipe = useSwipe(() => goTo(shiftMonth(month, -1)), () => goTo(shiftMonth(month, 1)), month < monthOf(today));
  const name = monthLabel(month).split(" ")[0];
  const counts = ready && data ? tierCounts(data) : [0, 0, 0, 0, 0];
  const budgetLines = ready && data ? budgetWarnings(data, budgets, CATEGORIES, today) : [];

  const cat = ready ? ins?.top_category : null;
  const dayName = (iso: string) => fromIso(iso).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  const topCategories = CATEGORIES.map((c) => ({ name: c, amount: (ready && data?.category_totals[c]) || 0 }))
    .filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 5);
  const byMerchant = new Map<string, Row>();
  for (const e of ready ? entries : []) {
    const key = e.merchant.toLowerCase();
    byMerchant.set(key, { name: e.merchant, amount: (byMerchant.get(key)?.amount ?? 0) + e.amount });
  }
  const topMerchants = [...byMerchant.values()].sort((a, b) => b.amount - a.amount).slice(0, 5);

  return (
    <main {...swipe} className="mx-auto min-h-dvh max-w-[430px] overflow-x-clip px-5 pb-40 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <MonthHeader month={month} today={today} onChange={goTo} initials={initials} onAccount={onAccount} subtitle="Insights" />

      {failed && <p role="alert" className="py-10 text-center text-[13px] text-muted">Could not load insights. Check your connection and try again.</p>}
      {!ready && !failed && <Loading />}

      <div key={month} data-drag className={ready ? slide : ""}>
      {ready && ins && !cat && (
        <p data-tour="insights" className="mt-6 text-[16px] leading-[1.6] text-muted">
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

          <Bars title="Top categories" rows={topCategories} total={data?.total ?? 0} />
          <Bars title="Top merchants" rows={topMerchants} total={data?.total ?? 0} />

          <div data-tour="insights" className="mt-8 border-t border-line pt-5">
            <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full" role="img"
              aria-label={counts.map((c, i) => `${c} ${TIER_NAMES[i]}`).join(", ")}>
              {counts.map((c, i) => c > 0 && <div key={i} className="h-full" style={{ width: `${(c / ins.days_counted) * 100}%`, background: `var(--h${i})` }} />)}
            </div>
            <div className="tnum mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted">
              {counts.map((c, i) => <span key={i}>{c} {TIER_NAMES[i]}</span>)}
            </div>
          </div>
        </>
      )}

      </div>

      {ruleCount !== null && ruleCount > 0 && (
        <button type="button" onClick={onAccount} className="mt-8 text-left text-[12px] font-medium text-muted underline underline-offset-4">
          Tally knows {ruleCount} {ruleCount === 1 ? "merchant" : "merchants"} you taught it
        </button>
      )}
    </main>
  );
}
