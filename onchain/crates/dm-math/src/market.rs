//! Distribution-market math: scaled curves, solvency floor, payouts, collateral,
//! range picker. Mirrors dm_reference.py function for function.

use crate::fp::{exp_neg_q62, mul_q62, Fp, FRAC_BITS, SCALE};
use crate::gauss::{gauss_kernel_q62, normal_cdf, Z_CUTOFF};

/// A normal curve's shape: centre and width. The market and every position is one of these.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Gaussian {
    pub mu: Fp,
    pub sigma: Fp,
}

impl Gaussian {
    pub fn new(mu: Fp, sigma: Fp) -> Gaussian {
        assert!(sigma > Fp::ZERO, "sigma must be positive");
        Gaussian { mu, sigma }
    }
}

/// Scale factor so that ||lam * N(mu, sigma)||_2 = k.
/// ||N||_2 = 1 / sqrt(2 sigma sqrt(pi)), so lam = k * sqrt(2 sigma sqrt(pi)).
pub fn lam(k: Fp, sigma: Fp) -> Fp {
    k * (Fp::TWO * sigma * Fp::SQRT_PI).sqrt()
}

/// Max height of the scaled curve (at x = mu).
///
/// dm_reference.py computes lam / (sigma * sqrt(2 pi)). That simplifies to
/// k / sqrt(sigma * sqrt(pi)), which needs fewer rounding steps.
pub fn peak(sigma: Fp, k: Fp) -> Fp {
    k / (sigma * Fp::SQRT_PI).sqrt()
}

/// The scaled curve f(x) = lam * N(x; mu, sigma) = peak * e^(-z^2/2).
pub fn curve(x: Fp, g: Gaussian, k: Fp) -> Fp {
    let z = (x - g.mu) / g.sigma;
    peak(g.sigma, k).mul_q62(gauss_kernel_q62(z))
}

/// Smallest width allowed so the curve's peak never exceeds pool backing b:
/// sigma >= k^2 / (b^2 sqrt(pi)). Rounded up so the floor is never too thin.
pub fn min_sigma(k: Fp, b: Fp) -> Fp {
    k.mul_up(k).div_up(b * b * Fp::SQRT_PI)
}

/// Trader payout at outcome `x_star` for moving the market from `old` to `new`:
/// g(x*) - f(x*). Can be negative (bounded by the posted collateral).
pub fn payout(x_star: Fp, old: Gaussian, new: Gaussian, k: Fp) -> Fp {
    curve(x_star, new, k) - curve(x_star, old, k)
}

// ---------------------------------------------------------------------------
// Collateral
// ---------------------------------------------------------------------------

/// Each curve's grid covers mu +/- 8 sigma.
const WINDOW_SIGMAS: i128 = 8;
/// Cells per curve grid: 64 cells over 16 sigma = spacing sigma / 4.
const GRID_CELLS: usize = 64;
/// A candidate cell is re-scanned with this many sub-cells.
const REFINE_SUBCELLS: usize = 16;
/// At most this many cells are refined; any others keep their (looser, still safe) bound.
const MAX_REFINED_CELLS: usize = 6;
/// Upper bound on |z^2 - 1| e^(-z^2/2) for |z| >= 8 - tiny: 63 e^-32 ~ 8.0e-13 < 2 * 2^-40.
const CURVATURE_TAIL: Fp = Fp(2);

/// Worst-case trader loss for moving the market from `old` (f) to `new` (g):
///
/// ```text
/// collateral = max over x of (f(x) - g(x)), floored at 0
/// ```
///
/// The result is a *guaranteed upper bound* on that max, not an estimate: the
/// trader can never lose more than this, at any outcome. Typical overcharge is
/// below (peak_f + peak_g) / 32768, under 0.01% of the collateral in normal
/// markets.
///
/// How:
/// 1. Scan D = f - g over f's +/- 8 sigma window at spacing sigma_f / 4. If g is
///    narrower and overlaps, also scan g's window at sigma_g / 4 and merge the two
///    point lists. Narrow curves get fine spacing exactly where they need it.
/// 2. Each grid is evaluated by *walking outward* from the point nearest the
///    curve's mean: neighbouring values of e^(-z^2/2) differ by a factor that
///    itself shrinks by a constant e^(-delta^2) per step. That is about 2
///    multiplies per point and 4 exps per grid, instead of one exp per point.
///    Divisions by sigma use a precomputed reciprocal (a division costs ~1,000 CU
///    on SBF, a 64-bit multiply ~60).
///    Walking away from the mean keeps every factor <= 1, so rounding errors
///    shrink instead of grow.
/// 3. Bound every cell [a, b]: since |D''| <= C (C = peak_f/sigma_f^2 +
///    peak_g/sigma_g^2, smaller far from a curve, and much smaller for small
///    moves where f and g nearly cancel; see `curvature_of_difference`; cells that
///    might hold the max get a tighter per-cell bound from `local_curv`),
///    `max over [a, b] of D <= max(D(a), D(b)) + C (b - a)^2 / 8`.
///    Outside f's window, D <= f <= peak_f e^-32.
/// 4. Branch and bound: cells whose bound beats the best value found so far are
///    re-scanned with 16 sub-cells (slack shrinks 256x), highest bound first,
///    stopping once no remaining cell can beat the best. The answer is the
///    largest remaining bound, plus a small cushion for fixed-point rounding.
pub fn collateral(old: Gaussian, new: Gaussian, k: Fp) -> Fp {
    if old == new {
        return Fp::ZERO;
    }
    let f = Scaled::new(old, k);
    let g = Scaled::new(new, k);

    // 1-2. Coarse scans, merged. g's own grid only adds resolution where it is
    // finer than f's and overlaps f's window; otherwise f's grid already has
    // spacing <= sigma_g / 4 everywhere it matters, and the same slack bound holds.
    let use_g_grid = g.sigma < f.sigma && g.lo < f.hi && g.hi > f.lo;
    let mut d_f = vec![Fp::ZERO; GRID_CELLS + 1];
    scan(&f, &g, f.lo, f.h, &mut d_f);
    let mut d_g = Vec::new();
    if use_g_grid {
        d_g.resize(GRID_CELLS + 1, Fp::ZERO);
        scan(&f, &g, g.lo, g.h, &mut d_g);
    }
    let pts = merge((f.lo, f.h, &d_f), (g.lo, g.h, &d_g));

    // Outside f's window, D <= f <= peak_f * e^-32 < peak_f * 2^-40.
    let tail = f.peak.mul_up(Fp::EPSILON);
    let seen = pts.iter().map(|p| p.1).max().expect("non-empty grid");
    let mut best = seen.max(tail);

    // 3. Bound every cell inside f's window; keep the ones that could beat `seen`.
    // Slack depends only on the region, because cell widths are capped per region:
    // - cells overlapping g's window: width <= g.h with g's grid, else <= f.h;
    // - other cells inside f's window: width <= f.h, and g is past 8 sigma there.
    //
    // Curvature: |D''| = |f'' - g''| is bounded two ways and we take the smaller:
    // - |f''| + |g''| (good for big moves), or
    // - the mean value theorem along the straight path between the two curves'
    //   (mu, sigma): |f'' - g''| <= (1.4 |dmu| + 2.5 |dsigma|) * max(peak) / min(sigma)^3
    //   (good for small moves, where f and g nearly cancel).
    let c_diff = curvature_of_difference(&f, &g);
    let curv_in = (f.curv + g.curv).min(c_diff);
    let curv_out = (f.curv + g.curv.mul_up(CURVATURE_TAIL)).min(c_diff);
    let slack_in = cell_slack(curv_in, if use_g_grid { g.h } else { f.h });
    let slack_out = cell_slack(curv_out, f.h);
    let mut candidates: Vec<(Fp, usize, Fp)> = Vec::new();
    for i in 0..pts.len() - 1 {
        let ((xa, da), (xb, db)) = (pts[i], pts[i + 1]);
        if xb <= f.lo || xa >= f.hi {
            continue; // covered by `tail`
        }
        let (curv, slack) = if xa < g.hi && xb > g.lo {
            (curv_in, slack_in)
        } else {
            (curv_out, slack_out)
        };
        if da.max(db) + slack <= seen {
            continue;
        }
        // Passed the cheap test: tighten with each curve's bend over this cell's
        // actual z range (a few multiplies, done only for these few cells).
        let local = (f.local_curv(xa, xb) + g.local_curv(xa, xb)).min(curv);
        let bound = da.max(db) + cell_slack(local, xb - xa);
        if bound > seen {
            candidates.push((bound, i, local));
        }
    }

    // 4. Branch and bound: refine cells from the highest bound down. Once a cell's
    // bound cannot beat the best value found, neither can any later one, so stop.
    // Past MAX_REFINED_CELLS, take the largest remaining coarse bound (still safe).
    candidates.sort_unstable_by_key(|c| core::cmp::Reverse(c.0));
    let mut sub = vec![Fp::ZERO; REFINE_SUBCELLS + 1];
    for (n, &(bound, i, curv)) in candidates.iter().enumerate() {
        if bound <= best {
            break;
        }
        if n == MAX_REFINED_CELLS {
            best = bound;
            break;
        }
        let (xa, xb) = (pts[i].0, pts[i + 1].0);
        // Round the sub-step up so the sub-grid covers the whole cell.
        let h = Fp(ceil_div((xb - xa).0, REFINE_SUBCELLS as i128));
        scan(&f, &g, xa, h, &mut sub);
        let slack = cell_slack(curv, h);
        for w in sub.windows(2) {
            best = best.max(w[0].max(w[1]) + slack);
        }
    }

    // Cushion for fixed-point rounding in the scans (~1e-9 relative: economically nil).
    // Each walk step rounds down by at most one raw unit, over at most 64 steps per curve.
    let eps = Fp((f.peak.0 + g.peak.0) >> 30) + Fp(256);
    // D <= f <= peak_f everywhere, so never charge more than that.
    (best + eps).min(f.peak + Fp(16)).max(Fp::ZERO)
}

/// Best case = max over x of (g(x) - f(x)).
pub fn max_profit(old: Gaussian, new: Gaussian, k: Fp) -> Fp {
    collateral(new, old, k)
}

/// One scaled curve, with what the collateral scan needs precomputed.
struct Scaled {
    mu: Fp,
    sigma: Fp,
    /// 2^102 / sigma.raw, so that a / sigma = (a * rcp) >> 62 with one cheap
    /// 64-bit multiply instead of a ~1,000 CU division. 0 if it would not fit.
    rcp: u128,
    peak: Fp,
    /// Upper bound on |f''|: peak / sigma^2 (rounded up).
    curv: Fp,
    /// Grid: lo + j * h for j = 0..=GRID_CELLS; hi is the last point (~mu + 8 sigma).
    lo: Fp,
    hi: Fp,
    h: Fp,
}

impl Scaled {
    fn new(g: Gaussian, k: Fp) -> Scaled {
        let peak = peak(g.sigma, k);
        // The walk keeps curve values in u64; peak < 2^63 raw means < ~8.4 million tokens.
        assert!(peak.0 < (1i128 << 63), "peak too large");
        let h = Fp(g.sigma.0 / 4);
        assert!(h > Fp::ZERO, "sigma too small");
        let lo = g.mu - Fp(g.sigma.0 * WINDOW_SIGMAS);
        // rcp < 2^64 needs sigma.raw >= 2^38 (sigma >= 0.25).
        let rcp = if g.sigma.0 >= (1i128 << 38) {
            (1u128 << 102) / g.sigma.0 as u128
        } else {
            0
        };
        Scaled {
            mu: g.mu,
            sigma: g.sigma,
            rcp,
            peak,
            // + a few units: the computed peak is rounded down.
            curv: (peak + Fp(4)).div_up(g.sigma * g.sigma),
            lo,
            hi: lo + Fp(h.0 * GRID_CELLS as i128),
            h,
        }
    }

    /// a / sigma (truncated toward zero), via the precomputed reciprocal when it fits.
    /// rcp is rounded down, so the result is low by at most ~2^-52 relative.
    fn div_sigma(&self, a: Fp) -> Fp {
        let ua = a.0.unsigned_abs();
        if self.rcp != 0 && ua < (1u128 << 64) {
            let q = (((ua as u64 as u128) * (self.rcp as u64 as u128)) >> 62) as i128;
            Fp(if a.0 < 0 { -q } else { q })
        } else {
            a / self.sigma
        }
    }

    /// Upper bound on |f''| over [xa, xb]: (peak / sigma^2) * max |z^2 - 1| e^(-z^2/2)
    /// over the cell's z range, from a table of rounded-up maxima per quarter-sigma.
    fn local_curv(&self, xa: Fp, xb: Fp) -> Fp {
        let (za, zb) = (self.div_sigma(xa - self.mu), self.div_sigma(xb - self.mu));
        // |z| range of the cell, widened a little for rounding in div_sigma.
        let (lo, hi) = if za.0 <= 0 && zb.0 >= 0 {
            (Fp::ZERO, za.abs().max(zb.abs()))
        } else {
            (za.abs().min(zb.abs()), za.abs().max(zb.abs()))
        };
        let quarter = |z: Fp| ((z.0.max(0)) >> (FRAC_BITS - 2)) as usize; // floor(4z)
        let last = CURVATURE_BY_QUARTER_Z.len() - 1;
        let (i0, i1) = (quarter(lo - Fp(16)).min(last), quarter(hi + Fp(16)).min(last));
        let w = CURVATURE_BY_QUARTER_Z[i0..=i1].iter().copied().max().unwrap_or(SCALE);
        self.curv.mul_up(Fp(w))
    }

    /// Adds this curve's values at x0 + j*h (j = 0..out.len()) into `out`, or
    /// subtracts them when `negate`.
    ///
    /// Starts at the grid point nearest the mean (z_s), computes peak * e^(-z_s^2/2)
    /// directly, then walks outward: `v(z + delta) = v(z) * e^(-z delta - delta^2/2)`,
    /// and that multiplier itself shrinks by `e^(-delta^2)` each step. Two 64-bit
    /// multiplies per point.
    fn walk(&self, x0: Fp, h: Fp, out: &mut [Fp], negate: bool) {
        let n = out.len() - 1;
        let s = if self.mu <= x0 {
            0
        } else if self.mu >= x0 + Fp(h.0 * n as i128) {
            n
        } else {
            ((self.mu - x0) / h + Fp::HALF).floor_int() as usize
        };
        let zs = self.div_sigma(x0 + Fp(h.0 * s as i128) - self.mu);
        if zs.abs() >= Z_CUTOFF {
            return; // the whole grid is past 12 sigma (we only walk away from the mean)
        }
        let put = |slot: &mut Fp, v: u64| {
            let v = Fp(v as i128);
            if negate {
                *slot -= v
            } else {
                *slot += v
            }
        };
        let vs = self.peak.mul_q62(gauss_kernel_q62(zs)).0 as u64;
        put(&mut out[s], vs);

        let delta = self.div_sigma(h);
        let d2 = delta * delta;
        let half_d2 = d2 * Fp::HALF;
        let zd = zs * delta;
        let shrink = exp_neg_q62(d2);

        // Right of s: exponent -(z_s delta + delta^2/2) <= 0 because z_s >= -delta/2.
        if s < n {
            let (mut v, mut m) = (vs, exp_neg_q62((zd + half_d2).max(Fp::ZERO)));
            for slot in out[s + 1..].iter_mut() {
                v = mul_q62(v, m);
                if v == 0 {
                    break;
                }
                put(slot, v);
                m = mul_q62(m, shrink);
            }
        }
        // Left of s: exponent (z_s delta - delta^2/2) <= 0 because z_s <= delta/2.
        if s > 0 {
            let (mut v, mut m) = (vs, exp_neg_q62((half_d2 - zd).max(Fp::ZERO)));
            for slot in out[..s].iter_mut().rev() {
                v = mul_q62(v, m);
                if v == 0 {
                    break;
                }
                put(slot, v);
                m = mul_q62(m, shrink);
            }
        }
    }
}

/// D = f - g at x0 + j*h into `d`.
fn scan(f: &Scaled, g: &Scaled, x0: Fp, h: Fp, d: &mut [Fp]) {
    d.fill(Fp::ZERO);
    f.walk(x0, h, d, false);
    g.walk(x0, h, d, true);
}

/// Merge two uniform grids' (x, D) points into one list sorted by x.
/// x advances by repeated addition: an i128 multiply per point costs ~300 CU on SBF.
fn merge(a: (Fp, Fp, &[Fp]), b: (Fp, Fp, &[Fp])) -> Vec<(Fp, Fp)> {
    let (mut xa, ha, da) = a;
    let (mut xb, hb, db) = b;
    let mut out = Vec::with_capacity(da.len() + db.len());
    let (mut i, mut j) = (0, 0);
    while i < da.len() || j < db.len() {
        if j == db.len() || (i < da.len() && xa <= xb) {
            out.push((xa, da[i]));
            xa += ha;
            i += 1;
        } else {
            out.push((xb, db[j]));
            xb += hb;
            j += 1;
        }
    }
    out
}

/// max of |z^2 - 1| e^(-z^2/2) over |z| in [i/4, (i+1)/4], i = 0..47, as raw Fp
/// rounded up (generated with 50-digit Decimal arithmetic plus a 1e-9 margin).
/// The last entries (|z| >= 8) also bound everything beyond 12.
const CURVATURE_BY_QUARTER_Z: [i128; 48] = [
    1099511628877, 999078011626, 727736705130, 363105277643,
    283158621764, 446198954006, 490668411674, 490433760817,
    446408153149, 355373707909, 253623139646, 164472439375,
    97715767033, 53475338533, 27058184130, 12693841014,
    5532675908, 2243987596, 848006014, 298892018,
    98339965, 30223723, 8682039, 2332206,
    586095, 137844, 30351, 6259,
    1210, 220, 39, 7,
    2, 2, 2, 2,
    2, 2, 2, 2,
    2, 2, 2, 2,
    2, 2, 2, 2,
];

/// sup |d/dmu f''| <= M_MU * peak / sigma^3, where M_MU >= max |(z^3 - 3z) e^(-z^2/2)| = 1.3801.
const M_MU: Fp = Fp(1_539_316_278_887); // 1.4, rounded up
/// sup |d/dsigma f''| <= M_SIGMA * peak / sigma^3, where
/// M_SIGMA = max |(-z^4 + 5.5 z^2 - 2.5) e^(-z^2/2)| = 2.5 (at z = 0).
/// (f'' = c sigma^(-5/2) (z^2 - 1) e^(-z^2/2) since peak is proportional to sigma^(-1/2).)
const M_SIGMA: Fp = Fp(5 << 39); // 2.5

/// Upper bound on |f''(x) - g''(x)| over all x, from the mean value theorem in
/// parameter space. peak / sigma^3 is largest at the smaller sigma (peak grows as
/// sigma shrinks), so the path's worst point is max(peak) / min(sigma)^3.
fn curvature_of_difference(f: &Scaled, g: &Scaled) -> Fp {
    let dmu = (f.mu - g.mu).abs();
    let dsigma = (f.sigma - g.sigma).abs();
    let p_max = f.peak.max(g.peak) + Fp(4); // computed peaks round down
    let s_min = f.sigma.min(g.sigma);
    let s3 = s_min * s_min * s_min; // rounds down: the bound only gets larger
    (dmu.mul_up(M_MU) + dsigma.mul_up(M_SIGMA)).mul_up(p_max).div_up(s3)
}

/// For |D''| <= curv on a cell of width h: max over the cell <= max(endpoints) + curv h^2 / 8.
fn cell_slack(curv: Fp, h: Fp) -> Fp {
    // Both factors are non-negative, so ceil(x / 8) is a shift.
    Fp((curv.mul_up(h.mul_up(h)).0 + 7) >> 3)
}

fn ceil_div(a: i128, b: i128) -> i128 {
    -((-a).div_euclid(b))
}

// ---------------------------------------------------------------------------
// Range picker
// ---------------------------------------------------------------------------

/// Range picker -> curve. The user drags two handles [lo, hi]; the curve is
/// centred on the range with the range covering +/- 1 sigma, clamped to the
/// solvency floor.
///
/// This is NOT a "$1 if inside" ticket. The payout is the smooth curve
/// difference: highest inside the range, possibly negative far outside, and
/// never worse than the posted collateral.
pub fn range_to_curve(lo: Fp, hi: Fp, k: Fp, b: Fp) -> Gaussian {
    assert!(hi > lo, "range must have hi > lo");
    let mu = (lo + hi) * Fp::HALF;
    let sigma = ((hi - lo) * Fp::HALF).max(min_sigma(k, b));
    Gaussian::new(mu, sigma)
}

/// Market-implied probability that the outcome lands in [lo, hi] (for display).
pub fn range_probability(lo: Fp, hi: Fp, g: Gaussian) -> Fp {
    normal_cdf(hi, g.mu, g.sigma) - normal_cdf(lo, g.mu, g.sigma)
}
