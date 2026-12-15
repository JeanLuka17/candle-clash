//! Reads MagicBlock Pricing Oracle feeds (Pyth Lazer republished on the ER).
//!
//! Rules (SPEC §6 / magicblock skill):
//! - Only the ER copies are live. Base-layer copies are owned by the Delegation
//!   Program, so the owner check below rejects them by construction.
//! - Feeds are `PriceUpdateV3` accounts owned by `PriCems…`; never use
//!   `Account<PriceUpdateV2>`. Check key + owner, then decode unchecked.
//! - The stored `exponent` is wrong (+8 on every feed). Use `FEED_EXPONENTS`,
//!   copied from `pyth_lazer_list.json`.
//! - Require `posted_slot > 0`, `price > 0` and a fresh upstream `publish_time`.

use anchor_lang::prelude::*;
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

use crate::error::ErrorCode;
use crate::state::ASSET_COUNT;

pub const ORACLE_PROGRAM_ID: Pubkey = pubkey!("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
pub const PRICE_FEED_SEED: &[u8] = b"price_feed";
pub const ORACLE_PROVIDER: &[u8] = b"pyth-lazer";

/// Pyth Lazer ids, indexed by asset id (SOL, BTC, ETH, BONK, PEPE).
pub const FEED_LAZER_IDS: [u32; ASSET_COUNT] = [6, 1, 2, 9, 4];

/// Feed accounts: PDA [b"price_feed", b"pyth-lazer", <lazer id as decimal string>]
/// under the oracle program. Verified live on devnet-as ER on 2026-12-15.
pub const FEEDS: [Pubkey; ASSET_COUNT] = [
    pubkey!("ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu"), // SOL/USD  (6)
    pubkey!("71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr"), // BTC/USD  (1)
    pubkey!("5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG"), // ETH/USD  (2)
    pubkey!("4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss"), // BONK/USD (9)
    pubkey!("4vNPKfsD743Qixa993s4woso36m69H3uuqcnj6GMdH7x"), // PEPE/USD (4)
];

/// Real exponents from pyth_lazer_list.json (NOT the account's +8).
pub const FEED_EXPONENTS: [i32; ASSET_COUNT] = [-8, -8, -8, -10, -10];

/// Maximum distance between the upstream publish time and the ER clock.
pub const MAX_PRICE_AGE_SECONDS: i64 = 10;

/// Reads and validates one feed. Returns the raw integer price
/// (scale by `FEED_EXPONENTS[asset]` off-chain; ratios need no scaling).
pub fn read_price(asset: u8, feed: &AccountInfo, now: i64) -> Result<i64> {
    let idx = asset as usize;
    require!(idx < ASSET_COUNT, ErrorCode::InvalidAsset);
    require_keys_eq!(feed.key(), FEEDS[idx], ErrorCode::InvalidPriceFeed);
    require_keys_eq!(
        *feed.owner,
        ORACLE_PROGRAM_ID,
        ErrorCode::InvalidPriceFeedOwner
    );

    let data = feed.try_borrow_data()?;
    let update = PriceUpdateV2::try_deserialize_unchecked(&mut data.as_ref())
        .map_err(|_| error!(ErrorCode::InvalidPriceFeedData))?;
    let msg = &update.price_message;

    // The oracle stores the feed account's own address as feed_id.
    require!(
        msg.feed_id == feed.key().to_bytes(),
        ErrorCode::InvalidPriceFeed
    );
    require!(update.posted_slot > 0, ErrorCode::PriceNotPosted);
    require!(msg.price > 0, ErrorCode::InvalidPrice);

    let age = now
        .checked_sub(msg.publish_time)
        .ok_or(ErrorCode::MathOverflow)?;
    require!(
        age.checked_abs().ok_or(ErrorCode::MathOverflow)? <= MAX_PRICE_AGE_SECONDS,
        ErrorCode::StalePrice
    );
    Ok(msg.price)
}

/// Reads all five feeds, in asset order.
pub fn read_all_prices(feeds: [&AccountInfo; ASSET_COUNT], now: i64) -> Result<[i64; ASSET_COUNT]> {
    let mut prices = [0i64; ASSET_COUNT];
    for (asset, feed) in feeds.iter().enumerate() {
        prices[asset] = read_price(asset as u8, feed, now)?;
    }
    Ok(prices)
}
