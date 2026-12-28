"use client";

import { useCallback, useEffect, useState } from "react";
import AccountSheet from "@/components/AccountSheet";
import AddScreen from "@/components/AddScreen";
import AuthScreen from "@/components/AuthScreen";
import BottomNav, { type Screen } from "@/components/BottomNav";
import InsightsScreen from "@/components/InsightsScreen";
import MonthScreen from "@/components/MonthScreen";
import { api, setUnauthorizedHandler } from "@/lib/api";
import { CategoriesProvider } from "@/lib/categories";
import { isoDay } from "@/lib/format";
import { isOffline, rememberedUser, rememberUser } from "@/lib/offline";

export default function Home() {
  const [user, setUser] = useState<{ email: string } | null | undefined>(undefined);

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

  useEffect(() => {
    setUnauthorizedHandler(() => { rememberUser(null); setUser(null); });
    load();
  }, [load]);

  if (user === undefined) return <main className="min-h-dvh" aria-busy="true" />;
  if (user === null) return <AuthScreen onDone={load} />;
  return <Shell email={user.email} onSignOut={async () => { await api.logout().catch(() => {}); rememberUser(null); setUser(null); }} />;
}

function Shell({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [today] = useState(() => isoDay(new Date()));
  const [selected, setSelected] = useState(today);
  const [screen, setScreen] = useState<Screen>("add");
  const [account, setAccount] = useState(false);
  const [ruleCount, setRuleCount] = useState<number | null>(null);
  const initials = email.slice(0, 2).toUpperCase();

  // Refreshed whenever the account sheet closes, since that is where rules are removed.
  useEffect(() => {
    if (!account) api.rules().then((r) => setRuleCount(r.length)).catch(() => setRuleCount(null));
  }, [account, screen]);

  const common = { today, initials, onAccount: () => setAccount(true) };
  return (
    <CategoriesProvider>
      {screen === "add" && <AddScreen {...common} email={email} selected={selected} setSelected={setSelected} />}
      {screen === "month" && (
        <MonthScreen {...common} selected={selected} setSelected={setSelected} onAddToDay={() => setScreen("add")} />
      )}
      {screen === "insights" && <InsightsScreen {...common} ruleCount={ruleCount} />}
      <BottomNav screen={screen} onChange={setScreen} />
      {account && <AccountSheet email={email} onClose={() => setAccount(false)} onSignOut={onSignOut} />}
    </CategoriesProvider>
  );
}
