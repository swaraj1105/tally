import { inr } from "@/lib/format";
import type { Pending } from "@/lib/logger";

/** Faded rows for notes not saved yet, newest first, where the saved rows will appear. */
export default function PendingRows({ items, className, style }: { items: Pending[]; className: string; style?: React.CSSProperties }) {
  return [...items].reverse().flatMap((p) => (p.parsed.length ? [...p.parsed].reverse() : [null]).map((read, i) => (
    <li key={`${p.id}-${i}`} data-flip={`${p.id}-${i}`} style={style} className={`row-pending flex items-center justify-between gap-2 ${className}`}>
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[14px] font-semibold">{read ? read.merchant : p.label}</span>
        {read && <span className="shrink-0 rounded-full bg-muted-bg px-2 py-0.5 text-[12px] font-semibold text-muted">{read.category}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {p.waiting ? <span className="text-[12px] text-muted">Waiting to sync</span> : <span className="sr-only">Saving</span>}
        {read && <span className="tnum text-[14px] font-bold">{inr(read.amount)}</span>}
      </span>
    </li>
  )));
}
