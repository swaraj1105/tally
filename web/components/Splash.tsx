import { useEffect, useState } from "react";
import { rememberedUser } from "@/lib/offline";
import Skeleton from "./Skeleton";

/** Shown while the sign-in check is running, so a slow server does not look like a blank page. */
export default function Splash() {
  const [slow, setSlow] = useState(false);
  const [returning, setReturning] = useState(false);
  useEffect(() => {
    setReturning(Boolean(rememberedUser()));
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);

  if (returning) return <Skeleton slow={slow} />;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center" aria-busy="true">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent text-[15px] font-bold text-accent-ink">T</span>
        <span className="text-[19px] font-bold tracking-tight">Tally</span>
      </div>
      <div className="flex gap-1.5" aria-hidden>
        {[0, 1, 2, 3, 4].map((t) => (
          <span key={t} className="h-4 w-4 motion-safe:animate-pulse"
            style={{ background: `var(--h${t})`, borderRadius: "var(--radius-cell)", animationDelay: `${t * 150}ms` }} />
        ))}
      </div>
      <p role="status" className="min-h-[20px] text-[13px] text-muted">
        {slow ? "Still loading. The server may be waking up." : ""}
      </p>
    </main>
  );
}
