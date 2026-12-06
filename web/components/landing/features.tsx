import { PIXEL_COIN, PIXEL_EYE, PIXEL_POOL, PIXEL_RANGE, PixelObject } from "./pixel-object";
import { Reveal } from "./reveal";

const FEATURES = [
  { map: PIXEL_COIN, title: "Max loss before you sign", body: "Every trade shows the most you can lose. The program holds exactly that as collateral, so it can't be more." },
  { map: PIXEL_POOL, title: "One pool for every range", body: "A single pool quotes any range you pick, so you always get a price. There's no order book per bracket." },
  { map: PIXEL_EYE, title: "Settled by Pyth", body: "At the close, the program reads Pyth's price for that exact second. Winners can claim about a minute later." },
  { map: PIXEL_RANGE, title: "Any range, or one tap", body: "Use Higher, Lower, Calm or Wild for a quick view, or drag your own range on the market page." },
];

/** What's underneath: four facts, each with a pixel object that assembles as it scrolls in. */
export function Features() {
  return (
    <section className="mx-auto w-full max-w-[77.5rem] px-5 py-16 sm:px-8">
      <Reveal>
        <h2 className="max-w-[20ch] text-[clamp(1.75rem,3.2vw,2.5rem)] leading-[1.08] font-semibold tracking-[-0.04em]">How it&apos;s built</h2>
        <p className="mt-3 max-w-[52ch] text-base leading-relaxed text-ink-2">
          An Anchor program on Solana holds the pool, prices every trade and settles each market from Pyth.
        </p>
      </Reveal>
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <Reveal key={f.title} delay={i * 0.06} className="card flex flex-col p-5">
            <div className="grid h-24 place-items-center">
              <PixelObject map={f.map} className="h-20 w-20" />
            </div>
            <h3 className="mt-3 text-base font-semibold tracking-[-0.02em]">{f.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{f.body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
