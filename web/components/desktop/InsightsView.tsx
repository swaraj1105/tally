"use client";

import { useState } from "react";
import { useCategories } from "@/lib/categories";
import { fromIso, inr, monthLabel, monthOf, shiftMonth } from "@/lib/format";
import { useInsightsData } from "@/lib/hooks";
import { budgetWarnings, TIER_NAMES, tierCounts } from "@/lib/insights";

export default function InsightsView({ today }: { today: string }) {
  const [month, setMonth] = useState(monthOf(today));
  const [copied, setCopied] = useState("");
  const { names } = useCategories();
  const { ins, data, previous, entries, budgets, failed, ready } = useInsightsData(month, today);

  const name = monthLabel(month).split(" ")[0];
  const prevName = monthLabel(shiftMonth(month, -1)).split(" ")[0].slice(0, 3);
  const cat = ready ? ins?.top_category : null;
  const full = ready && ins && data && cat && ins.top_merchant && ins.heaviest_day ? { ins, data, cat, merchant: ins.top_merchant, heaviest: ins.heaviest_day } : null;

  const spending = Object.values(data?.daily_totals ?? {}).filter((v) => v > 0).sort((a, b) => a - b);
  const middle = Math.floor(spending.length / 2);
  const median = spending.length === 0 ? 0 : spending.length % 2 ? spending[middle] : Math.round((spending[middle - 1] + spending[middle]) / 2);

  const byMerchant = new Map<string, { name: string; count: number; amount: number }>();
  for (const e of entries) {
    const m = byMerchant.get(e.merchant.toLowerCase()) ?? { name: e.merchant, count: 0, amount: 0 };
    m.count += 1;
    m.amount += e.amount;
    byMerchant.set(e.merchant.toLowerCase(), m);
  }
  const merchants = [...byMerchant.values()].sort((a, b) => b.amount - a.amount).slice(0, 5);

  const day = (iso: string) => fromIso(iso).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  const headline = full ? `${full.cat.name} is your biggest spend at ${inr(full.cat.amount)}, ${full.cat.percent}% of ${name}.` : "";
  const sentences = full ? [
    ...(full.cat.change_percent !== null
      ? [`${full.cat.name} is ${full.cat.change_percent >= 0 ? "up" : "down"} ${Math.abs(full.cat.change_percent)}% on last month (${inr(full.cat.previous_amount)} then).`] : []),
    ...budgetWarnings(full.data, budgets, names, today),
    `${full.merchant.name} leads your merchants: ${full.merchant.count} ${full.merchant.count === 1 ? "entry" : "entries"} adding up to ${inr(full.merchant.amount)}.`,
    `Your typical spending day is ${inr(median)}. ${day(full.heaviest.day)} was your heaviest at ${inr(full.heaviest.amount)}, and you had ${full.ins.no_spend_days} no-spend ${full.ins.no_spend_days === 1 ? "day" : "days"}.`,
  ] : [];

  async function copy() {
    try { await navigator.clipboard.writeText([headline, ...sentences].join("\n\n")); setCopied("Copied"); }
    catch { setCopied("Could not copy"); }
    setTimeout(() => setCopied(""), 2000);
  }

  const button = "rounded-lg border border-line bg-card px-2.5 py-1 text-[12px] font-medium text-muted disabled:opacity-30";
  const counts = full ? tierCounts(full.data) : [];
  // With nothing logged last month, every row would only say "new".
  const compare = (previous?.total ?? 0) > 0;

  return (
    <div className="anim-in max-w-[720px] pt-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <span className="text-[12px] font-medium uppercase tracking-[0.12em] text-muted">{monthLabel(month)} · Insights</span>
        <div className="flex gap-2">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className={button}>‹</button>
          <button type="button" disabled={month >= monthOf(today)} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className={button}>›</button>
          {full && <button type="button" onClick={copy} className={button}>{copied || "Copy summary"}</button>}
        </div>
      </div>

      {failed && <p role="alert" className="py-10 text-[13px] text-muted">Could not load insights. Check your connection and try again.</p>}
      {ready && ins && !cat && <p data-tour="insights" className="font-display text-[28px] leading-snug text-muted">Nothing logged for {name} yet. Add a note on the Add screen and your insights appear here.</p>}

      {full && (
        <>
          <h1 className="font-display mb-8 text-[38px] leading-[1.18] tracking-tight">
            {full.cat.name} is your biggest spend at <span className="tnum underline decoration-2 underline-offset-4" style={{ textDecorationColor: "var(--h3)" }}>{inr(full.cat.amount)}</span>, {full.cat.percent}% of {name}.
          </h1>
          <div className="space-y-4 text-[16px] leading-[1.7]">
            {sentences.map((s) => <p key={s} className={s.includes("budget") ? "font-semibold text-accent" : ""}>{s}</p>)}
          </div>

          <div className="mt-10 grid grid-cols-2 gap-10 border-t border-line pt-8">
            <section>
              <h2 className="mb-4 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">Top merchants</h2>
              <ul className="space-y-3">
                {merchants.map((m) => (
                  <li key={m.name}>
                    <div className="flex justify-between gap-2 text-[13.5px]">
                      <span className="min-w-0 truncate"><strong>{m.name}</strong> <span className="ml-1 text-[12px] text-muted">{m.count} {m.count === 1 ? "entry" : "entries"}</span></span>
                      <span className="tnum">{inr(m.amount)}</span>
                    </div>
                    <div className="mt-1 h-[3px] rounded-full bg-muted-bg"><div className="h-full rounded-full" style={{ width: `${(m.amount * 100) / merchants[0].amount}%`, background: "var(--h3)" }} /></div>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="mb-4 text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">By category{compare && ` vs ${prevName}`}</h2>
              <ul className="divide-y divide-line">
                {names.filter((c) => (full.data.category_totals[c] ?? 0) > 0).sort((a, b) => full.data.category_totals[b] - full.data.category_totals[a]).map((c) => {
                  const now = full.data.category_totals[c];
                  const before = previous?.category_totals[c] ?? 0;
                  const change = before ? Math.round(((now - before) * 100) / before) : null;
                  return (
                    <li key={c} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
                      <span>{c} <span className="tnum ml-1 text-[12px] text-muted">{Math.round((now * 100) / full.data.total)}%</span></span>
                      <span className="flex items-center gap-7">
                        {compare && <span className="tnum text-[12px] text-muted">{change === null ? "new" : change === 0 ? "→ flat" : `${change > 0 ? "↑" : "↓"} ${Math.abs(change)}%`}</span>}
                        <span className="tnum w-[72px] text-right">{inr(now)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <div data-tour="insights" className="mt-8 border-t border-line pt-5">
            <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={counts.map((c, i) => `${c} ${TIER_NAMES[i]}`).join(", ")}>
              {counts.map((c, i) => c > 0 && <div key={i} className="h-full" style={{ width: `${(c / full.ins.days_counted) * 100}%`, background: `var(--h${i})` }} />)}
            </div>
            <div className="tnum mt-2.5 flex flex-wrap gap-x-3 text-[12px] text-muted">{counts.map((c, i) => <span key={i}>{c} {TIER_NAMES[i]}</span>)}</div>
          </div>
        </>
      )}
    </div>
  );
}
