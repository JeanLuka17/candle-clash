use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::{delegate, ephemeral};
use ephemeral_rollups_sdk::cpi::DelegateConfig;

pub mod duel;
mod error;
pub mod oracle;
pub mod state;

use error::ErrorCode;
pub use state::*;

declare_id!("5jyXbPZm6ZMt4uz3zPBCRGPUE1N5h6KNs8bFKU274UNC");

pub const PLAYER_SEED: &[u8] = b"player";
pub const ARENA_SEED: &[u8] = b"arena";

#[ephemeral]
#[program]
pub mod candle_clash {
    use super::*;

    /// Base layer. Creates the Player PDA with 1000 chips and three common
    /// starter cards (SOL, BTC, ETH).
    pub fn init_player(ctx: Context<InitPlayer>) -> Result<()> {
        let player = &mut ctx.accounts.player;
        player.authority = ctx.accounts.authority.key();
        player.chips = STARTING_CHIPS;
        player.cards = [Card::default(); MAX_CARDS];
        for (i, asset) in [ASSET_SOL, ASSET_BTC, ASSET_ETH].into_iter().enumerate() {
            player.cards[i] = Card::new(asset, RARITY_COMMON);
        }
        player.card_count = 3;
        player.wins = 0;
        player.losses = 0;
        player.duels_played = 0;
        player.pending_pack = false;
        player.active_slot = NO_DUEL;
        player.bump = ctx.bumps.player;
        Ok(())
    }

    /// Base layer. Delegates the caller's Player PDA to the ER.
    /// Optional remaining account: the ER validator identity to pin.
    pub fn delegate_player(ctx: Context<DelegatePlayer>) -> Result<()> {
        let validator = ctx.remaining_accounts.first().map(|a| a.key());
        ctx.accounts.delegate_player(
            &ctx.accounts.authority,
            &[PLAYER_SEED, ctx.accounts.authority.key().as_ref()],
            DelegateConfig {
                validator,
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// Base layer, once. Creates the shared Arena with a bot chip reserve.
    pub fn init_arena(ctx: Context<InitArena>, bot_reserve: u64) -> Result<()> {
        let arena = &mut ctx.accounts.arena;
        arena.authority = ctx.accounts.authority.key();
        arena.bot_reserve = bot_reserve;
        arena.nonce = 0;
        arena.duels = [DuelSlot::default(); ARENA_SLOTS];
        arena.bump = ctx.bumps.arena;
        Ok(())
    }

    /// Base layer, once. Only the arena authority may delegate it (and pick the validator).
    pub fn delegate_arena(ctx: Context<DelegateArena>) -> Result<()> {
        {
            // Read only discriminator + authority: a full Arena overflows the BPF stack.
            let arena = &ctx.accounts.arena;
            require_keys_eq!(*arena.owner, crate::ID, ErrorCode::Unauthorized);
            let data = arena.try_borrow_data()?;
            require!(
                data.len() >= 40 && data[..8] == *Arena::DISCRIMINATOR,
                ErrorCode::Unauthorized
            );
            require!(
                data[8..40] == ctx.accounts.authority.key().to_bytes(),
                ErrorCode::Unauthorized
            );
        }
        let validator = ctx.remaining_accounts.first().map(|a| a.key());
        ctx.accounts.delegate_arena(
            &ctx.accounts.authority,
            &[ARENA_SEED],
            DelegateConfig {
                validator,
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// ER only. Reads and validates the five oracle feeds and returns the raw
    /// prices in asset order (SOL, BTC, ETH, BONK, PEPE).
    pub fn read_prices(ctx: Context<ReadPrices>) -> Result<[i64; ASSET_COUNT]> {
        let now = Clock::get()?.unix_timestamp;
        let prices = ctx.accounts.feeds.read_all(now)?;
        msg!("prices {:?}", prices);
        Ok(prices)
    }

    /// ER. Locks `stake` chips (and the same amount from the bot reserve),
    /// builds the bot deck and records start prices in a free arena slot.
    /// Returns the slot index.
    pub fn start_duel_vs_bot(
        ctx: Context<StartDuelVsBot>,
        picks: [Pick; DECK_SIZE],
        stake: u64,
    ) -> Result<u8> {
        let clock = Clock::get()?;
        let player = &mut ctx.accounts.player;
        let arena = &mut ctx.accounts.arena;

        require!(player.active_slot == NO_DUEL, ErrorCode::AlreadyInDuel);
        require!(stake > 0, ErrorCode::InvalidStake);
        require!(stake <= player.chips, ErrorCode::InsufficientChips);
        require!(arena.bot_reserve >= stake, ErrorCode::ReserveTooLow);

        let mut cards_a = [Card::default(); DECK_SIZE];
        for (i, pick) in picks.iter().enumerate() {
            require!(
                pick.card_idx < player.card_count
                    && (pick.card_idx as usize) < MAX_CARDS
                    && (pick.direction == DIRECTION_LONG || pick.direction == DIRECTION_SHORT),
                ErrorCode::InvalidPick
            );
            require!(
                picks[..i].iter().all(|p| p.card_idx != pick.card_idx),
                ErrorCode::DuplicatePick
            );
            cards_a[i] = player.cards[pick.card_idx as usize];
        }

        let idx = arena
            .duels
            .iter()
            .position(|d| d.status == DUEL_FREE || d.status == DUEL_RESOLVED)
            .ok_or(ErrorCode::NoFreeSlot)?;

        let start_price = ctx.accounts.feeds.read_all(clock.unix_timestamp)?;

        arena.nonce = arena.nonce.checked_add(1).ok_or(ErrorCode::MathOverflow)?;
        let (cards_b, deck_b) =
            duel::bot_deck(duel::bot_seed(&player.authority, arena.nonce, clock.slot));

        player.chips = player
            .chips
            .checked_sub(stake)
            .ok_or(ErrorCode::InsufficientChips)?;
        arena.bot_reserve = arena
            .bot_reserve
            .checked_sub(stake)
            .ok_or(ErrorCode::ReserveTooLow)?;
        player.active_slot = idx as u8;

        arena.duels[idx] = DuelSlot {
            status: DUEL_RUNNING,
            player_a: player.authority,
            player_b: Pubkey::default(),
            deck_a: picks,
            deck_b,
            cards_a,
            cards_b,
            stake,
            start_price,
            start_ts: clock.unix_timestamp,
            duration_s: DUEL_DURATION_S,
            score_a: 0,
            score_b: 0,
            winner: WINNER_TIE,
        };
        msg!("duel started slot={} stake={}", idx, stake);
        Ok(idx as u8)
    }

    /// ER. Permissionless. After `duration_s`, reads end prices, scores both
    /// decks and pays out: winner gets 2*stake, tie refunds both sides.
    /// Past the grace window player A forfeits (no waiting for a good price).
    pub fn settle_duel(ctx: Context<SettleDuel>, slot: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let idx = slot as usize;
        require!(idx < ARENA_SLOTS, ErrorCode::InvalidSlot);

        let arena = &mut ctx.accounts.arena;
        let player = &mut ctx.accounts.player;
        let duel = arena.duels[idx];
        require!(duel.status == DUEL_RUNNING, ErrorCode::DuelNotRunning);
        require_keys_eq!(player.authority, duel.player_a, ErrorCode::WrongPlayer);
        require!(player.active_slot == slot, ErrorCode::WrongPlayer);

        let end_ts = duel
            .start_ts
            .checked_add(duel.duration_s as i64)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(now >= end_ts, ErrorCode::DuelNotFinished);
        let deadline = end_ts
            .checked_add(SETTLE_GRACE_S)
            .ok_or(ErrorCode::MathOverflow)?;

        let (score_a, score_b, winner) = if now > deadline {
            (0, 0, WINNER_B)
        } else {
            let end_price = ctx.accounts.feeds.read_all(now)?;
            let a = duel::deck_score(&duel.cards_a, &duel.deck_a, &duel.start_price, &end_price)?;
            let b = duel::deck_score(&duel.cards_b, &duel.deck_b, &duel.start_price, &end_price)?;
            (a, b, duel::winner(a, b))
        };

        let pot = duel.stake.checked_mul(2).ok_or(ErrorCode::MathOverflow)?;
        let (to_player, to_reserve) = match winner {
            WINNER_A => (pot, 0),
            WINNER_B => (0, pot),
            _ => (duel.stake, duel.stake),
        };
        player.chips = player
            .chips
            .checked_add(to_player)
            .ok_or(ErrorCode::MathOverflow)?;
        arena.bot_reserve = arena
            .bot_reserve
            .checked_add(to_reserve)
            .ok_or(ErrorCode::MathOverflow)?;

        match winner {
            WINNER_A => player.wins = player.wins.checked_add(1).ok_or(ErrorCode::MathOverflow)?,
            WINNER_B => {
                player.losses = player
                    .losses
                    .checked_add(1)
                    .ok_or(ErrorCode::MathOverflow)?
            }
            _ => {}
        }
        player.duels_played = player
            .duels_played
            .checked_add(1)
            .ok_or(ErrorCode::MathOverflow)?;
        player.active_slot = NO_DUEL;

        let d = &mut arena.duels[idx];
        d.score_a = score_a;
        d.score_b = score_b;
        d.winner = winner;
        d.status = DUEL_RESOLVED;
        msg!(
            "duel settled slot={} a={} b={} winner={}",
            slot,
            score_a,
            score_b,
            winner
        );
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitPlayer<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Player::INIT_SPACE,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump
    )]
    pub player: Account<'info, Player>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegatePlayer<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: the caller's Player PDA; delegated as raw account.
    #[account(mut, del, seeds = [PLAYER_SEED, authority.key().as_ref()], bump)]
    pub player: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct InitArena<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Arena::INIT_SPACE,
        seeds = [ARENA_SEED],
        bump
    )]
    pub arena: Box<Account<'info, Arena>>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateArena<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: Arena PDA; authority checked in the handler.
    #[account(mut, del, seeds = [ARENA_SEED], bump)]
    pub arena: UncheckedAccount<'info>,
}

/// The five oracle feeds in asset order. Validated by `oracle::read_price`
/// (key, owner, feed id, posted slot, price > 0, freshness).
#[derive(Accounts)]
pub struct PriceFeeds<'info> {
    /// CHECK: validated by oracle::read_price.
    pub sol_feed: UncheckedAccount<'info>,
    /// CHECK: validated by oracle::read_price.
    pub btc_feed: UncheckedAccount<'info>,
    /// CHECK: validated by oracle::read_price.
    pub eth_feed: UncheckedAccount<'info>,
    /// CHECK: validated by oracle::read_price.
    pub bonk_feed: UncheckedAccount<'info>,
    /// CHECK: validated by oracle::read_price.
    pub pepe_feed: UncheckedAccount<'info>,
}

impl<'info> PriceFeeds<'info> {
    pub fn read_all(&self, now: i64) -> Result<[i64; ASSET_COUNT]> {
        oracle::read_all_prices(
            [
                &self.sol_feed.to_account_info(),
                &self.btc_feed.to_account_info(),
                &self.eth_feed.to_account_info(),
                &self.bonk_feed.to_account_info(),
                &self.pepe_feed.to_account_info(),
            ],
            now,
        )
    }
}

#[derive(Accounts)]
pub struct ReadPrices<'info> {
    pub feeds: PriceFeeds<'info>,
}

#[derive(Accounts)]
pub struct StartDuelVsBot<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump = player.bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    pub feeds: PriceFeeds<'info>,
}

#[derive(Accounts)]
pub struct SettleDuel<'info> {
    /// Anyone (player, frontend, crank) may settle.
    pub payer: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, player.authority.as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    pub feeds: PriceFeeds<'info>,
}
