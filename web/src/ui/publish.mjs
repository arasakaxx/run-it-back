// Publishing: the prize, how long it runs, and what happened.
import { explain, explorer, seconds, shortAddress, toStroops, xlm } from "../text.mjs";
import { $, button, h, link } from "./dom.mjs";

const LEDGERS_PER_MINUTE = 12;
const DURATIONS = [
  ["10 minutes, to see a payout", 10], ["1 day", 1440], ["7 days", 10_080], ["28 days", 40_320],
];
const DEFAULT_PRIZE = 10;
const LARGEST_PRIZE = 5000; // friendbot gives an account 10,000
const body = $("publish-body");

/** draft: { bytes, name, clear }. Resolves the panel's content; the app opens it. */
export function showPublish(app, draft) {
  const { clear, name } = draft;
  const prize = h("input", { type: "number", id: "prize", min: 1, max: LARGEST_PRIZE, step: 1, value: DEFAULT_PRIZE });
  const duration = h("select", { id: "duration" }, DURATIONS.map(([text, minutes]) => h("option", { value: minutes, selected: minutes === 10_080 }, text)));
  const status = h("div", { "aria-live": "polite" });
  const floor = h("span", { class: "small" }, "Asking the contract for the smallest prize…");
  let smallest = 1;
  app.chain().then((chain) => chain.smallestPrize(clear.ticks)).then((stroops) => {
    smallest = Math.ceil(Number(stroops) / 1e7);
    prize.min = smallest;
    if (Number(prize.value) < smallest) prize.value = smallest;
    floor.textContent = `The contract asks for at least ${smallest} XLM for a level this long.`;
  }).catch((error) => { floor.textContent = explain(error); });
  const go = button("Publish on testnet", () => publish(), { class: "main" });
  body.replaceChildren(
    h("p", {}, h("b", {}, name || "Untitled"), `, cleared by you in ${seconds(clear.ticks)} s.`),
    h("p", { class: "info" }, h("b", {}, "Your clear becomes public. "), "The contract replays it to prove that the level can be beaten, and it is the time to beat. Everyone can watch how you did it. A published level cannot be changed or taken back."),
    h("div", { class: "field" }, h("label", { htmlFor: "prize" }, "Prize, in test XLM (free, no value)"), prize, floor),
    h("div", { class: "field" }, h("label", { htmlFor: "duration" }, "How long it runs"), duration),
    h("p", { class: "small" }, "The prize is locked until the end. Then it goes to whoever is fastest, or back to you if nobody beats you. This browser's free test account pays it, and that account cannot compete on the level."),
    status, h("div", { class: "actions" }, go));

  async function publish() {
    const amount = Number(prize.value);
    if (!(amount >= smallest && amount <= LARGEST_PRIZE)) {
      return status.replaceChildren(h("p", { class: "bad" }, `Choose a prize from ${smallest} to 5,000 XLM.`));
    }
    go.disabled = true;
    const say = (text) => status.replaceChildren(h("p", { class: "info" }, text));
    try {
      say("Getting your free test account ready…");
      const sent = await app.publish({ ...draft, pot: toStroops(amount), ledgers: Number(duration.value) * LEDGERS_PER_MINUTE }, say);
      published(sent, amount);
    } catch (error) {
      go.disabled = false;
      status.replaceChildren(h("p", { class: "bad" }, explain(error)),
        error.txHash && h("p", {}, link("See the transaction", explorer.tx(error.txHash))));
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
  }
}
