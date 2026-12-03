//! Normal distribution: pdf, CDF and erf in fixed point.

use crate::fp::{exp_neg_q62, Fp, FRAC_BITS};

/// Beyond 12 standard deviations e^(-z^2/2) < 1e-31: treat the density as zero.
pub(crate) const Z_CUTOFF: Fp = Fp::from_int(12);

/// Below this, erf uses its power series; at or above it, a continued fraction for erfc.
const ERF_SWITCH: Fp = Fp(5 << (FRAC_BITS - 1)); // 2.5

/// erf(t) = 1 to 12 decimals once t >= 6 (erfc(6) ~ 2e-17).
const ERF_ONE: Fp = Fp::from_int(6);

/// e^(-z^2/2) as a Q62 value, or 0 past the cutoff.
pub(crate) fn gauss_kernel_q62(z: Fp) -> u64 {
    if z.abs() >= Z_CUTOFF {
        return 0;
    }
    exp_neg_q62(z * z * Fp::HALF)
}

/// Normal probability density N(x; mu, sigma).
pub fn normal_pdf(x: Fp, mu: Fp, sigma: Fp) -> Fp {
    assert!(sigma > Fp::ZERO, "sigma must be positive");
    let z = (x - mu) / sigma;
    (Fp::ONE / (sigma * Fp::SQRT_2PI)).mul_q62(gauss_kernel_q62(z))
}

/// Normal cumulative distribution P(X <= x) for X ~ N(mu, sigma).
/// Display only: nothing on-chain needs it.
pub fn normal_cdf(x: Fp, mu: Fp, sigma: Fp) -> Fp {
    assert!(sigma > Fp::ZERO, "sigma must be positive");
    let t = (x - mu) / (sigma * Fp::SQRT_2);
    Fp::HALF * (Fp::ONE + erf(t))
}

/// Error function.
pub fn erf(x: Fp) -> Fp {
    let t = x.abs();
    let v = if t >= ERF_ONE {
        Fp::ONE
    } else if t < ERF_SWITCH {
        erf_series(t)
    } else {
        Fp::ONE - erfc_cf(t)
    };
    if x.is_negative() {
        -v
    } else {
        v
    }
}

/// erf(t) = 2/sqrt(pi) * e^(-t^2) * sum_{n>=0} (2t^2)^n * t / (1*3*5*...*(2n+1))
///
/// Every term is positive, so there is no cancellation. Fine for 0 <= t < 2.5
/// (about 35 terms at t = 2.5).
fn erf_series(t: Fp) -> Fp {
    let t2 = t * t;
    let two_t2 = t2 * Fp::TWO;
    let mut term = t.0;
    let mut sum = t.0;
    let mut n: i128 = 1;
    while n <= 64 {
        term = ((term * two_t2.0) >> FRAC_BITS) / (2 * n + 1);
        if term == 0 {
            break;
        }
        sum += term;
        n += 1;
    }
    Fp(sum).mul_q62(exp_neg_q62(t2)) * Fp::FRAC_2_SQRT_PI
}

/// erfc(t) = e^(-t^2) / sqrt(pi) / (t + (1/2)/(t + 1/(t + (3/2)/(t + 2/(t + ...)))))
///
/// Converges fast for t >= 2.5: 20 levels gives error below 1e-14.
fn erfc_cf(t: Fp) -> Fp {
    let mut f = t;
    let mut n: i128 = 20;
    while n >= 1 {
        f = t + Fp::from_ratio(n, 2) / f;
        n -= 1;
    }
    let d = f * Fp::SQRT_PI;
    // e is Q62, d is Q40: (e / 2^62) / (d / 2^40) * 2^40 = e * 2^(2*40 - 62) / d.
    let e = exp_neg_q62(t * t) as i128;
    Fp((e << (2 * FRAC_BITS - 62)) / d.0)
}
