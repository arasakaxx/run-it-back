#!/usr/bin/env node
// Draws the game's own pixel font: 5x7 capitals, digits and signs, written as a
// TrueType file. Lower-case letters use the capital shapes.
//
//   node web/tools/make-font.mjs      writes web/pixel.ttf
import { writeFileSync } from "node:fs";

/** Seven rows from the top, two hex digits each; the low five bits are pixels. */
const GLYPHS = {
  A: "0E11111F111111", B: "1E11111E11111E", C: "0E11101010110E", D: "1E11111111111E",
  E: "1F10101E10101F", F: "1F10101E101010", G: "0E11101711110F", H: "1111111F111111",
  I: "0E04040404040E", J: "0702020202120C", K: "11121418141211", L: "1010101010101F",
  M: "111B1515111111", N: "11111915131111", O: "0E11111111110E", P: "1E11111E101010",
  Q: "0E11111115120D", R: "1E11111E141211", S: "0F10100E01011E", T: "1F040404040404",
  U: "1111111111110E", V: "11111111110A04", W: "1111111515150A", X: "11110A040A1111",
  Y: "1111110A040404", Z: "1F01020408101F",
  0: "0E11131519110E", 1: "040C040404040E", 2: "0E11010204081F", 3: "1F02040201110E",
  4: "02060A121F0202", 5: "1F101E0101110E", 6: "0608101E11110E", 7: "1F010204080808",
  8: "0E11110E11110E", 9: "0E11110F01020C",
  " ": "00000000000000", ".": "00000000000C0C", ",": "000000000C0408", ":": "000C0C000C0C00",
  "!": "04040404040004", "?": "0E110102040004", "-": "0000001F000000", "+": "0004041F040400",
  "/": "00010204081000", "'": "0C040800000000", '"': "0A0A0A00000000", "(": "02040808080402",
  ")": "08040202020408", "#": "0A0A1F0A1F0A0A", "%": "18190204081303", "&": "0C12140815120D",
  "=": "00001F001F0000", "<": "02040810080402", ">": "08040201020408", "*": "0004150E150400",
  _: "0000000000001F", "\u00d7": "00110A040A1100", "\u00b7": "00000004000000",
  "\u2190": "0004081F080400", "\u2192": "0004021F020400", "\u2191": "040E1504040400",
};
const PIXEL = 125; // font units; 8 pixels make the em, so 16px text has 2px pixels
const EM = 8 * PIXEL;
const FIXED_WIDTH = /[0-9+]/;

const glyphs = [outline(".notdef", "1F11111111111F"), ...Object.entries(GLYPHS).map(([c, hex]) => outline(c, hex))];
const codes = new Map();
glyphs.forEach(({ char }, index) => {
  if (char.length > 1) return;
  codes.set(char.codePointAt(0), index);
  if (/[A-Z]/.test(char)) codes.set(char.toLowerCase().codePointAt(0), index);
});

/** One rectangle per horizontal run of pixels. */
function outline(char, hex) {
  const rows = hex.match(/../g).map((row) => parseInt(row, 16));
  const used = rows.reduce((all, row) => all | row, 0);
  let left = 0;
  let width = 5;
  if (char === " ") width = 3;
  else if (!FIXED_WIDTH.test(char) && char.length === 1) {
    while (!(used & (16 >> left))) left++;
    width = 5 - left;
    while (!(used & (1 << (left + width > 5 ? 0 : 5 - left - width)))) width--;
  }
  const boxes = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < 5; x++) {
      if (!(row & (16 >> x))) continue;
      const from = x;
      while (x < 4 && row & (16 >> (x + 1))) x++;
      boxes.push([from - left, 6 - y, x + 1 - left, 7 - y].map((n) => n * PIXEL));
    }
  });
  return { char, boxes, advance: (width + 1) * PIXEL };
}

const u16 = (...values) => Buffer.concat(values.map((v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; }));
const u32 = (...values) => Buffer.concat(values.map((v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }));
const pad = (buffer) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4)]);

function glyf({ boxes }) {
  if (boxes.length === 0) return Buffer.alloc(0);
  const xs = boxes.flatMap(([x0, , x1]) => [x0, x1]);
  const ys = boxes.flatMap(([, y0, , y1]) => [y0, y1]);
  const points = boxes.flatMap(([x0, y0, x1, y1]) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]]);
  const deltas = (axis) => u16(...points.map((p, i) => p[axis] - (i ? points[i - 1][axis] : 0)));
  return pad(Buffer.concat([
    u16(boxes.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)),
    u16(...boxes.map((_, i) => 4 * i + 3)), u16(0),
    Buffer.alloc(points.length, 1), // every point is on the curve, with 16-bit deltas
    deltas(0), deltas(1),
  ]));
}

function cmap() {
  // Format 4 with one segment per character, which is plain and small enough.
  const entries = [...codes].sort((a, b) => a[0] - b[0]);
  const segments = [...entries, [0xffff, 0]];
  const count = segments.length;
  const log = Math.floor(Math.log2(count));
  const search = 2 * 2 ** log;
  const body = Buffer.concat([
    u16(count * 2, search, log, count * 2 - search),
    u16(...segments.map(([code]) => code)), u16(0),
    u16(...segments.map(([code]) => code)),
    u16(...segments.map(([code, glyph]) => (code === 0xffff ? 1 : glyph - code))),
    u16(...segments.map(() => 0)),
  ]);
  return Buffer.concat([u16(0, 1, 3, 1), u32(12), u16(4, body.length + 6, 0), body]);
}

function names() {
  const strings = { 1: "Run It Back Pixel", 2: "Regular", 3: "Run It Back Pixel 1", 4: "Run It Back Pixel", 5: "Version 1.0", 6: "RunItBackPixel" };
  const texts = Object.entries(strings).map(([id, text]) => [Number(id), Buffer.from(text, "utf16le").swap16()]);
  let at = 0;
  const records = texts.map(([id, text]) => {
    const record = u16(3, 1, 0x409, id, text.length, at);
    at += text.length;
    return record;
  });
  return Buffer.concat([u16(0, texts.length, 6 + 12 * texts.length), ...records, ...texts.map(([, text]) => text)]);
}

const shapes = glyphs.map(glyf);
const offsets = shapes.reduce((all, shape) => [...all, all.at(-1) + shape.length], [0]);
const advances = glyphs.map(({ advance }) => advance);
const chars = [...codes.keys()];
const [ASCENT, DESCENT] = [EM - PIXEL + PIXEL, PIXEL];
const tables = {
  "OS/2": Buffer.concat([
    u16(4, Math.round(advances.reduce((a, b) => a + b) / advances.length), 400, 5, 0),
    u16(650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0), Buffer.alloc(10), u32(1, 0, 0, 0), Buffer.from("RIBK"),
    u16(0x40, Math.min(...chars), Math.max(...chars), ASCENT, -DESCENT, 0, ASCENT, DESCENT),
    u32(1, 0), u16(5 * PIXEL, 7 * PIXEL, 0, 32, 1),
  ]),
  cmap: cmap(),
  glyf: Buffer.concat(shapes),
  head: Buffer.concat([
    u32(0x10000, 0x10000, 0, 0x5f0f3cf5), u16(3, EM), Buffer.alloc(16),
    u16(0, 0, 5 * PIXEL, 7 * PIXEL, 0, 8, 2, 1, 0),
  ]),
  hhea: Buffer.concat([
    u32(0x10000), u16(ASCENT, -DESCENT, 0, Math.max(...advances), 0, 0, 5 * PIXEL, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length),
  ]),
  hmtx: Buffer.concat(glyphs.map(({ advance, boxes }) => u16(advance, Math.min(...boxes.map(([x]) => x), EM) % EM))),
  loca: u32(...offsets),
  maxp: Buffer.concat([
    u32(0x10000),
    u16(glyphs.length, 4 * Math.max(...glyphs.map((g) => g.boxes.length)), Math.max(...glyphs.map((g) => g.boxes.length)), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0),
  ]),
  name: names(),
  post: u32(0x30000, 0, 0, 0, 0, 0, 0, 0),
};

function checksum(buffer) {
  let sum = 0;
  const padded = pad(buffer);
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

function assemble() {
  const tags = Object.keys(tables);
  const log = Math.floor(Math.log2(tags.length));
  let at = 12 + 16 * tags.length;
  const directory = tags.map((tag) => {
    const entry = Buffer.concat([Buffer.from(tag), u32(checksum(tables[tag]), at, tables[tag].length)]);
    at += pad(tables[tag]).length;
    return entry;
  });
  return Buffer.concat([
    u32(0x10000), u16(tags.length, 16 * 2 ** log, log, 16 * (tags.length - 2 ** log)),
    ...directory, ...tags.map((tag) => pad(tables[tag])),
  ]);
}
tables.head.writeUInt32BE((0xb1b0afba - checksum(assemble())) >>> 0, 8);

const target = new URL("../pixel.ttf", import.meta.url);
writeFileSync(target, assemble());
console.log(`web/pixel.ttf: ${glyphs.length} glyphs, ${assemble().length} bytes`);
