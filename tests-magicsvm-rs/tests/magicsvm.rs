use {
    anchor_lang::{prelude::Pubkey, AccountDeserialize, InstructionData, ToAccountMetas},
    candle_clash::{
        accounts, instruction,
        oracle::{FEEDS, FEED_LAZER_IDS, MAX_PRICE_AGE_SECONDS},
        Arena, Card, DuelSlot, Pick, Player, ARENA_SEED, ASSET_BTC, ASSET_COUNT, ASSET_ETH,
        ASSET_SOL, DECK_SIZE, DIRECTION_LONG, DIRECTION_SHORT, DUEL_DURATION_S, DUEL_RESOLVED,
        DUEL_RUNNING, MAX_CARDS, NO_DUEL, PLAYER_SEED, RARITY_COMMON, SETTLE_GRACE_S,
        STARTING_CHIPS, WINNER_A, WINNER_B, WINNER_TIE,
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
const ERR_INSUFFICIENT_CHIPS: u32 = 6009;
const ERR_DUEL_NOT_RUNNING: u32 = 6016;
const ERR_DUEL_NOT_FINISHED: u32 = 6017;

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

// ---------------------------------------------------------------- Day 2: duels

const BOT_RESERVE: u64 = 1_000_000;
const STAKE: u64 = 100;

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

struct World {
    svm: MagicSVM,
    admin: Keypair,
    user: Keypair,
}

/// Feeds live on the ER, Arena + Player created on base and delegated.
/// The user keypair is fixed so the deterministic bot deck is reproducible.
fn duel_world() -> World {
    let (mut svm, admin) = setup();
    let user = Keypair::new_from_array([7u8; 32]);
    svm.airdrop(&user.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let validator = svm.validator_identity();
    let arena = arena_address();
    let player = player_address(&user.pubkey());

    let init_arena = client_ix(
        instruction::InitArena {
            bot_reserve: BOT_RESERVE,
        },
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
        &mut svm,
        TransactionTarget::Base,
        &[&user],
        vec![init_player, delegate_player],
        "init + delegate player",
    );
    assert_eq!(
        svm.get_account_for(TransactionTarget::Base, &arena)
            .unwrap()
            .owner,
        DELEGATION_PROGRAM_ID
    );
    assert_eq!(
        svm.get_account_for(TransactionTarget::Base, &player)
            .unwrap()
            .owner,
        DELEGATION_PROGRAM_ID
    );
    World { svm, admin, user }
}

fn start_ix(user: &Address, picks: [Pick; DECK_SIZE], stake: u64) -> Instruction {
    client_ix(
        instruction::StartDuelVsBot { picks, stake },
        accounts::StartDuelVsBot {
            authority: as_pubkey(user),
            player: as_pubkey(&player_address(user)),
            arena: as_pubkey(&arena_address()),
            feeds: feeds_accounts(canonical_feeds()),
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
        },
    )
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

/// Independent re-implementation of SPEC §5 scoring (not calling the program crate).
fn expected_score(cards: &[Card], deck: &[Pick], start: &[i64], end: &[i64]) -> i64 {
    cards
        .iter()
        .zip(deck)
        .map(|(c, p)| {
            let a = c.asset as usize;
            let mv = (end[a] as i128 - start[a] as i128) * 10_000 / start[a] as i128;
            (mv * p.direction as i128 * c.power_bps as i128 / 10_000) as i64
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

/// Starts a duel and returns (slot, slot state on the ER).
fn start(w: &mut World, directions: [i8; DECK_SIZE], stake: u64) -> (u8, DuelSlot) {
    let ret = send_ok(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        start_ix(&w.user.pubkey(), picks(directions), stake),
    );
    let slot = ret[0];
    let duel = er_arena(&w.svm).duels[slot as usize];
    (slot, duel)
}

/// Warps past the duel, posts `end` on the ER and settles (payer = admin, i.e. "anyone").
fn finish(w: &mut World, slot: u8, end: [i64; ASSET_COUNT]) {
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64);
    update_feeds_on_er(&mut w.svm, &w.admin, end);
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &w.admin, ix);
}

#[test]
fn start_duel_locks_stake_and_records_state() {
    let mut w = duel_world();
    let (slot, duel) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let user = w.user.pubkey();

    assert_eq!(duel.status, DUEL_RUNNING);
    assert_eq!(as_address(duel.player_a), user);
    assert_eq!(duel.player_b, Default::default());
    assert_eq!(duel.stake, STAKE);
    assert_eq!(duel.start_price, PRICES);
    assert_eq!(duel.duration_s, DUEL_DURATION_S);
    assert_eq!(
        duel.cards_a.map(|c| c.asset),
        [ASSET_SOL, ASSET_BTC, ASSET_ETH]
    );
    for (i, (c, p)) in duel.cards_b.iter().zip(&duel.deck_b).enumerate() {
        assert_eq!(p.card_idx as usize, i);
        assert!((c.asset as usize) < ASSET_COUNT);
        assert_eq!(c.rarity, RARITY_COMMON);
    }

    let p = er_player(&w.svm, &user);
    assert_eq!(p.chips, STARTING_CHIPS - STAKE);
    assert_eq!(p.active_slot, slot);
    assert_eq!(er_arena(&w.svm).bot_reserve, BOT_RESERVE - STAKE);
}

#[test]
fn duel_won_pays_double_stake() {
    let mut w = duel_world();
    let (slot, duel) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let (end, a, b) = find_end_prices(&duel, |a, b, _| a > b);
    finish(&mut w, slot, end);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert_eq!(resolved.status, DUEL_RESOLVED);
    assert_eq!((resolved.score_a, resolved.score_b), (a, b));
    assert_eq!(resolved.winner, WINNER_A);
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!(p.chips, STARTING_CHIPS + STAKE);
    assert_eq!((p.wins, p.losses, p.duels_played), (1, 0, 1));
    assert_eq!(p.active_slot, NO_DUEL);
    assert_eq!(er_arena(&w.svm).bot_reserve, BOT_RESERVE - STAKE);

    // Settling twice must fail.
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
fn duel_lost_pays_bot_reserve() {
    let mut w = duel_world();
    let (slot, duel) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    let (end, a, b) = find_end_prices(&duel, |a, b, _| a < b);
    finish(&mut w, slot, end);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((resolved.score_a, resolved.score_b), (a, b));
    assert_eq!(resolved.winner, WINNER_B);
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!(p.chips, STARTING_CHIPS - STAKE);
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 1, 1));
    assert_eq!(er_arena(&w.svm).bot_reserve, BOT_RESERVE + STAKE);
}

#[test]
fn duel_tie_refunds_stake() {
    let mut w = duel_world();
    let (slot, duel) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    // Prices unchanged: both scores 0.
    finish(&mut w, slot, duel.start_price);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert_eq!((resolved.score_a, resolved.score_b), (0, 0));
    assert_eq!(resolved.winner, WINNER_TIE);
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!(p.chips, STARTING_CHIPS);
    assert_eq!((p.wins, p.losses, p.duels_played), (0, 0, 1));
    assert_eq!(er_arena(&w.svm).bot_reserve, BOT_RESERVE);
}

#[test]
fn short_wins_when_price_falls() {
    let mut w = duel_world();
    let (slot, duel) = start(&mut w, [DIRECTION_SHORT; 3], STAKE);
    // Only falls (or flat); at least one of the player's assets drops.
    let (end, a, b) = find_end_prices(&duel, |a, b, moves| {
        moves.iter().all(|m| *m <= 0)
            && duel.cards_a.iter().any(|c| moves[c.asset as usize] < 0)
            && a > 0
            && a > b
    });
    finish(&mut w, slot, end);

    let resolved = er_arena(&w.svm).duels[slot as usize];
    assert!(resolved.score_a > 0, "SHORT must score positive on a drop");
    assert_eq!((resolved.score_a, resolved.score_b), (a, b));
    assert_eq!(resolved.winner, WINNER_A);
    assert_eq!(
        er_player(&w.svm, &w.user.pubkey()).chips,
        STARTING_CHIPS + STAKE
    );
}

#[test]
fn settle_before_duration_fails() {
    let mut w = duel_world();
    let (slot, duel) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64 - 1);
    update_feeds_on_er(&mut w.svm, &w.admin, duel.start_price);
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.admin,
        ix,
        ERR_DUEL_NOT_FINISHED,
    );

    // One second later it settles.
    warp_clock(&mut w.svm, 1);
    update_feeds_on_er(&mut w.svm, &w.admin, duel.start_price);
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &w.admin, ix);
    assert_eq!(er_arena(&w.svm).duels[slot as usize].status, DUEL_RESOLVED);
}

#[test]
fn stake_above_chips_fails() {
    let mut w = duel_world();
    let ix = start_ix(
        &w.user.pubkey(),
        picks([DIRECTION_LONG; 3]),
        STARTING_CHIPS + 1,
    );
    send_err(
        &mut w.svm,
        TransactionTarget::Ephemeral,
        &w.user,
        ix,
        ERR_INSUFFICIENT_CHIPS,
    );
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!(p.chips, STARTING_CHIPS);
    assert_eq!(p.active_slot, NO_DUEL);
}

#[test]
fn late_settle_forfeits_player() {
    let mut w = duel_world();
    let (slot, duel) = start(&mut w, [DIRECTION_LONG; 3], STAKE);
    // Even with a winning price path, settling after the grace window is a loss.
    let (end, _, _) = find_end_prices(&duel, |a, b, _| a > b);
    warp_clock(&mut w.svm, DUEL_DURATION_S as i64 + SETTLE_GRACE_S + 1);
    update_feeds_on_er(&mut w.svm, &w.admin, end);
    let ix = settle_ix(&w.admin.pubkey(), &w.user.pubkey(), slot);
    send_ok(&mut w.svm, TransactionTarget::Ephemeral, &w.admin, ix);

    assert_eq!(er_arena(&w.svm).duels[slot as usize].winner, WINNER_B);
    let p = er_player(&w.svm, &w.user.pubkey());
    assert_eq!(p.chips, STARTING_CHIPS - STAKE);
    assert_eq!(p.losses, 1);
}
