"""
Generate test vectors for onchain/crates/dm-math from dm_reference.py.

    python3 reference/gen_vectors.py      (from the repo root)

Writes onchain/crates/dm-math/tests/data/vectors.csv. One row per case:
    name,arg1,arg2,...,expected
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import dm_reference as dm  # noqa: E402

OUT = os.path.join(ROOT, "onchain", "crates", "dm-math", "tests", "data", "vectors.csv")

rows = []


def add(name, args, expected):
    rows.append([name, *args, expected])


# primitives (not in dm_reference, compared to Python's math module)
for y in [0, 1e-6, 0.1, 0.5, 0.6931471805599453, 1, 2, 3.7, 5, 10, 20, 27.5, 39.9, 45]:
    add("exp_neg", [y], math.exp(-y))
# Inputs are exact in binary (Fp has 40 fractional bits), so only sqrt itself is tested.
for v in [0, 2.0**-20, 0.25, 1, 2, 3, 35.4375, 1e4, 9876540]:
    add("sqrt", [v], math.sqrt(v))
for t in [-7, -5.5, -3, -2.5, -2.4999, -1, -0.3, 0, 1e-6, 0.1, 0.5, 1, 1.7, 2, 2.4999,
          2.5, 2.7, 3, 3.5, 4, 4.5, 5, 5.9, 6, 8]:
    add("erf", [t], math.erf(t))

# shapes: (mu, sigma) pairs covering narrow, wide, and BTC-sized prices
shapes = [(140.0, 10.0), (145.0, 3.0), (140.0, 2.2568), (0.5, 0.05), (90000.0, 500.0)]
for mu, s in shapes:
    for dz in [-15, -8, -3, -1.5, -0.5, 0, 0.3, 1, 2.2, 4, 7, 13]:
        x = mu + dz * s
        add("pdf", [x, mu, s], dm.normal_pdf(x, mu, s))
        add("cdf", [x, mu, s], dm.normal_cdf(x, mu, s))

ks = [1.0, 100.0, 2500.0, 1e6]
sigmas = [0.05, 1.0, 2.2568, 10.0, 500.0]
for k in ks:
    for s in sigmas:
        add("lam", [k, s], dm.lam(k, s))
        add("peak", [s, k], dm.peak(s, k))

for k, b in [(100.0, 50.0), (1.0, 1.0), (1e4, 1e3), (2500.0, 100.0), (1e6, 1e6)]:
    add("min_sigma", [k, b], dm.min_sigma(k, b))

for (mu, s) in shapes:
    for k in [100.0, 1e4]:
        for dz in [-9, -2, -0.7, 0, 0.4, 1.3, 5]:
            x = mu + dz * s
            add("curve", [x, mu, s, k], dm.curve(x, mu, s, k))

# trades: (old, new, k)
trades = [
    ((140.0, 10.0), (145.0, 3.0), 100.0),
    ((140.0, 10.0), (130.0, 3.0), 100.0),
    ((140.0, 10.0), (140.0, 20.0), 100.0),
    ((140.0, 10.0), (160.0, 2.2568), 100.0),
    ((140.0, 10.0), (140.0, 10.0), 100.0),
    ((145.0, 3.0), (140.0, 10.0), 100.0),
    ((90000.0, 500.0), (91000.0, 200.0), 1e4),
    # small moves (f and g nearly cancel) and bimodal f - g
    ((140.0, 10.0), (140.5, 10.0), 100.0),
    ((140.0, 10.0), (140.0, 10.3), 100.0),
    ((140.0, 40.0), (140.2, 40.0), 100.0),
    ((140.0, 10.0), (140.0, 2.2568), 100.0),
    ((140.0, 10.0), (140.0, 4.0), 100.0),
    ((140.0, 2.2568), (141.0, 2.2568), 100.0),
    ((140.0, 10.0), (100.0, 2.2568), 100.0),
]
for old, new, k in trades:
    lo = min(old[0], new[0]) - 6 * max(old[1], new[1])
    hi = max(old[0], new[0]) + 6 * max(old[1], new[1])
    for i in range(13):
        x = lo + (hi - lo) * i / 12
        add("payout", [x, *old, *new, k], dm.payout(x, old, new, k))
    add("collateral", [*old, *new, k], dm.collateral(old, new, k))
    add("max_profit", [*old, *new, k], dm.max_profit(old, new, k))

for lo, hi, k, b in [(142.0, 148.0, 100.0, 50.0), (141.0, 141.01, 100.0, 50.0),
                     (100.0, 200.0, 100.0, 50.0), (89000.0, 91000.0, 1e4, 1e3)]:
    mu, s = dm.range_to_curve(lo, hi, k, b)
    add("range_mu", [lo, hi, k, b], mu)
    add("range_sigma", [lo, hi, k, b], s)

for lo, hi, mu, s in [(142, 148, 140, 10), (100, 180, 140, 10), (139.99, 140.01, 140, 10),
                      (60, 70, 140, 10), (89000, 91000, 90000, 500)]:
    add("range_probability", [lo, hi, mu, s], dm.range_probability(lo, hi, mu, s))

with open(OUT, "w") as f:
    for r in rows:
        f.write(",".join(r[:1] + [repr(float(v)) for v in r[1:]]) + "\n")
print(f"wrote {len(rows)} vectors to {os.path.relpath(OUT, ROOT)}")
