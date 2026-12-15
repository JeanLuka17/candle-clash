use {
    anchor_lang::{AccountDeserialize, InstructionData, ToAccountMetas},
    candle_clash::{
        accounts, instruction,
        oracle::{FEEDS, FEED_LAZER_IDS, MAX_PRICE_AGE_SECONDS},
        Card, Player, ASSET_BTC, ASSET_COUNT, ASSET_ETH, ASSET_SOL, MAX_CARDS, PLAYER_SEED,
        RARITY_COMMON, STARTING_CHIPS,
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
            sol_feed: as_pubkey(&feeds[0]),
            btc_feed: as_pubkey(&feeds[1]),
            eth_feed: as_pubkey(&feeds[2]),
            bonk_feed: as_pubkey(&feeds[3]),
            pepe_feed: as_pubkey(&feeds[4]),
        },
    )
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
    assert_eq!(p.chips, STARTING_CHIPS);
    assert_eq!(p.card_count, 3);
    assert_eq!(
        p.cards[0],
        Card {
            asset: ASSET_SOL,
            rarity: RARITY_COMMON,
            power_bps: 10_000
        }
    );
    assert_eq!(
        p.cards[1],
        Card {
            asset: ASSET_BTC,
            rarity: RARITY_COMMON,
            power_bps: 10_000
        }
    );
    assert_eq!(
        p.cards[2],
        Card {
            asset: ASSET_ETH,
            rarity: RARITY_COMMON,
            power_bps: 10_000
        }
    );
    assert!(p.cards[3..MAX_CARDS].iter().all(|c| *c == Card::default()));
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 0, 0));
    assert!(!p.pending_pack);

    // Second init must fail (account already exists), so chips can't be re-minted.
    let tx = sign_tx(
        &[&user],
        &[ix()],
        svm.latest_blockhash_for(TransactionTarget::Base),
    );
    assert!(svm
        .send_transaction_to(TransactionTarget::Base, tx)
        .is_err());
}
