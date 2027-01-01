"use client";

import { useCallback, useEffect, useState } from "react";
import AccountSheet from "@/components/AccountSheet";
import AddScreen from "@/components/AddScreen";
import AuthScreen from "@/components/AuthScreen";
import BottomNav, { type Screen } from "@/components/BottomNav";
import BudgetsSheet from "@/components/BudgetsSheet";
import AddView from "@/components/desktop/AddView";
import InsightsView from "@/components/desktop/InsightsView";
import MonthView from "@/components/desktop/MonthView";
import Rail from "@/components/desktop/Rail";
import Splash from "@/components/Splash";
import Toast from "@/components/Toast";
import Tour from "@/components/Tour";
import { forgetSaved, useDataVersion, useDesktop, useMonthData, usePrefetch, useToday } from "@/lib/hooks";
import { LoggerProvider, useLogger } from "@/lib/logger";
import InsightsScreen from "@/components/InsightsScreen";
import MonthScreen from "@/components/MonthScreen";
import { api, setUnauthorizedHandler } from "@/lib/api";
import { CategoriesProvider } from "@/lib/categories";
import { initialsOf, monthOf } from "@/lib/format";
import { paintBar } from "@/lib/theme";
import { isOffline, rememberedUser, rememberUser } from "@/lib/offline";

export default function Home() {
  const [user, setUser] = useState<{ id?: number; email: string } | null | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const me = await api.me();
      rememberUser(me.email);
      setUser(me);
    } catch (err) {
      // With no connection, stay signed in as the last user so notes can still be typed.
      const email = isOffline(err) ? rememberedUser() : null;
      if (!email) rememberUser(null);
      setUser(email ? { email } : null);
    }
  }, []);

  // The saved theme also has to colour the browser bar, whichever screen opens first.
  useEffect(() => { paintBar(); }, []);

  // An emailed reset link ends in #reset=<token>; the part after # is never sent to a server.
  const [resetToken, setResetToken] = useState("");
  useEffect(() => {
    const read = () => setResetToken(location.hash.startsWith("#reset=") ? location.hash.slice(7) : "");
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const leaveReset = () => { history.replaceState(null, "", location.pathname); setResetToken(""); };

  useEffect(() => {
    setUnauthorizedHandler(() => { rememberUser(null); setUser(null); });
    load();
  }, [load]);

  if (resetToken) {
    // The key gives this form a clean start, with nothing carried over from the sign-in form.
    return <AuthScreen key="reset" resetToken={resetToken} onLeaveReset={leaveReset} onDone={() => { leaveReset(); load(); }} />;
  }
  if (user === undefined) return <Splash />;
  if (user === null) return <AuthScreen onDone={load} />;
  return <Shell userId={user.id} email={user.email} onSignOut={async () => { await api.logout().catch(() => {}); rememberUser(null); setUser(null); }} />;
}

function Shell({ userId, email, onSignOut }: { userId?: number; email: string; onSignOut: () => void }) {
  const today = useToday();
  usePrefetch(today);
  // Signing out leaves nothing of this account in memory.
  useEffect(() => forgetSaved, []);
  return (
    <CategoriesProvider>
      <LoggerProvider email={email} today={today}>
        <Screens userId={userId} email={email} today={today} onSignOut={onSignOut} />
      </LoggerProvider>
    </CategoriesProvider>
  );
}

function Screens({ userId, email, today, onSignOut }: { userId?: number; email: string; today: string; onSignOut: () => void }) {
  const desktop = useDesktop();
  const version = useDataVersion();
  const { toast, undo, pending, calm } = useLogger();
  const [selected, setSelected] = useState(today);
  // When the date changes, move on with it, unless the user had picked an earlier day.
  const [seenToday, setSeenToday] = useState(today);
  if (seenToday !== today) {
    setSeenToday(today);
    if (selected === seenToday) setSelected(today);
  }
  const [screen, showScreen] = useState<Screen>("add");
  const setScreen = useCallback((next: Screen) => {
    if (next === screen) return;
    calm();
    showScreen(next);
  }, [screen, calm]);
  const [account, setAccount] = useState(false);
  const [budgetsOpen, setBudgetsOpen] = useState(false);
  const [ruleCount, setRuleCount] = useState<number | null>(null);
  const initials = initialsOf(email);

  // Also refreshed when the account sheet closes, since that is where rules are removed.
  useEffect(() => {
    if (!account) api.rules().then((r) => setRuleCount(r.length)).catch(() => setRuleCount(null));
  }, [account, screen, version]);

  // Desktop shortcuts: 1, 2, 3 change screen, "/" jumps to the note box, Ctrl or Cmd + Z undoes the last log.
  useEffect(() => {
    if (!desktop) return;
    function onKey(e: KeyboardEvent) {
      if (document.querySelector('[role="dialog"]')) return;
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement ? e.target : null;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        // Inside a note box with text, the browser's own undo must keep working.
        // While a note is still saving, the toast is about an earlier one.
        if (field?.value || pending.some((p) => !p.waiting) || !(toast?.undoIds || toast?.deleted)) return;
        e.preventDefault();
        undo();
        return;
      }
      if (field && e.key === "Escape") { field.blur(); return; }
      if (field || e.metaKey || e.ctrlKey || e.altKey) return;
      const next = ({ "1": "add", "2": "month", "3": "insights" } as const)[e.key];
      // preventDefault, or the digit is typed into the note box that takes focus on the Add screen.
      if (next) { e.preventDefault(); setScreen(next); }
      else if (e.key === "/") {
        e.preventDefault();
        if (screen === "insights") setScreen("add");
        setTimeout(() => document.getElementById("note")?.focus(), 0);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [desktop, screen, setScreen, toast, undo, pending]);

  const common = { today, initials, onAccount: () => setAccount(true) };
  return (
    <>
      {desktop ? (
        <div className="grid min-h-dvh grid-cols-[236px_minmax(0,1fr)]">
          <Rail email={email} today={today} screen={screen} onChange={setScreen}
            onAccount={() => setAccount(true)} onBudgets={() => setBudgetsOpen(true)} />
          <main className="min-w-0 px-10 pb-16 pt-8">
            <div className="mx-auto max-w-[1180px]">
              {screen === "add" && (
                <AddView today={today} selected={selected} setSelected={setSelected} ruleCount={ruleCount}
                  onOpenMonth={() => setScreen("month")} onAccount={() => setAccount(true)} />
              )}
              {screen === "month" && <MonthView today={today} selected={selected} setSelected={setSelected} onBudgets={() => setBudgetsOpen(true)} />}
              {screen === "insights" && <InsightsView today={today} />}
            </div>
          </main>
        </div>
      ) : (
        <>
          <div key={screen} className="tab-in">
            {screen === "add" && <AddScreen {...common} selected={selected} setSelected={setSelected} />}
            {screen === "month" && (
              <MonthScreen {...common} selected={selected} setSelected={setSelected} onAddToDay={() => setScreen("add")} />
            )}
            {screen === "insights" && <InsightsScreen {...common} ruleCount={ruleCount} />}
          </div>
          <BottomNav screen={screen} onChange={setScreen} />
        </>
      )}
      <Toast />
      <Tour userId={userId} screen={screen} setScreen={setScreen} />
      {budgetsOpen && <DesktopBudgets today={today} onClose={() => setBudgetsOpen(false)} />}
      {account && <AccountSheet email={email} onClose={() => setAccount(false)} onSignOut={onSignOut} />}
    </>
  );
}

function DesktopBudgets({ today, onClose }: { today: string; onClose: () => void }) {
  const { data, budgets, setBudgets, ready } = useMonthData(monthOf(today), today);
  if (!ready || !data) return null;
  return <BudgetsSheet budgets={budgets} spent={data.category_totals} onClose={onClose} onSaved={setBudgets} />;
}
