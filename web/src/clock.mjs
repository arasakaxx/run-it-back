// Turns the display's uneven frames into the engine's even ticks.
export const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
/** A longer gap is a stall or a hidden tab: the game waits instead of rushing to catch up. */
const LONGEST_FRAME_MS = 100;
/** 60 Hz displays report 16.6 or 16.7 ms; treating those as one tick avoids 0-2-1 judder. */
const SNAP_MS = 1;

export class Clock {
  #owed = 0;
  /** Milliseconds since the last frame in, whole ticks to run out. */
  advance(ms) {
    if (Math.abs(ms - TICK_MS) < SNAP_MS) ms = TICK_MS;
    this.#owed += Math.min(Math.max(ms, 0), LONGEST_FRAME_MS) / TICK_MS;
    const ticks = Math.floor(this.#owed + 1e-6);
    this.#owed = Math.max(0, this.#owed - ticks);
    return ticks;
  }
  /** How far the display is between the last tick and the next one, 0 to 1. */
  get fraction() {
    return this.#owed;
  }
  reset() {
    this.#owed = 0;
  }
}
