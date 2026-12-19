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
    #[msg("stake must be between 0.1 and 100 cUSDC")]
    InvalidStake,
    #[msg("not enough cUSDC on the table")]
    InsufficientFunds,
    #[msg("pick references a missing card or has a bad direction")]
    InvalidPick,
    #[msg("the same card was picked twice")]
    DuplicatePick,
    #[msg("player already has a running duel")]
    AlreadyInDuel,
    #[msg("no free arena slot")]
    NoFreeSlot,
    #[msg("the table vault cannot cover this payout")]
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
    /// Unused since the game account (no SPL approvals); kept so later codes do not shift.
    #[msg("unused")]
    NotTokenDelegate,
    /// Unused since the game account (no SPL approvals); kept so later codes do not shift.
    #[msg("unused")]
    InsufficientAllowance,
    #[msg("not the expected cUSDC token account")]
    InvalidTokenAccount,
    #[msg("faucet limit reached for this wallet")]
    FaucetLimit,
    #[msg("wait 10 minutes between faucet claims")]
    FaucetCooldown,
    #[msg("the faucet is empty")]
    FaucetEmpty,
    #[msg("the duel is not stale yet")]
    DuelNotStale,
    #[msg("nothing to claim")]
    NothingOwed,
    #[msg("cash out amount must be between 0 and the table balance")]
    InvalidCashOut,
    #[msg("unknown practice move, invalid target or move already used")]
    InvalidPracticeMove,
    #[msg("practice move outside its time window")]
    PracticeWindow,
    #[msg("invalid World Boss event, validator or contribution")]
    InvalidBossEvent,
    #[msg("unexpected World Boss round or state")]
    InvalidBossRound,
    #[msg("outside the World Boss time window")]
    BossWindow,
    #[msg("prediction already committed for this round")]
    BossAlreadyCommitted,
    #[msg("World Boss round is full")]
    BossRoundFull,
}
