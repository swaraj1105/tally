"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import BusyLabel from "./BusyLabel";

const RAMP = [0, 1, 2, 3, 2, 4, 1];

type Mode = "in" | "up" | "forgot" | "reset";

const ACTION: Record<Mode, string> = { in: "Sign in", up: "Create account", forgot: "Send reset link", reset: "Save new password" };

/** With a resetToken, from an emailed link, the form asks for a new password. */
export default function AuthScreen({ onDone, resetToken, onLeaveReset }: {
  onDone: () => void; resetToken?: string; onLeaveReset?: () => void;
}) {
  const [chosen, setMode] = useState<Mode>("in");
  const mode: Mode = resetToken ? "reset" : chosen;
  const [sent, setSent] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "forgot") {
        setSent((await api.forgotPassword(email.trim())).message);
        return;
      }
      if (mode === "reset") await api.resetPassword(resetToken!, password);
      else await (mode === "in" ? api.login : api.register)(email.trim(), password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function go(next: Mode) {
    setMode(next);
    setError("");
    setSent("");
    setPassword("");
    setReveal(false);
  }

  const link = "font-semibold text-ink underline";
  const field = "w-full rounded-[var(--radius-card)] border border-line bg-card px-3.5 py-3 text-[15px] text-ink outline-none focus-visible:border-accent";

  return (
    <main className="mx-auto flex min-h-dvh max-w-[430px] flex-col justify-center px-7 py-10 pt-[max(2.5rem,env(safe-area-inset-top))] lg:grid lg:max-w-none lg:grid-cols-2 lg:p-0">
      <div className="lg:flex lg:flex-col lg:justify-center lg:self-stretch lg:border-r lg:border-line lg:bg-rail lg:px-[12%]">
      <div className="mb-6 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-[15px] font-bold text-accent-ink">T</span>
        <span className="text-[19px] font-bold tracking-tight">Tally</span>
      </div>

      <div className="mb-6 flex gap-1.5" aria-hidden>
        {RAMP.map((t, i) => (
          <span key={i} className="h-6 w-6" style={{ background: `var(--h${t})`, borderRadius: "var(--radius-cell)" }} />
        ))}
      </div>

      <h1 className="text-[30px] font-bold leading-[1.12] tracking-tight lg:font-display lg:text-[52px] lg:font-normal">Every day,<br />one color.</h1>
      <p className="mt-2.5 text-[14px] leading-relaxed text-muted">Type what you spend. Darker means you spent more.</p>
      </div>

      <form onSubmit={submit} className="mt-8 space-y-3 lg:mt-0 lg:w-full lg:max-w-[400px] lg:self-center lg:justify-self-center lg:px-6">
        {(mode === "forgot" || mode === "reset") && (
          <p className="text-[14px] font-bold">{mode === "forgot" ? "Forgot your password?" : "Choose a new password"}</p>
        )}
        {mode !== "reset" && (
          <label className="block">
            <span className="mb-1 block text-[12px] font-semibold text-muted">Email</span>
            <input id="email" type="email" autoComplete="email" required value={email}
              onChange={(e) => { setEmail(e.target.value); setSent(""); }} className={field} />
          </label>
        )}
        {mode !== "forgot" && (
          <div>
            <label htmlFor="password" className="mb-1 block text-[12px] font-semibold text-muted">{mode === "reset" ? "New password" : "Password"}</label>
            <div className="relative">
              <input id="password" type={reveal ? "text" : "password"} required minLength={8}
                autoComplete={mode === "in" ? "current-password" : "new-password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
                value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} pr-12`} />
              <button type="button" onClick={() => setReveal(!reveal)} aria-label={reveal ? "Hide password" : "Show password"}
                className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z" />
                  <circle cx="12" cy="12" r="2.8" />
                  {reveal && <path d="M4 20 20 4" />}
                </svg>
              </button>
            </div>
            {mode !== "in" && <span className="mt-1 block text-[12px] text-muted">At least 8 characters.</span>}
          </div>
        )}
        {mode === "in" && (
          <p className="text-right text-[12.5px]">
            <button type="button" onClick={() => go("forgot")} className="text-muted underline">Forgot password?</button>
          </p>
        )}
        {error && <p role="alert" className="text-[13px] font-medium text-accent">{error}</p>}
        {sent && <p role="status" className="text-[13px] font-medium">{sent}</p>}
        <button type="submit" disabled={busy} aria-busy={busy}
          className="mt-2 w-full rounded-[var(--radius-card)] bg-accent py-3 text-[14px] font-bold text-accent-ink transition-transform active:scale-[0.98] disabled:opacity-60">
          <BusyLabel busy={busy}>{ACTION[mode]}</BusyLabel>
        </button>
        <p className="pt-1 text-center text-[13px] text-muted">
          {mode === "reset" ? (
            <button type="button" onClick={onLeaveReset} className={link}>Back to Tally</button>
          ) : mode === "forgot" ? (
            <button type="button" onClick={() => go("in")} className={link}>Back to sign in</button>
          ) : (
            <>
              {mode === "in" ? "New here? " : "Already have an account? "}
              <button type="button" onClick={() => go(mode === "in" ? "up" : "in")} className={link}>
                {mode === "in" ? "Create an account" : "Sign in"}
              </button>
            </>
          )}
        </p>
      </form>
    </main>
  );
}
