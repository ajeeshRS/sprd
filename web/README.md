# web

The sprd. app: a Next.js 16 front end that reads markets straight from the `range_market`
program on Solana devnet and builds every transaction in the browser.

## Pages

| Route | What it does |
|---|---|
| `/` | Landing: a live market, the four trades, Blinks, liquidity, comparison |
| `/markets` | Every live and closed market, grouped by close time |
| `/m/[id]` | One market: the crowd's curve, one-tap trades, a custom range ticket, trades, claims, share |
| `/hedge` | Hedge a Phoenix perp (read-only from Phoenix's public API) with a curve |
| `/back` | Open and back a market; withdraw your share after settlement |
| `/forecasts` | Every curve as a public forecast, scored against outcomes |
| `/portfolio` | Your positions and claims |
| `/start` | Onboarding: wallet, test USDC, first trade |

## API routes

| Route | What it does |
|---|---|
| `/api/prices` | Live Pyth prices via Hermes, key kept on the server |
| `/api/faucet` | Test USDC (and a little SOL) for a devnet wallet |
| `/api/phoenix/[wallet]` | A wallet's open Phoenix perp positions, normalised |
| `/actions.json`, `/api/actions/m/[id]` | Every market as a Solana Action (Blink) |
| `/opengraph-image` | The link-preview card |

## Develop

```bash
cp .env.example .env.local   # then fill in
npm install
npm run dev
```

Checks (the same ones CI runs):

```bash
npx tsc --noEmit
npm run lint
```

## Layout

```
app/          routes (pages, API routes, Actions)
components/   UI: landing/, market/, feed/, hedge/, back/, forecast/, ui/
lib/          client maths (lib/dm.ts mirrors the program), hedge search, chain I/O (lib/chain/)
```

The client maths in `lib/dm.ts` mirrors the on-chain fixed-point maths in
`onchain/crates/dm-math`, so quotes match what the program charges.
