# Pick Any Range: a distribution market on Solana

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
│   │   ├── range_market/    the market: create_market, trade (settle, claim: Dec 5)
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

## Commands

Run from the repo root.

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
| create_market | ~25k |
| trade (named shapes + 40 random) | median ~103k, worst ~156k |

Every trade fits the **200k default** per-instruction limit; the harness fails if
one doesn't. `trade` is dominated by `collateral`, which computes a *guaranteed*
upper bound on the trader's worst-case loss (overcharge typically < 0.01%):

- binary fixed point (Q40), so rescaling is a shift, not a ~1,000 CU division
- `exp` from a 64-entry table + degree-5 polynomial (~500 CU)
- grids evaluated by walking outward from each curve's mean: 2 multiplies per point
- a curvature bound per cell, then branch-and-bound refinement of at most 6 cells

Every trade writes the market account, so one market takes ~75+ trades per block
under the 12M CU per-account limit.
