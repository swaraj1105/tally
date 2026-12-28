"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type Category, type Entry, type Month, type Parsed } from "@/lib/api";
import { addDays, dayHeading, inr, monthOf, relativeLabel, relativeShort, tierFn, TIER_WORDS, weekOf } from "@/lib/format";

import { useCategories } from "@/lib/categories";
import { enqueue, flush, isOffline, newNoteId, pendingFor } from "@/lib/offline";

const WEEK_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

export default function AddScreen({ email, today, selected, setSelected, initials, onAccount }: {
  email: string; today: string; selected: string; setSelected: (d: string) => void; initials: string; onAccount: () => void;
}) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Parsed[]>([]);
  const [hint, setHint] = useState("");
  const [months, setMonths] = useState<Record<string, Month>>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [popover, setPopover] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ id: number; text: string; error: string } | null>(null);
  const [toast, setToast] = useState<{ text: string; undoIds?: number[] } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const { names: CATEGORIES, add: addCategory } = useCategories();
  const [newCat, setNewCat] = useState<{ entryId: number; text: string; error: string } | null>(null);
  const [waiting, setWaiting] = useState(() => pendingFor(email).length);
  const [offline, setOffline] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The strip shows the week that holds the selected day, so older days are reachable.
  const week = useMemo(() => weekOf(selected), [selected]);
  const thisWeek = week.includes(today);
  const weekTitle = thisWeek ? "This week" : `${relativeShort(week[0])} to ${relativeShort(week[6])}`;

  const refresh = useCallback(async () => {
    const ms = [...new Set(week.map(monthOf))];
    const [monthData, entryData] = await Promise.all([
      Promise.all(ms.map((m) => api.month(m, today))),
      Promise.all(ms.map((m) => api.entries(`month=${m}`))),
    ]);
    setMonths(Object.fromEntries(monthData.map((m) => [m.month, m])));
    setEntries(entryData.flat().sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id));
    setLoaded(true);
  }, [week, today]);

  useEffect(() => { refresh().catch(() => setLoaded(true)); }, [refresh]);

  // Live "Reads as…" line, from the server's parser so the app and API always agree.
  useEffect(() => {
    if (!text.trim()) { setPreview([]); return; }
    let stale = false;
    const t = setTimeout(() => {
      api.parse(text, selected, today).then((p) => { if (!stale) setPreview(p); }).catch(() => { if (!stale) setPreview([]); });
    }, 180);
    return () => { stale = true; clearTimeout(t); };
  }, [text, selected, today]);

  function showToast(t: { text: string; undoIds?: number[] }) {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }

  async function log(note: string) {
    if (!note.trim()) { setHint('Type what you spent, for example "chai 20".'); return; }
    setHint("");
    let added: Entry[];
    const key = newNoteId();
    try {
      added = await api.add(note, selected, today, key);
    } catch (err) {
      if (isOffline(err)) {
        if (!/\d/.test(note)) { setHint('Add an amount, for example "chai 20".'); return; }
        enqueue({ key, email, note, day: selected, today });
        setWaiting(pendingFor(email).length);
        setText("");
        setPreview([]);
        showToast({ text: "Saved on this phone. It will sync when you are back online." });
      } else {
        setHint(err instanceof Error ? err.message : "Could not save. Try again.");
      }
      return;
    }
    const first = added[0];
    setText("");
    setPreview([]);
    setSelected(first.day > today ? selected : first.day);
    await refresh().catch(() => {});
    const total = added.reduce((n, e) => n + e.amount, 0);
    showToast({
      text: added.length === 1 ? `Logged ${inr(first.amount)} · ${first.category}` : `Logged ${added.length} items · ${inr(total)}`,
      undoIds: added.map((e) => e.id),
    });
  }

  // Send notes typed offline: when the app opens, when the connection returns, and while some still wait.
  const sync = useCallback(async () => {
    if (pendingFor(email).length === 0) return;
    const { synced, dropped } = await flush(email);
    setWaiting(pendingFor(email).length);
    if (synced + dropped === 0) return;
    await refresh().catch(() => {});
    showToast({
      text: synced ? `Synced ${synced} ${synced === 1 ? "note" : "notes"} from this phone` : "A saved note had no amount and was removed",
    });
  }, [email, refresh]);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const up = () => { setOffline(false); sync(); };
    const down = () => setOffline(true);
    const visible = () => { if (document.visibilityState === "visible") sync(); };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    document.addEventListener("visibilitychange", visible);
    sync();
    const timer = setInterval(sync, 30000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      document.removeEventListener("visibilitychange", visible);
      clearInterval(timer);
    };
  }, [sync]);

  async function undo() {
    if (!toast?.undoIds) return;
    await Promise.all(toast.undoIds.map((id) => api.remove(id)));
    setToast(null);
    await refresh();
  }

  async function remove(id: number) {
    await api.remove(id);
    setPopover(null);
    await refresh();
  }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (!editing.text.trim()) { setEditing({ ...editing, error: 'Type what you spent, for example "chai 20".' }); return; }
    try {
      const saved = await api.edit(editing.id, editing.text, today);
      setEditing(null);
      await refresh();
      showToast({ text: `Updated · ${inr(saved.amount)} ${saved.category}, ${relativeLabel(saved.day, today)}` });
    } catch (err) {
      setEditing({ ...editing, error: err instanceof Error ? err.message : "Could not save. Try again." });
    }
  }

  async function createAndTeach(e: React.FormEvent) {
    e.preventDefault();
    if (!newCat) return;
    const entry = entries.find((x) => x.id === newCat.entryId);
    if (!entry) return;
    try {
      const name = await addCategory(newCat.text);
      setNewCat(null);
      await teach(entry, name);
    } catch (err) {
      setNewCat({ ...newCat, error: err instanceof Error ? err.message : "Could not add it. Try again." });
    }
  }

  async function teach(e: Entry, category: Category) {
    setPopover(null);
    await api.setCategory(e.id, category);
    await refresh();
    showToast({ text: `${e.merchant} is now ${category}` });
  }

  // Everything below is derived from what the API returned.
  const dailyTotals: Record<string, number> = Object.assign({}, ...Object.values(months).map((m) => m.daily_totals));
  const tier = tierFn(Object.values(dailyTotals));
  const selTotal = dailyTotals[selected] ?? 0;
  const selTier = tier(selTotal);
  const dailyAvg = months[monthOf(today)]?.daily_avg ?? 0;
  const picking = popover === null ? null : entries.find((x) => x.id === popover) ?? null;
  const dayEntries = entries.filter((e) => e.day === selected);
  const chips = useMemo(() => {
    // Rebuilt from the parsed entry, so a chip never carries an old date with it.
    const seen: string[] = [];
    for (const e of entries) {
      if (e.day > today) continue;
      const chip = [e.merchant.toLowerCase(), e.amount, e.note].filter(Boolean).join(" ");
      if (!seen.includes(chip)) seen.push(chip);
    }
    return seen.slice(0, 4);
  }, [entries, today]);

  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col px-5 pb-40 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <header className="mb-3.5 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setSelected(addDays(week[0], -1))} aria-label="Previous week"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[16px] font-bold text-muted">‹</button>
          <h1 className="text-[21px] font-bold tracking-tight">{weekTitle}</h1>
          <button type="button" disabled={thisWeek} onClick={() => setSelected(addDays(week[6], 1))} aria-label="Next week"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[16px] font-bold text-muted disabled:opacity-30">›</button>
        </div>
        <button type="button" onClick={onAccount} aria-label="Account"
          className="relative flex h-9 w-9 items-center justify-center rounded-full border border-line bg-muted-bg text-[11.5px] font-bold">
          {initials}
        </button>
      </header>

      <div className="mb-5 grid grid-cols-7 gap-1.5">
        {week.map((d, i) => {
          const t = d > today ? 0 : tier(dailyTotals[d] ?? 0);
          const future = d > today;
          const isSel = d === selected;
          return (
            <button key={d} type="button" disabled={future} onClick={() => setSelected(d)}
              aria-pressed={isSel} aria-label={`${dayHeading(d, today)}, ${inr(dailyTotals[d] ?? 0)}`}
              className="flex flex-col items-center gap-1 disabled:cursor-default">
              <span className={`text-[10px] font-semibold ${isSel ? "text-ink" : "text-muted"}`}>{WEEK_LETTERS[i]}</span>
              <span className="tnum flex h-10 w-full items-center justify-center text-[13px] font-bold transition-transform active:scale-95"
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
          <div className="tnum text-[40px] font-bold leading-none tracking-tight">{inr(selTotal)}</div>
          {dailyAvg > 0 && (
            <span className="tnum rounded-full bg-muted-bg px-2 py-0.5 text-[11px] font-semibold text-muted">vs {inr(dailyAvg)} avg</span>
          )}
        </div>
        <div className="mt-1.5 text-[13.5px] text-muted">
          <span className="font-semibold text-ink">{relativeLabel(selected, today)}</span>, {TIER_WORDS[selTier]}
        </div>
      </section>

      <form onSubmit={(e) => { e.preventDefault(); log(text); }}
        className="flex min-h-[52px] items-center gap-2 border-[1.5px] bg-card p-2 pl-4 focus-within:!border-accent"
        style={{ borderColor: "color-mix(in srgb, var(--ink) 27%, transparent)", borderRadius: "var(--radius-card)" }}>
        <input id="note" type="text" value={text} onChange={(e) => { setText(e.target.value); setHint(""); }}
          placeholder="chai 20" autoComplete="off" autoCapitalize="none" enterKeyHint="done" aria-label="What did you spend?"
          className="min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none placeholder:text-muted" />
        <button type="submit" aria-label="Log entry"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-[15px] font-bold text-accent-ink transition-transform active:scale-95">↵</button>
      </form>

      <div className="mt-1.5 flex min-h-[22px] items-center gap-1.5 px-1 text-[12px] text-muted" aria-live="polite">
        {hint ? <span className="font-medium text-accent">{hint}</span> : preview.length === 0 && (offline || waiting > 0) ? (
          <span className="font-medium">
            {offline ? "Offline. Notes you add are saved on this phone." : "Syncing notes saved on this phone."}
            {waiting > 0 ? ` ${waiting} waiting.` : ""}
          </span>
        ) : preview.length > 0 ? (
          <>
            <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: preview.every((p) => p.confidence === "learned") ? "var(--accent)" : "var(--muted)" }} />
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
                </>
              )}
            </span>
          </>
        ) : <span>Try: swiggy 486 dinner · chai 20, samosa 30</span>}
      </div>

      {chips.length > 0 && (
        <div className="mb-4 mt-2 flex items-center gap-1.5 overflow-x-auto pb-1">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => log(c)}
              className="tnum min-h-[34px] shrink-0 rounded-full border border-line bg-card px-3 text-[12px] font-semibold transition-transform active:scale-95">{c}</button>
          ))}
        </div>
      )}

      <section className={chips.length ? "" : "mt-4"}>
        <div className="mb-2 flex items-center justify-between px-0.5 text-[12px] font-semibold text-muted">
          <h2>{dayHeading(selected, today)}</h2>
          <span className="tnum">{dayEntries.length} {dayEntries.length === 1 ? "entry" : "entries"}</span>
        </div>
        <ul className="space-y-2">
          {loaded && dayEntries.length === 0 && (
            <li className="border border-dashed border-line p-6 text-center text-[13px] text-muted" style={{ borderRadius: "var(--radius-card)" }}>
              Nothing logged for {relativeLabel(selected, today)}.<br />Type a note above to add the first one.
            </li>
          )}
          {dayEntries.map((e) => (
            editing?.id === e.id ? (
              <li key={e.id} className="anim-in border border-accent bg-card p-2.5" style={{ borderRadius: "var(--radius-card)" }}>
                <form onSubmit={saveEdit} className="flex items-center gap-2">
                  <input id="edit-note" autoFocus value={editing.text} aria-label="Edit entry"
                    onChange={(ev) => setEditing({ ...editing, text: ev.target.value, error: "" })}
                    onKeyDown={(ev) => { if (ev.key === "Escape") setEditing(null); }}
                    className="min-w-0 flex-1 bg-transparent px-1.5 text-[15px] font-medium outline-none" />
                  <button type="submit" className="h-9 rounded-xl bg-accent px-3.5 text-[12.5px] font-bold text-accent-ink">Save</button>
                  <button type="button" onClick={() => setEditing(null)} className="h-9 rounded-xl border border-line px-3 text-[12.5px] font-semibold">Cancel</button>
                </form>
                {editing.error && <p role="alert" className="px-1.5 pt-1.5 text-[12px] font-medium text-accent">{editing.error}</p>}
              </li>
            ) : (
            <li key={e.id} className="anim-in relative flex items-center justify-between gap-2 border border-line bg-card px-3.5 py-3"
              style={{ borderRadius: "var(--radius-card)" }}>
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[14px] font-semibold">{e.merchant}</span>
                <button type="button" onClick={() => setPopover(popover === e.id ? null : e.id)}
                  aria-label={`Category ${e.category}. Change`} aria-expanded={popover === e.id}
                  className="shrink-0 rounded-full bg-muted-bg px-2 py-0.5 text-[11px] font-semibold text-muted">{e.category}</button>
              </div>
              <div className="flex shrink-0 items-center">
                <span className="tnum mr-0.5 text-[14px] font-bold">{inr(e.amount)}</span>
                <button type="button" onClick={() => { setPopover(null); setEditing({ id: e.id, text: [e.merchant.toLowerCase(), e.amount, e.note].filter(Boolean).join(" "), error: "" }); }}
                  aria-label={`Edit ${e.merchant} ${inr(e.amount)}`}
                  className="flex h-8 w-8 items-center justify-center text-muted">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" /></svg>
                </button>
                <button type="button" onClick={() => remove(e.id)} aria-label={`Delete ${e.merchant} ${inr(e.amount)}`}
                  className="flex h-8 w-8 items-center justify-center text-[16px] leading-none text-muted">×</button>
              </div>
            </li>
            )
          ))}
        </ul>
      </section>

      {picking && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40" onClick={() => { setPopover(null); setNewCat(null); }}>
          <div role="dialog" aria-label={`Category for ${picking.merchant}`} onClick={(ev) => ev.stopPropagation()}
            className="anim-in mx-auto max-h-[80dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] border-t border-line bg-card p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ink opacity-25" />
            <h2 className="mb-3 text-[15px] font-bold">Always file {picking.merchant} under</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" onClick={() => teach(picking, c)}
                  className={`truncate rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold ${c === picking.category ? "bg-accent text-accent-ink" : "bg-muted-bg"}`}>{c}</button>
              ))}
            </div>
            {newCat?.entryId === picking.id ? (
              <form onSubmit={createAndTeach} className="mt-3 space-y-2 rounded-2xl bg-muted-bg p-3">
                <input id="new-category" autoFocus value={newCat.text} maxLength={20} placeholder="Category name, for example Pet care" autoComplete="off"
                  onChange={(ev) => setNewCat({ ...newCat, text: ev.target.value, error: "" })}
                  className="w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[16px] outline-none focus-visible:border-accent" />
                {newCat.error && <p role="alert" className="text-[12.5px] font-medium text-accent">{newCat.error}</p>}
                <div className="flex gap-2">
                  <button type="submit" className="flex-1 rounded-xl bg-accent py-2.5 text-[13px] font-bold text-accent-ink">Add and use</button>
                  <button type="button" onClick={() => setNewCat(null)} className="rounded-xl border border-line px-4 text-[13px] font-semibold">Cancel</button>
                </div>
              </form>
            ) : (
              <button type="button" onClick={() => setNewCat({ entryId: picking.id, text: "", error: "" })}
                className="mt-3 w-full rounded-xl border border-dashed border-line py-2.5 text-[13px] font-semibold text-accent">+ New category</button>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div role="status" className="anim-in fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[430px] px-4">
          <div className="flex w-full items-center justify-between rounded-2xl bg-ink px-3.5 py-2.5 text-[13px] font-semibold text-bg">
            <span>{toast.text}</span>
            {toast.undoIds && <button type="button" onClick={undo} className="font-bold underline">Undo</button>}
          </div>
        </div>
      )}

          </main>
  );
}
