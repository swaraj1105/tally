/** Grey boxes in the shape of the Add screen, shown to a returning user while the sign-in check runs. */
export default function Skeleton({ slow }: { slow: boolean }) {
  const box = "rounded-xl bg-muted-bg motion-safe:animate-pulse";
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[236px_minmax(0,1fr)]" aria-busy="true">
      <aside className="hidden space-y-3 border-r border-line bg-rail p-4 lg:block" aria-hidden>
        <div className={`${box} mb-6 h-7 w-24`} />
        {[0, 1, 2].map((i) => <div key={i} className={`${box} h-9`} />)}
      </aside>
      <div className="mx-auto w-full max-w-[430px] px-5 pt-4 lg:max-w-[720px] lg:pt-10">
        <div aria-hidden>
          <div className="flex items-center justify-between lg:hidden">
            <div className={`${box} h-6 w-28`} />
            <div className="flex gap-2">
              <div className={`${box} h-9 w-9 !rounded-full`} />
              <div className={`${box} h-9 w-9 !rounded-full`} />
            </div>
          </div>
          <div className="mt-5 grid grid-cols-7 gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} className={`${box} h-11`} />)}
          </div>
          <div className={`${box} mt-6 h-11 w-32`} />
          <div className={`${box} mt-2 h-4 w-44`} />
          <div className={`${box} mt-5 h-[54px]`} />
          <div className={`${box} mt-8 h-4 w-36`} />
          <div className={`${box} mt-3 h-[52px]`} />
          <div className={`${box} mt-2 h-[52px]`} />
        </div>
        <p role="status" className="mt-4 min-h-[20px] text-center text-[13px] text-muted">
          {slow ? "Still loading. The server may be waking up." : ""}
        </p>
      </div>
    </main>
  );
}
