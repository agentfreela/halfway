use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec, Address, Env, String, Symbol, Vec,
};

use crate::{
    feed::{Asset, PriceData},
    Draft, Halfway, HalfwayClient,
};

pub const UNIT: i128 = 10_000_000;
pub const NOW: u64 = 1_798_200_000;
pub const DAY: u64 = 86_400;

/// 20 pesos to the dollar.
pub const TWENTY: i128 = 5_000_000_000_000;

#[contract]
pub struct TestFeed;

#[contractimpl]
impl TestFeed {
    pub fn set(env: Env, prices: Vec<PriceData>) {
        env.storage()
            .instance()
            .set(&symbol_short!("prices"), &prices);
    }

    pub fn decimals(_env: Env) -> u32 {
        14
    }

    pub fn prices(env: Env, asset: Asset, _records: u32) -> Option<Vec<PriceData>> {
        if asset != Asset::Other(Symbol::new(&env, "MXN")) {
            return None;
        }
        env.storage().instance().get(&symbol_short!("prices"))
    }
}

pub struct World {
    pub env: Env,
    pub halfway: HalfwayClient<'static>,
    pub feed: TestFeedClient<'static>,
    pub token: TokenClient<'static>,
    pub workshop: Address,
    pub shop: Address,
}

impl World {
    pub fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(NOW);

        let issuer = Address::generate(&env);
        let asset = env.register_stellar_asset_contract_v2(issuer);
        let feed = env.register(TestFeed, ());
        let halfway = env.register(Halfway, (asset.address(), feed.clone()));
        let world = World {
            halfway: HalfwayClient::new(&env, &halfway),
            feed: TestFeedClient::new(&env, &feed),
            token: TokenClient::new(&env, &asset.address()),
            workshop: Address::generate(&env),
            shop: Address::generate(&env),
            env,
        };
        StellarAssetClient::new(&world.env, &world.token.address)
            .mint(&world.shop, &(5_000 * UNIT));
        world.publish(TWENTY);
        world
    }

    /// Fills the last hour of the feed with one rate.
    pub fn publish(&self, rate: i128) {
        let now = self.env.ledger().timestamp();
        let mut prices = vec![&self.env];
        for i in 0..12 {
            prices.push_back(PriceData {
                price: rate,
                timestamp: now - i * 300,
            });
        }
        self.feed.set(&prices);
    }

    /// 1,000 dollars or 20,000 pesos, at most 10% away, due in 30 days.
    pub fn draft(&self) -> Draft {
        Draft {
            payee: self.workshop.clone(),
            payer: None,
            token_price: 1_000 * UNIT,
            home: Symbol::new(&self.env, "MXN"),
            home_price: 20_000 * UNIT,
            limit_bps: 1_000,
            due: NOW + 30 * DAY,
            note: String::from_str(&self.env, "40 stoneware mugs"),
        }
    }

    pub fn live_until(&self) -> u32 {
        self.env.ledger().sequence() + 700_000
    }

    pub fn accepted(&self) -> u64 {
        let id = self.halfway.create(&self.draft());
        self.halfway.accept(&id, &self.shop, &self.live_until());
        id
    }

    pub fn wait(&self, seconds: u64) {
        let now = self.env.ledger().timestamp();
        self.env.ledger().set_timestamp(now + seconds);
    }
}
