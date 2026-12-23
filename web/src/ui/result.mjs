// The card after a clear, and the claim that can follow from it.
import { STEPS } from "../claims.mjs";
import { count, dateTime, explain, explorer, seconds, shortAddress, xlm } from "../text.mjs";
import { mine } from "../world.mjs";
import { $, button, during, h, link } from "./dom.mjs";

const card = $("result");

export class ResultCard {
  /** app: see main.mjs. */
  constructor(app) {
    this.app = app;
  }
  get open() {
    return !card.hidden;
  }
  close() {
    card.hidden = true;
    this.showing = null;
    document.body.classList.remove("busy");
  }
  #show(showing, title, ...content) {
    this.showing = showing;
    card.replaceChildren(h("h2", {}, title), ...content.flat().filter(Boolean));
    card.hidden = false;
    document.body.classList.add("busy");
  }
  #actions(...buttons) {
    return h("div", { class: "actions" }, ...buttons);
  }
  #again(text = "Run it back") {
    return button([h("kbd", {}, "R"), ` ${text}`], () => this.app.retry());
  }

  /** On to the next level; after the last one, to the list. */
  #next(props = {}) {
    const next = this.app.nextLevel();
    return next
      ? button([h("kbd", {}, "N"), " Next level"], () => this.app.play(next.address), { "aria-label": `Next level: ${next.name}`, ...props })
      : button("All levels", () => this.app.openPanel("levels"), props);
  }

  /** A clear of a published level. */
  cleared(run) {
    const { world, player } = this.app;
    const level = this.app.level;
    const { record, info } = level;
    const phase = world.phaseOf(level);
    const gap = run.ticks - record.ticks;
    const best = mine.best(level.address);
    const me = player();
    const holding = me && record.holder === me.address;
    const claimable = !phase.claimsClosed && !(me && info.creator === me.address);

    const lines = [];
    let title = "Cleared!";
    let main;
    if (gap < 0) {
      title = "Faster than the record!";
      if (claimable) {
        lines.push(h("p", {}, `Your browser says ${seconds(run.ticks)} s. Send the buttons you pressed, and the level's contract on Stellar testnet will replay them. If it agrees, the record is yours, and so is the ${xlm(info.pot)} XLM prize if nobody beats you by ${dateTime(phase.deadline)}.`));
        lines.push(h("p", { class: "small" }, me
          ? `Uses your free test account ${shortAddress(me.address)}.`
          : "No wallet needed: this makes a free test account in your browser. Test XLM has no value."));
        main = button(`Claim the record`, () => this.claim(run), { class: "main" });
      } else lines.push(h("p", { class: "info" }, this.#whyNot(phase, level)));
    } else {
      const words = gap === 0 ? "exactly the record. A tie stays with whoever claimed first." : `${seconds(gap)} s behind the record.`;
      lines.push(h("p", {}, holding && gap === 0 ? "That matches your own record." : ["A valid clear, ", words]));
      if (holding && gap > 0) lines.push(h("p", { class: "small" }, "You hold this record."));
      if (best && best.ticks < record.ticks && claimable) {
        lines.push(h("p", { class: "info" }, `Your best, ${seconds(best.ticks)} s, is faster than the record and not claimed yet.`));
        main = button("Claim my best run", () => this.claim(best), { class: "main" });
      }
      if (phase.claimsClosed) lines.push(h("p", { class: "info" }, this.#whyNot(phase, level)));
    }
    const levels = world.list();
    const cleared = levels.filter(({ address }) => mine.best(address)).length;
    lines.push(h("p", { class: "small" }, cleared === levels.length
      ? `You have cleared all ${levels.length} levels. The records are still there to beat.`
      : `You have cleared ${cleared} of ${levels.length} levels.`));
    const verdict = h("div", { "aria-live": "polite" });
    const check = button("Check on-chain", () => this.#check(check, verdict, run, level));
    this.#show("result", title, timeBars(run.ticks, record.ticks, holding ? "Your record" : "Record"), lines, verdict, this.#actions(main, this.#next({ class: main ? undefined : "main" }), this.#again(), check, this.#payout(level, phase)));
  }

  #whyNot(phase, { info, record }) {
    if (phase.settled) return `This bounty is over: ${xlm(info.pot)} XLM was paid to ${this.app.who(record.holder)}. You can still play for fun.`;
    if (phase.ended) return `This bounty ended on ${dateTime(phase.deadline)}, so the record can no longer change. You can still play for fun.`;
    if (phase.claimsClosed) return explain({ code: 7 });
    return explain({ code: 8 });
  }

  /** Free: the contract replays the run in a simulation, and nothing is sent. */
  async #check(element, verdict, run, level) {
    await during(element, "Replaying…", async () => {
      try {
        const chain = await this.app.chain();
        const theirs = level ? await chain.check(level.address, run.inputs) : await chain.checkDraft(run.level, run.inputs);
        const same = theirs.cleared && theirs.ticks === run.ticks && theirs.state_hash === run.stateHash;
        verdict.replaceChildren(same
          ? h("p", { class: "good" }, h("b", {}, "The contract agrees. "),
            `It pressed the same buttons for ${count(theirs.ticks)} ticks (60 a second), cleared the level in ${seconds(theirs.ticks)} s, and its fingerprint of every step, ${theirs.state_hash.toString(16).slice(0, 8)}…, matches your browser's. This was a free test: nothing was sent.`)
          : h("p", { class: "bad" }, h("b", {}, "The contract got a different result. "),
            `It says ${theirs.cleared ? "cleared" : "not cleared"} after ${seconds(theirs.ticks)} s. This should not happen; the engine may have been updated since this page was loaded.`));
        if (same) this.app.sound.confirm();
      } catch (error) {
        verdict.replaceChildren(h("p", { class: "bad" }, explain(error)));
      }
    });
  }

  #payout(level, phase) {
    if (!phase.ended || phase.settled) return null;
    return button("Pay out the prize", (event) => this.app.settle(level, event.currentTarget));
  }

  /** A clear of a level that is still in the editor. */
  draftCleared(run) {
    const verdict = h("div", { "aria-live": "polite" });
    const check = button("Check on-chain", () => this.#check(check, verdict, run, null));
    this.#show("draft", "It can be beaten!",
      h("p", {}, `You cleared it in ${seconds(run.ticks)} s, so you may publish it. This clear would be the opening record: `, h("b", {}, "public, and the time to beat."), " Want a tougher or an easier one? Run it again."),
      verdict,
      this.#actions(button("Publish…", () => this.app.publishDraft(), { class: "main" }), this.#again(), button("Back to the editor", () => this.app.backToEditor()), check));
  }

  // --- claiming ----------------------------------------------------------

  claim(run) {
    this.showClaim(null);
    this.app.claim(run).catch((error) => {
      this.#show("claim", "Claim not started", h("p", { class: "bad" }, explain(error)), this.#actions(this.#again()));
    });
  }

  /** Draw a claim as it stands. `null` while the network code is still loading. */
  showClaim(claim) {
    const { world } = this.app;
    if (claim?.step === "done") return this.#claimed(claim, world.levels.get(claim.level));
    if (claim?.refused !== undefined) return this.#refused(claim);
    const at = claim ? STEPS.indexOf(claim.step) : 0;
    const step = (n, text) => h("li", { class: n < at ? "past" : n === at ? "now" : "", "aria-current": n === at ? "step" : undefined }, text);
    this.#show("claim", "Claiming the record",
      h("ol", { class: "progress" },
        step(0, "Get a free test account ready"),
        step(1, "Send a sealed fingerprint of your run, so nobody can copy it"),
        step(2, "Wait for the next block, about 5 seconds"),
        step(3, "Open the run: the contract replays it, button by button")),
      claim?.trouble
        ? [h("p", { class: "bad" }, explain(claim.trouble)), this.#actions(button("Carry on", () => this.app.resume(claim), { class: "main" }), this.#again("Play on"))]
        : [h("p", { class: "small" }, "You can play on while this runs. If you close the page, it carries on when you come back."), this.#actions(this.#again("Play on"))]);
  }

  #claimed(claim, level) {
    const phase = level && this.app.world.phaseOf(level);
    this.#show("claim", "The record is yours",
      timeBars(claim.ticks, claim.previous, "Old record"),
      h("p", { class: "good" }, `The contract replayed your ${count(claim.ticks)} ticks and got the same result as your browser: `, h("b", {}, `${seconds(claim.ticks)} s.`)),
      h("p", {}, `You now hold the record for ${claim.name}.`, level ? ` The ${xlm(level.info.pot)} XLM prize goes to whoever holds it on ${dateTime(phase.deadline)}, so someone can still beat you.` : ""),
      h("p", { class: "links" }, "See it on the public ledger: ",
        claim.commitTx && [link("the sealed run", explorer.tx(claim.commitTx)), " and "],
        claim.revealTx && link("the replay", explorer.tx(claim.revealTx)), "."),
      this.#actions(this.#again("Beat it again"), this.#next()));
  }

  #refused(claim) {
    this.#show("claim", "Not this time",
      h("p", { class: "bad" }, explain({ code: claim.refused })),
      claim.commitTx && h("p", { class: "links" }, "Your sealed run is ", link("on the public ledger", explorer.tx(claim.commitTx)), ", but it changed nothing."),
      this.#actions(this.#again()));
  }

  message(title, ...content) {
    this.#show("message", title, ...content, this.#actions(this.#again("Play on")));
  }
}


/** Two bars: shorter is faster. */
function timeBars(yours, record, label) {
  const longest = Math.max(yours, record);
  const bar = (whose, ticks, mark) => [
    h("dt", {}, whose), h("dd", {}, h("progress", { max: longest, value: ticks, class: mark, "aria-hidden": "true" })), h("dd", { class: "num" }, `${seconds(ticks)} s`),
  ];
  return h("dl", { class: "bars" }, bar("You", yours, "you"), bar(label, record, ""));
}
