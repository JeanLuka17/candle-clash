use anchor_lang::prelude::*;
use anchor_lang::solana_program::sysvar::SysvarId;
use anchor_lang::system_program::{transfer, Transfer};
use anchor_spl::token::{self as spl, Token, TokenAccount};
use ephemeral_rollups_sdk::anchor::{delegate, ephemeral, vrf, vrf_callback};
use ephemeral_rollups_sdk::consts::{EPHEMERAL_VAULT_ID, MAGIC_PROGRAM_ID};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::crank::hydra::{
    ephemeral as hydra_cpi, find_ephemeral_crank_pda, hydra_crank_caller, CreateArgs,
};
use ephemeral_rollups_sdk::ephemeral_accounts::rent as ephemeral_rent;
use ephemeral_rollups_sdk::vrf::consts::{program_identity_pubkey, DEFAULT_EPHEMERAL_QUEUE};
use ephemeral_rollups_sdk::vrf::instructions::{
    create_request_randomness_ix_const, RequestRandomnessParams,
};
use ephemeral_rollups_sdk::vrf::types::SerializableAccountMeta;
use hydra_api::instruction::{SchedMeta, ScheduledIx};
use hydra_api::state::{crank_account_size, region_len_for};
use session_keys::{session_auth_or, Session, SessionError, SessionTokenV2};

pub mod cusdc;
pub mod duel;
mod error;
pub mod oracle;
pub mod state;
pub mod tactical;
pub mod world_boss;

pub use cusdc::*;
use error::ErrorCode;
pub use state::*;
pub use tactical::{PracticePick, TacticalPractice, PRACTICE_SEED};
pub use world_boss::{
    BossContribution, BossRank, BossResult, WorldBoss, BOSS_SEED, CONTRIBUTION_SEED,
};

// cUSDC edition: a separate program from the chips edition (5jyX…), with its own Arena.
declare_id!("3G3C6WuV1bTQgFAF7aWvviJ1ngz9rtMuexktfbrjziw6");

pub const PLAYER_SEED: &[u8] = b"player";
pub const ARENA_SEED: &[u8] = b"arena";
pub const FAUCET_CLAIM_SEED: &[u8] = b"faucet_claim";

/// Scoped VRF requester identity, derived at compile time (SDK 0.18+).
const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);

/// Accounts of the scheduled `crank_settle_duel`: player, arena, 5 feeds, ix sysvar,
/// player game account, vault token account, vault PDA, token program.
pub const SETTLE_CRANK_METAS: usize = 3 + ASSET_COUNT + 4;
/// 8-byte discriminator + `slot: u8`.
pub const SETTLE_CRANK_DATA_LEN: usize = 9;

/// Ephemeral rent the Arena pays per settle crank.
pub fn settle_crank_rent() -> u64 {
    ephemeral_rent(
        crank_account_size(region_len_for(SETTLE_CRANK_METAS, SETTLE_CRANK_DATA_LEN)) as u32,
    )
}

/// Crank seed for one duel: unique per (slot, request id).
pub fn crank_seed(slot: u8, request_id: u64) -> [u8; 32] {
    let mut seed = [0u8; 32];
    seed[0] = b'd';
    seed[1] = slot;
    seed[2..10].copy_from_slice(&request_id.to_le_bytes());
    seed
}

/// Settle crank PDA: `[b"crank", arena, seed]` under the Hydra ephemeral program.
pub fn settle_crank_address(arena: &Pubkey, slot: u8, request_id: u64) -> Pubkey {
    let (crank, _) = find_ephemeral_crank_pda(&arena.to_bytes(), &crank_seed(slot, request_id));
    Pubkey::new_from_array(crank.to_bytes())
}

pub fn player_address(authority: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[PLAYER_SEED, authority.as_ref()], &crate::ID).0
}

// An address constraint also puts the PDA in the IDL for existing clients
// that resolve fixed addresses but do not derive PDAs.
pub fn arena_address() -> Pubkey {
    Pubkey::find_program_address(&[ARENA_SEED], &crate::ID).0
}

/// The instruction the crank runs, byte-for-byte as stored in the crank.
/// No signers and no crank account (Hydra rules); the ix sysvar authenticates.
fn scheduled_settle(
    authority: &Pubkey,
    arena: &Pubkey,
    slot: u8,
) -> ([SchedMeta; SETTLE_CRANK_METAS], Vec<u8>) {
    let f = &oracle::FEEDS;
    (
        [
            SchedMeta::writable(player_address(authority).to_bytes()),
            SchedMeta::writable(arena.to_bytes()),
            SchedMeta::readonly(f[0].to_bytes()),
            SchedMeta::readonly(f[1].to_bytes()),
            SchedMeta::readonly(f[2].to_bytes()),
            SchedMeta::readonly(f[3].to_bytes()),
            SchedMeta::readonly(f[4].to_bytes()),
            SchedMeta::readonly(Instructions::id().to_bytes()),
            SchedMeta::writable(game_ata_address(authority).to_bytes()),
            SchedMeta::writable(vault_ata_address().to_bytes()),
            SchedMeta::readonly(table_vault_address().to_bytes()),
            SchedMeta::readonly(spl::ID.to_bytes()),
        ],
        anchor_lang::InstructionData::data(&instruction::CrankSettleDuel { slot }),
    )
}

fn meta(pubkey: Pubkey, is_writable: bool) -> SerializableAccountMeta {
    SerializableAccountMeta {
        pubkey,
        is_signer: false,
        is_writable,
    }
}

/// Mixes caller-side entropy into the VRF request (the oracle output stays unpredictable).
fn caller_seed(authority: &Pubkey, request_id: u64) -> [u8; 32] {
    let mut seed = authority.to_bytes();
    for (b, r) in seed.iter_mut().zip(request_id.to_le_bytes()) {
        *b ^= r;
    }
    seed
}

#[ephemeral]
#[program]
pub mod candle_clash {
    use super::*;

    /// Base layer. Creates the Player PDA with three common starter cards
    /// (SOL, BTC, ETH). Money lives in the wallet's cUSDC token account.
    pub fn init_player(ctx: Context<InitPlayer>) -> Result<()> {
        let player = &mut ctx.accounts.player;
        player.authority = ctx.accounts.authority.key();
        player.owed = 0;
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
        player.pack_request_id = 0;
        player.pack_requested_at = 0;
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

    /// Base layer, once. Creates the shared Arena and funds it with the
    /// ephemeral rent of `CRANK_FUNDED_DUELS` settle cranks (the delegated Arena
    /// sponsors every duel's crank on the ER). The bot's bankroll is the table
    /// vault's cUSDC, deposited and delegated by the setup script.
    pub fn init_arena(ctx: Context<InitArena>) -> Result<()> {
        let crank_fund = settle_crank_rent()
            .checked_mul(CRANK_FUNDED_DUELS)
            .ok_or(ErrorCode::MathOverflow)?;
        transfer(
            CpiContext::new(
                ctx.accounts.system_program.key(),
                Transfer {
                    from: ctx.accounts.authority.to_account_info(),
                    to: ctx.accounts.arena.to_account_info(),
                },
            ),
            crank_fund,
        )?;

        let arena = &mut ctx.accounts.arena;
        arena.authority = ctx.accounts.authority.key();
        arena.committed = 0;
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

    /// Base layer. Devnet faucet: sends `FAUCET_AMOUNT` test cUSDC to the
    /// caller's token account, at most `FAUCET_MAX_CLAIMS` times per wallet and
    /// `FAUCET_COOLDOWN_S` apart. The faucet PDA's token account is pre-funded
    /// by the mint authority, which keeps minting off-chain and out of the app.
    pub fn claim_faucet(ctx: Context<ClaimFaucet>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let claim = &mut ctx.accounts.faucet_claim;
        require!(claim.claims < FAUCET_MAX_CLAIMS, ErrorCode::FaucetLimit);
        if claim.claims > 0 {
            require!(
                now >= claim.last_claim_ts.saturating_add(FAUCET_COOLDOWN_S),
                ErrorCode::FaucetCooldown
            );
        }
        require!(
            ctx.accounts.faucet_ata.amount >= FAUCET_AMOUNT,
            ErrorCode::FaucetEmpty
        );
        claim.claims += 1;
        claim.last_claim_ts = now;
        claim.bump = ctx.bumps.faucet_claim;
        let claims = claim.claims;
        spl::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                spl::Transfer {
                    from: ctx.accounts.faucet_ata.to_account_info(),
                    to: ctx.accounts.wallet_ata.to_account_info(),
                    authority: ctx.accounts.faucet.to_account_info(),
                },
                &[&[FAUCET_SEED, &[ctx.bumps.faucet]]],
            ),
            FAUCET_AMOUNT,
        )?;
        msg!("faucet claim {} of {}", claims, FAUCET_MAX_CLAIMS);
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

    /// ER. Moves `stake` cUSDC from the player into the table vault and
    /// commits the vault to the double payout, reserves a slot and requests VRF. The duel does NOT start here: no prices are read
    /// until `bot_deck_callback` delivers the randomness. Returns the slot.
    #[session_auth_or(
        ctx.accounts.authority.key() == ctx.accounts.signer.key(),
        ErrorCode::Unauthorized
    )]
    pub fn start_duel_vs_bot(
        ctx: Context<StartDuelVsBot>,
        picks: [Pick; DECK_SIZE],
        stake: u64,
    ) -> Result<u8> {
        let now = Clock::get()?.unix_timestamp;
        let arena_key = ctx.accounts.arena.key();
        let (idx, request_id, authority) = {
            let player = &mut ctx.accounts.player;
            let arena = &mut ctx.accounts.arena;

            require!(player.active_slot == NO_DUEL, ErrorCode::AlreadyInDuel);
            require!(
                (MIN_STAKE..=MAX_STAKE).contains(&stake),
                ErrorCode::InvalidStake
            );
            // After the stake lands, the vault must still cover every promised
            // payout, this duel's 2 x stake included.
            let pot = stake.checked_mul(2).ok_or(ErrorCode::MathOverflow)?;
            arena.import_refunds(player)?;
            arena.reserve(pot)?;
            let vault_after = ctx
                .accounts
                .vault
                .vault_ata
                .amount
                .checked_add(stake)
                .ok_or(ErrorCode::MathOverflow)?;
            require!(vault_after >= arena.committed, ErrorCode::ReserveTooLow);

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

            arena.nonce = arena.nonce.checked_add(1).ok_or(ErrorCode::MathOverflow)?;
            let request_id = arena.nonce;

            player.active_slot = idx as u8;

            arena.duels[idx] = DuelSlot {
                status: DUEL_PENDING_VRF,
                player_a: player.authority,
                player_b: Pubkey::default(),
                deck_a: picks,
                deck_b: [Pick::default(); DECK_SIZE],
                cards_a,
                cards_b: [Card::default(); DECK_SIZE],
                stake,
                start_price: [0; ASSET_COUNT],
                start_ts: now,
                duration_s: DUEL_DURATION_S,
                score_a: 0,
                score_b: 0,
                winner: WINNER_TIE,
                request_id,
                crank: settle_crank_address(&arena_key, idx as u8, request_id),
            };
            (idx as u8, request_id, player.authority)
        };
        ctx.accounts.vault.collect(
            &ctx.accounts.game_ata,
            &ctx.accounts.game.to_account_info(),
            &ctx.accounts.authority.key(),
            ctx.bumps.game,
            stake,
        )?;

        let mut callback_args = vec![idx];
        callback_args.extend_from_slice(&request_id.to_le_bytes());
        let mut metas = vec![meta(arena_key, true)];
        metas.extend(oracle::FEEDS.iter().map(|f| meta(*f, false)));
        metas.extend([
            meta(settle_crank_address(&arena_key, idx, request_id), true),
            meta(EPHEMERAL_VAULT_ID, true),
            meta(MAGIC_PROGRAM_ID, false),
            meta(
                Pubkey::new_from_array(hydra_api::ephemeral::ID.to_bytes()),
                false,
            ),
            meta(ctx.accounts.player.key(), true),
        ]);
        let ix = create_request_randomness_ix_const(
            RequestRandomnessParams {
                payer: ctx.accounts.signer.key(),
                oracle_queue: ctx.accounts.oracle_queue.key(),
                callback_program_id: crate::ID,
                callback_discriminator: instruction::BotDeckCallback::DISCRIMINATOR.to_vec(),
                caller_seed: caller_seed(&authority, request_id),
                accounts_metas: Some(metas),
                callback_args: Some(callback_args),
            },
            PROGRAM_IDENTITY,
        );
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.signer.to_account_info(), &ix)?;
        msg!(
            "duel requested slot={} request={} stake={}",
            idx,
            request_id,
            stake
        );
        Ok(idx)
    }

    /// ER, VRF callback (authenticated by `#[vrf_callback]`). Builds the bot
    /// deck from the randomness, reads start prices NOW (the duel starts here)
    /// and creates the Hydra crank that settles it after `duration_s`.
    /// If a start price is out of its band the duel is voided instead and the
    /// stake is credited to `Player.owed`, as `expire_duel` does.
    pub fn bot_deck_callback(
        ctx: Context<BotDeckCallback>,
        randomness: [u8; 32],
        slot: u8,
        request_id: u64,
    ) -> Result<()> {
        let idx = slot as usize;
        require!(idx < ARENA_SLOTS, ErrorCode::InvalidSlot);
        let clock = Clock::get()?;
        let arena_key = ctx.accounts.arena.key();
        let arena_bump = ctx.accounts.arena.bump;

        let player_a = {
            let duel = &ctx.accounts.arena.duels[idx];
            // Binds this callback to exactly one live request; a late or
            // duplicate fulfilment (after cancel/retry) fails here.
            require!(duel.status == DUEL_PENDING_VRF, ErrorCode::DuelNotPending);
            require!(duel.request_id == request_id, ErrorCode::RequestMismatch);
            require_keys_eq!(
                ctx.accounts.crank.key(),
                duel.crank,
                ErrorCode::InvalidCrank
            );
            duel.player_a
        };
        require_keys_eq!(
            ctx.accounts.player.authority,
            player_a,
            ErrorCode::WrongPlayer
        );

        let start_price = ctx.accounts.feeds.read_all(clock.unix_timestamp)?;
        let (cards_b, deck_b) = duel::bot_deck(randomness);
        {
            let duel = &mut ctx.accounts.arena.duels[idx];
            duel.cards_b = cards_b;
            duel.deck_b = deck_b;
            duel.start_price = start_price;
            duel.start_ts = clock.unix_timestamp;
            duel.status = DUEL_RUNNING;
        }
        if !oracle::in_band(&start_price) {
            ctx.accounts
                .arena
                .void_as_owed(&mut ctx.accounts.player, idx, WINNER_VOID_PRICE)?;
            msg!("duel void: abnormal oracle price, start {:?}", start_price);
            return Ok(());
        }

        let (metas, data) = scheduled_settle(&player_a, &arena_key, slot);
        let lead_slots = (DUEL_DURATION_S as u64)
            .checked_sub(CRANK_LEAD_S)
            .and_then(|s| s.checked_mul(ER_SLOTS_PER_SEC))
            .ok_or(ErrorCode::MathOverflow)?;
        hydra_cpi::create(
            &ctx.accounts.arena.to_account_info(),
            &ctx.accounts.crank.to_account_info(),
            &ctx.accounts.vault.to_account_info(),
            &ctx.accounts.magic_program.to_account_info(),
            &CreateArgs {
                seed: crank_seed(slot, request_id),
                // The Arena PDA can cancel/close it later.
                authority: arena_key.to_bytes(),
                start_slot: clock
                    .slot
                    .checked_add(lead_slots)
                    .ok_or(ErrorCode::MathOverflow)?,
                interval_slots: CRANK_INTERVAL_SLOTS,
                remaining: CRANK_ITERATIONS,
                priority_tip: 0,
                cu_limit: 0,
                scheduled: &[ScheduledIx {
                    program_id: crate::ID.to_bytes(),
                    metas: &metas,
                    data: &data,
                }],
            },
            &[&[ARENA_SEED, &[arena_bump]]],
        )?;
        msg!("duel started slot={} request={}", slot, request_id);
        Ok(())
    }

    /// ER, run only by this duel's Hydra crank. Settles once the duel is over;
    /// earlier runs (and runs after it is resolved) are no-ops so the crank can
    /// fire on a slot schedule without knowing the exact slot time.
    pub fn crank_settle_duel(ctx: Context<CrankSettleDuel>, slot: u8) -> Result<()> {
        let idx = slot as usize;
        require!(idx < ARENA_SLOTS, ErrorCode::InvalidSlot);
        let caller = hydra_crank_caller(&ctx.accounts.instructions_sysvar.to_account_info(), 0)?
            .ok_or(ProgramError::IncorrectAuthority)?;
        let duel = ctx.accounts.arena.duels[idx];
        if duel.status != DUEL_RUNNING || duel.crank != caller {
            msg!("crank run ignored: duel not running for this crank");
            return Ok(());
        }
        let now = Clock::get()?.unix_timestamp;
        if now < duel.start_ts.saturating_add(duel.duration_s as i64) {
            msg!("crank run ignored: duel not finished");
            return Ok(());
        }
        let feeds = &ctx.accounts.feeds;
        let payout = duel::resolve(
            &mut ctx.accounts.arena,
            &mut ctx.accounts.player,
            idx,
            now,
            || feeds.read_all(now),
        )?;
        ctx.accounts
            .vault
            .pay(&ctx.accounts.game_ata, payout, ctx.bumps.vault.table_vault)
    }

    /// ER. Manual fallback, callable by anyone, if the crank did not run.
    /// Within the grace window it scores normally; after it the duel is void.
    pub fn settle_duel(ctx: Context<SettleDuel>, slot: u8) -> Result<()> {
        let idx = slot as usize;
        require!(idx < ARENA_SLOTS, ErrorCode::InvalidSlot);
        let now = Clock::get()?.unix_timestamp;
        let feeds = &ctx.accounts.feeds;
        let payout = duel::resolve(
            &mut ctx.accounts.arena,
            &mut ctx.accounts.player,
            idx,
            now,
            || feeds.read_all(now),
        )?;
        ctx.accounts
            .vault
            .pay(&ctx.accounts.game_ata, payout, ctx.bumps.vault.table_vault)
    }

    /// ER. The player gets the stake back if the bot-deck VRF callback has
    /// not arrived `VRF_TIMEOUT_S` after the request. A late callback then fails.
    #[session_auth_or(
        ctx.accounts.authority.key() == ctx.accounts.signer.key(),
        ErrorCode::Unauthorized
    )]
    pub fn cancel_pending_duel(ctx: Context<CancelPendingDuel>, slot: u8) -> Result<()> {
        let idx = slot as usize;
        require!(idx < ARENA_SLOTS, ErrorCode::InvalidSlot);
        let now = Clock::get()?.unix_timestamp;
        let arena = &mut ctx.accounts.arena;
        let player = &mut ctx.accounts.player;
        let duel = arena.duels[idx];
        require!(duel.status == DUEL_PENDING_VRF, ErrorCode::DuelNotPending);
        require_keys_eq!(duel.player_a, player.authority, ErrorCode::WrongPlayer);
        require!(
            now >= duel.start_ts.saturating_add(VRF_TIMEOUT_S),
            ErrorCode::VrfNotTimedOut
        );
        arena.release(duel.stake.checked_mul(2).ok_or(ErrorCode::MathOverflow)?)?;
        player.active_slot = NO_DUEL;
        let d = &mut arena.duels[idx];
        d.status = DUEL_RESOLVED;
        d.winner = WINNER_VOID;
        ctx.accounts.vault.pay(
            &ctx.accounts.game_ata,
            duel.stake,
            ctx.bumps.vault.table_vault,
        )
    }

    /// ER, callable by anyone. Clears a duel that is still unsettled
    /// `STALE_DUEL_S` after its end (or after a VRF request that was never
    /// answered nor cancelled). Releases only the bot's stake; the player's
    /// stake stays reserved as `Player.owed` until `claim_owed`. Touches no token
    /// account, so it works even if the player's cannot be written on the ER.
    pub fn expire_duel(ctx: Context<ExpireDuel>, slot: u8) -> Result<()> {
        let idx = slot as usize;
        require!(idx < ARENA_SLOTS, ErrorCode::InvalidSlot);
        let now = Clock::get()?.unix_timestamp;
        let arena = &mut ctx.accounts.arena;
        let player = &mut ctx.accounts.player;
        let duel = arena.duels[idx];
        require_keys_eq!(duel.player_a, player.authority, ErrorCode::WrongPlayer);
        let stale_at = match duel.status {
            DUEL_RUNNING => duel.start_ts.saturating_add(duel.duration_s as i64),
            DUEL_PENDING_VRF => duel.start_ts,
            _ => return err!(ErrorCode::DuelNotRunning),
        }
        .saturating_add(STALE_DUEL_S);
        require!(now >= stale_at, ErrorCode::DuelNotStale);
        arena.void_as_owed(player, idx, WINNER_VOID)?;
        msg!("duel expired slot={} owed={}", slot, duel.stake);
        Ok(())
    }

    /// ER. Register a pre-upgrade player's outstanding refunds once. Permissionless.
    pub fn reserve_legacy_refunds(ctx: Context<ReserveLegacyRefunds>) -> Result<()> {
        ctx.accounts.arena.import_refunds(&mut ctx.accounts.player)
    }

    /// ER. Pays out `Player.owed` (stakes refunded by `expire_duel`).
    #[session_auth_or(
        ctx.accounts.authority.key() == ctx.accounts.signer.key(),
        ErrorCode::Unauthorized
    )]
    pub fn claim_owed(ctx: Context<ClaimOwed>) -> Result<()> {
        let owed = ctx.accounts.player.owed;
        require!(owed > 0, ErrorCode::NothingOwed);
        let arena = &mut ctx.accounts.arena;
        arena.import_refunds(&mut ctx.accounts.player)?;
        require!(
            ctx.accounts.vault.vault_ata.amount >= arena.committed,
            ErrorCode::ReserveTooLow
        );
        arena.release(owed)?;
        ctx.accounts.player.owed = 0;
        ctx.accounts
            .vault
            .pay(&ctx.accounts.game_ata, owed, ctx.bumps.vault.table_vault)
    }

    /// ER. Moves `amount` cUSDC from the player's game account to the
    /// wallet's OWN token account (its ER projection: the wallet delegated its
    /// eATA first), from where an eSPL withdraw on base brings it back. The
    /// destination is fixed, so a session key can only ever pay the wallet.
    #[session_auth_or(
        ctx.accounts.authority.key() == ctx.accounts.signer.key(),
        ErrorCode::Unauthorized
    )]
    pub fn cash_out(ctx: Context<CashOut>, amount: u64) -> Result<()> {
        require!(
            amount > 0 && amount <= ctx.accounts.game_ata.amount,
            ErrorCode::InvalidCashOut
        );
        let authority = ctx.accounts.authority.key();
        spl::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                spl::Transfer {
                    from: ctx.accounts.game_ata.to_account_info(),
                    to: ctx.accounts.wallet_ata.to_account_info(),
                    authority: ctx.accounts.game.to_account_info(),
                },
                &[&[GAME_SEED, authority.as_ref(), &[ctx.bumps.game]]],
            ),
            amount,
        )?;
        msg!("cash out {}", amount);
        Ok(())
    }

    /// ER. Reserves `PACK_PRICE` in the vault until `open_pack_callback` or `cancel_pack`.
    #[session_auth_or(
        ctx.accounts.authority.key() == ctx.accounts.signer.key(),
        ErrorCode::Unauthorized
    )]
    pub fn open_pack(ctx: Context<OpenPack>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let (request_id, authority) = {
            let player = &mut ctx.accounts.player;
            require!(!player.pending_pack, ErrorCode::PackPending);
            require!(
                (player.card_count as usize) + PACK_SIZE <= MAX_CARDS,
                ErrorCode::CollectionFull
            );
            let arena = &mut ctx.accounts.arena;
            arena.import_refunds(player)?;
            require!(
                ctx.accounts.vault.vault_ata.amount >= arena.committed,
                ErrorCode::ReserveTooLow
            );
            arena.reserve(PACK_PRICE)?;
            player.pending_pack = true;
            player.pack_request_id = player
                .pack_request_id
                .checked_add(1)
                .ok_or(ErrorCode::MathOverflow)?;
            player.pack_requested_at = now;
            (player.pack_request_id, player.authority)
        };
        ctx.accounts.vault.collect(
            &ctx.accounts.game_ata,
            &ctx.accounts.game.to_account_info(),
            &ctx.accounts.authority.key(),
            ctx.bumps.game,
            PACK_PRICE,
        )?;

        let ix = create_request_randomness_ix_const(
            RequestRandomnessParams {
                payer: ctx.accounts.signer.key(),
                oracle_queue: ctx.accounts.oracle_queue.key(),
                callback_program_id: crate::ID,
                callback_discriminator: instruction::OpenPackCallback::DISCRIMINATOR.to_vec(),
                caller_seed: caller_seed(&authority, request_id),
                accounts_metas: Some(vec![
                    meta(ctx.accounts.player.key(), true),
                    meta(ctx.accounts.arena.key(), true),
                ]),
                callback_args: Some(request_id.to_le_bytes().to_vec()),
            },
            PROGRAM_IDENTITY,
        );
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.signer.to_account_info(), &ix)?;
        msg!("pack requested request={}", request_id);
        Ok(())
    }

    /// ER, VRF callback. Adds 3 cards (rarity 70/22/7/1 %) to the collection.
    pub fn open_pack_callback(
        ctx: Context<OpenPackCallback>,
        randomness: [u8; 32],
        request_id: u64,
    ) -> Result<()> {
        let player = &mut ctx.accounts.player;
        require!(player.pending_pack, ErrorCode::NoPackPending);
        require!(
            player.pack_request_id == request_id,
            ErrorCode::RequestMismatch
        );
        let start = player.card_count as usize;
        require!(start + PACK_SIZE <= MAX_CARDS, ErrorCode::CollectionFull);
        ctx.accounts.arena.release(PACK_PRICE)?;
        for (i, card) in duel::pack_cards(&randomness).into_iter().enumerate() {
            player.cards[start + i] = card;
        }
        player.card_count += PACK_SIZE as u8;
        player.pending_pack = false;
        msg!("pack opened request={}", request_id);
        Ok(())
    }

    /// ER. Refunds a pack whose VRF callback has not arrived after `VRF_TIMEOUT_S`.
    #[session_auth_or(
        ctx.accounts.authority.key() == ctx.accounts.signer.key(),
        ErrorCode::Unauthorized
    )]
    pub fn cancel_pack(ctx: Context<CancelPack>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let player = &mut ctx.accounts.player;
        require!(player.pending_pack, ErrorCode::NoPackPending);
        require!(
            now >= player.pack_requested_at.saturating_add(VRF_TIMEOUT_S),
            ErrorCode::VrfNotTimedOut
        );
        let arena = &mut ctx.accounts.arena;
        arena.import_refunds(player)?;
        require!(
            ctx.accounts.vault.vault_ata.amount >= arena.committed,
            ErrorCode::ReserveTooLow
        );
        arena.release(PACK_PRICE)?;
        player.pending_pack = false;
        ctx.accounts.vault.pay(
            &ctx.accounts.game_ata,
            PACK_PRICE,
            ctx.bumps.vault.table_vault,
        )
    }

    /// ER. Sells (burns) the card at `card_idx` for `SELL_PRICE_BY_RARITY` cUSDC
    /// from the table vault,
    /// so a full collection can make room for a pack. Later cards shift down one
    /// place, keeping the collection's order. Refused while a duel is active (its
    /// picks index the collection) and when it would leave fewer than DECK_SIZE cards.
    #[session_auth_or(
        ctx.accounts.authority.key() == ctx.accounts.signer.key(),
        ErrorCode::Unauthorized
    )]
    pub fn sell_card(ctx: Context<SellCard>, card_idx: u8) -> Result<()> {
        let player = &mut ctx.accounts.player;
        require!(player.active_slot == NO_DUEL, ErrorCode::SellDuringDuel);
        let count = player.card_count as usize;
        let idx = card_idx as usize;
        require!(idx < count && count <= MAX_CARDS, ErrorCode::InvalidCard);
        require!(count > DECK_SIZE, ErrorCode::TooFewCards);
        let card = player.cards[idx];
        let price = *SELL_PRICE_BY_RARITY
            .get(card.rarity as usize)
            .ok_or(ErrorCode::InvalidCard)?;
        require!(
            ctx.accounts
                .vault
                .free_balance(ctx.accounts.arena.committed)
                >= price,
            ErrorCode::ReserveTooLow
        );
        player.cards.copy_within(idx + 1..count, idx);
        player.cards[count - 1] = Card::default();
        player.card_count -= 1;
        msg!(
            "card sold idx={} asset={} rarity={} price={}",
            card_idx,
            card.asset,
            card.rarity,
            price
        );
        ctx.accounts
            .vault
            .pay(&ctx.accounts.game_ata, price, ctx.bumps.vault.table_vault)
    }

    /// Base layer. Opt in to practice with a dedicated account funded by its owner.
    pub fn init_tactical_practice(ctx: Context<InitTacticalPractice>) -> Result<()> {
        ctx.accounts.practice.authority = ctx.accounts.authority.key();
        Ok(())
    }

    /// Base layer. Optional remaining account: the ER validator to pin.
    pub fn delegate_tactical_practice(ctx: Context<DelegateTacticalPractice>) -> Result<()> {
        let validator = ctx.remaining_accounts.first().map(|a| a.key());
        ctx.accounts.delegate_practice(
            &ctx.accounts.authority,
            &[PRACTICE_SEED, ctx.accounts.authority.key().as_ref()],
            DelegateConfig {
                validator,
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// ER. Practice with three distinct virtual common cards, without a stake.
    pub fn start_tactical_practice(
        ctx: Context<TacticalRound>,
        round_id: u64,
        picks: [PracticePick; DECK_SIZE],
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let prices = ctx.accounts.feeds.read_all(now)?;
        ctx.accounts.practice.start(round_id, picks, now, prices)
    }

    /// ER. One turn and one power per practice, each targeting a deck position.
    pub fn play_tactical_move(
        ctx: Context<TacticalRound>,
        round_id: u64,
        kind: u8,
        index: u8,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let prices = ctx.accounts.feeds.read_all(now)?;
        ctx.accounts
            .practice
            .play(round_id, kind, index, now, prices)
    }

    /// ER. Save the result in this practice PDA only.
    pub fn finish_tactical_practice(ctx: Context<TacticalRound>, round_id: u64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        ctx.accounts
            .practice
            .finish(round_id, now, || ctx.accounts.feeds.read_all(now))
    }

    /// Base only. The upgrade authority designates a separate ER operator.
    pub fn init_world_boss(
        ctx: Context<InitWorldBoss>,
        event_id: u64,
        validator: Pubkey,
        operator: Pubkey,
    ) -> Result<()> {
        require!(
            event_id != 0 && validator != Pubkey::default() && operator != Pubkey::default(),
            ErrorCode::InvalidBossEvent
        );
        let boss = &mut ctx.accounts.boss;
        boss.event_id = event_id;
        boss.authority = operator;
        boss.validator = validator;
        boss.max_hp = world_boss::MAX_HP;
        boss.hp = world_boss::MAX_HP;
        // The event pays its own bounded Hydra rent. No shared sponsor.
        transfer(
            CpiContext::new(
                ctx.accounts.system_program.key(),
                Transfer {
                    from: ctx.accounts.authority.to_account_info(),
                    to: boss.to_account_info(),
                },
            ),
            world_boss::crank_fund()?,
        )
    }

    pub fn delegate_world_boss(ctx: Context<DelegateWorldBoss>, event_id: u64) -> Result<()> {
        let boss = WorldBoss::try_deserialize(&mut &ctx.accounts.boss.try_borrow_data()?[..])?;
        require_keys_eq!(
            boss.authority,
            ctx.accounts.authority.key(),
            ErrorCode::Unauthorized
        );
        require!(boss.event_id == event_id, ErrorCode::InvalidBossEvent);
        ctx.accounts.delegate_boss(
            &ctx.accounts.authority,
            &[BOSS_SEED, &event_id.to_le_bytes()],
            DelegateConfig {
                validator: Some(boss.validator),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// Base. Only immutable metadata is read from the delegated boss's base copy.
    pub fn init_boss_contribution(ctx: Context<InitBossContribution>, event_id: u64) -> Result<()> {
        let boss = WorldBoss::try_deserialize(&mut &ctx.accounts.boss.try_borrow_data()?[..])?;
        require!(boss.event_id == event_id, ErrorCode::InvalidBossEvent);
        let entry = &mut ctx.accounts.contribution;
        entry.authority = ctx.accounts.authority.key();
        entry.event_id = event_id;
        entry.validator = boss.validator;
        Ok(())
    }

    pub fn delegate_boss_contribution(
        ctx: Context<DelegateBossContribution>,
        event_id: u64,
    ) -> Result<()> {
        let entry = BossContribution::try_deserialize(
            &mut &ctx.accounts.contribution.try_borrow_data()?[..],
        )?;
        require_keys_eq!(
            entry.authority,
            ctx.accounts.authority.key(),
            ErrorCode::Unauthorized
        );
        require!(entry.event_id == event_id, ErrorCode::InvalidBossEvent);
        ctx.accounts.delegate_contribution(
            &ctx.accounts.authority,
            &[
                CONTRIBUTION_SEED,
                &event_id.to_le_bytes(),
                entry.authority.as_ref(),
            ],
            DelegateConfig {
                validator: Some(entry.validator),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    /// ER. Only the operator pays for and opens the next VRF request.
    pub fn request_boss_round(ctx: Context<RequestBossRound>, round_id: u64) -> Result<()> {
        let boss = &mut ctx.accounts.boss;
        let key = boss.key();
        let crank = world_boss::crank_address(&key, round_id);
        boss.request(round_id, crank, Clock::get()?.unix_timestamp)?;
        let ix = create_request_randomness_ix_const(
            RequestRandomnessParams {
                payer: ctx.accounts.authority.key(),
                oracle_queue: ctx.accounts.oracle_queue.key(),
                callback_program_id: crate::ID,
                callback_discriminator: instruction::BossRoundCallback::DISCRIMINATOR.to_vec(),
                caller_seed: caller_seed(&key, round_id),
                accounts_metas: Some(vec![
                    meta(key, true),
                    meta(crank, true),
                    meta(EPHEMERAL_VAULT_ID, true),
                    meta(MAGIC_PROGRAM_ID, false),
                    meta(
                        Pubkey::new_from_array(hydra_api::ephemeral::ID.to_bytes()),
                        false,
                    ),
                ]),
                callback_args: Some(round_id.to_le_bytes().to_vec()),
            },
            PROGRAM_IDENTITY,
        );
        ctx.accounts
            .invoke_signed_vrf(&ctx.accounts.authority.to_account_info(), &ix)?;
        Ok(())
    }

    /// ER. Open predictions and atomically schedule both price captures.
    pub fn boss_round_callback(
        ctx: Context<BossRoundCallback>,
        randomness: [u8; 32],
        round_id: u64,
    ) -> Result<()> {
        let clock = Clock::get()?;
        ctx.accounts
            .boss
            .open(round_id, randomness, clock.unix_timestamp)?;
        world_boss::schedule(ctx.accounts, ctx.bumps.boss, clock.slot)
    }

    pub fn commit_boss_prediction(
        ctx: Context<CommitBossPrediction>,
        round_id: u64,
        directions: [i8; 3],
    ) -> Result<()> {
        ctx.accounts.boss.commit(
            &mut ctx.accounts.contribution,
            round_id,
            directions,
            Clock::get()?.unix_timestamp,
        )
    }

    /// ER. Permissionless materialization from a locked receipt; no live oracle.
    pub fn sync_boss_contribution(ctx: Context<SyncBossContribution>) -> Result<()> {
        ctx.accounts.boss.sync(&mut ctx.accounts.contribution)
    }

    /// ER. A manual call can only void a missed round, never take a snapshot.
    pub fn expire_boss_round(ctx: Context<ExpireBossRound>, round_id: u64) -> Result<()> {
        ctx.accounts
            .boss
            .expire(round_id, Clock::get()?.unix_timestamp)
    }

    /// ER. Only the expected round's Hydra trigger may capture prices.
    pub fn crank_boss_round(ctx: Context<CrankBossRound>, round_id: u64) -> Result<()> {
        let caller = hydra_crank_caller(&ctx.accounts.instructions_sysvar.to_account_info(), 0)?
            .ok_or(ProgramError::IncorrectAuthority)?;
        let now = Clock::get()?.unix_timestamp;
        let feeds = &ctx.accounts.feeds;
        ctx.accounts
            .boss
            .tick(round_id, caller, now, || feeds.read_all(now))
    }
}

#[derive(Accounts)]
#[instruction(event_id: u64)]
pub struct InitWorldBoss<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        seeds = [crate::ID.as_ref()], bump, seeds::program = ProgramData::owner(),
        constraint = program_data.upgrade_authority_address == Some(authority.key()) @ ErrorCode::Unauthorized
    )]
    pub program_data: Account<'info, ProgramData>,
    #[account(init, payer = authority, space = 8 + WorldBoss::INIT_SPACE,
        seeds = [BOSS_SEED, &event_id.to_le_bytes()], bump)]
    pub boss: Box<Account<'info, WorldBoss>>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
#[instruction(event_id: u64)]
pub struct DelegateWorldBoss<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: canonical, program-owned, deserialized and authority checked before delegation.
    #[account(mut, del, seeds = [BOSS_SEED, &event_id.to_le_bytes()], bump, owner = crate::ID)]
    pub boss: UncheckedAccount<'info>,
}

#[derive(Accounts)]
#[instruction(event_id: u64)]
pub struct InitBossContribution<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: delegated base copy of our canonical PDA, discriminator and event checked.
    #[account(seeds = [BOSS_SEED, &event_id.to_le_bytes()], bump,
        owner = ephemeral_rollups_sdk::cpi::DELEGATION_PROGRAM_ID)]
    pub boss: UncheckedAccount<'info>,
    #[account(init, payer = authority, space = 8 + BossContribution::INIT_SPACE,
        seeds = [CONTRIBUTION_SEED, &event_id.to_le_bytes(), authority.key().as_ref()], bump)]
    pub contribution: Account<'info, BossContribution>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
#[instruction(event_id: u64)]
pub struct DelegateBossContribution<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: canonical, program-owned, deserialized and authority checked before delegation.
    #[account(mut, del, owner = crate::ID,
        seeds = [CONTRIBUTION_SEED, &event_id.to_le_bytes(), authority.key().as_ref()], bump)]
    pub contribution: UncheckedAccount<'info>,
}

#[vrf]
#[derive(Accounts)]
pub struct RequestBossRound<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(mut, seeds = [BOSS_SEED, &boss.event_id.to_le_bytes()], bump,
        has_one = authority @ ErrorCode::Unauthorized)]
    pub boss: Box<Account<'info, WorldBoss>>,
    /// CHECK: SDK's ER VRF queue.
    #[account(mut, address = DEFAULT_EPHEMERAL_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct BossRoundCallback<'info> {
    #[account(mut, seeds = [BOSS_SEED, &boss.event_id.to_le_bytes()], bump)]
    pub boss: Box<Account<'info, WorldBoss>>,
    /// CHECK: derived from the boss and round ID at request time.
    #[account(mut, address = boss.crank @ ErrorCode::InvalidCrank)]
    pub crank: UncheckedAccount<'info>,
    /// CHECK: MagicBlock ephemeral rent vault.
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: SDK program ID.
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: target of the authenticated Hydra CPI.
    #[account(address = hydra_api::ephemeral::ID)]
    pub hydra_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct CommitBossPrediction<'info> {
    pub authority: Signer<'info>,
    #[account(mut, seeds = [BOSS_SEED, &boss.event_id.to_le_bytes()], bump)]
    pub boss: Box<Account<'info, WorldBoss>>,
    #[account(mut, has_one = authority @ ErrorCode::Unauthorized,
        seeds = [CONTRIBUTION_SEED, &boss.event_id.to_le_bytes(), authority.key().as_ref()], bump)]
    pub contribution: Account<'info, BossContribution>,
}

#[derive(Accounts)]
pub struct SyncBossContribution<'info> {
    #[account(mut, seeds = [BOSS_SEED, &boss.event_id.to_le_bytes()], bump)]
    pub boss: Box<Account<'info, WorldBoss>>,
    #[account(mut, seeds = [CONTRIBUTION_SEED, &boss.event_id.to_le_bytes(),
        contribution.authority.as_ref()], bump)]
    pub contribution: Account<'info, BossContribution>,
}

#[derive(Accounts)]
pub struct ExpireBossRound<'info> {
    #[account(mut, seeds = [BOSS_SEED, &boss.event_id.to_le_bytes()], bump)]
    pub boss: Box<Account<'info, WorldBoss>>,
}

#[derive(Accounts)]
pub struct CrankBossRound<'info> {
    #[account(mut, seeds = [BOSS_SEED, &boss.event_id.to_le_bytes()], bump)]
    pub boss: Box<Account<'info, WorldBoss>>,
    pub feeds: PriceFeeds<'info>,
    /// CHECK: SDK checks the top-level trigger at position zero and returns the crank.
    #[account(address = Instructions::id())]
    pub instructions_sysvar: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct InitTacticalPractice<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + TacticalPractice::INIT_SPACE,
        seeds = [PRACTICE_SEED, authority.key().as_ref()],
        bump
    )]
    pub practice: Account<'info, TacticalPractice>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateTacticalPractice<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    /// CHECK: owner and canonical practice PDA bound to the signer; SDK delegates raw data.
    #[account(mut, del, seeds = [PRACTICE_SEED, authority.key().as_ref()], bump, owner = crate::ID)]
    pub practice: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct TacticalRound<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [PRACTICE_SEED, authority.key().as_ref()],
        bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub practice: Account<'info, TacticalPractice>,
    pub feeds: PriceFeeds<'info>,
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

#[derive(Accounts)]
pub struct ClaimFaucet<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(
        init_if_needed,
        payer = wallet,
        space = 8 + FaucetClaim::INIT_SPACE,
        seeds = [FAUCET_CLAIM_SEED, wallet.key().as_ref()],
        bump
    )]
    pub faucet_claim: Account<'info, FaucetClaim>,
    /// CHECK: PDA that owns `faucet_ata`; only signs via seeds.
    #[account(seeds = [FAUCET_SEED], bump)]
    pub faucet: UncheckedAccount<'info>,
    #[account(mut, address = ata_address(&faucet.key()) @ ErrorCode::InvalidTokenAccount)]
    pub faucet_ata: Box<Account<'info, TokenAccount>>,
    /// The wallet's cUSDC account (the client creates it idempotently first).
    #[account(mut, address = ata_address(&wallet.key()) @ ErrorCode::InvalidTokenAccount)]
    pub wallet_ata: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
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

#[vrf]
#[derive(Accounts, Session)]
pub struct StartDuelVsBot<'info> {
    /// The wallet, or a session key the wallet authorized (pays the VRF request).
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: the player's wallet; equals `signer` or is the session token's authority
    /// (checked by `session_auth_or`), and binds the Player PDA below.
    pub authority: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump = player.bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    /// CHECK: delegated VRF queue (the request runs on the ER).
    #[account(mut, address = DEFAULT_EPHEMERAL_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
    /// CHECK: PDA `[GAME_SEED, authority]` that owns `game_ata`; signs only via seeds.
    #[account(seeds = [GAME_SEED, authority.key().as_ref()], bump)]
    pub game: UncheckedAccount<'info>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
    #[session(signer = signer, authority = authority.key())]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
}

/// Account order after `vrf_program_identity` must match the request metas.
#[vrf_callback]
#[derive(Accounts)]
pub struct BotDeckCallback<'info> {
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    pub feeds: PriceFeeds<'info>,
    /// CHECK: settle crank PDA, checked against DuelSlot.crank; created by Hydra.
    #[account(mut)]
    pub crank: UncheckedAccount<'info>,
    /// CHECK: ephemeral rent vault.
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: Magic program.
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: Hydra ephemeral program, invoked via CPI.
    #[account(address = hydra_api::ephemeral::ID)]
    pub hydra_program: UncheckedAccount<'info>,
    /// Checked against DuelSlot.player_a; credited if the duel is voided.
    #[account(mut, seeds = [PLAYER_SEED, player.authority.as_ref()], bump = player.bump)]
    pub player: Box<Account<'info, Player>>,
}

/// Scheduled by the Hydra crank: no signer allowed. Order must match `scheduled_settle`.
#[derive(Accounts)]
pub struct CrankSettleDuel<'info> {
    #[account(mut, seeds = [PLAYER_SEED, player.authority.as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    pub feeds: PriceFeeds<'info>,
    /// CHECK: instructions sysvar, read to authenticate the Hydra crank.
    #[account(address = Instructions::id())]
    pub instructions_sysvar: UncheckedAccount<'info>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&player.authority) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
}

#[derive(Accounts, Session)]
pub struct CancelPendingDuel<'info> {
    /// The wallet, or a session key the wallet authorized (pays the VRF request).
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: the player's wallet; equals `signer` or is the session token's authority
    /// (checked by `session_auth_or`), and binds the Player PDA below.
    pub authority: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump = player.bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
    #[session(signer = signer, authority = authority.key())]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
}

/// No signer check beyond a fee payer: expiring a stale duel only refunds.
#[derive(Accounts)]
pub struct ExpireDuel<'info> {
    pub payer: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, player.authority.as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
}

#[derive(Accounts, Session)]
pub struct ClaimOwed<'info> {
    /// The wallet, or a session key the wallet authorized.
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: the player's wallet; equals `signer` or is the session token's authority
    /// (checked by `session_auth_or`), and binds the Player PDA below.
    pub authority: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump = player.bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub player: Account<'info, Player>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
    #[session(signer = signer, authority = authority.key())]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
    #[account(mut, address = arena_address())]
    pub arena: Box<Account<'info, Arena>>,
}

#[derive(Accounts)]
pub struct ReserveLegacyRefunds<'info> {
    #[account(mut, seeds = [PLAYER_SEED, player.authority.as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
}

#[derive(Accounts, Session)]
pub struct CashOut<'info> {
    /// The wallet, or a session key the wallet authorized.
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: the player's wallet; equals `signer` or is the session token's authority
    /// (checked by `session_auth_or`). Fixes both token accounts below.
    pub authority: UncheckedAccount<'info>,
    /// CHECK: PDA `[GAME_SEED, authority]` that owns `game_ata`; signs only via seeds.
    #[account(seeds = [GAME_SEED, authority.key().as_ref()], bump)]
    pub game: UncheckedAccount<'info>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    /// The wallet's own cUSDC account: the only possible destination.
    #[account(mut, address = ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub wallet_ata: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    #[session(signer = signer, authority = authority.key())]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
}

#[vrf]
#[derive(Accounts, Session)]
pub struct OpenPack<'info> {
    /// The wallet, or a session key the wallet authorized (pays the VRF request).
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: the player's wallet; equals `signer` or is the session token's authority
    /// (checked by `session_auth_or`), and binds the Player PDA below.
    pub authority: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump = player.bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub player: Account<'info, Player>,
    /// CHECK: delegated VRF queue (the request runs on the ER).
    #[account(mut, address = DEFAULT_EPHEMERAL_QUEUE)]
    pub oracle_queue: UncheckedAccount<'info>,
    /// CHECK: PDA `[GAME_SEED, authority]` that owns `game_ata`; signs only via seeds.
    #[account(seeds = [GAME_SEED, authority.key().as_ref()], bump)]
    pub game: UncheckedAccount<'info>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
    #[session(signer = signer, authority = authority.key())]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
    // Declare the fields normally appended by #[vrf] so the new Arena is
    // last and old binaries can still parse the entire original prefix.
    /// CHECK: scoped VRF requester PDA.
    #[account(seeds = [b"identity"], bump)]
    pub program_identity: UncheckedAccount<'info>,
    pub vrf_program: Program<'info, ephemeral_rollups_sdk::vrf::anchor::VrfProgram>,
    /// CHECK: Slot hashes sysvar.
    #[account(address = ephemeral_rollups_sdk::vrf::compat::slot_hashes::ID)]
    pub slot_hashes: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
    #[account(mut, address = arena_address())]
    pub arena: Box<Account<'info, Arena>>,
}

#[vrf_callback]
#[derive(Accounts)]
pub struct OpenPackCallback<'info> {
    #[account(mut, seeds = [PLAYER_SEED, player.authority.as_ref()], bump = player.bump)]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
}

#[derive(Accounts, Session)]
pub struct CancelPack<'info> {
    /// The wallet, or a session key the wallet authorized (pays the VRF request).
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: the player's wallet; equals `signer` or is the session token's authority
    /// (checked by `session_auth_or`), and binds the Player PDA below.
    pub authority: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump = player.bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub player: Account<'info, Player>,
    #[account(mut, seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
    #[session(signer = signer, authority = authority.key())]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
}

#[derive(Accounts, Session)]
pub struct SellCard<'info> {
    /// The wallet, or a session key the wallet authorized.
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: the player's wallet; equals `signer` or is the session token's authority
    /// (checked by `session_auth_or`), and binds the Player PDA below.
    pub authority: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [PLAYER_SEED, authority.key().as_ref()],
        bump = player.bump,
        has_one = authority @ ErrorCode::Unauthorized
    )]
    pub player: Account<'info, Player>,
    #[account(seeds = [ARENA_SEED], bump = arena.bump)]
    pub arena: Box<Account<'info, Arena>>,
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&authority.key()) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
    #[session(signer = signer, authority = authority.key())]
    pub session_token: Option<Account<'info, SessionTokenV2>>,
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
    /// The player's game account (their cUSDC on the table).
    #[account(mut, address = game_ata_address(&player.authority) @ ErrorCode::InvalidTokenAccount)]
    pub game_ata: Box<Account<'info, TokenAccount>>,
    pub vault: TableVault<'info>,
}
