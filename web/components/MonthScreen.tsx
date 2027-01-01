"use client";

import { useEffect, useState } from "react";
import { type Category } from "@/lib/api";
import { SEARCH_LIMIT, useMonthData, useSearch } from "@/lib/hooks";
import { dayHeading, daysInMonth, inr, mondayOffset, monthOf, relativeLabel, searchHeading, shiftMonth, tierLegend, tierFn, TIER_WORDS } from "@/lib/format";
import { useCategories } from "@/lib/categories";
import BudgetsSheet from "./BudgetsSheet";
import CategoryPicker from "./CategoryPicker";
import CategoryPill from "./CategoryPill";
import EditForm from "./EditForm";
import Loading from "./Loading";
import MonthHeader from "./MonthHeader";
import PhoneRow from "./PhoneRow";
import SearchBox from "./SearchBox";
import { useLogger, useShown } from "@/lib/logger";
import { useFlip, useSwapClass } from "@/lib/motion";
import { useSwipe } from "@/lib/useSwipe";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const PAGE = 8;

export default function MonthScreen({ today, selected, setSelected, initials, onAccount, onAddToDay }: {
  today: string; selected: string; setSelected: (d: string) => void;
  initials: string; onAccount: () => void; onAddToDay: () => void;
}) {
  const { names: CATEGORIES } = useCategories();
  const [month, setMonth] = useState(monthOf(selected));
  const [filter, setFilter] = useState<Category | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [dayPicked, setDayPicked] = useState(false);
  const [budgetSheet, setBudgetSheet] = useState(false);
  const [query, setQuery] = useState("");
  const [slide, setSlide] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [choosing, setChoosing] = useState<number | null>(null);
  const search = useSearch(query);
  const { find } = useLogger();
  const list = useFlip<HTMLElement>();
  const { data, entries, budgets, setBudgets, failed, ready } = useMonthData(month, today);

  useEffect(() => { setFilter(null); setShown(PAGE); setDayPicked(false); setEditing(null); }, [month]);

  function goTo(next: string) {
    if (next > monthOf(today) || next === month) return;
    setSlide(next < month ? "slide-prev" : "slide-next");
    setMonth(next);
  }
  const swipe = useSwipe(
    () => { if (!search.active) goTo(shiftMonth(month, -1)); },
    () => { if (!search.active) goTo(shiftMonth(month, 1)); },
    month < monthOf(today),
  );

  const daily = (ready && data?.daily_totals) || {};
  const values = Object.values(daily);
  const tier = tierFn(values);
  const legend = tierLegend(values);
  const isCurrent = month === monthOf(today);
  const inMonth = monthOf(selected) === month;
  const selTotal = daily[selected] ?? 0;

  // Tapping a day shows only that day's entries. Tapping it again brings back the month.
  const picked = dayPicked && monthOf(selected) === month ? selected : null;
  function pickDay(iso: string) {
    setDayPicked(iso !== picked);
    setSelected(iso);
    setShown(PAGE);
  }

  const swap = useSwapClass(picked ?? "all", "swap-in");
  const current = useShown(entries, (e) => monthOf(e.day) === month);
  const visible = current.filter((e) => (!filter || e.category === filter) && (!picked || e.day === picked));
  const days = [...new Set(visible.map((e) => e.day))].sort().reverse();
  const picking = current.find((e) => e.id === choosing) ?? null;
  const total = data?.total ?? 0;
  // With many categories, show the ones that matter this month: spent in, limited, or being filtered.
  const active = CATEGORIES.filter((c) => (data?.category_totals[c] ?? 0) > 0 || budgets[c] || filter === c);
  const barCategories = active.length ? active : CATEGORIES;

  // Sits under the calendar while a day is picked, so the result of the tap is in view.
  const entryList = (
              <section key={picked ?? "all"} ref={list} className={`relative space-y-3 pt-1 ${swap}`}>
                {picked && (
                  <div className="flex items-center justify-between gap-3 px-0.5 text-[12px]">
                    <span className="font-semibold text-muted">Showing one day</span>
                    <button type="button" onClick={() => setDayPicked(false)} className="py-1 font-semibold text-accent underline underline-offset-2">Show whole month</button>
                  </div>
                )}
                {picked && days.length === 0 && (
                  <p className="border border-dashed border-line p-4 text-center text-[13px] text-muted" style={{ borderRadius: "var(--radius-card)" }}>{`Nothing ${filter ? `in ${filter} ` : ""}logged on ${dayHeading(picked, today)}.`}</p>
                )}
                {days.slice(0, shown).map((d) => {
                  const rows = visible.filter((e) => e.day === d);
                  return (
                    <div key={d} data-flip={d}>
                      <div className="mb-1.5 flex justify-between px-0.5 text-[12px] font-semibold text-muted">
                        <h3>{dayHeading(d, today)}</h3>
                        <span className="tnum">{inr(rows.reduce((s, e) => s + e.amount, 0))}</span>
                      </div>
                      <ul className="divide-y divide-line border border-line bg-card" style={{ borderRadius: "var(--radius-card)" }}>
                        {rows.map((e) => (
                          editing === e.id ? (
                            <li key={e.id} data-flip={e.id} className="anim-in p-2.5">
                              <EditForm entry={e} today={today} onDone={() => setEditing(null)} />
                            </li>
                          ) : (
                            <PhoneRow key={e.id} entry={e} choosing={choosing === e.id} className="py-2 pl-3.5 pr-1.5"
                              onCategory={() => setChoosing(e.id)} onEdit={() => setEditing(e.id)} />
                          )
                        ))}
                      </ul>
                    </div>
                  );
                })}
                {days.length > shown && (
                  <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full rounded-xl border border-line py-2.5 text-[12.5px] font-semibold">Show earlier days</button>
                )}
              </section>
  );

  // Search covers every month. A result opens its day on the Add screen.
  const foundDays = [...new Set(search.entries.map((e) => e.day))];
  const results = (
    <section className="space-y-3" aria-live="polite">
      {search.failed ? (
        <p role="alert" className="py-8 text-center text-[13px] text-muted">Could not search. Check your connection and try again.</p>
      ) : search.ready && search.entries.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-muted">Nothing matches “{query.trim()}”.</p>
      ) : search.entries.length > 0 && (
        <p className="tnum px-0.5 text-[12px] font-semibold text-muted">
          {search.entries.length >= SEARCH_LIMIT ? `Newest ${SEARCH_LIMIT} matches` :
            `${search.entries.length} ${search.entries.length === 1 ? "match" : "matches"} · ${inr(search.entries.reduce((n, e) => n + e.amount, 0))}`}
          {" "}· tap one to open its day
        </p>
      )}
      {foundDays.map((d) => (
        <div key={d}>
          <h3 className="mb-1.5 px-0.5 text-[12px] font-semibold text-muted">{searchHeading(d, today)}</h3>
          <ul className="divide-y divide-line border border-line bg-card" style={{ borderRadius: "var(--radius-card)" }}>
            {search.entries.filter((e) => e.day === d).map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => { setSelected(e.day); onAddToDay(); find(e.id); }} className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-[12.5px]">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">{e.merchant}</span>
                    <span className="shrink-0 rounded-full bg-muted-bg px-2 py-0.5 text-[12px] font-semibold text-muted">{e.category}</span>
                  </span>
                  <span className="tnum font-bold">{inr(e.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );

  return (
    <main {...swipe} className="mx-auto min-h-dvh max-w-[430px] overflow-x-clip px-5 pb-40 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <MonthHeader month={month} today={today} onChange={goTo} initials={initials} onAccount={onAccount} />
      <SearchBox value={query} onChange={setQuery} className="mb-4 rounded-xl" />

      {search.active ? results : (<>

      {failed && <p role="alert" className="py-10 text-center text-[13px] text-muted">Could not load this month. Check your connection and try again.</p>}
      {!ready && !failed && <Loading />}

      {ready && data && (
        <div key={month} data-drag className={`space-y-4 ${slide}`}>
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
              <button type="button" data-tour="budgets" onClick={() => setBudgetSheet(true)}
                className="mx-auto mt-3 block rounded-xl border border-line bg-card px-4 py-2 text-[12.5px] font-semibold text-ink">Budgets</button>
            </p>
          ) : (
            <>
              <section className="border border-line bg-card p-3.5" style={{ borderRadius: "var(--radius-card)" }}>
                <div className="mb-2.5 flex items-center justify-between px-0.5 text-[12px]">
                  <span className="font-semibold">{inMonth ? dayHeading(selected, today) : "Pick a day"}</span>
                  {inMonth && <span className="tnum text-muted">{inr(selTotal)} · {TIER_WORDS[tier(selTotal)]}</span>}
                </div>
                <div className="mb-1.5 grid grid-cols-7 gap-1.5 text-center text-[12px] font-semibold text-muted">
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
                      <button key={iso} type="button" disabled={future} onClick={() => pickDay(iso)} aria-pressed={sel}
                        aria-label={`${dayHeading(iso, today)}, ${inr(daily[iso] ?? 0)}`}
                        className="tnum flex h-9 items-center justify-center text-[12px] font-semibold transition-transform active:scale-95 disabled:cursor-default"
                        style={{
                          background: future ? "transparent" : `var(--h${t})`, color: `var(--hf${t})`,
                          border: future ? "1px dashed var(--border)" : "none", opacity: future ? 0.55 : 1,
                          borderRadius: "var(--radius-cell)",
                          boxShadow: sel ? "0 0 0 2px var(--card), 0 0 0 4px var(--ink)" : "none",
                        }}>{n}</button>
                    );
                  })}
                </div>
                {/* One line: each colour and the amounts it stands for. */}
                <div className="tnum mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-line pt-2.5 text-[12px] text-muted" aria-label="Colour key">
                  {legend.map(({ tier: t, label }) => (
                    <span key={t} className="flex items-center gap-1 whitespace-nowrap">
                      <span aria-hidden className="h-3 w-3 rounded-[3px] border border-line" style={{ background: `var(--h${t})` }} />{label}
                    </span>
                  ))}
                </div>
                {inMonth && selected <= today && (
                  <button type="button" onClick={onAddToDay}
                    className="mt-3 w-full rounded-xl bg-muted-bg py-2 text-[12.5px] font-semibold">Add a note for {relativeLabel(selected, today)}</button>
                )}
              </section>

              {picked && entryList}

              <section>
                <div className="mb-2 flex items-center justify-between px-0.5">
                  <h2 className="text-[12px] font-semibold text-muted">Categories</h2>
                  <div className="flex items-center gap-3">
                    {filter && <button type="button" onClick={() => { setFilter(null); setShown(PAGE); }} className="text-[12px] font-semibold text-accent underline">Clear filter</button>}
                    <button type="button" data-tour="budgets" onClick={() => setBudgetSheet(true)} className="text-[12px] font-semibold underline underline-offset-2">Budgets</button>
                  </div>
                </div>
                <div className="space-y-2.5 border border-line bg-card p-3" style={{ borderRadius: "var(--radius-card)" }}>
                  {barCategories.map((c) => {
                    const v = data.category_totals[c] ?? 0;
                    const pct = total ? Math.round((v * 100) / total) : 0;
                    const limit = budgets[c];
                    const hot = !!limit && v * 100 >= limit * 80;
                    const on = filter === c;
                    return (
                      <button key={c} type="button" aria-pressed={on} onClick={() => { setFilter(on ? null : c); setShown(PAGE); }} className="block w-full text-left">
                        <div className="mb-1 flex justify-between text-[12px]">
                          <span className={`font-semibold ${on ? "text-accent" : ""}`}>{c}{" "}
                            <span className="tnum ml-1 font-normal text-muted">{pct}%</span>
                          </span>
                          <span className="tnum font-bold">{inr(v)}</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted-bg">
                          <div className="h-full rounded-full transition-[width] duration-300"
                            style={{ width: `${pct}%`, background: on ? "var(--accent)" : "var(--h3)" }} />
                        </div>
                        {limit ? (
                          <div className={`tnum mt-1 text-[12px] ${hot ? "font-semibold text-accent" : "text-muted"}`}>
                            {v > limit ? `Over by ${inr(v - limit)}, budget ${inr(limit)}` : `${inr(limit - v)} left of ${inr(limit)}`}
                          </div>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>

              {!picked && entryList}
            </>
          )}
        </div>
      )}
      </>)}
      {picking && <CategoryPicker entry={picking} onClose={() => setChoosing(null)} />}
      {budgetSheet && <BudgetsSheet budgets={budgets} onClose={() => setBudgetSheet(false)} onSaved={setBudgets} />}
    </main>
  );
}
