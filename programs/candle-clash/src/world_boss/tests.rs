use super::*;
use crate::{accounts, CommitBossPrediction};
use ephemeral_rollups_sdk::vrf::consts::scoped_vrf_identity_const;

const PRICES: Prices = [
    10_000_000_000,
    8_000_000_000_000,
    300_000_000_000,
    50_000,
    40_000,
];
const LONG: [i8; 3] = [1; 3];
const SHORT: [i8; 3] = [-1; 3];

fn event() -> WorldBoss {
    WorldBoss {
        event_id: 99,
        authority: Pubkey::new_unique(),
        validator: Pubkey::new_unique(),
        hp: MAX_HP,
        max_hp: MAX_HP,
        ..Default::default()
    }
}

fn wallet(boss: &WorldBoss) -> BossContribution {
    BossContribution {
        authority: Pubkey::new_unique(),
        event_id: boss.event_id,
        validator: boss.validator,
        ..Default::default()
    }
}

fn open() -> WorldBoss {
    let mut boss = event();
    boss.request(1, Pubkey::new_unique(), 100).unwrap();
    boss.open(1, [0; 32], 101).unwrap();
    boss
}

fn tick(boss: &mut WorldBoss, now: i64, prices: Prices) {
    boss.tick(boss.round_id, boss.crank, now, || Ok(prices))
        .unwrap();
}

#[test]
fn vrf_is_single_use_bound_to_round_and_expires_without_reroll() {
    let mut b = event();
    let crank = Pubkey::new_unique();
    assert!(b.request(2, crank, 100).is_err());
    b.request(1, crank, 100).unwrap();
    assert!(b.request(2, crank, 101).is_err());
    assert!(b.open(2, [1; 32], 101).is_err());
    assert!(b.expire(1, 129).is_err());
    assert!(b.open(1, [1; 32], 130).is_err());
    b.expire(1, 130).unwrap();
    assert_eq!((b.status, b.hp), (VOID, MAX_HP));
    assert!(b.request(1, crank, 131).is_err());
    b.request(2, Pubkey::new_unique(), 131).unwrap();
    assert!(b.open(1, [1; 32], 132).is_err());
    b.open(2, [2; 32], 132).unwrap();
    assert_eq!(b.attack, 2);
    assert!(b.open(2, [1; 32], 133).is_err());
    assert_eq!(b.attack, 2);
    for (i, &a) in b.assets.iter().enumerate() {
        assert!((a as usize) < ASSET_COUNT && !b.assets[..i].contains(&a));
    }
    assert!(b.expire(1, 500).is_err());
    b.tick(1, crank, 500, || panic!("stale crank must not read"))
        .unwrap();
    assert_eq!(b.status, OPEN);
}

#[test]
fn commitment_is_immutable_and_earlier_than_oldest_permitted_price() {
    let mut b = open();
    let mut a = wallet(&b);
    let mut other = wallet(&b);
    assert!(b.commit(&mut a, 1, LONG, 100).is_err());
    assert!(b.commit(&mut a, 1, [0, 1, -1], 101).is_err());
    assert!(b.commit(&mut a, 2, LONG, 101).is_err());
    other.event_id += 1;
    assert!(b.commit(&mut other, 1, LONG, 101).is_err());
    other.event_id = b.event_id;
    other.validator = Pubkey::new_unique();
    assert!(b.commit(&mut other, 1, LONG, 101).is_err());
    other.validator = b.validator;
    b.commit(&mut a, 1, [1, -1, 1], 120).unwrap();
    assert!(b.start_ts - oracle::MAX_PRICE_AGE_SECONDS > 120);
    assert!(b.commit(&mut a, 1, SHORT, 120).is_err());
    assert!(b.commit(&mut other, 1, LONG, 121).is_err());
    assert_eq!((b.participants, b.counts[5]), (1, 1));
    assert_eq!(a.directions, [1, -1, 1]);
    b.sync(&mut a).unwrap();
    assert_eq!((a.settled_round_id, a.xp), (0, 0));
    tick(&mut b, 131, PRICES);
    assert!(b.commit(&mut other, 1, LONG, 120).is_err());
}

#[test]
fn bounded_crank_retries_have_fixed_deadlines_and_no_second_close() {
    let mut b = open();
    let mut a = wallet(&b);
    b.commit(&mut a, 1, LONG, 101).unwrap();
    assert!(b.tick(1, Pubkey::new_unique(), 131, || Ok(PRICES)).is_err());
    b.tick(1, b.crank, 130, || panic!("too early")).unwrap();
    assert!(b
        .tick(1, b.crank, 131, || err!(ErrorCode::StalePrice))
        .is_err());
    assert!(b.expire(1, 134).is_err());
    tick(&mut b, 134, PRICES);
    assert_eq!((b.status, b.end_ts), (RUNNING, 191));
    b.tick(1, b.crank, 190, || panic!("too early")).unwrap();
    assert!(b.expire(1, 194).is_err());
    assert!(b
        .tick(1, b.crank, 191, || err!(ErrorCode::StalePrice))
        .is_err());
    tick(&mut b, 194, PRICES.map(|p| p + p / 100));
    assert_eq!((b.status, b.hp), (SETTLED, MAX_HP - MAX_DAMAGE));
    b.tick(1, b.crank, 194, || panic!("already settled"))
        .unwrap();
    assert!(b.expire(1, 195).is_err());
    b.sync(&mut a).unwrap();
    b.sync(&mut a).unwrap();
    assert_eq!((a.last_damage, a.total_damage), (MAX_DAMAGE, MAX_DAMAGE));
    assert_eq!((a.rounds_played, a.xp, a.badge), (1, 210, true));
    assert_eq!(b.top[0].authority, a.authority);
    assert_eq!(b.top[1].total_damage, 0);
}

#[test]
fn missed_or_abnormal_snapshot_never_awards_xp_or_damage() {
    for fault in 0..5 {
        let mut b = open();
        let mut a = wallet(&b);
        b.commit(&mut a, 1, LONG, 110).unwrap();
        let mut bad = PRICES;
        // Fault on an unused asset must invalidate the entire snapshot too.
        let i = (0..5).find(|i| !b.assets.contains(i)).unwrap() as usize;
        bad[i] /= 100;
        match fault {
            0 => tick(&mut b, 131, bad),
            1 => b.expire(1, 135).unwrap(),
            _ => {
                tick(&mut b, 131, PRICES);
                match fault {
                    2 => tick(&mut b, 191, bad),
                    3 => tick(&mut b, 191, PRICES.map(|p| p + p / 20 + 1)),
                    _ => b.tick(1, b.crank, 195, || panic!("late read")).unwrap(),
                }
            }
        }
        assert_eq!((b.status, b.hp, b.results[0].valid), (VOID, MAX_HP, false));
        b.sync(&mut a).unwrap();
        assert_eq!((a.settled_round_id, a.xp, a.total_damage), (1, 0, 0));
        assert_eq!(a.rounds_played, 0);
    }
}

#[test]
fn attacks_and_phases_use_common_virtual_cards_and_fixed_rounding() {
    // +1 bp on SOL/BTC/ETH gives 144, 142 and 140 damage, respectively.
    for (attack, hp, phase, one, all) in [
        (0, MAX_HP, 1, 288, 570),
        (1, 8_000, 2, 0, 532),
        (2, 4_000, 3, 108, 1_278),
    ] {
        let mut b = event();
        b.hp = hp;
        b.request(1, Pubkey::new_unique(), 100).unwrap();
        b.open(1, [attack; 32], 101).unwrap();
        assert_eq!((b.phase, b.attack), (phase, attack));
        b.assets = [0, 1, 2];
        let mut a = wallet(&b);
        let mut c = wallet(&b);
        b.commit(&mut a, 1, [1, -1, -1], 105).unwrap();
        b.commit(&mut c, 1, LONG, 106).unwrap();
        tick(&mut b, 131, PRICES);
        tick(&mut b, 191, PRICES.map(|p| p + p / 10_000));
        assert_eq!(b.round_damage, one + all);
        b.sync(&mut a).unwrap();
        b.sync(&mut c).unwrap();
        assert_eq!((a.total_damage, c.total_damage), (one, all));
    }
}

#[test]
fn a_late_sync_or_the_next_commit_cannot_erase_or_duplicate_an_old_result() {
    let mut b = open();
    let mut a = wallet(&b);
    let mut c = wallet(&b);
    b.commit(&mut a, 1, SHORT, 110).unwrap();
    b.commit(&mut c, 1, SHORT, 110).unwrap();
    tick(&mut b, 131, PRICES);
    tick(&mut b, 191, PRICES.map(|p| p - p / 100));
    b.request(2, Pubkey::new_unique(), 210).unwrap();
    b.open(2, [1; 32], 211).unwrap();
    b.commit(&mut a, 2, LONG, 212).unwrap();
    assert_eq!((a.settled_round_id, a.total_damage), (1, MAX_DAMAGE));
    assert_eq!((b.participants, b.counts[0], b.counts[7]), (1, 0, 1));
    b.sync(&mut a).unwrap();
    tick(&mut b, 241, PRICES);
    tick(&mut b, 301, PRICES);
    b.sync(&mut a).unwrap();
    b.sync(&mut c).unwrap();
    assert_eq!((c.total_damage, c.xp), (MAX_DAMAGE, 210));
    assert_eq!((a.total_damage, a.xp, a.last_damage), (MAX_DAMAGE, 220, 0));
    assert_eq!(MAX_HP - b.hp, a.total_damage + c.total_damage);
}

#[test]
fn full_round_overkill_conserves_hp_and_ignores_sync_order() {
    let mut b = open();
    let mut players = Vec::new();
    for mask in 0..MAX_PLAYERS {
        let mut entry = wallet(&b);
        let directions = std::array::from_fn(|i| if mask & (1 << i) != 0 { 1 } else { -1 });
        b.commit(&mut entry, 1, directions, 105).unwrap();
        players.push(entry);
    }
    let mut extra = wallet(&b);
    assert!(b.commit(&mut extra, 1, LONG, 105).is_err());
    tick(&mut b, 131, PRICES);
    tick(&mut b, 191, PRICES.map(|p| p + p / 10_000));
    assert_eq!((b.status, b.hp, b.round_damage), (DEFEATED, 0, MAX_HP));
    assert!(b.request(2, Pubkey::new_unique(), 192).is_err());
    let mut copy = b.clone();
    let mut reversed = players.clone();
    for a in &mut players {
        b.sync(a).unwrap();
    }
    for a in reversed.iter_mut().rev() {
        copy.sync(a).unwrap();
    }
    for (a, c) in players.iter().zip(reversed) {
        assert_eq!(a.total_damage, c.total_damage);
    }
    assert_eq!(players.iter().map(|p| p.total_damage).sum::<u32>(), MAX_HP);
    players.sort_by_key(|p| (std::cmp::Reverse(p.total_damage), p.authority));
    for (i, entry) in players.iter().take(5).enumerate() {
        assert_eq!(b.top[i].authority, entry.authority);
        assert_eq!(b.top[i].total_damage, entry.total_damage);
        assert_eq!(copy.top[i].authority, entry.authority);
    }
}

#[test]
fn returning_leader_moves_up_once_and_last_missed_round_ends_event() {
    let mut b = event();
    let mut a = wallet(&b);
    let mut c = wallet(&b);
    a.total_damage = 10;
    c.total_damage = 20;
    b.rank(&a);
    b.rank(&c);
    a.total_damage = 30;
    b.rank(&a);
    assert_eq!(b.top[0].authority, a.authority);
    assert_eq!(b.top[1].authority, c.authority);
    assert_eq!(b.top[2].total_damage, 0);
    for id in 1..=ROUNDS as u64 {
        let start = id as i64 * 40;
        b.request(id, Pubkey::new_unique(), start).unwrap();
        b.expire(id, start + VRF_TIMEOUT_S).unwrap();
    }
    assert_eq!(b.status, ESCAPED);
    assert!(b.request(13, Pubkey::new_unique(), 600).is_err());
}

fn serialized(account: &impl AccountSerialize) -> Vec<u8> {
    let mut data = Vec::new();
    account.try_serialize(&mut data).unwrap();
    data
}

fn boss_address(id: u64) -> Pubkey {
    Pubkey::find_program_address(&[BOSS_SEED, &id.to_le_bytes()], &crate::ID).0
}

#[test]
fn anchor_requires_owner_signature_and_the_two_canonical_event_accounts() {
    let b = open();
    let a = wallet(&b);
    let boss = boss_address(b.event_id);
    let entry = Pubkey::find_program_address(
        &[
            CONTRIBUTION_SEED,
            &b.event_id.to_le_bytes(),
            a.authority.as_ref(),
        ],
        &crate::ID,
    )
    .0;
    let accepts = |signer, signed, boss_key, entry_key, mut data: Vec<u8>| {
        let mut bytes = serialized(&b);
        let (mut x, mut y, mut z) = (1, 1, 1);
        let infos = [
            AccountInfo::new(&signer, signed, false, &mut x, &mut [], &crate::ID, false),
            AccountInfo::new(
                &boss_key,
                false,
                true,
                &mut y,
                &mut bytes,
                &crate::ID,
                false,
            ),
            AccountInfo::new(
                &entry_key,
                false,
                true,
                &mut z,
                &mut data,
                &crate::ID,
                false,
            ),
        ];
        CommitBossPrediction::try_accounts(
            &crate::ID,
            &mut infos.as_slice(),
            &[],
            &mut Default::default(),
            &mut Default::default(),
        )
        .is_ok()
    };
    assert!(accepts(a.authority, true, boss, entry, serialized(&a)));
    assert!(!accepts(a.authority, false, boss, entry, serialized(&a)));
    assert!(!accepts(b.authority, true, boss, entry, serialized(&a)));
    assert!(!accepts(
        a.authority,
        true,
        boss_address(98),
        entry,
        serialized(&a)
    ));
    assert!(!accepts(
        a.authority,
        true,
        boss,
        crate::player_address(&a.authority),
        serialized(&a)
    ));
    let mut wrong_type = serialized(&a);
    wrong_type[..8].copy_from_slice(crate::Player::DISCRIMINATOR);
    assert!(!accepts(a.authority, true, boss, entry, wrong_type));
    assert_eq!(serialized(&a).len(), 115);
    assert_eq!(serialized(&b).len(), 1036);
    assert_eq!(serialized(&a).len(), 8 + BossContribution::INIT_SPACE);
    assert_eq!(serialized(&b).len(), 8 + WorldBoss::INIT_SPACE);
}

#[test]
fn callback_requires_the_scoped_vrf_signer_and_expected_hydra_account() {
    let mut b = event();
    let boss = boss_address(b.event_id);
    let crank = crank_address(&boss, 1);
    b.request(1, crank, 100).unwrap();
    let identity = Pubkey::new_from_array(scoped_vrf_identity_const(&crate::ID).0);
    let accepts = |signer, signed, crank_key| {
        let keys = [
            signer,
            boss,
            crank_key,
            crate::EPHEMERAL_VAULT_ID,
            crate::MAGIC_PROGRAM_ID,
            Pubkey::new_from_array(hydra_api::ephemeral::ID.to_bytes()),
        ];
        let mut lamports = [1; 6];
        let mut data = vec![Vec::new(); 6];
        data[1] = serialized(&b);
        let infos: Vec<_> = keys
            .iter()
            .zip(lamports.iter_mut())
            .zip(data.iter_mut())
            .enumerate()
            .map(|(i, ((key, balance), bytes))| {
                AccountInfo::new(
                    key,
                    i == 0 && signed,
                    (1..=3).contains(&i),
                    balance,
                    bytes,
                    &crate::ID,
                    false,
                )
            })
            .collect();
        BossRoundCallback::try_accounts(
            &crate::ID,
            &mut infos.as_slice(),
            &[],
            &mut Default::default(),
            &mut Default::default(),
        )
        .is_ok()
    };
    assert!(accepts(identity, true, crank));
    assert!(!accepts(identity, false, crank));
    assert!(!accepts(b.authority, true, crank));
    assert!(!accepts(identity, true, crank_address(&boss, 2)));
    assert!(!accepts(
        identity,
        true,
        crank_address(&boss_address(100), 1)
    ));
}

#[test]
fn hydra_schedule_matches_anchor_wire_order_and_has_no_player_or_token_accounts() {
    let boss = boss_address(99);
    let (metas, bytes) = scheduled_tick(boss, 7);
    let [sol_feed, btc_feed, eth_feed, bonk_feed, pepe_feed] = oracle::FEEDS;
    let expected = accounts::CrankBossRound {
        boss,
        feeds: accounts::PriceFeeds {
            sol_feed,
            btc_feed,
            eth_feed,
            bonk_feed,
            pepe_feed,
        },
        instructions_sysvar: Instructions::id(),
    }
    .to_account_metas(None);
    assert_eq!(expected.len(), metas.len());
    for (account, meta) in expected.iter().zip(metas) {
        assert!(!account.is_signer);
        assert_eq!(account.pubkey.to_bytes(), meta.pubkey);
        assert_eq!(account.is_writable, meta.is_writable);
    }
    assert_eq!(bytes.len(), CRANK_DATA_LEN);
    assert_eq!(&bytes[8..], &7u64.to_le_bytes());
    assert!(crank_fund().unwrap() > 0);
}
