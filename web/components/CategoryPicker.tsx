"use client";

import { useState } from "react";
import { api, type Category, type Entry } from "@/lib/api";
import { useCategories } from "@/lib/categories";
import { useLogger } from "@/lib/logger";
import { useEscape } from "@/lib/useEscape";
import { SheetHandle, useSheet } from "@/lib/motion";

/** "Always file this merchant under…": a bottom sheet on a phone, a dialog on a desktop. */
export default function CategoryPicker({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { closing, close, drag, handle } = useSheet(onClose);
  useEscape(close);
  const { names, add } = useCategories();
  const { showToast } = useLogger();
  const [newCat, setNewCat] = useState<{ text: string; error: string } | null>(null);

  async function teach(category: Category) {
    close();
    await api.setCategory(entry.id, category);
    showToast({ text: `${entry.merchant} is now ${category}` });
  }

  async function createAndTeach(e: React.FormEvent) {
    e.preventDefault();
    if (!newCat) return;
    try {
      await teach(await add(newCat.text));
    } catch (err) {
      setNewCat({ ...newCat, error: err instanceof Error ? err.message : "Could not add it. Try again." });
    }
  }

  return (
    <div className={`backdrop fixed inset-0 z-50 flex flex-col justify-end bg-black/40 lg:items-center lg:justify-center ${closing ? "closing" : ""}`} onClick={close}>
      <div role="dialog" aria-label={`Category for ${entry.merchant}`} onClick={(ev) => ev.stopPropagation()}
        style={drag} className="sheet mx-auto max-h-[80dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] border-t border-line bg-card p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] lg:rounded-[20px] lg:border">
        <SheetHandle {...handle} />
        <h2 className="mb-3 text-[15px] font-bold">Always file {entry.merchant} under</h2>
        <div className="grid grid-cols-2 gap-1.5">
          {names.map((c) => (
            <button key={c} type="button" onClick={() => teach(c)}
              className={`truncate rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold ${c === entry.category ? "bg-accent text-accent-ink" : "bg-muted-bg"}`}>{c}</button>
          ))}
        </div>
        {newCat ? (
          <form onSubmit={createAndTeach} className="mt-3 space-y-2 rounded-2xl bg-muted-bg p-3">
            <input id="new-category" autoFocus value={newCat.text} maxLength={20} placeholder="Category name, for example Pet care" autoComplete="off"
              onChange={(ev) => setNewCat({ text: ev.target.value, error: "" })}
              className="w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[16px] outline-none focus-visible:border-accent" />
            {newCat.error && <p role="alert" className="text-[12.5px] font-medium text-accent">{newCat.error}</p>}
            <div className="flex gap-2">
              <button type="submit" className="flex-1 rounded-xl bg-accent py-2.5 text-[13px] font-bold text-accent-ink">Add and use</button>
              <button type="button" onClick={() => setNewCat(null)} className="rounded-xl border border-line px-4 text-[13px] font-semibold">Cancel</button>
            </div>
          </form>
        ) : (
          <button type="button" onClick={() => setNewCat({ text: "", error: "" })}
            className="mt-3 w-full rounded-xl border border-dashed border-line py-2.5 text-[13px] font-semibold text-accent">+ New category</button>
        )}
      </div>
    </div>
  );
}
