//! cUSDC plumbing: canonical addresses and the two transfer directions.
//!
//! Every balance the game touches is a canonical associated token account of
//! `CUSDC_MINT`. On the ER these are the accounts Ephemeral SPL Token projects
//! from delegated eATAs, so the program only uses plain SPL Token CPIs (eSPL
//! "model A"); deposits and withdrawals happen client-side with the eSPL SDK.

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
    /// Vault balance not promised to a running duel.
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

    /// Moves `amount` from the player's token account into the vault. `signer`
    /// is the wallet itself or a session key; a session key must be the token
    /// account's SPL delegate with enough allowance (a valid session alone does
    /// not let it spend tokens).
    pub fn collect(
        &self,
        from: &Account<'info, TokenAccount>,
        signer: &AccountInfo<'info>,
        amount: u64,
    ) -> Result<()> {
        check_spend(from, signer.key, amount)?;
        token::transfer(
            CpiContext::new(
                self.token_program.key(),
                Transfer {
                    from: from.to_account_info(),
                    to: self.vault_ata.to_account_info(),
                    authority: signer.clone(),
                },
            ),
            amount,
        )
    }
}

/// Clear errors before the token program's generic ones.
pub fn check_spend(from: &TokenAccount, signer: &Pubkey, amount: u64) -> Result<()> {
    require!(from.amount >= amount, ErrorCode::InsufficientFunds);
    if from.owner != *signer {
        require!(from.delegate.contains(signer), ErrorCode::NotTokenDelegate);
        require!(
            from.delegated_amount >= amount,
            ErrorCode::InsufficientAllowance
        );
    }
    Ok(())
}
