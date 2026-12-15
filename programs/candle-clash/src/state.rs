use anchor_lang::prelude::*;

/// Asset ids used by cards and duels. Index into `oracle::FEEDS`.
pub const ASSET_SOL: u8 = 0;
pub const ASSET_BTC: u8 = 1;
pub const ASSET_ETH: u8 = 2;
pub const ASSET_BONK: u8 = 3;
pub const ASSET_PEPE: u8 = 4;
pub const ASSET_COUNT: usize = 5;

pub const RARITY_COMMON: u8 = 0;
pub const RARITY_RARE: u8 = 1;
pub const RARITY_EPIC: u8 = 2;
pub const RARITY_LEGENDARY: u8 = 3;

/// Damage multiplier per rarity, in basis points (indexed by rarity).
pub const POWER_BPS_BY_RARITY: [u16; 4] = [10_000, 12_500, 15_000, 20_000];

pub const MAX_CARDS: usize = 16;
pub const STARTING_CHIPS: u64 = 1_000;

#[derive(
    AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, Debug, InitSpace,
)]
pub struct Card {
    pub asset: u8,
    /// 0 common, 1 rare, 2 epic, 3 legendary.
    pub rarity: u8,
    pub power_bps: u16,
}

impl Card {
    pub fn new(asset: u8, rarity: u8) -> Self {
        Self {
            asset,
            rarity,
            power_bps: POWER_BPS_BY_RARITY[rarity as usize],
        }
    }
}

/// Per-player state. PDA seeds: [b"player", authority].
/// Created on the base layer; later delegated to the ER for duels and packs.
#[account]
#[derive(InitSpace)]
pub struct Player {
    pub authority: Pubkey,
    pub chips: u64,
    pub cards: [Card; MAX_CARDS],
    pub card_count: u8,
    pub wins: u32,
    pub losses: u32,
    pub duels_played: u32,
    /// A VRF pack request is in flight; set by open_pack, cleared by its callback.
    pub pending_pack: bool,
    pub bump: u8,
}
