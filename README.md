<div align="center">

<img src="docs/hero.png" alt="sprd. · Distribution markets on Solana" width="100%" />

# sprd. (Spread)

**Distribution markets on Solana**

[![ci](https://github.com/ajeeshRS/sprd/actions/workflows/ci.yml/badge.svg)](https://github.com/ajeeshRS/sprd/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-774cff.svg)](LICENSE)
![Solana devnet](https://img.shields.io/badge/Solana-devnet-774cff.svg)
![Anchor 1.2.2](https://img.shields.io/badge/Anchor-1.2.2-774cff.svg)

[Live app](https://sprd-flax.vercel.app) · [Devnet proof](#proven-on-devnet) · [Architecture](#architecture) · [Quick start](#quick-start)

</div>

**Trade which way a price goes and how much it moves, on one curve.** Every market
is one question ("Where will SOL be at 5:45 PM?") and one live forecast curve: the
crowd's best guess and how sure it is. One pool prices every possible range, your max
loss is set before you sign, and it settles on Pyth.

Based on Paradigm's [Distribution Markets](https://www.paradigm.xyz/2024/12/distribution-markets) (Dec 2024).

## The 10-second version

A bracket market (Polymarket, Kalshi) splits one question into many yes/no
contracts, each with its own thin liquidity. Spread keeps one curve. You trade by
moving it:

| Your view | You do | What it costs and pays (BTC hourly, live devnet market) |
|---|---|---|
| Ends higher than the crowd thinks | **Higher**: shift the curve right | pay $118.82, up to $237.63 back |
| Ends lower | **Lower**: shift it left | pay $118.82, up to $237.63 back |
| Barely moves | **Calm**: make it narrow and tall | pay $124.81, up to $241.21 back |
| Big move, either way | **Wild**: make it wide | pay $83.77, up to $174.51 back |
| Exactly "between $46,500 and $46,800" | **Custom range**: drag two handles | priced live as you drag |

What you pay is posted as collateral and is your **maximum loss, shown before you
sign**. No leverage, no margin calls, no liquidations. At the close you're paid by how
close the real price lands to your curve.

## Why a distribution market

- **You can trade volatility.** Calm and Wild are views on *how much* a price moves,
  not which way. A yes/no market can't express them.
- **One pool covers every range.** No fragmented brackets: the same liquidity prices
  $46,500–$46,800 and "above $47,000".
- **Accuracy pays.** The closer the outcome lands to your curve's peak, the more you get.
- **The forecast is public.** Every market's curve is an on-chain, trader-priced
  forecast of price and volatility that any program can read.

## Proven on devnet

Program [`gEgEM3qtxqLHeMXhDwF1ZRGn64gEDG4na2c3mwX4wHr`](https://explorer.solana.com/address/gEgEM3qtxqLHeMXhDwF1ZRGn64gEDG4na2c3mwX4wHr?cluster=devnet)
on devnet; collateral is test USDC (mint
[`9ar2Bz…NSL`](https://explorer.solana.com/address/9ar2BzPHDGFP9kXMXgxraa1BWGcYH3vqD3frqPczgNSL?cluster=devnet)).
One full market lifecycle with a real Pyth price and no API key
(`npm --prefix keeper run smoke`, run 2026-12-07):

| Step | What happened | Transaction |
|---|---|---|
| `create_market` | SOL market, crowd curve N($61.90, $0.25), $852.80 of backing, closing in 45s | [`2itoRr71…`](https://explorer.solana.com/tx/2itoRr71KW7mjc4hsEC3Rb1fEU2oD7VHvV6pHU7FnpvBDFLeinnAnB8y4srH4Gdr6oLUv6NJYd7aV2eAfz1UaEvR?cluster=devnet) |
| `trade` | Curve moved to N($61.97, $0.12): "a bit higher, and calm". $240.23 posted as max loss | [`2XAHnJuX…`](https://explorer.solana.com/tx/2XAHnJuXQ5fLH6PSe2AKiRaDpAtBqM8MpZ1ZuxdKpMB4bwHQ6YAqdE3Tf6Q1HDhYbrPVRevPdCWF1ymWMaBuTFKf?cluster=devnet) |
| `settle` | Pyth's canonical SOL push-feed account published 12s after the close: settled at $61.9685 | [`41LhP7Fr…`](https://explorer.solana.com/tx/41LhP7Fr5Rv6UBauvTkZcg58BiJKqmsoWVUMvNxNc46D1sfJ5i5d4qt9xA8DJwXS1MbeFo8H4FBUPcpKs4cEd4CD?cluster=devnet) |
| `claim` | The trader is paid collateral + g(x*) − f(x*); the position account closes | [`4TxhvvP2…`](https://explorer.solana.com/tx/4TxhvvP2Qp7fQa5K71WgDwx7A7inAbyo2p9dqm4cmFNABy8aWnQRVjSJxkyLNA1SHrndaSFFcTdMYwx6YsVT36ke?cluster=devnet) |
| `withdraw_backing` | The creator takes back the rest of the vault | [`56vhc1En…`](https://explorer.solana.com/tx/56vhc1EnfzLg2AgheA8td8EYToK5hq2gc7G5yeJMTo36Hr1MxmxzSArGLNCetJkFUvJbMwaqD2Xh6jtJF2nRWZU5?cluster=devnet) |

In this run the creator and trader are the same wallet, so the totals net to zero
minus one base unit of rounding (every payout rounds down, so the vault always
covers everyone). The live app runs the same lifecycle continuously: the keeper
opens 15-minute and hourly markets and settles each one within about a minute of
its close.

## One curve, many uses

The core is trading the curve. Everything else is built on the same curve, with no
extra contracts:

| | |
|---|---|
| **Markets** | Live 15-minute and hourly markets on SOL, BTC, ETH, BNB, XRP, DOGE, HYPE and PYTH (plus TSLA and QQQ in US hours), opened and settled by a keeper. |
| **Market page** | The crowd's curve with its expected move and implied volatility, one-tap Higher / Lower / Calm / Wild, a custom range ticket, the trade tape and claims. |
| **Portfolio** | Open positions valued at the live Pyth price, and one-tap claims once a market settles. |
| **Get started** | Connect, get test USDC from the faucet, pick a market, make a first trade. |
| **Hedge a perp** | Paste a wallet: it reads open Phoenix perp positions (read-only, public API) and finds the Spread trade that pays where each position loses at the close. |
| **Back a market** | Open and back a market on any asset: set the close, the starting forecast and the backing, see your maximum loss up front, withdraw your share after settlement. |
| **Forecasts** | Every market's curve as a public forecast: expected move and annualised volatility per asset, how past forecasts compared with the actual closes, and how to read one straight from its account. |
| **Blinks** | Every market is a Solana Action: `https://<site>/m/<market>` unfurls (via `/actions.json`) as a card with Higher / Lower / Calm / Wild priced live. |

## Hedge a Phoenix perp

A perp's profit at the close is a straight line in the price. A Spread trade can pay
exactly where that line goes negative. For each Phoenix position, the hedge page
searches for the curve that makes the combined result swing least (weighted by the
crowd's own odds), shows perp alone vs hedged on one chart, and places it in one tap.

Honest numbers on today's devnet pools (~$850 deep):

| Position (5x long) | Hedge costs | Result at the close |
|---|---|---|
| $2,000 SOL | ~$12 | ~41% steadier |
| $10,000–$30,000 BTC | ~$48–$119 | ~38–40% steadier |
| $935,000 BTC | ~$354 | ~4% steadier: too big for this pool, and the page says so |

It covers where the price **closes**, not a wick before then, and it never touches the
perp: the hedge is a separate trade. Pool depth sets how big a position a market can
hedge (see below).

## Liquidity

The mechanism works at any depth; pool size is a parameter set when a market is
created. Liquidity comes from backers who earn the trading spread with a **capped,
known maximum loss**: a market's backing `b` is the most its creator can lose, fixed
up front. `create_market` is permissionless, so a fund, market maker or DAO can open
and back a deep market for the asset it cares about. And because one pool covers every
range, each dollar of backing goes further than in bracket markets.

On devnet the keeper backs every market with test USDC (~$850 each).

## Architecture

```mermaid
flowchart LR
    U[Trader's wallet] -->|trade, claim| P
    W[Web app<br/>Next.js] -->|reads markets, builds txs| P
    W -->|live prices| H[Pyth Hermes]
    W -->|read-only positions| PX[Phoenix API]
    K[Keeper<br/>Railway worker] -->|create_market, settle, withdraw_backing| P
    K -->|price at the close| PY[Pyth price feeds]
    P[range_market program<br/>Anchor, Solana devnet] -->|settle reads| PY
    B[Blink clients<br/>X, wallets] -->|/api/actions| W
```

- **`onchain/`**: the `range_market` Anchor program and `dm-math`, the fixed-point (Q40) maths it
  runs on, tested against a Python reference (`reference/`) with generated vectors, plus a LiteSVM
  harness that measures compute per instruction.
- **`keeper/`**: a long-running worker (deployed on Railway) that opens 15-minute and hourly
  markets, settles every expired market from Pyth, and withdraws its own backing.
- **`web/`**: the app. It reads market accounts directly and builds every transaction in the
  browser; server routes only proxy prices (keeping the Pyth key private), run the test-USDC
  faucet, read Phoenix positions and serve Blinks.

## Quick start

Requirements: Node 24, Rust (stable), and for program builds Anchor CLI 1.2.2 and Solana CLI 3.x.

From the repo root:

```bash
# Run the app against the deployed devnet program
cp web/.env.example web/.env.local      # fill in, see comments
npm --prefix web install
npm --prefix web run dev                # http://localhost:3000

# Run the keeper (opens and settles markets)
cp keeper/.env.example keeper/.env      # fill in
npm --prefix keeper install
npm --prefix keeper run rounds

# Test the maths
python3 reference/dm_reference.py
make -C onchain math
```

CI runs the maths tests, the web typecheck and lint, and the keeper typecheck on every push.

## Layout

```
.
├── .github/workflows/ci.yml  CI: maths tests, web typecheck + lint, keeper typecheck
├── docs/                    README images
├── onchain/                 Rust: Anchor workspace
│   ├── Anchor.toml          program IDs, cluster (devnet)
│   ├── Cargo.toml           workspace root
│   ├── Makefile             build / test / CU report entry points
│   ├── crates/
│   │   └── dm-math/         fixed-point market math (Q40 binary), no floats, no deps
│   ├── programs/
│   │   ├── range_market/    the market: create_market, trade, settle, claim, withdraw_backing
│   │   └── math_bench/      benchmark-only program, never deployed
│   └── harness/             LiteSVM end-to-end tests + cu-report.md
├── reference/               Python ground truth for the math
│   ├── dm_reference.py      the model + self-checks
│   └── gen_vectors.py       writes test vectors for dm-math
├── keeper/                  opens and settles rolling devnet markets (npm run rounds)
├── deployments/devnet.json  program id, collateral mint, Pyth feed ids
└── web/                     Next.js app: markets, market page, hedge, portfolio, onboarding
```

Each part builds on its own. Rust never reaches into `web/`, and the only link
between `reference/` and `onchain/` is the generated vectors file
(`onchain/crates/dm-math/tests/data/vectors.csv`), which is committed.

## How a market works on-chain

1. `create_market`: anyone funds a pool with `b` tokens and sets the starting curve and expiry.
2. `trade`: move the curve to (mu, sigma), post collateral = guaranteed max loss.
3. `settle` (permissionless, after expiry), with either price source:
   - **Keyless (default):** Pyth's own push-feed account for the market's feed,
     which Pyth refreshes on-chain (~every 30s for SOL, ~65s for BTC on devnet).
     Settles on a price published within 90s after expiry; the account must be the
     canonical one derived from the feed id, so nobody can substitute an update.
     If nobody settles in that window, its price (still after expiry) is accepted
     after 1 hour, so funds never lock.
   - **Exact (needs a Hermes API key):** post the Pyth update for the expiry second
     and settle in the same transaction. Only the unique update with
     `prev_publish_time < expiry <= publish_time` is accepted, so the settler cannot
     pick a price (fallback: any update within 60s of expiry, after 10 min).
4. `claim`: each trader receives collateral + g(x*) - f(x*); the position closes and
   its rent returns to the trader. Several claims can share one transaction.
5. `withdraw_backing`: the creator receives backing + f_first(x*) - f_last(x*).
   Payouts telescope, every side rounds down, so the vault always covers everyone
   (tested at 10 settlement prices; leftover dust is a few base units).

## Commands

Requires Anchor CLI 1.2.2 (`avm install 1.2.2 && avm use 1.2.2`, pinned in
`onchain/Anchor.toml`) and Solana CLI 3.x. Run from the repo root.

```bash
# Python reference self-checks
python3 reference/dm_reference.py

# Regenerate Rust test vectors after changing the reference
python3 reference/gen_vectors.py

# Rust math tests
make -C onchain math

# Build programs for SBF, run end-to-end tests in LiteSVM, write onchain/harness/cu-report.md
make -C onchain cu

# Deployable build + IDL (onchain/target/idl, onchain/target/types)
make -C onchain build

# Front end (web/.env.local: NEXT_PUBLIC_RPC_URL, PYTH_API_KEY optional, FAUCET_KEYPAIR for the test-USDC faucet)
npm --prefix web run dev

# Keeper: open and settle rolling markets (keeper/.env: RPC_URL, KEYPAIR, PYTH_API_KEY optional)
npm --prefix keeper run rounds

# One full market lifecycle on devnet (create, trade, settle, claim, withdraw)
npm --prefix keeper run smoke
```

## Compute budget

Measured in LiteSVM on the real SBF build (`make -C onchain cu`, full table in
`onchain/harness/cu-report.md`):

| instruction | CU |
|---|---:|
| create_market | ~24k |
| trade (named shapes + 40 random) | median ~106k, worst ~157k |
| settle (keyless push feed / exact update) | ~6k / ~5k |
| claim | ~21k |
| withdraw_backing | ~22k |

Every trade fits the **200k default** per-instruction limit; the harness fails if
one doesn't. `trade` is dominated by `collateral`, which computes a *guaranteed*
upper bound on the trader's worst-case loss (overcharge typically < 0.01%):

- binary fixed point (Q40), so rescaling is a shift, not a ~1,000 CU division
- `exp` from a 64-entry table + degree-5 polynomial (~500 CU)
- grids evaluated by walking outward from each curve's mean: 2 multiplies per point
- a curvature bound per cell, then branch-and-bound refinement of at most 6 cells

Every trade writes the market account, so one market takes ~75+ trades per block
under the 12M CU per-account limit.

## License

[MIT](LICENSE)
