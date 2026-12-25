use proptest::prelude::*;

use crate::price::{bounds, split, Split};

const CASES: &str = include_str!("../../../testdata/middle.csv");

/// The web page is tested against the same table, so both sides agree to the last unit.
#[test]
fn matches_the_shared_table() {
    let rows = CASES.lines().skip(1);
    assert_eq!(rows.clone().count(), 10);
    for row in rows {
        let cells: std::vec::Vec<&str> = row.split(',').collect();
        let number = |i: usize| cells[i].parse::<i128>().unwrap();
        let expected = Split {
            home_worth: number(6),
            amount: number(7),
        };
        let actual = split(
            number(1),
            number(2),
            number(3),
            number(4) as u32,
            number(5) as u32,
        );
        assert_eq!(actual, Some(expected), "{}", cells[0]);
    }
}

#[test]
fn refuses_numbers_that_do_not_fit() {
    assert_eq!(split(1, i128::MAX, 2, 0, 100), None);
    assert_eq!(split(i128::MAX, 1, 1, 0, 100), None);
    assert_eq!(split(1, 1, 1, 39, 100), None);
}

const RATE: i128 = 100_000_000_000_000;

proptest! {
    #[test]
    fn both_sides_carry_the_same(
        token_price in 1i128..10_000_000_000_000_000,
        home_price in 1i128..10_000_000_000_000_000,
        rate in 1i128..(100 * RATE),
        limit_bps in 1u32..=5_000,
    ) {
        let Split { home_worth, amount } = split(token_price, home_price, rate, 14, limit_bps).unwrap();
        let (least, most) = bounds(token_price, limit_bps).unwrap();
        prop_assert!(least <= amount && amount <= most);
        prop_assert!(amount >= 0);

        if least < amount && amount < most {
            let client = amount - token_price;
            let payee = home_worth - amount;
            prop_assert!((payee - client).abs() <= 1);
        }
    }

    #[test]
    fn a_better_rate_for_the_payee_never_lowers_the_payment(
        token_price in 1i128..1_000_000_000_000,
        home_price in 1i128..1_000_000_000_000,
        rate in 1i128..RATE,
        rise in 0i128..RATE,
        limit_bps in 1u32..=5_000,
    ) {
        let before = split(token_price, home_price, rate, 14, limit_bps).unwrap();
        let after = split(token_price, home_price, rate + rise, 14, limit_bps).unwrap();
        prop_assert!(after.amount >= before.amount);
    }
}
