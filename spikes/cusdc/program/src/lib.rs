//! Throwaway spike (devnet only): can a session key, approved as SPL delegate
//! on the ER, move tokens through a program CPI, and can a PDA-owned vault pay
//! back on the ER? Not part of Candle Clash.
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

declare_id!("C69JC1wjLb4VGVLcbdaYk7fWZqia4iyKBSt7687YSTRP");

pub const VAULT_SEED: &[u8] = b"vault";

#[program]
pub mod cusdc_spike {
    use super::*;

    /// Signed only by the delegate (session key): user ATA -> vault ATA.
    pub fn spend(ctx: Context<Spend>, amount: u64) -> Result<()> {
        let from = &ctx.accounts.user_ata;
        require!(
            from.delegate.contains(&ctx.accounts.delegate.key()),
            SpikeError::NotDelegate
        );
        require!(from.delegated_amount >= amount, SpikeError::Allowance);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: from.to_account_info(),
                    to: ctx.accounts.vault_ata.to_account_info(),
                    authority: ctx.accounts.delegate.to_account_info(),
                },
            ),
            amount,
        )?;
        msg!("spent {}", amount);
        Ok(())
    }

    /// Vault ATA -> user ATA, signed by the vault PDA's seeds.
    pub fn payout(ctx: Context<Payout>, amount: u64) -> Result<()> {
        let bump = [ctx.bumps.vault_authority];
        let seeds: &[&[u8]] = &[VAULT_SEED, &bump];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault_ata.to_account_info(),
                    to: ctx.accounts.user_ata.to_account_info(),
                    authority: ctx.accounts.vault_authority.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        msg!("paid {}", amount);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Spend<'info> {
    #[account(mut)]
    pub delegate: Signer<'info>,
    #[account(mut)]
    pub user_ata: Account<'info, TokenAccount>,
    #[account(mut, constraint = vault_ata.owner == vault_authority.key() @ SpikeError::NotVault,
              constraint = vault_ata.mint == user_ata.mint @ SpikeError::NotVault)]
    pub vault_ata: Account<'info, TokenAccount>,
    /// CHECK: PDA, only its address is used.
    #[account(seeds = [VAULT_SEED], bump)]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Payout<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut)]
    pub user_ata: Account<'info, TokenAccount>,
    #[account(mut, constraint = vault_ata.owner == vault_authority.key() @ SpikeError::NotVault)]
    pub vault_ata: Account<'info, TokenAccount>,
    /// CHECK: PDA signer.
    #[account(seeds = [VAULT_SEED], bump)]
    pub vault_authority: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[error_code]
pub enum SpikeError {
    #[msg("signer is not the token delegate")]
    NotDelegate,
    #[msg("allowance too small")]
    Allowance,
    #[msg("not the vault token account")]
    NotVault,
}
