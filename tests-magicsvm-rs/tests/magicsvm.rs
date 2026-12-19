#[path = "magicsvm/world_boss.rs"] mod world_boss;
use {
    anchor_lang::{
        prelude::{Instructions, Pubkey},
        solana_program::sysvar::SysvarId,
        AccountDeserialize, AccountSerialize, InstructionData, ToAccountMetas,
    },
    candle_clash::{
        accounts,
        duel::{bot_deck, pack_cards},
        instruction,
        oracle::{FEEDS, FEED_LAZER_IDS, MAX_PRICE_AGE_SECONDS},
        settle_crank_rent, Arena, Card, DuelSlot, FaucetClaim, Pick, Player, ARENA_SEED,
        ASSET_BONK, ASSET_BTC, ASSET_COUNT, ASSET_ETH, ASSET_SOL, CRANK_FUNDED_DUELS,
        CRANK_ITERATIONS, CRANK_LEAD_S, CUSDC, CUSDC_MINT, DECK_SIZE, DIRECTION_LONG,
        DIRECTION_SHORT, DUEL_DURATION_S, DUEL_PENDING_VRF, DUEL_RESOLVED, DUEL_RUNNING,
        ER_SLOTS_PER_SEC, FAUCET_AMOUNT, FAUCET_CLAIM_SEED, FAUCET_COOLDOWN_S, FAUCET_MAX_CLAIMS,
        FAUCET_SEED, GAME_SEED, MAX_CARDS, MAX_STAKE, MIN_STAKE, NO_DUEL, PACK_PRICE, PLAYER_SEED,
        RARITY_COMMON, SELL_PRICE_BY_RARITY, SETTLE_GRACE_S, STALE_DUEL_S, TABLE_VAULT_SEED,
        VRF_TIMEOUT_S, WINNER_A, WINNER_B, WINNER_TIE, WINNER_VOID, WINNER_VOID_PRICE,
    },
    magicsvm::{MagicSVM, TransactionTarget},
    solana_address::{address, Address},
    solana_clock::Clock,
    solana_instruction::{account_meta::AccountMeta, Instruction},
    solana_keypair::Keypair,
    solana_native_token::LAMPORTS_PER_SOL,
    solana_signer::Signer,
    std::{
        path::PathBuf,
        time::{SystemTime, UNIX_EPOCH},
    },
    test_utils::{as_address, as_pubkey, program_id_from_idl, send_ixs, sign_tx},
};

const ORACLE_PROGRAM_ID: Address = address!("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
const DELEGATION_PROGRAM_ID: Address = address!("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
const PRICE_FEED_SEED: &[u8] = b"price_feed";
const ORACLE_PROVIDER: &str = "pyth-lazer";
/// Live feeds store exponent +8 (wrong); mimic that so the program can't rely on it.
const LIVE_STORED_EXPONENT: i32 = 8;

const INITIALIZE_PRICE_FEED_DISCRIMINATOR: [u8; 8] = [68, 180, 81, 20, 102, 213, 145, 233];
const UPDATE_PRICE_FEED_DISCRIMINATOR: [u8; 8] = [28, 9, 93, 150, 86, 153, 188, 115];
const DELEGATE_PRICE_FEED_DISCRIMINATOR: [u8; 8] = [15, 179, 172, 145, 42, 73, 160, 241];

/// Raw prices (feed-list exponents: -8, -8, -8, -10, -10), shaped like devnet ER values.
const PRICES: [i64; ASSET_COUNT] = [
    5_571_514_974,
    4_498_433_418_597,
    138_588_100_810,
    17_959,
    35_312,
];

// Anchor custom error codes: 6000 + variant index in error.rs.
const ERR_INVALID_PRICE_FEED: u32 = 6001;
const ERR_INVALID_PRICE_FEED_OWNER: u32 = 6002;
const ERR_STALE_PRICE: u32 = 6006;
const ERR_INVALID_STAKE: u32 = 6008;
const ERR_INSUFFICIENT_FUNDS: u32 = 6009;
const ERR_RESERVE_TOO_LOW: u32 = 6014;
const ERR_DUEL_NOT_RUNNING: u32 = 6016;
const ERR_DUEL_NOT_FINISHED: u32 = 6017;
const ERR_DUEL_NOT_PENDING: u32 = 6020;
const ERR_PACK_PENDING: u32 = 6023;
const ERR_NO_PACK_PENDING: u32 = 6024;
const ERR_COLLECTION_FULL: u32 = 6025;
const ERR_VRF_NOT_TIMED_OUT: u32 = 6026;
const ERR_UNAUTHORIZED: u32 = 6019;
/// `session_keys::SessionError::InvalidToken`.
const ERR_INVALID_SESSION_TOKEN: u32 = 6001;
const ERR_SELL_DURING_DUEL: u32 = 6027;
const ERR_INVALID_CARD: u32 = 6028;
const ERR_TOO_FEW_CARDS: u32 = 6029;
const ERR_INVALID_TOKEN_ACCOUNT: u32 = 6032;
/// Anchor `ConstraintSeeds`.
const ERR_CONSTRAINT_SEEDS: u32 = 2006;
const ERR_FAUCET_LIMIT: u32 = 6033;
const ERR_FAUCET_COOLDOWN: u32 = 6034;
const ERR_FAUCET_EMPTY: u32 = 6035;
const ERR_DUEL_NOT_STALE: u32 = 6036;
const ERR_NOTHING_OWED: u32 = 6037;
const ERR_INVALID_CASH_OUT: u32 = 6038;

fn program_id() -> Address {
    program_id_from_idl(env!("CARGO_MANIFEST_DIR"), "candle_clash.json")
}

fn client_ix(data: impl InstructionData, accounts: impl ToAccountMetas) -> Instruction {
    test_utils::client_ix(program_id(), data, accounts)
}

fn fixture(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../tests/fixtures")
        .join(name)
}

fn now_unix() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("time")
        .as_secs() as i64
}

fn set_clock(svm: &mut MagicSVM, unix_timestamp: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = unix_timestamp;
    svm.set_sysvar(&clock);
    svm.ephemeral_mut().set_sysvar(&clock);
}

fn warp_clock(svm: &mut MagicSVM, seconds: i64) {
    let clock: Clock = svm.get_sysvar();
    set_clock(svm, clock.unix_timestamp + seconds);
}

fn pda(seeds: &[&[u8]], program_id: &Address) -> Address {
    Address::find_program_address(seeds, program_id).0
}

fn feed_address(lazer_id: u32) -> Address {
    let symbol = lazer_id.to_string();
    pda(
        &[
            PRICE_FEED_SEED,
            ORACLE_PROVIDER.as_bytes(),
            symbol.as_bytes(),
        ],
        &ORACLE_PROGRAM_ID,
    )
}

fn push_borsh_str(buf: &mut Vec<u8>, value: &str) {
    buf.extend_from_slice(&(value.len() as u32).to_le_bytes());
    buf.extend_from_slice(value.as_bytes());
}

fn feed_header(discriminator: [u8; 8], lazer_id: u32) -> Vec<u8> {
    let mut data = discriminator.to_vec();
    push_borsh_str(&mut data, ORACLE_PROVIDER);
    push_borsh_str(&mut data, &lazer_id.to_string());
    data
}

fn initialize_price_feed_ix(payer: Address, lazer_id: u32) -> Instruction {
    let feed = feed_address(lazer_id);
    let mut data = feed_header(INITIALIZE_PRICE_FEED_DISCRIMINATOR, lazer_id);
    data.extend_from_slice(feed.as_ref());
    data.extend_from_slice(&LIVE_STORED_EXPONENT.to_le_bytes());
    Instruction {
        program_id: ORACLE_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(payer, true),
            AccountMeta::new(feed, false),
            AccountMeta::new_readonly(solana_sdk_ids::system_program::id(), false),
        ],
        data,
    }
}

fn update_price_feed_ix(
    payer: Address,
    lazer_id: u32,
    price: i64,
    timestamp_ns: u64,
) -> Instruction {
    let feed = feed_address(lazer_id);
    let mut data = feed_header(UPDATE_PRICE_FEED_DISCRIMINATOR, lazer_id);
    data.extend_from_slice(feed.as_ref());
    data.extend_from_slice(&timestamp_ns.to_le_bytes());
    data.extend_from_slice(&(price as i128).to_le_bytes());
    data.extend_from_slice(&[0u8; 128]);
    data.push(0);
    Instruction {
        program_id: ORACLE_PROGRAM_ID,
        accounts: vec![AccountMeta::new(payer, true), AccountMeta::new(feed, false)],
        data,
    }
}

fn delegate_price_feed_ix(payer: Address, lazer_id: u32) -> Instruction {
    let feed = feed_address(lazer_id);
    let buffer = pda(&[b"buffer", feed.as_ref()], &ORACLE_PROGRAM_ID);
    let record = pda(&[b"delegation", feed.as_ref()], &DELEGATION_PROGRAM_ID);
    let metadata = pda(
        &[b"delegation-metadata", feed.as_ref()],
        &DELEGATION_PROGRAM_ID,
    );
    Instruction {
        program_id: ORACLE_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(payer, true),
            AccountMeta::new(feed, false),
            AccountMeta::new(buffer, false),
            AccountMeta::new(record, false),
            AccountMeta::new(metadata, false),
            AccountMeta::new_readonly(ORACLE_PROGRAM_ID, false),
            AccountMeta::new_readonly(DELEGATION_PROGRAM_ID, false),
            AccountMeta::new_readonly(solana_sdk_ids::system_program::id(), false),
        ],
        data: feed_header(DELEGATE_PRICE_FEED_DISCRIMINATOR, lazer_id),
    }
}

fn oracle_timestamp_ns(svm: &MagicSVM) -> u64 {
    let clock: Clock = svm.get_sysvar();
    clock.unix_timestamp as u64 * 1_000_000_000
}

/// Pushes fresh prices for all five feeds on the ER (where the republisher writes).
fn update_feeds_on_er(svm: &mut MagicSVM, admin: &Keypair, prices: [i64; ASSET_COUNT]) {
    let ts = oracle_timestamp_ns(svm);
    let ixs: Vec<_> = FEED_LAZER_IDS
        .iter()
        .zip(prices)
        .map(|(id, price)| update_price_feed_ix(admin.pubkey(), *id, price, ts))
        .collect();
    send_ixs(
        svm,
        TransactionTarget::Ephemeral,
        &[admin],
        ixs,
        "update feeds on ER",
    );
}

/// Boots MagicSVM with the program + oracle, creates the 5 feeds on base,
/// delegates them (as on devnet) and posts prices on the ER.
fn setup() -> (MagicSVM, Keypair) {
    let admin = Keypair::new();
    let mut svm = MagicSVM::new();
    set_clock(&mut svm, now_unix());
    svm.warp_to_slot(100);

    let so = test_utils::program_so_path(env!("CARGO_MANIFEST_DIR"), "candle_clash");
    svm.add_program_from_file(program_id(), so).unwrap();
    svm.add_program_from_file(ORACLE_PROGRAM_ID, fixture("ephemeral_oracle.so"))
        .unwrap();
    svm.airdrop(&admin.pubkey(), 10 * LAMPORTS_PER_SOL).unwrap();

    for id in FEED_LAZER_IDS {
        send_ixs(
            &mut svm,
            TransactionTarget::Base,
            &[&admin],
            vec![
                initialize_price_feed_ix(admin.pubkey(), id),
                delegate_price_feed_ix(admin.pubkey(), id),
            ],
            "init + delegate feed",
        );
    }
    update_feeds_on_er(&mut svm, &admin, PRICES);
    (svm, admin)
}

fn read_prices_ix(feeds: [Address; ASSET_COUNT]) -> Instruction {
    client_ix(
        instruction::ReadPrices {},
        accounts::ReadPrices {
            feeds: feeds_accounts(feeds),
        },
    )
}

fn feeds_accounts(feeds: [Address; ASSET_COUNT]) -> accounts::PriceFeeds {
    accounts::PriceFeeds {
        sol_feed: as_pubkey(&feeds[0]),
        btc_feed: as_pubkey(&feeds[1]),
        eth_feed: as_pubkey(&feeds[2]),
        bonk_feed: as_pubkey(&feeds[3]),
        pepe_feed: as_pubkey(&feeds[4]),
    }
}

fn canonical_feeds() -> [Address; ASSET_COUNT] {
    FEEDS.map(as_address)
}

/// Sends a tx expected to succeed and returns its program return data.
fn send_ok(
    svm: &mut MagicSVM,
    target: TransactionTarget,
    payer: &Keypair,
    ix: Instruction,
) -> Vec<u8> {
    let tx = sign_tx(&[payer], &[ix], svm.latest_blockhash_for(target));
    let meta = svm
        .send_transaction_to(target, tx)
        .unwrap_or_else(|f| panic!("tx failed on {target:?}: {:?}\n{:#?}", f.err, f.meta.logs));
    svm.expire_blockhash_for(target);
    meta.return_data.data
}

/// Sends a tx expected to fail with the given Anchor custom error.
fn send_err(
    svm: &mut MagicSVM,
    target: TransactionTarget,
    payer: &Keypair,
    ix: Instruction,
    code: u32,
) {
    let tx = sign_tx(&[payer], &[ix], svm.latest_blockhash_for(target));
    let failed = svm
        .send_transaction_to(target, tx)
        .err()
        .unwrap_or_else(|| panic!("expected error {code} on {target:?}"));
    svm.expire_blockhash_for(target);
    let err = format!("{:?}", failed.err);
    assert!(
        err.contains(&format!("Custom({code})")),
        "expected {code}, got {err}\n{:#?}",
        failed.meta.logs
    );
}

fn decode_prices(data: &[u8]) -> [i64; ASSET_COUNT] {
    assert_eq!(data.len(), 8 * ASSET_COUNT, "return data length");
    std::array::from_fn(|i| i64::from_le_bytes(data[i * 8..i * 8 + 8].try_into().unwrap()))
}

#[test]
fn feed_constants_match_oracle_pdas() {
    for (asset, id) in FEED_LAZER_IDS.iter().enumerate() {
        assert_eq!(as_address(FEEDS[asset]), feed_address(*id), "asset {asset}");
    }
}

#[test]
fn read_prices_on_er_returns_all_five() {
    let (mut svm, admin) = setup();
    let data = send_ok(
        &mut svm,
        TransactionTarget::Ephemeral,
        &admin,
        read_prices_ix(canonical_feeds()),
    );
    assert_eq!(decode_prices(&data), PRICES);

    // A newer tick is picked up.
    let mut next = PRICES;
    next[ASSET_SOL as usize] += 1_000_000;
    update_feeds_on_er(&mut svm, &admin, next);
    let data = send_ok(
        &mut svm,
        TransactionTarget::Ephemeral,
        &admin,
        read_prices_ix(canonical_feeds()),
    );
    assert_eq!(decode_prices(&data), next);
}

#[test]
fn read_prices_rejects_base_layer_copies() {
    // Base copies are owned by the Delegation Program (and stale): owner check fails.
    let (mut svm, admin) = setup();
    for feed in canonical_feeds() {
        assert_eq!(
            svm.get_account_for(TransactionTarget::Base, &feed)
                .unwrap()
                .owner,
            DELEGATION_PROGRAM_ID
        );
        assert_eq!(
            svm.get_account_for(TransactionTarget::Ephemeral, &feed)
                .unwrap()
                .owner,
            ORACLE_PROGRAM_ID
        );
    }
    send_err(
        &mut svm,
        TransactionTarget::Base,
        &admin,
        read_prices_ix(canonical_feeds()),
        ERR_INVALID_PRICE_FEED_OWNER,
    );
}

#[test]
fn read_prices_rejects_wrong_feed() {
    let (mut svm, admin) = setup();
    let mut feeds = canonical_feeds();
    feeds.swap(0, 1); // BTC feed in the SOL slot
    send_err(
        &mut svm,
        TransactionTarget::Ephemeral,
        &admin,
        read_prices_ix(feeds),
        ERR_INVALID_PRICE_FEED,
    );
}

#[test]
fn read_prices_rejects_stale_feed() {
    let (mut svm, admin) = setup();
    warp_clock(&mut svm, MAX_PRICE_AGE_SECONDS);
    send_ok(
        &mut svm,
        TransactionTarget::Ephemeral,
        &admin,
        read_prices_ix(canonical_feeds()),
    );
    warp_clock(&mut svm, 1);
    send_err(
        &mut svm,
        TransactionTarget::Ephemeral,
        &admin,
        read_prices_ix(canonical_feeds()),
        ERR_STALE_PRICE,
    );
}

#[test]
fn init_player_creates_player_with_starter_cards() {
    let (mut svm, _admin) = setup();
    let user = Keypair::new();
    svm.airdrop(&user.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let player = pda(&[PLAYER_SEED, user.pubkey().as_ref()], &program_id());
    let ix = || {
        client_ix(
            instruction::InitPlayer {},
            accounts::InitPlayer {
                authority: as_pubkey(&user.pubkey()),
                player: as_pubkey(&player),
                system_program: anchor_lang::system_program::ID,
            },
        )
    };
    send_ok(&mut svm, TransactionTarget::Base, &user, ix());

    let account = svm
        .get_account_for(TransactionTarget::Base, &player)
        .expect("player");
    assert_eq!(account.owner, program_id());
    assert!(account.data.len() < 10_240, "must stay committable");
    let p = Player::try_deserialize(&mut account.data.as_slice()).expect("decode player");
    assert_eq!(as_address(p.authority), user.pubkey());
    assert_eq!(p.owed, 0);
    assert_eq!(p.card_count, 3);
    assert_eq!(
        p.cards[0],
        Card {
            asset: ASSET_SOL,
            rarity: RARITY_COMMON,
            power_bps: 14_400
        }
    );
    assert_eq!(
        p.cards[1],
        Card {
            asset: ASSET_BTC,
            rarity: RARITY_COMMON,
            power_bps: 14_200
        }
    );
    assert_eq!(
        p.cards[2],
        Card {
            asset: ASSET_ETH,
            rarity: RARITY_COMMON,
            power_bps: 14_000
        }
    );
    assert!(p.cards[3..MAX_CARDS].iter().all(|c| *c == Card::default()));
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 0, 0));
    assert!(!p.pending_pack);

    // Second init must fail (account already exists), so starter cards can't be re-minted.
    let tx = sign_tx(
        &[&user],
        &[ix()],
        svm.latest_blockhash_for(TransactionTarget::Base),
    );
    assert!(svm
        .send_transaction_to(TransactionTarget::Base, tx)
        .is_err());
}

// ------------------------------------------------------------------ cUSDC on both layers

const TOKEN_PROGRAM_ID: Address = address!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM_ID: Address = address!("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const ESPL_PROGRAM_ID: Address = address!("SPLxh1LVZzEkX99H6rqYizhytLWPZVV296zyYDPagv2");
/// The bot's bankroll in the table vault.
const VAULT_FUNDS: u64 = 10_000 * CUSDC;
/// What a player puts on the table in most tests (one faucet claim).
const TABLE: u64 = 100 * CUSDC;
/// A typical stake: 10 chips of the chips edition.
const STAKE: u64 = CUSDC;

fn mint() -> Address {
    as_address(CUSDC_MINT)
}

fn ata(owner: &Address) -> Address {
    pda(
        &[owner.as_ref(), TOKEN_PROGRAM_ID.as_ref(), mint().as_ref()],
        &ATA_PROGRAM_ID,
    )
}

fn table_vault() -> Address {
    pda(&[TABLE_VAULT_SEED], &program_id())
}

/// The PDA that owns `wallet`'s game account (their cUSDC on the table).
fn game(wallet: &Address) -> Address {
    pda(&[GAME_SEED, wallet.as_ref()], &program_id())
}

fn faucet() -> Address {
    pda(&[FAUCET_SEED], &program_id())
}

fn stock(owner: Address, data: Vec<u8>) -> solana_account::Account {
    solana_account::Account {
        lamports: 10_000_000,
        data,
        owner,
        executable: false,
        rent_epoch: 0,
    }
}

/// SPL Mint: authority set, 6 decimals, initialized, no freeze authority.
fn mint_data(authority: &Address) -> Vec<u8> {
    let mut d = vec![0u8; 82];
    d[0..4].copy_from_slice(&1u32.to_le_bytes());
    d[4..36].copy_from_slice(authority.as_ref());
    d[44] = 6;
    d[45] = 1;
    d
}

/// SPL token account: no delegate, initialized.
fn token_account_data(owner: &Address, amount: u64) -> Vec<u8> {
    let mut d = vec![0u8; 165];
    d[0..32].copy_from_slice(mint().as_ref());
    d[32..64].copy_from_slice(owner.as_ref());
    d[64..72].copy_from_slice(&amount.to_le_bytes());
    d[108] = 1;
    d
}

fn set_mint(svm: &mut MagicSVM, authority: &Address) {
    svm.set_account(mint(), stock(TOKEN_PROGRAM_ID, mint_data(authority)))
        .unwrap();
}

/// A plain base-layer token account at `owner`'s ATA.
fn set_base_tokens(svm: &mut MagicSVM, owner: &Address, amount: u64) -> Address {
    let a = ata(owner);
    svm.set_account(
        a,
        stock(TOKEN_PROGRAM_ID, token_account_data(owner, amount)),
    )
    .unwrap();
    a
}

/// What `delegateSpl` leaves behind: `owner`'s eATA holding `amount`, delegated,
/// so MagicSVM projects it onto the ER as a writable token account at the ATA.
fn put_on_table(svm: &mut MagicSVM, owner: &Address, amount: u64) -> Address {
    let (eata, bump) =
        Address::find_program_address(&[owner.as_ref(), mint().as_ref()], &ESPL_PROGRAM_ID);
    let mut data = Vec::with_capacity(73);
    data.extend_from_slice(owner.as_ref());
    data.extend_from_slice(mint().as_ref());
    data.extend_from_slice(&amount.to_le_bytes());
    data.push(bump);
    svm.set_account(eata, stock(ESPL_PROGRAM_ID, data)).unwrap();
    svm.delegate_account(eata).expect("delegate eATA");
    ata(owner)
}

fn token_field(svm: &MagicSVM, target: TransactionTarget, owner: &Address, at: usize) -> [u8; 8] {
    let acc = svm
        .get_account_for(target, &ata(owner))
        .expect("token account");
    assert_eq!(acc.owner, TOKEN_PROGRAM_ID);
    acc.data[at..at + 8].try_into().unwrap()
}

fn er_balance(svm: &MagicSVM, owner: &Address) -> u64 {
    u64::from_le_bytes(token_field(svm, TransactionTarget::Ephemeral, owner, 64))
}

fn base_balance(svm: &MagicSVM, owner: &Address) -> u64 {
    u64::from_le_bytes(token_field(svm, TransactionTarget::Base, owner, 64))
}

fn vault_balance(svm: &MagicSVM) -> u64 {
    er_balance(svm, &table_vault())
}

/// SPL Token `Transfer` signed by `authority` (owner or delegate).
fn spl_transfer_ix(from: &Address, to: &Address, authority: &Address, amount: u64) -> Instruction {
    let mut data = vec![3u8];
    data.extend_from_slice(&amount.to_le_bytes());
    Instruction {
        program_id: TOKEN_PROGRAM_ID,
        accounts: vec![
            AccountMeta::new(*from, false),
            AccountMeta::new(*to, false),
            AccountMeta::new_readonly(*authority, true),
        ],
        data,
    }
}

fn vault_accounts() -> accounts::TableVault {
    accounts::TableVault {
        vault_ata: as_pubkey(&ata(&table_vault())),
        table_vault: as_pubkey(&table_vault()),
        token_program: as_pubkey(&TOKEN_PROGRAM_ID),
    }
}

#[test]
fn cusdc_addresses_match_the_program() {
    assert_eq!(
        as_address(candle_clash::table_vault_address()),
        table_vault()
    );
    assert_eq!(
        as_address(candle_clash::vault_ata_address()),
        ata(&table_vault())
    );
    assert_eq!(as_address(candle_clash::faucet_address()), faucet());
    let user = Keypair::new().pubkey();
    assert_eq!(
        as_address(candle_clash::ata_address(&as_pubkey(&user))),
        ata(&user)
    );
    assert_eq!(
        as_address(candle_clash::game_address(&as_pubkey(&user))),
        game(&user)
    );
    assert_eq!(
        as_address(candle_clash::game_ata_address(&as_pubkey(&user))),
        ata(&game(&user))
    );
}

// ------------------------------------------------- duels: VRF bot deck + crank settle

const VRF_PROGRAM_ID: Address = address!("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");
const EPHEMERAL_QUEUE: Address = address!("5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc");
const SLOT_HASHES: Address = address!("SysvarS1otHashes111111111111111111111111111");
const HYDRA_EPHEMERAL_ID: Address = address!("eHyd5BU8QffvHi4GnXwxrK4WpS7pM2x9UGKHBWii7mf");
const EPHEMERAL_VAULT_ID: Address = address!("MagicVau1t999999999999999999999999999999999");
const MAGIC_PROGRAM_ID: Address = address!("Magic11111111111111111111111111111111111111");
const HYDRA_TRIGGER: u8 = 1;

/// Pinned VRF output; distinct bytes so every chunk matters.
const RANDOMNESS: [u8; 32] = [
    42, 7, 199, 3, 88, 150, 61, 12, 240, 5, 77, 33, 190, 101, 9, 64, 18, 222, 140, 56, 97, 2, 173,
    81, 36, 210, 125, 14, 69, 251, 160, 28,
];

fn delegate_ix_accounts(account: Address) -> (Pubkey, Pubkey, Pubkey) {
    (
        as_pubkey(&pda(&[b"buffer", account.as_ref()], &program_id())),
        as_pubkey(&pda(
            &[b"delegation", account.as_ref()],
            &DELEGATION_PROGRAM_ID,
        )),
        as_pubkey(&pda(
            &[b"delegation-metadata", account.as_ref()],
            &DELEGATION_PROGRAM_ID,
        )),
    )
}

fn with_validator(mut ix: Instruction, validator: Address) -> Instruction {
    ix.accounts
        .push(AccountMeta::new_readonly(validator, false));
    ix
}

fn arena_address() -> Address {
    pda(&[ARENA_SEED], &program_id())
}

fn player_address(user: &Address) -> Address {
    pda(&[PLAYER_SEED, user.as_ref()], &program_id())
}

fn program_identity() -> Pubkey {
    as_pubkey(&pda(&[b"identity"], &program_id()))
}

fn er_slot(svm: &MagicSVM) -> u64 {
    svm.ephemeral().get_sysvar::<Clock>().slot
}

struct World {
    svm: MagicSVM,
    admin: Keypair,
    user: Keypair,
}

/// Feeds live on the ER, Arena + Player created on base and delegated,
/// Hydra loaded, the table vault holds VAULT_FUNDS and the player has TABLE
/// cUSDC on the ER. The VRF randomness is pinned so bot decks / packs are known.
fn duel_world() -> World {
    duel_world_with(VAULT_FUNDS, TABLE)
}

fn duel_world_with(vault_funds: u64, table: u64) -> World {
    let (mut svm, admin) = setup();
    set_mint(&mut svm, &admin.pubkey());
    svm.add_program_from_file(HYDRA_EPHEMERAL_ID, fixture("hydra_ephemeral.so"))
        .unwrap();
    svm.add_program_from_file(as_address(session_keys::ID), fixture("session-keys.so"))
        .unwrap();
    svm.set_vrf_randomness(Some(RANDOMNESS));
    let user = Keypair::new();
    svm.airdrop(&user.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let validator = svm.validator_identity();
    let arena = arena_address();
    let player = player_address(&user.pubkey());

    let init_arena = client_ix(
        instruction::InitArena {},
        accounts::InitArena {
            authority: as_pubkey(&admin.pubkey()),
            arena: as_pubkey(&arena),
            system_program: anchor_lang::system_program::ID,
        },
    );
    let (buffer_arena, delegation_record_arena, delegation_metadata_arena) =
        delegate_ix_accounts(arena);
    let delegate_arena = with_validator(
        client_ix(
            instruction::DelegateArena {},
            accounts::DelegateArena {
                authority: as_pubkey(&admin.pubkey()),
                arena: as_pubkey(&arena),
                buffer_arena,
                delegation_record_arena,
                delegation_metadata_arena,
                owner_program: as_pubkey(&program_id()),
                delegation_program: as_pubkey(&DELEGATION_PROGRAM_ID),
                system_program: anchor_lang::system_program::ID,
            },
        ),
        validator,
    );
    send_ixs(
        &mut svm,
        TransactionTarget::Base,
        &[&admin],
        vec![init_arena, delegate_arena],
        "init + delegate arena",
    );

    join_base(&mut svm, &user);
    for account in [arena, player] {
        assert_eq!(
            svm.get_account_for(TransactionTarget::Base, &account)
                .unwrap()
                .owner,
            DELEGATION_PROGRAM_ID
        );
    }
    put_on_table(&mut svm, &table_vault(), vault_funds);
    put_on_table(&mut svm, &game(&user.pubkey()), table);
    World { svm, admin, user }
}

/// `init_player` + `delegate_player` on base, as the app's single entry transaction does.
fn join_base(svm: &mut MagicSVM, user: &Keypair) {
    let validator = svm.validator_identity();
    let player = player_address(&user.pubkey());
    let init_player = client_ix(
        instruction::InitPlayer {},
        accounts::InitPlayer {
            authority: as_pubkey(&user.pubkey()),
            player: as_pubkey(&player),
            system_program: anchor_lang::system_program::ID,
        },
    );
    let (buffer_player, delegation_record_player, delegation_metadata_player) =
        delegate_ix_accounts(player);
    let delegate_player = with_validator(
        client_ix(
            instruction::DelegatePlayer {},
            accounts::DelegatePlayer {
                authority: as_pubkey(&user.pubkey()),
                player: as_pubkey(&player),
                buffer_player,
                delegation_record_player,
                delegation_metadata_player,
                owner_program: as_pubkey(&program_id()),
                delegation_program: as_pubkey(&DELEGATION_PROGRAM_ID),
                system_program: anchor_lang::system_program::ID,
            },
        ),
        validator,
    );
    send_ixs(
        svm,
        TransactionTarget::Base,
        &[user],
        vec![init_player, delegate_player],
        "init + delegate player",
    );
}

/// A second player joins and puts TABLE cUSDC on the table.
fn join(w: &mut World, user: &Keypair) {
    join_base(&mut w.svm, user);
    put_on_table(&mut w.svm, &game(&user.pubkey()), TABLE);
}

fn start_ix(user: &Address, picks: [Pick; DECK_SIZE], stake: u64) -> Instruction {
    client_ix(
        instruction::StartDuelVsBot { picks, stake },
        accounts::StartDuelVsBot {
            signer: as_pubkey(user),
            authority: as_pubkey(user),
            session_token: None,
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            oracle_queue: as_pubkey(&EPHEMERAL_QUEUE),
            game: as_pubkey(&game(user)),
            game_ata: as_pubkey(&ata(&game(user))),
            vault: vault_accounts(),
            program_identity: program_identity(),
            vrf_program: as_pubkey(&VRF_PROGRAM_ID),
            slot_hashes: as_pubkey(&SLOT_HASHES),
            system_program: anchor_lang::system_program::ID,
        },
    )
}

fn settle_ix(payer: &Address, user: &Address, slot: u8) -> Instruction {
    client_ix(
        instruction::SettleDuel { slot },
        accounts::SettleDuel {
            payer: as_pubkey(payer),
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            feeds: feeds_accounts(canonical_feeds()),
            game_ata: as_pubkey(&ata(&game(user))),
            vault: vault_accounts(),
        },
    )
}

/// The crank's scheduled instruction, exactly as the program stores it.
fn crank_settle_ix(user: &Address, slot: u8) -> Instruction {
    client_ix(
        instruction::CrankSettleDuel { slot },
        accounts::CrankSettleDuel {
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            feeds: feeds_accounts(canonical_feeds()),
            instructions_sysvar: Instructions::id(),
            game_ata: as_pubkey(&ata(&game(user))),
            vault: vault_accounts(),
        },
    )
}

/// What a Hydra cranker sends: `Trigger` followed by the scheduled instruction.
fn crank_run(crank: Pubkey, cranker: &Address, user: &Address, slot: u8) -> Vec<Instruction> {
    vec![
        Instruction {
            program_id: HYDRA_EPHEMERAL_ID,
            accounts: vec![
                AccountMeta::new(as_address(crank), false),
                AccountMeta::new(*cranker, true),
                AccountMeta::new_readonly(as_address(Instructions::id()), false),
            ],
            data: vec![HYDRA_TRIGGER],
        },
        crank_settle_ix(user, slot),
    ]
}

fn try_er(svm: &mut MagicSVM, signer: &Keypair, ixs: &[Instruction]) -> Result<(), String> {
    svm.expire_blockhash_for(TransactionTarget::Ephemeral);
    let tx = sign_tx(
        &[signer],
        ixs,
        svm.latest_blockhash_for(TransactionTarget::Ephemeral),
    );
    svm.send_transaction_to(TransactionTarget::Ephemeral, tx)
        .map(|_| ())
        .map_err(|f| format!("{:?}", f.err))
}

/// Advances one slot so MagicSVM fulfils pending VRF requests; returns callback results.
fn fulfill_vrf(svm: &mut MagicSVM) -> Vec<Result<(), String>> {
    let slot = svm.get_sysvar::<Clock>().slot;
    svm.warp_to_slot(slot + 1)
        .into_iter()
        .map(|r| {
            r.map(|_| ())
                .map_err(|f| format!("{:?} {:#?}", f.err, f.meta.logs))
        })
        .collect()
}

fn er_player(svm: &MagicSVM, user: &Address) -> Player {
    let acc = svm
        .get_account_for(TransactionTarget::Ephemeral, &player_address(user))
        .expect("player on ER");
    Player::try_deserialize(&mut acc.data.as_slice()).expect("decode player")
}

fn er_arena(svm: &MagicSVM) -> Arena {
    let acc = svm
        .get_account_for(TransactionTarget::Ephemeral, &arena_address())
        .expect("arena on ER");
    assert!(acc.data.len() < 10_240, "arena must stay committable");
    Arena::try_deserialize(&mut acc.data.as_slice()).expect("decode arena")
}

fn picks(directions: [i8; DECK_SIZE]) -> [Pick; DECK_SIZE] {
    std::array::from_fn(|i| Pick {
        card_idx: i as u8,
        direction: directions[i],
    })
}

/// Power by [asset][rarity] from analysis/REPORT.md, written out here rather
/// than imported so a change to the program's table has to be made on purpose.
const EXPECTED_POWER: [[i128; 4]; ASSET_COUNT] = [
    [14_400, 18_000, 21_600, 28_800], // SOL
    [14_200, 17_700, 21_300, 28_300], // BTC
    [14_000, 17_500, 21_000, 28_000], // ETH
    [10_400, 13_000, 15_600, 20_900], // BONK
    [10_000, 12_500, 15_000, 20_000], // PEPE
];

/// Independent re-implementation of SPEC §5 scoring (not calling the program crate).
/// Power comes from the (asset, rarity) table, never from the stored `power_bps`.
/// Moves in hundredths of a bps; scores in hundredths of a point.
fn expected_score(cards: &[Card], deck: &[Pick], start: &[i64], end: &[i64]) -> i64 {
    cards
        .iter()
        .zip(deck)
        .map(|(c, p)| {
            let a = c.asset as usize;
            let power = EXPECTED_POWER[a][c.rarity as usize];
            let mv = (end[a] as i128 - start[a] as i128) * 1_000_000 / start[a] as i128;
            (mv * p.direction as i128 * power / 10_000) as i64
        })
        .sum()
}

/// Move each asset by -300, 0 or +300 bps and return the first price vector
/// for which `want(score_a, score_b, moves)` holds.
fn find_end_prices(
    duel: &DuelSlot,
    want: impl Fn(i64, i64, &[i64; ASSET_COUNT]) -> bool,
) -> ([i64; ASSET_COUNT], i64, i64) {
    for code in 0..3usize.pow(ASSET_COUNT as u32) {
        let mut c = code;
        let moves: [i64; ASSET_COUNT] = std::array::from_fn(|_| {
            let m = (c % 3) as i64 * 300 - 300;
            c /= 3;
            m
        });
        let end: [i64; ASSET_COUNT] =
            std::array::from_fn(|i| duel.start_price[i] * (10_000 + moves[i]) / 10_000);
        let a = expected_score(&duel.cards_a, &duel.deck_a, &duel.start_price, &end);
        let b = expected_score(&duel.cards_b, &duel.deck_b, &duel.start_price, &end);
        if want(a, b, &moves) {
            return (end, a, b);
        }
    }
    panic!(
        "no price path satisfies the scenario for bot deck {:?}",
        duel.cards_b
    );
}

/// Requests a duel (no VRF fulfilment yet). Returns the slot.
fn request(w: &mut World, directions: [i8; DECK_SIZE], stake: u64) -> u8 {
    let ret = send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        start_ix(&w.user.pubkey(), picks(directions), stake),
    );
    ret[0]
}

/// Requests a duel and lets the VRF callback start it.
/// Returns (slot, slot state, ER slot at which the duel started).
fn start(w: &mut World, directions: [i8; DECK_SIZE], stake: u64) -> (u8, DuelSlot, u64) {
    let slot = request(w, directions, stake);
    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 1, "one VRF callback");
    results[0].clone().expect("bot deck callback");
    let started_at = er_slot(&w.svm);
    (slot, er_arena(&w.svm).duels[slot as usize], started_at)
}

/// First slot at which the duel's crank may run.
fn crank_start_slot(started_at: u64) -> u64 {
    started_at + (DUEL_DURATION_S as u64 - CRANK_LEAD_S) * ER_SLOTS_PER_SEC
}

/// Warps past the duel, posts `end` on the ER and runs the crank like a cranker would.
fn finish_by_crank(
    w: &mut World,
    slot: u8,
    duel: &DuelSlot,
    started_at: u64,
    end: [i64; ASSET_COUNT],
) {
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64);
    w.svm.warp_to_slot(crank_start_slot(started_at));
    update_feeds_on_er(&mut w.svm, &w.admin, end);
    let run = crank_run(duel.crank, &w.admin.pubkey(), &w.user.pubkey(), slot);
    w.svm.expire_blockhash_for(TransactionTarget::Ephemeral);
    let tx = sign_tx(
        &[&w.admin],
        &run,
        w.svm.latest_blockhash_for(TransactionTarget::Ephemeral),
    );
    let meta = w
        .svm
        .send_transaction_to(TransactionTarget::Ephemeral, tx)
        .unwrap_or_else(|f| panic!("crank run: {:?}\n{:#?}", f.err, f.meta.logs));
    // The frontend reads the end prices from this log line.
    let expected = format!(
        "duel end prices request={} {} {} {} {} {}",
        duel.request_id, end[0], end[1], end[2], end[3], end[4]
    );
    assert!(
        meta.logs.iter().any(|l| l.ends_with(&expected)),
        "missing `{expected}` in {:#?}",
        meta.logs
    );
}

// ------------------------------------------------------------------ 1) VRF bot deck

#[test]
fn duel_starts_only_when_vrf_callback_arrives() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let slot = request(&mut w, [DIRECTION_LONG; 3], STAKE);

    // Requested: stake locked, but no deck and no start prices yet.
    let pending = er_arena(&w.svm).duels[slot as usize];
    assert_eq!(pending.status, DUEL_PENDING_VRF);
    assert_eq!(pending.start_price, [0; ASSET_COUNT]);
    assert_eq!(pending.cards_b, [Card::default(); DECK_SIZE]);
    assert_eq!(as_address(pending.player_a), user);
    assert_eq!(pending.stake, STAKE);
    assert_eq!(
        pending.cards_a.map(|c| c.asset),
        [ASSET_SOL, ASSET_BTC, ASSET_ETH]
    );
    let p = er_player(&w.svm, &user);
    assert_eq!(p.active_slot, slot);
    // The stake moved into the vault, which now owes this duel at most 2 x stake.
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE - STAKE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS + STAKE);
    assert_eq!(er_arena(&w.svm).committed, 2 * STAKE);

    // Prices move while waiting for randomness: start prices come from the callback.
    let mut later = PRICES;
    later[ASSET_SOL as usize] += 7_000_000;
    update_feeds_on_er(&mut w.svm, &w.admin, later);

    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 1);
    results[0].clone().expect("callback");

    let running = er_arena(&w.svm).duels[slot as usize];
    assert_eq!(running.status, DUEL_RUNNING);
    assert_eq!(
        running.start_price, later,
        "start prices read in the callback"
    );
    let (cards_b, deck_b) = bot_deck(RANDOMNESS);
    assert_eq!(
        running.cards_b, cards_b,
        "bot deck comes from the VRF output"
    );
    assert_eq!(running.deck_b, deck_b);
    assert_eq!(running.duration_s, DUEL_DURATION_S);
    assert_eq!(
        running.crank,
        candle_clash::settle_crank_address(&as_pubkey(&arena_address()), slot, running.request_id)
    );
    // The crank exists, owned by Hydra.
    let crank = w
        .svm
        .get_account_for(TransactionTarget::Ephemeral, &as_address(running.crank))
        .expect("crank created");
    assert_eq!(crank.owner, HYDRA_EPHEMERAL_ID);
}

#[test]
fn spoofed_bot_deck_callback_is_rejected() {
    let mut w = duel_world();
    let slot = request(&mut w, [DIRECTION_LONG; 3], STAKE);
    let duel = er_arena(&w.svm).duels[slot as usize];
    let attacker = Keypair::new();
    w.svm.airdrop(&attacker.pubkey(), LAMPORTS_PER_SOL).unwrap();

    let spoof = client_ix(
        instruction::BotDeckCallback {
            randomness: [0; 32],
            slot,
            request_id: duel.request_id,
        },
        accounts::BotDeckCallback {
            vrf_program_identity: as_pubkey(&attacker.pubkey()),
            arena: as_pubkey(&arena_address()),
            feeds: feeds_accounts(canonical_feeds()),
            crank: duel.crank,
            vault: as_pubkey(&EPHEMERAL_VAULT_ID),
            magic_program: as_pubkey(&MAGIC_PROGRAM_ID),
            hydra_program: as_pubkey(&HYDRA_EPHEMERAL_ID),
            player: as_pubkey(&player_address(&w.user.pubkey())),
        },
    );
    assert!(try_er(&mut w.svm, &attacker, &[spoof]).is_err());
    assert_eq!(
        er_arena(&w.svm).duels[slot as usize].status,
        DUEL_PENDING_VRF
    );
}

#[test]
fn pending_duel_refunds_after_vrf_timeout_and_late_callback_fails() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let slot = request(&mut w, [DIRECTION_LONG; 3], STAKE);
    let cancel = || {
        client_ix(
            instruction::CancelPendingDuel { slot },
            accounts::CancelPendingDuel {
                signer: as_pubkey(&user),
                authority: as_pubkey(&user),
                session_token: None,
                player: as_pubkey(&player_address(&user)),
                arena: as_pubkey(&arena_address()),
                game_ata: as_pubkey(&ata(&game(&user))),
                vault: vault_accounts(),
            },
        )
    };
    warp_clock(&mut w.svm, VRF_TIMEOUT_S - 1);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        cancel(),
        ERR_VRF_NOT_TIMED_OUT,
    );
    warp_clock(&mut w.svm, 1);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &w.user, cancel());

    let p = er_player(&w.svm, &user);
    assert_eq!(p.active_slot, NO_DUEL);
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS);
    assert_eq!(er_arena(&w.svm).committed, 0);
    let d = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((d.status, d.winner), (DUEL_RESOLVED, WINNER_VOID));

    // The oracle delivers late: rejected, nothing changes.
    update_feeds_on_er(&mut w.svm, &w.admin, PRICES);
    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 1);
    let err = results[0].clone().unwrap_err();
    assert!(
        err.contains(&format!("Custom({ERR_DUEL_NOT_PENDING})")),
        "{err}"
    );
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
}

// ------------------------------------------------------------- scoring (via crank)

#[test]
fn duel_won_pays_double_stake() {
    let mut w = duel_world();
    let (slot, duel, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let (end, a, b) = find_end_prices(&duel, |a, b, _| a > b);
    finish_by_crank(&mut w, slot, &duel, at, end);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert_eq!(resolved.status, DUEL_RESOLVED);
    assert_eq!((resolved.score_a, resolved.score_b), (a, b));
    assert_eq!(resolved.winner, WINNER_A);
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!((p.wins, p.losses, p.duels_played), (1, 0, 1));
    assert_eq!(p.active_slot, NO_DUEL);
    // Paid 2 x stake in real tokens: the player is up one stake, the vault down one.
    assert_eq!(er_balance(&w.svm, &game(&w.user.pubkey())), TABLE + STAKE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS - STAKE);
    assert_eq!(er_arena(&w.svm).committed, 0);

    // Manual settle after the crank: already resolved.
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.admin,
        ix,
        ERR_DUEL_NOT_RUNNING,
    );
}

#[test]
fn duel_lost_keeps_the_stake_in_the_vault() {
    let mut w = duel_world();
    let (slot, duel, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let (end, a, b) = find_end_prices(&duel, |a, b, _| a < b);
    finish_by_crank(&mut w, slot, &duel, at, end);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((resolved.score_a, resolved.score_b), (a, b));
    assert_eq!(resolved.winner, WINNER_B);
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 1, 1));
    assert_eq!(er_balance(&w.svm, &game(&w.user.pubkey())), TABLE - STAKE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS + STAKE);
    assert_eq!(er_arena(&w.svm).committed, 0);
}

#[test]
fn duel_tie_refunds_stake() {
    let mut w = duel_world();
    let (slot, duel, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    finish_by_crank(&mut w, slot, &duel, at, duel.start_price);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((resolved.score_a, resolved.score_b), (0, 0));
    assert_eq!(resolved.winner, WINNER_TIE);
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 0, 1));
    assert_eq!(er_balance(&w.svm, &game(&w.user.pubkey())), TABLE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS);
}

#[test]
fn sub_bps_moves_still_score() {
    // Quiet market: every asset up about 0,6 bps. Whole-bps math scored 0 to 0.
    let mut w = duel_world();
    let (slot, duel, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let end: [i64; ASSET_COUNT] =
        std::array::from_fn(|i| duel.start_price[i] + duel.start_price[i] * 6 / 100_000);
    for i in 0..ASSET_COUNT {
        let whole_bps = (end[i] - duel.start_price[i]) * 10_000 / duel.start_price[i];
        assert_eq!(whole_bps, 0, "the move must be below 1 bps");
    }
    let a = expected_score(&duel.cards_a, &duel.deck_a, &duel.start_price, &end);
    let b = expected_score(&duel.cards_b, &duel.deck_b, &duel.start_price, &end);
    finish_by_crank(&mut w, slot, &duel, at, end);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert!(
        resolved.score_a > 0,
        "three LONG cards on a rise must score"
    );
    assert_ne!(resolved.score_b, 0, "the bot's cards must score too");
    assert_eq!((resolved.score_a, resolved.score_b), (a, b));
    assert_ne!(resolved.winner, WINNER_TIE);
}

#[test]
fn short_wins_when_price_falls() {
    let mut w = duel_world();
    let (slot, duel, at) = start(&mut w, [DIRECTION_SHORT; 3], STAKE);
    let (end, a, b) = find_end_prices(&duel, |a, b, moves| {
        moves.iter().all(|m| *m <= 0)
            && duel.cards_a.iter().any(|c| moves[c.asset as usize] < 0)
            && a > 0
            && a > b
    });
    finish_by_crank(&mut w, slot, &duel, at, end);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert!(resolved.score_a > 0, "SHORT must score positive on a drop");
    assert_eq!((resolved.score_a, resolved.score_b), (a, b));
    assert_eq!(resolved.winner, WINNER_A);
    assert_eq!(er_balance(&w.svm, &game(&w.user.pubkey())), TABLE + STAKE);
}

#[test]
fn stake_must_be_in_range_and_on_the_table() {
    let mut w = duel_world_with(VAULT_FUNDS, 5 * CUSDC);
    let user = w.user.pubkey();
    for stake in [0, MIN_STAKE - 1, MAX_STAKE + 1] {
        let ix = start_ix(&user, picks([DIRECTION_LONG; 3]), stake);
        send_err(
            &mut w.svm,
            TransactionTarget::Ephemeral,
            &w.user,
            ix,
            ERR_INVALID_STAKE,
        );
    }
    // In range, but more than the 5 cUSDC on the table.
    let ix = start_ix(&user, picks([DIRECTION_LONG; 3]), 6 * CUSDC);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        ix,
        ERR_INSUFFICIENT_FUNDS,
    );
    let p = er_player(&w.svm, &user);
    assert_eq!(p.active_slot, NO_DUEL);
    assert_eq!(er_balance(&w.svm, &game(&user)), 5 * CUSDC);
    assert_eq!(er_arena(&w.svm).committed, 0);
    // The whole table is a valid stake.
    request(&mut w, [DIRECTION_LONG; 3], 5 * CUSDC);
    assert_eq!(er_balance(&w.svm, &game(&user)), 0);
}

#[test]
fn vault_must_cover_every_running_duel() {
    // 3 cUSDC in the vault: a 1-cUSDC duel is covered (3 + 1 >= 2), but a
    // second player's 3-cUSDC duel would leave 2 x 1 + 2 x 3 = 8 > 3 + 1 + 3 promised.
    let mut w = duel_world_with(3 * CUSDC, TABLE);
    request(&mut w, [DIRECTION_LONG; 3], CUSDC);
    let other = Keypair::new();
    w.svm.airdrop(&other.pubkey(), LAMPORTS_PER_SOL).unwrap();
    join(&mut w, &other);
    let ix = start_ix(&other.pubkey(), picks([DIRECTION_LONG; 3]), 3 * CUSDC);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &other,
        ix,
        ERR_RESERVE_TOO_LOW,
    );
    assert_eq!(er_balance(&w.svm, &game(&other.pubkey())), TABLE);
    assert_eq!(er_arena(&w.svm).committed, 2 * CUSDC);
    // A smaller stake still fits: 3 + 1 + 1 >= 2 + 2.
    let ix = start_ix(&other.pubkey(), picks([DIRECTION_LONG; 3]), CUSDC);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &other, ix);
    assert_eq!(er_arena(&w.svm).committed, 4 * CUSDC);
}

// ------------------------------------------------------------- 3) crank settlement

#[test]
fn crank_settles_only_at_end_and_only_through_hydra() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let admin = w.admin.pubkey();
    let (slot, duel, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let run = crank_run(duel.crank, &admin, &user, slot);

    // Direct call (no Hydra Trigger): rejected.
    let direct = try_er(&mut w.svm, &w.admin, &[crank_settle_ix(&user, slot)]).unwrap_err();
    assert!(direct.contains("IncorrectAuthority"), "{direct}");

    // Before the crank's first slot: Hydra refuses the trigger.
    assert!(try_er(&mut w.svm, &w.admin, &run).is_err());

    // Due slot but duel time not over (slot clock ran faster than wall clock): no-op.
    w.svm.warp_to_slot(crank_start_slot(at));
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64 - 1);
    update_feeds_on_er(&mut w.svm, &w.admin, duel.start_price);
    try_er(&mut w.svm, &w.admin, &run).expect("early crank run is a no-op");
    assert_eq!(er_arena(&w.svm).duels[slot as usize].status, DUEL_RUNNING);

    // Manual settle before the end also fails.
    let ix = settle_ix(&admin, &user, slot);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.admin,
        ix,
        ERR_DUEL_NOT_FINISHED,
    );

    // An instruction appended after the crank's own is not authenticated.
    w.svm.warp_to_slot(er_slot(&w.svm) + 20);
    warp_clock(&mut w.svm, 1);
    update_feeds_on_er(&mut w.svm, &w.admin, duel.start_price);
    let mut appended = run.clone();
    appended.push(crank_settle_ix(&user, slot));
    let err = try_er(&mut w.svm, &w.admin, &appended).unwrap_err();
    assert!(err.contains("IncorrectAuthority"), "{err}");

    // Next interval, duel over: the crank settles it.
    try_er(&mut w.svm, &w.admin, &run).expect("crank settles");
    let d = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((d.status, d.winner), (DUEL_RESOLVED, WINNER_TIE));

    // Later runs are harmless no-ops.
    w.svm.warp_to_slot(er_slot(&w.svm) + 20);
    update_feeds_on_er(&mut w.svm, &w.admin, duel.start_price);
    try_er(&mut w.svm, &w.admin, &run).expect("post-settle run is a no-op");
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS);
}

#[test]
fn manual_settle_works_within_grace_if_crank_fails() {
    let mut w = duel_world();
    let (slot, duel, _) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let (end, a, b) = find_end_prices(&duel, |a, b, _| a > b);
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64 + SETTLE_GRACE_S);
    update_feeds_on_er(&mut w.svm, &w.admin, end);
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &w.admin, ix);
    let d = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((d.score_a, d.score_b, d.winner), (a, b, WINNER_A));
}

#[test]
fn settle_after_grace_is_void_and_refunds() {
    let mut w = duel_world();
    let (slot, duel, _) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    // Even with a winning price path, a late settle scores nothing.
    let (end, _, _) = find_end_prices(&duel, |a, b, _| a > b);
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64 + SETTLE_GRACE_S + 1);
    update_feeds_on_er(&mut w.svm, &w.admin, end);
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &w.admin, ix);

    let d = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((d.status, d.winner), (DUEL_RESOLVED, WINNER_VOID));
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 0, 0));
    assert_eq!(p.active_slot, NO_DUEL);
    assert_eq!(er_balance(&w.svm, &game(&w.user.pubkey())), TABLE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS);
    assert_eq!(er_arena(&w.svm).committed, 0);
}

// ------------------------------------------------------- abnormal oracle prices

/// Devnet, 2026-12-17, duel request=19: the oracle program was upgraded twice
/// and served BONK and PEPE 100x smaller until seconds before the settle.
const INCIDENT_START: [i64; ASSET_COUNT] =
    [5_677_500_116, 4_536_976_879_980, 144_199_572_575, 191, 381];
const INCIDENT_END: [i64; ASSET_COUNT] = [
    5_682_683_290,
    4_536_301_019_387,
    144_322_217_308,
    19_129,
    38_297,
];

/// Void by price, stake already back on the table, nothing counted or reserved.
fn assert_void_and_refunded(w: &World, slot: u8) {
    let d = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((d.status, d.winner), (DUEL_RESOLVED, WINNER_VOID_PRICE));
    assert_eq!((d.score_a, d.score_b), (0, 0));
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 0, 0));
    assert_eq!((p.active_slot, p.owed), (NO_DUEL, 0));
    assert_eq!(er_balance(&w.svm, &game(&w.user.pubkey())), TABLE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS);
    assert_eq!(er_arena(&w.svm).committed, 0);
}

#[test]
fn a_duel_started_at_a_100x_smaller_price_is_void_at_the_settle() {
    // The incident itself, as a duel started by the previous program: it is
    // already running with the bad start price when the new one settles it.
    let mut w = duel_world();
    let (slot, _, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let address = arena_address();
    let mut account = w.svm.ephemeral().get_account(&address).unwrap();
    let mut arena = er_arena(&w.svm);
    arena.duels[slot as usize].start_price = INCIDENT_START;
    arena
        .try_serialize(&mut account.data.as_mut_slice())
        .unwrap();
    w.svm.ephemeral_mut().set_account(address, account).unwrap();

    let duel = er_arena(&w.svm).duels[slot as usize];
    assert_eq!(duel.start_price, INCIDENT_START);
    finish_by_crank(&mut w, slot, &duel, at, INCIDENT_END);
    assert_void_and_refunded(&w, slot);
}

#[test]
fn a_100x_price_at_the_settle_voids_the_duel_and_refunds() {
    for up in [true, false] {
        let mut w = duel_world();
        let (slot, duel, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
        let mut end = duel.start_price;
        let bonk = &mut end[ASSET_BONK as usize];
        *bonk = if up { *bonk * 100 } else { *bonk / 100 };
        finish_by_crank(&mut w, slot, &duel, at, end);
        assert_void_and_refunded(&w, slot);
    }
}

#[test]
fn a_move_above_five_percent_voids_the_duel_also_when_settled_manually() {
    let mut w = duel_world();
    let (slot, duel, _) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let mut end = duel.start_price;
    end[ASSET_SOL as usize] = end[ASSET_SOL as usize] * 106 / 100; // in band
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64);
    update_feeds_on_er(&mut w.svm, &w.admin, end);
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &w.admin, ix);
    assert_void_and_refunded(&w, slot);
}

#[test]
fn a_large_but_believable_move_still_scores() {
    let mut w = duel_world();
    let (slot, duel, at) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let end: [i64; ASSET_COUNT] = std::array::from_fn(|i| duel.start_price[i] * 104 / 100);
    finish_by_crank(&mut w, slot, &duel, at, end);
    let d = er_arena(&w.svm).duels[slot as usize];
    assert!(d.score_a > 0);
    assert!(d.winner == WINNER_A || d.winner == WINNER_B);
}

#[test]
fn a_100x_smaller_start_price_voids_the_duel_before_it_starts() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let slot = request(&mut w, [DIRECTION_LONG; 3], STAKE);
    update_feeds_on_er(&mut w.svm, &w.admin, INCIDENT_START);
    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 1);
    results[0]
        .clone()
        .expect("the callback voids, it does not fail");

    // As in expire_duel: the slot is free and only the player's stake stays reserved.
    let d = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((d.status, d.winner), (DUEL_RESOLVED, WINNER_VOID_PRICE));
    assert_eq!(er_arena(&w.svm).committed, STAKE);
    let p = er_player(&w.svm, &user);
    assert_eq!((p.owed, p.active_slot), (STAKE, NO_DUEL));
    assert!(
        w.svm
            .get_account_for(TransactionTarget::Ephemeral, &as_address(d.crank))
            .is_none_or(|a| a.data.is_empty()),
        "no crank for a duel that never started"
    );

    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        claim_owed_ix(&user),
    );
    assert_void_and_refunded(&w, slot);

    // Once the oracle recovers the player can duel again at once.
    update_feeds_on_er(&mut w.svm, &w.admin, INCIDENT_END);
    let (_, duel, _) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    assert_eq!(duel.status, DUEL_RUNNING);
    assert_eq!(duel.start_price, INCIDENT_END);
}

#[test]
fn arena_is_funded_for_crank_rent_and_pays_it() {
    let mut w = duel_world();
    let arena = arena_address();
    let before = w
        .svm
        .get_account_for(TransactionTarget::Ephemeral, &arena)
        .unwrap()
        .lamports;
    assert!(before >= settle_crank_rent() * CRANK_FUNDED_DUELS);
    start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let after = w
        .svm
        .get_account_for(TransactionTarget::Ephemeral, &arena)
        .unwrap()
        .lamports;
    assert_eq!(before - after, settle_crank_rent());
    let _ = CRANK_ITERATIONS;
}

// ------------------------------------------------------------------- 2) packs

fn open_pack_ix(user: &Address) -> Instruction {
    client_ix(
        instruction::OpenPack {},
        accounts::OpenPack {
            signer: as_pubkey(user),
            authority: as_pubkey(user),
            session_token: None,
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            oracle_queue: as_pubkey(&EPHEMERAL_QUEUE),
            game: as_pubkey(&game(user)),
            game_ata: as_pubkey(&ata(&game(user))),
            vault: vault_accounts(),
            program_identity: program_identity(),
            vrf_program: as_pubkey(&VRF_PROGRAM_ID),
            slot_hashes: as_pubkey(&SLOT_HASHES),
            system_program: anchor_lang::system_program::ID,
        },
    )
}

fn cancel_pack_ix(user: &Address) -> Instruction {
    client_ix(
        instruction::CancelPack {},
        accounts::CancelPack {
            signer: as_pubkey(user),
            authority: as_pubkey(user),
            session_token: None,
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            game_ata: as_pubkey(&ata(&game(user))),
            vault: vault_accounts(),
        },
    )
}

fn open_pack(w: &mut World) {
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        open_pack_ix(&w.user.pubkey()),
    );
    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 1);
    results[0].clone().expect("pack callback");
}

#[test]
fn open_pack_adds_three_vrf_cards() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        open_pack_ix(&user),
    );

    let p = er_player(&w.svm, &user);
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE - PACK_PRICE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS + PACK_PRICE);
    assert_eq!(er_arena(&w.svm).committed, PACK_PRICE);
    assert!(p.pending_pack);
    assert_eq!(p.card_count, 3, "no cards before the callback");

    // A second pack while one is pending is refused.
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        open_pack_ix(&user),
        ERR_PACK_PENDING,
    );

    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 1);
    results[0].clone().expect("pack callback");
    let p = er_player(&w.svm, &user);
    assert_eq!(er_arena(&w.svm).committed, 0);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS + PACK_PRICE);
    assert!(!p.pending_pack);
    assert_eq!(p.card_count, 6);
    assert_eq!(p.cards[3..6], pack_cards(&RANDOMNESS));
    for c in &p.cards[3..6] {
        assert!((c.asset as usize) < ASSET_COUNT);
        assert!(c.rarity <= 3);
    }
}

#[test]
fn collection_is_capped_at_sixteen_cards() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    for _ in 0..4 {
        open_pack(&mut w); // 3 + 4 * 3 = 15 cards
    }
    let p = er_player(&w.svm, &user);
    assert_eq!(p.card_count, 15);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        open_pack_ix(&user),
        ERR_COLLECTION_FULL,
    );
    let p = er_player(&w.svm, &user);
    assert_eq!(
        er_balance(&w.svm, &game(&user)),
        TABLE - 4 * PACK_PRICE,
        "no charge for a refused pack"
    );
    assert!(p.card_count as usize <= MAX_CARDS);
}

#[test]
fn open_pack_needs_cusdc_on_the_table() {
    let mut w = duel_world_with(VAULT_FUNDS, PACK_PRICE - 1);
    let user = w.user.pubkey();
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        open_pack_ix(&user),
        ERR_INSUFFICIENT_FUNDS,
    );
    assert!(!er_player(&w.svm, &user).pending_pack);
    assert_eq!(er_arena(&w.svm).committed, 0);
}

#[test]
fn pack_refund_after_timeout_and_late_callback_fails() {
    let mut w = duel_world_with(0, TABLE);
    let user = w.user.pubkey();
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        open_pack_ix(&user),
    );
    warp_clock(&mut w.svm, VRF_TIMEOUT_S - 1);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        cancel_pack_ix(&user),
        ERR_VRF_NOT_TIMED_OUT,
    );
    assert_eq!(er_arena(&w.svm).committed, PACK_PRICE);
    // The entire vault is refundable. It cannot bankroll a new duel.
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        start_ix(&user, picks([DIRECTION_LONG; 3]), MIN_STAKE),
        ERR_RESERVE_TOO_LOW,
    );
    warp_clock(&mut w.svm, 1);
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        cancel_pack_ix(&user),
    );
    let p = er_player(&w.svm, &user);
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    assert_eq!(vault_balance(&w.svm), 0);
    assert_eq!(er_arena(&w.svm).committed, 0);
    assert!(!p.pending_pack);

    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 1);
    let err = results[0].as_ref().unwrap_err();
    assert!(
        err.contains(&format!("Custom({ERR_NO_PACK_PENDING})")),
        "{err}"
    );
    assert_eq!(er_player(&w.svm, &user).card_count, 3);
    assert_eq!(er_arena(&w.svm).committed, 0);
}

#[test]
fn pending_pack_does_not_fund_card_sales_until_the_callback() {
    let mut w = duel_world_with(0, TABLE);
    let user = w.user.pubkey();
    let other = Keypair::new();
    w.svm.airdrop(&other.pubkey(), LAMPORTS_PER_SOL).unwrap();
    join(&mut w, &other);
    open_pack(&mut w); // gives the player spare cards and the vault one pack price
    let er = TransactionTarget::Ephemeral;
    send_ok(
        &mut w.svm,
        er,
        &other,
        start_ix(&other.pubkey(), picks([DIRECTION_LONG; 3]), PACK_PRICE),
    );
    send_ok(&mut w.svm, er, &w.user, open_pack_ix(&user));
    assert_eq!(er_arena(&w.svm).committed, 3 * PACK_PRICE);
    assert_eq!(vault_balance(&w.svm), 3 * PACK_PRICE);
    send_err(
        &mut w.svm,
        er,
        &w.user,
        sell_ix(&user, 0),
        ERR_RESERVE_TOO_LOW,
    );

    let results = fulfill_vrf(&mut w.svm);
    assert_eq!(results.len(), 2);
    for result in results {
        result.expect("duel and pack callbacks");
    }
    assert_eq!(er_arena(&w.svm).committed, 2 * PACK_PRICE);
    sell(&mut w, 0);
    assert_eq!(vault_balance(&w.svm), 3 * PACK_PRICE - CUSDC);
}

// ------------------------------------------------------------ 3) session keys

const SESSION_TOPUP: u64 = 10_000_000;

fn session_token_address(session: &Address, authority: &Address) -> Address {
    pda(
        &[
            b"session_token_v2",
            program_id().as_ref(),
            session.as_ref(),
            authority.as_ref(),
        ],
        &as_address(session_keys::ID),
    )
}

/// The wallet creates a V2 session on base for `session` (one wallet signature).
fn create_session(w: &mut World, session: &Keypair, valid_for_s: i64) -> Address {
    let user = w.user.pubkey();
    let token = session_token_address(&session.pubkey(), &user);
    let now: Clock = w.svm.get_sysvar();
    let ix = Instruction {
        program_id: as_address(session_keys::ID),
        accounts: session_keys::accounts::CreateSessionTokenV2 {
            session_token: as_pubkey(&token),
            session_signer: as_pubkey(&session.pubkey()),
            fee_payer: as_pubkey(&user),
            authority: as_pubkey(&user),
            target_program: as_pubkey(&program_id()),
            system_program: anchor_lang::system_program::ID,
        }
        .to_account_metas(None)
        .into_iter()
        .map(|m| AccountMeta {
            pubkey: as_address(m.pubkey),
            is_signer: m.is_signer,
            is_writable: m.is_writable,
        })
        .collect(),
        data: session_keys::instruction::CreateSessionV2 {
            top_up: Some(true),
            valid_until: Some(now.unix_timestamp + valid_for_s),
            lamports: Some(SESSION_TOPUP),
        }
        .data(),
    };
    send_ixs(
        &mut w.svm,
        TransactionTarget::Base,
        &[&w.user, session],
        vec![ix],
        "create session v2",
    );
    token
}

/// `ix` re-pointed at a session: `signer` = session key, `session_token` = token.
/// Account 0 is `signer`; the optional token is passed as the program id when absent.
fn via_session(mut ix: Instruction, session: &Address, token: &Address) -> Instruction {
    ix.accounts[0] = AccountMeta::new(*session, true);
    let slot = ix
        .accounts
        .iter()
        .position(|m| m.pubkey == program_id())
        .expect("session_token placeholder");
    ix.accounts[slot] = AccountMeta::new_readonly(*token, false);
    ix
}

#[test]
fn session_key_opens_pack_and_starts_duel_without_wallet() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let session = Keypair::new();
    // No SPL approval of any kind: the session acts only through the program.
    let token = create_session(&mut w, &session, 3600);

    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        via_session(open_pack_ix(&user), &session.pubkey(), &token),
    );
    let results = fulfill_vrf(&mut w.svm);
    results[0].clone().expect("pack callback");
    assert_eq!(er_player(&w.svm, &user).card_count, 6);

    let ret = send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        via_session(
            start_ix(&user, picks([DIRECTION_LONG; 3]), STAKE),
            &session.pubkey(),
            &token,
        ),
    );
    let results = fulfill_vrf(&mut w.svm);
    results[0].clone().expect("bot deck callback");
    let duel = er_arena(&w.svm).duels[ret[0] as usize];
    assert_eq!(duel.status, DUEL_RUNNING);
    assert_eq!(duel.player_a, as_pubkey(&user));
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE - PACK_PRICE - STAKE);
}

#[test]
fn stranger_without_session_is_rejected() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let stranger = Keypair::new();
    w.svm.airdrop(&stranger.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let mut ix = open_pack_ix(&user);
    ix.accounts[0] = AccountMeta::new(stranger.pubkey(), true);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &stranger,
        ix,
        ERR_UNAUTHORIZED,
    );
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
}

#[test]
fn expired_session_is_rejected() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let session = Keypair::new();
    let token = create_session(&mut w, &session, 60);
    warp_clock(&mut w.svm, 61);
    update_feeds_on_er(&mut w.svm, &w.admin, PRICES);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        via_session(open_pack_ix(&user), &session.pubkey(), &token),
        ERR_INVALID_SESSION_TOKEN,
    );
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
}

#[test]
fn session_of_another_wallet_cannot_touch_this_player() {
    let mut w = duel_world();
    let victim = w.user.pubkey();
    // The attacker's own wallet authorizes a session for itself...
    let attacker = Keypair::new();
    w.svm.airdrop(&attacker.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let session = Keypair::new();
    let real_user = std::mem::replace(&mut w.user, attacker);
    let token = create_session(&mut w, &session, 3600);
    w.user = real_user;
    // ...and points it at the victim's Player: the token PDA does not match.
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        via_session(open_pack_ix(&victim), &session.pubkey(), &token),
        ERR_INVALID_SESSION_TOKEN,
    );
    assert_eq!(er_balance(&w.svm, &game(&victim)), TABLE);
}

/// COption tag of an SPL token account's `delegate` (0 = none).
fn er_has_delegate(svm: &MagicSVM, owner: &Address) -> bool {
    let acc = svm
        .get_account_for(TransactionTarget::Ephemeral, &ata(owner))
        .expect("token account");
    acc.data[72] != 0
}

#[test]
fn no_key_has_token_authority_over_the_game_account() {
    // The game account belongs to a program PDA: neither the session key nor
    // the wallet can move it with a raw SPL transfer. Only the program can.
    let mut w = duel_world();
    let user = w.user.pubkey();
    let session = Keypair::new();
    w.svm.airdrop(&session.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let token = create_session(&mut w, &session, 3600);
    let thief = Keypair::new().pubkey();
    put_on_table(&mut w.svm, &thief, 0);
    let steal =
        |authority: &Address| spl_transfer_ix(&ata(&game(&user)), &ata(&thief), authority, CUSDC);
    assert!(try_er(&mut w.svm, &session, &[steal(&session.pubkey())]).is_err());
    let wallet = w.user.insecure_clone();
    assert!(try_er(&mut w.svm, &wallet, &[steal(&user)]).is_err());
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    assert_eq!(er_balance(&w.svm, &thief), 0);

    // Through the program the session key plays, with no approval anywhere.
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        via_session(open_pack_ix(&user), &session.pubkey(), &token),
    );
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE - PACK_PRICE);
    assert!(!er_has_delegate(&w.svm, &game(&user)));
}

#[test]
fn a_player_cannot_spend_another_players_game_account() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let other = Keypair::new();
    w.svm.airdrop(&other.pubkey(), LAMPORTS_PER_SOL).unwrap();
    join(&mut w, &other);
    let theirs = ata(&game(&other.pubkey()));

    // Someone else's game account in place of mine.
    let mut ix = open_pack_ix(&user);
    let pos = ix
        .accounts
        .iter()
        .position(|m| m.pubkey == ata(&game(&user)))
        .unwrap();
    ix.accounts[pos].pubkey = theirs;
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user.insecure_clone(),
        ix,
        ERR_INVALID_TOKEN_ACCOUNT,
    );

    // Someone else's game account AND its PDA: the PDA seeds bind it to the authority.
    let mut ix = open_pack_ix(&user);
    let pos = ix
        .accounts
        .iter()
        .position(|m| m.pubkey == ata(&game(&user)))
        .unwrap();
    ix.accounts[pos].pubkey = theirs;
    let pos = ix
        .accounts
        .iter()
        .position(|m| m.pubkey == game(&user))
        .unwrap();
    ix.accounts[pos].pubkey = game(&other.pubkey());
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user.insecure_clone(),
        ix,
        ERR_CONSTRAINT_SEEDS,
    );

    assert_eq!(er_balance(&w.svm, &game(&other.pubkey())), TABLE);
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
}

// ------------------------------------------------------------------ cash out (ER)

fn cash_out_ix(user: &Address, amount: u64) -> Instruction {
    client_ix(
        instruction::CashOut { amount },
        accounts::CashOut {
            signer: as_pubkey(user),
            authority: as_pubkey(user),
            game: as_pubkey(&game(user)),
            game_ata: as_pubkey(&ata(&game(user))),
            wallet_ata: as_pubkey(&ata(user)),
            token_program: as_pubkey(&TOKEN_PROGRAM_ID),
            session_token: None,
        },
    )
}

/// Swaps one account of `ix` for another.
fn swap(mut ix: Instruction, from: &Address, to: &Address) -> Instruction {
    let pos = ix.accounts.iter().position(|m| m.pubkey == *from).unwrap();
    ix.accounts[pos].pubkey = *to;
    ix
}

#[test]
fn a_session_key_cashes_out_only_to_the_wallet() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    // The wallet delegated its own eATA (first step of the app's cash out).
    put_on_table(&mut w.svm, &user, 0);
    let session = Keypair::new();
    w.svm.airdrop(&session.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let token = create_session(&mut w, &session, 3600);
    let out = |amount| via_session(cash_out_ix(&user, amount), &session.pubkey(), &token);

    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        out(30 * CUSDC),
    );
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE - 30 * CUSDC);
    assert_eq!(er_balance(&w.svm, &user), 30 * CUSDC);

    // Any other destination is refused, the session key's own account included.
    put_on_table(&mut w.svm, &session.pubkey(), 0);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        swap(out(CUSDC), &ata(&user), &ata(&session.pubkey())),
        ERR_INVALID_TOKEN_ACCOUNT,
    );
    // Zero, or more than the table, is refused.
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        out(0),
        ERR_INVALID_CASH_OUT,
    );
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        out(TABLE - 30 * CUSDC + 1),
        ERR_INVALID_CASH_OUT,
    );
    // The rest, then nothing is left.
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        out(TABLE - 30 * CUSDC),
    );
    assert_eq!(er_balance(&w.svm, &game(&user)), 0);
    assert_eq!(er_balance(&w.svm, &user), TABLE);
}

#[test]
fn nobody_else_can_cash_out_a_players_table() {
    let mut w = duel_world();
    let victim = w.user.pubkey();
    put_on_table(&mut w.svm, &victim, 0);
    // A stranger signing for the victim.
    let stranger = Keypair::new();
    w.svm.airdrop(&stranger.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let mut ix = cash_out_ix(&victim, CUSDC);
    ix.accounts[0] = AccountMeta::new(stranger.pubkey(), true);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &stranger,
        ix,
        ERR_UNAUTHORIZED,
    );
    // A session of another wallet pointed at the victim.
    let attacker = Keypair::new();
    w.svm.airdrop(&attacker.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let session = Keypair::new();
    let real_user = std::mem::replace(&mut w.user, attacker);
    let token = create_session(&mut w, &session, 3600);
    w.user = real_user;
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        via_session(cash_out_ix(&victim, CUSDC), &session.pubkey(), &token),
        ERR_INVALID_SESSION_TOKEN,
    );
    // The wallet itself, with someone else's game PDA: the seeds bind it.
    let other = Keypair::new().pubkey();
    let ix = swap(cash_out_ix(&victim, CUSDC), &game(&victim), &game(&other));
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user.insecure_clone(),
        ix,
        ERR_CONSTRAINT_SEEDS,
    );
    assert_eq!(er_balance(&w.svm, &game(&victim)), TABLE);
    assert_eq!(er_balance(&w.svm, &victim), 0);
}

// ------------------------------------------------------------------ faucet (base)

fn claim_faucet_ix(wallet: &Address) -> Instruction {
    client_ix(
        instruction::ClaimFaucet {},
        accounts::ClaimFaucet {
            wallet: as_pubkey(wallet),
            faucet_claim: as_pubkey(&pda(&[FAUCET_CLAIM_SEED, wallet.as_ref()], &program_id())),
            faucet: as_pubkey(&faucet()),
            faucet_ata: as_pubkey(&ata(&faucet())),
            wallet_ata: as_pubkey(&ata(wallet)),
            token_program: as_pubkey(&TOKEN_PROGRAM_ID),
            system_program: anchor_lang::system_program::ID,
        },
    )
}

fn faucet_world(funds: u64) -> (MagicSVM, Keypair) {
    let (mut svm, admin) = setup();
    set_mint(&mut svm, &admin.pubkey());
    set_base_tokens(&mut svm, &faucet(), funds);
    let user = Keypair::new();
    svm.airdrop(&user.pubkey(), LAMPORTS_PER_SOL).unwrap();
    set_base_tokens(&mut svm, &user.pubkey(), 0);
    (svm, user)
}

#[test]
fn faucet_pays_three_times_per_wallet_ten_minutes_apart() {
    let (mut svm, user) = faucet_world(1_000 * CUSDC);
    let wallet = user.pubkey();
    send_ok(
        &mut svm,
        TransactionTarget::Base,
        &user,
        claim_faucet_ix(&wallet),
    );
    assert_eq!(base_balance(&svm, &wallet), FAUCET_AMOUNT);
    assert_eq!(FAUCET_AMOUNT, 100 * CUSDC);

    send_err(
        &mut svm,
        TransactionTarget::Base,
        &user,
        claim_faucet_ix(&wallet),
        ERR_FAUCET_COOLDOWN,
    );
    warp_clock(&mut svm, FAUCET_COOLDOWN_S - 1);
    send_err(
        &mut svm,
        TransactionTarget::Base,
        &user,
        claim_faucet_ix(&wallet),
        ERR_FAUCET_COOLDOWN,
    );
    for _ in 1..FAUCET_MAX_CLAIMS {
        warp_clock(&mut svm, FAUCET_COOLDOWN_S);
        send_ok(
            &mut svm,
            TransactionTarget::Base,
            &user,
            claim_faucet_ix(&wallet),
        );
    }
    assert_eq!(base_balance(&svm, &wallet), 3 * FAUCET_AMOUNT);
    warp_clock(&mut svm, FAUCET_COOLDOWN_S);
    send_err(
        &mut svm,
        TransactionTarget::Base,
        &user,
        claim_faucet_ix(&wallet),
        ERR_FAUCET_LIMIT,
    );

    let acc = svm
        .get_account_for(
            TransactionTarget::Base,
            &pda(&[FAUCET_CLAIM_SEED, wallet.as_ref()], &program_id()),
        )
        .unwrap();
    let claim = FaucetClaim::try_deserialize(&mut acc.data.as_slice()).unwrap();
    assert_eq!(claim.claims, FAUCET_MAX_CLAIMS);
    assert_eq!(
        base_balance(&svm, &faucet()),
        1_000 * CUSDC - 3 * FAUCET_AMOUNT
    );

    // Another wallet has its own limit.
    let other = Keypair::new();
    svm.airdrop(&other.pubkey(), LAMPORTS_PER_SOL).unwrap();
    set_base_tokens(&mut svm, &other.pubkey(), 0);
    send_ok(
        &mut svm,
        TransactionTarget::Base,
        &other,
        claim_faucet_ix(&other.pubkey()),
    );
}

#[test]
fn faucet_pays_only_the_claimer_and_stops_when_empty() {
    let (mut svm, user) = faucet_world(FAUCET_AMOUNT - 1);
    let wallet = user.pubkey();
    send_err(
        &mut svm,
        TransactionTarget::Base,
        &user,
        claim_faucet_ix(&wallet),
        ERR_FAUCET_EMPTY,
    );

    let (mut svm, user) = faucet_world(10 * FAUCET_AMOUNT);
    let wallet = user.pubkey();
    // Redirecting the payout to someone else's token account is refused.
    let other = Keypair::new().pubkey();
    set_base_tokens(&mut svm, &other, 0);
    let mut ix = claim_faucet_ix(&wallet);
    let pos = ix
        .accounts
        .iter()
        .position(|m| m.pubkey == ata(&wallet))
        .unwrap();
    ix.accounts[pos].pubkey = ata(&other);
    send_err(
        &mut svm,
        TransactionTarget::Base,
        &user,
        ix,
        ERR_INVALID_TOKEN_ACCOUNT,
    );
    assert_eq!(base_balance(&svm, &other), 0);
}

// ------------------------------------------------------- stale duels: expire + claim

fn expire_ix(payer: &Address, user: &Address, slot: u8) -> Instruction {
    client_ix(
        instruction::ExpireDuel { slot },
        accounts::ExpireDuel {
            payer: as_pubkey(payer),
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
        },
    )
}

fn claim_owed_ix(user: &Address) -> Instruction {
    client_ix(
        instruction::ClaimOwed {},
        accounts::ClaimOwed {
            signer: as_pubkey(user),
            authority: as_pubkey(user),
            session_token: None,
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            game_ata: as_pubkey(&ata(&game(user))),
            vault: vault_accounts(),
        },
    )
}

#[test]
fn a_stale_duel_frees_its_slot_and_the_stake_can_be_claimed() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let admin = w.admin.pubkey();
    let (slot, _, _) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    // Nobody settles. Before the stale point, expiring is refused.
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64 + STALE_DUEL_S - 1);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.admin,
        expire_ix(&admin, &user, slot),
        ERR_DUEL_NOT_STALE,
    );
    warp_clock(&mut w.svm, 1);
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.admin,
        expire_ix(&admin, &user, slot),
    );

    let d = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((d.status, d.winner), (DUEL_RESOLVED, WINNER_VOID));
    assert_eq!(er_arena(&w.svm).committed, STAKE);
    let p = er_player(&w.svm, &user);
    assert_eq!((p.owed, p.active_slot), (STAKE, NO_DUEL));
    assert_eq!(
        er_balance(&w.svm, &game(&user)),
        TABLE - STAKE,
        "no token moved yet"
    );

    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        claim_owed_ix(&user),
    );
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS);
    assert_eq!(er_player(&w.svm, &user).owed, 0);
    assert_eq!(er_arena(&w.svm).committed, 0);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        claim_owed_ix(&user),
        ERR_NOTHING_OWED,
    );
    // Expiring twice does nothing more.
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.admin,
        expire_ix(&admin, &user, slot),
        ERR_DUEL_NOT_RUNNING,
    );
}

#[test]
fn a_player_whose_game_account_left_the_er_cannot_lock_a_slot() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let admin = w.admin.pubkey();
    let (slot, _, _) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    // The game account leaves the ER mid-duel (eSPL undelegation): no payout can land.
    w.svm.undelegate_account(ata(&game(&user)));
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64);
    update_feeds_on_er(&mut w.svm, &w.admin, PRICES);
    assert!(try_er(&mut w.svm, &w.admin, &[settle_ix(&admin, &user, slot)]).is_err());
    // After the stale window anyone frees the slot; the stake waits in `owed`.
    warp_clock(&mut w.svm, STALE_DUEL_S);
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.admin,
        expire_ix(&admin, &user, slot),
    );
    assert_eq!(er_arena(&w.svm).duels[slot as usize].status, DUEL_RESOLVED);
    assert!(try_er(&mut w.svm, &w.user, &[claim_owed_ix(&user)]).is_err());
    assert_eq!(er_arena(&w.svm).committed, STAKE);
    assert_eq!(er_player(&w.svm, &user).owed, STAKE);
}

#[test]
fn session_can_claim_an_expired_duel_and_cancel_an_outstanding_pack() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    let session = Keypair::new();
    let token = create_session(&mut w, &session, 3600);
    let signed = |ix| via_session(ix, &session.pubkey(), &token);
    let er = TransactionTarget::Ephemeral;
    let slot = request(&mut w, [DIRECTION_LONG; 3], STAKE);
    warp_clock(&mut w.svm, STALE_DUEL_S);
    send_ok(
        &mut w.svm,
        er,
        &w.admin,
        expire_ix(&w.admin.pubkey(), &user, slot),
    );
    send_ok(&mut w.svm, er, &session, signed(open_pack_ix(&user)));
    send_ok(&mut w.svm, er, &session, signed(claim_owed_ix(&user)));
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE - PACK_PRICE);
    assert!(er_player(&w.svm, &user).pending_pack);
    warp_clock(&mut w.svm, VRF_TIMEOUT_S);
    send_ok(&mut w.svm, er, &session, signed(cancel_pack_ix(&user)));
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS);
    assert_eq!(er_arena(&w.svm).committed, 0);
}

#[test]
fn expired_stakes_survive_slot_reuse_and_cannot_back_another_players_duel() {
    let mut w = duel_world_with(STAKE, TABLE);
    let user = w.user.pubkey();
    let other = Keypair::new();
    w.svm.airdrop(&other.pubkey(), LAMPORTS_PER_SOL).unwrap();
    join(&mut w, &other);
    let er = TransactionTarget::Ephemeral;
    for n in 1..=2 {
        let slot = request(&mut w, [DIRECTION_LONG; 3], STAKE);
        assert_eq!(slot, 0);
        warp_clock(&mut w.svm, STALE_DUEL_S);
        send_ok(
            &mut w.svm,
            er,
            &other,
            expire_ix(&other.pubkey(), &user, slot),
        );
        assert_eq!(er_player(&w.svm, &user).owed, n * STAKE);
        assert_eq!(er_arena(&w.svm).committed, n * STAKE);
    }

    // Only the original bankroll is free. Lock it and claim with zero free balance.
    let duel = |stake| start_ix(&other.pubkey(), picks([DIRECTION_LONG; 3]), stake);
    send_err(&mut w.svm, er, &other, duel(STAKE + 1), ERR_RESERVE_TOO_LOW);
    send_ok(&mut w.svm, er, &other, duel(STAKE));
    assert_eq!(vault_balance(&w.svm), 4 * STAKE);
    assert_eq!(er_arena(&w.svm).committed, 4 * STAKE);
    send_ok(&mut w.svm, er, &w.user, claim_owed_ix(&user));
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    assert_eq!(vault_balance(&w.svm), 2 * STAKE);
    assert_eq!(er_arena(&w.svm).committed, 2 * STAKE);
}

// Snapshot from the old layout: both refunds exist but neither is in committed.
fn seed_legacy_refunds(w: &mut World) {
    let user = w.user.pubkey();
    let key = player_address(&user);
    let mut account = w.svm.ephemeral().get_account(&key).unwrap();
    let mut legacy = er_player(&w.svm, &user);
    legacy.owed = STAKE;
    legacy.pending_pack = true;
    legacy.pack_request_id = 42;
    legacy.pack_requested_at = w.svm.get_sysvar::<Clock>().unix_timestamp - VRF_TIMEOUT_S;
    legacy
        .try_serialize(&mut account.data.as_mut_slice())
        .unwrap();
    w.svm.ephemeral_mut().set_account(key, account).unwrap();
}

#[test]
fn legacy_refunds_are_imported_once_without_releasing_another_duel() {
    let mut w = duel_world_with(PACK_PRICE + 2 * STAKE, TABLE);
    let user = w.user.pubkey();
    let other = Keypair::new();
    w.svm.airdrop(&other.pubkey(), LAMPORTS_PER_SOL).unwrap();
    join(&mut w, &other);
    let er = TransactionTarget::Ephemeral;
    send_ok(
        &mut w.svm,
        er,
        &other,
        start_ix(&other.pubkey(), picks([DIRECTION_LONG; 3]), STAKE),
    );
    seed_legacy_refunds(&mut w);
    for _ in 0..2 {
        let ix = client_ix(
            instruction::ReserveLegacyRefunds {},
            accounts::ReserveLegacyRefunds {
                player: as_pubkey(&player_address(&user)),
                arena: as_pubkey(&arena_address()),
            },
        );
        send_ok(&mut w.svm, er, &other, ix);
        assert_eq!(er_arena(&w.svm).committed, PACK_PRICE + 3 * STAKE);
    }
    send_ok(&mut w.svm, er, &w.user, claim_owed_ix(&user));
    assert_eq!(er_arena(&w.svm).committed, PACK_PRICE + 2 * STAKE);
    send_ok(&mut w.svm, er, &w.user, cancel_pack_ix(&user));
    assert_eq!(er_arena(&w.svm).committed, 2 * STAKE);
    assert_eq!(vault_balance(&w.svm), 2 * STAKE);
    assert_eq!(er_balance(&w.svm, &game(&user)), TABLE + STAKE + PACK_PRICE);
}

#[test]
fn first_legacy_claim_checks_coverage_of_both_refunds_and_rolls_back() {
    let mut w = duel_world_with(PACK_PRICE + STAKE - 1, TABLE);
    let user = w.user.pubkey();
    seed_legacy_refunds(&mut w);
    for ix in [claim_owed_ix(&user), cancel_pack_ix(&user)] {
        send_err(
            &mut w.svm,
            TransactionTarget::Ephemeral,
            &w.user,
            ix,
            ERR_RESERVE_TOO_LOW,
        );
        let p = er_player(&w.svm, &user);
        assert_eq!(
            (p.owed, p.pending_pack, p.pack_request_id),
            (STAKE, true, 42)
        );
        assert_eq!(er_arena(&w.svm).committed, 0);
        assert_eq!(er_balance(&w.svm, &game(&user)), TABLE);
    }
}

fn sell_ix(user: &Address, card_idx: u8) -> Instruction {
    client_ix(
        instruction::SellCard { card_idx },
        accounts::SellCard {
            signer: as_pubkey(user),
            authority: as_pubkey(user),
            session_token: None,
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            game_ata: as_pubkey(&ata(&game(user))),
            vault: vault_accounts(),
        },
    )
}

fn sell(w: &mut World, card_idx: u8) {
    let user = w.user.pubkey();
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        sell_ix(&user, card_idx),
    );
}

#[test]
fn selling_cards_pays_by_rarity_and_unblocks_a_full_collection() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    for _ in 0..4 {
        open_pack(&mut w); // 15 cards: a pack no longer fits
    }
    let before = er_player(&w.svm, &user);
    let cash = er_balance(&w.svm, &game(&user));
    assert_eq!(before.card_count, 15);

    // Sell a pack card from the middle: paid by its rarity, the rest shift down.
    let sold = before.cards[4];
    sell(&mut w, 4);
    let p = er_player(&w.svm, &user);
    assert_eq!(p.card_count, 14);
    let price = SELL_PRICE_BY_RARITY[sold.rarity as usize];
    assert_eq!(er_balance(&w.svm, &game(&user)), cash + price);
    assert_eq!(vault_balance(&w.svm), VAULT_FUNDS + 4 * PACK_PRICE - price);
    assert_eq!(p.cards[..4], before.cards[..4]);
    assert_eq!(p.cards[4..14], before.cards[5..15]);
    assert_eq!(p.cards[14], Card::default());

    // A starter common sells for the common price.
    sell(&mut w, 0);
    let p2 = er_player(&w.svm, &user);
    assert_eq!(p2.card_count, 13);
    assert_eq!(
        er_balance(&w.svm, &game(&user)),
        cash + price + SELL_PRICE_BY_RARITY[RARITY_COMMON as usize]
    );
    assert_eq!(p2.cards[0], Card::new(ASSET_BTC, RARITY_COMMON));

    // 13 + 3 fits again.
    open_pack(&mut w);
    assert_eq!(er_player(&w.svm, &user).card_count as usize, MAX_CARDS);
}

#[test]
fn reselling_a_pack_never_pays_more_than_it_costs() {
    // Expected resale of a pack with the 70/22/7/1 % odds, x100 to stay in integers.
    let pct = [70u64, 22, 7, 1];
    let ev_x100: u64 = (0..4)
        .map(|r| pct[r] * SELL_PRICE_BY_RARITY[r])
        .sum::<u64>()
        * 3;
    assert_eq!(ev_x100, 651 * CUSDC, "6.51 cUSDC");
    assert!(ev_x100 < PACK_PRICE * 100);
}

#[test]
fn selling_is_refused_during_a_duel_and_allowed_after() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    open_pack(&mut w); // 6 cards, so selling would otherwise be allowed

    // Pending VRF: the duel is already active.
    let slot = request(&mut w, [DIRECTION_LONG; 3], STAKE);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        sell_ix(&user, 5),
        ERR_SELL_DURING_DUEL,
    );
    let results = fulfill_vrf(&mut w.svm);
    results[0].clone().expect("bot deck callback");
    let at = er_slot(&w.svm);
    let duel = er_arena(&w.svm).duels[slot as usize];
    // Running: still refused, for a card in the deck and one outside it.
    for idx in [0u8, 5] {
        send_err(
            &mut w.svm,
            TransactionTarget::Ephemeral,
            &w.user,
            sell_ix(&user, idx),
            ERR_SELL_DURING_DUEL,
        );
    }
    let (end, _, _) = find_end_prices(&duel, |a, b, _| a > b);
    finish_by_crank(&mut w, slot, &duel, at, end);
    assert_eq!(er_player(&w.svm, &user).active_slot, NO_DUEL);
    sell(&mut w, 0);
    assert_eq!(er_player(&w.svm, &user).card_count, 5);
}

#[test]
fn selling_keeps_a_deck_and_checks_index_and_owner() {
    let mut w = duel_world();
    let user = w.user.pubkey();
    // Only the 3 starters: selling would leave no deck.
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        sell_ix(&user, 0),
        ERR_TOO_FEW_CARDS,
    );
    open_pack(&mut w);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        sell_ix(&user, 6),
        ERR_INVALID_CARD,
    );
    // Someone else's wallet cannot sell this player's cards.
    let stranger = Keypair::new();
    w.svm.airdrop(&stranger.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let mut ix = sell_ix(&user, 3);
    ix.accounts[0] = AccountMeta::new(stranger.pubkey(), true);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &stranger,
        ix,
        ERR_UNAUTHORIZED,
    );
    // The player's session key can.
    let session = Keypair::new();
    let token = create_session(&mut w, &session, 3600);
    send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &session,
        via_session(sell_ix(&user, 3), &session.pubkey(), &token),
    );
    let p = er_player(&w.svm, &user);
    assert_eq!(p.card_count, 5);
    assert_eq!(
        er_balance(&w.svm, &game(&user)),
        TABLE - PACK_PRICE + SELL_PRICE_BY_RARITY[pack_cards(&RANDOMNESS)[0].rarity as usize]
    );
}
