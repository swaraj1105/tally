import { api, ApiError, type Entry } from "./api";

// Notes typed with no connection wait here, on this phone, until they can be saved.
const QUEUE_KEY = "tally_queue";
const USER_KEY = "tally_user";

// key is the note's client_id: the same one is sent every time this note is tried.
export type Queued = { key: string; email: string; note: string; day: string; today: string };

function read(): Queued[] {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]"); } catch { return []; }
}
function write(items: Queued[]) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(items)); } catch {}
}

// A request that never got an answer. An ApiError means the server did answer.
export const isOffline = (err: unknown) => !(err instanceof ApiError);

export const pendingFor = (email: string) => read().filter((q) => q.email === email);

export function newNoteId(): string {
  try { return crypto.randomUUID(); } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
}

export function enqueue(item: Queued) {
  write([...read(), item]);
}

export function rememberUser(email: string | null) {
  try { email ? localStorage.setItem(USER_KEY, email) : localStorage.removeItem(USER_KEY); } catch {}
}
export function rememberedUser(): string | null {
  try { return localStorage.getItem(USER_KEY); } catch { return null; }
}

let flushing = false;

/** Save waiting notes in the order they were typed. One that hits a server error stays queued and does not hold up the rest. */
export async function flush(email: string, onSaved?: (entries: Entry[]) => void): Promise<{ synced: number; dropped: number }> {
  const result = { synced: 0, dropped: 0 };
  if (flushing) return result;
  flushing = true;
  try {
    for (const item of pendingFor(email)) {
      let saved: Entry[] = [];
      try {
        saved = await api.add(item.note, item.day, item.today, item.key);
        result.synced++;
      } catch (err) {
        if (err instanceof ApiError && err.status === 422) result.dropped++; // can never be saved
        else if (err instanceof ApiError && err.status === 500) continue;    // keep it for later, try the next one
        else break;                                                          // offline, signed out or server down
      }
      write(read().filter((q) => q.key !== item.key));
      if (saved.length) onSaved?.(saved);
    }
  } finally {
    flushing = false;
  }
  return result;
}
