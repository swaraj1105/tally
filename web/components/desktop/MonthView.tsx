"use client";

import { useEffect, useState } from "react";
import { type Category } from "@/lib/api";
import { useCategories } from "@/lib/categories";
import { dayHeading, daysInMonth, inr, mondayOffset, monthLabel, monthOf, relativeLabel, searchHeading, shiftMonth, tierLegend, tierFn } from "@/lib/format";
import { SEARCH_LIMIT, useMonthData, useSearch } from "@/lib/hooks";
import { useLogger, useShown } from "@/lib/logger";
import { useFlip, useSwapClass } from "@/lib/motion";
import CategoryPicker from "../CategoryPicker";
import EditForm from "../EditForm";
import PendingRows from "../PendingRows";
import SearchBox from "../SearchBox";
import EntryRow from "./EntryRow";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const PAGE = 8;

export default function MonthView({ today, selected, setSelected, onBudgets }: {
  today: string; selected: string; setSelected: (d: string) => void; onBudgets: () => void;
}) {
  const [month, setMonth] = useState(monthOf(selected));
  const [filter, setFilter] = useState<Category | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [dayPicked, setDayPicked] = useState(false);
  const [picking, setPicking] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const [query, setQuery] = useState("");
  const search = useSearch(query);
  const { log, pending } = useLogger();
  const list = useFlip<HTMLDivElement>();
  const { names } = useCategories();
  const { data, entries, failed, ready } = useMonthData(month, today);

  useEffect(() => { setFilter(null); setShown(PAGE); setDayPicked(false); }, [month]);

  const daily = (ready && data?.daily_totals) || {};
  const values = Object.values(daily);
  const tier = tierFn(values);
  const legend = tierLegend(values);
  const total = (ready && data?.total) || 0;
  const spentDays = Object.entries(daily).filter(([d, v]) => v > 0 && d <= today).length;
  const zeroDays = ready && data ? Math.max(0, data.days_counted - spentDays) : 0;
  const cats = names.map((c) => [c, (ready && data?.category_totals[c]) || 0] as const).filter(([c, v]) => v > 0 || filter === c);

  // Tapping a day shows only that day's entries. Tapping it again brings back the month.
  const picked = dayPicked && monthOf(selected) === month ? selected : null;
  function pickDay(iso: string) {
    setDayPicked(iso !== picked);
    setSelected(iso);
    setShown(PAGE);
  }

  const swap = useSwapClass(picked ?? "all", "swap-in");

  // While searching, the list shows matches from every month in place of this month's days.
  const monthEntries = useShown(entries, (e) => monthOf(e.day) === month);
  const found = useShown(search.entries, () => false);
  const inMonthList = ready ? monthEntries.filter((e) => (!filter || e.category === filter) && (!picked || e.day === picked)) : [];
  const visible = search.active ? found : inMonthList;
  const unsaved = search.active ? [] : pending.filter((p) => monthOf(p.day) === month && (!picked || p.day === picked)
    && (!filter || p.parsed.some((r) => r.category === filter)));
  const days = [...new Set([...visible, ...unsaved].map((e) => e.day))].sort().reverse();
  const limit = search.active ? days.length : shown;
  const pickingEntry = visible.find((e) => e.id === picking) ?? null;
  // Quick logging goes to the selected day when it is in the month on screen, otherwise to today.
  const logDay = monthOf(selected) === month && selected <= today ? selected : today;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const note = text;
    let sent = false;
    setHint("");
    const result = await log(note, logDay, { onSend: () => { sent = true; setText(""); } });
    if (result.repeat) return;
    if (result.ok) { if (!sent) setText(""); return; }
    setHint(result.error ?? "");
    if (sent) setText((now) => now || note);
  }

  const nav = "flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-[16px] font-bold text-muted disabled:opacity-30";
  const chip = (on: boolean) => `tnum rounded-full border px-3 py-1.5 text-[12px] font-medium ${on ? "border-ink bg-ink text-bg" : "border-line bg-card"}`;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[36px] leading-none tracking-tight">{monthLabel(month)}</h1>
          <p className="mt-2 text-[13px] text-muted">
            <strong className="tnum text-ink">{inr(total)}</strong> {month === monthOf(today) ? "so far" : "in total"} · {spentDays} logged {spentDays === 1 ? "day" : "days"} · {zeroDays} zero-spend {zeroDays === 1 ? "day" : "days"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SearchBox value={query} onChange={setQuery} className="w-[230px] rounded-lg !py-0 [&_input]:py-1.5" />
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className={nav}>‹</button>
          <button type="button" disabled={month >= monthOf(today)} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className={nav}>›</button>
          <button type="button" data-tour="budgets" onClick={onBudgets} className="h-8 rounded-lg border border-line bg-card px-3 text-[12px] font-medium">Budgets</button>
        </div>
      </div>

      {failed && <p role="alert" className="py-10 text-center text-[13px] text-muted">Could not load this month. Check your connection and try again.</p>}

      <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div>
          <div className="rounded-2xl border border-line bg-card p-5">
            <div className="mb-2 grid grid-cols-7 gap-2 text-center text-[12px] text-muted">{LETTERS.map((l, i) => <span key={i}>{l}</span>)}</div>
            <div className="grid grid-cols-7 gap-2">
              {Array.from({ length: mondayOffset(month) }, (_, i) => <span key={`b${i}`} />)}
              {Array.from({ length: daysInMonth(month) }, (_, i) => {
                const iso = `${month}-${String(i + 1).padStart(2, "0")}`;
                const future = iso > today;
                const value = daily[iso] ?? 0;
                const t = future ? 0 : tier(value);
                return (
                  <button key={iso} type="button" disabled={future} onClick={() => pickDay(iso)} aria-pressed={iso === selected}
                    aria-label={`${dayHeading(iso, today)}, ${inr(value)}`} title={`${dayHeading(iso, today)} · ${inr(value)}`}
                    className={`heat flex h-[72px] min-w-0 flex-col justify-between rounded-[10px] p-2 text-left ${iso === selected ? "heat-selected" : ""} ${future ? "heat-future" : ""}`}
                    style={future ? undefined : { background: `var(--h${t})`, color: `var(--hf${t})` }}>
                    <span className="tnum text-[12px]">{i + 1}</span>
                    <span className="tnum truncate text-[12px] font-semibold">{future ? "" : value > 0 ? inr(value) : "—"}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3 text-[12px] text-muted">
              <span>Less</span>
              <span className="tnum flex flex-wrap justify-center gap-x-3 gap-y-1">
                {legend.map(({ tier: t, label }) => <span key={t} className="flex items-center gap-1"><span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: `var(--h${t})` }} />{label}</span>)}
              </span>
              <span>More</span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
            <button type="button" aria-pressed={!filter} onClick={() => setFilter(null)} className={chip(!filter)}>All {inr(total)}</button>
            {cats.map(([c, v]) => (
              <button key={c} type="button" aria-pressed={filter === c} onClick={() => { setFilter(filter === c ? null : c); setShown(PAGE); }} className={chip(filter === c)}>
                {c} {inr(v)} <span className="opacity-70">({total ? Math.round((v * 100) / total) : 0}%)</span>
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0">
          <form onSubmit={submit} className="flex items-center gap-2 rounded-2xl border border-line bg-card py-2 pl-4 pr-2 focus-within:border-accent">
            <input id="note" value={text} onChange={(e) => { setText(e.target.value); setHint(""); }} autoComplete="off" aria-label="What did you spend?"
              placeholder={`Log to ${relativeLabel(logDay, today)}…`} className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted" />
            <button type="submit" aria-label="Log entry" className="rounded-lg bg-muted-bg px-3 py-1.5 text-[12px] font-semibold">Log</button>
          </form>
          {hint && <p role="alert" className="mt-1.5 px-1 text-[12px] font-medium text-accent">{hint}</p>}

          {search.active && (
            <p aria-live="polite" className="tnum mt-4 text-[12px] font-medium text-muted">
              {search.failed ? "Could not search. Check your connection and try again." : !search.ready && !visible.length ? "Searching…" :
                !visible.length ? `Nothing matches “${query.trim()}”.` :
                visible.length >= SEARCH_LIMIT ? `Newest ${SEARCH_LIMIT} matches, from every month` :
                `${visible.length} ${visible.length === 1 ? "match" : "matches"} from every month · ${inr(visible.reduce((n, e) => n + e.amount, 0))}`}
            </p>
          )}
          {!search.active && picked && (
            <div className="mt-4 flex items-center justify-between gap-3 text-[12px]">
              <span className="font-medium text-muted">Showing one day</span>
              <button type="button" onClick={() => setDayPicked(false)} className="font-semibold text-accent underline underline-offset-2">Show whole month</button>
            </div>
          )}
          {!search.active && ready && days.length === 0 && <p className="py-10 text-center text-[13px] text-muted">{picked ? `Nothing ${filter ? `in ${filter} ` : ""}logged on ${dayHeading(picked, today)}.` : "Nothing logged in this month."}</p>}
          <div key={picked ?? "all"} ref={list} className={`relative mt-4 space-y-5 ${swap}`}>
            {days.slice(0, limit).map((d) => {
              const rows = visible.filter((e) => e.day === d);
              return (
                <section key={d} data-flip={d}>
                  <div className="flex justify-between border-b border-line pb-2 text-[12px] text-muted">
                    <h2 className="font-medium">{searchHeading(d, today)}</h2>
                    <span className="tnum">{inr(rows.reduce((n, e) => n + e.amount, 0))}</span>
                  </div>
                  <ul className="divide-y divide-line">
                    <PendingRows items={unsaved.filter((p) => p.day === d)} className="py-2.5 pr-[68px]" />
                    {rows.map((e) => editing === e.id ? (
                      <li key={e.id} data-flip={e.id} className="py-2"><div className="rounded-xl border border-accent bg-card p-2"><EditForm entry={e} today={today} onDone={() => setEditing(null)} /></div></li>
                    ) : (
                      <EntryRow key={e.id} entry={e} onCategory={() => setPicking(e.id)} onEdit={() => setEditing(e.id)} />
                    ))}
                  </ul>
                </section>
              );
            })}
            {days.length > limit && <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full rounded-xl border border-line py-2.5 text-[12.5px] font-semibold">Show earlier days</button>}
          </div>
        </div>
      </div>
      {pickingEntry && <CategoryPicker entry={pickingEntry} onClose={() => setPicking(null)} />}
    </div>
  );
}
