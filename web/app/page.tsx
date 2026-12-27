"use client";

import { useCallback, useEffect, useState } from "react";
import AccountSheet from "@/components/AccountSheet";
import AddScreen from "@/components/AddScreen";
import AuthScreen from "@/components/AuthScreen";
import BottomNav, { type Screen } from "@/components/BottomNav";
import InsightsScreen from "@/components/InsightsScreen";
import MonthScreen from "@/components/MonthScreen";
import { api, getToken, setToken, setUnauthorizedHandler } from "@/lib/api";
import { isoDay } from "@/lib/format";

export default function Home() {
  const [user, setUser] = useState<{ email: string } | null | undefined>(undefined);

  const load = useCallback(async () => {
    if (!getToken()) { setUser(null); return; }
    try { setUser(await api.me()); } catch { setUser(null); }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    load();
  }, [load]);

  if (user === undefined) return <main className="min-h-dvh" aria-busy="true" />;
  if (user === null) return <AuthScreen onDone={load} />;
  return <Shell email={user.email} onSignOut={() => { setToken(null); setUser(null); }} />;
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
    <>
      {screen === "add" && <AddScreen {...common} selected={selected} setSelected={setSelected} />}
      {screen === "month" && (
        <MonthScreen {...common} selected={selected} setSelected={setSelected} onAddToDay={() => setScreen("add")} />
      )}
      {screen === "insights" && <InsightsScreen {...common} ruleCount={ruleCount} />}
      <BottomNav screen={screen} onChange={setScreen} />
      {account && <AccountSheet email={email} onClose={() => setAccount(false)} onSignOut={onSignOut} />}
    </>
  );
}
