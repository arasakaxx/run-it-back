//! Raw Wasm exports of the engine, used by `engine.mjs` in browsers and Node.
//!
//! The caller writes bytes into the buffers returned by `level_buffer` and
//! `input_buffer`, calls a function, and reads results from linear memory.
//! One instance plays one level at a time; `engine.mjs` makes an instance per
//! simulation. Functions that can fail return 0 or an engine error code.
#![cfg_attr(target_arch = "wasm32", no_std)]

use core::cell::UnsafeCell;
use run_it_back_engine::{
    constants as c, input::MAX_INPUT_BYTES, level::MAX_LEVEL_BYTES, step, validate as check, Error,
    Level, State,
};

#[cfg(target_arch = "wasm32")]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

/// A static that the single Wasm thread may borrow mutably.
struct Slot<T>(UnsafeCell<T>);

// SAFETY: this module is built for Wasm without threads, so there is only ever
// one thread.
unsafe impl<T> Sync for Slot<T> {}

impl<T> Slot<T> {
    const fn new(value: T) -> Self {
        Slot(UnsafeCell::new(value))
    }
    /// SAFETY: the caller must not hold two overlapping borrows of one slot.
    /// Every export below takes each slot at most once and never re-enters.
    #[allow(clippy::mut_from_ref)]
    unsafe fn get(&self) -> &mut T {
        &mut *self.0.get()
    }
}

/// Results of `replay`, laid out for JavaScript to read.
#[repr(C)]
struct Report {
    state_hash: u64,
    ticks: u32,
    cleared: u32,
    death: u32,
}

static LEVEL: Slot<[u8; MAX_LEVEL_BYTES]> = Slot::new([0; MAX_LEVEL_BYTES]);
static INPUTS: Slot<[u8; MAX_INPUT_BYTES]> = Slot::new([0; MAX_INPUT_BYTES]);
static REPORT: Slot<Report> = Slot::new(Report {
    state_hash: 0,
    ticks: 0,
    cleared: 0,
    death: 0,
});
/// The level being played, kept apart from `LEVEL` so writing there is safe.
static PLAYING: Slot<[u8; MAX_LEVEL_BYTES]> = Slot::new([0; MAX_LEVEL_BYTES]);
static SIM: Slot<Option<Level<'static>>> = Slot::new(None);
static STATE: Slot<State> = Slot::new(State {
    hash: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tick: 0,
    stars: 0,
    coyote: 0,
    buffer: 0,
    flags: 0,
    status: 0,
    death: 0,
    reserved: [0; 6],
});
/// Numbers a renderer needs, in the order `engine.mjs` names them.
static CONSTANTS: [i32; 6] = [
    c::SUBPIXEL,
    c::TILE,
    c::PLAYER_W,
    c::PLAYER_H,
    c::HAZARD_HALF,
    c::MAX_TICKS as i32,
];

fn code(result: Result<(), Error>) -> u32 {
    match result {
        Ok(()) => 0,
        Err(error) => error as u32,
    }
}

#[no_mangle]
pub extern "C" fn level_buffer() -> *mut u8 {
    LEVEL.0.get().cast()
}

#[no_mangle]
pub extern "C" fn input_buffer() -> *mut u8 {
    INPUTS.0.get().cast()
}

#[no_mangle]
pub extern "C" fn report() -> *const u8 {
    REPORT.0.get().cast()
}

#[no_mangle]
pub extern "C" fn constants() -> *const i32 {
    CONSTANTS.as_ptr()
}

/// Validate the first `level_len` bytes of the level buffer.
#[no_mangle]
pub extern "C" fn validate(level_len: usize) -> u32 {
    let level = unsafe { LEVEL.get() };
    code(
        level
            .get(..level_len)
            .ok_or(Error::LevelLength)
            .and_then(check),
    )
}

/// Replay the input buffer on the level buffer and fill in the report.
#[no_mangle]
pub extern "C" fn replay(level_len: usize, input_len: usize) -> u32 {
    let (level, inputs, report) = unsafe { (LEVEL.get(), INPUTS.get(), REPORT.get()) };
    let Some(level) = level.get(..level_len) else {
        return Error::LevelLength as u32;
    };
    let Some(inputs) = inputs.get(..input_len) else {
        return Error::InputsTooLong as u32;
    };
    code(run_it_back_engine::replay(level, inputs).map(|outcome| {
        *report = Report {
            state_hash: outcome.state_hash,
            ticks: outcome.ticks,
            cleared: outcome.cleared.into(),
            death: outcome.death as u32,
        };
    }))
}

/// Start playing the level in the level buffer.
#[no_mangle]
pub extern "C" fn sim_init(level_len: usize) -> u32 {
    let (source, sim, state) = unsafe { (LEVEL.get(), SIM.get(), STATE.get()) };
    // Drop the old level before its bytes are overwritten.
    *sim = None;
    let Some(source) = source.get(..level_len) else {
        return Error::LevelLength as u32;
    };
    let playing: &'static mut [u8] = &mut unsafe { PLAYING.get() }[..level_len];
    playing.copy_from_slice(source);
    code(Level::parse(playing).map(|level| {
        *state = State::new(&level);
        *sim = Some(level);
    }))
}

/// Hold `buttons` for `ticks` ticks. Returns the status (see SPEC.md section 6).
#[no_mangle]
pub extern "C" fn sim_step(buttons: u32, ticks: u32) -> u32 {
    let (sim, state) = unsafe { (SIM.get(), STATE.get()) };
    if let Some(level) = sim {
        for _ in 0..ticks {
            if step(level, state, buttons as u8) as u8 != 0 {
                break;
            }
        }
    }
    u32::from(state.status)
}

/// The state, readable and writable: copy it out to save, back in to restore.
#[no_mangle]
pub extern "C" fn state() -> *mut u8 {
    STATE.0.get().cast()
}

#[no_mangle]
pub extern "C" fn state_size() -> usize {
    core::mem::size_of::<State>()
}

fn hazard(index: usize, tick: u32) -> (i32, i32) {
    let sim = unsafe { SIM.get() };
    sim.as_ref()
        .and_then(|level| level.hazards().get(index))
        .map_or((0, 0), |hazard| hazard.position(tick))
}

/// Centre of a hazard of the level being played, at any tick.
#[no_mangle]
pub extern "C" fn hazard_x(index: usize, tick: u32) -> i32 {
    hazard(index, tick).0
}

#[no_mangle]
pub extern "C" fn hazard_y(index: usize, tick: u32) -> i32 {
    hazard(index, tick).1
}
