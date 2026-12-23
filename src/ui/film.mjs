// Watching a run: the position, the speed, and the buttons as they were held.
import { BUTTON } from "../../vendor/engine.mjs";
import { plural, seconds } from "../text.mjs";
import { $ } from "./dom.mjs";

const SPEEDS = [1, 0.5, 0.25, 2];
const LANES = [[BUTTON.JUMP, "#f6b93b"], [BUTTON.LEFT, "#48c9b0"], [BUTTON.RIGHT, "#fdf6e3"]];
const panel = $("film");
const seek = $("film-seek");
const strip = $("film-strip");
const keys = [...panel.querySelectorAll("[data-key]")];

export class Film {
  constructor(stage, onDone) {
    this.stage = stage;
    seek.addEventListener("input", () => stage.seek(Number(seek.value)));
    $("film-done").addEventListener("click", onDone);
    $("film-speed").addEventListener("click", () => {
      stage.filmSpeed = SPEEDS[(SPEEDS.indexOf(stage.filmSpeed) + 1) % SPEEDS.length];
      this.#speed();
    });
    window.addEventListener("resize", () => this.#drawStrip());
  }
  start(inputs, whose) {
    this.stage.watch(inputs);
    const { film } = this.stage;
    seek.max = film.ticks;
    $("film-title").textContent = `${whose}: ${seconds(film.ticks)} s. This is the whole run as it is stored on the chain, ${plural(inputs.length, "byte")} of button presses. The bear is replaying it live.`;
    panel.hidden = false;
    document.body.classList.add("watching");
    $("hud-attempt").textContent = "Replay";
    $("hud-split").textContent = "";
    this.#speed();
    this.#drawStrip();
  }
  stop() {
    if (panel.hidden) return;
    panel.hidden = true;
    document.body.classList.remove("watching");
    this.stage.stopWatching();
  }
  get open() {
    return !panel.hidden;
  }
  /** Called every frame. */
  update() {
    if (panel.hidden) return;
    const { film, ticks } = this.stage;
    seek.value = ticks;
    const mask = film.masks[Math.min(ticks, film.ticks - 1)];
    for (const key of keys) key.classList.toggle("down", (mask & Number(key.dataset.key)) !== 0);
  }
  #speed() {
    $("film-speed").textContent = `Speed ${this.stage.filmSpeed}×`;
  }
  /** One lane per button, so a run looks like what it is: a list of presses. */
  #drawStrip() {
    if (panel.hidden) return;
    const { masks } = this.stage.film;
    strip.width = strip.clientWidth * devicePixelRatio;
    strip.height = 28 * devicePixelRatio;
    const context = strip.getContext("2d");
    const wide = strip.width / masks.length;
    LANES.forEach(([button, color], lane) => {
      context.fillStyle = color;
      masks.forEach((mask, i) => {
        if (mask & button) context.fillRect(Math.floor(i * wide), (4 + lane * 8) * devicePixelRatio, Math.ceil(wide), 5 * devicePixelRatio);
      });
    });
  }
}
