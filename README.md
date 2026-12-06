# sprd. (Spread): distribution markets on Solana

Spread turns every price into one
live forecast curve: a distribution market, settled by Pyth.

Drag two handles to pick any price range. One Gaussian curve and one pool price
every possible range: no fixed brackets, no fragmented liquidity.
Based on Paradigm's "Distribution Markets" (Dec 2024).

## Layout

```
.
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
└── web/                     Next.js front end (range picker, market page)
```

Each part builds on its own. Rust never reaches into `web/`, and the only link
between `reference/` and `onchain/` is the generated vectors file
(`onchain/crates/dm-math/tests/data/vectors.csv`), which is committed.

## Market lifecycle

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

# Front end
npm --prefix web run dev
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
