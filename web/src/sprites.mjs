// Every sprite in the game, drawn here by hand as rows of letters.
// Colour rule: red hurts, gold is wanted, blue-green helps you jump.
export const COLOR = Object.freeze({
  fur: "#191a24", shade: "#343a52", white: "#fdf6e3", tan: "#c98f5f", nose: "#0b0b11",
  gold: "#f6b93b", goldLight: "#ffe08a", goldDark: "#b9771c",
  red: "#e0492f", redLight: "#ff9a76", redDark: "#7e2030",
  aqua: "#48c9b0", aquaLight: "#b4f3e4", aquaDark: "#1f7a70",
  wood: "#c08a52", woodLight: "#e8bd84", woodDark: "#6d4526",
  rock: "#33415a", rockDark: "#242f45", rockLight: "#465875",
  moss: "#6fae6b", mossLight: "#b3dd8b", mossDark: "#3f7a58",
});
const LETTERS = {
  K: COLOR.fur, S: COLOR.shade, W: COLOR.white, T: COLOR.tan, N: COLOR.nose,
  G: COLOR.gold, L: COLOR.goldLight, D: COLOR.goldDark,
  R: COLOR.red, P: COLOR.redLight, M: COLOR.redDark,
  A: COLOR.aqua, Q: COLOR.aquaLight, B: COLOR.aquaDark,
  O: COLOR.wood, I: COLOR.woodLight, U: COLOR.woodDark,
};

export function canvasOf(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function paint(context, rows, x = 0, y = 0) {
  rows.forEach((row, dy) => {
    [...row].forEach((letter, dx) => {
      if (letter === ".") return;
      context.fillStyle = LETTERS[letter];
      context.fillRect(x + dx, y + dy, 1, 1);
    });
  });
}

function sprite(rows) {
  const canvas = canvasOf(rows[0].length, rows.length);
  paint(canvas.getContext("2d"), rows);
  return canvas;
}

/** The same picture with a one-pixel rim, so it reads on any background. */
function rimmed(source, color) {
  const canvas = canvasOf(source.width + 2, source.height + 2);
  const context = canvas.getContext("2d");
  for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) context.drawImage(source, dx, dy);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "source-over";
  context.drawImage(source, 1, 1);
  return canvas;
}

// --- the bear cub: a Formosan black bear, facing right ----------------------
const HEAD = [
  "..KK......KK..",
  ".KSSKKKKKKSSK.",
  ".KSKKKKKKKKSK.",
  "..KKKKKKKKKK..",
  ".KKKKKWKKKWKK.",
  ".KKKKKWKKKWKK.",
  ".KKKKKKTTTNTK.",
  "..KKKKKKTTTK..",
];
const HEAD_BLINK = HEAD.with(4, ".KKKKKKKKKKKK.").with(5, ".KKKKSSKKKSSK.");
const HEAD_HURT = HEAD.with(4, ".KKKKWKWKWKWK.").with(5, ".KKKKKWKKKWKK.");
const TORSO = [
  "..KWWKKKKWWK..",
  "..KKWWKKWWKK..",
  "..KKKWWWWKKK..",
  "..KKKKWWKKKK..",
];
const TORSO_ARMS_UP = [
  "KKKWWKKKKWWKKK",
  "KKKKWWKKWWKKKK",
  "..KKKWWWWKKK..",
  "..KKKKWWKKKK..",
];
const LEGS = {
  stand: ["..KKKK..KKKK..", "..KKK....KKK.."],
  wide: [".KKKK....KKKK.", ".KKK......KKK."],
  pass: ["...KKKKKKKK...", ".....KKKK....."],
  cross: ["..KKKK..KKK...", "...KKK.KKK...."],
  tuck: ["..KKKKKKKKKK..", "...KKK..KKK..."],
  dangle: ["..KKKK..KKKK..", "...KK....KK..."],
};

/** Frames are 16x16 with the feet on the bottom row, plus the rim. */
function bear(head, torso, legs, lift = 0) {
  const canvas = canvasOf(16, 16);
  const context = canvas.getContext("2d");
  paint(context, legs, 1, 14);
  paint(context, torso, 1, 10 - Math.min(lift, 1));
  if (lift) paint(context, ["..KKKKKKKKKK.."], 1, 13);
  paint(context, head, 1, 2 - lift);
  return canvas;
}

const BEAR_FRAMES = {
  idle: bear(HEAD, TORSO, LEGS.stand),
  breathe: bear(HEAD.toSpliced(3, 1), TORSO, LEGS.stand),
  blink: bear(HEAD_BLINK, TORSO, LEGS.stand),
  run0: bear(HEAD, TORSO, LEGS.wide, 1),
  run1: bear(HEAD, TORSO, LEGS.pass),
  run2: bear(HEAD, TORSO, LEGS.cross, 1),
  run3: bear(HEAD, TORSO, LEGS.pass),
  rise: bear(HEAD, TORSO_ARMS_UP, LEGS.tuck, 1),
  fall: bear(HEAD, TORSO_ARMS_UP, LEGS.dangle, 1),
  cheer: bear(HEAD_BLINK, TORSO_ARMS_UP, LEGS.stand, 1),
  hurt: bear(HEAD_HURT, TORSO_ARMS_UP, LEGS.dangle),
};
BEAR_FRAMES.breathe = shifted(BEAR_FRAMES.breathe);

/** Taking a row out of the head leaves a gap above; move the rest down. */
function shifted(source) {
  const canvas = canvasOf(16, 16);
  const context = canvas.getContext("2d");
  context.drawImage(source, 0, 0, 16, 9, 0, 1, 16, 9);
  context.drawImage(source, 0, 9, 16, 7, 0, 9, 16, 7);
  return canvas;
}

const mapFrames = (frames, change) =>
  Object.fromEntries(Object.entries(frames).map(([name, frame]) => [name, change(frame)]));

/** The ghost is the same cub in moonlight: one pale colour, light rim. */
function moonlit(frame) {
  const canvas = canvasOf(frame.width, frame.height);
  const context = canvas.getContext("2d");
  context.drawImage(frame, 0, 0);
  const pixels = context.getImageData(0, 0, 16, 16);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const light = (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3;
    const [r, g, b] = light > 150 ? [255, 255, 255] : light > 90 ? [150, 214, 226] : [92, 158, 190];
    pixels.data.set([r, g, b], i);
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

export const BEAR = mapFrames(BEAR_FRAMES, (frame) => rimmed(frame, COLOR.white));
export const GHOST = mapFrames(BEAR_FRAMES, (frame) => rimmed(moonlit(frame), "#dffaff"));

/** The frame for a state. `time` in seconds drives only the idle loop. */
export function poseOf(state, time) {
  if (!state.grounded) return state.vy < 0 ? "rise" : "fall";
  if (Math.abs(state.vx) > 60) return `run${Math.floor(state.x / 256 / 9) & 3}`;
  const beat = time % 4;
  if (beat > 3.85) return "blink";
  return beat % 1.4 > 0.7 ? "breathe" : "idle";
}

// --- things in the level -----------------------------------------------------
/** A firefly: the engine's "star" tile. Its glow is drawn around it, not into it. */
export const FIREFLY = sprite([
  "..WW..WW..",
  ".WWWWWWWW.",
  "..WWKKWW..",
  "...DGGD...",
  "..DGLLGD..",
  "..GLWWLG..",
  "..GLWWLG..",
  "..DGLLGD..",
  "...DGGD...",
]);
export function drawFirefly(context, x, y, time, n) {
  const glow = 0.75 + 0.25 * Math.sin(time * 4 + n * 2);
  disc(context, x + 8, y + 9, 8, COLOR.goldLight, 0.22 * glow);
  disc(context, x + 8, y + 9, 6, COLOR.goldLight, 0.3 * glow);
  context.drawImage(FIREFLY, x + 3, y + 4);
}

const ARROW = rimmed(sprite([
  "....L....",
  "...LL....",
  "..LGG....",
  ".LGGGGGGG",
  "LGGGGGGGG",
  ".DGGGGGGG",
  "..DGG....",
  "...DD....",
  "....D....",
]), COLOR.fur);
const ARROW_UP = rimmed(sprite([
  "LLLLLLL..",
  "LGGGGD...",
  "LGGGD....",
  "LGGGGD...",
  "LGDGGGD..",
  "LD.DGGGD.",
  "L...DGGGD",
  ".....DGD.",
  "......D..",
]), COLOR.fur);
/** An arrow centred on x, y: to the left or the right, and slanting up or not. */
export function drawArrow(context, x, y, { left, up }) {
  context.save();
  context.translate(x, y);
  if (!left) context.scale(-1, 1);
  context.drawImage(up ? ARROW_UP : ARROW, -5, -5);
  context.restore();
}

/** A round patch made of whole pixels. */
function disc(context, x, y, radius, color, alpha) {
  const before = context.globalAlpha;
  context.globalAlpha = before * alpha;
  context.fillStyle = color;
  for (let dy = -radius; dy < radius; dy++) {
    const half = Math.round(Math.sqrt(radius ** 2 - (dy + 0.5) ** 2));
    context.fillRect(x - half, y + dy, half * 2, 1);
  }
  context.globalAlpha = before;
}

export const BURR = [0, 1].map((turn) => {
  const canvas = canvasOf(20, 20);
  const context = canvas.getContext("2d");
  const dot = (x, y, size, color) => {
    context.fillStyle = color;
    context.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
  };
  for (let n = 0; n < 10; n++) {
    const angle = ((n + turn / 2) / 10) * Math.PI * 2;
    for (let r = 5; r <= 9; r++) {
      dot(10 + Math.cos(angle) * r, 10 + Math.sin(angle) * r, r < 7 ? 3 : r < 9 ? 2 : 1, r < 8 ? COLOR.red : COLOR.redLight);
    }
  }
  for (let y = -6; y <= 6; y++) {
    for (let x = -6; x <= 6; x++) {
      const r = Math.hypot(x, y);
      if (r < 6.3) dot(10.5 + x, 10.5 + y, 1, r > 5.2 ? COLOR.red : COLOR.redDark);
    }
  }
  context.fillStyle = COLOR.redLight;
  context.fillRect(7, 7, 2, 2);
  return canvas;
});

/** The spring's pad and coil; `stretch` 0 (pressed) to 1 (thrown out). */
export function drawSpring(context, x, y, stretch) {
  const top = Math.round(9 - stretch * 7);
  context.fillStyle = COLOR.aquaDark;
  context.fillRect(x + 2, y + 14, 12, 2);
  for (let row = top + 3, n = 0; row < 14; row += 2, n++) {
    context.fillStyle = n % 2 ? COLOR.aquaDark : COLOR.aqua;
    context.fillRect(x + 4 + (n % 2), y + row, 8, 1);
  }
  context.fillStyle = COLOR.aquaDark;
  context.fillRect(x + 1, y + top, 14, 3);
  context.fillStyle = COLOR.aqua;
  context.fillRect(x + 1, y + top, 14, 2);
  context.fillStyle = COLOR.aquaLight;
  context.fillRect(x + 2, y + top, 12, 1);
}

const LANTERN = [
  ".......SS.......",
  "......SHHS......",
  "....SSHHHHSS....",
  "..SSHHHHHHHHSS..",
  ".SHHHHHHHHHHHHS.",
  ".SSSSSSSSSSSSSS.",
  "...SwwwSSwwwS...",
  "...SwwwSSwwwS...",
  "...SwwwSSwwwS...",
  "...SwwwSSwwwS...",
  "...SwwwSSwwwS...",
  "..SHHHHHHHHHHS..",
  "..SSSSSSSSSSSS..",
  ".....SHHHHS.....",
  ".....SHHHHS.....",
  ".....SHHHHS.....",
  ".....SHHHHS.....",
  ".....SHHHHS.....",
  "...SSHHHHHHSS...",
  "..SHHHHHHHHHHS..",
  "..SSSSSSSSSSSS..",
];
const STONE = { S: "#565f70", H: "#8b95a3", w: "#232a3a" };
const LIT = { S: "#6b5a4d", H: "#b9a78d", w: "#ffd86b" };

/**
 * The goal: a stone trail lantern. It is dark, with one empty ring over it for
 * each firefly still missing, until the last one is in; then it lights up.
 */
export function drawLantern(context, x, y, missing, time) {
  const top = y + 16 - LANTERN.length;
  const lit = missing === 0;
  if (lit) {
    const glow = 0.8 + 0.2 * Math.sin(time * 3);
    disc(context, x + 8, top + 8, 22, COLOR.goldLight, 0.16 * glow);
    disc(context, x + 8, top + 8, 15, COLOR.goldLight, 0.22 * glow);
  }
  const colors = lit ? LIT : STONE;
  LANTERN.forEach((row, dy) => [...row].forEach((letter, dx) => {
    if (letter === ".") return;
    context.fillStyle = colors[letter];
    context.fillRect(x + dx, top + dy, 1, 1);
  }));
  if (lit) {
    context.fillStyle = COLOR.white;
    context.fillRect(x + 5, top + 8, 1, 2);
    context.fillRect(x + 10, top + 8, 1, 2);
  }
  for (let n = 0; n < missing; n++) {
    const left = Math.round(x + 8 - missing * 3 + n * 6);
    context.fillStyle = COLOR.fur;
    context.fillRect(left, top - 8, 6, 6);
    context.fillStyle = COLOR.gold;
    context.fillRect(left + 1, top - 7, 4, 4);
    context.fillStyle = COLOR.fur;
    context.fillRect(left + 2, top - 6, 2, 2);
  }
}

/** Three stakes. They hurt in the middle of the tile, and look it. */
export function drawSpikes(context, x, y, hanging) {
  context.save();
  context.translate(x, y + (hanging ? 16 : 0));
  if (hanging) context.scale(1, -1);
  for (const [left, height] of [[0, 9], [5, 12], [11, 9]]) {
    for (let row = 0; row < height; row++) {
      const half = Math.max(1, Math.ceil(((row + 1) / height) * 3));
      context.fillStyle = COLOR.red;
      context.fillRect(left + 3 - half, 16 - height + row, half * 2 - 1, 1);
      context.fillStyle = COLOR.redLight;
      if (row < height - 2) context.fillRect(left + 3 - half, 16 - height + row, 1, 1);
    }
  }
  context.fillStyle = COLOR.redDark;
  context.fillRect(0, 14, 16, 2);
  context.restore();
}

/** A plank on ropes: only its top is solid, so only its top is drawn. */
export function drawPlank(context, x, y, first, last) {
  context.fillStyle = COLOR.woodLight;
  context.fillRect(x, y, 16, 2);
  context.fillStyle = COLOR.wood;
  context.fillRect(x, y + 2, 16, 2);
  context.fillStyle = COLOR.woodDark;
  context.fillRect(x, y + 4, 16, 1);
  context.fillRect(x + 7, y + 1, 1, 3);
  if (first) context.fillRect(x + 1, y + 5, 2, 4);
  if (last) context.fillRect(x + 13, y + 5, 2, 4);
}
