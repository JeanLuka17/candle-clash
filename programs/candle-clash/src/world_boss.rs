//! Shared, non-monetary raid. Hydra scores eight possible predictions once;
//! a wallet can materialize its immutable receipt later, even after the event.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::sysvar::SysvarId;
use anchor_lang::InstructionData;
use ephemeral_rollups_sdk::crank::hydra::{
    ephemeral as hydra_cpi, find_ephemeral_crank_pda, CreateArgs,
};
use ephemeral_rollups_sdk::ephemeral_accounts::rent as ephemeral_rent;
use hydra_api::instruction::{SchedMeta, ScheduledIx};
use hydra_api::state::{crank_account_size, region_len_for};

use crate::error::ErrorCode;
use crate::{
    duel, instruction, oracle, BossRoundCallback, Card, ASSET_COUNT, ER_SLOTS_PER_SEC,
    RARITY_COMMON, VRF_TIMEOUT_S,
};

pub const BOSS_SEED: &[u8] = b"world_boss_v1";
pub const CONTRIBUTION_SEED: &[u8] = b"boss_contribution_v1";
pub const ROUNDS: usize = 12;
pub const MAX_HP: u32 = 12_000;
pub const MAX_DAMAGE: u32 = 2_000;
pub const MAX_PLAYERS: u16 = 1_024;
pub const JOIN_S: i64 = 20;
pub const START_S: i64 = JOIN_S + oracle::MAX_PRICE_AGE_SECONDS;
pub const DURATION_S: i64 = 60;
pub const RETRY_S: i64 = 3;

pub const READY: u8 = 0;
pub const PENDING: u8 = 1;
pub const OPEN: u8 = 2;
pub const RUNNING: u8 = 3;
pub const SETTLED: u8 = 4;
pub const VOID: u8 = 5;
pub const DEFEATED: u8 = 6;
pub const ESCAPED: u8 = 7;

const CRANK_METAS: usize = ASSET_COUNT + 2;
const CRANK_DATA_LEN: usize = 8 + 8;

pub fn crank_fund() -> Result<u64> {
    let size = crank_account_size(region_len_for(CRANK_METAS, CRANK_DATA_LEN));
    ephemeral_rent(size as u32)
        .checked_mul(ROUNDS as u64)
        .ok_or(ErrorCode::MathOverflow.into())
}

fn crank_seed(round_id: u64) -> [u8; 32] {
    let mut seed = [0; 32];
    seed[..4].copy_from_slice(b"boss");
    seed[4..12].copy_from_slice(&round_id.to_le_bytes());
    seed
}

pub fn crank_address(boss: &Pubkey, round_id: u64) -> Pubkey {
    let (key, _) = find_ephemeral_crank_pda(&boss.to_bytes(), &crank_seed(round_id));
    Pubkey::new_from_array(key.to_bytes())
}

fn scheduled_tick(boss: Pubkey, round_id: u64) -> ([SchedMeta; CRANK_METAS], Vec<u8>) {
    let feeds = oracle::FEEDS;
    (
        [
            SchedMeta::writable(boss.to_bytes()),
            SchedMeta::readonly(feeds[0].to_bytes()),
            SchedMeta::readonly(feeds[1].to_bytes()),
            SchedMeta::readonly(feeds[2].to_bytes()),
            SchedMeta::readonly(feeds[3].to_bytes()),
            SchedMeta::readonly(feeds[4].to_bytes()),
            SchedMeta::readonly(Instructions::id().to_bytes()),
        ],
        instruction::CrankBossRound { round_id }.data(),
    )
}

pub fn schedule(accounts: &BossRoundCallback, bump: u8, slot: u64) -> Result<()> {
    let boss = &accounts.boss;
    let (metas, data) = scheduled_tick(boss.key(), boss.round_id);
    // One trigger per approximate second, starting early. Clock, not slot
    // cadence, gates both captures. No wallet account is needed by Hydra.
    let start_slot = slot
        .checked_add(JOIN_S as u64 * ER_SLOTS_PER_SEC)
        .ok_or(ErrorCode::MathOverflow)?;
    hydra_cpi::create(
        &boss.to_account_info(),
        &accounts.crank.to_account_info(),
        &accounts.vault.to_account_info(),
        &accounts.magic_program.to_account_info(),
        &CreateArgs {
            seed: crank_seed(boss.round_id),
            authority: boss.key().to_bytes(),
            start_slot,
            interval_slots: ER_SLOTS_PER_SEC,
            remaining: 90,
            priority_tip: 0,
            cu_limit: 0,
            scheduled: &[ScheduledIx {
                program_id: crate::ID.to_bytes(),
                metas: &metas,
                data: &data,
            }],
        },
        &[&[BOSS_SEED, &boss.event_id.to_le_bytes(), &[bump]]],
    )?;
    Ok(())
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct BossResult {
    pub valid: bool,
    pub damage: [u32; 8],
    /// The first `bonus[mask]` entries of a mask get one extra HP of damage.
    pub bonus: [u16; 8],
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct BossRank {
    pub authority: Pubkey,
    pub total_damage: u32,
}

#[account]
#[derive(InitSpace, Default)]
pub struct WorldBoss {
    pub event_id: u64,
    pub authority: Pubkey,
    pub validator: Pubkey,
    pub max_hp: u32,
    pub hp: u32,
    pub status: u8,
    pub round_id: u64,
    pub phase: u8,
    pub attack: u8,
    pub assets: [u8; 3],
    pub requested_at: i64,
    pub locks_at: i64,
    pub start_ts: i64,
    pub end_ts: i64,
    pub start_price: [i64; ASSET_COUNT],
    pub end_price: [i64; ASSET_COUNT],
    pub crank: Pubkey,
    pub participants: u16,
    pub counts: [u16; 8],
    pub round_damage: u32,
    pub results: [BossResult; ROUNDS],
    pub top: [BossRank; 5],
}

#[account]
#[derive(InitSpace, Default)]
pub struct BossContribution {
    pub event_id: u64,
    pub authority: Pubkey,
    pub validator: Pubkey,
    pub round_id: u64,
    pub directions: [i8; 3],
    pub ordinal: u16,
    pub settled_round_id: u64,
    pub last_damage: u32,
    pub total_damage: u32,
    pub rounds_played: u8,
    pub xp: u32,
    pub badge: bool,
}

type Prices = [i64; ASSET_COUNT];

fn prediction_mask(directions: [i8; 3]) -> Result<usize> {
    let mut mask = 0;
    for (i, direction) in directions.into_iter().enumerate() {
        match direction {
            1 => mask |= 1 << i,
            -1 => (),
            _ => return err!(ErrorCode::InvalidPick),
        }
    }
    Ok(mask)
}

impl WorldBoss {
    pub fn request(&mut self, round_id: u64, crank: Pubkey, now: i64) -> Result<()> {
        require!(
            matches!(self.status, READY | SETTLED | VOID)
                && self.hp > 0
                && round_id <= ROUNDS as u64
                && self.round_id.checked_add(1) == Some(round_id),
            ErrorCode::InvalidBossRound
        );
        self.round_id = round_id;
        self.status = PENDING;
        self.crank = crank;
        self.requested_at = now;
        self.phase = if self.hp > 2 * MAX_HP / 3 {
            1
        } else if self.hp > MAX_HP / 3 {
            2
        } else {
            3
        };
        self.attack = 0;
        self.assets = [0; 3];
        self.locks_at = 0;
        self.start_ts = 0;
        self.end_ts = 0;
        self.start_price = [0; ASSET_COUNT];
        self.end_price = [0; ASSET_COUNT];
        self.participants = 0;
        self.counts = [0; 8];
        self.round_damage = 0;
        Ok(())
    }

    pub fn open(&mut self, round_id: u64, randomness: [u8; 32], now: i64) -> Result<()> {
        require!(
            self.status == PENDING && self.round_id == round_id,
            ErrorCode::RequestMismatch
        );
        require!(
            now >= self.requested_at && now < self.requested_at.saturating_add(VRF_TIMEOUT_S),
            ErrorCode::BossWindow
        );
        let (cards, _) = duel::bot_deck(randomness);
        self.assets = cards.map(|c| c.asset);
        self.attack = randomness[31] % 3;
        self.locks_at = now.checked_add(JOIN_S).ok_or(ErrorCode::MathOverflow)?;
        // Even the oldest acceptable feed must post-date every commitment.
        self.start_ts = now.checked_add(START_S).ok_or(ErrorCode::MathOverflow)?;
        self.end_ts = self
            .start_ts
            .checked_add(DURATION_S)
            .ok_or(ErrorCode::MathOverflow)?;
        self.status = OPEN;
        Ok(())
    }

    pub fn commit(
        &mut self,
        entry: &mut BossContribution,
        round_id: u64,
        directions: [i8; 3],
        now: i64,
    ) -> Result<()> {
        require!(
            self.status == OPEN && self.round_id == round_id,
            ErrorCode::InvalidBossRound
        );
        require!(
            now >= self.locks_at.saturating_sub(JOIN_S) && now < self.locks_at,
            ErrorCode::BossWindow
        );
        require!(entry.round_id < round_id, ErrorCode::BossAlreadyCommitted);
        require!(self.participants < MAX_PLAYERS, ErrorCode::BossRoundFull);
        let mask = prediction_mask(directions)?;
        self.sync(entry)?;
        entry.round_id = round_id;
        entry.directions = directions;
        entry.ordinal = self.counts[mask];
        self.counts[mask] += 1;
        self.participants += 1;
        Ok(())
    }

    /// This is the only path that credits a wallet. It never reads live prices.
    pub fn sync(&mut self, entry: &mut BossContribution) -> Result<()> {
        require!(
            entry.event_id == self.event_id && entry.validator == self.validator,
            ErrorCode::InvalidBossEvent
        );
        if entry.round_id == entry.settled_round_id {
            return Ok(());
        }
        require!(
            entry.round_id > 0
                && entry.round_id <= self.round_id
                && entry.round_id <= ROUNDS as u64,
            ErrorCode::InvalidBossRound
        );
        if entry.round_id == self.round_id && matches!(self.status, OPEN | RUNNING | PENDING) {
            return Ok(());
        }
        let result = &self.results[entry.round_id as usize - 1];
        entry.settled_round_id = entry.round_id;
        entry.last_damage = 0;
        if !result.valid {
            return Ok(());
        }
        let mask = prediction_mask(entry.directions)?;
        let damage = result.damage[mask] + u32::from(entry.ordinal < result.bonus[mask]);
        entry.last_damage = damage;
        // At most ROUNDS credits and MAX_HP damage across the entire event.
        entry.rounds_played += 1;
        entry.total_damage += damage;
        entry.xp += 10 + damage / 10;
        entry.badge = entry.total_damage >= 1_000;
        if damage > 0 {
            self.rank(entry);
        }
        Ok(())
    }

    fn rank(&mut self, entry: &BossContribution) {
        let update = BossRank {
            authority: entry.authority,
            total_damage: entry.total_damage,
        };
        // In-place insertion; a returning player's total can only improve.
        let mut next = update;
        for row in &mut self.top {
            if row.authority == update.authority {
                *row = next;
                break;
            }
            if next.total_damage > row.total_damage
                || (next.total_damage == row.total_damage && next.authority < row.authority)
            {
                std::mem::swap(row, &mut next);
            }
        }
    }

    pub fn expire(&mut self, round_id: u64, now: i64) -> Result<()> {
        require!(self.round_id == round_id, ErrorCode::InvalidBossRound);
        let expired = match self.status {
            PENDING => now >= self.requested_at.saturating_add(VRF_TIMEOUT_S),
            OPEN => now > self.start_ts.saturating_add(RETRY_S),
            RUNNING => now > self.end_ts.saturating_add(RETRY_S),
            _ => return err!(ErrorCode::InvalidBossRound),
        };
        require!(expired, ErrorCode::BossWindow);
        self.finish(false);
        Ok(())
    }

    fn finish(&mut self, valid: bool) {
        self.status = if self.hp == 0 {
            DEFEATED
        } else if self.round_id == ROUNDS as u64 {
            ESCAPED
        } else if valid {
            SETTLED
        } else {
            VOID
        };
    }

    /// Called only after hydra_crank_caller authenticates the trigger. Retries
    /// use the same absolute targets, never the timestamp of a delayed tick.
    pub fn tick(
        &mut self,
        round_id: u64,
        caller: Pubkey,
        now: i64,
        read: impl FnOnce() -> Result<Prices>,
    ) -> Result<()> {
        if self.round_id != round_id || !matches!(self.status, OPEN | RUNNING) {
            return Ok(());
        }
        require_keys_eq!(caller, self.crank, ErrorCode::InvalidCrank);
        let target = if self.status == OPEN {
            self.start_ts
        } else {
            self.end_ts
        };
        if now < target {
            return Ok(());
        }
        if now > target.saturating_add(RETRY_S) {
            return self.expire(round_id, now);
        }
        // Failed reads roll back the tick. A valid but anomalous snapshot
        // immediately voids the round rather than waiting for a better price.
        let prices = read()?;
        if self.status == OPEN {
            self.start_price = prices;
            if oracle::in_band(&prices) {
                self.status = RUNNING;
            } else {
                self.finish(false);
            }
        } else {
            self.end_price = prices;
            if !oracle::can_score(&self.start_price, &prices) {
                self.finish(false);
                return Ok(());
            }
            let result = self.score()?;
            self.results[round_id as usize - 1] = result;
            self.hp -= self.round_damage;
            self.finish(true);
        }
        Ok(())
    }

    fn score(&mut self) -> Result<BossResult> {
        let mut moves = [0i128; 3];
        for (i, &asset) in self.assets.iter().enumerate() {
            let a = asset as usize;
            require!(a < ASSET_COUNT, ErrorCode::InvalidAsset);
            moves[i] = duel::card_damage(
                &Card::new(asset, RARITY_COMMON),
                1,
                self.start_price[a],
                self.end_price[a],
            )?;
        }
        let mut raw = [0u32; 8];
        let mut total = 0u32;
        for (mask, value) in raw.iter_mut().enumerate() {
            if self.counts[mask] == 0 {
                continue;
            }
            let mut hits = 0;
            let mut damage = 0;
            for (i, &delta) in moves.iter().enumerate() {
                let d = if mask & (1 << i) != 0 { delta } else { -delta };
                if d > 0 {
                    hits += 1;
                    damage += if self.attack == 0 && i == 0 { 2 * d } else { d };
                }
            }
            damage = match self.attack {
                1 if hits < 2 => 0,
                2 if hits == 3 => damage * 2,
                2 => damage / 2,
                _ => damage,
            };
            damage = damage * (self.phase as i128 + 3) / 4;
            *value = damage.min(MAX_DAMAGE as i128) as u32;
            // MAX_PLAYERS * MAX_DAMAGE fits u32.
            total += *value * u32::from(self.counts[mask]);
        }
        self.round_damage = total.min(self.hp);
        Ok(apportion(raw, self.counts, total, self.round_damage))
    }
}

/// Proportional overkill, with deterministic integer rounding by mask then
/// pre-committed ordinal. Sum of all wallet receipts == HP actually removed.
fn apportion(raw: [u32; 8], counts: [u16; 8], total: u32, applied: u32) -> BossResult {
    let mut result = BossResult {
        valid: true,
        ..BossResult::default()
    };
    if total == 0 {
        return result;
    }
    let mut prefix = 0u64;
    let mut previous = 0;
    for (i, &count) in counts.iter().enumerate() {
        if count == 0 {
            continue;
        }
        prefix += u64::from(raw[i]) * u64::from(count);
        let through = prefix * u64::from(applied) / u64::from(total);
        let group = (through - previous) as u32;
        result.damage[i] = group / u32::from(count);
        result.bonus[i] = (group % u32::from(count)) as u16;
        previous = through;
    }
    result
}

#[cfg(test)]
mod tests;
