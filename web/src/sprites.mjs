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
  ".KKKKKNKTTNKK.",
  ".KKKKKKTTNNTK.",
  "..KKKKKKTTTK..",
];
const HEAD_BLINK = HEAD.with(4, ".KKKKKKKKKKKK.").with(5, ".KKKKKNKTTNKK.");
const HEAD_HURT = HEAD.with(4, ".KKKKWKKKWKKK.").with(5, ".KKKKKWKTTWKK.");
const TORSO = [
  "..KKWKKKKKWK..",
  "..KKKWKKKWKK..",
  "..KKKKWWWKKK..",
  "..KKKKKKKKKK..",
];
const TORSO_ARMS_UP = [
  "KKKKWKKKKKWKKK",
  "KKKKKWKKKWKKKK",
  "..KKKKWWWKKK..",
  "..KKKKKKKKKK..",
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
  if (lift) paint(context, [torso[3]], 1, 13);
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
export const STAR = sprite([
  "......DD......",
  ".....DGGD.....",
  ".....DLGD.....",
  "....DGLGGD....",
  "DDDDDGLGGDDDDD",
  "DGLLLLLGGGGGGD",
  ".DGLLLGGGGGGD.",
  "..DGGGGGGGGD..",
  "...DGGGGGGD...",
  "...DGGGGGGD...",
  "..DGGGDDGGGD..",
  "..DGGD..DGGD..",
  "..DDD....DDD..",
]);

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

/** The summit flag: gold and flying when open, grey and hanging until every star is in. */
export function drawFlag(context, x, y, open, time) {
  context.fillStyle = COLOR.woodDark;
  context.fillRect(x + 1, y + 14, 8, 2);
  context.fillStyle = COLOR.white;
  context.fillRect(x + 4, y - 12, 2, 26);
  context.fillStyle = open ? COLOR.goldLight : "#9aa7b5";
  context.fillRect(x + 3, y - 14, 4, 3);
  if (!open) {
    context.fillStyle = "#8492a3";
    context.fillRect(x + 6, y - 10, 4, 12);
    context.fillStyle = "#5f6d80";
    context.fillRect(x + 8, y - 9, 2, 12);
    return;
  }
  for (let column = 0; column < 14; column++) {
    const wave = Math.round(Math.sin(time * 5 - column * 0.55) * (column / 14) * 2);
    context.fillStyle = Math.sin(time * 5 - column * 0.55) > 0.4 ? COLOR.goldLight : COLOR.gold;
    context.fillRect(x + 6 + column, y - 11 + wave, 1, 10);
    context.fillStyle = COLOR.goldDark;
    context.fillRect(x + 6 + column, y - 2 + wave, 1, 1);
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

/** Three keycap-sized icons in the page (tiles, palette) use the same drawings. */
export function iconOf(draw, size = 20) {
  const canvas = canvasOf(size, size);
  draw(canvas.getContext("2d"));
  return canvas;
}
