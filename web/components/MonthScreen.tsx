"use client";

import { useEffect, useState } from "react";
import { api, type Budgets, type Category, type Entry, type Month } from "@/lib/api";
import { dayHeading, daysInMonth, inr, mondayOffset, monthOf, relativeLabel, tierBounds, tierFn, TIER_WORDS } from "@/lib/format";
import { useCategories } from "@/lib/categories";
import BudgetsSheet from "./BudgetsSheet";
import MonthHeader from "./MonthHeader";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const PAGE = 8;

export default function MonthScreen({ today, selected, setSelected, initials, onAccount, onAddToDay }: {
  today: string; selected: string; setSelected: (d: string) => void;
  initials: string; onAccount: () => void; onAddToDay: () => void;
}) {
  const { names: CATEGORIES } = useCategories();
  const [month, setMonth] = useState(monthOf(selected));
  const [data, setData] = useState<Month | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [filter, setFilter] = useState<Category | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [failed, setFailed] = useState(false);
  const [budgets, setBudgets] = useState<Budgets>({});
  const [budgetSheet, setBudgetSheet] = useState(false);

  useEffect(() => {
    let stale = false;
    setData(null); setFailed(false); setFilter(null); setShown(PAGE);
    Promise.all([api.month(month, today), api.entries(`month=${month}`), api.budgets()])
      .then(([m, e, b]) => { if (!stale) { setData(m); setEntries(e); setBudgets(b); } })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [month, today]);

  const ready = data?.month === month;
  const daily = (ready && data?.daily_totals) || {};
  const values = Object.values(daily);
  const tier = tierFn(values);
  const [q1, q2, q3] = tierBounds(values);
  const legend = ["₹0", `≤${inr(q1)}`, `≤${inr(q2)}`, `≤${inr(q3)}`, `>${inr(q3)}`];
  const isCurrent = month === monthOf(today);
  const inMonth = monthOf(selected) === month;
  const selTotal = daily[selected] ?? 0;

  const visible = entries.filter((e) => !filter || e.category === filter);
  const days = [...new Set(visible.map((e) => e.day))].sort().reverse();
  const total = data?.total ?? 0;
  // With many categories, show the ones that matter this month: spent in, limited, or being filtered.
  const active = CATEGORIES.filter((c) => (data?.category_totals[c] ?? 0) > 0 || budgets[c] || filter === c);
  const barCategories = active.length ? active : CATEGORIES;

  return (
    <main className="mx-auto min-h-dvh max-w-[430px] px-5 pb-40 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <MonthHeader month={month} today={today} onChange={setMonth} initials={initials} onAccount={onAccount} />

      {failed && <p role="alert" className="py-10 text-center text-[13px] text-muted">Could not load this month. Check your connection and try again.</p>}
      {!ready && !failed && <div aria-busy="true" className="h-64" />}

      {ready && data && (
        <div className="space-y-4">
          <section>
            <div className="flex items-baseline gap-2">
              <span className="tnum text-[36px] font-bold leading-none tracking-tight">{inr(total)}</span>
              <span className="text-[13px] text-muted">{isCurrent ? "so far" : "in total"}</span>
            </div>
            <div className="tnum mt-1 text-[12px] text-muted">{data.days_counted} days · {inr(data.daily_avg)}/day avg</div>
          </section>

          {data.entry_count === 0 ? (
            <p className="border border-dashed border-line p-6 text-center text-[13px] text-muted" style={{ borderRadius: "var(--radius-card)" }}>
              Nothing logged in this month.{isCurrent && " Add a note and the calendar fills in."}
            </p>
          ) : (
            <>
              <section className="border border-line bg-card p-3.5" style={{ borderRadius: "var(--radius-card)" }}>
                <div className="mb-2.5 flex items-center justify-between px-0.5 text-[12px]">
                  <span className="font-semibold">{inMonth ? dayHeading(selected, today) : "Pick a day"}</span>
                  {inMonth && <span className="tnum text-muted">{inr(selTotal)} · {TIER_WORDS[tier(selTotal)]}</span>}
                </div>
                <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold text-muted">
                  {LETTERS.map((l, i) => <span key={i}>{l}</span>)}
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: mondayOffset(month) }, (_, i) => <span key={`b${i}`} />)}
                  {Array.from({ length: daysInMonth(month) }, (_, i) => {
                    const n = i + 1;
                    const iso = `${month}-${String(n).padStart(2, "0")}`;
                    const future = iso > today;
                    const t = future ? 0 : tier(daily[iso] ?? 0);
                    const sel = iso === selected;
                    return (
                      <button key={iso} type="button" disabled={future} onClick={() => setSelected(iso)} aria-pressed={sel}
                        aria-label={`${dayHeading(iso, today)}, ${inr(daily[iso] ?? 0)}`}
                        className="tnum flex h-9 items-center justify-center text-[11.5px] font-semibold transition-transform active:scale-95 disabled:cursor-default"
                        style={{
                          background: future ? "transparent" : `var(--h${t})`, color: `var(--hf${t})`,
                          border: future ? "1px dashed var(--border)" : "none", opacity: future ? 0.55 : 1,
                          borderRadius: "var(--radius-cell)",
                          boxShadow: sel ? "0 0 0 2px var(--card), 0 0 0 4px var(--ink)" : "none",
                        }}>{n}</button>
                    );
                  })}
                </div>
                <div className="mt-3 border-t border-line pt-2.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-muted">
                    <span>Less</span>
                    <div className="flex items-center gap-1.5" aria-hidden>
                      {[0, 1, 2, 3, 4].map((t) => <span key={t} className="h-4 w-4 border border-line" style={{ background: `var(--h${t})`, borderRadius: 4 }} />)}
                    </div>
                    <span>More</span>
                  </div>
                  <div className="tnum mt-1 grid grid-cols-5 gap-1 text-center text-[9px] text-muted">{legend.map((r, i) => <span key={i}>{r}</span>)}</div>
                </div>
                {inMonth && selected <= today && (
                  <button type="button" onClick={onAddToDay}
                    className="mt-3 w-full rounded-xl bg-muted-bg py-2 text-[12.5px] font-semibold">Add a note for {relativeLabel(selected, today)}</button>
                )}
              </section>

              <section>
                <div className="mb-2 flex items-center justify-between px-0.5">
                  <h2 className="text-[12px] font-semibold text-muted">Categories</h2>
                  <div className="flex items-center gap-3">
                    {filter && <button type="button" onClick={() => { setFilter(null); setShown(PAGE); }} className="text-[12px] font-semibold text-accent underline">Clear filter</button>}
                    <button type="button" onClick={() => setBudgetSheet(true)} className="text-[12px] font-semibold underline underline-offset-2">Budgets</button>
                  </div>
                </div>
                <div className="space-y-2.5 border border-line bg-card p-3" style={{ borderRadius: "var(--radius-card)" }}>
                  {barCategories.map((c) => {
                    const v = data.category_totals[c] ?? 0;
                    const pct = total ? Math.round((v * 100) / total) : 0;
                    const limit = budgets[c];
                    const used = limit ? Math.round((v * 100) / limit) : 0;
                    const hot = !!limit && used >= 80;
                    const on = filter === c;
                    return (
                      <button key={c} type="button" aria-pressed={on} onClick={() => { setFilter(on ? null : c); setShown(PAGE); }} className="block w-full text-left">
                        <div className="mb-1 flex justify-between text-[12px]">
                          <span className={`font-semibold ${on ? "text-accent" : ""}`}>{c}{" "}
                            <span className={`tnum ml-1 font-normal ${hot ? "font-semibold text-accent" : "text-muted"}`}>
                              {limit ? (v > limit ? `over by ${inr(v - limit)}` : `${used}% of ${inr(limit)}`) : `${pct}%`}
                            </span>
                          </span>
                          <span className="tnum font-bold">{inr(v)}</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted-bg">
                          <div className="h-full rounded-full transition-[width] duration-300"
                            style={{ width: `${limit ? Math.min(100, used) : pct}%`, background: on || hot ? "var(--accent)" : "var(--h3)" }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-3 pt-1">
                {days.slice(0, shown).map((d) => {
                  const list = visible.filter((e) => e.day === d);
                  return (
                    <div key={d}>
                      <div className="mb-1.5 flex justify-between px-0.5 text-[11px] font-semibold text-muted">
                        <h3>{dayHeading(d, today)}</h3>
                        <span className="tnum">{inr(list.reduce((s, e) => s + e.amount, 0))}</span>
                      </div>
                      <ul className="divide-y divide-line border border-line bg-card" style={{ borderRadius: "var(--radius-card)" }}>
                        {list.map((e) => (
                          <li key={e.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[12.5px]">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate font-semibold">{e.merchant}</span>
                              <span className="shrink-0 rounded-full bg-muted-bg px-2 py-0.5 text-[10px] font-semibold text-muted">{e.category}</span>
                            </span>
                            <span className="tnum font-bold">{inr(e.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
                {days.length > shown && (
                  <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full rounded-xl border border-line py-2.5 text-[12.5px] font-semibold">Show earlier days</button>
                )}
              </section>
            </>
          )}
        </div>
      )}
      {budgetSheet && <BudgetsSheet budgets={budgets} onClose={() => setBudgetSheet(false)} onSaved={setBudgets} />}
    </main>
  );
}
