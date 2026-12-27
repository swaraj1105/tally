const TOKEN_KEY = "tally_token";

export type Category = "Food" | "Transport" | "Bills" | "Other";
export const CATEGORIES: Category[] = ["Food", "Transport", "Bills", "Other"];

export type Entry = {
  id: number; day: string; raw: string; merchant: string;
  amount: number; category: Category; note: string;
};
export type Parsed = {
  amount: number; day: string; merchant: string;
  category: Category; note: string; confidence: "learned" | "dict" | "fallback";
};
export type Month = {
  month: string; total: number; daily_avg: number; days_counted: number; entry_count: number;
  category_totals: Record<Category, number>; daily_totals: Record<string, number>;
};
export type Insights = {
  month: string; total: number; no_spend_days: number; days_counted: number;
  top_category: { name: Category; amount: number; percent: number; previous_amount: number; change_percent: number | null } | null;
  top_merchant: { name: string; count: number; amount: number } | null;
  heaviest_day: { day: string; amount: number } | null;
};
export type Rule = { merchant: string; category: Category };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t: string | null) => {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {}
};

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

async function call<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const token = getToken();
  if (auth && token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (res.status === 401 && auth) { setToken(null); onUnauthorized(); }
  if (!res.ok) {
    let msg = "Something went wrong. Try again.";
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
      else if (Array.isArray(body.detail)) msg = "Check the email and use a password of at least 8 characters.";
    } catch {}
    throw new ApiError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  register: (email: string, password: string) => call<{ token: string }>("/auth/register", post({ email, password }), false),
  login: (email: string, password: string) => call<{ token: string }>("/auth/login", post({ email, password }), false),
  me: () => call<{ id: number; email: string }>("/me"),
  parse: (note: string, day: string, today: string) => call<Parsed | null>("/parse", post({ note, day, today })),
  add: (note: string, day: string, today: string) => call<Entry>("/entries", post({ note, day, today })),
  entries: (query: string) => call<Entry[]>(`/entries?${query}`),
  remove: (id: number) => call<void>(`/entries/${id}`, { method: "DELETE" }),
  setCategory: (id: number, category: Category) => call<Entry>(`/entries/${id}`, { method: "PATCH", body: JSON.stringify({ category }) }),
  month: (month: string, today: string) => call<Month>(`/months/${month}?today=${today}`),
  insights: (month: string, today: string) => call<Insights>(`/months/${month}/insights?today=${today}`),
  rules: () => call<Rule[]>("/rules"),
  removeRule: (merchant: string) => call<void>(`/rules/${encodeURIComponent(merchant)}`, { method: "DELETE" }),
};
