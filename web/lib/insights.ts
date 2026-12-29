import type { Budgets, Month } from "./api";
import { daysInMonth, inr, monthOf, tierFn } from "./format";

export const TIER_NAMES = ["no spend", "quiet", "light", "middling", "heavy"];

/** How many counted days of the month fall on each heat step. */
export function tierCounts(data: Month) {
  const tier = tierFn(Object.values(data.daily_totals));
  const counts = [0, 0, 0, 0, 0];
  for (let d = 1; d <= data.days_counted; d++) {
    counts[tier(data.daily_totals[`${data.month}-${String(d).padStart(2, "0")}`] ?? 0)]++;
  }
  return counts;
}

/** Budget warnings only make sense while the month is still running. */
export function budgetWarnings(data: Month, budgets: Budgets, categories: string[], today: string) {
  if (data.month !== monthOf(today)) return [];
  const daysLeft = daysInMonth(data.month) - Number(today.slice(8));
  return categories.flatMap((c) => {
    const limit = budgets[c];
    const spent = data.category_totals[c] ?? 0;
    if (!limit || spent * 100 < limit * 80) return [];
    if (spent > limit) return [`${c} is over its ${inr(limit)} budget by ${inr(spent - limit)}.`];
    const left = daysLeft === 0 ? "on the last day" : `with ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
    return [`${c} is at ${Math.round((spent * 100) / limit)}% of its ${inr(limit)} budget, ${left}.`];
  });
}
