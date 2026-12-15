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
pub const NO_DUEL: u8 = u8::MAX;

pub const DECK_SIZE: usize = 3;
pub const ARENA_SLOTS: usize = 8;
pub const DUEL_DURATION_S: u16 = 60;
/// After `start_ts + duration + SETTLE_GRACE_S` the duel is forfeited by player A,
/// so nobody can wait for a favourable price before settling.
pub const SETTLE_GRACE_S: i64 = 30;

pub const DIRECTION_LONG: i8 = 1;
pub const DIRECTION_SHORT: i8 = -1;

pub const DUEL_FREE: u8 = 0;
pub const DUEL_WAITING: u8 = 1;
pub const DUEL_RUNNING: u8 = 2;
pub const DUEL_RESOLVED: u8 = 3;

pub const WINNER_TIE: u8 = 0;
pub const WINNER_A: u8 = 1;
pub const WINNER_B: u8 = 2;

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
    /// Arena slot of the player's running duel, or `NO_DUEL`.
    pub active_slot: u8,
    pub bump: u8,
}

#[derive(
    AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, Debug, InitSpace,
)]
pub struct Pick {
    /// Index into the owner's `Player.cards` (for the bot: into `DuelSlot.cards_b`).
    pub card_idx: u8,
    /// +1 LONG, -1 SHORT.
    pub direction: i8,
}

#[derive(
    AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, Debug, InitSpace,
)]
pub struct DuelSlot {
    pub status: u8,
    pub player_a: Pubkey,
    /// `Pubkey::default()` when the rival is the bot.
    pub player_b: Pubkey,
    pub deck_a: [Pick; DECK_SIZE],
    pub deck_b: [Pick; DECK_SIZE],
    /// Snapshot of the picked cards at start, so scoring never depends on the
    /// live collection (and the bot, which has no Player account, has cards).
    pub cards_a: [Card; DECK_SIZE],
    pub cards_b: [Card; DECK_SIZE],
    pub stake: u64,
    pub start_price: [i64; ASSET_COUNT],
    pub start_ts: i64,
    pub duration_s: u16,
    pub score_a: i64,
    pub score_b: i64,
    /// 0 tie, 1 player A, 2 player B / bot. Valid when status == RESOLVED.
    pub winner: u8,
}

/// Shared duel table. PDA seeds: [b"arena"]. Created and delegated once on base,
/// so the ER never has to create accounts during play.
#[account]
#[derive(InitSpace)]
pub struct Arena {
    pub authority: Pubkey,
    /// Chips the bot pays out from (and collects into).
    pub bot_reserve: u64,
    /// Incremented per duel; feeds the deterministic bot seed.
    pub nonce: u64,
    pub duels: [DuelSlot; ARENA_SLOTS],
    pub bump: u8,
}
