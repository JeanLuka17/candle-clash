//! Reads MagicBlock Pricing Oracle feeds (Pyth Lazer republished on the ER).
//!
//! Rules (SPEC §6 / magicblock skill):
//! - Only the ER copies are live. Base-layer copies are owned by the Delegation
//!   Program, so the owner check below rejects them by construction.
//! - Feeds are `PriceUpdateV3` accounts owned by `PriCems…`; never use
//!   `Account<PriceUpdateV2>`. Check key + owner, then decode unchecked.
//! - Never trust the stored `exponent` or assume a fixed scale. The raw price is
//!   expected at `FEED_EXPONENTS` (from `pyth_lazer_list.json`), but the oracle
//!   program is upgradeable: on 2026-12-17 two upgrades served BONK and PEPE
//!   100x smaller for a while and switched back in the middle of a duel.
//!   `PRICE_BANDS` and `MAX_MOVE_PCT` make such a change void the duel.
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

/// Real exponents from pyth_lazer_list.json (NOT the account's field).
pub const FEED_EXPONENTS: [i32; ASSET_COUNT] = [-8, -8, -8, -10, -10];

/// Maximum distance between the upstream publish time and the ER clock.
pub const MAX_PRICE_AGE_SECONDS: i64 = 10;

/// Plausible raw prices (min, max), inclusive, at `FEED_EXPONENTS`: about a
/// tenth to ten times the prices of 2026-12-17. `max < 100 * min`, so a price
/// whose scale shifts by 100x always leaves its band, in either direction.
/// An asset that really trades outside its band needs a program upgrade.
pub const PRICE_BANDS: [(i64, i64); ASSET_COUNT] = [
    (600_000_000, 59_900_000_000),         // SOL  $6 .. $599
    (500_000_000_000, 49_900_000_000_000), // BTC  $5 000 .. $499 000
    (15_000_000_000, 1_490_000_000_000),   // ETH  $150 .. $14 900
    (2_000, 199_000),                      // BONK $0.0000002 .. $0.0000199
    (4_000, 399_000),                      // PEPE $0.0000004 .. $0.0000399
];

/// Largest believable move of one asset during a duel, in percent. The largest
/// 60 s move in the recorded ER samples (analysis/data) is 0.42 %.
pub const MAX_MOVE_PCT: i128 = 5;

/// Every price is inside its asset's band.
pub fn in_band(prices: &[i64; ASSET_COUNT]) -> bool {
    prices
        .iter()
        .zip(PRICE_BANDS)
        .all(|(p, (min, max))| (min..=max).contains(p))
}

/// Start and end prices can be scored: all in band and no move above
/// `MAX_MOVE_PCT`. All five feeds count, also those not in either deck: one
/// broken feed means the oracle as a whole cannot be trusted at that moment.
pub fn can_score(start: &[i64; ASSET_COUNT], end: &[i64; ASSET_COUNT]) -> bool {
    in_band(start)
        && in_band(end)
        && start.iter().zip(end).all(|(s, e)| {
            let (s, e) = (*s as i128, *e as i128);
            (e - s).abs() * 100 <= s * MAX_MOVE_PCT
        })
}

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

#[cfg(test)]
mod tests {
    use super::*;

    // Duel request=19 on devnet-as, 2026-12-17 (settle tx 5ERd6rt7…).
    const INCIDENT_START: [i64; ASSET_COUNT] =
        [5_677_500_116, 4_536_976_879_980, 144_199_572_575, 191, 381];
    const INCIDENT_END: [i64; ASSET_COUNT] = [
        5_682_683_290,
        4_536_301_019_387,
        144_322_217_308,
        19_129,
        38_297,
    ];

    #[test]
    fn the_devnet_incident_cannot_be_scored() {
        assert!(!in_band(&INCIDENT_START));
        assert!(in_band(&INCIDENT_END));
        assert!(!can_score(&INCIDENT_START, &INCIDENT_END));
        assert!(!can_score(&INCIDENT_END, &INCIDENT_START));
        // Both ends 100x too small (duels 17 and 18): no move, still refused.
        assert!(!can_score(&INCIDENT_START, &INCIDENT_START));
        assert!(can_score(&INCIDENT_END, &INCIDENT_END));
    }

    #[test]
    fn a_100x_scale_shift_always_leaves_the_band() {
        for (min, max) in PRICE_BANDS {
            assert!(0 < min && min < max);
            assert!(max / 100 < min && min * 100 > max);
        }
    }

    #[test]
    fn moves_above_five_percent_cannot_be_scored() {
        for asset in 0..ASSET_COUNT {
            let mut start = INCIDENT_END;
            start[asset] = PRICE_BANDS[asset].0 * 10; // divisible by 100
            for sign in [1, -1] {
                let mut end = start;
                end[asset] = start[asset] + sign * start[asset] / 20;
                assert!(can_score(&start, &end), "exactly 5 % is allowed");
                end[asset] += sign;
                assert!(!can_score(&start, &end), "one tick more is not");
            }
        }
        // No overflow at the i64 extremes.
        assert!(!can_score(
            &[i64::MAX; ASSET_COUNT],
            &[i64::MIN; ASSET_COUNT]
        ));
    }
}
