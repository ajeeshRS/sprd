//! `Fp`: signed binary fixed-point number, 40 fractional bits, stored in an `i128`.
//!
//! value = raw / 2^40. So `Fp(1 << 40)` is 1.0 and the resolution is ~9.1e-13.
//!
//! Why binary and not decimal: on Solana's VM, 128-bit division runs in software
//! and is very expensive. With a power-of-two scale, rescaling after a multiply
//! is a bit shift instead of a division. Measured on SBF this took `exp` from
//! ~12,600 CU to a few hundred (see onchain/harness/cu-report.md).
//!
//! Decimal values (Pyth prices, token amounts) convert at the boundary with
//! `from_decimal` and `to_units_floor` / `to_units_ceil`.
//!
//! Range: products must stay below ~1.4e14 in value; single values below ~1.5e26.
//! In practice prices up to ~1e7 and k, b up to ~1e7.
//!
//! Rounding: `*` rounds toward -infinity (a shift), `/` truncates toward zero.
//! Use `mul_up` / `div_up` when a result must never come out too small.
//!
//! Arithmetic panics on overflow. On Solana a panic fails the transaction with
//! no state change, which is the safe outcome for a money calculation.

use core::ops::{Add, AddAssign, Div, Mul, Neg, Sub, SubAssign};

pub const FRAC_BITS: u32 = 40;
pub const SCALE: i128 = 1 << FRAC_BITS;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Fp(pub i128);

impl Fp {
    pub const ZERO: Fp = Fp(0);
    pub const ONE: Fp = Fp(SCALE);
    pub const TWO: Fp = Fp(2 * SCALE);
    pub const HALF: Fp = Fp(SCALE / 2);
    /// Smallest positive value, 2^-40.
    pub const EPSILON: Fp = Fp(1);

    // Constants, rounded to nearest (generated with 60-digit Decimal arithmetic).
    pub const SQRT_PI: Fp = Fp(1_948_833_618_767); // 1.7724538509055160
    pub const SQRT_2PI: Fp = Fp(2_756_066_934_469); // 2.5066282746310005
    pub const SQRT_2: Fp = Fp(1_554_944_255_988); // 1.4142135623730950
    pub const FRAC_2_SQRT_PI: Fp = Fp(1_240_666_014_762); // 1.1283791670955126

    pub const fn from_raw(raw: i128) -> Fp {
        Fp(raw)
    }

    pub const fn raw(self) -> i128 {
        self.0
    }

    pub const fn from_int(n: i64) -> Fp {
        Fp((n as i128) << FRAC_BITS)
    }

    /// num / den as a fixed-point number (truncated toward zero).
    pub fn from_ratio(num: i128, den: i128) -> Fp {
        let shifted = num.checked_shl(FRAC_BITS).filter(|v| v >> FRAC_BITS == num);
        Fp(shifted.expect("Fp overflow") / den)
    }

    /// mantissa * 10^expo, rounded to nearest. This is the shape of a Pyth price
    /// (`price`, `expo`) and of a token amount (`amount`, `-decimals`).
    pub fn from_decimal(mantissa: i64, expo: i32) -> Fp {
        let m = (mantissa as i128) << FRAC_BITS;
        if expo >= 0 {
            Fp(m.checked_mul(pow10(expo as u32)).expect("Fp overflow"))
        } else {
            let d = pow10((-expo) as u32);
            // Round half away from zero.
            let half = if m >= 0 { d / 2 } else { -(d / 2) };
            Fp((m + half) / d)
        }
    }

    /// Integer part, rounded toward -infinity.
    pub fn floor_int(self) -> i128 {
        self.0 >> FRAC_BITS
    }

    /// Convert to integer token units with `decimals` places, rounding down.
    /// Use for anything paid *to* a user.
    pub fn to_units_floor(self, decimals: u32) -> i128 {
        self.0.checked_mul(pow10(decimals)).expect("Fp overflow") >> FRAC_BITS
    }

    /// Convert to integer token units with `decimals` places, rounding up.
    /// Use for anything taken *from* a user (collateral, backing).
    pub fn to_units_ceil(self, decimals: u32) -> i128 {
        -((-self.0).checked_mul(pow10(decimals)).expect("Fp overflow") >> FRAC_BITS)
    }

    pub fn abs(self) -> Fp {
        Fp(self.0.checked_abs().expect("Fp overflow"))
    }

    pub fn is_negative(self) -> bool {
        self.0 < 0
    }

    /// Multiply, rounding up (toward +infinity).
    pub fn mul_up(self, rhs: Fp) -> Fp {
        let (q, rem) = mul_shift(self.0, rhs.0);
        Fp(if rem != 0 { q + 1 } else { q })
    }

    /// Divide, rounding up (toward +infinity).
    pub fn div_up(self, rhs: Fp) -> Fp {
        let (q, r) = mul_div_rem(self.0, SCALE, rhs.0);
        // r carries the sign of the numerator; the true result is above q when r/den > 0.
        Fp(if r != 0 && ((r > 0) == (rhs.0 > 0)) { q + 1 } else { q })
    }

    /// Square root (rounded down). Panics on negative input.
    pub fn sqrt(self) -> Fp {
        assert!(self.0 >= 0, "sqrt of negative");
        // sqrt(raw / 2^40) * 2^40 = sqrt(raw * 2^40)
        let n = (self.0 as u128).checked_shl(FRAC_BITS).filter(|v| v >> FRAC_BITS == self.0 as u128);
        Fp(isqrt(n.expect("Fp overflow")) as i128)
    }

    /// e^(-self) for self >= 0. This is the only exponential the Gaussian needs.
    pub fn exp_neg(self) -> Fp {
        // Q62 -> Q40, rounded to nearest.
        Fp(((exp_neg_q62(self) as i128) + (1 << 21)) >> 22)
    }

    /// self * q, where `q` is an unsigned Q62 value (like `exp_neg_q62` returns).
    /// Rounds toward -infinity.
    pub(crate) fn mul_q62(self, q: u64) -> Fp {
        let ua = self.0.unsigned_abs();
        if ua < (1u128 << 64) {
            // Cheap path: 64 x 64 -> 128-bit multiply.
            let p = (ua as u64 as u128) * (q as u128);
            let (hi, inexact) = ((p >> 62) as i128, p & ((1u128 << 62) - 1) != 0);
            Fp(if self.0 >= 0 { hi } else { -hi - inexact as i128 })
        } else {
            // Split a = hi * 2^62 + lo with 0 <= lo < 2^62.
            let a = self.0;
            let hi = a >> 62;
            let lo = a & ((1i128 << 62) - 1);
            let hi_q = hi.checked_mul(q as i128).expect("Fp overflow");
            Fp(hi_q + ((lo * q as i128) >> 62))
        }
    }

    #[cfg(feature = "f64")]
    pub fn from_f64(v: f64) -> Fp {
        Fp((v * SCALE as f64).round() as i128)
    }

    #[cfg(feature = "f64")]
    pub fn to_f64(self) -> f64 {
        self.0 as f64 / SCALE as f64
    }
}

// ---------- fast e^(-y) in Q62 ----------

/// Q62: unsigned fixed point with 62 fractional bits; 1.0 = 2^62. Used for values in [0, 1].
pub(crate) const Q62_ONE: u64 = 1 << 62;
const LOG2E_Q62: u128 = 6_653_256_548_922_161_246; // log2(e)
const LN2_Q62: u128 = 3_196_577_161_300_663_915; // ln(2)

/// 2^(-j/64) in Q62, j = 0..63 (generated with 60-digit Decimal arithmetic).
const EXP2_NEG_64THS: [u64; 64] = [
    4611686018427387904, 4562008997483360349, 4512867096753504463, 4464254551929933550,
    4416165660797809419, 4368594782566476878, 4321536337207803251, 4274984804801645281,
    4228934724888366668, 4183380695828330266, 4138317374168289834, 4093739474014606996,
    4049641766413219908, 4006019078736290889, 3962866294075461077, 3920178350641640941,
    3877950241171266237, 3836177012338949768, 3794853764176460055, 3753975649497958757,
    3713537873331429433, 3673535692356230935, 3633964414346709481, 3594819397621804119,
    3556096050500581047, 3517789830763632898, 3479896245120279830, 3442410848681509921,
    3405329244438597040, 3368647082747335039, 3332360060817827770, 3296463922209775076,
    3260954456333195553, 3225827497954527522, 3191078926708050276, 3156704666612568285,
    3122700685593301682, 3089062995008926926, 3055787649183712190, 3022870744944692570,
    2990308421163830843, 2958096858305110056, 2926232277976504838, 2894710942486778865,
    2863529154407056491, 2832683256137117140, 2802169629476361550, 2771984695199399577,
    2742124912636209756, 2712586779256821376, 2683366830260470360, 2654461638169180747,
    2625867812425724110, 2597581998995909751, 2569600879975159024, 2541921173199317625,
    2514539631859660218, 2487453044122042215, 2460658232750154058, 2434152054732833796,
    2407931400915394245, 2381993195634921490, 2356334396359501942, 2330951993331335645,
];

/// Taylor coefficients (-1)^k / k! in Q62, k = 0..5.
const EXP_NEG_TAYLOR: [i128; 6] = [
    4_611_686_018_427_387_904,
    -4_611_686_018_427_387_904,
    2_305_843_009_213_693_952,
    -768_614_336_404_564_651,
    192_153_584_101_141_163,
    -38_430_716_820_228_233,
];

/// e^(-y) for y >= 0, as a Q62 value in [0, 2^62].
///
/// e^(-y) = 2^(-y log2 e). Write y log2 e = n + j/64 + r with integer n,
/// j in 0..64 and 0 <= r < 1/64. Then
///     e^(-y) = 2^-n * 2^(-j/64) * e^(-r ln 2)
/// The first factor is a shift, the second a table lookup, and the third a
/// degree-5 Taylor polynomial on [0, 0.0109), relative error below 3e-15.
/// No divisions anywhere: 8 multiplies and shifts (~600 CU on SBF).
pub(crate) fn exp_neg_q62(y: Fp) -> u64 {
    assert!(y.0 >= 0, "exp_neg expects a non-negative argument");
    // e^-44 ~ 8e-20, below half a Q62 unit.
    if y.0 >= 44 << FRAC_BITS {
        return 0;
    }
    // y * log2(e) in Q62. y < 2^46 and LOG2E < 2^63, so the product fits.
    let w = (y.0 as u128 * LOG2E_Q62) >> FRAC_BITS;
    let n = (w >> 62) as u32;
    let frac = (w as u64) & (Q62_ONE - 1);
    let j = (frac >> 56) as usize;
    let r = frac & ((1 << 56) - 1);
    // t = r * ln 2, in [0, ln2 / 64).
    let t = ((r as u128 * LN2_Q62) >> 62) as i128;

    // Horner: p = sum_k c_k t^k
    let last = EXP_NEG_TAYLOR.len() - 1;
    let mut p = EXP_NEG_TAYLOR[last];
    let mut k = last;
    while k > 0 {
        k -= 1;
        p = EXP_NEG_TAYLOR[k] + ((p * t) >> 62);
    }
    let v = ((p as u128 * EXP2_NEG_64THS[j] as u128) >> 62) as u64;
    if n >= 64 {
        0
    } else {
        v >> n
    }
}

/// a * b for two Q62 values. Rounds down.
#[inline]
pub(crate) fn mul_q62(a: u64, b: u64) -> u64 {
    ((a as u128 * b as u128) >> 62) as u64
}

// ---------- helpers ----------

const fn pow10(e: u32) -> i128 {
    let mut r: i128 = 1;
    let mut i = 0;
    while i < e {
        r *= 10;
        i += 1;
    }
    r
}

/// (a * b) >> 40, rounded toward -infinity, plus the bits shifted out (non-zero if inexact).
///
/// On SBF a general i128 multiply costs ~300 CU but a 64 x 64 -> 128-bit multiply
/// ~60, so multiply the magnitudes when they fit in 64 bits (almost always).
fn mul_shift(a: i128, b: i128) -> (i128, i128) {
    const MASK: i128 = SCALE - 1;
    let (ua, ub) = (a.unsigned_abs(), b.unsigned_abs());
    if ua < (1u128 << 64) && ub < (1u128 << 64) {
        let p = (ua as u64 as u128) * (ub as u64 as u128);
        let (q, r) = ((p >> FRAC_BITS) as i128, (p as i128) & MASK);
        if (a < 0) != (b < 0) {
            // floor(-p / 2^40) = -(q + 1) when inexact.
            (-q - (r != 0) as i128, r)
        } else {
            (q, r)
        }
    } else {
        // a = hi * 2^40 + lo with 0 <= lo < 2^40  =>  a*b >> 40 = hi*b + (lo*b >> 40)
        let (hi, lo) = (a >> FRAC_BITS, a & MASK);
        let hi_b = hi.checked_mul(b).expect("Fp overflow");
        let lo_b = lo.checked_mul(b).expect("Fp overflow");
        (hi_b.checked_add(lo_b >> FRAC_BITS).expect("Fp overflow"), lo_b & MASK)
    }
}

/// (a * b) / d and its remainder, truncated toward zero.
/// If a * b overflows i128, split `a` by `d` so the intermediate stays small.
fn mul_div_rem(a: i128, b: i128, d: i128) -> (i128, i128) {
    assert!(d != 0, "Fp division by zero");
    match a.checked_mul(b) {
        Some(p) => (p / d, p % d),
        None => {
            // a = q*d + r  =>  a*b/d = q*b + r*b/d
            let (q, r) = (a / d, a % d);
            let qb = q.checked_mul(b).expect("Fp overflow");
            let rb = r.checked_mul(b).expect("Fp overflow");
            (qb.checked_add(rb / d).expect("Fp overflow"), rb % d)
        }
    }
}

/// Integer square root (floor) by Newton's method.
fn isqrt(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    // Start above the root: 2^ceil(bits/2).
    let bits = 128 - n.leading_zeros();
    let mut x = 1u128 << bits.div_ceil(2);
    loop {
        let y = (x + n / x) / 2;
        if y >= x {
            return x;
        }
        x = y;
    }
}

impl Add for Fp {
    type Output = Fp;
    fn add(self, rhs: Fp) -> Fp {
        Fp(self.0.checked_add(rhs.0).expect("Fp overflow"))
    }
}

impl Sub for Fp {
    type Output = Fp;
    fn sub(self, rhs: Fp) -> Fp {
        Fp(self.0.checked_sub(rhs.0).expect("Fp overflow"))
    }
}

impl AddAssign for Fp {
    fn add_assign(&mut self, rhs: Fp) {
        *self = *self + rhs;
    }
}

impl SubAssign for Fp {
    fn sub_assign(&mut self, rhs: Fp) {
        *self = *self - rhs;
    }
}

impl Neg for Fp {
    type Output = Fp;
    fn neg(self) -> Fp {
        Fp(self.0.checked_neg().expect("Fp overflow"))
    }
}

/// Multiply, rounding toward -infinity.
impl Mul for Fp {
    type Output = Fp;
    fn mul(self, rhs: Fp) -> Fp {
        Fp(mul_shift(self.0, rhs.0).0)
    }
}

/// Divide, truncating toward zero. Panics on division by zero.
impl Div for Fp {
    type Output = Fp;
    fn div(self, rhs: Fp) -> Fp {
        Fp(mul_div_rem(self.0, SCALE, rhs.0).0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn basics() {
        assert_eq!(Fp::from_int(3) * Fp::from_ratio(1, 2), Fp::from_ratio(3, 2));
        assert_eq!(Fp::ONE / Fp::from_int(3), Fp(SCALE / 3));
        assert_eq!(Fp::ONE.div_up(Fp::from_int(3)), Fp(SCALE / 3 + 1));
        assert_eq!(Fp::from_int(-1).div_up(Fp::from_int(3)), Fp(-SCALE / 3));
        assert_eq!(Fp::from_int(4).sqrt(), Fp::TWO);
        assert_eq!(Fp::ZERO.exp_neg(), Fp::ONE);
        assert_eq!(exp_neg_q62(Fp::ZERO), Q62_ONE);
        // Rounding directions.
        let third = Fp::ONE / Fp::from_int(3);
        assert_eq!((third * Fp::from_int(3)), Fp(SCALE - 1));
        assert_eq!((-third) * Fp::ONE, -third);
        assert!(Fp(3).mul_up(Fp(SCALE / 2)) == Fp(2) && Fp(3) * Fp(SCALE / 2) == Fp(1));
    }

    #[test]
    fn decimals() {
        // Pyth-style SOL price 142.35 = 14_235_000_000 * 10^-8, within one unit of exact.
        let p = Fp::from_decimal(14_235_000_000, -8);
        assert!((p.0 - Fp::from_ratio(14235, 100).0).abs() <= 1);
        // Exact binary values round-trip through token units.
        let x = Fp::from_ratio(5, 4); // 1.25
        assert_eq!(x.to_units_floor(6), 1_250_000);
        assert_eq!(x.to_units_ceil(6), 1_250_000);
        assert_eq!((x + Fp::EPSILON).to_units_ceil(6), 1_250_001);
        assert_eq!((x + Fp::EPSILON).to_units_floor(6), 1_250_000);
        assert_eq!(Fp::from_int(-1).to_units_floor(6), -1_000_000);
        assert_eq!((-x - Fp::EPSILON).to_units_ceil(6), -1_250_000);
        // Decimal amounts are within one unit after a round trip.
        let y = Fp::from_decimal(1_234_567, -6);
        assert!((y.to_units_floor(6) - 1_234_567).abs() <= 1);
        assert!((y.to_units_ceil(6) - 1_234_567).abs() <= 1);
    }

    #[test]
    fn mul_overflow_fallback() {
        // 1e8 * 1e8: raws are ~2^66, so the fast path is skipped; the split path still gets 1e16.
        let a = Fp::from_int(100_000_000);
        assert_eq!(a * a, Fp::from_int(10_000_000_000_000_000));
        assert_eq!(a.mul_up(a), Fp::from_int(10_000_000_000_000_000));
        assert_eq!((-a) * a, Fp::from_int(-10_000_000_000_000_000));
    }
}
