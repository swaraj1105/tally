"use client";

import { useEffect, useState } from "react";
import { api, type Rule } from "@/lib/api";
import BusyLabel from "./BusyLabel";
import { useCategories } from "@/lib/categories";
import { useEscape } from "@/lib/useEscape";
import { SheetHandle, useSheet } from "@/lib/motion";
import { replayTour } from "./Tour";

export default function AccountSheet({ email, onClose, onSignOut }: {
  email: string; onClose: () => void; onSignOut: () => void;
}) {
  const { closing, close, drag, handle } = useSheet(onClose);
  useEscape(close);
  const { categories, add: addCategory, remove: removeCategory } = useCategories();
  const [catName, setCatName] = useState("");
  const [catMsg, setCatMsg] = useState("");
  const [confirmCat, setConfirmCat] = useState<string | null>(null);
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [pw, setPw] = useState<{ open: boolean; current: string; next: string; busy: boolean; msg: string; ok: boolean }>(
    { open: false, current: "", next: "", busy: false, msg: "", ok: false });

  useEffect(() => { api.rules().then(setRules).catch(() => setRules([])); }, []);

  async function forget(merchant: string) {
    await api.removeRule(merchant);
    setRules((r) => (r ?? []).filter((x) => x.merchant !== merchant));
  }

  async function makeCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    try {
      await addCategory(catName);
      setCatName(""); setCatMsg("");
    } catch (err) {
      setCatMsg(err instanceof Error ? err.message : "Could not add it. Try again.");
    }
  }

  async function dropCategory(name: string) {
    try {
      await removeCategory(name);
      setConfirmCat(null);
      // Rules pointing at it were removed with it.
      api.rules().then(setRules).catch(() => {});
    } catch (err) {
      setCatMsg(err instanceof Error ? err.message : "Could not remove it. Try again.");
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPw((p) => ({ ...p, busy: true, msg: "" }));
    try {
      await api.changePassword(pw.current, pw.next);
      setPw({ open: false, current: "", next: "", busy: false, msg: "Password changed. Other devices were signed out.", ok: true });
    } catch (err) {
      setPw((p) => ({ ...p, busy: false, ok: false, msg: err instanceof Error ? err.message : "Could not change it. Try again." }));
    }
  }

  const [del, setDel] = useState({ open: false, password: "", busy: false, msg: "" });

  async function deleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDel((d) => ({ ...d, busy: true, msg: "" }));
    try {
      await api.deleteAccount(del.password);
      onSignOut();
    } catch (err) {
      setDel((d) => ({ ...d, busy: false, msg: err instanceof Error ? err.message : "Could not delete. Try again." }));
    }
  }

  const input = "w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[14px] outline-none focus-visible:border-accent";

  return (
    <div className={`backdrop fixed inset-0 z-50 flex flex-col justify-end bg-black/40 lg:items-center lg:justify-center ${closing ? "closing" : ""}`} onClick={close}>
      <div role="dialog" aria-label="Account" onClick={(e) => e.stopPropagation()}
        style={drag} className="sheet mx-auto max-h-[92dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] border-t border-line bg-card p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] lg:max-w-[480px] lg:rounded-[20px] lg:border">
        <SheetHandle {...handle} />
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[12px] text-muted">Signed in as</div>
            <div className="truncate text-[14px] font-bold">{email}</div>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="px-2 text-[22px] leading-none text-muted">×</button>
        </div>

        <h2 className="mb-2 text-[12px] font-semibold text-muted">Merchants you taught Tally</h2>
        <div className="mb-4 max-h-[200px] min-h-[64px] space-y-1.5 overflow-y-auto">
          {rules === null ? null : rules.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-muted">None yet. Tap a category pill on any entry to teach Tally.</p>
          ) : rules.map((r) => (
            <div key={r.merchant} className="flex items-center justify-between rounded-xl bg-muted-bg px-3 py-2 text-[13px]">
              <span><strong>{r.merchant}</strong> is {r.category}</span>
              <button type="button" onClick={() => forget(r.merchant)} aria-label={`Forget ${r.merchant}`}
                className="px-1 text-[15px] font-bold text-muted">×</button>
            </div>
          ))}
        </div>

        <h2 className="mb-2 text-[12px] font-semibold text-muted">Your categories</h2>
        <div className="mb-4 space-y-1.5">
          {categories.filter((c) => c.custom).map((c) => (
            <div key={c.name} className="flex items-center justify-between rounded-xl bg-muted-bg px-3 py-2 text-[13px]">
              <strong className="min-w-0 truncate">{c.name}</strong>
              {confirmCat === c.name ? (
                <span className="flex shrink-0 items-center gap-2 text-[12px]">
                  <button type="button" onClick={() => dropCategory(c.name)} className="font-bold text-accent underline">Remove, entries go to Other</button>
                  <button type="button" onClick={() => setConfirmCat(null)} className="font-semibold text-muted">Keep</button>
                </span>
              ) : (
                <button type="button" onClick={() => setConfirmCat(c.name)} aria-label={`Remove ${c.name}`}
                  className="px-1 text-[15px] font-bold text-muted">×</button>
              )}
            </div>
          ))}
          <form onSubmit={makeCategory} className="flex gap-2">
            <input id="category-name" value={catName} maxLength={20} placeholder="New category, for example Pet care" autoComplete="off"
              onChange={(e) => { setCatName(e.target.value); setCatMsg(""); }} className={`${input} min-w-0 flex-1`} />
            <button type="submit" className="rounded-xl bg-accent px-4 text-[13px] font-bold text-accent-ink">Add</button>
          </form>
          {catMsg && <p role="alert" className="text-[12.5px] font-medium text-accent">{catMsg}</p>}
        </div>

        {pw.msg && !pw.open && <p role="status" className="mb-3 text-center text-[12.5px] font-medium text-muted">{pw.msg}</p>}
        {pw.open ? (
          <form onSubmit={changePassword} className="mb-3 space-y-2.5 rounded-2xl bg-muted-bg p-3">
            <label className="block text-[12px] font-semibold text-muted">Current password
              <input id="current-password" type="password" required autoComplete="current-password" value={pw.current}
                onChange={(e) => setPw({ ...pw, current: e.target.value })} className={`${input} mt-1 font-normal text-ink`} /></label>
            <label className="block text-[12px] font-semibold text-muted">New password
              <input id="new-password" type="password" required minLength={8} autoComplete="new-password" value={pw.next}
                onChange={(e) => setPw({ ...pw, next: e.target.value })} className={`${input} mt-1 font-normal text-ink`} />
              <span className="mt-1 block font-normal">At least 8 characters.</span></label>
            {pw.msg && <p role="alert" className="text-[12.5px] font-medium text-accent">{pw.msg}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={pw.busy} aria-busy={pw.busy} className="flex-1 rounded-xl bg-accent py-2.5 text-[13px] font-bold text-accent-ink disabled:opacity-60"><BusyLabel busy={pw.busy}>Save password</BusyLabel></button>
              <button type="button" onClick={() => setPw({ open: false, current: "", next: "", busy: false, msg: "", ok: false })} className="rounded-xl border border-line px-4 text-[13px] font-semibold">Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" onClick={() => setPw({ ...pw, open: true, msg: "" })}
            className="mb-2 w-full rounded-xl border border-line py-2.5 text-[13px] font-semibold">Change password</button>
        )}

        <button type="button" onClick={() => { onClose(); replayTour(); }}
          className="mb-2 w-full py-1.5 text-[12.5px] font-medium text-muted underline underline-offset-4">Replay welcome tour</button>

        <a href="/api/export.csv" download
          className="mb-2 block w-full rounded-xl border border-line py-2.5 text-center text-[13px] font-semibold">Download my data (CSV)</a>

        <button type="button" onClick={onSignOut}
          className="w-full rounded-xl border border-line py-2.5 text-[13px] font-semibold">Sign out</button>

        {del.open ? (
          <form onSubmit={deleteAccount} className="mt-4 space-y-2.5 rounded-2xl border border-accent p-3">
            <p className="text-[12.5px] leading-snug">This deletes your account, every entry and everything Tally learned. It cannot be undone. Download your data first if you want a copy.</p>
            <label className="block text-[12px] font-semibold text-muted">Your password
              <input id="delete-password" type="password" required autoComplete="current-password" value={del.password}
                onChange={(e) => setDel({ ...del, password: e.target.value })} className={`${input} mt-1 font-normal text-ink`} /></label>
            {del.msg && <p role="alert" className="text-[12.5px] font-medium text-accent">{del.msg}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={del.busy} aria-busy={del.busy} className="flex-1 rounded-xl bg-accent py-2.5 text-[13px] font-bold text-accent-ink disabled:opacity-60"><BusyLabel busy={del.busy}>Delete everything</BusyLabel></button>
              <button type="button" onClick={() => setDel({ open: false, password: "", busy: false, msg: "" })} className="rounded-xl border border-line px-4 text-[13px] font-semibold">Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" onClick={() => setDel({ ...del, open: true })}
            className="mt-4 w-full py-2 text-[12.5px] font-semibold text-accent underline underline-offset-4">Delete my account</button>
        )}
      </div>
    </div>
  );
}
