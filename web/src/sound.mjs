// Sounds made on the spot: round, low tones with soft starts. No files, and
// nothing before the first key, click or touch.
import { store } from "./store.mjs";

const LOUDNESS = 0.32;

export class Sound {
  #context = null;
  #out = null;
  constructor() {
    this.muted = store.get("muted", false);
    const wake = () => this.#wake();
    for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, wake, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (!this.#context) return;
      if (document.hidden) this.#context.suspend();
      else this.#context.resume();
    });
  }
  get state() {
    return this.#context?.state ?? "not started";
  }
  setMuted(muted) {
    this.muted = muted;
    store.set("muted", muted);
    if (this.#out) this.#out.gain.setTargetAtTime(muted ? 0 : LOUDNESS, this.#context.currentTime, 0.02);
  }

  #wake() {
    if (this.#context) {
      if (this.#context.state !== "running" && !document.hidden) this.#context.resume();
      return;
    }
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    const context = new Context({ latencyHint: "interactive" });
    // One soft low-pass and one limiter for everything: no edge, no clipping.
    const soften = new BiquadFilterNode(context, { type: "lowpass", frequency: 1500, Q: 0.4 });
    const limit = new DynamicsCompressorNode(context, { threshold: -10, knee: 8, ratio: 12, attack: 0.003, release: 0.15 });
    this.#out = new GainNode(context, { gain: this.muted ? 0 : LOUDNESS });
    soften.connect(limit).connect(this.#out).connect(context.destination);
    this.#context = context;
    this.input = soften;
    context.resume();
  }

  /** One tone: `from` glides to `to` Hz. The gain rises over `attack` and dies away over `length`. */
  #tone({ from, to = from, length, gain = 0.5, attack = 0.012, wait = 0, type = "sine" }) {
    const context = this.#context;
    if (!context || context.state !== "running" || this.muted) return;
    const start = context.currentTime + wait;
    const tone = new OscillatorNode(context, { type, frequency: from });
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + length * 0.8);
    const shape = new GainNode(context, { gain: 0 });
    shape.gain.setValueAtTime(0, start);
    shape.gain.linearRampToValueAtTime(gain, start + attack);
    shape.gain.setTargetAtTime(0, start + attack, length / 4);
    tone.connect(shape).connect(this.input);
    tone.start(start);
    tone.stop(start + attack + length * 1.6);
    tone.onended = () => shape.disconnect();
  }

  jump() { this.#tone({ from: 190, to: 330, length: 0.16, gain: 0.42 }); }
  land(speed) {
    const force = Math.min(1, speed / 1536);
    this.#tone({ from: 120, to: 62, length: 0.12, gain: 0.25 + 0.45 * force });
  }
  spring() {
    this.#tone({ from: 150, to: 440, length: 0.3, gain: 0.5, attack: 0.016 });
    this.#tone({ from: 76, to: 110, length: 0.2, gain: 0.35 });
  }
  star(n) {
    const root = [392, 440, 494, 587][n % 4];
    this.#tone({ from: root, length: 0.32, gain: 0.32, attack: 0.014 });
    this.#tone({ from: root * 1.5, length: 0.42, gain: 0.2, attack: 0.02, wait: 0.07 });
  }
  /** The lantern lights up. */
  lit() {
    [196, 294, 392].forEach((from, n) => this.#tone({ from, length: 0.7, gain: 0.26, attack: 0.03, wait: 0.12 + n * 0.08 }));
  }
  die() {
    this.#tone({ from: 210, to: 72, length: 0.34, gain: 0.55, attack: 0.014 });
    this.#tone({ from: 98, to: 52, length: 0.3, gain: 0.4 });
  }
  /** A small rising chord; one note richer when the record is beaten. */
  clear(record) {
    const notes = record ? [262, 330, 392, 523, 659] : [262, 330, 392, 523];
    notes.forEach((from, n) => {
      this.#tone({ from, length: 0.8, gain: 0.34, attack: 0.02, wait: n * 0.09 });
      this.#tone({ from: from / 2, length: 0.8, gain: 0.16, attack: 0.03, wait: n * 0.09 });
    });
  }
  press() { this.#tone({ from: 220, to: 196, length: 0.09, gain: 0.22, attack: 0.012 }); }
  /** Something finished on the chain. */
  confirm() {
    [294, 392, 440].forEach((from, n) => this.#tone({ from, length: 0.6, gain: 0.3, attack: 0.02, wait: n * 0.12 }));
  }
}
