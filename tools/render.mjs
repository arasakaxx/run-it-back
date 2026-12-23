#!/usr/bin/env node
// Draws a level, and optionally runs of it, as a PNG. No dependencies.
//
//   node tools/render.mjs "First Lantern" out.png          level and both runs
//
// Orange is the first run (the opening record), blue the second (the fast one).
// Rings mark jump presses; numbers count the seconds. Moving hazards are drawn
// where they are at tick 0, with their path and turning points.
import { crc32, deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { BUTTON, decodeInputs, decodeLevel, loadEngine } from "../engine-web/engine.mjs";
import { TILE } from "./lib/snapshot.mjs";
import { changes, record } from "./human.mjs";

const PX = 16;
const DIGITS = { // 3 by 5 pixels, row by row
  0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111",
  4: "101101111001001", 5: "111100111001111", 6: "111100111101111", 7: "111001001001001",
  8: "111101111101111", 9: "111101111001111",
};
const INK = {
  sky: [22, 26, 46], grid: [30, 35, 58], solid: [74, 84, 110], top: [122, 164, 120],
  spike: [226, 84, 84], goal: [255, 206, 84], spawn: [96, 200, 255], oneWay: [196, 150, 96],
  spring: [120, 230, 140], star: [255, 240, 130], hazard: [255, 70, 110], rail: [130, 60, 84],
};
export const RUN_INK = [[255, 150, 50], [90, 170, 255]];

/** A small canvas. Coordinates are pixels; anything outside is ignored. */
class Canvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 3);
  }
  dot(x, y, ink) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.data.set(ink, (y * this.width + x) * 3);
  }
  box(x, y, w, h, ink) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, ink);
  }
  line(x0, y0, x1, y1, ink, thick = 1) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= steps; i++) {
      this.box(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, thick, thick, ink);
    }
  }
  ring(x, y, r, ink) {
    for (let a = 0; a < 64; a++) {
      this.box(x + r * Math.cos(a / 10.2), y + r * Math.sin(a / 10.2), 2, 2, ink);
    }
  }
  number(n, x, y, ink) {
    [...String(n)].forEach((digit, k) => {
      this.box(x + k * 8 - 1, y - 1, 8, 12, INK.sky);
      [...DIGITS[digit]].forEach((on, i) => {
        if (on === "1") this.box(x + k * 8 + (i % 3) * 2, y + Math.floor(i / 3) * 2, 2, 2, ink);
      });
    });
  }
  png() {
    const chunk = (type, body) => {
      const out = Buffer.alloc(12 + body.length);
      out.writeUInt32BE(body.length, 0);
      out.write(type, 4, "latin1");
      Buffer.from(body).copy(out, 8);
      out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
      return out;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(this.width, 0);
    header.writeUInt32BE(this.height, 4);
    header.set([8, 2, 0, 0, 0], 8); // 8 bits per channel, RGB
    const rows = Buffer.alloc(this.height * (1 + this.width * 3));
    for (let y = 0; y < this.height; y++) {
      rows.set(this.data.subarray(y * this.width * 3, (y + 1) * this.width * 3), y * (1 + this.width * 3) + 1);
    }
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

/** PNG bytes. `runs` are input logs; `above` adds empty rows for high jumps. */
export function render(engine, level, runs = [], { above = 1 } = {}) {
  const { width, height, tiles, hazards } = decodeLevel(level);
  const canvas = new Canvas(width * PX, (height + above) * PX);
  const top = above * PX;
  canvas.box(0, 0, canvas.width, canvas.height, INK.sky);
  for (let x = 0; x < width; x += 8) canvas.box(x * PX, 0, 1, canvas.height, INK.grid);
  tiles.forEach((tile, i) => {
    const col = i % width;
    const x = col * PX;
    const y = Math.floor(i / width) * PX + top;
    const open = i < width || tiles[i - width] !== TILE.SOLID;
    if (tile === TILE.SOLID) {
      canvas.box(x, y, PX, PX, INK.solid);
      if (open) canvas.box(x, y, PX, 3, INK.top);
    } else if (tile === TILE.SPIKE) {
      const down = i >= width && tiles[i - width] === TILE.SOLID && tiles[i + width] !== TILE.SOLID;
      for (let j = 0; j < 12; j++) {
        const half = Math.floor(j / 3);
        for (const c of [4, 12]) canvas.box(x + c - half, y + (down ? 11 - j : 4 + j), 2 * half + 1, 1, INK.spike);
      }
    } else if (tile === TILE.GOAL) {
      canvas.box(x + 2, y + 1, 12, 14, INK.goal);
      canvas.box(x + 5, y + 4, 6, 8, [255, 245, 200]);
    } else if (tile === TILE.SPAWN) {
      canvas.box(x + 3, y + 2, 10, 14, INK.spawn);
    } else if (tile === TILE.ONE_WAY) {
      canvas.box(x, y, PX, 4, INK.oneWay);
    } else if (tile === TILE.SPRING) {
      canvas.box(x + 1, y + 8, 14, 3, INK.spring);
      canvas.box(x + 5, y + 11, 6, 5, INK.spring);
    } else if (tile === TILE.STAR) {
      for (let j = -6; j <= 6; j++) canvas.box(x + 8 - (6 - Math.abs(j)), y + 8 + j, 13 - 2 * Math.abs(j), 1, INK.star);
    }
  });
  const sim = engine.play(level);
  sim.hazards(0).forEach(({ x, y }, i) => {
    const { a, b } = hazards[i];
    canvas.line(a[0] * 8, a[1] * 8 + top, b[0] * 8, b[1] * 8 + top, INK.rail, 2);
    for (const [hx, hy] of [a, b]) canvas.box(hx * 8 - 6, hy * 8 - 6 + top, 12, 12, INK.rail);
    canvas.box(x / 256 - 6, y / 256 - 6 + top, 12, 12, INK.hazard);
  });
  runs.toReversed().forEach((log, back) => {
    const which = runs.length - 1 - back;
    const ink = RUN_INK[which];
    const masks = decodeInputs(log);
    const at = record(engine, level, masks).map(({ x, y }) => [x / 256 + 5, y / 256 + 7 + top]);
    for (let t = 1; t < at.length; t++) canvas.line(...at[t - 1], ...at[t], ink, 2);
    for (const t of changes(masks)) {
      if (masks[t] & BUTTON.JUMP && !(masks[t - 1] & BUTTON.JUMP) && at[t]) canvas.ring(...at[t], 5, ink);
    }
    for (let t = 60; t < at.length; t += 60) {
      canvas.number(t / 60, at[t][0] - 3, at[t][1] - (which ? -10 : 22), ink);
    }
  });
  return canvas.png();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { SHIPPED } = await import("../levels/shipped.mjs");
  const [name, file] = process.argv.slice(2);
  const level = SHIPPED.find((l) => l.name === name);
  if (!level || !file) {
    console.error(`usage: node tools/render.mjs <level name> <file.png>\nLevels: ${SHIPPED.map((l) => l.name).join(", ")}`);
    process.exit(1);
  }
  const engine = await loadEngine();
  writeFileSync(file, render(engine, level.bytes, [level.opening, level.fast]));
}
