"use client";

export type Screen = "add" | "month" | "insights";

export const TABS: { id: Screen; label: string; icon: React.ReactNode }[] = [
  { id: "add", label: "Add", icon: <path d="M12 5v14M5 12h14" /> },
  { id: "month", label: "Month", icon: <><rect x="3" y="4" width="18" height="17" rx="4" /><path d="M3 9h18M8 2v4M16 2v4" /></> },
  { id: "insights", label: "Insights", icon: <path d="M4 19h16M7 15v-4M12 15V7M17 15v-6" /> },
];

export default function BottomNav({ screen, onChange }: { screen: Screen; onChange: (s: Screen) => void }) {
  return (
    <nav aria-label="Screens" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card">
      <div className="mx-auto flex max-w-[430px] items-center justify-around px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2">
        {TABS.map((t) => {
          const on = screen === t.id;
          return (
            <button key={t.id} data-tour={`tab-${t.id}`} type="button" onClick={() => onChange(t.id)} aria-current={on ? "page" : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-2xl px-5 py-1.5 transition-colors ${on ? "bg-muted-bg text-accent" : "text-muted"}`}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>{t.icon}</svg>
              <span className="text-[10.5px] font-semibold">{t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
