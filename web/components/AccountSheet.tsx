"use client";

import { useEffect, useState } from "react";
import { api, type Rule } from "@/lib/api";

export default function AccountSheet({ email, onClose, onSignOut }: {
  email: string; onClose: () => void; onSignOut: () => void;
}) {
  const [rules, setRules] = useState<Rule[] | null>(null);

  useEffect(() => { api.rules().then(setRules).catch(() => setRules([])); }, []);

  async function forget(merchant: string) {
    await api.removeRule(merchant);
    setRules((r) => (r ?? []).filter((x) => x.merchant !== merchant));
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Account" onClick={(e) => e.stopPropagation()}
        className="anim-in mx-auto w-full max-w-[430px] rounded-t-[28px] border-t border-line bg-card p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-ink opacity-25" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[12px] text-muted">Signed in as</div>
            <div className="truncate text-[14px] font-bold">{email}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="px-2 text-[22px] leading-none text-muted">×</button>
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

        <button type="button" onClick={onSignOut}
          className="w-full rounded-xl border border-line py-2.5 text-[13px] font-semibold">Sign out</button>
      </div>
    </div>
  );
}
