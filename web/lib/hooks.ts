"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { api, CHANGED, type Budgets, type Entry, type Insights, type Month, type Parsed } from "./api";
import { addDays, isoDay, monthOf, shiftMonth, tierFn, weekOf } from "./format";

/** Today's date, kept right in an app that stays open past midnight. */
export function useToday() {
  return useSyncExternalStore(
    (onChange) => {
      const every = setInterval(onChange, 30000);
      window.addEventListener("focus", onChange);
      document.addEventListener("visibilitychange", onChange);
      return () => {
        clearInterval(every);
        window.removeEventListener("focus", onChange);
        document.removeEventListener("visibilitychange", onChange);
      };
    },
    () => isoDay(new Date()),
    () => "",
  );
}

export const DESKTOP_QUERY = "(min-width: 1024px)";

export function useDesktop() {
  return useSyncExternalStore(
    (onChange) => {
      const m = window.matchMedia(DESKTOP_QUERY);
      m.addEventListener("change", onChange);
      return () => m.removeEventListener("change", onChange);
    },
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

/** Goes up every time something is saved or removed. Put it in an effect's dependencies to reload. */
export function useDataVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(CHANGED, bump);
    return () => window.removeEventListener(CHANGED, bump);
  }, []);
  return version;
}

/** The server's reading of a note while it is being typed, so the app and API always agree. */
export function usePreview(text: string, day: string, today: string) {
  const [preview, setPreview] = useState<Parsed[]>([]);
  useEffect(() => {
    if (!text.trim()) { setPreview([]); return; }
    let stale = false;
    const t = setTimeout(() => {
      api.parse(text, day, today).then((p) => { if (!stale) setPreview(p); }).catch(() => { if (!stale) setPreview([]); });
    }, 180);
    return () => { stale = true; clearTimeout(t); };
  }, [text, day, today]);
  return text.trim() ? preview : [];
}

/** Everything the Add screen shows: the week around the selected day and that day's entries. */
export function useWeek(today: string, selected: string) {
  const version = useDataVersion();
  const week = useMemo(() => weekOf(selected), [selected]);
  const [months, setMonths] = useState<Record<string, Month>>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let stale = false;
    const ms = [...new Set(week.map(monthOf))];
    Promise.all([
      Promise.all(ms.map((m) => api.month(m, today))),
      Promise.all(ms.map((m) => api.entries(`month=${m}`))),
    ]).then(([monthData, entryData]) => {
      if (stale) return;
      setMonths(Object.fromEntries(monthData.map((m) => [m.month, m])));
      setEntries(entryData.flat().sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id));
      setLoaded(true);
    }).catch(() => { if (!stale) setLoaded(true); });
    return () => { stale = true; };
  }, [week, today, version]);

  const dailyTotals: Record<string, number> = Object.assign({}, ...Object.values(months).map((m) => m.daily_totals));
  const chips = useMemo(() => {
    // Rebuilt from the parsed entry, so a chip never carries an old date with it.
    const seen: { label: string; note: string }[] = [];
    for (const e of entries) {
      if (e.day > today) continue;
      const label = [e.merchant.toLowerCase(), e.amount, e.note].filter(Boolean).join(" ");
      if (seen.some((c) => c.label === label)) continue;
      // The note also names the category, so it is saved as before. Not twice, or it would become the merchant.
      const named = ` ${label.toLowerCase()} `.includes(` ${e.category.toLowerCase()} `);
      seen.push({ label, note: named ? label : `${label} ${e.category}` });
    }
    return seen.slice(0, 4);
  }, [entries, today]);

  return {
    week, months, entries, loaded, chips, dailyTotals,
    tier: tierFn(Object.values(dailyTotals)),
    prevWeekDay: addDays(week[0], -1),
    nextWeekDay: addDays(week[6], 1),
  };
}

export function useMonthData(month: string, today: string) {
  const version = useDataVersion();
  const [data, setData] = useState<Month | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [budgets, setBudgets] = useState<Budgets>({});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    setFailed(false);
    Promise.all([api.month(month, today), api.entries(`month=${month}`), api.budgets()])
      .then(([m, e, b]) => { if (!stale) { setData(m); setEntries(e); setBudgets(b); } })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [month, today, version]);

  // Show data only once it belongs to the month on screen, so a switch never flashes the old month.
  return { data, entries, budgets, setBudgets, failed, ready: data?.month === month };
}

export function useInsightsData(month: string, today: string) {
  const version = useDataVersion();
  const [ins, setIns] = useState<Insights | null>(null);
  const [data, setData] = useState<Month | null>(null);
  const [previous, setPrevious] = useState<Month | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [budgets, setBudgets] = useState<Budgets>({});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    setFailed(false);
    Promise.all([
      api.insights(month, today), api.month(month, today), api.budgets(),
      api.entries(`month=${month}`), api.month(shiftMonth(month, -1), today),
    ])
      .then(([i, m, b, e, p]) => { if (!stale) { setIns(i); setData(m); setBudgets(b); setEntries(e); setPrevious(p); } })
      .catch(() => { if (!stale) setFailed(true); });
    return () => { stale = true; };
  }, [month, today, version]);

  return { ins, data, previous, entries, budgets, failed, ready: ins?.month === month && data?.month === month };
}

export const SEARCH_LIMIT = 100; // the API returns this many matches at most

/** Entries from any month that match the words typed. */
export function useSearch(query: string) {
  const version = useDataVersion();
  const words = query.trim();
  const [found, setFound] = useState<{ words: string; entries: Entry[]; failed: boolean } | null>(null);

  useEffect(() => {
    if (!words) { setFound(null); return; }
    let stale = false;
    const t = setTimeout(() => {
      api.search(words)
        .then((entries) => { if (!stale) setFound({ words, entries, failed: false }); })
        .catch(() => { if (!stale) setFound({ words, entries: [], failed: true }); });
    }, 200);
    return () => { stale = true; clearTimeout(t); };
  }, [words, version]);

  // The last results stay on screen while the next ones load, so the list does not blink as you type.
  return { active: words !== "", entries: found?.entries ?? [], ready: found?.words === words, failed: found?.words === words && found.failed };
}
