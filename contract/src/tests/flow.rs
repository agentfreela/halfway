use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, AuthorizedInvocation, MockAuth, MockAuthInvoke},
    vec, Address, IntoVal, String, Symbol,
};

use super::setup::{World, DAY, NOW, TWENTY, UNIT};
use crate::{feed::PriceData, Commitment, Error, Status, MAX_NOTE, MAX_TERM};

#[test]
fn charges_the_middle_when_the_peso_falls() {
    let world = World::new();
    let id = world.accepted();
    world.wait(30 * DAY);
    world.publish(TWENTY * 9 / 10);

    let receipt = world.halfway.pay(&id);

    assert_eq!(receipt.home_worth, 900 * UNIT);
    assert_eq!(receipt.amount, 950 * UNIT);
    assert_eq!(world.token.balance(&world.workshop), 950 * UNIT);
    assert_eq!(world.token.balance(&world.shop), 4_050 * UNIT);
    assert_eq!(world.halfway.invoice(&id).status, Status::Paid(receipt));
}

#[test]
fn charges_the_middle_when_the_peso_rises() {
    let world = World::new();
    let id = world.accepted();
    world.wait(30 * DAY);
    world.publish(TWENTY * 11 / 10);
    assert_eq!(world.halfway.pay(&id).amount, 1_050 * UNIT);
}

#[test]
fn never_leaves_the_limit_even_if_the_feed_is_wrong() {
    let world = World::new();
    let (first, second) = (world.accepted(), world.accepted());
    world.wait(30 * DAY);
    world.publish(TWENTY * 1_000);
    assert_eq!(world.halfway.pay(&first).amount, 1_100 * UNIT);
    world.publish(1);
    assert_eq!(world.halfway.pay(&second).amount, 900 * UNIT);
}

#[test]
fn one_odd_reading_is_averaged_out() {
    let world = World::new();
    let id = world.accepted();
    world.wait(30 * DAY);
    let now = world.env.ledger().timestamp();
    let mut prices = vec![
        &world.env,
        PriceData {
            price: TWENTY * 2,
            timestamp: now,
        },
    ];
    for i in 1..10 {
        prices.push_back(PriceData {
            price: TWENTY,
            timestamp: now - i * 300,
        });
    }
    world.feed.set(&prices);
    assert_eq!(world.halfway.quote(&id).home_worth, 1_100 * UNIT);
}

#[test]
fn shows_the_rate_it_would_use() {
    let world = World::new();
    let (peso, unknown) = (
        Symbol::new(&world.env, "MXN"),
        Symbol::new(&world.env, "XXX"),
    );
    assert_eq!(world.halfway.rate(&peso).value, TWENTY);
    assert_eq!(world.halfway.quote(&world.accepted()).rate, TWENTY);
    assert_eq!(
        world.halfway.try_rate(&unknown),
        Err(Ok(Error::UnknownCurrency))
    );
}

#[test]
fn a_quiet_feed_stops_the_payment() {
    let world = World::new();
    let id = world.accepted();
    world.wait(30 * DAY);
    assert_eq!(world.halfway.try_pay(&id), Err(Ok(Error::StaleRate)));

    let now = world.env.ledger().timestamp();
    let two = PriceData {
        price: TWENTY,
        timestamp: now,
    };
    world.feed.set(&vec![&world.env, two.clone(), two]);
    assert_eq!(world.halfway.try_pay(&id), Err(Ok(Error::StaleRate)));

    world.publish(TWENTY);
    assert_eq!(world.halfway.pay(&id).amount, 1_000 * UNIT);
}

#[test]
fn accepting_takes_one_signature_with_the_ceiling_in_it() {
    let world = World::new();
    let id = world.halfway.create(&world.draft());
    let live_until = world.live_until();
    world.halfway.accept(&id, &world.shop, &live_until);

    let approve = AuthorizedInvocation {
        function: AuthorizedFunction::Contract((
            world.token.address.clone(),
            Symbol::new(&world.env, "approve"),
            (
                &world.shop,
                &world.halfway.address,
                1_100 * UNIT,
                live_until,
            )
                .into_val(&world.env),
        )),
        sub_invocations: std::vec![],
    };
    let accept = AuthorizedInvocation {
        function: AuthorizedFunction::Contract((
            world.halfway.address.clone(),
            Symbol::new(&world.env, "accept"),
            (id, &world.shop, live_until).into_val(&world.env),
        )),
        sub_invocations: std::vec![approve],
    };
    assert_eq!(world.env.auths(), std::vec![(world.shop.clone(), accept)]);
    assert_eq!(world.token.balance(&world.shop), 5_000 * UNIT);
}

#[test]
fn before_the_due_date_only_the_client_can_pay() {
    let world = World::new();
    let id = world.accepted();
    world.env.set_auths(&[]);
    assert!(world.halfway.try_pay(&id).is_err());

    world.env.mock_auths(&[MockAuth {
        address: &world.shop,
        invoke: &MockAuthInvoke {
            contract: &world.halfway.address,
            fn_name: "pay",
            args: (id,).into_val(&world.env),
            sub_invokes: &[],
        },
    }]);
    assert_eq!(world.halfway.pay(&id).amount, 1_000 * UNIT);
}

#[test]
fn from_the_due_date_anybody_can_trigger_it() {
    let world = World::new();
    let id = world.accepted();
    world.wait(30 * DAY);
    world.publish(TWENTY);
    world.env.set_auths(&[]);
    world.halfway.pay(&id);
    assert_eq!(world.token.balance(&world.workshop), 1_000 * UNIT);
}

#[test]
fn pays_only_once() {
    let world = World::new();
    let id = world.accepted();
    world.halfway.pay(&id);
    assert_eq!(world.halfway.try_pay(&id), Err(Ok(Error::NotAccepted)));
    assert_eq!(world.halfway.try_cancel(&id), Err(Ok(Error::NotOpen)));
}

#[test]
fn nothing_moves_before_the_client_accepts() {
    let world = World::new();
    let id = world.halfway.create(&world.draft());
    assert_eq!(world.halfway.try_pay(&id), Err(Ok(Error::NotAccepted)));
    assert_eq!(world.halfway.try_pay(&99), Err(Ok(Error::NotFound)));
}

#[test]
fn permissions_add_up_and_come_down() {
    let world = World::new();
    let owed = || world.halfway.commitment(&world.shop).total;
    let allowed = || world.token.allowance(&world.shop, &world.halfway.address);

    let (first, second) = (world.accepted(), world.accepted());
    assert_eq!((owed(), allowed()), (2_200 * UNIT, 2_200 * UNIT));

    world.halfway.pay(&first);
    assert_eq!((owed(), allowed()), (1_100 * UNIT, 1_200 * UNIT));

    world.halfway.cancel(&second);
    assert_eq!(owed(), 0);

    world.accepted();
    assert_eq!((owed(), allowed()), (1_100 * UNIT, 1_100 * UNIT));
}

#[test]
fn a_later_invoice_never_shortens_an_earlier_permission() {
    let world = World::new();
    world.accepted();
    let id = world.halfway.create(&world.draft());
    let sooner = world.env.ledger().sequence() + 10;
    world.halfway.accept(&id, &world.shop, &sooner);
    let expected = Commitment {
        total: 2_200 * UNIT,
        live_until: world.live_until(),
    };
    assert_eq!(world.halfway.commitment(&world.shop), expected);
}

#[test]
fn a_failed_payment_leaves_the_invoice_waiting() {
    let world = World::new();
    let id = world.accepted();
    world
        .token
        .transfer(&world.shop, &world.workshop, &(4_500 * UNIT));
    assert!(world.halfway.try_pay(&id).is_err());
    assert_eq!(world.halfway.invoice(&id).status, Status::Accepted);
    assert_eq!(world.halfway.commitment(&world.shop).total, 1_100 * UNIT);

    world
        .token
        .transfer(&world.workshop, &world.shop, &(4_500 * UNIT));
    world.halfway.pay(&id);
    assert_eq!(world.token.balance(&world.workshop), 1_000 * UNIT);
}

#[test]
fn the_client_can_take_the_permission_back() {
    let world = World::new();
    let id = world.accepted();
    world
        .token
        .approve(&world.shop, &world.halfway.address, &0, &0);
    assert!(world.halfway.try_pay(&id).is_err());
    assert_eq!(world.token.balance(&world.shop), 5_000 * UNIT);
}

#[test]
fn a_named_client_is_the_only_one_who_can_accept() {
    let world = World::new();
    let mut draft = world.draft();
    draft.payer = Some(world.shop.clone());
    let id = world.halfway.create(&draft);
    let stranger = Address::generate(&world.env);
    let live_until = world.live_until();

    let refused = world.halfway.try_accept(&id, &stranger, &live_until);
    assert_eq!(refused, Err(Ok(Error::NotForYou)));
    world.halfway.accept(&id, &world.shop, &live_until);

    let again = world.halfway.try_accept(&id, &world.shop, &live_until);
    assert_eq!(again, Err(Ok(Error::NotOpen)));
}

#[test]
fn a_cancelled_invoice_cannot_be_accepted_or_paid() {
    let world = World::new();
    let id = world.halfway.create(&world.draft());
    world.halfway.cancel(&id);
    let late = world
        .halfway
        .try_accept(&id, &world.shop, &world.live_until());
    assert_eq!(late, Err(Ok(Error::NotOpen)));
    assert_eq!(world.halfway.try_pay(&id), Err(Ok(Error::NotAccepted)));
}

#[test]
fn only_the_payee_can_create_and_cancel() {
    let world = World::new();
    let id = world.halfway.create(&world.draft());
    world.env.set_auths(&[]);
    assert!(world.halfway.try_create(&world.draft()).is_err());
    assert!(world.halfway.try_cancel(&id).is_err());
    assert_eq!(world.halfway.count(), 1);
}

#[test]
fn refuses_drafts_that_could_never_be_paid() {
    let world = World::new();
    let refuse = |change: &dyn Fn(&mut crate::Draft)| {
        let mut draft = world.draft();
        change(&mut draft);
        world.halfway.try_create(&draft).unwrap_err().unwrap()
    };
    assert_eq!(refuse(&|d| d.token_price = 0), Error::BadPrice);
    assert_eq!(refuse(&|d| d.home_price = -1), Error::BadPrice);
    assert_eq!(refuse(&|d| d.limit_bps = 0), Error::BadLimit);
    assert_eq!(refuse(&|d| d.limit_bps = 5_001), Error::BadLimit);
    assert_eq!(refuse(&|d| d.due = NOW + MAX_TERM + 1), Error::DueTooFar);
    assert_eq!(
        refuse(&|d| d.payer = Some(d.payee.clone())),
        Error::SameAccount
    );
    assert_eq!(
        refuse(&|d| d.home = Symbol::new(&world.env, "ZZZ")),
        Error::UnknownCurrency
    );
    assert_eq!(refuse(&|d| d.token_price = i128::MAX), Error::TooLarge);
    let long = [b'x'; MAX_NOTE as usize + 1];
    assert_eq!(
        refuse(&|d| d.note = String::from_bytes(&world.env, &long)),
        Error::NoteTooLong
    );
}
