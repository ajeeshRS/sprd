"""
Distribution market reference model (Gaussian positions).
Based on Paradigm's "Distribution Markets" (Dave White, Dec 2024).

This file is the ground truth for the on-chain Rust math.
Every Rust fixed-point function should match these outputs within a tolerance.

Model
-----
- A market holds a curve f(x) = lam * N(x; mu, sigma), scaled so its L2 norm equals k.
- A trader moves the market from f (old curve) to g (new curve).
- At settlement with outcome x*, the trader receives g(x*) - f(x*)  (can be negative).
- Trader posts collateral = max_x (f(x) - g(x)), the worst-case loss. Fully backed.
- The pool holds cash b. Solvency requires every curve's peak <= b,
  which gives a minimum width: sigma >= k^2 / (b^2 * sqrt(pi)).
"""

import math

SQRT_PI = math.sqrt(math.pi)
SQRT_2PI = math.sqrt(2 * math.pi)


# ---------- core math (port these to Rust) ----------

def normal_pdf(x, mu, sigma):
    z = (x - mu) / sigma
    return math.exp(-0.5 * z * z) / (sigma * SQRT_2PI)


def normal_cdf(x, mu, sigma):
    return 0.5 * (1.0 + math.erf((x - mu) / (sigma * math.sqrt(2.0))))


def lam(k, sigma):
    """Scale so that ||lam * N(mu, sigma)||_2 = k.  ||N||_2 = 1 / sqrt(2 sigma sqrt(pi))."""
    return k * math.sqrt(2.0 * sigma * SQRT_PI)


def curve(x, mu, sigma, k):
    return lam(k, sigma) * normal_pdf(x, mu, sigma)


def peak(sigma, k):
    """Max height of the scaled curve (at x = mu)."""
    return lam(k, sigma) / (sigma * SQRT_2PI)


def min_sigma(k, b):
    """Smallest width allowed so the curve's peak never exceeds pool backing b."""
    return k * k / (b * b * SQRT_PI)


# ---------- trades ----------

def payout(x_star, old, new, k):
    """Trader payout at outcome x_star for moving the market from old=(mu,sigma) to new=(mu,sigma)."""
    return curve(x_star, *new, k) - curve(x_star, *old, k)


def _diff(x, old, new, k):
    return curve(x, *old, k) - curve(x, *new, k)  # f - g (loss side)


def collateral(old, new, k, lo=None, hi=None, steps=4000):
    """
    Worst-case loss = max_x (f(x) - g(x)).
    Coarse grid then golden-section refinement around the best grid point.
    On-chain you would use the same coarse-then-refine idea with fewer steps,
    or a closed form for the Gaussian-vs-Gaussian case.
    """
    (m1, s1), (m2, s2) = old, new
    span = 8 * max(s1, s2)
    lo = min(m1, m2) - span if lo is None else lo
    hi = max(m1, m2) + span if hi is None else hi
    best_x, best_v = lo, -1e300
    step = (hi - lo) / steps
    for i in range(steps + 1):
        x = lo + i * step
        v = _diff(x, old, new, k)
        if v > best_v:
            best_x, best_v = x, v
    # refine
    a, c = best_x - step, best_x + step
    gr = (math.sqrt(5) - 1) / 2
    for _ in range(60):
        x1 = c - gr * (c - a)
        x2 = a + gr * (c - a)
        if _diff(x1, old, new, k) > _diff(x2, old, new, k):
            c = x2
        else:
            a = x1
    xm = (a + c) / 2
    return max(0.0, _diff(xm, old, new, k))


def max_profit(old, new, k):
    """Best case = max_x (g(x) - f(x))."""
    return collateral(new, old, k)


# ---------- range picker -> curve ----------

def range_to_curve(lo, hi, k, b):
    """
    UX helper: the user drags two handles [lo, hi].
    We translate that into a curve centred on the range, with the range
    covering +/- 1 sigma, clamped to the solvency minimum width.

    NOTE: this is NOT a '$1 if inside the range' ticket. The payout is the smooth
    curve difference: highest inside the range, possibly negative far outside,
    and never worse than the posted collateral.
    """
    mu = (lo + hi) / 2
    sigma = max((hi - lo) / 2, min_sigma(k, b))
    return mu, sigma


def range_probability(lo, hi, mu, sigma):
    """Market-implied probability that the outcome lands in [lo, hi] (for display)."""
    return normal_cdf(hi, mu, sigma) - normal_cdf(lo, mu, sigma)


# ---------- self-checks ----------

def _checks():
    k, b = 100.0, 50.0
    market = (140.0, 10.0)
    s_min = min_sigma(k, b)

    # 1. L2 norm of the scaled curve equals k (numerical integral)
    mu, s = market
    n, lo, hi = 20000, mu - 12 * s, mu + 12 * s
    dx = (hi - lo) / n
    l2 = math.sqrt(sum(curve(lo + i * dx, mu, s, k) ** 2 for i in range(n)) * dx)
    assert abs(l2 - k) < 1e-3, l2

    # 2. Peak at min width equals backing b
    assert abs(peak(s_min, k) - b) < 1e-9

    # 3. No-op trade: zero payout, zero collateral
    assert abs(payout(150.0, market, market, k)) < 1e-12
    assert collateral(market, market, k) < 1e-12

    # 4. Collateral always covers the realised loss (sweep many outcomes and trades)
    worst_gap = 0.0
    for new in [(145.0, 5.0), (130.0, 3.0), (140.0, 20.0), (160.0, max(2.0, s_min))]:
        c = collateral(market, new, k)
        for i in range(2001):
            x = 80 + i * 0.06
            loss = -payout(x, market, new, k)
            worst_gap = max(worst_gap, loss - c)
    assert worst_gap < 1e-6, worst_gap

    # 5. Range picker respects the solvency floor
    m, s = range_to_curve(141.0, 141.01, k, b)
    assert s >= s_min

    print("all checks passed")
    print(f"  k={k}, b={b}, min sigma={s_min:.4f}")


def _example():
    k, b = 100.0, 50.0
    market = (140.0, 10.0)
    user = range_to_curve(142.0, 148.0, k, b)  # "SOL ends between $142 and $148"
    print("\nexample: market N(140, 10), user picks range $142-$148")
    print(f"  user curve: mu={user[0]:.2f}, sigma={user[1]:.2f}")
    print(f"  market-implied P(142-148) = {range_probability(142, 148, *market):.1%}")
    print(f"  collateral (max loss)     = ${collateral(market, user, k):.2f}")
    print(f"  best-case profit          = ${max_profit(market, user, k):.2f}")
    for x in (130, 140, 145, 150, 160):
        print(f"  payout if SOL = ${x}: {payout(x, market, user, k):+.2f}")


if __name__ == "__main__":
    _checks()
    _example()
