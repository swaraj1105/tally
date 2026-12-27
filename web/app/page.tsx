"use client";

import { useCallback, useEffect, useState } from "react";
import AddScreen from "@/components/AddScreen";
import AuthScreen from "@/components/AuthScreen";
import { api, getToken, setToken, setUnauthorizedHandler } from "@/lib/api";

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
  return <AddScreen email={user.email} onSignOut={() => { setToken(null); setUser(null); }} />;
}
