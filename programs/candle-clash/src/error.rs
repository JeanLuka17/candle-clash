use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("unknown asset id")]
    InvalidAsset,
    #[msg("price feed account does not match the expected oracle feed")]
    InvalidPriceFeed,
    #[msg("price feed account is not owned by the pricing oracle (base-layer copy? read it on the ER)")]
    InvalidPriceFeedOwner,
    #[msg("price feed account could not be decoded")]
    InvalidPriceFeedData,
    #[msg("price feed has never been posted by the republisher")]
    PriceNotPosted,
    #[msg("price must be positive")]
    InvalidPrice,
    #[msg("price is stale")]
    StalePrice,
    #[msg("math overflow")]
    MathOverflow,
}
