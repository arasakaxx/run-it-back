// A level as a text file people can read, edit and share. The same signs as in
// levels/levels.mjs: . empty, # solid, ^ spike, G goal, S spawn, - one-way,
// o spring, * star. One "burr" line per moving hazard, in half tiles.
import { decodeLevel, levelFromArt, levelToArt } from "../vendor/engine.mjs";

const TITLE = "Run It Back level 1";
const LONGEST = 20_000; // characters; the largest level needs about 3,000

export function toText(bytes) {
  const { name, hazards } = decodeLevel(bytes);
  return [
    TITLE, `name: ${name}`,
    ...hazards.map(({ a, b, period, phase }) => `burr: ${a.join(",")} to ${b.join(",")} period ${period} phase ${phase}`),
    "", ...levelToArt(bytes), "",
  ].join("\n");
}

/** Text -> level bytes. Throws an Error with a plain message if it is not a level. */
export function fromText(text) {
  if (text.length > LONGEST) throw new Error("This file is too long to be a level.");
  const lines = text.split(/\r?\n/).map((line) => line.trimEnd());
  if (lines[0]?.trim() !== TITLE) throw new Error(`This is not a level file: its first line should be "${TITLE}".`);
  let name = "";
  const hazards = [];
  const rows = [];
  for (const line of lines.slice(1)) {
    const burr = /^burr: (\d+),(\d+) to (\d+),(\d+) period (\d+) phase (\d+)$/.exec(line);
    if (line.startsWith("name:")) name = line.slice(5).trim();
    else if (burr) {
      const [ax, ay, bx, by, period, phase] = burr.slice(1).map(Number);
      if ([ax, ay, bx, by].some((n) => n > 255) || period > 65535 || phase > 65535) throw new Error(`A number is too large in "${line}".`);
      hazards.push({ a: [ax, ay], b: [bx, by], period, phase });
    } else if (line) rows.push(line);
  }
  if (rows.length === 0) throw new Error("There is no level in this file.");
  if (rows.length > 24 || rows.some((row) => row.length > 96) || hazards.length > 8 || !/^[ -~]{0,24}$/.test(name)) {
    throw new Error("This level is larger than a level may be, or its name is too long.");
  }
  return levelFromArt(rows, { name, hazards });
}
