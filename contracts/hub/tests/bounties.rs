//! Creating levels, taking records and paying out.

mod common;
use common::*;
use run_it_back_hub::{
    Error, LevelInfo, FULL_HUB_POT, MAX_DURATION, MAX_OPEN_LEVELS, MAX_OPEN_TICKS, MIN_DURATION,
};
use run_it_back_interface::LevelClient;
use soroban_sdk::{
    testutils::{Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke},
    Address, IntoVal,
};

// --- happy path ----------------------------------------------------------

#[test]
fn a_faster_player_wins_the_pot() {
    let w = World::new();
    let level = w.publish(30);
    assert_eq!(w.token.balance(&w.hub.address), POT);
    let opening = w.hub.record(&level);
    assert_eq!(opening.holder, w.creator);
    assert_eq!(opening.ticks, ticks(&run(30)));

    let player = Address::generate(&w.env);
    w.compete(&player, &level, &run(10));
    let record = w.hub.record(&level);
    assert_eq!(
        (record.holder, record.ticks),
        (player.clone(), opening.ticks - 20)
    );
    assert_eq!(record.inputs, w.bytes(&run(10)));
    assert!(w.hub.verify_record(&level));

    w.wait(DURATION + 1);
    assert_eq!(w.hub.settle(&level), player);
    assert_eq!(w.token.balance(&player), POT);
    assert_eq!(w.token.balance(&w.hub.address), 0);
    assert!(w.hub.level_info(&level).settled);
    assert_eq!(w.hub.open_levels().len(), 0);
}

#[test]
fn an_unbeaten_creator_is_refunded() {
    let w = World::new();
    let before = w.token.balance(&w.creator);
    let level = w.publish(0);
    assert_eq!(w.token.balance(&w.creator), before - POT);
    w.wait(DURATION + 1);
    assert_eq!(w.hub.settle(&level), w.creator);
    assert_eq!(w.token.balance(&w.creator), before);
}

#[test]
fn records_can_change_hands_many_times() {
    let w = World::new();
    let level = w.publish(30);
    for slack in [20, 10, 5, 0] {
        let player = Address::generate(&w.env);
        w.compete(&player, &level, &run(slack));
        assert_eq!(w.hub.record(&level).holder, player);
    }
}

#[test]
fn every_level_is_its_own_contract_that_serves_its_own_data() {
    let w = World::new();
    let a = w.publish(0);
    let b = w.publish(5);
    assert_ne!(a, b);
    let client = LevelClient::new(&w.env, &a);
    assert_eq!(client.data(), w.bytes(&level()));
    assert_eq!(client.engine_version(), 1);
    assert_eq!(client.replay(&w.bytes(&run(3))).ticks, ticks(&run(3)));
}

#[test]
fn reading_levels_in_pages() {
    let w = World::new();
    let all: Vec<Address> = (0..3).map(|i| w.publish(i)).collect();
    assert_eq!(w.hub.level_count(), 3);
    let ids = |page: soroban_sdk::Vec<LevelInfo>| page.iter().map(|l| l.id).collect::<Vec<_>>();
    assert_eq!(ids(w.hub.levels(&0, &2)), [0, 1]);
    assert_eq!(ids(w.hub.levels(&2, &2)), [2]);
    assert_eq!(ids(w.hub.levels(&3, &u32::MAX)), [0u32; 0]);
    assert_eq!(w.hub.levels(&1, &1).get(0).unwrap().address, all[1]);
}

#[test]
fn every_state_change_emits_an_event() {
    let w = World::new();
    let hub_events = || {
        w.env
            .events()
            .all()
            .filter_by_contract(&w.hub.address)
            .events()
            .len()
    };
    let level = w.publish(30);
    assert_eq!(hub_events(), 1);
    let player = Address::generate(&w.env);
    w.commit(&player, &level, &run(0));
    assert_eq!(hub_events(), 1);
    w.wait(1);
    w.reveal(&player, &level, &run(0));
    assert_eq!(hub_events(), 1);
    w.wait(DURATION);
    w.hub.settle(&level);
    assert_eq!(hub_events(), 1);
}

// --- publishing ----------------------------------------------------------

#[test]
fn a_level_its_creator_cannot_clear_is_refused() {
    let w = World::new();
    let publish = |level: &[u8], inputs: &[u8]| {
        w.hub
            .try_create_level(
                &w.creator,
                &w.bytes(level),
                &w.bytes(inputs),
                &POT,
                &DURATION,
            )
            .unwrap_err()
            .unwrap()
    };
    let walled = level_from(&["......", "......", "S.#..G", "###..#"]);
    let walled = {
        let mut l = walled;
        l[5 + 2] = 1;
        l[5 + 6 + 2] = 1;
        l
    };
    assert_eq!(publish(&walled, &[RIGHT | 31 << 3; 100]), Error::NotCleared);
    // Dying on the spikes is not a clear either.
    assert_eq!(publish(&level(), &[RIGHT; 200]), Error::NotCleared);
    // Nor are bytes the engine cannot read.
    assert_eq!(publish(&level(), &[]), Error::ReplayFailed);
    assert_eq!(w.token.balance(&w.hub.address), 0);
    assert_eq!(w.hub.level_count(), 0);
}

#[test]
fn a_malformed_level_is_refused() {
    let w = World::new();
    let mut bad = level();
    bad.pop();
    assert!(w
        .hub
        .try_create_level(
            &w.creator,
            &w.bytes(&bad),
            &w.bytes(&run(0)),
            &POT,
            &DURATION
        )
        .is_err());
    assert_eq!(w.hub.level_count(), 0);
}

#[test]
fn pot_duration_and_slot_limits() {
    let w = World::new();
    let publish = |pot: i128, duration: u32| {
        w.hub.try_create_level(
            &w.creator,
            &w.bytes(&level()),
            &w.bytes(&run(0)),
            &pot,
            &duration,
        )
    };
    let refused = |pot, duration| publish(pot, duration).unwrap_err().unwrap();
    let floor = w.hub.min_pot(&ticks(&run(0)));
    assert_eq!(refused(floor - 1, DURATION), Error::PotTooSmall);
    assert_eq!(refused(-1, DURATION), Error::PotTooSmall);
    assert_eq!(refused(POT, MIN_DURATION - 1), Error::BadDuration);
    assert_eq!(refused(POT, MAX_DURATION + 1), Error::BadDuration);
    let first = publish(floor, MIN_DURATION).unwrap().unwrap();
    for _ in 1..MAX_OPEN {
        publish(floor, MAX_DURATION).unwrap().unwrap();
    }
    assert_eq!(refused(POT, DURATION), Error::TooManyOpenLevels);
    // Settling frees the slot.
    w.wait(MIN_DURATION + 1);
    w.hub.settle(&first);
    assert!(publish(POT, DURATION).is_ok());
}

/// SECURITY.md quotes these numbers.
#[test]
fn using_up_the_whole_hub_costs_its_full_pot_whatever_the_mix() {
    // The review's attack: idle first, so that a short level takes a minute.
    let w = World::with_limits(MAX_OPEN_LEVELS, MAX_OPEN_TICKS);
    let padding = (3_588 - ticks(&run(0))) as usize;
    assert_eq!(w.publish_for(XLM, padding), Err(Error::PotTooSmall));
    let floor = w.hub.min_pot(&3_588);
    assert_eq!(floor, 1_794_000_000); // 179.4 XLM
    for _ in 0..5 {
        w.publish_for(floor, padding).unwrap();
    }
    let blocked = w.publish_for(FULL_HUB_POT, 0);
    assert_eq!(blocked, Err(Error::TooManyOpenTicks));
    assert_eq!(w.token.balance(&w.hub.address), 5 * floor); // 897 XLM

    // The other way: a short level in every slot.
    let w = World::with_limits(MAX_OPEN_LEVELS, MAX_OPEN_TICKS);
    let floor = w.hub.min_pot(&ticks(&run(0)));
    assert_eq!(floor, 30 * XLM);
    for _ in 0..MAX_OPEN_LEVELS {
        w.publish_for(floor, 0).unwrap();
    }
    let blocked = w.publish_for(FULL_HUB_POT, 0);
    assert_eq!(blocked, Err(Error::TooManyOpenLevels));
    assert_eq!(w.token.balance(&w.hub.address), FULL_HUB_POT);
}

#[test]
fn the_open_records_have_a_shared_time_budget() {
    let w = World::new();
    let time = MAX_TICKS / 3;
    let slack = (time - ticks(&run(0))) as usize;
    let levels = [w.publish(slack), w.publish(slack), w.publish(slack)];
    let one_more = w.hub.try_create_level(
        &w.creator,
        &w.bytes(&level()),
        &w.bytes(&run(0)),
        &POT,
        &DURATION,
    );
    assert_eq!(one_more.unwrap_err().ok(), Some(Error::TooManyOpenTicks));
    // Settling gives the time back, whatever the record is by then.
    let player = Address::generate(&w.env);
    w.compete(&player, &levels[0], &run(0));
    w.wait(DURATION);
    w.hub.settle(&levels[0]);
    w.publish(slack);
}

// --- competing -----------------------------------------------------------

/// The error of a commit and reveal of `inputs`.
fn refused(w: &World, level: &Address, inputs: &[u8]) -> Error {
    let player = Address::generate(&w.env);
    w.commit(&player, level, inputs);
    w.wait(1);
    w.hub
        .try_reveal(&player, level, &w.bytes(inputs), &w.salt(7))
        .unwrap_err()
        .unwrap()
}

#[test]
fn a_forged_run_is_refused() {
    let w = World::new();
    let level = w.publish(30);
    // Claims nothing but inputs, and these run into the spikes.
    assert_eq!(refused(&w, &level, &[RIGHT; 100]), Error::NotCleared);
    // Stops short of the goal.
    assert_eq!(refused(&w, &level, &run(0)[..60]), Error::NotCleared);
    // Not an input log at all.
    assert_eq!(refused(&w, &level, &[0xff; 200]), Error::ReplayFailed);
    assert_eq!(refused(&w, &level, &vec![0; 4_000]), Error::ReplayFailed);
    assert_eq!(w.hub.record(&level).holder, w.creator);
}

#[test]
fn a_slower_or_equal_run_is_not_a_record() {
    let w = World::new();
    let level = w.publish(10);
    assert_eq!(refused(&w, &level, &run(11)), Error::NotFaster);
    assert_eq!(refused(&w, &level, &run(10)), Error::NotFaster);
}

#[test]
fn a_copied_run_cannot_take_the_record() {
    let w = World::new();
    let level = w.publish(30);
    let honest = Address::generate(&w.env);
    w.compete(&honest, &level, &run(0));
    // The run is public now. A copy ties on ticks but was committed later.
    let shown: Vec<u8> = w.hub.record(&level).inputs.iter().collect();
    assert_eq!(refused(&w, &level, &shown), Error::NotFaster);
    assert_eq!(w.hub.record(&level).holder, honest);
}

#[test]
fn a_tie_goes_to_the_earlier_commitment_even_if_revealed_later() {
    let w = World::new();
    let level = w.publish(30);
    let (early, late) = (Address::generate(&w.env), Address::generate(&w.env));
    w.commit(&early, &level, &run(0));
    w.wait(1);
    w.compete(&late, &level, &run(0));
    assert_eq!(w.hub.record(&level).holder, late);
    w.reveal(&early, &level, &run(0));
    assert_eq!(w.hub.record(&level).holder, early);
}

#[test]
fn commitments_are_required_and_binding() {
    let w = World::new();
    let level = w.publish(30);
    let player = Address::generate(&w.env);
    let reveal = |who: &Address, inputs: &[u8], salt: u8| {
        w.hub
            .try_reveal(who, &level, &w.bytes(inputs), &w.salt(salt))
            .unwrap_err()
            .unwrap()
    };
    assert_eq!(reveal(&player, &run(0), 7), Error::NoCommitment);
    w.commit(&player, &level, &run(5));
    assert_eq!(reveal(&player, &run(5), 7), Error::RevealTooSoon);
    w.wait(1);
    assert_eq!(reveal(&player, &run(0), 7), Error::CommitmentMismatch);
    assert_eq!(reveal(&player, &run(5), 8), Error::CommitmentMismatch);

    // Someone else's hash is useless: it names its player.
    let thief = Address::generate(&w.env);
    w.hub
        .commit(&thief, &level, &w.hash(&player, &level, &run(5), 7));
    w.wait(1);
    assert_eq!(reveal(&thief, &run(5), 7), Error::CommitmentMismatch);

    // And a commitment works once.
    w.reveal(&player, &level, &run(5));
    assert_eq!(reveal(&player, &run(5), 7), Error::NoCommitment);
}

#[test]
fn a_commitment_for_one_level_is_useless_on_another() {
    let w = World::new();
    let (a, b) = (w.publish(30), w.publish(30));
    let player = Address::generate(&w.env);
    w.hub.commit(&player, &b, &w.hash(&player, &a, &run(0), 7));
    w.wait(1);
    let shown = w.hub.try_reveal(&player, &b, &w.bytes(&run(0)), &w.salt(7));
    assert_eq!(shown, Err(Ok(Error::CommitmentMismatch)));
}

#[test]
fn a_new_commitment_replaces_the_old_one() {
    let w = World::new();
    let level = w.publish(30);
    let player = Address::generate(&w.env);
    w.commit(&player, &level, &run(5));
    w.wait(1);
    w.compete(&player, &level, &run(2));
    assert_eq!(w.hub.record(&level).ticks, ticks(&run(2)));
}

#[test]
fn commits_close_first_then_reveals() {
    let w = World::new();
    let level = w.publish(30);
    let info = w.hub.level_info(&level);
    assert_eq!(info.deadline - info.commit_deadline, 60);
    let (in_time, too_late) = (Address::generate(&w.env), Address::generate(&w.env));

    w.env.ledger().set_sequence_number(info.commit_deadline);
    w.commit(&in_time, &level, &run(0));
    w.commit(&too_late, &level, &run(1));
    w.wait(1);
    assert_eq!(
        w.hub.try_commit(&in_time, &level, &w.salt(0)),
        Err(Ok(Error::CommitsClosed))
    );

    w.env.ledger().set_sequence_number(info.deadline);
    assert_eq!(w.hub.try_settle(&level), Err(Ok(Error::StillOpen)));
    w.reveal(&in_time, &level, &run(0));

    w.wait(1);
    assert_eq!(
        w.hub
            .try_reveal(&too_late, &level, &w.bytes(&run(1)), &w.salt(7)),
        Err(Ok(Error::DeadlinePassed))
    );
    assert_eq!(w.hub.settle(&level), in_time);
}

#[test]
fn the_creator_cannot_compete_for_their_own_pot() {
    let w = World::new();
    let level = w.publish(30);
    assert_eq!(
        w.hub.try_commit(&w.creator, &level, &w.salt(0)),
        Err(Ok(Error::CreatorCannotCompete))
    );
}

// --- paying --------------------------------------------------------------

#[test]
fn a_pot_is_paid_once() {
    let w = World::new();
    let first = w.publish(0);
    let _second = w.publish(0);
    assert_eq!(w.hub.try_settle(&first), Err(Ok(Error::StillOpen)));
    w.wait(DURATION + 1);
    w.hub.settle(&first);
    assert_eq!(w.hub.try_settle(&first), Err(Ok(Error::AlreadySettled)));
    // The other level's pot is untouched.
    assert_eq!(w.token.balance(&w.hub.address), POT);
}

#[test]
fn unknown_levels_are_refused_everywhere() {
    let w = World::new();
    let stranger = Address::generate(&w.env);
    let unknown = Some(Error::UnknownLevel);
    assert_eq!(w.hub.try_settle(&stranger).unwrap_err().ok(), unknown);
    assert_eq!(w.hub.try_record(&stranger).unwrap_err().ok(), unknown);
    assert_eq!(w.hub.try_level_info(&stranger).unwrap_err().ok(), unknown);
    assert_eq!(
        w.hub.try_verify_record(&stranger).unwrap_err().ok(),
        unknown
    );
    let commit = w.hub.try_commit(&w.creator, &stranger, &w.salt(0));
    assert_eq!(commit.unwrap_err().ok(), unknown);
}

// --- authorization -------------------------------------------------------

#[test]
fn nobody_can_act_for_someone_else() {
    let w = World::new();
    let level = w.publish(30);
    let player = Address::generate(&w.env);
    w.commit(&player, &level, &run(0));
    w.wait(1);

    w.env.set_auths(&[]);
    let (l, r) = (w.bytes(&common::level()), w.bytes(&run(0)));
    assert!(w
        .hub
        .try_create_level(&w.creator, &l, &r, &POT, &DURATION)
        .is_err());
    assert!(w.hub.try_commit(&player, &level, &w.salt(0)).is_err());
    assert!(w.hub.try_reveal(&player, &level, &r, &w.salt(7)).is_err());
    assert!(w.hub.try_propose_engine(&w.salt(0)).is_err());
    assert!(w.hub.try_cancel_engine().is_err());

    // Settling needs no signature at all.
    w.wait(DURATION);
    assert_eq!(w.hub.settle(&level), w.creator);
}

#[test]
fn a_creator_signs_for_the_pot_and_nothing_else() {
    let w = World::new();
    let (level, inputs) = (w.bytes(&common::level()), w.bytes(&run(0)));
    let sign = |amount: i128| {
        let transfer = MockAuthInvoke {
            contract: &w.token.address,
            fn_name: "transfer",
            args: (&w.creator, &w.hub.address, amount).into_val(&w.env),
            sub_invokes: &[],
        };
        w.hub
            .mock_auths(&[MockAuth {
                address: &w.creator,
                invoke: &MockAuthInvoke {
                    contract: &w.hub.address,
                    fn_name: "create_level",
                    args: (&w.creator, &level, &inputs, POT, DURATION).into_val(&w.env),
                    sub_invokes: &[transfer],
                },
            }])
            .try_create_level(&w.creator, &level, &inputs, &POT, &DURATION)
    };
    assert!(sign(POT - 1).is_err());
    assert!(sign(POT).is_ok());
}
