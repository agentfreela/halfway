//! Reads an exchange rate from a SEP-40 price feed such as Reflector.

use soroban_sdk::{contractclient, contracttype, Address, Env, Symbol, Vec};

use crate::Error;

const WINDOW: u64 = 60 * 60;
const RECORDS: u32 = 12;
const FEWEST_READINGS: u32 = 3;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

/// The two SEP-40 functions Halfway needs.
#[contractclient(name = "FeedClient")]
pub trait Feed {
    fn decimals(env: Env) -> u32;
    fn prices(env: Env, asset: Asset, records: u32) -> Option<Vec<PriceData>>;
}

/// Token units for one unit of a currency.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Rate {
    pub value: i128,
    pub decimals: u32,
}

/// The average of the last hour, so one odd reading cannot set the price alone.
///
/// Fails when the feed does not know the currency, and when it has gone quiet.
pub fn read(env: &Env, feed: &Address, currency: &Symbol) -> Result<Rate, Error> {
    let feed = FeedClient::new(env, feed);
    let readings = feed
        .prices(&Asset::Other(currency.clone()), &RECORDS)
        .ok_or(Error::UnknownCurrency)?;

    let oldest = env.ledger().timestamp().saturating_sub(WINDOW);
    let (mut sum, mut count) = (0i128, 0u32);
    for reading in readings.iter() {
        if reading.timestamp >= oldest && reading.price > 0 {
            sum = sum.checked_add(reading.price).ok_or(Error::TooLarge)?;
            count += 1;
        }
    }
    if count < FEWEST_READINGS {
        return Err(Error::StaleRate);
    }
    Ok(Rate {
        value: sum / i128::from(count),
        decimals: feed.decimals(),
    })
}
