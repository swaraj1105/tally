"use client";

import { useSyncExternalStore } from "react";

import { THEME_KEY as KEY } from "./theme-script";

const EVENT = "tally:theme";
const DARK = "(prefers-color-scheme: dark)";
// The browser's own bar colour around the app, matching --bg on a phone.
const BAR = { light: "#faf8f4", dark: "#141413" };

const systemDark = () => window.matchMedia(DARK).matches;
const isDark = () => (document.documentElement.dataset.theme ?? (systemDark() ? "dark" : "light")) === "dark";

export function paintBar() {
  const chosen = document.documentElement.dataset.theme as "light" | "dark" | undefined;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    m.content = BAR[chosen ?? (m.media.includes("dark") ? "dark" : "light")];
  });
}

export function toggleTheme() {
  const next = isDark() ? "light" : "dark";
  // Choosing what the system already shows goes back to following the system.
  const follow = next === (systemDark() ? "dark" : "light");
  if (follow) delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
  try { if (follow) localStorage.removeItem(KEY); else localStorage.setItem(KEY, next); } catch {}
  paintBar();
  window.dispatchEvent(new Event(EVENT));
}

export function useDarkTheme() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(DARK);
      media.addEventListener("change", onChange);
      window.addEventListener(EVENT, onChange);
      paintBar();
      return () => { media.removeEventListener("change", onChange); window.removeEventListener(EVENT, onChange); };
    },
    isDark,
    () => false,
  );
}
