use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::ephemeral;

mod error;
pub mod oracle;
pub mod state;

pub use state::*;

declare_id!("5jyXbPZm6ZMt4uz3zPBCRGPUE1N5h6KNs8bFKU274UNC");

pub const PLAYER_SEED: &[u8] = b"player";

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
        player.bump = ctx.bumps.player;
        Ok(())
    }

    /// ER only. Reads and validates the five oracle feeds and returns the raw
    /// prices in asset order (SOL, BTC, ETH, BONK, PEPE). Diagnostic for the
    /// client; duels reuse `oracle::read_all_prices`.
    pub fn read_prices(ctx: Context<ReadPrices>) -> Result<[i64; ASSET_COUNT]> {
        let now = Clock::get()?.unix_timestamp;
        let a = &ctx.accounts;
        let prices = oracle::read_all_prices(
            [
                &a.sol_feed.to_account_info(),
                &a.btc_feed.to_account_info(),
                &a.eth_feed.to_account_info(),
                &a.bonk_feed.to_account_info(),
                &a.pepe_feed.to_account_info(),
            ],
            now,
        )?;
        msg!("prices {:?}", prices);
        Ok(prices)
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

/// Feed accounts are validated in `oracle::read_price` (key, owner, data).
#[derive(Accounts)]
pub struct ReadPrices<'info> {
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
