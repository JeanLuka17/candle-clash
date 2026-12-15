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
    #[msg("stake must be > 0")]
    InvalidStake,
    #[msg("not enough chips for this stake")]
    InsufficientChips,
    #[msg("pick references a missing card or has a bad direction")]
    InvalidPick,
    #[msg("the same card was picked twice")]
    DuplicatePick,
    #[msg("player already has a running duel")]
    AlreadyInDuel,
    #[msg("no free arena slot")]
    NoFreeSlot,
    #[msg("bot reserve cannot cover this stake")]
    ReserveTooLow,
    #[msg("invalid arena slot")]
    InvalidSlot,
    #[msg("duel is not running")]
    DuelNotRunning,
    #[msg("duel has not finished yet")]
    DuelNotFinished,
    #[msg("player account does not belong to this duel")]
    WrongPlayer,
    #[msg("signer is not allowed to do this")]
    Unauthorized,
    #[msg("duel is not waiting for randomness")]
    DuelNotPending,
    #[msg("VRF callback does not match the pending request")]
    RequestMismatch,
    #[msg("crank account does not match the expected PDA")]
    InvalidCrank,
    #[msg("a pack is already being opened")]
    PackPending,
    #[msg("no pack is being opened")]
    NoPackPending,
    #[msg("collection is full")]
    CollectionFull,
    #[msg("VRF request has not timed out yet")]
    VrfNotTimedOut,
    #[msg("cards cannot be sold while a duel is active")]
    SellDuringDuel,
    #[msg("no card at that index")]
    InvalidCard,
    #[msg("keep at least 3 cards to build a deck")]
    TooFewCards,
}
