/** Grey blocks where a month is about to appear, the first time it is opened. */
export default function Loading() {
  const box = "rounded-2xl bg-muted-bg motion-safe:animate-pulse";
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <div className={`${box} h-10 w-36`} />
      <div className={`${box} h-64`} />
      <div className={`${box} h-28`} />
    </div>
  );
}
