//! A hub on a test ledger, running the real engine Wasm files from artifacts/.
#![allow(dead_code)]

use run_it_back_engine as engine;
use run_it_back_hub::{Error, Hub, HubClient, COMMIT_DOMAIN};
use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    xdr::ToXdr,
    Address, Bytes, BytesN, Env,
};

pub const HUB: &[u8] = include_bytes!("../../../../artifacts/hub.wasm");
pub const ENGINE_V1: &[u8] = include_bytes!("../../../../artifacts/level_v1.wasm");
pub const ENGINE_V2: &[u8] = include_bytes!("../../../../artifacts/level_v2.wasm");
pub const ENGINE_BAD: &[u8] = include_bytes!("../../../../artifacts/level_bad_physics.wasm");

pub const XLM: i128 = 10_000_000;
pub const POT: i128 = 1_000 * XLM;
pub const DURATION: u32 = 400;
pub const TIMELOCK: u32 = 100;
pub const MAX_OPEN: u32 = 4;
pub const MAX_TICKS: u32 = 3_600;

pub const RIGHT: u8 = 2;
pub const JUMP: u8 = 4;

pub struct World {
    pub env: Env,
    pub hub: HubClient<'static>,
    pub token: TokenClient<'static>,
    pub admin: Address,
    pub creator: Address,
}

impl World {
    pub fn new() -> Self {
        Self::with_limits(MAX_OPEN, MAX_TICKS)
    }

    pub fn with_limits(max_open: u32, max_ticks: u32) -> Self {
        Self::with(max_open, max_ticks, |env, args| env.register(Hub, args))
    }

    /// The hub as Wasm too, for measuring cost.
    pub fn metered(max_open: u32, max_ticks: u32) -> Self {
        Self::with(max_open, max_ticks, |env, args| env.register(HUB, args))
    }

    fn with(
        max_open: u32,
        max_ticks: u32,
        register: impl Fn(&Env, (Address, Address, BytesN<32>, u32, u32, u32)) -> Address,
    ) -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_sequence_number(1_000);
        let admin = Address::generate(&env);
        let creator = Address::generate(&env);
        let asset = env.register_stellar_asset_contract_v2(admin.clone());
        StellarAssetClient::new(&env, &asset.address()).mint(&creator, &(1_000_000 * XLM));
        let v1 = env.deployer().upload_contract_wasm(ENGINE_V1);
        let args = (
            admin.clone(),
            asset.address(),
            v1,
            TIMELOCK,
            max_open,
            max_ticks,
        );
        let hub = register(&env, args);
        World {
            hub: HubClient::new(&env, &hub),
            token: TokenClient::new(&env, &asset.address()),
            env,
            admin,
            creator,
        }
    }

    pub fn bytes(&self, raw: &[u8]) -> Bytes {
        Bytes::from_slice(&self.env, raw)
    }

    /// Publish the standard level; the creator idles for `slack` ticks first.
    pub fn publish(&self, slack: usize) -> Address {
        self.hub.create_level(
            &self.creator,
            &self.bytes(&level()),
            &self.bytes(&run(slack)),
            &POT,
            &DURATION,
        )
    }

    pub fn salt(&self, n: u8) -> BytesN<32> {
        BytesN::from_array(&self.env, &[n; 32])
    }

    /// Publish the standard level with exactly this pot.
    pub fn publish_for(&self, pot: i128, slack: usize) -> Result<Address, Error> {
        self.hub
            .try_create_level(
                &self.creator,
                &self.bytes(&level()),
                &self.bytes(&run(slack)),
                &pot,
                &DURATION,
            )
            .map(|created| created.unwrap())
            .map_err(|error| error.unwrap())
    }

    /// The commitment as a client computes it.
    pub fn hash(&self, player: &Address, level: &Address, inputs: &[u8], salt: u8) -> BytesN<32> {
        let mut message = Bytes::from_array(&self.env, COMMIT_DOMAIN);
        message.append(&player.to_xdr(&self.env));
        message.append(&level.to_xdr(&self.env));
        message.append(self.salt(salt).as_ref());
        message.append(&self.bytes(inputs));
        self.env.crypto().sha256(&message).to_bytes()
    }

    pub fn commit(&self, player: &Address, level: &Address, inputs: &[u8]) {
        self.hub
            .commit(player, level, &self.hash(player, level, inputs, 7));
    }

    pub fn reveal(&self, player: &Address, level: &Address, inputs: &[u8]) {
        self.hub
            .reveal(player, level, &self.bytes(inputs), &self.salt(7));
    }

    pub fn wait(&self, ledgers: u32) {
        let now = self.env.ledger().sequence();
        self.env.ledger().set_sequence_number(now + ledgers);
    }

    /// Commit, wait a ledger, reveal.
    pub fn compete(&self, player: &Address, level: &Address, inputs: &[u8]) {
        self.commit(player, level, inputs);
        self.wait(1);
        self.reveal(player, level, inputs);
    }

    pub fn upload(&self, wasm: &[u8]) -> BytesN<32> {
        self.env.deployer().upload_contract_wasm(wasm)
    }

    /// Propose an engine and wait out the timelock.
    pub fn propose(&self, wasm: &[u8]) -> BytesN<32> {
        let hash = self.upload(wasm);
        self.hub.propose_engine(&hash);
        self.wait(TIMELOCK + 1);
        hash
    }
}

/// Twenty tiles of floor with a spike pit that has to be jumped.
pub fn level() -> Vec<u8> {
    level_from(&[
        "....................",
        "....................",
        "....................",
        "....................",
        "S.......^^.........G",
        "####################",
    ])
}

pub fn level_from(rows: &[&str]) -> Vec<u8> {
    let mut bytes = vec![1, rows[0].len() as u8, rows.len() as u8, 0, 0];
    for row in rows {
        bytes.extend(
            row.bytes()
                .map(|c| b".#^GS-o*".iter().position(|&t| t == c).unwrap() as u8),
        );
    }
    bytes
}

/// A run that clears `level()`, starting with `slack` idle ticks.
pub fn run(slack: usize) -> Vec<u8> {
    let mut masks = vec![0; slack];
    masks.extend([RIGHT; 45]);
    masks.extend([RIGHT | JUMP; 20]);
    masks.extend([RIGHT; 80]);
    let mut inputs: Vec<u8> = masks; // one byte per tick is a valid log
    inputs.truncate(3_600);
    let outcome = engine::replay(&level(), &inputs).unwrap();
    assert!(outcome.cleared, "test run must clear: {outcome:?}");
    inputs
}

pub fn ticks(inputs: &[u8]) -> u32 {
    engine::replay(&level(), inputs).unwrap().ticks
}
