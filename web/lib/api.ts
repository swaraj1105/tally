export type Category = string;
// Shown until the server's list arrives. The server's list also has the ones a user made.
export const BUILT_IN_CATEGORIES = ["Food", "Groceries", "Transport", "Bills", "Shopping", "Health", "Entertainment", "Other"];
export type CategoryInfo = { name: Category; custom: boolean };

export type Entry = {
  id: number; day: string; raw: string; merchant: string;
  amount: number; category: Category; note: string;
};
export type Parsed = {
  amount: number; day: string; merchant: string;
  category: Category; note: string; confidence: "named" | "learned" | "dict" | "fallback";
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
export type Budgets = Partial<Record<Category, number>>;
export type Rule = { merchant: string; category: Category };

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

let onUnauthorized: () => void = () => {};
export const setUnauthorizedHandler = (fn: () => void) => { onUnauthorized = fn; };

// The API sends a list of field errors for malformed input; say something that fits the form.
function invalidInputMessage(path: string) {
  if (path === "/auth/login" || path === "/auth/register") return "Check the email and use a password of at least 8 characters.";
  if (path === "/auth/forgot") return "Check the email address.";
  if (path === "/auth/password" || path === "/auth/reset") return "Use a new password of at least 8 characters.";
  return 'Type what you spent, for example "chai 20".';
}

export const CHANGED = "tally:changed";

async function call<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  // The session lives in an HttpOnly cookie the browser sends by itself.
  const res = await fetch(`/api${path}`, { ...init, headers: { "content-type": "application/json" } });
  if (res.status === 401 && auth) onUnauthorized();
  if (!res.ok) {
    let msg = "Something went wrong. Try again.";
    try {
      const body = await res.json();
      if (typeof body.detail === "string") msg = body.detail;
      else if (Array.isArray(body.detail)) msg = invalidInputMessage(path);
    } catch {}
    throw new ApiError(res.status, msg);
  }
  const data = res.status === 204 ? (undefined as T) : await res.json();
  // Tell every screen on show that saved data changed, so it can load it again.
  const method = init.method ?? "GET";
  if (method !== "GET" && !path.startsWith("/parse") && !path.startsWith("/auth")) {
    window.dispatchEvent(new Event(CHANGED));
  }
  return data;
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  register: (email: string, password: string) => call<unknown>("/auth/register", post({ email, password }), false),
  login: (email: string, password: string) => call<unknown>("/auth/login", post({ email, password }), false),
  forgotPassword: (email: string) => call<{ message: string }>("/auth/forgot", post({ email }), false),
  resetPassword: (token: string, new_password: string) => call<unknown>("/auth/reset", post({ token, new_password }), false),
  changePassword: (current_password: string, new_password: string) =>
    call<unknown>("/auth/password", post({ current_password, new_password })),
  deleteAccount: (password: string) => call<void>("/auth/delete", post({ password })),
  logout: () => call<void>("/auth/logout", { method: "POST" }, false),
  me: () => call<{ id: number; email: string }>("/me"),
  parse: (note: string, day: string, today: string) => call<Parsed[]>("/parse/items", post({ note, day, today })),
  // client_id names this typed note, so sending it again after a lost reply does not save it twice.
  add: (note: string, day: string, today: string, client_id?: string) =>
    call<Entry[]>("/entries/items", post({ note, day, today, client_id })),
  entries: (query: string) => call<Entry[]>(`/entries?${query}`),
  search: (words: string) => call<Entry[]>(`/entries?q=${encodeURIComponent(words)}`),
  edit: (id: number, note: string, today: string) => call<Entry>(`/entries/${id}`, { method: "PUT", body: JSON.stringify({ note, today }) }),
  remove: (id: number) => call<void>(`/entries/${id}`, { method: "DELETE" }),
  restore: ({ day, raw, merchant, amount, category, note }: Entry) =>
    call<Entry>("/entries/restore", post({ day, raw, merchant, amount, category, note })),
  setCategory: (id: number, category: Category) => call<Entry>(`/entries/${id}`, { method: "PATCH", body: JSON.stringify({ category }) }),
  month: (month: string, today: string) => call<Month>(`/months/${month}?today=${today}`),
  insights: (month: string, today: string) => call<Insights>(`/months/${month}/insights?today=${today}`),
  budgets: async (): Promise<Budgets> => {
    const rows = await call<{ category: Category; amount: number }[]>("/budgets");
    return Object.fromEntries(rows.map((r) => [r.category, r.amount]));
  },
  setBudget: (c: Category, amount: number) => call<unknown>(`/budgets/${encodeURIComponent(c)}`, { method: "PUT", body: JSON.stringify({ amount }) }),
  removeBudget: (c: Category) => call<void>(`/budgets/${encodeURIComponent(c)}`, { method: "DELETE" }),
  categories: () => call<CategoryInfo[]>("/categories"),
  addCategory: (name: string) => call<CategoryInfo>("/categories", post({ name })),
  removeCategory: (name: string) => call<void>(`/categories/${encodeURIComponent(name)}`, { method: "DELETE" }),
  rules: () => call<Rule[]>("/rules"),
  removeRule: (merchant: string) => call<void>(`/rules/${encodeURIComponent(merchant)}`, { method: "DELETE" }),
};
