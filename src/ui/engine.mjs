// The engine room: which engine runs, whether another is waiting, and the
// recorded attempts to change it.
import { deployment, history } from "../../vendor/data.mjs";
import { SECONDS_PER_LEDGER, count, dateTime, explain, explorer, plural, timeOfLedger } from "../text.mjs";
import { $, button, bringIntoView, during, h, link } from "./dom.mjs";

const now = $("engine-now");

export async function showEngine(app) {
  showHistory(history);
  if (!now.childElementCount) now.replaceChildren(h("p", { class: "info" }, "Asking Stellar testnet…"));
  try {
    const chain = await app.chain();
    const room = await chain.engineRoom(deployment.levels[0]?.address ?? app.world.first()?.address);
    now.replaceChildren(facts(room), pending(room), recheck(app, chain, room));
  } catch (error) {
    now.replaceChildren(h("p", { class: "bad" }, explain(error)), button("Try again", () => showEngine(app)));
  }
}

/** Every number and link in here comes from EVIDENCE.md, by way of web/tools/build.mjs. */
function showHistory({ demo, full }) {
  const million = (n) => `${count(Math.round(n / 1e6))} million`;
  $("engine-history-note").replaceChildren(
    `On ${demo.date} a script tried it on a test hub with ${plural(demo.levels, "level")}, on `, link("this contract", explorer.contract(demo.hub)), ":");
  $("engine-history").replaceChildren(
    h("li", {}, "An engine with slightly different physics was ", link("proposed", explorer.tx(demo.proposedBad)), "."),
    h("li", {}, "The contract replayed the records on it, found a difference and ", h("b", {}, "refused it: "), link("the failed transaction", explorer.tx(demo.rejected)), ". Every level kept the old engine."),
    h("li", {}, "A second engine that behaves the same was ", link("proposed", explorer.tx(demo.proposedGood)), "."),
    h("li", {}, `All ${plural(demo.levels, "record")} replayed to the same result, and `, h("b", {}, "one transaction moved every level to it: "), link("the accepted transaction", explorer.tx(demo.accepted)), "."),
    h("li", {}, `The same on `, link("a full hub", explorer.contract(full.hub)), `, on ${full.date}: ${plural(full.replayed, "record")} replayed and `, h("b", {}, `${plural(full.levels, "level")} moved in one transaction`), `, with ${million(full.instructions)} of the ${million(full.limit)} computing steps a transaction may take: `, link("that transaction", explorer.tx(full.accepted)), "."));
}

function facts({ engine, version, open, config }) {
  const minutes = Math.round((config.timelock_ledgers * SECONDS_PER_LEDGER) / 60);
  return h("dl", { class: "facts" },
    h("dt", {}, "Engine in use"), h("dd", {}, `version ${version}`, engine === deployment.engineWasmHash ? ", the one this game was built with" : ""),
    h("dt", {}, "Its code"), h("dd", {}, h("code", {}, engine)),
    h("dt", {}, "Open levels on it"), h("dd", {}, String(open.length)),
    h("dt", {}, "Waiting period"), h("dd", {}, `about ${plural(minutes, "minute")} after any proposal`),
    h("dt", {}, "Contract with the prizes"), h("dd", {}, link(deployment.hub, explorer.contract(deployment.hub))));
}

function pending({ pending: proposal, latest }) {
  if (!proposal) return h("p", { class: "info" }, "No new engine is proposed right now.");
  const ready = proposal.after < latest.ledger;
  return h("p", { class: "info" }, h("b", {}, "A new engine is proposed. "),
    ready ? "Its waiting period is over. " : `It can be switched on after ${dateTime(timeOfLedger(proposal.after, latest))} at the earliest. `,
    "Its code: ", h("code", {}, proposal.hash));
}

/** The gate's question, asked for free about the engine in use. */
function recheck(app, chain, { open }) {
  const verdict = h("p", { role: "status" });
  const ask = button("Replay every open record now", () => during(ask, "Replaying…", async () => {
    try {
      const answers = await Promise.all(open.map((level) => chain.hub.view("verify_record", { level })));
      const good = answers.filter(Boolean).length;
      verdict.className = good === open.length ? "good" : "bad";
      verdict.textContent = `${good} of ${plural(open.length, "record")} still ${good === 1 ? "replays" : "replay"} to exactly the same result on the engine in use. This was a free test: nothing was sent.`;
    } catch (error) {
      verdict.className = "bad";
      verdict.textContent = explain(error);
    }
    bringIntoView(verdict);
  }));
  return h("div", {}, verdict, ask);
}
