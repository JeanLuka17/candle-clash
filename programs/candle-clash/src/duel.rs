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

/// Deterministic, NOT unpredictable seed. Day 3 replaces it with VRF output.
pub fn bot_seed(player: &Pubkey, nonce: u64, slot: u64) -> [u8; 32] {
    let mut seed = player.to_bytes();
    for (i, b) in nonce
        .to_le_bytes()
        .iter()
        .chain(slot.to_le_bytes().iter())
        .enumerate()
    {
        seed[i] ^= b;
    }
    seed
}

/// Bot deck from 32 bytes of randomness: three distinct assets, common
/// rarity, random direction. `deck_b[i].card_idx == i` (index into cards_b).
pub fn bot_deck(seed: [u8; 32]) -> ([Card; DECK_SIZE], [Pick; DECK_SIZE]) {
    let mut state = seed.chunks_exact(8).fold(0u64, |acc, c| {
        acc ^ u64::from_le_bytes(c.try_into().unwrap())
    });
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
            let seed = bot_seed(&Pubkey::new_unique(), n, n * 7);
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
}
