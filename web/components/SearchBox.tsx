"use client";

export default function SearchBox({ value, onChange, className = "" }: {
  value: string; onChange: (v: string) => void; className?: string;
}) {
  return (
    <div role="search" className={`flex items-center gap-2 border border-line bg-card px-3 focus-within:border-accent ${className}`}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="shrink-0 text-muted" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      {/* 16px on phones, or iOS zooms the page when the box is focused. */}
      <input id="search" type="text" inputMode="search" enterKeyHint="search" value={value} maxLength={100}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") onChange(""); }}
        placeholder="Search all entries" aria-label="Search all entries" autoComplete="off" autoCapitalize="none"
        className="min-w-0 flex-1 bg-transparent py-2 text-[16px] outline-none placeholder:text-muted lg:text-[13px]" />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear search" className="flex h-8 w-8 shrink-0 items-center justify-center text-[18px] leading-none text-muted">×</button>
      )}
    </div>
  );
}
