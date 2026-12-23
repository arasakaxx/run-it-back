//! One event for every change of state.

use soroban_sdk::{contractevent, Address, BytesN};

#[contractevent]
pub struct LevelCreated {
    #[topic]
    pub level: Address,
    #[topic]
    pub creator: Address,
    pub id: u32,
    pub pot: i128,
    pub deadline: u32,
    pub ticks: u32,
}

#[contractevent]
pub struct RunCommitted {
    #[topic]
    pub level: Address,
    #[topic]
    pub player: Address,
    pub commitment: BytesN<32>,
}

#[contractevent]
pub struct RecordSet {
    #[topic]
    pub level: Address,
    #[topic]
    pub player: Address,
    pub ticks: u32,
    pub previous_holder: Address,
    pub previous_ticks: u32,
}

#[contractevent]
pub struct LevelSettled {
    #[topic]
    pub level: Address,
    #[topic]
    pub winner: Address,
    pub pot: i128,
    /// True if nobody beat the creator.
    pub refunded: bool,
}

#[contractevent]
pub struct EngineProposed {
    #[topic]
    pub wasm_hash: BytesN<32>,
    pub activate_after: u32,
}

#[contractevent]
pub struct EngineCancelled {
    #[topic]
    pub wasm_hash: BytesN<32>,
}

#[contractevent]
pub struct EngineActivated {
    #[topic]
    pub wasm_hash: BytesN<32>,
    /// Open records replayed on the new engine before it was accepted.
    pub levels_checked: u32,
}
