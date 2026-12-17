//! cUSDC plumbing: canonical addresses and the two transfer directions.
//!
//! Every balance the game touches is a canonical associated token account of
//! `CUSDC_MINT`. On the ER these are the accounts Ephemeral SPL Token projects
//! from delegated eATAs, so the program only uses plain SPL Token CPIs (eSPL
//! "model A"); deposits and withdrawals happen client-side with the eSPL SDK.
//!
//! A player's money on the table sits in their **game account**: the token
//! account of the `[GAME_SEED, wallet]` PDA. The wallet deposits into it with a
//! plain eSPL transfer and never grants any SPL approval; only this program can
//! move it (PDA signature), for packs and stakes. No key, session keys
//! included, has token authority over it.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::error::ErrorCode;

/// Test token, 6 decimals. Mint authority is the deployer's devnet wallet.
pub const CUSDC_MINT: Pubkey = pubkey!("7ieX6FcZux8ZH3YaqwvEzr325etxCHQHbPq8M93FMFLr");
pub const ASSOCIATED_TOKEN_PROGRAM_ID: Pubkey =
    pubkey!("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");

/// Signs payouts from the table vault (the bot's bankroll).
pub const TABLE_VAULT_SEED: &[u8] = b"table_vault";
/// Owns the faucet's base-layer token account.
pub const FAUCET_SEED: &[u8] = b"faucet";
/// `[GAME_SEED, wallet]`: owns the player's game account (their table balance).
pub const GAME_SEED: &[u8] = b"game";

/// Canonical ATA of `owner` for cUSDC.
pub fn ata_address(owner: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[owner.as_ref(), token::ID.as_ref(), CUSDC_MINT.as_ref()],
        &ASSOCIATED_TOKEN_PROGRAM_ID,
    )
    .0
}

pub fn table_vault_address() -> Pubkey {
    Pubkey::find_program_address(&[TABLE_VAULT_SEED], &crate::ID).0
}

/// The table vault's token account (delegated to the ER by the setup script).
pub fn vault_ata_address() -> Pubkey {
    ata_address(&table_vault_address())
}

/// The PDA that owns `wallet`'s game account.
pub fn game_address(wallet: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[GAME_SEED, wallet.as_ref()], &crate::ID).0
}

/// `wallet`'s game account: their cUSDC on the table.
pub fn game_ata_address(wallet: &Pubkey) -> Pubkey {
    ata_address(&game_address(wallet))
}

pub fn faucet_address() -> Pubkey {
    Pubkey::find_program_address(&[FAUCET_SEED], &crate::ID).0
}

/// The vault side of every money-moving instruction. Order matters for the
/// settle crank (see `scheduled_settle`).
#[derive(Accounts)]
pub struct TableVault<'info> {
    #[account(mut, address = vault_ata_address() @ ErrorCode::InvalidTokenAccount)]
    pub vault_ata: Box<Account<'info, TokenAccount>>,
    /// CHECK: PDA that owns `vault_ata`; only signs via seeds.
    #[account(seeds = [TABLE_VAULT_SEED], bump)]
    pub table_vault: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

impl<'info> TableVault<'info> {
    /// Vault balance not promised to duel payouts or refunds.
    pub fn free_balance(&self, committed: u64) -> u64 {
        self.vault_ata.amount.saturating_sub(committed)
    }

    /// Pays `amount` from the vault to `to`, signed by the vault PDA.
    pub fn pay(&self, to: &Account<'info, TokenAccount>, amount: u64, bump: u8) -> Result<()> {
        if amount == 0 {
            return Ok(());
        }
        token::transfer(
            CpiContext::new_with_signer(
                self.token_program.key(),
                Transfer {
                    from: self.vault_ata.to_account_info(),
                    to: to.to_account_info(),
                    authority: self.table_vault.to_account_info(),
                },
                &[&[TABLE_VAULT_SEED, &[bump]]],
            ),
            amount,
        )
    }

    /// Moves `amount` from `wallet`'s game account into the vault, signed by
    /// the game PDA (`game`, bump `game_bump`). The caller has already checked
    /// that the signer is the wallet or its session key.
    pub fn collect(
        &self,
        from: &Account<'info, TokenAccount>,
        game: &AccountInfo<'info>,
        wallet: &Pubkey,
        game_bump: u8,
        amount: u64,
    ) -> Result<()> {
        require!(from.amount >= amount, ErrorCode::InsufficientFunds);
        token::transfer(
            CpiContext::new_with_signer(
                self.token_program.key(),
                Transfer {
                    from: from.to_account_info(),
                    to: self.vault_ata.to_account_info(),
                    authority: game.clone(),
                },
                &[&[GAME_SEED, wallet.as_ref(), &[game_bump]]],
            ),
            amount,
        )
    }
}
