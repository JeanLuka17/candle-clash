use super::*;
use candle_clash::{world_boss as raid, BossContribution, WorldBoss, BOSS_SEED, CONTRIBUTION_SEED};
use magicsvm::TransactionTarget::{Base, Ephemeral as ER};

const EVENT: u64 = 42;
const ERR_CONSTRAINT_ADDRESS: u32 = 2012;
const ERR_BOSS_WINDOW: u32 = 6043;
const ERR_ALREADY_COMMITTED: u32 = 6044;

fn boss_key() -> Pubkey {
    as_pubkey(&pda(&[BOSS_SEED, &EVENT.to_le_bytes()], &program_id()))
}

fn entry_key(wallet: &Keypair) -> Pubkey {
    as_pubkey(&pda(
        &[
            CONTRIBUTION_SEED,
            &EVENT.to_le_bytes(),
            wallet.pubkey().as_ref(),
        ],
        &program_id(),
    ))
}

fn boss(svm: &MagicSVM) -> WorldBoss {
    let account = svm.get_account_for(ER, &as_address(boss_key())).unwrap();
    WorldBoss::try_deserialize(&mut account.data.as_slice()).unwrap()
}

fn entry(svm: &MagicSVM, wallet: &Keypair) -> BossContribution {
    let account = svm
        .get_account_for(ER, &as_address(entry_key(wallet)))
        .unwrap();
    BossContribution::try_deserialize(&mut account.data.as_slice()).unwrap()
}

fn create_event(svm: &mut MagicSVM, admin: &Keypair, operator: &Keypair) {
    // LiteSVM installs the ELF with no upgrade authority. Set only the local
    // ProgramData Option<Pubkey> after the loader's u32 variant and u64 slot.
    let loader = solana_sdk_ids::bpf_loader_upgradeable::id();
    let program_data = pda(&[program_id().as_ref()], &loader);
    let mut account = svm.get_account_for(Base, &program_data).unwrap();
    account.data[12] = 1;
    account.data[13..45].copy_from_slice(admin.pubkey().as_ref());
    svm.set_account(program_data, account).unwrap();

    let authority = as_pubkey(&operator.pubkey());
    let validator = as_pubkey(&svm.validator_identity());
    let init = |payer: &Keypair| {
        client_ix(
            instruction::InitWorldBoss {
                event_id: EVENT,
                validator,
                operator: authority,
            },
            accounts::InitWorldBoss {
                authority: as_pubkey(&payer.pubkey()),
                program_data: as_pubkey(&program_data),
                boss: boss_key(),
                system_program: anchor_lang::system_program::ID,
            },
        )
    };
    send_err(svm, Base, operator, init(operator), ERR_UNAUTHORIZED);
    send_ok(svm, Base, admin, init(admin));

    let (buffer_boss, delegation_record_boss, delegation_metadata_boss) =
        delegate_ix_accounts(as_address(boss_key()));
    let delegate = client_ix(
        instruction::DelegateWorldBoss { event_id: EVENT },
        accounts::DelegateWorldBoss {
            authority,
            buffer_boss,
            delegation_record_boss,
            delegation_metadata_boss,
            boss: boss_key(),
            owner_program: as_pubkey(&program_id()),
            delegation_program: as_pubkey(&DELEGATION_PROGRAM_ID),
            system_program: anchor_lang::system_program::ID,
        },
    );
    send_ok(svm, Base, operator, delegate);
    let ready = boss(svm);
    assert_eq!(ready.status, raid::READY);
    assert_eq!((ready.hp, ready.max_hp), (12_000, 12_000));
    assert_eq!((ready.authority, ready.validator), (authority, validator));
}

fn register(svm: &mut MagicSVM, wallet: &Keypair) {
    let authority = as_pubkey(&wallet.pubkey());
    let contribution = entry_key(wallet);
    let init = client_ix(
        instruction::InitBossContribution { event_id: EVENT },
        accounts::InitBossContribution {
            authority,
            boss: boss_key(),
            contribution,
            system_program: anchor_lang::system_program::ID,
        },
    );
    let (buffer_contribution, delegation_record_contribution, delegation_metadata_contribution) =
        delegate_ix_accounts(as_address(contribution));
    let delegate = client_ix(
        instruction::DelegateBossContribution { event_id: EVENT },
        accounts::DelegateBossContribution {
            authority,
            buffer_contribution,
            delegation_record_contribution,
            delegation_metadata_contribution,
            contribution,
            owner_program: as_pubkey(&program_id()),
            delegation_program: as_pubkey(&DELEGATION_PROGRAM_ID),
            system_program: anchor_lang::system_program::ID,
        },
    );
    send_ixs(svm, Base, &[wallet], [init, delegate], "join boss event");
}

fn open_round(svm: &mut MagicSVM, operator: &Keypair, player: &Keypair) -> WorldBoss {
    let request = |payer: &Keypair| {
        client_ix(
            instruction::RequestBossRound { round_id: 1 },
            accounts::RequestBossRound {
                authority: as_pubkey(&payer.pubkey()),
                boss: boss_key(),
                oracle_queue: as_pubkey(&EPHEMERAL_QUEUE),
                program_identity: program_identity(),
                vrf_program: as_pubkey(&VRF_PROGRAM_ID),
                slot_hashes: as_pubkey(&SLOT_HASHES),
                system_program: anchor_lang::system_program::ID,
            },
        )
    };
    send_err(svm, ER, player, request(player), ERR_UNAUTHORIZED);
    send_ok(svm, ER, operator, request(operator));
    let pending = boss(svm);
    assert_eq!((pending.status, pending.round_id), (raid::PENDING, 1));
    assert_eq!(pending.crank, raid::crank_address(&boss_key(), 1));

    let spoof = client_ix(
        instruction::BossRoundCallback {
            randomness: [0; 32],
            round_id: 1,
        },
        accounts::BossRoundCallback {
            vrf_program_identity: as_pubkey(&player.pubkey()),
            boss: boss_key(),
            crank: pending.crank,
            vault: as_pubkey(&EPHEMERAL_VAULT_ID),
            magic_program: as_pubkey(&MAGIC_PROGRAM_ID),
            hydra_program: as_pubkey(&HYDRA_EPHEMERAL_ID),
        },
    );
    send_err(svm, ER, player, spoof, ERR_CONSTRAINT_ADDRESS);
    assert_eq!(boss(svm).status, raid::PENDING);

    // MagicSVM delivers the harness's pinned RANDOMNESS by scoped, signed CPI.
    assert_eq!(fulfill_vrf(svm), vec![Ok(())]);
    let open = boss(svm);
    assert_eq!((open.status, open.phase, open.attack), (raid::OPEN, 1, 1));
    assert_eq!(open.assets, [4, 3, 2]); // PEPE, BONK, ETH
    let now = svm.ephemeral().get_sysvar::<Clock>().unix_timestamp;
    assert_eq!(open.locks_at, now + 20);
    assert_eq!(open.start_ts, open.locks_at + 10);
    assert_eq!(open.end_ts, open.start_ts + 60);
    assert_eq!(
        test_utils::account_owner(svm, ER, &as_address(open.crank)),
        HYDRA_EPHEMERAL_ID
    );
    open
}

fn commit(wallet: &Keypair, directions: [i8; 3]) -> Instruction {
    client_ix(
        instruction::CommitBossPrediction {
            round_id: 1,
            directions,
        },
        accounts::CommitBossPrediction {
            authority: as_pubkey(&wallet.pubkey()),
            boss: boss_key(),
            contribution: entry_key(wallet),
        },
    )
}

fn sync(wallet: &Keypair) -> Instruction {
    client_ix(
        instruction::SyncBossContribution {},
        accounts::SyncBossContribution {
            boss: boss_key(),
            contribution: entry_key(wallet),
        },
    )
}

fn settle(svm: &mut MagicSVM, admin: &Keypair, open: &WorldBoss) {
    let run = [
        Instruction {
            program_id: HYDRA_EPHEMERAL_ID,
            accounts: vec![
                AccountMeta::new(as_address(open.crank), false),
                AccountMeta::new(admin.pubkey(), true),
                AccountMeta::new_readonly(as_address(Instructions::id()), false),
            ],
            data: vec![HYDRA_TRIGGER],
        },
        client_ix(
            instruction::CrankBossRound { round_id: 1 },
            accounts::CrankBossRound {
                boss: boss_key(),
                feeds: feeds_accounts(canonical_feeds()),
                instructions_sysvar: Instructions::id(),
            },
        ),
    ];
    // Exact +/-3 bp moves on the three selected assets, in oracle feed order.
    let start = [PRICES[0], PRICES[1], 100_000_000_000, 50_000, 40_000];
    let end = [PRICES[0], PRICES[1], 100_030_000_000, 49_985, 40_012];
    svm.warp_to_slot(er_slot(svm) + 30 * ER_SLOTS_PER_SEC);
    set_clock(svm, open.start_ts);
    update_feeds_on_er(svm, admin, start);
    let direct = try_er(svm, admin, &run[1..]).unwrap_err();
    assert!(direct.contains("IncorrectAuthority"), "{direct}");
    assert_eq!(boss(svm).status, raid::OPEN);
    send_ixs(svm, ER, &[admin], &run, "Hydra captures start");
    let running = boss(svm);
    assert_eq!(running.status, raid::RUNNING);
    assert_eq!(running.start_price, start);

    svm.warp_to_slot(er_slot(svm) + 60 * ER_SLOTS_PER_SEC);
    set_clock(svm, open.end_ts);
    update_feeds_on_er(svm, admin, end);
    // The trigger authenticates only its scheduled instruction, not a copy
    // appended by the cranker. The entire attempted settlement rolls back.
    let mut appended = run.to_vec();
    appended.push(run[1].clone());
    let err = try_er(svm, admin, &appended).unwrap_err();
    assert!(err.contains("IncorrectAuthority"), "{err}");
    assert_eq!(boss(svm).status, raid::RUNNING);
    send_ixs(svm, ER, &[admin], &run, "Hydra captures end");
    let closed = boss(svm);
    assert_eq!((closed.status, closed.end_price), (raid::SETTLED, end));
    // Shield: two hits score 300 + 312, three hits add another 420.
    assert!(closed.results[0].valid);
    assert_eq!(closed.results[0].damage, [0, 612, 0, 0, 0, 1032, 0, 0]);
    assert_eq!(closed.results[0].bonus, [0; 8]);
    assert_eq!((closed.round_damage, closed.hp), (1644, 12_000 - 1644));
    assert!(closed.top.iter().all(|row| row.total_damage == 0));
}

#[test]
fn hydra_settles_two_predictions_and_sync_credits_each_wallet_once() {
    let mut w = duel_world();
    let other = Keypair::new();
    w.svm.airdrop(&other.pubkey(), LAMPORTS_PER_SOL).unwrap();
    join(&mut w, &other);
    let World {
        mut svm,
        admin,
        user,
    } = w;
    let operator = Keypair::new();
    svm.airdrop(&operator.pubkey(), LAMPORTS_PER_SOL).unwrap();
    let financial = [
        arena_address(),
        player_address(&user.pubkey()),
        player_address(&other.pubkey()),
        ata(&game(&user.pubkey())),
        ata(&game(&other.pubkey())),
        ata(&table_vault()),
    ];
    let before = financial.map(|key| svm.get_account_for(ER, &key).unwrap());
    create_event(&mut svm, &admin, &operator);
    for wallet in [&user, &other, &operator] {
        register(&mut svm, wallet);
    }
    let open = open_round(&mut svm, &operator, &user);
    send_ok(&mut svm, ER, &user, commit(&user, [1, -1, 1]));
    let duplicate = commit(&user, [-1; 3]);
    send_err(&mut svm, ER, &user, duplicate, ERR_ALREADY_COMMITTED);
    assert_eq!(entry(&svm, &user).directions, [1, -1, 1]);
    set_clock(&mut svm, open.locks_at - 1);
    send_ok(&mut svm, ER, &other, commit(&other, [1, -1, -1]));
    // A fresh wallet isolates the time check from duplicate detection.
    set_clock(&mut svm, open.locks_at);
    let late = commit(&operator, [1; 3]);
    send_err(&mut svm, ER, &operator, late, ERR_BOSS_WINDOW);
    assert_eq!(entry(&svm, &operator).round_id, 0);
    let locked = boss(&svm);
    assert_eq!(locked.participants, 2);
    assert_eq!(locked.counts, [0, 1, 0, 0, 0, 1, 0, 0]);
    let receipts = [boss_key(), entry_key(&user), entry_key(&other)].map(as_address);
    let snapshot = |svm: &MagicSVM| receipts.map(|key| svm.get_account_for(ER, &key).unwrap());
    let pending = snapshot(&svm);
    send_ok(&mut svm, ER, &admin, sync(&user));
    assert_eq!(snapshot(&svm), pending);

    settle(&mut svm, &admin, &open);
    // A third party syncs the lower score first. Only synced players rank.
    send_ok(&mut svm, ER, &admin, sync(&other));
    assert_eq!(boss(&svm).top[0].authority, as_pubkey(&other.pubkey()));
    send_ok(&mut svm, ER, &admin, sync(&user));
    let ranked = boss(&svm);
    let expected = [(&user, 1032, 113, true), (&other, 612, 71, false)];
    for (i, (wallet, damage, xp, badge)) in expected.into_iter().enumerate() {
        let receipt = entry(&svm, wallet);
        assert_eq!(receipt.authority, as_pubkey(&wallet.pubkey()));
        assert_eq!((receipt.round_id, receipt.settled_round_id), (1, 1));
        assert_eq!(receipt.rounds_played, 1);
        assert_eq!(receipt.last_damage, damage);
        assert_eq!(receipt.total_damage, damage);
        assert_eq!((receipt.xp, receipt.badge), (xp, badge));
        assert_eq!(ranked.top[i].authority, receipt.authority);
        assert_eq!(ranked.top[i].total_damage, damage);
    }
    assert!(ranked.top[2..].iter().all(|row| row.total_damage == 0));
    let credited = snapshot(&svm);
    let repeat = [sync(&user), sync(&other)];
    send_ixs(&mut svm, ER, &[&admin], repeat, "repeat sync");
    assert_eq!(snapshot(&svm), credited);
    for (key, original) in financial.into_iter().zip(before) {
        assert_eq!(svm.get_account_for(ER, &key).unwrap(), original, "{key}");
    }
}
