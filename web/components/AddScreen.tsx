"use client";

import { useEffect, useState } from "react";
import { api, type Entry } from "@/lib/api";
import { dayHeading, inr, monthOf, relativeLabel, relativeShort, TIER_WORDS } from "@/lib/format";
import { usePreview, useWeek } from "@/lib/hooks";
import { still, useCountUp, useFlip, useSwapClass } from "@/lib/motion";
import { useLogger, useShown } from "@/lib/logger";
import { useSwipe } from "@/lib/useSwipe";
import CategoryPicker from "./CategoryPicker";
import CategoryPill from "./CategoryPill";
import CategoryTip, { useCategoryTip } from "./CategoryTip";
import EditForm from "./EditForm";
import PendingRows from "./PendingRows";
import ThemeButton from "./ThemeButton";

const WEEK_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

export default function AddScreen({ today, selected, setSelected, initials, onAccount }: {
  today: string; selected: string; setSelected: (d: string) => void; initials: string; onAccount: () => void;
}) {
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const [popover, setPopover] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const { log: save, remove, offline, waiting, rowClass, pending, found } = useLogger();
  const { week, months, entries, loaded, chips, dailyTotals, tier, prevWeekDay, nextWeekDay } = useWeek(today, selected);
  const [preview, reading] = usePreview(text, selected, today);
  const list = useFlip<HTMLUListElement>();
  const swap = useSwapClass(selected, "swap-in");
  const [tip, dismissTip] = useCategoryTip();

  const thisWeek = week.includes(today);
  const weekTitle = thisWeek ? "This week" : `${relativeShort(week[0])} to ${relativeShort(week[6])}`;

  // Arrows and swipes move a week at a time, and the new week slides in from that side.
  const [slide, setSlide] = useState("");
  function moveWeek(by: -1 | 1) {
    if (by > 0 && thisWeek) return;
    setSlide(by < 0 ? "slide-prev" : "slide-next");
    setSelected(by < 0 ? prevWeekDay : nextWeekDay);
  }
  const swipe = useSwipe(() => moveWeek(-1), () => moveWeek(1), !thisWeek);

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

  async function removeEntry(entry: Entry) {
    await remove(entry);
    setPopover(null);
  }

  const selTotal = dailyTotals[selected] ?? 0;
  const selTier = tier(selTotal);
  const shownTotal = useCountUp(selTotal, loaded ? selected : "");
  const dailyAvg = months[monthOf(today)]?.daily_avg ?? 0;
  const all = useShown(entries, (e) => e.day === selected);
  const picking: Entry | null = all.find((x) => x.id === popover) ?? null;
  const dayEntries = all.filter((e) => e.day === selected);
  const dayPending = pending.filter((p) => p.day === selected);

  // A search result opens here: bring its row into view once the day has loaded.
  const foundHere = dayEntries.some((e) => e.id === found);
  useEffect(() => {
    if (foundHere) list.current?.querySelector(`[data-flip="${found}"]`)?.scrollIntoView({ block: "center", behavior: still() ? "auto" : "smooth" });
  }, [foundHere, found, list]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col overflow-x-clip px-5 pb-40 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <header className="mb-3.5 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => moveWeek(-1)} aria-label="Previous week"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[16px] font-bold text-muted">‹</button>
          <h1 className="text-[21px] font-bold tracking-tight">{weekTitle}</h1>
          <button type="button" disabled={thisWeek} onClick={() => moveWeek(1)} aria-label="Next week"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[16px] font-bold text-muted disabled:opacity-30">›</button>
        </div>
        <div className="flex items-center gap-2">
          <ThemeButton className="h-9 w-9 rounded-full border border-line bg-muted-bg" />
          <button type="button" onClick={onAccount} aria-label="Account"
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-line bg-muted-bg text-[12px] font-bold">
            {initials}
          </button>
        </div>
      </header>

      {/* The week and its total can be swiped. */}
      <div {...swipe}>
      <div key={week[0]} data-drag className={`mb-5 grid grid-cols-7 gap-1.5 ${slide}`}>
        {week.map((d, i) => {
          const t = d > today ? 0 : tier(dailyTotals[d] ?? 0);
          const future = d > today;
          const isSel = d === selected;
          return (
            <button key={d} type="button" data-nopress disabled={future} onClick={() => setSelected(d)}
              aria-pressed={isSel} aria-label={`${dayHeading(d, today)}, ${inr(dailyTotals[d] ?? 0)}`}
              className="flex flex-col items-center gap-1 disabled:cursor-default">
              <span className={`text-[12px] font-semibold ${isSel ? "text-ink" : "text-muted"}`}>{WEEK_LETTERS[i]}</span>
              <span className="tnum flex h-10 w-full items-center justify-center text-[13px] font-bold transition-[transform,scale,background-color,color] duration-300 motion-reduce:transition-none active:scale-95"
                style={{
                  background: future ? "transparent" : `var(--h${t})`,
                  color: `var(--hf${t})`,
                  border: future ? "1px dashed var(--border)" : "none",
                  opacity: future ? 0.55 : 1,
                  borderRadius: "var(--radius-cell)",
                  boxShadow: isSel ? "0 0 0 2px var(--bg), 0 0 0 4px var(--ink)" : "none",
                }}>
                {Number(d.slice(8))}
              </span>
            </button>
          );
        })}
      </div>

      <section className="mb-4" aria-live="polite">
        <div className="flex flex-wrap items-baseline gap-2.5">
          {loaded ? (
            <div className="tnum text-[40px] font-bold leading-none tracking-tight">{inr(shownTotal)}</div>
          ) : <div role="status" aria-label="Loading" className="h-10 w-28 rounded-xl bg-muted-bg motion-safe:animate-pulse" />}
          {dailyAvg > 0 && (
            <span className="tnum rounded-full bg-muted-bg px-2 py-0.5 text-[12px] font-semibold text-muted">vs {inr(dailyAvg)} avg</span>
          )}
        </div>
        <div className="mt-1.5 text-[13.5px] text-muted">
          <span className="font-semibold text-ink">{relativeLabel(selected, today)}</span>{loaded && `, ${TIER_WORDS[selTier]}`}
        </div>
      </section>
      </div>

      <form data-tour="note" onSubmit={(e) => { e.preventDefault(); log(text); }}
        className="flex min-h-[52px] items-center gap-2 border-[1.5px] bg-card p-2 pl-4 focus-within:!border-accent"
        style={{ borderColor: "color-mix(in srgb, var(--ink) 27%, transparent)", borderRadius: "var(--radius-card)" }}>
        <input id="note" type="text" value={text} onChange={(e) => { setText(e.target.value); setHint(""); }}
          placeholder="chai 20" autoComplete="off" autoCapitalize="none" enterKeyHint="done" aria-label="What did you spend?"
          className="min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none placeholder:text-muted" />
        <button type="submit" aria-label="Log entry"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-[15px] font-bold text-accent-ink transition-[transform,scale,background-color,color] duration-300 motion-reduce:transition-none active:scale-95">↵</button>
      </form>

      <div className="mt-1.5 flex min-h-[22px] items-center gap-1.5 px-1 text-[12px] text-muted" aria-live="polite">
        {hint ? <span className="font-medium text-accent">{hint}</span> : preview.length === 0 && (offline || waiting > 0) ? (
          <span className="font-medium">
            {offline ? "Offline. Notes you add are saved on this phone." : "Syncing notes saved on this phone."}
            {waiting > 0 ? ` ${waiting} waiting.` : ""}
          </span>
        ) : preview.length > 0 ? (
          <>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${preview.length > 1 ? "mt-1.5 self-start" : ""}`} style={{ background: preview.every((p) => p.confidence === "learned") ? "var(--accent)" : "var(--muted)" }} />
            <span>
              {preview.length === 1 ? (
                <>
                  Reads as <strong className="tnum text-ink">{inr(preview[0].amount)}</strong> ·{" "}
                  <strong className="text-accent">{preview[0].category}</strong> · {relativeLabel(preview[0].day, today)}
                  {preview[0].confidence === "learned" ? " (learned)" : ""}
                </>
              ) : (
                <>
                  Reads as <strong className="text-ink">{preview.length} items</strong> ·{" "}
                  <strong className="tnum text-ink">{inr(preview.reduce((n, p) => n + p.amount, 0))}</strong> total
                  <span className="mt-1 flex flex-wrap gap-1">
                    {preview.map((p, i) => (
                      <span key={i} className="rounded-full border border-line bg-card px-2 py-0.5 text-[12px] text-ink">
                        {p.merchant} <span className="tnum">{inr(p.amount)}</span>
                      </span>
                    ))}
                  </span>
                </>
              )}
            </span>
          </>
        ) : loaded && entries.length === 0 && pending.length === 0 && <span>Try: swiggy 486 dinner · chai 20, samosa 30</span>}
      </div>

      {chips.length > 0 && (
        <div className="mb-4 mt-2 flex items-center gap-1.5 overflow-x-auto pb-1">
          {chips.map((c) => (
            <button key={c.label} type="button" onClick={() => log(c.note, c.label)}
              className="tnum min-h-[34px] shrink-0 rounded-full border border-line bg-card px-3 text-[12px] font-semibold transition-[transform,scale,background-color,color] duration-300 motion-reduce:transition-none active:scale-95">{c.label}</button>
          ))}
        </div>
      )}

      <section className={chips.length ? "" : "mt-4"}>
        <div className="mb-2 flex items-center justify-between px-0.5 text-[12px] font-semibold text-muted">
          <h2>{dayHeading(selected, today)}</h2>
          {loaded && <span className="tnum">{dayEntries.length} {dayEntries.length === 1 ? "entry" : "entries"}</span>}
        </div>
        {tip && dayEntries.length + dayPending.length > 0 && <CategoryTip verb="Tap" onDismiss={dismissTip} />}
        <ul key={selected} ref={list} className={`relative space-y-2 ${swap}`}>
          {loaded && dayEntries.length + dayPending.length === 0 && (
            <li className="border border-dashed border-line p-6 text-center text-[13px] text-muted" style={{ borderRadius: "var(--radius-card)" }}>
              Nothing logged for {relativeLabel(selected, today)}.<br />Type a note above to add the first one.
            </li>
          )}
          <PendingRows items={dayPending} className="border border-line bg-card px-3.5 py-3" style={{ borderRadius: "var(--radius-card)" }} />
          {dayEntries.map((e) => (
            editing === e.id ? (
              <li key={e.id} data-flip={e.id} className="anim-in border border-accent bg-card p-2.5" style={{ borderRadius: "var(--radius-card)" }}>
                <EditForm entry={e} today={today} onDone={() => setEditing(null)} />
              </li>
            ) : (
            <li key={e.id} data-flip={e.id} className={`relative flex items-center justify-between gap-2 border border-line bg-card px-3.5 py-3 ${rowClass(e.id)}`}
              style={{ borderRadius: "var(--radius-card)" }}>
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[14px] font-semibold">{e.merchant}</span>
                <CategoryPill category={e.category} onClick={() => { dismissTip(); setPopover(popover === e.id ? null : e.id); }}
                  aria-label={`Category ${e.category}. Change`} aria-expanded={popover === e.id}
                  className="shrink-0 rounded-full bg-muted-bg px-2 py-0.5 text-[12px] font-semibold text-muted" />
              </div>
              <div className="flex shrink-0 items-center">
                <span className="tnum mr-0.5 text-[14px] font-bold">{inr(e.amount)}</span>
                <button type="button" onClick={() => { setPopover(null); setEditing(e.id); }}
                  aria-label={`Edit ${e.merchant} ${inr(e.amount)}`}
                  className="flex h-8 w-8 items-center justify-center text-muted">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></svg>
                </button>
                <button type="button" onClick={() => removeEntry(e)} aria-label={`Delete ${e.merchant} ${inr(e.amount)}`}
                  className="flex h-8 w-8 items-center justify-center text-[16px] leading-none text-muted">×</button>
              </div>
            </li>
            )
          ))}
        </ul>
      </section>

      {picking && <CategoryPicker entry={picking} onClose={() => setPopover(null)} />}
    </main>
  );
}
