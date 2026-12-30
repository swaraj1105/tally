export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/** YYYY-MM-DD in the device's own timezone (not UTC). */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const fromIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (iso: string, n: number) => {
  const d = fromIso(iso);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};

/** The Monday-to-Sunday week that contains `iso`. */
export const weekOf = (iso: string) => {
  const d = fromIso(iso);
  const back = (d.getDay() + 6) % 7;
  const monday = addDays(iso, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};

export const monthOf = (iso: string) => iso.slice(0, 7);

export function relativeLabel(iso: string, today: string) {
  if (iso === today) return "today";
  if (iso === addDays(today, -1)) return "yesterday";
  return fromIso(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function dayHeading(iso: string, today: string) {
  const d = fromIso(iso);
  const short = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
  if (iso === today) return `Today · ${short}`;
  if (iso === addDays(today, -1)) return `Yesterday · ${short}`;
  return short;
}

/** Quartile edges of the user's spending days: a day above the last edge is "heavy". */
export function tierBounds(dailyTotals: number[]): [number, number, number] {
  const vals = dailyTotals.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p: number) => (vals.length ? vals[Math.min(vals.length - 1, Math.floor(vals.length * p))] : 0);
  return [q(0.25), q(0.5), q(0.75)];
}

/** Heat tier 0..4. 0 is a day with nothing spent; 1..4 are quartiles of the user's spending days. */
export function tierFn(dailyTotals: number[]) {
  const [q1, q2, q3] = tierBounds(dailyTotals);
  return (v: number) => (v <= 0 ? 0 : v <= q1 ? 1 : v <= q2 ? 2 : v <= q3 ? 3 : 4);
}

/** The calendar's colour key. With few amounts some colours cannot occur, so they are left out. */
export function tierLegend(dailyTotals: number[]) {
  const bounds = tierBounds(dailyTotals);
  const key = [{ tier: 0, label: "₹0" }];
  bounds.forEach((b, i) => { if (b > (bounds[i - 1] ?? 0)) key.push({ tier: i + 1, label: `≤${inr(b)}` }); });
  if (bounds[2] > 0) key.push({ tier: 4, label: `>${inr(bounds[2])}` });
  return key;
}

export const TIER_WORDS = ["no spend yet", "a quiet day", "a light day", "a middling day", "a heavy day"];

/** A day heading that adds the year when it is not this year's. */
export const searchHeading = (iso: string, today: string) =>
  iso.slice(0, 4) === today.slice(0, 4) ? dayHeading(iso, today) : `${dayHeading(iso, today)} ${iso.slice(0, 4)}`;

export const relativeShort = (iso: string) =>
  fromIso(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export const monthLabel = (month: string) =>
  fromIso(`${month}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};

/** How many blank cells come before the 1st in a Monday-first calendar. */
export const mondayOffset = (month: string) => (fromIso(`${month}-01`).getDay() + 6) % 7;

/** Up to two letters from the part of an email before "@", or "?" when it has none. */
export const initialsOf = (email: string) =>
  email.split("@")[0].replace(/[^\p{L}]/gu, "").slice(0, 2).toUpperCase() || "?";
