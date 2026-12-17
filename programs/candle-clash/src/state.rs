use anchor_lang::prelude::*;

use crate::error::ErrorCode;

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

/// Damage multiplier in basis points, by [asset][rarity]. Inversely proportional
/// to each asset's typical 60 s move, with the most volatile (PEPE) anchored at
/// x1.00 so no power drops below 1 and truncates 1 bps moves to 0 damage.
/// Derivation and simulations: analysis/REPORT.md. Scoring reads this table,
/// not `Card::power_bps`, so cards minted before it are rebalanced too.
pub const POWER_BPS_TABLE: [[u16; 4]; ASSET_COUNT] = [
    [14_400, 18_000, 21_600, 28_800], // SOL
    [14_200, 17_700, 21_300, 28_300], // BTC
    [14_000, 17_500, 21_000, 28_000], // ETH
    [10_400, 13_000, 15_600, 20_900], // BONK
    [10_000, 12_500, 15_000, 20_000], // PEPE
];

/// Power used for scoring: `POWER_BPS_TABLE[asset][rarity]`.
pub fn power_bps(asset: u8, rarity: u8) -> Option<u16> {
    POWER_BPS_TABLE
        .get(asset as usize)
        .and_then(|row| row.get(rarity as usize))
        .copied()
}

pub const MAX_CARDS: usize = 16;
pub const NO_DUEL: u8 = u8::MAX;

pub const DECK_SIZE: usize = 3;
pub const ARENA_SLOTS: usize = 8;
pub const DUEL_DURATION_S: u16 = 60;
/// The Hydra crank settles right after `start_ts + duration`. A manual
/// `settle_duel` is the fallback only within this window; after it the duel is
/// void (stakes refunded) so no caller gains from picking a late price.
pub const SETTLE_GRACE_S: i64 = 10;
/// A pending VRF request (duel or pack) can be cancelled and refunded after this.
pub const VRF_TIMEOUT_S: i64 = 30;

/// cUSDC has 6 decimals: amounts below are in base units.
pub const CUSDC: u64 = 1_000_000;
/// The chip-era prices at 1 chip = 0.1 cUSDC.
pub const PACK_PRICE: u64 = 10 * CUSDC;
pub const PACK_SIZE: usize = 3;
/// Paid by `sell_card` from the table vault, by rarity. A pack's expected
/// resale value is 3 × (0.70·1 + 0.22·3 + 0.07·8 + 0.01·25) = 6.51 cUSDC
/// < PACK_PRICE, so buying packs to sell them never pays.
pub const SELL_PRICE_BY_RARITY: [u64; 4] = [CUSDC, 3 * CUSDC, 8 * CUSDC, 25 * CUSDC];
/// Stake bounds per duel (the vault must also cover the double payout).
pub const MIN_STAKE: u64 = CUSDC / 10;
pub const MAX_STAKE: u64 = 100 * CUSDC;

/// Devnet faucet: `FAUCET_AMOUNT` per claim, at most `FAUCET_MAX_CLAIMS` per
/// wallet, `FAUCET_COOLDOWN_S` apart.
pub const FAUCET_AMOUNT: u64 = 100 * CUSDC;
pub const FAUCET_MAX_CLAIMS: u8 = 3;
pub const FAUCET_COOLDOWN_S: i64 = 600;

/// A duel still unsettled this long after its end (or still waiting for VRF
/// this long after the request) can be expired by anyone: the stake is
/// refunded as `Player.owed`, so a payout that can never land (e.g. the
/// player's token account left the ER) cannot lock an Arena slot.
pub const STALE_DUEL_S: i64 = 300;
/// Cumulative rarity thresholds out of 100: 70 / 22 / 7 / 1 %.
pub const RARITY_CUMULATIVE_PCT: [u32; 4] = [70, 92, 99, 100];

/// ER slots per second measured on devnet-as (2026-12-15: ~100, i.e. 10 ms).
/// Only used to place the settle crank; settle itself checks unix time.
pub const ER_SLOTS_PER_SEC: u64 = 100;
/// The crank starts this many seconds before the duel ends and then runs every
/// `CRANK_INTERVAL_SLOTS`; early runs are no-ops, so slot-time drift is tolerated.
pub const CRANK_LEAD_S: u64 = 2;
pub const CRANK_INTERVAL_SLOTS: u64 = 20;
/// Iterations cover lead + grace at ER_SLOTS_PER_SEC (75 * 20 slots = 15 s).
pub const CRANK_ITERATIONS: u64 = 75;
/// Duels whose crank rent `init_arena` pre-funds on the Arena (the crank sponsor).
pub const CRANK_FUNDED_DUELS: u64 = 1_000;

pub const DIRECTION_LONG: i8 = 1;
pub const DIRECTION_SHORT: i8 = -1;

pub const DUEL_FREE: u8 = 0;
pub const DUEL_WAITING: u8 = 1;
pub const DUEL_RUNNING: u8 = 2;
pub const DUEL_RESOLVED: u8 = 3;
/// Stake locked, waiting for the VRF callback that builds the bot deck and starts the clock.
pub const DUEL_PENDING_VRF: u8 = 4;

pub const WINNER_TIE: u8 = 0;
pub const WINNER_A: u8 = 1;
pub const WINNER_B: u8 = 2;
/// Settled after the grace window (or VRF timeout): stakes refunded, no stats.
pub const WINNER_VOID: u8 = 3;
/// Voided because an oracle price was out of its band or moved more than
/// `oracle::MAX_MOVE_PCT`: stake refunded, no stats.
pub const WINNER_VOID_PRICE: u8 = 4;

#[derive(
    AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, Debug, InitSpace,
)]
pub struct Card {
    pub asset: u8,
    /// 0 common, 1 rare, 2 epic, 3 legendary.
    pub rarity: u8,
    /// Table power when the card was minted. Informational only: scoring uses
    /// `power_bps(asset, rarity)`, so older cards follow table changes.
    pub power_bps: u16,
}

impl Card {
    pub fn new(asset: u8, rarity: u8) -> Self {
        Self {
            asset,
            rarity,
            power_bps: power_bps(asset, rarity).unwrap_or_default(),
        }
    }
}

/// Per-player state. PDA seeds: [b"player", authority].
/// Created on the base layer; later delegated to the ER for duels and packs.
#[account]
#[derive(InitSpace)]
pub struct Player {
    pub authority: Pubkey,
    /// cUSDC refunded by `expire_duel`, paid out by `claim_owed`.
    pub owed: u64,
    pub cards: [Card; MAX_CARDS],
    pub card_count: u8,
    pub wins: u32,
    pub losses: u32,
    pub duels_played: u32,
    /// A VRF pack request is in flight; cleared by its callback or cancellation.
    pub pending_pack: bool,
    /// Arena slot of the player's running duel, or `NO_DUEL`.
    pub active_slot: u8,
    /// Opaque VRF request id. Bit 63 marks the refund-reserving namespace.
    pub pack_request_id: u64,
    pub pack_requested_at: i64,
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
    /// While PENDING_VRF: request time. From the callback on: duel start time.
    pub start_ts: i64,
    pub duration_s: u16,
    /// Deck scores in hundredths of a point (100 = a 1 bps move at x1.00).
    pub score_a: i64,
    pub score_b: i64,
    /// 0 tie, 1 player A, 2 player B / bot, 3 void, 4 void (bad price). Valid when status == RESOLVED.
    pub winner: u8,
    /// VRF request id (Arena.nonce at request); the callback must match it.
    pub request_id: u64,
    /// Hydra crank allowed to settle this duel.
    pub crank: Pubkey,
}

/// Shared duel table. PDA seeds: [b"arena"]. Created and delegated once on base,
/// so the ER never has to create accounts during play.
#[account]
#[derive(InitSpace)]
pub struct Arena {
    pub authority: Pubkey,
    /// Reserved cUSDC: 2 × stake per pending/running duel, all unclaimed
    /// `Player.owed` and PACK_PRICE per pending pack. Only the rest is spendable.
    pub committed: u64,
    /// Incremented per duel; feeds the deterministic bot seed.
    pub nonce: u64,
    pub duels: [DuelSlot; ARENA_SLOTS],
    pub bump: u8,
}

impl Arena {
    pub fn reserve(&mut self, amount: u64) -> Result<()> {
        self.committed = self
            .committed
            .checked_add(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        Ok(())
    }

    pub fn release(&mut self, amount: u64) -> Result<()> {
        self.committed = self
            .committed
            .checked_sub(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        Ok(())
    }

    /// Voids an unsettled duel without touching token accounts: releases the
    /// bot's stake; the player's stays reserved as `Player.owed` until `claim_owed`.
    pub fn void_as_owed(&mut self, player: &mut Player, idx: usize, winner: u8) -> Result<()> {
        let stake = self.duels[idx].stake;
        self.import_refunds(player)?;
        self.release(stake)?;
        player.owed = player
            .owed
            .checked_add(stake)
            .ok_or(ErrorCode::MathOverflow)?;
        if player.active_slot as usize == idx {
            player.active_slot = NO_DUEL;
        }
        let d = &mut self.duels[idx];
        d.status = DUEL_RESOLVED;
        d.winner = winner;
        Ok(())
    }

    // The previous program reserved only duel pots. Import a player's old
    // liabilities once, before changing either of them. The old request counter
    // started at zero; moving to the upper half preserves uniqueness without
    // reallocating delegated accounts. Old pack callbacks lack the Arena meta;
    // those requests can still be cancelled after the timeout.
    pub fn import_refunds(&mut self, player: &mut Player) -> Result<()> {
        const RESERVED: u64 = 1 << 63;
        if player.pack_request_id & RESERVED == 0 {
            self.reserve(player.owed)?;
            if player.pending_pack {
                self.reserve(PACK_PRICE)?;
            }
            player.pack_request_id |= RESERVED;
        }
        Ok(())
    }
}

/// Per-wallet faucet usage. PDA seeds: [b"faucet_claim", wallet]. Base layer only.
#[account]
#[derive(InitSpace)]
pub struct FaucetClaim {
    pub claims: u8,
    pub last_claim_ts: i64,
    pub bump: u8,
}
