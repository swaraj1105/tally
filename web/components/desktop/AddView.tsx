"use client";

import { useState } from "react";
import { type Parsed } from "@/lib/api";
import { useCategories } from "@/lib/categories";
import { dayHeading, daysInMonth, fromIso, inr, mondayOffset, monthLabel, monthOf, relativeLabel, TIER_WORDS } from "@/lib/format";
import { useMonthData, usePreview, useWeek } from "@/lib/hooks";
import { useCountUp, useFlip, useSwapClass } from "@/lib/motion";
import { useLogger, useShown } from "@/lib/logger";
import CategoryPicker from "../CategoryPicker";
import CategoryTip, { useCategoryTip } from "../CategoryTip";
import EditForm from "../EditForm";
import PendingRows from "../PendingRows";
import EntryRow from "./EntryRow";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const SOURCE: Record<Parsed["confidence"], string> = { named: "named in note", learned: "learned rule", dict: "dictionary", fallback: "default guess" };

export default function AddView({ today, selected, setSelected, onOpenMonth, onAccount, ruleCount }: {
  today: string; selected: string; setSelected: (d: string) => void;
  onOpenMonth: () => void; onAccount: () => void; ruleCount: number | null;
}) {
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const [picking, setPicking] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const { log: save, offline, waiting, pending } = useLogger();
  const { week, entries, loaded, chips, dailyTotals, tier, prevWeekDay, nextWeekDay } = useWeek(today, selected);
  const [preview, reading] = usePreview(text, selected, today);
  const list = useFlip<HTMLUListElement>();
  const swap = useSwapClass(selected, "swap-in");
  const [tip, dismissTip] = useCategoryTip();

  // The note shows as a faded row at once. A typed note leaves the box, and comes back if it cannot be saved.
  async function log(note: string, chip?: string) {
    setHint("");
    const parsed = chip === undefined ? reading : null;
    let sent = false;
    const result = await save(note, selected, {
      parsed, label: chip,
      onSend: () => {
        sent = true;
        if (chip === undefined) setText("");
        const day = parsed?.[0]?.day;
        if (day && day <= today) setSelected(day);
      },
    });
    if (result.repeat) return;
    if (!result.ok) {
      setHint(result.error ?? "");
      if (sent && chip === undefined) setText((now) => now || note);
      return;
    }
    if (!sent && chip === undefined) setText("");
    if (!parsed?.length && result.day && result.day <= today) setSelected(result.day);
  }

  const selTotal = dailyTotals[selected] ?? 0;
  const shownTotal = useCountUp(selTotal, loaded ? selected : "");
  const all = useShown(entries, (e) => e.day === selected);
  const dayEntries = all.filter((e) => e.day === selected);
  const dayPending = pending.filter((p) => p.day === selected);
  const pickingEntry = all.find((e) => e.id === picking) ?? null;
  const longDate = fromIso(selected).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const arrow = "flex w-7 items-center justify-center rounded-lg text-[16px] font-bold text-muted hover:bg-muted-bg disabled:opacity-30";
  const one = preview.length === 1 ? preview[0] : null;

  return (
    <div className="grid grid-cols-1 items-start gap-10 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4" aria-live="polite">
          <div>
            <div className="text-[12px] font-medium uppercase tracking-[0.1em] text-muted">{longDate}</div>
            <div className="mt-1 flex items-baseline gap-3">
              <h1 className="font-display tnum text-[48px] leading-none tracking-tight">{loaded ? inr(shownTotal) : "–"}</h1>
              <span className="text-[14px] text-muted">{relativeLabel(selected, today)}{loaded && `, ${TIER_WORDS[tier(selTotal)]}`}</span>
            </div>
          </div>
          {selected !== today && (
            <button type="button" onClick={() => setSelected(today)} className="rounded-full bg-muted-bg px-3 py-1.5 text-[12px] font-medium">Back to today →</button>
          )}
        </div>

        <div className="flex items-stretch gap-1">
          <button type="button" onClick={() => setSelected(prevWeekDay)} aria-label="Previous week" className={arrow}>‹</button>
          <div className="grid min-w-0 flex-1 grid-cols-7 gap-2">
            {week.map((d, i) => {
              const future = d > today;
              const value = dailyTotals[d] ?? 0;
              const t = future ? 0 : tier(value);
              return (
                <button key={d} type="button" disabled={future} onClick={() => setSelected(d)} aria-pressed={d === selected}
                  aria-label={`${dayHeading(d, today)}, ${inr(value)}`} title={`${dayHeading(d, today)} · ${inr(value)}`}
                  className={`heat flex h-[74px] min-w-0 flex-col justify-between rounded-xl p-2.5 text-left ${d === selected ? "heat-selected" : ""} ${future ? "heat-future" : ""}`}
                  style={future ? undefined : { background: `var(--h${t})`, color: `var(--hf${t})` }}>
                  <span className="flex justify-between text-[12px] font-medium"><span>{LETTERS[i]}</span><span className="tnum">{Number(d.slice(8))}</span></span>
                  <span className="tnum truncate text-[12.5px] font-semibold">{value > 0 ? inr(value) : "—"}</span>
                </button>
              );
            })}
          </div>
          <button type="button" disabled={week.includes(today)} onClick={() => setSelected(nextWeekDay > today ? today : nextWeekDay)} aria-label="Next week" className={arrow}>›</button>
        </div>

        <div data-tour="note" className="overflow-hidden rounded-2xl border border-line bg-card focus-within:border-accent">
          <form onSubmit={(e) => { e.preventDefault(); log(text); }} className="flex items-center gap-3 px-5 py-4">
            <input id="note" type="text" value={text} onChange={(e) => { setText(e.target.value); setHint(""); }} autoFocus
              placeholder='Try "swiggy 486 dinner", "uber 312 yesterday", or "chai 20, samosa 30"' autoComplete="off" aria-label="What did you spend?"
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted" />
            <button type="submit" aria-label="Log entry" className="shrink-0 rounded-xl bg-accent px-4 py-2 text-[13px] font-semibold text-accent-ink">Log ↵</button>
          </form>
          <div className="flex min-h-[42px] flex-wrap items-center gap-2 border-t border-line bg-rail px-5 py-2 text-[12px] text-muted" aria-live="polite">
            {hint ? <span className="font-medium text-accent">{hint}</span> : one ? (
              <>
                <span>Reads as <strong className="tnum text-ink">{inr(one.amount)}</strong></span><span>·</span>
                <span className="rounded-full border border-line bg-card px-2 py-0.5 text-[12px] font-medium text-ink">{one.category}</span><span>·</span>
                <span className="text-ink">{one.merchant}{one.note && <span className="text-muted"> ({one.note})</span>}</span><span>·</span>
                <span>{relativeLabel(one.day, today)}</span>
                <span className="ml-auto rounded-full border border-line bg-card px-2 py-0.5 text-[12px]">{SOURCE[one.confidence]}</span>
              </>
            ) : preview.length > 1 ? (
              <>
                <span>Reads as <strong className="text-ink">{preview.length} items</strong> · <strong className="tnum text-ink">{inr(preview.reduce((n, p) => n + p.amount, 0))}</strong></span>
                {preview.map((p, i) => <span key={i} className="rounded-full border border-line bg-card px-2 py-0.5 text-[12px] text-ink">{p.merchant} <span className="tnum">{inr(p.amount)}</span> · {p.category}</span>)}
              </>
            ) : offline || waiting > 0 ? (
              <span className="font-medium">{offline ? "Offline. Notes you add are saved on this computer." : "Syncing saved notes."}{waiting > 0 ? ` ${waiting} waiting.` : ""}</span>
            ) : (
              <span>Type a plain note and press <kbd className="kbd">Enter</kbd>. Tally reads the amount, category, merchant and date.</span>
            )}
          </div>
        </div>

        {chips.length > 0 && (
          <div className="-mt-2 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[12px] font-medium text-muted">Quick tap:</span>
            {chips.map((c) => (
              <button key={c.label} type="button" onClick={() => log(c.note, c.label)} className="tnum rounded-full border border-line bg-card px-3 py-1.5 text-[12px] font-medium hover:bg-muted-bg">{c.label}</button>
            ))}
          </div>
        )}

        <div className="pt-2">
          <div className="flex justify-between border-b border-line pb-2.5 text-[12px] text-muted">
            <h2 className="font-medium">{dayHeading(selected, today)} {loaded && ` · ${dayEntries.length} ${dayEntries.length === 1 ? "entry" : "entries"}`}</h2>
            {loaded && <span className="tnum font-semibold text-ink">{inr(selTotal)}</span>}
          </div>
          {tip && dayEntries.length + dayPending.length > 0 && <div className="mt-3"><CategoryTip verb="Click" onDismiss={dismissTip} /></div>}
          {loaded && dayEntries.length + dayPending.length === 0 ? (
            <p className="py-12 text-center text-[13.5px] text-muted">Nothing logged for {relativeLabel(selected, today)}. Type a note above to add the first one.</p>
          ) : (
            <ul key={selected} ref={list} className={`relative divide-y divide-line ${swap}`}>
              <PendingRows items={dayPending} className="py-3.5 pl-5 pr-[68px]" />
              {dayEntries.map((e) => editing === e.id ? (
                <li key={e.id} data-flip={e.id} className="py-2"><div className="rounded-xl border border-accent bg-card p-2"><EditForm entry={e} today={today} onDone={() => setEditing(null)} /></div></li>
              ) : (
                <EntryRow key={e.id} entry={e} showRaw onCategory={() => { dismissTip(); setPicking(e.id); }} onEdit={() => setEditing(e.id)} />
              ))}
            </ul>
          )}
        </div>
      </div>

      <Companion today={today} selected={selected} setSelected={setSelected} onOpenMonth={onOpenMonth} onAccount={onAccount} ruleCount={ruleCount} />
      {pickingEntry && <CategoryPicker entry={pickingEntry} onClose={() => setPicking(null)} />}
    </div>
  );
}

/** The right-hand column: a small calendar of the month and where the money went. */
function Companion({ today, selected, setSelected, onOpenMonth, onAccount, ruleCount }: {
  today: string; selected: string; setSelected: (d: string) => void; onOpenMonth: () => void; onAccount: () => void; ruleCount: number | null;
}) {
  const month = monthOf(selected);
  const { data, ready } = useMonthData(month, today);
  const { names } = useCategories();
  const daily = (ready && data?.daily_totals) || {};
  const values = Object.values(daily);
  const sorted = [...values].sort((a, b) => a - b);
  const tier = (v: number) => (v <= 0 ? 0 : 1 + [0.25, 0.5, 0.75].filter((q) => v > sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]).length);
  const total = (ready && data?.total) || 0;
  const rows = names.map((c) => [c, (ready && data?.category_totals[c]) || 0] as const).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

  return (
    <aside className="space-y-5 xl:sticky xl:top-8">
      <div className="rounded-2xl border border-line bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[12.5px] font-semibold">{monthLabel(month)}</span>
          <button type="button" onClick={onOpenMonth} className="text-[12px] font-medium text-accent hover:underline">Open Month →</button>
        </div>
        <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[12px] text-muted">{LETTERS.map((l, i) => <span key={i}>{l}</span>)}</div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: mondayOffset(month) }, (_, i) => <span key={`b${i}`} />)}
          {Array.from({ length: daysInMonth(month) }, (_, i) => {
            const iso = `${month}-${String(i + 1).padStart(2, "0")}`;
            const future = iso > today;
            const t = future ? 0 : tier(daily[iso] ?? 0);
            return (
              <button key={iso} type="button" disabled={future} onClick={() => setSelected(iso)} aria-pressed={iso === selected}
                aria-label={`${dayHeading(iso, today)}, ${inr(daily[iso] ?? 0)}`} title={`${dayHeading(iso, today)} · ${inr(daily[iso] ?? 0)}`}
                className={`heat tnum flex h-7 items-center justify-center rounded-md text-[12px] font-medium ${iso === selected ? "heat-selected" : ""} ${future ? "heat-future" : ""}`}
                style={future ? undefined : { background: `var(--h${t})`, color: `var(--hf${t})` }}>{i + 1}</button>
            );
          })}
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[12px] text-muted">
          <span>Less</span>
          <span aria-hidden className="flex gap-1">{[0, 1, 2, 3, 4].map((t) => <span key={t} className="h-3 w-3 rounded-[3px]" style={{ background: `var(--h${t})` }} />)}</span>
          <span>More</span>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-card p-4">
        <div className="flex justify-between text-[12.5px]">
          <span className="font-semibold">{month === monthOf(today) ? "Month so far" : "Month total"}</span>
          <span className="text-[12px] text-muted">{ready ? `${data?.days_counted} days` : ""}</span>
        </div>
        <div className="tnum mt-3 text-[26px] font-bold tracking-tight">{inr(total)}</div>
        <div className="mt-3 space-y-2.5">
          {rows.length === 0 && <p className="text-[12px] text-muted">Nothing logged yet.</p>}
          {rows.map(([c, v]) => (
            <div key={c}>
              <div className="flex justify-between text-[12px]">
                <span>{c} <span className="tnum ml-1 text-muted">{Math.round((v * 100) / total)}%</span></span>
                <span className="tnum font-medium">{inr(v)}</span>
              </div>
              <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-muted-bg">
                <div className="h-full rounded-full" style={{ width: `${(v * 100) / total}%`, background: "var(--h3)" }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {ruleCount !== null && (
        <div className="flex justify-between px-1 text-[12px] text-muted">
          <span>{ruleCount} learned merchant {ruleCount === 1 ? "rule" : "rules"}</span>
          <button type="button" onClick={onAccount} className="text-ink underline">Manage →</button>
        </div>
      )}
    </aside>
  );
}
