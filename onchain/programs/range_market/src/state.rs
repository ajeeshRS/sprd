use anchor_lang::prelude::*;
use dm_math::{Fp, Gaussian};

pub const MARKET_SEED: &[u8] = b"market";
pub const VAULT_SEED: &[u8] = b"vault";
pub const POSITION_SEED: &[u8] = b"position";

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MarketStatus {
    Open,
    Settled,
}

/// One market. Fields typed `i128` are raw `dm_math::Fp` values: value = raw / 2^40.
///
/// Vault accounting (so settlement is always solvent):
///   vault = backing + sum of trader collateral
///   trader i is owed  collateral_i + g_i(x*) - f_i(x*)  (>= 0)
///   those sum to      sum(collateral) + f_last(x*) - f_first(x*)   (telescoping)
///   creator keeps     backing - f_last(x*) + f_first(x*)  >= 0
/// because every curve's peak <= b (the sigma floor) and f_first >= 0.
#[account]
#[derive(InitSpace)]
pub struct Market {
    pub creator: Pubkey,
    pub market_id: u64,
    pub collateral_mint: Pubkey,
    pub vault: Pubkey,
    pub decimals: u8,
    /// Pyth price feed this market settles against (used from Dec 5).
    pub pyth_feed_id: [u8; 32],
    pub expiry_ts: i64,
    /// L2 norm of every curve.
    pub k: i128,
    /// Pool backing in whole tokens.
    pub b: i128,
    /// Solvency floor k^2 / (b^2 sqrt(pi)), computed once at creation.
    pub min_sigma: i128,
    /// Curve the market starts from (needed for the creator's settlement share).
    pub initial_mu: i128,
    pub initial_sigma: i128,
    /// Current market curve.
    pub mu: i128,
    pub sigma: i128,
    pub trade_count: u64,
    pub status: MarketStatus,
    /// Settlement price x* (raw Fp), set by settle.
    pub outcome: i128,
    pub creator_withdrawn: bool,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Market {
    pub fn curve(&self) -> Gaussian {
        Gaussian::new(Fp(self.mu), Fp(self.sigma))
    }
}

/// One trade, closed when claimed. The payout at settlement is collateral + g(x*) - f(x*),
/// where f = (old_mu, old_sigma) and g = (new_mu, new_sigma).
#[account]
#[derive(InitSpace)]
pub struct Position {
    pub market: Pubkey,
    pub owner: Pubkey,
    /// Client-chosen nonce in the PDA seeds, so one trader can hold many positions
    /// and trades from different users never collide.
    pub nonce: u64,
    pub old_mu: i128,
    pub old_sigma: i128,
    pub new_mu: i128,
    pub new_sigma: i128,
    /// Collateral posted, in token base units.
    pub collateral: u64,
    pub bump: u8,
}

#[event]
pub struct Traded {
    pub market: Pubkey,
    pub position: Pubkey,
    pub owner: Pubkey,
    pub old_mu: i128,
    pub old_sigma: i128,
    pub new_mu: i128,
    pub new_sigma: i128,
    pub collateral: u64,
    pub trade_count: u64,
}

#[event]
pub struct Settled {
    pub market: Pubkey,
    /// Raw Fp settlement price.
    pub outcome: i128,
    pub publish_time: i64,
}

#[event]
pub struct Claimed {
    pub market: Pubkey,
    pub position: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
}

#[event]
pub struct BackingWithdrawn {
    pub market: Pubkey,
    pub amount: u64,
}
