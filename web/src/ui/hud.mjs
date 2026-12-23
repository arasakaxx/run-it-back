// The numbers over the level, and the lines that come and go there.
import { LIMITS } from "../../vendor/engine.mjs";
import { CAUSES, seconds, timeLeft, xlm } from "../text.mjs";
import { $, h } from "./dom.mjs";

const time = $("hud-time");
const split = $("hud-split");
const HINT_ATTEMPTS = 4;

export class Hud {
  #shown = "";
  #splitUntil = 0;
  /** The level's name, record and prize. `level` is null for a draft. */
  describe({ level, name, phase }) {
    $("hud-name").textContent = name;
    const wide = (text) => h("span", { class: "wide-only" }, text);
    const narrow = (text) => h("span", { class: "narrow-only" }, text);
    $("hud-record").replaceChildren(...(level ? [wide("Record "), narrow("Beat "), seconds(level.record.ticks)] : ["Test play"]));
    $("hud-prize").replaceChildren(...(level
      ? [`${xlm(level.info.pot)} XLM`,
        wide(`, ${phase.ended ? "bounty ended" : phase.claimsClosed ? "claims closed" : timeLeft(phase.deadline)}`)]
      : ["Not published"]));
    $("intro-goal").textContent = !level ? ""
      : phase.ended ? `The best time is ${seconds(level.record.ticks)} s. This bounty has ended, but you can still race its ghost.`
        : `Reach the lantern faster than ${seconds(level.record.ticks)} s to win ${xlm(level.info.pot)} test XLM. A contract on Stellar replays your run to check it.`;
  }

  attempt(n, { first, stars, touch, learnt }) {
    $("hud-attempt").textContent = `Attempt ${n}`;
    $("intro").classList.toggle("gone", !first);
    const keys = $("keys");
    keys.classList.toggle("gone", learnt || n > HINT_ATTEMPTS);
    keys.replaceChildren(...(touch
      ? ["Hold jump to jump higher."]
      : [h("kbd", {}, "←"), h("kbd", {}, "→"), " run   ", h("kbd", {}, "Space"), " jump, hold to jump higher"]));
    split.className = "";
    split.textContent = stars ? `Fireflies 0 of ${stars}` : "";
    this.#splitUntil = 0;
  }
  started() {
    $("intro").classList.add("gone");
    $("death").textContent = "";
  }
  died(cause) {
    $("death").textContent = CAUSES[cause] ?? `Out of time: ${Number(seconds(LIMITS.MAX_TICKS))} seconds is the limit`;
  }

  /** Every frame. */
  tick(ticks) {
    const text = seconds(ticks);
    if (text !== this.#shown) time.textContent = this.#shown = text;
  }
  star({ taken, total, gap }) {
    split.className = gap === undefined ? "" : gap <= 0 ? "ahead" : "behind";
    split.textContent = `Firefly ${taken} of ${total}${gap === undefined ? "" : `, ${gap === 0 ? "level with" : `${seconds(Math.abs(gap))} ${gap < 0 ? "ahead of" : "behind"}`} the record`}`;
  }
  needFireflies() {
    split.className = "behind";
    split.textContent = "The lantern lights up once you have every firefly";
  }
}
