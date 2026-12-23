// Publishing: the prize, how long it runs, and what happened.
import { fullness, tieHint } from "../advice.mjs";
import { SECONDS_PER_LEDGER, count, explain, explorer, seconds, shortAddress, toStroops, xlm } from "../text.mjs";
import { $, button, bringIntoView, h, link } from "./dom.mjs";

const LEDGERS_PER_MINUTE = 60 / SECONDS_PER_LEDGER;
/** What the page offers; the contract's own limits are wider. */
export const DURATIONS = [
  ["10 minutes, to see a payout", 10], ["1 day", 1440], ["7 days", 10_080], ["28 days", 40_320],
];
const LARGEST_PRIZE = 5000; // friendbot gives an account 10,000
const body = $("publish-body");

/** draft: { bytes, name, clear, level }. Fills the panel; the app opens it. */
export function showPublish(app, draft) {
  const { clear, name } = draft;
  const hint = tieHint(app.engine, draft.level, clear.inputs);
  const prize = h("input", { type: "number", id: "prize", min: 1, max: LARGEST_PRIZE, step: 1, value: "", placeholder: "…" });
  const duration = h("select", { id: "duration" }, DURATIONS.map(([text, minutes]) => h("option", { value: minutes, selected: minutes === 10_080 }, text)));
  const floor = h("p", { class: "small", id: "prize-floor" }, "Asking the contract for the smallest prize…");
  const room = h("div", { "aria-live": "polite" });
  const status = h("div", { "aria-live": "polite" });
  const go = button("Publish on testnet", () => publish(), { class: "main", disabled: true });
  let smallest = 1;
  ask();
  body.replaceChildren(
    h("p", {}, h("b", {}, name || "Untitled"), `, cleared by you in ${seconds(clear.ticks)} s.`),
    h("p", { class: "info" }, h("b", {}, "Your clear becomes public. "), "The contract replays it to prove that the level can be beaten, and it is the time to beat. Everyone can watch how you did it. A published level cannot be changed or taken back."),
    hint && h("p", { class: "hint" }, h("b", {}, "A tip, not a rule. "), hint),
    room,
    h("div", { class: "field" }, h("label", { htmlFor: "prize" }, "Prize, in test XLM (free, no value)"), prize, floor),
    h("div", { class: "field" }, h("label", { htmlFor: "duration" }, "How long it runs"), duration),
    h("p", { class: "small" }, "The prize is locked until the end. Then it goes to whoever is fastest, or back to you if nobody beats you. This browser's free test account pays it, and that account cannot compete on the level."),
    status, h("div", { class: "actions" }, go));

  /** What the hub asks for, and whether it has room, before anything is chosen. */
  async function ask() {
    try {
      const chain = await app.chain();
      const [stroops, limits] = await Promise.all([chain.smallestPrize(clear.ticks), chain.limits(), app.world.refresh()]);
      smallest = Number(stroops) / 1e7;
      prize.min = Math.ceil(smallest);
      prize.value = Math.ceil(smallest);
      floor.textContent = `At least ${Math.ceil(smallest)} XLM for your clear of ${seconds(clear.ticks)} s. The longer a level takes, the more the contract asks.`;
      const full = fullness(app.world.inUse, limits, clear.ticks);
      room.replaceChildren(full ? h("p", { class: "bad" }, full) : "");
      if (full) bringIntoView(room);
      go.disabled = Boolean(full);
    } catch (error) {
      floor.replaceChildren(explain(error), " ", button("Try again", ask));
    }
  }

  /** News appears next to the button, in view even in a low window. */
  function tell(message) {
    status.replaceChildren(message);
    bringIntoView(go);
    bringIntoView(message);
  }

  async function publish() {
    const amount = Number(prize.value);
    if (!(amount >= smallest && amount <= LARGEST_PRIZE)) {
      return tell(h("p", { class: "bad" }, `Choose a prize from ${Math.ceil(smallest)} to ${count(LARGEST_PRIZE)} XLM.`));
    }
    go.disabled = true;
    const say = (text) => tell(h("p", { class: "info" }, text));
    try {
      say("Getting your free test account ready…");
      const sent = await app.publish({ ...draft, pot: toStroops(amount), ledgers: Number(duration.value) * LEDGERS_PER_MINUTE }, say);
      published(sent, amount);
    } catch (error) {
      go.disabled = false;
      tell(h("p", { class: "bad" }, explain(error), " ", error.txHash && link("See the transaction", explorer.tx(error.txHash))));
    }
  }

  function published({ address, txHash, creator }, amount) {
    const share = app.linkTo(address);
    const copy = button("Copy the link", async () => {
      await navigator.clipboard.writeText(share);
      copy.textContent = "Copied";
    }, { class: "main" });
    body.replaceChildren(
      h("p", { class: "good" }, h("b", {}, "Published. "), `The contract replayed your clear, agreed on ${seconds(clear.ticks)} s, and locked ${xlm(toStroops(amount))} XLM.`),
      h("div", { class: "field" }, h("label", { htmlFor: "share" }, "Send this link to challengers"), h("input", { type: "text", id: "share", readOnly: true, value: share, size: 60 })),
      h("p", { class: "links" }, link("The transaction", explorer.tx(txHash)), " · ", link("The level's own contract", explorer.contract(address)), ` · published by ${shortAddress(creator)}, this browser's test account`),
      h("div", { class: "actions" }, copy, button("Play it", () => app.play(address))));
    $("publish").scrollTop = 0;
  }
}
