// The level editor: paint tiles, place burrs, try it, undo, save, share as text.
import { LIMITS, TILE, decodeLevel, encodeLevel, levelFromArt } from "../../vendor/engine.mjs";
import { paintGround } from "../scenery.mjs";
import { BEAR, BURR, COLOR, FIREFLY, canvasOf, drawFirefly, drawLantern, drawPlank, drawSpikes, drawSpring } from "../sprites.mjs";
import { tieHint } from "../advice.mjs";
import { openLevel } from "../run.mjs";
import { fromText, toText } from "../levelfile.mjs";
import { fromHex, store, toHex } from "../store.mjs";
import { seconds } from "../text.mjs";
import { $, button, h } from "./dom.mjs";

const TILE_PX = 16;
const EDGE = { x: 1, top: 1, bottom: 1 }; // tiles shown around the level
const UNDO_STEPS = 200;
const HANDLE_REACH = 1.6; // half tiles

const picture = (draw, width = 16, height = 16) => () => {
  const canvas = canvasOf(width, height);
  draw(canvas.getContext("2d"));
  return canvas;
};
const TOOLS = [
  { id: "solid", tile: TILE.SOLID, label: "Ground", icon: picture((c) => { c.drawImage(paintGround({ width: 1, height: 1, tiles: [1] }, { x: 0, top: 0, bottom: 0 }), 0, 0); c.fillStyle = COLOR.moss; c.fillRect(0, 0, 16, 4); c.fillStyle = COLOR.mossLight; c.fillRect(0, 0, 16, 1); }) },
  { id: "one-way", tile: TILE.ONE_WAY, label: "Plank", icon: picture((c) => drawPlank(c, 0, 5, true, true)) },
  { id: "spike", tile: TILE.SPIKE, label: "Spikes", icon: picture((c) => drawSpikes(c, 0, 0, false)) },
  { id: "spring", tile: TILE.SPRING, label: "Spring", icon: picture((c) => drawSpring(c, 0, 0, 0)) },
  { id: "star", tile: TILE.STAR, label: "Firefly", icon: picture((c) => { c.fillStyle = "#30446a"; c.fillRect(0, 0, 14, 14); c.drawImage(FIREFLY, 2, 2); }, 14, 14) },
  { id: "burr", label: "Burr", icon: picture((c) => c.drawImage(BURR[0], -2, -2)) },
  { id: "spawn", tile: TILE.SPAWN, label: "Start", icon: picture((c) => c.drawImage(BEAR.idle, 1, 1, 16, 16, 0, 0, 16, 16)) },
  { id: "goal", tile: TILE.GOAL, label: "Lantern", icon: picture((c) => drawLantern(c, 2, 5, 0, 0), 20, 22) },
  { id: "erase", tile: TILE.EMPTY, label: "Erase", icon: picture((c) => { c.fillStyle = COLOR.white; c.fillRect(2, 5, 12, 7); c.fillStyle = COLOR.redLight; c.fillRect(2, 5, 5, 7); c.strokeStyle = COLOR.fur; c.strokeRect(1.5, 4.5, 13, 8); }) },
  { id: "hand", label: "Scroll", icon: picture((c) => { c.fillStyle = COLOR.fur; for (const [x, y, w, t] of [[7, 1, 2, 14], [1, 7, 14, 2], [5, 3, 6, 1], [5, 12, 6, 1], [3, 5, 1, 6], [12, 5, 1, 6]]) c.fillRect(x, y, w, t); }) },
];

const STARTER = levelFromArt([
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  "............................",
  ".............*..............",
  "............---.............",
  "S.........................G.",
  "###########....#############",
], { name: "My level" });

export class Editor {
  #undo = [];
  #redo = [];
  #tool = TOOLS[0];
  #burr = -1; // the selected burr
  #dirty = true;
  constructor(app) {
    this.app = app;
    this.drafts = store.get("drafts", []);
    this.#build();
    this.#open(this.drafts[0] ?? this.#newDraft(STARTER));
  }

  // --- the level being drawn -------------------------------------------

  get bytes() {
    return encodeLevel(this.level);
  }
  /** The creator's clear of exactly this level, or undefined. */
  get clear() {
    const { clear } = this.draft;
    return clear && clear.level === toHex(this.bytes)
      ? { ticks: clear.ticks, inputs: fromHex(clear.inputs), stateHash: BigInt(clear.stateHash), level: this.bytes } : undefined;
  }
  cleared({ ticks, inputs, stateHash }) {
    if (this.clear && this.clear.ticks <= ticks) return;
    this.draft.clear = { level: toHex(this.bytes), ticks, inputs: toHex(inputs), stateHash: String(stateHash) };
    this.#save();
  }
  /** Why this level cannot be played yet, or "". */
  get problem() {
    try {
      this.app.engine.validate(this.bytes);
      return "";
    } catch (error) {
      return error.message;
    }
  }

  #newDraft(bytes) {
    const draft = { id: `${Date.now()}-${Math.floor(Math.random() * 1e6)}`, level: toHex(bytes) };
    this.drafts.unshift(draft);
    return draft;
  }
  #open(draft) {
    this.draft = draft;
    this.level = decodeLevel(fromHex(draft.level));
    this.#undo = [];
    this.#redo = [];
    this.#burr = -1;
    this.#changed();
  }
  #save() {
    this.draft.level = toHex(this.bytes);
    if (!store.set("drafts", this.drafts)) this.#say("This browser does not keep data, so save your level as a file before you leave.");
  }

  /** Remember how things are before changing them. */
  #before() {
    this.#undo.push(JSON.stringify(this.level));
    if (this.#undo.length > UNDO_STEPS) this.#undo.shift();
    this.#redo = [];
  }
  #step(from, to) {
    if (from.length === 0) return;
    to.push(JSON.stringify(this.level));
    this.level = JSON.parse(from.pop());
    this.#burr = -1;
    this.#changed();
  }
  undo() { this.#step(this.#undo, this.#redo); }
  redo() { this.#step(this.#redo, this.#undo); }

  #changed() {
    const { level, fields } = this;
    fields.name.value = level.name;
    fields.width.value = level.width;
    fields.height.value = level.height;
    fields.undo.disabled = this.#undo.length === 0;
    fields.redo.disabled = this.#redo.length === 0;
    fields.drafts.replaceChildren(...this.drafts.map((draft) =>
      h("option", { value: draft.id, selected: draft === this.draft }, (draft === this.draft ? level : decodeLevel(fromHex(draft.level))).name || "Untitled")));
    this.#showBurr();
    this.#save();
    const { clear, problem } = this;
    this.#say(problem || (clear
      ? `You cleared this level in ${seconds(clear.ticks)} s. It can be published. ${tieHint(this.app.engine, openLevel(this.bytes), clear.inputs) ?? ""}`
      : "Try it: once you clear it yourself, you can publish it."));
    fields.publish.disabled = !clear;
    fields.play.disabled = Boolean(problem);
    this.#dirty = true;
  }
  /** Called when the panel opens and after a test. */
  refresh() {
    this.#changed();
  }
  #say(text) {
    this.fields.status.textContent = text;
  }

  // --- editing ------------------------------------------------------------

  #paint(x, y, tile) {
    const { level } = this;
    if (x < 0 || y < 0 || x >= level.width || y >= level.height) return;
    const at = y * level.width + x;
    if (level.tiles[at] === tile) return;
    if (tile === TILE.SPAWN) level.tiles = level.tiles.map((old) => (old === TILE.SPAWN ? TILE.EMPTY : old));
    if (tile === TILE.STAR && level.tiles.filter((old) => old === TILE.STAR).length >= LIMITS.MAX_STARS) {
      return void this.#say(`A level has at most ${LIMITS.MAX_STARS} fireflies.`);
    }
    level.tiles[at] = tile;
    this.#dirty = true;
  }

  #resize(width, height) {
    const { level } = this;
    const clamp = (n, low, high) => Math.min(high, Math.max(low, Math.round(n) || low));
    width = clamp(width, LIMITS.MIN_WIDTH, LIMITS.MAX_WIDTH);
    height = clamp(height, LIMITS.MIN_HEIGHT, LIMITS.MAX_HEIGHT);
    if (width === level.width && height === level.height) return this.#changed();
    this.#before();
    const down = height - level.height; // rows come and go at the top, so the ground stays
    const tiles = Array.from({ length: width * height }, (_, i) => {
      const x = i % width;
      const y = Math.floor(i / width) - down;
      return y < 0 || x >= level.width ? TILE.EMPTY : level.tiles[y * level.width + x];
    });
    const move = ([x, y]) => [Math.min(x, 2 * width), clamp(y + 2 * down, 0, 2 * height)];
    const hazards = level.hazards.map((burr) => ({ ...burr, a: move(burr.a), b: move(burr.b) }));
    this.level = { ...level, width, height, tiles, hazards };
    this.#changed();
  }

  /** The burr end near a point in half tiles: { index, end } or undefined. */
  #handleAt(x, y) {
    let best;
    this.level.hazards.forEach((burr, index) => {
      for (const end of ["b", "a"]) {
        const reach = Math.hypot(burr[end][0] - x, burr[end][1] - y);
        if (reach < HANDLE_REACH && !(best?.reach <= reach)) best = { index, end, reach };
      }
    });
    return best;
  }

  #pointers(canvas) {
    let stroke = null;
    const place = (event) => {
      const box = canvas.getBoundingClientRect();
      const unit = box.width / canvas.width;
      return { x: (event.clientX - box.left) / unit / TILE_PX - EDGE.x, y: (event.clientY - box.top) / unit / TILE_PX - EDGE.top };
    };
    const half = ({ x, y }) => [
      Math.min(2 * this.level.width, Math.max(0, Math.round(x * 2))), Math.min(2 * this.level.height, Math.max(0, Math.round(y * 2))),
    ];
    canvas.addEventListener("pointerdown", (event) => {
      if (this.#tool.id === "hand" || stroke) return;
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      const at = place(event);
      const erase = event.button === 2;
      if (this.#tool.id === "burr" && !erase) {
        const point = half(at);
        const handle = this.#handleAt(...point);
        if (!handle && this.level.hazards.length >= LIMITS.MAX_HAZARDS) return this.#say(`A level has at most ${LIMITS.MAX_HAZARDS} burrs.`);
        this.#before();
        if (!handle) {
          this.level.hazards.push({ a: point, b: [Math.min(2 * this.level.width, point[0] + 8), point[1]], period: 120, phase: 0 });
        }
        stroke = { burr: handle?.index ?? this.level.hazards.length - 1, end: handle?.end ?? "a", id: event.pointerId };
        this.#burr = stroke.burr;
        this.#dirty = true;
        return this.#showBurr();
      }
      this.#before();
      stroke = { tile: erase ? TILE.EMPTY : this.#tool.tile, last: at, id: event.pointerId };
      if (this.#tool.id === "burr") {
        const handle = this.#handleAt(...half(at));
        if (handle) this.level.hazards.splice(handle.index, 1);
        this.#burr = -1;
        stroke.tile = undefined;
        this.#dirty = true;
      } else this.#paint(Math.floor(at.x), Math.floor(at.y), stroke.tile);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (stroke?.id !== event.pointerId) return;
      const at = place(event);
      if (stroke.burr !== undefined) {
        this.level.hazards[stroke.burr][stroke.end] = half(at);
        this.#dirty = true;
      } else if (stroke.tile !== undefined) {
        // Fill the gaps a fast stroke leaves between two events.
        const steps = Math.ceil(Math.max(Math.abs(at.x - stroke.last.x), Math.abs(at.y - stroke.last.y)) * 2) || 1;
        for (let n = 1; n <= steps; n++) {
          const t = n / steps;
          this.#paint(Math.floor(stroke.last.x + (at.x - stroke.last.x) * t), Math.floor(stroke.last.y + (at.y - stroke.last.y) * t), stroke.tile);
        }
        stroke.last = at;
      }
    });
    const end = (event) => {
      if (stroke?.id !== event.pointerId) return;
      stroke = null;
      if (this.#undo.at(-1) === JSON.stringify(this.level)) this.#undo.pop(); // nothing changed
      this.#changed();
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  // --- the page -------------------------------------------------------------

  #build() {
    const number = (label, max, min, onchange) => {
      const input = h("input", { type: "number", min, max, onchange });
      return [h("label", {}, label, input), input];
    };
    const [widthLabel, width] = number("Width", LIMITS.MAX_WIDTH, LIMITS.MIN_WIDTH, () => this.#resize(Number(width.value), this.level.height));
    const [heightLabel, height] = number("Height", LIMITS.MAX_HEIGHT, LIMITS.MIN_HEIGHT, () => this.#resize(this.level.width, Number(height.value)));
    const name = h("input", { type: "text", maxLength: LIMITS.MAX_NAME, size: 18, onchange: () => {
      this.#before();
      this.level.name = name.value.replace(/[^ -~]/g, "").trim().slice(0, LIMITS.MAX_NAME);
      this.#changed();
    } });
    const drafts = h("select", { "aria-label": "Your drafts", onchange: () => this.#open(this.drafts.find(({ id }) => id === drafts.value)) });
    const file = h("input", { type: "file", accept: ".txt,text/plain", hidden: true, onchange: () => this.#import(file) });
    const canvas = h("canvas", { "aria-label": "The level you are drawing" });
    const zoom = h("select", { onchange: () => { this.#dirty = true; } }, [0, 1, 1.5, 2, 3].map((n) => h("option", { value: n }, n ? `${n}×` : "Fit")));
    const undo = button("Undo", () => this.undo(), { title: "Ctrl or Cmd + Z" });
    const redo = button("Redo", () => this.redo(), { title: "Ctrl or Cmd + Shift + Z" });
    const play = button("Try it", () => this.app.testDraft(), { class: "main" });
    const publish = button("Publish…", () => this.app.publishDraft());
    const status = h("p", { class: "status", role: "status" });
    const burrRow = h("div", { class: "row", hidden: true });
    this.fields = { width, height, name, drafts, undo, redo, play, publish, status, zoom, burrRow, canvas };

    const palette = h("div", { class: "row palette", role: "toolbar", "aria-label": "What to paint" }, TOOLS.map((tool) =>
      h("button", { type: "button", "data-tool": tool.id, "aria-pressed": String(tool === this.#tool), onclick: () => this.#choose(tool) }, tool.icon(), tool.label)));
    this.palette = palette;
    $("editor").append(
      h("div", { class: "row" }, play, publish, undo, redo, h("label", {}, "Name", name), widthLabel, heightLabel, h("label", {}, "Zoom", zoom)),
      palette, burrRow,
      h("div", { class: "view" }, canvas), status,
      h("div", { class: "row" }, h("label", {}, "Draft", drafts),
        button("New", () => { this.#open(this.#newDraft(STARTER)); }),
        button("Delete", (event) => this.#delete(event.currentTarget)),
        button("Save as a file", () => this.#export()), button("Open a file", () => file.click()), file));
    this.#pointers(canvas);
    window.addEventListener("keydown", (event) => {
      if (!$("make").open || !(event.ctrlKey || event.metaKey) || event.target.matches("input, textarea")) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) this.redo();
      else this.undo();
    });
    new ResizeObserver(() => { this.#dirty = true; }).observe(canvas.parentElement);
    const loop = () => {
      requestAnimationFrame(loop);
      if (this.#dirty && $("make").open) this.#draw();
    };
    requestAnimationFrame(loop);
  }

  #choose(tool) {
    this.#tool = tool;
    for (const element of this.palette.children) element.setAttribute("aria-pressed", String(element.dataset.tool === tool.id));
    this.fields.canvas.style.touchAction = tool.id === "hand" ? "auto" : "none";
    this.fields.canvas.style.cursor = tool.id === "hand" ? "auto" : "crosshair";
    if (tool.id === "burr") this.#say("Click to place a burr, then drag its two ends. It travels between them.");
    this.#dirty = true;
    this.#showBurr();
  }

  /** Controls for the selected burr. */
  #showBurr() {
    const { burrRow } = this.fields;
    const burr = this.#tool.id === "burr" && this.level.hazards[this.#burr];
    burrRow.hidden = !burr;
    if (!burr) return;
    const change = (edit) => { this.#before(); edit(); this.#changed(); };
    const trip = h("input", { type: "number", min: 0.1, max: 60, step: 0.1, value: (burr.period / 60).toFixed(1), onchange: () => change(() => {
      burr.period = Math.min(3600, Math.max(2, Math.round((Number(trip.value) || 2) * 30) * 2));
      burr.phase %= burr.period;
    }) });
    const start = h("input", { type: "number", min: 0, max: 99, step: 1, value: Math.round((burr.phase / burr.period) * 100), onchange: () => change(() => {
      burr.phase = Math.min(burr.period - 1, Math.max(0, Math.round((burr.period * (Number(start.value) || 0)) / 100)));
    }) });
    burrRow.replaceChildren(
      h("label", {}, "There and back, seconds", trip), h("label", {}, "Starts this far along, %", start),
      button("Remove this burr", () => change(() => { this.level.hazards.splice(this.#burr, 1); this.#burr = -1; })));
  }

  #delete(element) {
    if (element.dataset.sure !== "yes") {
      element.dataset.sure = "yes";
      element.textContent = "Really delete?";
      setTimeout(() => { element.dataset.sure = ""; element.textContent = "Delete"; }, 3000);
      return;
    }
    element.dataset.sure = "";
    element.textContent = "Delete";
    this.drafts.splice(this.drafts.indexOf(this.draft), 1);
    this.#open(this.drafts[0] ?? this.#newDraft(STARTER));
  }
  #export() {
    const url = URL.createObjectURL(new Blob([toText(this.bytes)], { type: "text/plain" }));
    h("a", { href: url, download: `${this.level.name.replace(/[^\w-]+/g, "-").toLowerCase() || "level"}.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  async #import(input) {
    const [chosen] = input.files;
    input.value = "";
    if (!chosen) return;
    try {
      this.#open(this.#newDraft(fromText(await chosen.text())));
    } catch (error) {
      this.#say(error.message);
    }
  }

  /** The largest scale, in quarters, that shows the whole level; a long one scrolls instead of shrinking. */
  #fit(width, height) {
    const { clientWidth, clientHeight } = this.fields.canvas.parentElement;
    const high = Math.floor((clientHeight / height) * 4) / 4;
    const wide = Math.floor((clientWidth / width) * 4) / 4;
    return Math.min(3, Math.max(1, Math.min(high, wide)));
  }

  #draw() {
    this.#dirty = false;
    const { level, fields: { canvas, zoom } } = this;
    const width = (level.width + 2 * EDGE.x) * TILE_PX;
    const height = (level.height + EDGE.top + EDGE.bottom) * TILE_PX;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const scale = Number(zoom.value) || this.#fit(width, height);
    canvas.style.width = `${width * scale}px`;
    canvas.style.height = `${height * scale}px`;
    const context = canvas.getContext("2d");
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = "#8aa4b8";
    context.fillRect(0, 0, width, height);
    context.drawImage(paintGround(level, EDGE), 0, 0);
    context.translate(EDGE.x * TILE_PX, EDGE.top * TILE_PX);
    context.fillStyle = "rgb(25 26 36 / .13)";
    for (let x = 1; x < level.width; x++) context.fillRect(x * TILE_PX, 0, 1, level.height * TILE_PX);
    for (let y = 1; y < level.height; y++) context.fillRect(0, y * TILE_PX, level.width * TILE_PX, 1);
    level.tiles.forEach((tile, i) => {
      const x = (i % level.width) * TILE_PX;
      const y = Math.floor(i / level.width) * TILE_PX;
      if (tile === TILE.SPRING) drawSpring(context, x, y, 0);
      if (tile === TILE.STAR) drawFirefly(context, x, y, 0, 0);
      if (tile === TILE.GOAL) drawLantern(context, x, y, 0, 0);
      if (tile === TILE.SPAWN) context.drawImage(BEAR.idle, x - 1, y - 1);
    });
    level.hazards.forEach(({ a, b }, index) => {
      const [ax, ay, bx, by] = [...a, ...b].map((n) => n * 8);
      context.strokeStyle = COLOR.red;
      context.setLineDash([3, 3]);
      context.beginPath();
      context.moveTo(ax, ay);
      context.lineTo(bx, by);
      context.stroke();
      context.setLineDash([]);
      context.drawImage(BURR[0], ax - 10, ay - 10);
      context.strokeStyle = index === this.#burr ? COLOR.gold : COLOR.white;
      context.lineWidth = 2;
      context.strokeRect(bx - 5, by - 5, 10, 10);
      if (index === this.#burr) context.strokeRect(ax - 10, ay - 10, 20, 20);
      context.lineWidth = 1;
    });
  }
}
