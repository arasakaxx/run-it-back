// The list of levels on the hub.
import { TILE } from "../../vendor/engine.mjs";
import { sceneOf, skyColor } from "../scenery.mjs";
import { COLOR, canvasOf } from "../sprites.mjs";
import { dateTime, explorer, seconds, timeLeft, xlm } from "../text.mjs";
import { mine } from "../world.mjs";
import { $, button, h, link } from "./dom.mjs";

const list = $("level-list");
const note = $("levels-note");

export function showLevels(app) {
  const { world } = app;
  note.textContent = world.live
    ? "Every level here is a contract on Stellar testnet. Prizes are test XLM, which has no value."
    : world.trouble
      ? `Stellar testnet is not answering, so this list is from ${dateTime(world.snapshotDate)}. You can play every level.`
      : `Asking Stellar testnet for the latest records. Until it answers, this list is from ${dateTime(world.snapshotDate)}.`;
  const levels = world.list();
  const cleared = levels.filter(({ address }) => mine.best(address)).length;
  if (cleared) note.append(` You have cleared ${cleared} of ${levels.length}.`);
  const open = levels.filter((level) => !world.phaseOf(level).ended);
  const ended = levels.filter((level) => world.phaseOf(level).ended).reverse();
  list.replaceChildren(...[...open, ...ended].map((level) => row(app, level)));
}

function row(app, level) {
  const { world } = app;
  const { address, name, info, record } = level;
  const phase = world.phaseOf(level);
  const best = mine.best(address);
  const yours = best ? h("p", { class: "cleared" }, `Cleared. Your best: ${seconds(best.ticks)} s`) : h("p", { class: "small" }, mine.played(address) ? "Played, not cleared yet" : "Not played yet");
  const unbeaten = record.holder === info.creator;
  const by = app.who(record.holder);
  return h("li", { class: address === app.level?.address ? "current" : undefined, "data-level": address },
    miniature(level.art, skyColor(sceneOf(info.id))),
    h("div", {},
      h("h3", {}, name),
      h("p", {}, h("b", {}, `${xlm(info.pot)} XLM`), phase.settled
        ? ` was paid to ${by}. Final time ${seconds(record.ticks)} s.`
        : phase.ended ? ` goes to ${by}, with ${seconds(record.ticks)} s.`
          : ` for the fastest run. Time to beat: ${seconds(record.ticks)} s, ${unbeaten ? "set by its creator" : `by ${by}`}.`),
      h("p", { class: "small" }, phase.ended
        ? `Ended ${dateTime(phase.deadline)}.`
        : phase.claimsClosed
          ? `New claims are closed; it ends about ${dateTime(phase.deadline)}.`
          : `${timeLeft(phase.deadline)}: ends about ${dateTime(phase.deadline)}, claims close at ${phase.commitDeadline.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`),
      yours,
      h("p", { class: "small" }, link("Its contract", explorer.contract(address)))),
    h("div", { class: "actions" },
      button("Play", () => app.play(address), { class: "main", "aria-label": `Play ${name}` }),
      phase.ended && !phase.settled && button("Pay out", (event) => app.settle(level, event.currentTarget))));
}

const DOTS = {
  [TILE.SOLID]: COLOR.rock, [TILE.SPIKE]: COLOR.red, [TILE.GOAL]: COLOR.gold, [TILE.SPAWN]: COLOR.fur,
  [TILE.ONE_WAY]: COLOR.woodLight, [TILE.SPRING]: COLOR.aqua, [TILE.STAR]: COLOR.goldLight,
};

/** The level as one block per tile, cut to the shape of its frame. */
function miniature({ width, height, tiles, hazards }, sky) {
  const canvas = canvasOf(192, 76);
  const context = canvas.getContext("2d");
  context.fillStyle = sky;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const fit = Math.max(1, Math.floor(Math.min(canvas.width / width, canvas.height / height)));
  context.translate(Math.floor((canvas.width - width * fit) / 2), canvas.height - height * fit);
  tiles.forEach((tile, i) => {
    if (!DOTS[tile]) return;
    context.fillStyle = DOTS[tile];
    context.fillRect((i % width) * fit, Math.floor(i / width) * fit, fit, tile === TILE.ONE_WAY ? Math.ceil(fit / 2) : fit);
  });
  context.fillStyle = COLOR.red;
  for (const { a } of hazards) context.fillRect((a[0] / 2 - 0.5) * fit, (a[1] / 2 - 0.5) * fit, fit, fit);
  canvas.setAttribute("aria-hidden", "true");
  return canvas;
}
