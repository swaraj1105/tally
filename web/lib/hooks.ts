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

/** The server's reading of a note while it is being typed, so the app and API always agree.
    The second value is the reading of exactly the note in the box, or null while that is on its way. */
export function usePreview(text: string, day: string, today: string) {
  const [preview, setPreview] = useState<{ of: string; items: Parsed[] }>({ of: "", items: [] });
  const of = `${day}|${text}`;
  useEffect(() => {
    if (!text.trim()) { setPreview({ of, items: [] }); return; }
    let stale = false;
    const t = setTimeout(() => {
      api.parse(text, day, today).then((items) => { if (!stale) setPreview({ of, items }); }).catch(() => { if (!stale) setPreview({ of, items: [] }); });
    }, 180);
    return () => { stale = true; clearTimeout(t); };
  }, [of, text, day, today]);
  return [text.trim() ? preview.items : [], preview.of === of ? preview.items : null] as const;
}

// What each screen loaded last. A screen shows this at once and refreshes behind it,
// so switching screens does not blank them. Kept in memory only.
const saved = new Map<string, unknown>();
let owner = 0; // goes up at sign-out, so a late reply is not kept for the next user

export function forgetSaved() {
  owner += 1;
  saved.clear();
}

async function loadAndKeep<T>(key: string, load: () => Promise<T>) {
  const asked = owner;
  const value = await load();
  if (asked === owner) saved.set(key, value);
  return value;
}

function useSaved<T>(key: string, load: () => Promise<T>) {
  const version = useDataVersion();
  const [state, setState] = useState<{ key: string; value?: T; failed?: boolean }>({ key });

  useEffect(() => {
    let stale = false;
    loadAndKeep(key, load)
      .then((value) => { if (!stale) setState({ key, value }); })
      .catch(() => { if (!stale) setState((s) => ({ key, value: s.key === key ? s.value : undefined, failed: true })); });
    return () => { stale = true; };
    // The key names everything that load() reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  const mine = state.key === key ? state : undefined;
  const value = mine?.value ?? (saved.get(key) as T | undefined);
  const set = (next: T) => { saved.set(key, next); setState({ key, value: next }); };
  return { value, set, failed: !value && !!mine?.failed };
}

const monthKey = (month: string, today: string) => `month:${month}:${today}`;
const insightsKey = (month: string, today: string) => `insights:${month}:${today}`;

async function loadMonth(month: string, today: string) {
  const [data, entries, budgets] = await Promise.all([api.month(month, today), api.entries(`month=${month}`), api.budgets()]);
  return { data, entries, budgets };
}

async function loadInsights(month: string, today: string) {
  const [ins, data, budgets, entries, previous] = await Promise.all([
    api.insights(month, today), api.month(month, today), api.budgets(),
    api.entries(`month=${month}`), api.month(shiftMonth(month, -1), today),
  ]);
  return { ins, data, budgets, entries, previous };
}

/** Loads this month for Month and Insights ahead of time, so the first visit is not blank either. */
export function usePrefetch(today: string) {
  useEffect(() => {
    if (!today) return;
    const month = monthOf(today);
    loadAndKeep(monthKey(month, today), () => loadMonth(month, today)).catch(() => {});
    loadAndKeep(insightsKey(month, today), () => loadInsights(month, today)).catch(() => {});
  }, [today]);
}

const NO_ENTRIES: Entry[] = [];
const NO_BUDGETS: Budgets = {};

/** Everything the Add screen shows: the week around the selected day and that day's entries. */
export function useWeek(today: string, selected: string) {
  const week = useMemo(() => weekOf(selected), [selected]);
  const wanted = [...new Set(week.map(monthOf))];
  const { value, failed } = useSaved(`week:${wanted.join(",")}:${today}`, async () => {
    const [monthData, entryData] = await Promise.all([
      Promise.all(wanted.map((m) => api.month(m, today))),
      Promise.all(wanted.map((m) => api.entries(`month=${m}`))),
    ]);
    return {
      months: Object.fromEntries(monthData.map((m) => [m.month, m])) as Record<string, Month>,
      entries: entryData.flat().sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id),
    };
  });
  const months = useMemo(() => value?.months ?? {}, [value]);
  const entries = value?.entries ?? NO_ENTRIES;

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
    week, months, entries, chips, dailyTotals,
    // False until the first reply for these days, so no screen claims ₹0 before it knows.
    loaded: !!value || failed,
    tier: tierFn(Object.values(dailyTotals)),
    prevWeekDay: addDays(week[0], -1),
    // Coming forward into this week lands on today.
    nextWeekDay: addDays(week[6], 1) >= weekOf(today)[0] ? today : addDays(week[6], 1),
  };
}

export function useMonthData(month: string, today: string) {
  const { value, set, failed } = useSaved(monthKey(month, today), () => loadMonth(month, today));
  return {
    data: value?.data ?? null,
    entries: value?.entries ?? NO_ENTRIES,
    budgets: value?.budgets ?? NO_BUDGETS,
    setBudgets: (budgets: Budgets) => { if (value) set({ ...value, budgets }); },
    failed,
    ready: !!value,
  };
}

export function useInsightsData(month: string, today: string) {
  const { value, failed } = useSaved(insightsKey(month, today), () => loadInsights(month, today));
  return {
    ins: value?.ins ?? null,
    data: value?.data ?? null,
    previous: value?.previous ?? null,
    entries: value?.entries ?? NO_ENTRIES,
    budgets: value?.budgets ?? NO_BUDGETS,
    failed,
    ready: !!value,
  };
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
