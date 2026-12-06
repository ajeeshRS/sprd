/** Same footprint as MarketView, so nothing shifts when the market streams in. */
export function MarketSkeleton() {
  const block = "animate-pulse rounded-card bg-sunken motion-reduce:animate-none";
  return (
    <div className="mx-auto w-full max-w-[77.5rem] px-5 pt-6 pb-20 sm:px-8" aria-busy aria-label="Loading market">
      <div className="h-5 w-20 rounded-full bg-sunken" />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="h-3 w-56 rounded-full bg-sunken" />
          <div className="mt-4 h-[clamp(2.25rem,5vw,3.75rem)] w-[min(32.5rem,80vw)] rounded-2xl bg-sunken" />
        </div>
        <div className="h-14 w-60 rounded-2xl bg-sunken" />
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_23.75rem]">
        <div>
          <div className="mb-3 h-10" />
          <div className={`${block} h-[23.75rem]`} />
        </div>
        <div className={`${block} h-[35rem]`} />
      </div>
    </div>
  );
}
