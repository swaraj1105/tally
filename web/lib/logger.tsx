"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, type Entry, type Parsed } from "./api";
import { inr } from "./format";
import { still } from "./motion";
import { enqueue, flush, isOffline, newNoteId, pendingFor } from "./offline";

export type Toast = { text: string; undoIds?: number[]; deleted?: Entry };
type Result = { ok: boolean; day?: string; error?: string; repeat?: boolean };
/** A note that is being saved, or is waiting on this device for a connection. */
export type Pending = { id: string; day: string; label: string; parsed: Parsed[]; waiting: boolean };
type LogOptions = {
  parsed?: Parsed[] | null; // the server's reading of this exact note, if it has arrived
  label?: string;           // what to show while there is no reading
  onSend?: () => void;      // runs at once when the note shows as a pending row
};

type Value = {
  toast: Toast | null;
  showToast: (t: Toast) => void;
  holdToast: (held: boolean) => void;
  undo: () => Promise<void>;
  remove: (entry: Entry) => Promise<void>;
  log: (note: string, day: string, options?: LogOptions) => Promise<Result>;
  pending: Pending[];
  added: Entry[];
  gone: number[];
  settle: (ids: number[]) => void;
  offline: boolean;
  waiting: number;
  rowClass: (id: number) => string;
  found: number | null;
  /** Marks the entry a search result points to. */
  find: (id: number) => void;
  /** Call when changing screen. */
  calm: () => void;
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

  // Lists change before the server is asked again: saved entries are added, deleted ones are taken out.
  const [sending, setSending] = useState<Pending[]>([]);
  const inFlight = useRef(new Set<string>());
  const [added, setAdded] = useState<Entry[]>([]);
  const [fresh, setFresh] = useState<number[]>([]);
  const [leaving, setLeaving] = useState<number[]>([]);
  const [gone, setGone] = useState<number[]>([]);
  const going = useRef(new Set<number>());
  const freshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const stay = useCallback((ids: number[]) => {
    ids.forEach((id) => going.current.delete(id));
    setLeaving((l) => l.filter((id) => !ids.includes(id)));
    setGone((g) => g.filter((id) => !ids.includes(id)));
  }, []);
  /** A row slides out, then leaves the list without waiting for the server. */
  const leave = useCallback((ids: number[]) => {
    ids.forEach((id) => going.current.add(id));
    setLeaving((l) => [...l, ...ids]);
    setTimeout(() => setGone((g) => [...g, ...ids.filter((id) => going.current.has(id))]), still() ? 0 : 150);
  }, []);
  const forget = useCallback((ids: number[]) => setAdded((a) => a.filter((e) => !ids.includes(e.id))), []);
  const arrived = useCallback((entries: Entry[]) => {
    const ids = entries.map((e) => e.id);
    // An id can be used again after a delete, and a new row must not stay hidden.
    stay(ids);
    setAdded((a) => [...a.filter((e) => !ids.includes(e.id)), ...entries]);
    setFresh(ids);
    clearTimeout(freshTimer.current);
    freshTimer.current = setTimeout(() => setFresh([]), 4000);
  }, [stay]);
  /** A highlight belongs to the view it happened on. Another view must not replay it. */
  const [found, setFound] = useState<number | null>(null);
  const foundTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const find = useCallback((id: number) => {
    setFound(id);
    clearTimeout(foundTimer.current);
    foundTimer.current = setTimeout(() => setFound(null), 4000);
  }, []);
  const calm = useCallback(() => { setFresh([]); setFound(null); }, []);
  const rowClass = useCallback((id: number) => (leaving.includes(id) ? "row-out" : fresh.includes(id) ? "row-new" : found === id ? "row-found" : ""),
    [fresh, leaving, found]);

  const pending = useMemo(() => {
    const busy = new Set(sending.map((p) => p.id));
    // `waiting` changes whenever the queue does.
    const queued = waiting ? pendingFor(email).filter((q) => !busy.has(q.key)) : [];
    return [...queued.map((q) => ({ id: q.key, day: q.day, label: q.note, parsed: [], waiting: true })), ...sending];
  }, [sending, waiting, email]);

  const showToast = useCallback((t: Toast) => {
    setToast(t);
  }, []);

  // The toast waits while it is hovered, held or focused, and while the tab is hidden, so Undo is still there to reach.
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const seen = () => setHidden(document.hidden);
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, []);
  const clock = useRef<{ toast: Toast | null; left: number }>({ toast: null, left: 0 });
  useEffect(() => {
    // A toast that has gone takes its hold with it: no "pointer left" follows.
    if (!toast) { setHeld(false); return; }
    if (clock.current.toast !== toast) clock.current = { toast, left: 6000 };
    if (held || hidden) return;
    const from = Date.now();
    const t = setTimeout(() => setToast(null), clock.current.left);
    return () => {
      clearTimeout(t);
      clock.current.left = Math.max(1000, clock.current.left - (Date.now() - from));
    };
  }, [toast, held, hidden]);

  const log = useCallback(async (note: string, day: string, { parsed, label, onSend }: LogOptions = {}): Promise<Result> => {
    const words = note.trim();
    // A second Enter while a note is on its way must not save it twice.
    const same = `${day}|${words.toLowerCase()}`;
    if (inFlight.current.has(same) || (!words && inFlight.current.size)) return { ok: true, repeat: true };
    if (!words) return { ok: false, error: 'Type what you spent, for example "chai 20".' };
    const key = newNoteId();
    inFlight.current.add(same);
    // Without a number the server will refuse the note, so no row is shown for it.
    if (/\d/.test(words)) {
      setSending((list) => [...list, { id: key, day: parsed?.[0]?.day ?? day, label: label ?? words, parsed: parsed ?? [], waiting: false }]);
      onSend?.();
    }
    try {
      const saved = await api.add(note, day, today, key);
      const first = saved[0];
      const total = saved.reduce((n, e) => n + e.amount, 0);
      arrived(saved);
      showToast({
        text: saved.length === 1 ? `Logged ${inr(first.amount)} · ${first.category}` : `Logged ${saved.length} items · ${inr(total)}`,
        undoIds: saved.map((e) => e.id),
      });
      return { ok: true, day: first.day };
    } catch (err) {
      if (!isOffline(err)) return { ok: false, error: err instanceof Error ? err.message : "Could not save. Try again." };
      if (!/\d/.test(note)) return { ok: false, error: 'Add an amount, for example "chai 20".' };
      enqueue({ key, email, note, day, today });
      setWaiting(pendingFor(email).length);
      showToast({ text: "Saved on this phone. It will sync when you are back online." });
      return { ok: true };
    } finally {
      inFlight.current.delete(same);
      setSending((list) => list.filter((p) => p.id !== key));
    }
  }, [email, today, showToast, arrived]);

  const undo = useCallback(async () => {
    if (!toast?.undoIds && !toast?.deleted) return;
    setToast(null);
    try {
      if (toast.deleted) arrived([await api.restore(toast.deleted)]);
      else {
        leave(toast.undoIds!);
        await Promise.all(toast.undoIds!.map((id) => api.remove(id)));
        forget(toast.undoIds!);
      }
    } catch {
      stay(toast.undoIds ?? []);
      showToast({ ...toast, text: "Could not undo. Try again." });
    }
  }, [toast, showToast, arrived, leave, forget, stay]);

  const remove = useCallback(async (entry: Entry) => {
    leave([entry.id]);
    try {
      await api.remove(entry.id);
      forget([entry.id]);
      showToast({ text: `Deleted ${entry.merchant} · ${inr(entry.amount)}`, deleted: entry });
    } catch {
      stay([entry.id]);
      showToast({ text: "Could not delete. Try again." });
    }
  }, [showToast, leave, forget, stay]);

  // Send notes typed offline: when the app opens, when the connection returns, and while some still wait.
  const sync = useCallback(async () => {
    if (pendingFor(email).length === 0) return;
    const { synced, dropped } = await flush(email, (entries) => {
      setWaiting(pendingFor(email).length);
      arrived(entries);
    });
    setWaiting(pendingFor(email).length);
    if (synced + dropped === 0) return;
    showToast({
      text: synced ? `Synced ${synced} ${synced === 1 ? "note" : "notes"} from this phone` : "A note saved on this phone could not be read and was removed",
    });
  }, [email, showToast, arrived]);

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
    () => ({ toast, showToast, holdToast: setHeld, undo, remove, log, offline, waiting, rowClass, found, find, calm, pending, added, gone, settle: forget }),
    [toast, showToast, undo, remove, log, offline, waiting, rowClass, found, find, calm, pending, added, gone, forget],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** A list as it should look now: entries just saved are in it and deleted ones are not. */
export function useShown(loaded: Entry[], wanted: (e: Entry) => boolean) {
  const { added, gone, settle } = useLogger();
  const have = new Set(loaded.map((e) => e.id));
  const extra = added.filter((e) => !have.has(e.id) && wanted(e));
  // Once the server's list has an entry, the server's copy is the only one kept.
  useEffect(() => {
    const known = added.filter((e) => have.has(e.id)).map((e) => e.id);
    if (known.length) settle(known);
  });
  return [...extra, ...loaded].filter((e) => !gone.includes(e.id)).sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id);
}
