//! The arithmetic of an invoice with two prices. No storage, no clock, no feed.

pub const BPS: i128 = 10_000;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Split {
    /// What the home price is worth in the token today.
    pub home_worth: i128,
    /// What the client pays.
    pub amount: i128,
}

/// The most and the least a client can be charged for `token_price`.
pub fn bounds(token_price: i128, limit_bps: u32) -> Option<(i128, i128)> {
    let slack = token_price.checked_mul(limit_bps.into())? / BPS;
    Some((
        token_price.checked_sub(slack)?,
        token_price.checked_add(slack)?,
    ))
}

/// Halfway between the token price and what the home price is worth, held inside the limit.
pub fn split(
    token_price: i128,
    home_price: i128,
    rate: i128,
    rate_decimals: u32,
    limit_bps: u32,
) -> Option<Split> {
    let unit = 10i128.checked_pow(rate_decimals)?;
    let home_worth = home_price.checked_mul(rate)? / unit;
    let middle = token_price.checked_add(home_worth)? / 2;
    let (least, most) = bounds(token_price, limit_bps)?;
    Some(Split {
        home_worth,
        amount: middle.clamp(least, most),
    })
}
