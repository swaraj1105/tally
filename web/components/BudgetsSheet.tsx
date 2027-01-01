"use client";

import { useState } from "react";
import { api, type Budgets, type Category } from "@/lib/api";
import BusyLabel from "./BusyLabel";
import { useCategories } from "@/lib/categories";
import { inr } from "@/lib/format";
import { useEscape } from "@/lib/useEscape";
import { SheetHandle, useSheet } from "@/lib/motion";

export default function BudgetsSheet({ budgets, spent, onClose, onSaved }: {
  budgets: Budgets; spent?: Record<string, number>; onClose: () => void; onSaved: (b: Budgets) => void;
}) {
  const { closing, close, drag, handle } = useSheet(onClose);
  useEscape(close);
  const { names: CATEGORIES } = useCategories();
  const [values, setValues] = useState<Record<Category, string>>(
    () => Object.fromEntries(CATEGORIES.map((c) => [c, budgets[c] ? String(budgets[c]) : ""])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const next: Budgets = {};
    for (const c of CATEGORIES) {
      const raw = values[c].replace(/[₹,\s]/g, "");
      if (raw === "") continue;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 10_000_000) { setError(`${c}: use a whole number of rupees, or leave it blank.`); return; }
      next[c] = n;
    }
    setBusy(true); setError("");
    try {
      for (const c of CATEGORIES) {
        if (next[c] === budgets[c]) continue;
        if (next[c]) await api.setBudget(c, next[c]!); else await api.removeBudget(c);
      }
      onSaved(next);
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
      setBusy(false);
    }
  }

  return (
    <div data-noswipe className={`backdrop fixed inset-0 z-50 flex flex-col justify-end bg-black/40 lg:flex-row ${closing ? "closing" : ""}`} onClick={close}>
      <form role="dialog" aria-label="Monthly budgets" onSubmit={save} onClick={(e) => e.stopPropagation()}
        style={drag} className="sheet mx-auto max-h-[92dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] border-t border-line bg-card p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] lg:anim-drawer lg:mx-0 lg:h-dvh lg:max-h-none lg:w-[400px] lg:max-w-none lg:rounded-none lg:border-l lg:border-t-0 lg:p-6">
        <SheetHandle {...handle} />
        <h2 className="text-[17px] font-bold">Monthly budgets</h2>
        <p className="mb-4 mt-1 text-[12.5px] text-muted">Set a limit per category. Leave it blank for no limit.</p>
        <div className="space-y-2.5">
          {CATEGORIES.map((c) => (
            <div key={c}>
            <label className="flex items-center justify-between gap-3 text-[14px] font-semibold">
              {c}
              <span className="flex w-40 items-center rounded-xl border border-line bg-bg px-3 focus-within:border-accent">
                <span className="text-muted">₹</span>
                <input id={`budget-${c}`} inputMode="numeric" value={values[c]} placeholder="No limit" autoComplete="off"
                  onChange={(e) => { setValues({ ...values, [c]: e.target.value }); setError(""); }}
                  className="tnum w-full bg-transparent py-2.5 pl-1.5 text-[14px] font-medium outline-none placeholder:font-normal placeholder:text-muted" />
              </span>
            </label>
            {spent && budgets[c] ? (
              <div className="mt-1.5">
                <div className="h-[3px] overflow-hidden rounded-full bg-muted-bg"><div className="h-full rounded-full" style={{ width: `${Math.min(100, ((spent[c] ?? 0) * 100) / budgets[c]!)}%`, background: "var(--h3)" }} /></div>
                <div className="tnum mt-1 flex justify-between text-[12px] text-muted">
                  <span>{inr(spent[c] ?? 0)} spent</span>
                  <span>{(spent[c] ?? 0) > budgets[c]! ? `${inr((spent[c] ?? 0) - budgets[c]!)} over` : `${inr(budgets[c]! - (spent[c] ?? 0))} left`}</span>
                </div>
              </div>
            ) : null}
            </div>
          ))}
        </div>
        {error && <p role="alert" className="mt-3 text-[12.5px] font-medium text-accent">{error}</p>}
        <div className="mt-5 flex gap-2">
          <button type="submit" disabled={busy} aria-busy={busy} className="flex-1 rounded-xl bg-accent py-3 text-[13.5px] font-bold text-accent-ink disabled:opacity-60"><BusyLabel busy={busy}>Save budgets</BusyLabel></button>
          <button type="button" onClick={close} className="rounded-xl border border-line px-5 text-[13.5px] font-semibold">Cancel</button>
        </div>
      </form>
    </div>
  );
}
