//! Pure duel logic: scoring (SPEC §5) and the bot deck.

use anchor_lang::prelude::*;

use crate::error::ErrorCode;
use crate::state::*;

const BPS: i128 = 10_000;

/// move_bps = (end - start) * 10000 / start  (truncates toward zero)
pub fn move_bps(start: i64, end: i64) -> Result<i128> {
    require!(start > 0 && end > 0, ErrorCode::InvalidPrice);
    let diff = (end as i128)
        .checked_sub(start as i128)
        .ok_or(ErrorCode::MathOverflow)?;
    diff.checked_mul(BPS)
        .and_then(|v| v.checked_div(start as i128))
        .ok_or(ErrorCode::MathOverflow.into())
}

/// damage = move_bps * direction * power_bps / 10000
pub fn card_damage(card: &Card, direction: i8, start: i64, end: i64) -> Result<i128> {
    move_bps(start, end)?
        .checked_mul(direction as i128)
        .and_then(|v| v.checked_mul(card.power_bps as i128))
        .and_then(|v| v.checked_div(BPS))
        .ok_or(ErrorCode::MathOverflow.into())
}

/// Sum of the three cards' damage.
pub fn deck_score(
    cards: &[Card; DECK_SIZE],
    picks: &[Pick; DECK_SIZE],
    start: &[i64; ASSET_COUNT],
    end: &[i64; ASSET_COUNT],
) -> Result<i64> {
    let mut total: i128 = 0;
    for (card, pick) in cards.iter().zip(picks) {
        let a = card.asset as usize;
        require!(a < ASSET_COUNT, ErrorCode::InvalidAsset);
        total = total
            .checked_add(card_damage(card, pick.direction, start[a], end[a])?)
            .ok_or(ErrorCode::MathOverflow)?;
    }
    i64::try_from(total).map_err(|_| ErrorCode::MathOverflow.into())
}

pub fn winner(score_a: i64, score_b: i64) -> u8 {
    match score_a.cmp(&score_b) {
        std::cmp::Ordering::Greater => WINNER_A,
        std::cmp::Ordering::Less => WINNER_B,
        std::cmp::Ordering::Equal => WINNER_TIE,
    }
}

fn splitmix64(state: &mut u64) -> u64 {
    *state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
    let mut z = *state;
    z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    z ^ (z >> 31)
}

/// Bot deck from 32 bytes of randomness: three distinct assets, common
/// rarity, random direction. `deck_b[i].card_idx == i` (index into cards_b).
pub fn bot_deck(seed: [u8; 32]) -> ([Card; DECK_SIZE], [Pick; DECK_SIZE]) {
    // Mix every 8-byte chunk in sequence (a plain XOR fold would cancel equal chunks).
    let mut state = 0u64;
    for chunk in seed.chunks_exact(8) {
        state ^= u64::from_le_bytes(chunk.try_into().unwrap());
        splitmix64(&mut state);
    }
    let mut assets: [u8; ASSET_COUNT] = [0, 1, 2, 3, 4];
    // Partial Fisher-Yates for the first DECK_SIZE positions.
    for i in 0..DECK_SIZE {
        let j = i + (splitmix64(&mut state) % (ASSET_COUNT - i) as u64) as usize;
        assets.swap(i, j);
    }
    let mut cards = [Card::default(); DECK_SIZE];
    let mut picks = [Pick::default(); DECK_SIZE];
    for i in 0..DECK_SIZE {
        cards[i] = Card::new(assets[i], RARITY_COMMON);
        let direction = if splitmix64(&mut state) & 1 == 0 {
            DIRECTION_LONG
        } else {
            DIRECTION_SHORT
        };
        picks[i] = Pick {
            card_idx: i as u8,
            direction,
        };
    }
    (cards, picks)
}

/// Three pack cards from VRF output: rarity with weights 70/22/7/1 %, uniform asset.
/// Card i uses bytes [8i, 8i+4) for rarity and [8i+4, 8i+8) for the asset.
pub fn pack_cards(randomness: &[u8; 32]) -> [Card; PACK_SIZE] {
    std::array::from_fn(|i| {
        let word = |o: usize| u32::from_le_bytes(randomness[o..o + 4].try_into().unwrap());
        let roll = word(8 * i) % 100;
        let rarity = RARITY_CUMULATIVE_PCT
            .iter()
            .position(|t| roll < *t)
            .unwrap_or(RARITY_LEGENDARY as usize) as u8;
        let asset = (word(8 * i + 4) % ASSET_COUNT as u32) as u8;
        Card::new(asset, rarity)
    })
}

/// Settles a RUNNING duel at `now` (shared by the crank and manual paths).
/// Before the end: error. Within the grace window: score with `end_prices()`.
/// After it: void, both stakes refunded and no stats.
pub fn resolve(
    arena: &mut Arena,
    player: &mut Player,
    idx: usize,
    now: i64,
    end_prices: impl FnOnce() -> Result<[i64; ASSET_COUNT]>,
) -> Result<()> {
    let duel = arena.duels[idx];
    require!(duel.status == DUEL_RUNNING, ErrorCode::DuelNotRunning);
    require_keys_eq!(player.authority, duel.player_a, ErrorCode::WrongPlayer);
    require!(player.active_slot as usize == idx, ErrorCode::WrongPlayer);

    let end_ts = duel
        .start_ts
        .checked_add(duel.duration_s as i64)
        .ok_or(ErrorCode::MathOverflow)?;
    require!(now >= end_ts, ErrorCode::DuelNotFinished);
    let deadline = end_ts
        .checked_add(SETTLE_GRACE_S)
        .ok_or(ErrorCode::MathOverflow)?;

    let (score_a, score_b, result, end) = if now > deadline {
        (0, 0, WINNER_VOID, None)
    } else {
        let end = end_prices()?;
        let a = deck_score(&duel.cards_a, &duel.deck_a, &duel.start_price, &end)?;
        let b = deck_score(&duel.cards_b, &duel.deck_b, &duel.start_price, &end)?;
        (a, b, winner(a, b), Some(end))
    };

    let pot = duel.stake.checked_mul(2).ok_or(ErrorCode::MathOverflow)?;
    let (to_player, to_reserve) = match result {
        WINNER_A => (pot, 0),
        WINNER_B => (0, pot),
        _ => (duel.stake, duel.stake), // tie or void
    };
    player.chips = player
        .chips
        .checked_add(to_player)
        .ok_or(ErrorCode::MathOverflow)?;
    arena.bot_reserve = arena
        .bot_reserve
        .checked_add(to_reserve)
        .ok_or(ErrorCode::MathOverflow)?;

    match result {
        WINNER_A => player.wins = player.wins.checked_add(1).ok_or(ErrorCode::MathOverflow)?,
        WINNER_B => {
            player.losses = player
                .losses
                .checked_add(1)
                .ok_or(ErrorCode::MathOverflow)?
        }
        _ => {}
    }
    if result != WINNER_VOID {
        player.duels_played = player
            .duels_played
            .checked_add(1)
            .ok_or(ErrorCode::MathOverflow)?;
    }
    player.active_slot = NO_DUEL;

    let d = &mut arena.duels[idx];
    d.score_a = score_a;
    d.score_b = score_b;
    d.winner = result;
    d.status = DUEL_RESOLVED;
    msg!(
        "duel settled slot={} a={} b={} winner={}",
        idx,
        score_a,
        score_b,
        result
    );
    // End prices are not stored in the DuelSlot; clients read them from this
    // log to show each card's move and damage (request id pins the duel).
    if let Some(end) = end {
        msg!(
            "duel end prices request={} {} {} {} {} {}",
            duel.request_id,
            end[0],
            end[1],
            end[2],
            end[3],
            end[4]
        );
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn move_and_damage() {
        assert_eq!(move_bps(100, 110).unwrap(), 1_000);
        assert_eq!(move_bps(100, 90).unwrap(), -1_000);
        let legendary = Card::new(0, RARITY_LEGENDARY);
        assert_eq!(
            card_damage(&legendary, DIRECTION_SHORT, 100, 90).unwrap(),
            2_000
        );
        assert_eq!(
            card_damage(&legendary, DIRECTION_LONG, 100, 90).unwrap(),
            -2_000
        );
        assert!(move_bps(0, 10).is_err());
        // No overflow at i64 extremes thanks to i128.
        assert!(move_bps(1, i64::MAX).is_ok());
    }

    #[test]
    fn bot_deck_is_valid_and_deterministic() {
        for n in 0..200u64 {
            let mut seed = [0u8; 32];
            seed[..8].copy_from_slice(&n.wrapping_mul(0x9E37_79B9).to_le_bytes());
            seed[8..16].copy_from_slice(&(n * 7).to_le_bytes());
            let (cards, picks) = bot_deck(seed);
            assert_eq!(bot_deck(seed), (cards, picks));
            for i in 0..DECK_SIZE {
                assert!((cards[i].asset as usize) < ASSET_COUNT);
                assert!(picks[i].direction == 1 || picks[i].direction == -1);
                for j in 0..i {
                    assert_ne!(cards[i].asset, cards[j].asset);
                }
            }
        }
    }

    fn rand_with(rarity_roll: u32, asset_word: u32) -> [u8; 32] {
        let mut r = [0u8; 32];
        for i in 0..PACK_SIZE {
            r[8 * i..8 * i + 4].copy_from_slice(&rarity_roll.to_le_bytes());
            r[8 * i + 4..8 * i + 8].copy_from_slice(&asset_word.to_le_bytes());
        }
        r
    }

    #[test]
    fn bot_deck_depends_on_every_chunk() {
        let base = bot_deck([7; 32]);
        for chunk in 0..4 {
            let differs = (1..=255u8).any(|v| {
                let mut seed = [7u8; 32];
                seed[chunk * 8] = v;
                bot_deck(seed) != base
            });
            assert!(differs, "chunk {chunk} ignored");
        }
        assert_ne!(bot_deck([42; 32]), bot_deck([1; 32]));
    }

    #[test]
    fn pack_rarity_thresholds() {
        for (roll, rarity) in [
            (0, RARITY_COMMON),
            (69, RARITY_COMMON),
            (70, RARITY_RARE),
            (91, RARITY_RARE),
            (92, RARITY_EPIC),
            (98, RARITY_EPIC),
            (99, RARITY_LEGENDARY),
        ] {
            let cards = pack_cards(&rand_with(roll, 3));
            for c in cards {
                assert_eq!(c.rarity, rarity, "roll {roll}");
                assert_eq!(c.power_bps, POWER_BPS_BY_RARITY[rarity as usize]);
                assert_eq!(c.asset, 3);
            }
        }
    }

    #[test]
    fn pack_rarity_distribution_is_70_22_7_1() {
        let mut counts = [0u32; 4];
        for roll in 0..100u32 {
            counts[pack_cards(&rand_with(roll, roll))[0].rarity as usize] += 1;
        }
        assert_eq!(counts, [70, 22, 7, 1]);
    }
}
