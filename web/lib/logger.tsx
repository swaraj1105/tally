"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, type Entry } from "./api";
import { inr } from "./format";
import { enqueue, flush, isOffline, newNoteId, pendingFor } from "./offline";

export type Toast = { text: string; undoIds?: number[]; deleted?: Entry };
type Result = { ok: boolean; day?: string; error?: string };

type Value = {
  toast: Toast | null;
  showToast: (t: Toast) => void;
  undo: () => Promise<void>;
  remove: (entry: Entry) => Promise<void>;
  log: (note: string, day: string) => Promise<Result>;
  offline: boolean;
  waiting: number;
  rowClass: (id: number) => string;
};

const Ctx = createContext<Value | null>(null);

export function useLogger() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLogger needs LoggerProvider");
  return v;
}

/** Saving notes, the offline queue and the toast, shared by the phone and desktop layouts. */
export function LoggerProvider({ email, today, children }: { email: string; today: string; children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [waiting, setWaiting] = useState(() => pendingFor(email).length);
  const [offline, setOffline] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Rows just added are highlighted, and rows being removed slide away without waiting for the server.
  const [fresh, setFresh] = useState<number[]>([]);
  const [leaving, setLeaving] = useState<number[]>([]);
  const freshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const arrived = useCallback((ids: number[]) => {
    // An id can be used again after a delete, and a new row must not stay hidden.
    setLeaving((l) => l.filter((id) => !ids.includes(id)));
    setFresh(ids);
    clearTimeout(freshTimer.current);
    freshTimer.current = setTimeout(() => setFresh([]), 4000);
  }, []);
  const stay = useCallback((ids: number[]) => setLeaving((l) => l.filter((id) => !ids.includes(id))), []);
  const rowClass = useCallback((id: number) => (leaving.includes(id) ? "row-out" : fresh.includes(id) ? "row-new" : ""), [fresh, leaving]);

  const showToast = useCallback((t: Toast) => {
    setToast(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 6000);
  }, []);

  const log = useCallback(async (note: string, day: string): Promise<Result> => {
    if (!note.trim()) return { ok: false, error: 'Type what you spent, for example "chai 20".' };
    const key = newNoteId();
    try {
      const added = await api.add(note, day, today, key);
      const first = added[0];
      const total = added.reduce((n, e) => n + e.amount, 0);
      arrived(added.map((e) => e.id));
      showToast({
        text: added.length === 1 ? `Logged ${inr(first.amount)} · ${first.category}` : `Logged ${added.length} items · ${inr(total)}`,
        undoIds: added.map((e) => e.id),
      });
      return { ok: true, day: first.day };
    } catch (err) {
      if (!isOffline(err)) return { ok: false, error: err instanceof Error ? err.message : "Could not save. Try again." };
      if (!/\d/.test(note)) return { ok: false, error: 'Add an amount, for example "chai 20".' };
      enqueue({ key, email, note, day, today });
      setWaiting(pendingFor(email).length);
      showToast({ text: "Saved on this phone. It will sync when you are back online." });
      return { ok: true };
    }
  }, [email, today, showToast, arrived]);

  const undo = useCallback(async () => {
    if (!toast?.undoIds && !toast?.deleted) return;
    setToast(null);
    try {
      if (toast.deleted) arrived([(await api.restore(toast.deleted)).id]);
      else {
        setLeaving((l) => [...l, ...toast.undoIds!]);
        await Promise.all(toast.undoIds!.map((id) => api.remove(id)));
      }
    } catch {
      stay(toast.undoIds ?? []);
      showToast({ ...toast, text: "Could not undo. Try again." });
    }
  }, [toast, showToast, arrived, stay]);

  const remove = useCallback(async (entry: Entry) => {
    setLeaving((l) => [...l, entry.id]);
    try {
      await api.remove(entry.id);
      showToast({ text: `Deleted ${entry.merchant} · ${inr(entry.amount)}`, deleted: entry });
    } catch {
      stay([entry.id]);
      showToast({ text: "Could not delete. Try again." });
    }
  }, [showToast, stay]);

  // Send notes typed offline: when the app opens, when the connection returns, and while some still wait.
  const sync = useCallback(async () => {
    if (pendingFor(email).length === 0) return;
    const { synced, dropped } = await flush(email);
    setWaiting(pendingFor(email).length);
    if (synced + dropped === 0) return;
    setLeaving([]);
    showToast({
      text: synced ? `Synced ${synced} ${synced === 1 ? "note" : "notes"} from this phone` : "A note saved on this phone could not be read and was removed",
    });
  }, [email, showToast]);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const up = () => { setOffline(false); sync(); };
    const down = () => setOffline(true);
    const visible = () => { if (document.visibilityState === "visible") sync(); };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    document.addEventListener("visibilitychange", visible);
    sync();
    const every = setInterval(sync, 30000);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      document.removeEventListener("visibilitychange", visible);
      clearInterval(every);
    };
  }, [sync]);

  const value = useMemo(
    () => ({ toast, showToast, undo, remove, log, offline, waiting, rowClass }),
    [toast, showToast, undo, remove, log, offline, waiting, rowClass],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
