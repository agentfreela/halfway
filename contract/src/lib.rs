//! Halfway, an invoice with two prices.
//!
//! A workshop thinks in pesos and its client thinks in dollars. They agree on both
//! numbers, and by payday the exchange rate has moved, so only one of them can still be
//! right. Halfway reads the rate when the invoice is paid and charges the middle.
//!
//! The contract has no owner, no fee and no upgrade. It never holds anybody's money. The
//! client's signature lets it move one payment, up to a ceiling, to one address.

#![no_std]

#[cfg(test)]
extern crate std;

pub mod feed;
mod price;
#[cfg(test)]
mod tests;

use feed::Rate;
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient,
    Address, Env, String, Symbol,
};

pub const MAX_LIMIT_BPS: u32 = 5_000;
pub const MAX_TERM: u64 = 150 * 24 * 60 * 60;
pub const MAX_NOTE: u32 = 80;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Error {
    /// There is no invoice with this number.
    NotFound = 1,
    /// Both prices must be above zero.
    BadPrice = 2,
    /// The limit must be between 0.01% and 50%.
    BadLimit = 3,
    /// The due date is more than 150 days away.
    DueTooFar = 4,
    /// The note is longer than 80 bytes.
    NoteTooLong = 5,
    /// The feed has no rate for this currency.
    UnknownCurrency = 6,
    /// The feed has not published enough rates in the last hour.
    StaleRate = 7,
    /// The numbers are too large to multiply.
    TooLarge = 8,
    /// The invoice was already accepted, paid or cancelled.
    NotOpen = 9,
    /// The invoice is not waiting for a payment.
    NotAccepted = 10,
    /// The invoice names another client.
    NotForYou = 11,
    /// Payee and client are the same account.
    SameAccount = 12,
}

/// What the payee writes on an invoice.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Draft {
    pub payee: Address,
    /// The client, or nobody for "whoever I send this to".
    pub payer: Option<Address>,
    /// The number the client has in mind, in the token.
    pub token_price: i128,
    /// The currency the payee thinks in, as the feed names it, such as MXN.
    pub home: Symbol,
    /// The number the payee has in mind, in that currency and with 7 decimals.
    pub home_price: i128,
    /// How far the payment may move away from `token_price`, in hundredths of a percent.
    pub limit_bps: u32,
    /// From this time on anybody can trigger the payment. Before it, only the client.
    pub due: u64,
    /// A short public reference.
    pub note: String,
}

/// What an invoice costs at one moment, and how the contract got there.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Quote {
    /// What the client pays, in the token.
    pub amount: i128,
    /// What the payee's own price is worth in the token.
    pub home_worth: i128,
    /// Token units per unit of the home currency, with `rate_decimals` decimals.
    pub rate: i128,
    pub rate_decimals: u32,
    pub at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Accepted,
    /// Paid at this quote.
    Paid(Quote),
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Invoice {
    pub payee: Address,
    pub payer: Option<Address>,
    pub token_price: i128,
    pub home: Symbol,
    pub home_price: i128,
    pub limit_bps: u32,
    pub due: u64,
    pub note: String,
    pub status: Status,
}

/// The ceilings of every invoice a client accepted and has not paid yet.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Commitment {
    pub total: i128,
    pub live_until: u32,
}

#[contracttype]
enum Key {
    Token,
    Feed,
    Count,
    Invoice(u64),
    Commitment(Address),
}

#[contractevent]
pub struct Created {
    #[topic]
    pub id: u64,
    #[topic]
    pub payee: Address,
}

#[contractevent]
pub struct Accepted {
    #[topic]
    pub id: u64,
    #[topic]
    pub payer: Address,
    pub ceiling: i128,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub id: u64,
    pub amount: i128,
    pub home_worth: i128,
    pub rate: i128,
}

#[contractevent]
pub struct Cancelled {
    #[topic]
    pub id: u64,
}

#[contract]
pub struct Halfway;

#[contractimpl]
impl Halfway {
    /// `token` must be worth one unit of the currency `feed` quotes in, as USDC is for a
    /// dollar feed. Neither can be changed later.
    pub fn __constructor(env: Env, token: Address, feed: Address) {
        let store = env.storage().instance();
        store.set(&Key::Token, &token);
        store.set(&Key::Feed, &feed);
        store.set(&Key::Count, &0u64);
    }

    /// Writes an invoice and returns its number. Signed by the payee.
    pub fn create(env: Env, draft: Draft) -> Result<u64, Error> {
        draft.payee.require_auth();
        if draft.token_price <= 0 || draft.home_price <= 0 {
            return Err(Error::BadPrice);
        }
        if draft.limit_bps == 0 || draft.limit_bps > MAX_LIMIT_BPS {
            return Err(Error::BadLimit);
        }
        if draft.due > env.ledger().timestamp() + MAX_TERM {
            return Err(Error::DueTooFar);
        }
        if draft.note.len() > MAX_NOTE {
            return Err(Error::NoteTooLong);
        }
        if draft.payer.as_ref() == Some(&draft.payee) {
            return Err(Error::SameAccount);
        }

        let invoice = Invoice {
            payee: draft.payee,
            payer: draft.payer,
            token_price: draft.token_price,
            home: draft.home,
            home_price: draft.home_price,
            limit_bps: draft.limit_bps,
            due: draft.due,
            note: draft.note,
            status: Status::Open,
        };
        price_now(&env, &invoice)?;

        let id = Self::count(env.clone()) + 1;
        env.storage().instance().set(&Key::Count, &id);
        let ttl = env.storage().max_ttl();
        env.storage().instance().extend_ttl(ttl, ttl);
        save(&env, id, &invoice);
        Created {
            id,
            payee: invoice.payee,
        }
        .publish(&env);
        Ok(id)
    }

    /// Agrees to an invoice. Signed by the client, once.
    ///
    /// The same signature lets this contract move the payment later, up to the ceiling.
    /// The money stays in the client's account until then. `live_until` is the ledger at
    /// which that permission ends.
    pub fn accept(env: Env, id: u64, payer: Address, live_until: u32) -> Result<(), Error> {
        payer.require_auth();
        let mut invoice = Self::invoice(env.clone(), id)?;
        if invoice.status != Status::Open {
            return Err(Error::NotOpen);
        }
        if payer == invoice.payee {
            return Err(Error::SameAccount);
        }
        if invoice.payer.as_ref().is_some_and(|named| *named != payer) {
            return Err(Error::NotForYou);
        }

        let ceiling = ceiling(&invoice)?;
        let owed = Self::commitment(env.clone(), payer.clone());
        let owed = Commitment {
            total: owed.total.checked_add(ceiling).ok_or(Error::TooLarge)?,
            live_until: owed.live_until.max(live_until),
        };
        token(&env).approve(
            &payer,
            &env.current_contract_address(),
            &owed.total,
            &owed.live_until,
        );
        commit(&env, &payer, &owed);

        invoice.payer = Some(payer.clone());
        invoice.status = Status::Accepted;
        save(&env, id, &invoice);
        Accepted { id, payer, ceiling }.publish(&env);
        Ok(())
    }

    /// The rate the contract would use for a currency right now.
    pub fn rate(env: Env, home: Symbol) -> Result<Rate, Error> {
        feed::read(&env, &Self::feed(env.clone()), &home)
    }

    /// What the invoice would cost right now.
    pub fn quote(env: Env, id: u64) -> Result<Quote, Error> {
        price_now(&env, &Self::invoice(env.clone(), id)?)
    }

    /// Reads the rate and moves the middle from the client to the payee.
    ///
    /// Once the invoice is due anybody can call this, so neither side can sit and wait
    /// for a better rate. Before that it takes the client's signature.
    pub fn pay(env: Env, id: u64) -> Result<Quote, Error> {
        let mut invoice = Self::invoice(env.clone(), id)?;
        let payer = match (&invoice.status, &invoice.payer) {
            (Status::Accepted, Some(payer)) => payer.clone(),
            _ => return Err(Error::NotAccepted),
        };
        if env.ledger().timestamp() < invoice.due {
            payer.require_auth();
        }

        let quote = price_now(&env, &invoice)?;
        release(&env, &payer, ceiling(&invoice)?);
        invoice.status = Status::Paid(quote.clone());
        save(&env, id, &invoice);

        token(&env).transfer_from(
            &env.current_contract_address(),
            &payer,
            &invoice.payee,
            &quote.amount,
        );
        Paid {
            id,
            amount: quote.amount,
            home_worth: quote.home_worth,
            rate: quote.rate,
        }
        .publish(&env);
        Ok(quote)
    }

    /// Drops an unpaid invoice. Signed by the payee.
    pub fn cancel(env: Env, id: u64) -> Result<(), Error> {
        let mut invoice = Self::invoice(env.clone(), id)?;
        invoice.payee.require_auth();
        match (&invoice.status, &invoice.payer) {
            (Status::Open, _) => {}
            (Status::Accepted, Some(payer)) => release(&env, payer, ceiling(&invoice)?),
            _ => return Err(Error::NotOpen),
        }
        invoice.status = Status::Cancelled;
        save(&env, id, &invoice);
        Cancelled { id }.publish(&env);
        Ok(())
    }

    pub fn invoice(env: Env, id: u64) -> Result<Invoice, Error> {
        env.storage()
            .persistent()
            .get(&Key::Invoice(id))
            .ok_or(Error::NotFound)
    }

    /// How many invoices exist. They are numbered from 1.
    pub fn count(env: Env) -> u64 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    /// The most this contract could still move out of a client's account.
    pub fn commitment(env: Env, payer: Address) -> Commitment {
        env.storage()
            .persistent()
            .get(&Key::Commitment(payer))
            .unwrap_or(Commitment {
                total: 0,
                live_until: 0,
            })
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&Key::Token).unwrap()
    }

    pub fn feed(env: Env) -> Address {
        env.storage().instance().get(&Key::Feed).unwrap()
    }
}

fn token(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &Halfway::token(env.clone()))
}

fn ceiling(invoice: &Invoice) -> Result<i128, Error> {
    let (_, most) = price::bounds(invoice.token_price, invoice.limit_bps).ok_or(Error::TooLarge)?;
    Ok(most)
}

fn price_now(env: &Env, invoice: &Invoice) -> Result<Quote, Error> {
    let rate = feed::read(env, &Halfway::feed(env.clone()), &invoice.home)?;
    let split = price::split(
        invoice.token_price,
        invoice.home_price,
        rate.value,
        rate.decimals,
        invoice.limit_bps,
    )
    .ok_or(Error::TooLarge)?;
    Ok(Quote {
        amount: split.amount,
        home_worth: split.home_worth,
        rate: rate.value,
        rate_decimals: rate.decimals,
        at: env.ledger().timestamp(),
    })
}

fn save(env: &Env, id: u64, invoice: &Invoice) {
    let (store, key, ttl) = (
        env.storage().persistent(),
        Key::Invoice(id),
        env.storage().max_ttl(),
    );
    store.set(&key, invoice);
    store.extend_ttl(&key, ttl, ttl);
}

fn commit(env: &Env, payer: &Address, owed: &Commitment) {
    let (store, ttl) = (env.storage().persistent(), env.storage().max_ttl());
    let key = Key::Commitment(payer.clone());
    store.set(&key, owed);
    store.extend_ttl(&key, ttl, ttl);
}

fn release(env: &Env, payer: &Address, ceiling: i128) {
    let mut owed = Halfway::commitment(env.clone(), payer.clone());
    owed.total -= ceiling;
    commit(env, payer, &owed);
}
