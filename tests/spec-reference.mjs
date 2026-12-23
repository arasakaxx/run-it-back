// A second implementation of the engine, written from the text of SPEC.md alone
// by an independent reviewer. spec.test.mjs compares it with engine.wasm.
//
// It favours closeness to the spec over speed: the comments are section numbers
// of SPEC.md, and the constants are written out as they stand there. Do not
// change it to follow the engine; if the two disagree, one of them or the spec
// is wrong.
const T = 4096, W = 2560, H = 3584;
function parse(b) {
  if (b.length < 5) return { err: 1 };
  const [ver, w, h, hc, nl] = b;
  if (ver !== 1) return { err: 2 };
  if (w < 4 || w > 96 || h < 4 || h > 24) return { err: 3 };
  if (hc > 8) return { err: 4 };
  if (nl > 24) return { err: 5 };
  if (b.length < 5 + nl) return { err: 1 };
  for (let i = 0; i < nl; i++) if (b[5 + i] < 0x20 || b[5 + i] > 0x7e) return { err: 5 };
  if (b.length !== 5 + nl + 8 * hc + w * h) return { err: 1 };
  const hz = [];
  for (let i = 0; i < hc; i++) {
    const o = 5 + nl + 8 * i;
    const [ax, ay, bx, by] = b.slice(o, o + 4);
    const period = b[o + 4] | (b[o + 5] << 8), phase = b[o + 6] | (b[o + 7] << 8);
    if (ax > 2 * w || bx > 2 * w || ay > 2 * h || by > 2 * h || period % 2 || period < 2 || period > 3600 || phase >= period) return { err: 4 };
    hz.push({ ax, ay, bx, by, period, phase });
  }
  const tiles = b.slice(5 + nl + 8 * hc);
  let spawn = -1, goal = false; const stars = [];
  for (let i = 0; i < tiles.length; i++) {
    const c = tiles[i];
    if (c > 7) return { err: 6 };
    if (c === 4) { if (spawn >= 0) return { err: 7 }; spawn = i; }
    if (c === 7) { if (stars.length === 8) return { err: 9 }; stars.push(i); }
    if (c === 3) goal = true;
  }
  if (!goal) return { err: 8 };
  if (spawn < 0) return { err: 7 };
  return { w, h, hz, tiles, spawn, stars };
}
const M = (1n << 64n) - 1n;
const mix = (h, w) => { const v = ((h ^ w) * 0x9e3779b97f4a7c15n) & M; return ((v << 29n) | (v >> 35n)) & M; };
const u32 = (v) => BigInt(v >>> 0);

/** "cleared ticks death state_hash", or "error code", as in vectors.txt. */
export function replay(levelBytes, inputs) {
  const L = parse(levelBytes);
  if (L.err) return `error ${L.err}`;
  if (inputs.length === 0) return "error 10";
  if (inputs.length > 3600) return "error 11";
  let total = 0; for (const x of inputs) total += (x >> 3) + 1;
  if (total > 3600) return "error 11";
  const tile = (c, r) => (c < 0 || c >= L.w) ? 1 : (r < 0 || r >= L.h) ? 0 : L.tiles[r * L.w + c];
  let x = (L.spawn % L.w) * T + (T - W) / 2, y = Math.floor(L.spawn / L.w) * T + T - H;
  let vx = 0, vy = 0, tick = 0, stars = 0, coyote = 0, buffer = 0, grounded = false, held = false, cut = false, faceL = false;
  let status = 0, death = 0, hash = 0x52554e4241434b31n;
  const all = (1 << L.stars.length) - 1;
  outer: for (const byte of inputs) {
    const btn = byte & 7;
    for (let n = (byte >> 3) + 1; n > 0; n--) {
      tick++;
      // 4.1
      const l = btn & 1, r = btn & 2;
      const dir = l && !r ? -1 : r && !l ? 1 : 0;
      if (dir) faceL = dir < 0;
      const against = dir !== 0 && Math.sign(vx) * dir < 0;
      const rate = grounded ? (dir === 0 ? 96 : against ? 160 : 64) : (dir === 0 ? 24 : against ? 96 : 48);
      const target = dir * 640;
      vx = vx < target ? Math.min(vx + rate, target) : Math.max(vx - rate, target);
      // 4.2
      const now = (btn & 4) !== 0;
      buffer = now && !held ? 6 : Math.max(0, buffer - 1);
      held = now;
      if (buffer > 0 && coyote > 0) { vy = -1312; buffer = 0; coyote = 0; cut = true; }
      else if (cut) { if (vy >= 0) cut = false; else if (!now) { vy = Math.trunc(vy / 2); cut = false; } }
      // 4.3
      vy += (cut && Math.abs(vy) < 128) ? 32 : vy < 0 ? 64 : 80;
      if (vy > 1536) vy = 1536;
      // 4.4
      if (vx !== 0) {
        const nx = x + vx;
        const col = vx > 0 ? (nx + W - 1) >> 12 : nx >> 12;
        const r0 = y >> 12, r1 = (y + H - 1) >> 12;
        if (tile(col, r0) === 1 || tile(col, r1) === 1) { x = vx > 0 ? col * T - W : (col + 1) * T; vx = 0; } else x = nx;
      }
      // 4.5
      const c0 = x >> 12, c1 = (x + W - 1) >> 12;
      let standing = false;
      if (vy >= 0) {
        const ny = y + vy, row = (ny + H - 1) >> 12, top = row * T;
        const holds = (c) => { const t = tile(c, row); return t === 1 || (t === 5 && y + H <= top); };
        if (holds(c0) || holds(c1)) { y = top - H; vy = 0; standing = true; } else y = ny;
      } else {
        const ny = y + vy, row = ny >> 12;
        const s0 = tile(c0, row) === 1, s1 = tile(c1, row) === 1;
        if (!s0 && !s1) y = ny;
        else if (c0 !== c1 && s0 !== s1) {
          // exactly one of two covered columns is solid
          if (s0 && c1 * T - x <= 1024 && !(vx < 0)) { x = c1 * T; y = ny; }
          else if (s1 && x - (c1 * T - W) <= 1024 && !(vx > 0)) { x = c1 * T - W; y = ny; }
          else { y = (row + 1) * T; vy = 0; }
        } else { y = (row + 1) * T; vy = 0; }
      }
      if (standing) { grounded = true; coyote = 6; } else { grounded = false; coyote = Math.max(0, coyote - 1); }
      // 4.6
      let goal = false, spring = false;
      const feet = y + H;
      for (let rr = y >> 12; rr <= (y + H - 1) >> 12; rr++) for (let cc = x >> 12; cc <= (x + W - 1) >> 12; cc++) {
        const t = tile(cc, rr), tx = cc * T, ty = rr * T;
        if (t === 2) { if (x < tx + T - 1024 && x + W > tx + 1024 && y < ty + T - 1024 && y + H > ty + 1024) death = 1; }
        else if (t === 3) goal = true;
        else if (t === 7) stars |= 1 << L.stars.indexOf(rr * L.w + cc);
        else if (t === 6) { if (vy >= 0 && feet > ty + 2048) spring = true; }
      }
      if (spring) { vy = -2048; coyote = 0; grounded = false; cut = false; }
      // 4.7
      const cx = x + W / 2, cy = y + H / 2;
      for (const z of L.hz) {
        const t = (tick + z.phase) % z.period, u = Math.min(t, z.period - t), half = z.period / 2;
        const at = (a, b) => a * 2048 + Math.trunc(((b - a) * 2048 * u) / half);
        if (Math.abs(at(z.ax, z.bx) - cx) < 11 * 256 && Math.abs(at(z.ay, z.by) - cy) < 13 * 256) death = 2;
      }
      // 4.8
      if (y >= L.h * T) death = 3;
      status = death ? 2 : (goal && stars === all) ? 1 : tick === 3600 ? 3 : 0;
      // 4.9
      const flags = (grounded ? 1 : 0) | (held ? 2 : 0) | (cut ? 4 : 0) | (faceL ? 8 : 0);
      hash = mix(hash, u32(x) | (u32(y) << 32n));
      hash = mix(hash, u32(vx) | (u32(vy) << 32n));
      hash = mix(hash, BigInt(stars) | (BigInt(coyote) << 8n) | (BigInt(buffer) << 16n) | (BigInt(flags) << 24n) | (BigInt(status) << 32n) | (BigInt(death) << 40n));
      if (status !== 0) break outer;
    }
  }
  return `${status === 1 ? 1 : 0} ${tick} ${death} ${hash.toString(16).padStart(16, "0")}`;
}
