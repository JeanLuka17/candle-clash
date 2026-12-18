//! Opt-in ER practice. All cards are virtual commons; this state has no stake,
//! arena slot, Player, token authority, VRF request or crank.

use anchor_lang::prelude::*;

use crate::error::ErrorCode;
use crate::state::*;
use crate::{duel, oracle};

pub const PRACTICE_SEED: &[u8] = b"tactical_practice_v1";
pub const PRACTICE_RUNNING: u8 = 1;
pub const PRACTICE_FINISHED: u8 = 2;
pub const TURN: u8 = 1;
pub const POWER: u8 = 2;
const DURATION: i64 = 60;
const DEADLINE: i64 = DURATION + 10;
type Prices = [i64; ASSET_COUNT];

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Copy, Clone, Default, Debug, PartialEq)]
pub struct PracticePick {
    pub asset: u8,
    pub direction: i8,
}

#[derive(AnchorSerialize, AnchorDeserialize, InitSpace, Copy, Clone, Default, Debug, PartialEq)]
pub struct PracticeMove {
    /// Zero means unused. Entries are appended in execution order.
    pub kind: u8,
    pub index: u8,
    pub elapsed_s: u8,
    pub prices: [i64; ASSET_COUNT],
}

#[account]
#[derive(InitSpace, Default)]
pub struct TacticalPractice {
    pub authority: Pubkey,
    pub round_id: u64,
    pub status: u8,
    pub start_ts: i64,
    pub start_price: [i64; ASSET_COUNT],
    pub picks: [PracticePick; DECK_SIZE],
    pub bot: [PracticePick; DECK_SIZE],
    pub moves: [PracticeMove; 2],
    pub end_ts: i64,
    pub end_price: [i64; ASSET_COUNT],
    pub score_a: i64,
    pub score_b: i64,
    pub winner: u8,
}

impl TacticalPractice {
    pub fn start(
        &mut self,
        round_id: u64,
        picks: [PracticePick; DECK_SIZE],
        now: i64,
        prices: Prices,
    ) -> Result<()> {
        require!(
            self.round_id.checked_add(1) == Some(round_id),
            ErrorCode::RequestMismatch
        );
        // An abandoned or unscorable practice can never lock the PDA forever.
        if self.status == PRACTICE_RUNNING {
            require!(self.elapsed(now)? > DEADLINE, ErrorCode::AlreadyInDuel);
        }
        require!(oracle::in_band(&prices), ErrorCode::InvalidPrice);
        for (i, pick) in picks.iter().enumerate() {
            require!(
                (pick.asset as usize) < ASSET_COUNT
                    && matches!(pick.direction, DIRECTION_LONG | DIRECTION_SHORT),
                ErrorCode::InvalidPick
            );
            require!(
                picks[..i].iter().all(|p| p.asset != pick.asset),
                ErrorCode::DuplicatePick
            );
        }

        // Public and predictable by design. Never consumes paid VRF randomness.
        let mut seed = self.authority.to_bytes();
        for (byte, id) in seed.iter_mut().zip(round_id.to_le_bytes()) {
            *byte ^= id;
        }
        let (cards, directions) = duel::bot_deck(seed);
        *self = Self {
            authority: self.authority,
            round_id,
            status: PRACTICE_RUNNING,
            start_ts: now,
            start_price: prices,
            picks,
            bot: std::array::from_fn(|i| PracticePick {
                asset: cards[i].asset,
                direction: directions[i].direction,
            }),
            ..Self::default()
        };
        Ok(())
    }

    fn elapsed(&self, now: i64) -> Result<i64> {
        now.checked_sub(self.start_ts)
            .ok_or(ErrorCode::MathOverflow.into())
    }

    fn running(&self, round_id: u64) -> Result<()> {
        require!(self.round_id == round_id, ErrorCode::RequestMismatch);
        require!(self.status == PRACTICE_RUNNING, ErrorCode::DuelNotRunning);
        Ok(())
    }

    // A segment may begin at the start or either action, not necessarily the
    // immediately preceding snapshot. Check every possible anchor.
    fn valid_prices(&self, prices: &Prices) -> bool {
        oracle::can_score(&self.start_price, prices)
            && self
                .moves
                .iter()
                .all(|m| m.kind == 0 || oracle::can_score(&m.prices, prices))
    }

    pub fn play(
        &mut self,
        round_id: u64,
        kind: u8,
        index: u8,
        now: i64,
        prices: Prices,
    ) -> Result<()> {
        self.running(round_id)?;
        let elapsed = self.elapsed(now)?;
        require!(
            (index as usize) < DECK_SIZE && matches!(kind, TURN | POWER),
            ErrorCode::InvalidPracticeMove
        );
        require!(
            (0..DURATION).contains(&elapsed)
                && (kind != TURN || (30..35).contains(&elapsed))
                && self.moves.iter().all(|m| i64::from(m.elapsed_s) <= elapsed),
            ErrorCode::PracticeWindow
        );
        require!(
            self.moves.iter().all(|m| m.kind != kind),
            ErrorCode::InvalidPracticeMove
        );
        require!(self.valid_prices(&prices), ErrorCode::InvalidPrice);
        let slot = self
            .moves
            .iter_mut()
            .find(|m| m.kind == 0)
            .ok_or(ErrorCode::InvalidPracticeMove)?;
        *slot = PracticeMove {
            kind,
            index,
            elapsed_s: elapsed as u8,
            prices,
        };
        Ok(())
    }

    pub fn finish(
        &mut self,
        round_id: u64,
        now: i64,
        read_prices: impl FnOnce() -> Result<Prices>,
    ) -> Result<()> {
        self.running(round_id)?;
        let elapsed = self.elapsed(now)?;
        require!(elapsed >= DURATION, ErrorCode::DuelNotFinished);
        let (end, a, b, winner) = if elapsed > DEADLINE {
            ([0; ASSET_COUNT], 0, 0, WINNER_VOID)
        } else {
            let end = read_prices()?;
            if self.valid_prices(&end) {
                let a = score(&self.picks, &self.start_price, &end, &self.moves)?;
                let b = score(&self.bot, &self.start_price, &end, &[])?;
                (end, a, b, duel::winner(a, b))
            } else {
                (end, 0, 0, WINNER_VOID_PRICE)
            }
        };
        self.end_ts = now;
        self.end_price = end;
        self.score_a = a;
        self.score_b = b;
        self.winner = winner;
        self.status = PRACTICE_FINISHED;
        Ok(())
    }
}

fn score(
    picks: &[PracticePick; DECK_SIZE],
    start: &Prices,
    end: &Prices,
    moves: &[PracticeMove],
) -> Result<i64> {
    let mut total = 0i128;
    for (i, pick) in picks.iter().enumerate() {
        let asset = pick.asset as usize;
        let mut from = start[asset];
        let mut direction = pick.direction;
        let mut powered = false;
        let card = Card::new(pick.asset, RARITY_COMMON);
        // Only a targeted card starts a new segment. Settle the old segment
        // before changing direction or applying a power (no retroactive bonus).
        for action in moves
            .iter()
            .filter(|m| m.kind != 0 && m.index as usize == i)
            .map(Some)
            .chain(std::iter::once(None))
        {
            let to = action.map_or(end[asset], |m| m.prices[asset]);
            let damage = duel::card_damage(&card, direction, from, to)?;
            // All snapshots passed can_score (<= 5%); even BONK x2 is < 150k.
            total += if powered {
                match pick.asset {
                    ASSET_SOL if damage < 0 => damage / 2,
                    ASSET_BTC if damage > 0 => damage * 3 / 2,
                    ASSET_BONK => damage * 2,
                    ASSET_PEPE if damage < 0 => (damage + 500).min(0),
                    _ => damage,
                }
            } else {
                damage
            };
            if let Some(m) = action {
                from = to;
                if m.kind == TURN || pick.asset == ASSET_ETH {
                    direction = -direction;
                } else {
                    powered = true;
                }
            }
        }
    }
    i64::try_from(total).map_err(|_| ErrorCode::MathOverflow.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    const T: i64 = 1_000;
    const P: Prices = [
        6_000_000_000,
        5_000_000_000_000,
        150_000_000_000,
        20_000,
        40_000,
    ];

    fn hand(assets: [u8; DECK_SIZE]) -> [PracticePick; DECK_SIZE] {
        assets.map(|asset| PracticePick {
            asset,
            direction: DIRECTION_LONG,
        })
    }

    fn round(assets: [u8; DECK_SIZE]) -> TacticalPractice {
        let mut game = TacticalPractice {
            authority: Pubkey::new_unique(),
            ..Default::default()
        };
        game.start(1, hand(assets), T, P).unwrap();
        game
    }

    #[test]
    fn no_actions_match_whole_card_scoring_for_both_sides() {
        let end = [
            5_999_000_000,
            5_000_012_000_000,
            150_000_200_000,
            20_003,
            39_999,
        ];
        let mut game = TacticalPractice::default();
        let mut picks = hand([ASSET_BTC, ASSET_BONK, ASSET_PEPE]);
        picks[0].direction = DIRECTION_SHORT;
        for id in 1..=40 {
            game.start(id, picks, T, P).unwrap();
            game.finish(id, T + 60, || Ok(end)).unwrap();
            for (side, actual) in [(picks, game.score_a), (game.bot, game.score_b)] {
                let cards = side.map(|p| Card::new(p.asset, RARITY_COMMON));
                let deck = std::array::from_fn(|i| Pick {
                    card_idx: i as u8,
                    direction: side[i].direction,
                });
                assert_eq!(actual, duel::deck_score(&cards, &deck, &P, &end).unwrap());
            }
            assert_eq!(game.winner, duel::winner(game.score_a, game.score_b));
        }
    }

    #[test]
    fn power_at_start_handles_both_signs_for_every_asset() {
        for (asset, up, down) in [
            (ASSET_SOL, 1440, -720),
            (ASSET_BTC, 2130, -1420),
            (ASSET_ETH, -1400, 1400),
            (ASSET_BONK, 2080, -2080),
            (ASSET_PEPE, 1000, -500),
        ] {
            for (sign, want) in [(1, up), (-1, down)] {
                let mut game = round([(asset + 1) % 5, asset, (asset + 2) % 5]);
                game.play(1, POWER, 1, T, P).unwrap();
                let mut end = P;
                let i = asset as usize;
                end[i] += sign * P[i] / 1000;
                game.finish(1, T + 60, || Ok(end)).unwrap();
                assert_eq!(game.score_a, want, "asset {asset}, sign {sign}");
            }
        }
    }

    #[test]
    fn same_card_locks_each_segment_without_splitting_other_cards() {
        let mut game = round([ASSET_PEPE, ASSET_BTC, ASSET_SOL]);
        let mut moved = P;
        moved[4] += 40;
        moved[1] += P[1] / 100;
        game.play(1, POWER, 0, T + 10, moved).unwrap();
        game.play(1, TURN, 0, T + 30, P).unwrap();
        moved[1] = P[1];
        game.finish(1, T + 60, || Ok(moved)).unwrap();
        // PEPE: +1000 locked, then -999+500, then SHORT -1000+500.
        // BTC's 1% excursion must not create an intermediate rounding gain.
        assert_eq!(game.score_a, 1);
        assert_eq!(game.end_price, moved);
    }

    #[test]
    fn turn_then_eth_power_flips_twice_and_keeps_prior_points() {
        let mut game = round([ASSET_SOL, ASSET_BTC, ASSET_ETH]);
        let mut up = P;
        up[2] += P[2] / 1000;
        game.play(1, TURN, 2, T + 34, up).unwrap();
        game.play(1, POWER, 2, T + 59, P).unwrap();
        game.finish(1, T + 70, || Ok(up)).unwrap();
        assert_eq!(game.score_a, 1400 + 1398 + 1400);
    }

    #[test]
    fn invalid_decks_and_snapshots_cannot_start_practice() {
        let mut game = TacticalPractice::default();
        let mut picks = hand([0, 1, 2]);
        for bad in [hand([0, 1, 0]), hand([0, 255, 2])] {
            assert!(game.start(1, bad, T, P).is_err());
        }
        assert!(game.start(1, picks, T, [0; ASSET_COUNT]).is_err());
        for bad in [0, 2, -2, i8::MIN] {
            picks[1].direction = bad;
            assert!(game.start(1, picks, T, P).is_err());
        }
        assert_eq!(game.round_id, 0);
    }

    #[test]
    fn moves_are_single_use_ordered_and_bound_to_round_and_clock() {
        let mut game = round([0, 1, 2]);
        for (id, kind, index, elapsed) in [
            (2, POWER, 0, 1),
            (1, 0, 0, 1),
            (1, 3, 0, 1),
            (1, POWER, 3, 1),
            (1, POWER, 0, -1),
            (1, POWER, 0, 60),
            (1, TURN, 0, 29),
            (1, TURN, 0, 35),
        ] {
            assert!(game.play(id, kind, index, T + elapsed, P).is_err());
        }
        assert_eq!(game.moves, [PracticeMove::default(); 2]);
        game.play(1, TURN, 0, T + 30, P).unwrap();
        assert!(game.play(1, TURN, 1, T + 31, P).is_err());
        assert!(game.play(1, POWER, 0, T + 29, P).is_err());
        game.play(1, POWER, 1, T + 30, P).unwrap();
        assert!(game.play(1, POWER, 2, T + 31, P).is_err());
        assert!(game.finish(1, T + 59, || unreachable!()).is_err());
        assert!(game.finish(2, T + 60, || unreachable!()).is_err());
        game.finish(1, T + 60, || Ok(P)).unwrap();
        assert_eq!(game.winner, WINNER_TIE);
        assert!(game.finish(1, T + 60, || unreachable!()).is_err());
        assert!(game.play(1, TURN, 0, T + 30, P).is_err());
        assert!(game.start(1, game.picks, T + 61, P).is_err());
        game.start(2, game.picks, T + 61, P).unwrap();
        assert!(game.play(1, POWER, 0, T + 62, P).is_err());
        assert_eq!(game.moves, [PracticeMove::default(); 2]);
        assert_eq!(game.end_ts, 0);
    }

    #[test]
    fn price_faults_check_every_feed_and_every_segment_anchor() {
        let mut game = round([0, 1, 2]);
        let mut low = P;
        low[4] -= 1600; // -4% on an unused asset
        let mut high = P;
        high[4] += 1600; // +4% from start but >5% from the first action
        game.play(1, POWER, 1, T + 10, low).unwrap();
        assert!(game.play(1, TURN, 0, T + 30, high).is_err());
        game.play(1, TURN, 0, T + 30, P).unwrap();
        assert!(game
            .finish(1, T + 60, || err!(ErrorCode::StalePrice))
            .is_err());
        assert_eq!(game.status, PRACTICE_RUNNING);
        game.finish(1, T + 61, || Ok(high)).unwrap();
        assert_eq!(
            (game.winner, game.score_a, game.score_b),
            (WINNER_VOID_PRICE, 0, 0)
        );
    }

    #[test]
    fn expired_practice_can_be_voided_or_replaced_without_a_crank() {
        let mut game = round([0, 1, 2]);
        assert!(game.start(2, game.picks, T + 70, P).is_err());
        game.start(2, game.picks, T + 71, P).unwrap();
        game.finish(2, T + 142, || unreachable!()).unwrap();
        assert_eq!(game.winner, WINNER_VOID);
        assert_eq!(game.status, PRACTICE_FINISHED);
    }

    #[test]
    fn anchor_requires_the_owner_signature_and_only_the_practice_pda() {
        let game = round([0, 1, 2]);
        let owner = game.authority;
        let practice = Pubkey::find_program_address(&[PRACTICE_SEED, owner.as_ref()], &crate::ID).0;
        let mut data = vec![0; 8 + TacticalPractice::INIT_SPACE];
        game.try_serialize(&mut data.as_mut_slice()).unwrap();
        assert!(Player::try_deserialize(&mut data.as_slice()).is_err());
        assert!(Arena::try_deserialize(&mut data.as_slice()).is_err());

        // Exercise the generated Accounts checks without invoking the program.
        // Feed contents are checked separately by the handler.
        let accepts = |signer: Pubkey, signed: bool, address: Pubkey, mut bytes: Vec<u8>| {
            let (mut a, mut b, mut c) = (1, 1, 1);
            let authority =
                AccountInfo::new(&signer, signed, false, &mut a, &mut [], &crate::ID, false);
            let account =
                AccountInfo::new(&address, false, true, &mut b, &mut bytes, &crate::ID, false);
            let feed = AccountInfo::new(
                &oracle::FEEDS[0],
                false,
                false,
                &mut c,
                &mut [],
                &oracle::ORACLE_PROGRAM_ID,
                false,
            );
            let mut infos = vec![authority, account];
            infos.resize(2 + ASSET_COUNT, feed);
            crate::TacticalRound::try_accounts(
                &crate::ID,
                &mut infos.as_slice(),
                &[],
                &mut Default::default(),
                &mut Default::default(),
            )
            .is_ok()
        };
        assert!(accepts(owner, true, practice, data.clone()));
        assert!(!accepts(owner, false, practice, data.clone()));
        assert!(!accepts(Pubkey::new_unique(), true, practice, data.clone()));
        assert!(!accepts(
            owner,
            true,
            crate::player_address(&owner),
            data.clone()
        ));
        assert!(!accepts(owner, true, crate::arena_address(), data.clone()));
        data[..8].copy_from_slice(Player::DISCRIMINATOR);
        assert!(!accepts(owner, true, practice, data));
    }
}
