"use client";

import { useState } from "react";
import { api, type Entry } from "@/lib/api";
import { inr, relativeLabel } from "@/lib/format";
import { useLogger } from "@/lib/logger";

/** Re-type one entry's note in place. */
export default function EditForm({ entry, today, onDone }: { entry: Entry; today: string; onDone: () => void }) {
  const { showToast } = useLogger();
  const [text, setText] = useState([entry.merchant.toLowerCase(), entry.amount, entry.note].filter(Boolean).join(" "));
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) { setError('Type what you spent, for example "chai 20".'); return; }
    try {
      const saved = await api.edit(entry.id, text, today);
      onDone();
      showToast({ text: `Updated · ${inr(saved.amount)} ${saved.category}, ${relativeLabel(saved.day, today)}` });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    }
  }

  return (
    <>
      <form onSubmit={save} className="flex items-center gap-2">
        <input id="edit-note" autoFocus value={text} aria-label="Edit entry"
          onChange={(ev) => { setText(ev.target.value); setError(""); }}
          onKeyDown={(ev) => { if (ev.key === "Escape") onDone(); }}
          className="min-w-0 flex-1 bg-transparent px-1.5 text-[16px] font-medium outline-none lg:text-[15px]" />
        <button type="submit" className="h-9 rounded-xl bg-accent px-3.5 text-[12.5px] font-bold text-accent-ink">Save</button>
        <button type="button" onClick={onDone} className="h-9 rounded-xl border border-line px-3 text-[12.5px] font-semibold">Cancel</button>
      </form>
      {error && <p role="alert" className="px-1.5 pt-1.5 text-[12px] font-medium text-accent">{error}</p>}
    </>
  );
}
