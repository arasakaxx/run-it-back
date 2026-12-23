// The parts of the web page that need no browser. `npm test`
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { HUB_ERRORS } from "../client/hub.mjs";
import { levelFromArt, loadEngine } from "../engine-web/engine.mjs";
import { LEVELS } from "../levels/levels.mjs";
import { SHIPPED } from "../levels/shipped.mjs";
import { fullness, tieHint } from "../web/src/advice.mjs";
import { Camera } from "../web/src/camera.mjs";
import { Claims } from "../web/src/claims.mjs";
import { Clock } from "../web/src/clock.mjs";
import { fromText, toText } from "../web/src/levelfile.mjs";
import { AnyServer } from "../web/src/rpc.mjs";
import { Track, openLevel } from "../web/src/run.mjs";
import { explain, toStroops, xlm } from "../web/src/text.mjs";
import { snapshot } from "../web/vendor/data.mjs";

test("any display rate gives 60 ticks a second, and a stall gives no rush", () => {
  for (const hertz of [30, 59.94, 60, 75, 120, 144, 240]) {
    const clock = new Clock();
    let ticks = 0;
    for (let frame = 0; frame < hertz * 10; frame++) ticks += clock.advance(1000 / hertz);
    assert.ok(Math.abs(ticks - 600) <= 1, `${hertz} Hz gave ${ticks} ticks in ten seconds`);
    assert.ok(clock.fraction >= 0 && clock.fraction < 1);
  }
  const clock = new Clock();
  assert.ok(clock.advance(60_000) <= 6, "a minute in a hidden tab is not played back");
});

test("every record in the snapshot replays to its time and fingerprint", async () => {
  const engine = await loadEngine();
  assert.ok(snapshot.levels.length > 0);
  for (const { data, record } of snapshot.levels) {
    const [level, inputs] = [data, record.inputs].map((hex) => Uint8Array.from(Buffer.from(hex, "hex")));
    const track = new Track(engine, level, inputs);
    assert.equal(track.cleared, true);
    assert.equal(track.ticks, record.ticks);
    assert.equal(String(track.end.stateHash), record.state_hash);
  }
});

// In art pixels, as the renderer works them out for these screens.
const SCREENS = {
  "desktop 1920x1080": { width: 384, free: 203, hud: 17 },
  "laptop 1280x720": { width: 426, free: 219, hud: 28 },
  "phone upright": { width: 234, free: 347, hud: 79 },
  "phone sideways": { width: 633, free: 227, hud: 45 },
};
const WARNING_TICKS = 20; // a third of a second

test("on every shipped level and screen the camera keeps the bear in view and shows the landing", async () => {
  const engine = await loadEngine();
  for (const { name, level, opening, confident, best } of SHIPPED) {
    for (const [screenName, screen] of Object.entries(SCREENS)) {
      for (const inputs of [opening, confident, best]) {
        const { states } = new Track(engine, level, inputs);
        const camera = new Camera();
        const views = [];
        states.forEach((state, tick) => {
          const hero = { x: state.x / 256 + 5, y: state.y / 256 + 14, vx: state.vx / 256 };
          camera.follow(hero, openLevel(level), screen, 1 / 60);
          views.push({ x: camera.x, y: camera.y });
          const where = `${name}, ${screenName}, tick ${tick}`;
          assert.ok(hero.y - 18 >= camera.y + screen.hud - 0.01, `${where}: under the numbers`);
          assert.ok(hero.y <= camera.y + screen.free, `${where}: below the screen`);
          assert.ok(hero.x - 5 >= camera.x && hero.x + 5 <= camera.x + screen.width, `${where}: off to the side`);
        });
        states.forEach((state, tick) => {
          if (tick === 0 || !state.grounded || states[tick - 1].grounded) return;
          const [x, y] = [state.x / 256 + 5, state.y / 256 + 14];
          const inView = (view) => y + 4 <= view.y + screen.free && x > view.x && x < view.x + screen.width;
          let seen = tick;
          while (seen > 0 && !states[seen - 1].grounded && inView(views[seen - 1])) seen--;
          const jumped = seen <= 1 || states[seen - 1].grounded; // in view since the bear left the ground
          assert.ok(jumped || tick - seen >= WARNING_TICKS, `${name}, ${screenName}: the landing at tick ${tick} was in view for only ${tick - seen} ticks`);
        });
      }
    }
  }
});

test("the hint about ties fits a straight level and none of the shipped ones", async () => {
  const engine = await loadEngine();
  for (const { name, level, best } of SHIPPED) assert.equal(tieHint(engine, openLevel(level), best), null, name);
  const straight = levelFromArt(["................", "................", "S......^.......G", "################"]);
  assert.match(tieHint(engine, openLevel(straight), Uint8Array.from([0xfa, 0xfe, 0xfa, 0xfa])), /tie/);
});

test("a full hub is explained with a way out", () => {
  const limits = { levels: 30, ticks: 18_000 };
  const inUse = { levels: 8, ticks: 5900, finished: 0, nextEnd: new Date() };
  assert.equal(fullness(inUse, limits, 3600), "");
  assert.match(fullness({ ...inUse, levels: 30 }, limits, 100), /All 30 places .* next one ends/);
  assert.match(fullness({ ...inUse, levels: 30, finished: 2 }, limits, 100), /Pay out/);
  assert.match(fullness({ ...inUse, ticks: 17_500 }, limits, 600), /shorter clear/);
});

test("a level survives the trip through its text file", () => {
  for (const { bytes } of LEVELS) assert.deepEqual(fromText(toText(bytes)), bytes);
  assert.throws(() => fromText("hello"), /not a level file/);
  assert.throws(() => fromText("Run It Back level 1\nname: x\n\n..\n...\n"), /wide/);
  assert.throws(() => fromText(`Run It Back level 1\nname: ${"x".repeat(25)}\n\n....\n`), /too long/);
});

test("every refusal of the hub has its own plain sentence", () => {
  const sentences = Object.keys(HUB_ERRORS).map((code) => explain({ code: Number(code) }));
  assert.equal(new Set(sentences).size, sentences.length);
  for (const sentence of sentences) assert.doesNotMatch(sentence, /went wrong/);
});

test("amounts keep their value", () => {
  assert.equal(toStroops(10), 100_000_000n);
  assert.equal(toStroops(1.5), 15_000_000n);
  assert.equal(xlm(2_500_000_000n), "250");
  assert.equal(xlm(15_000_000n), "1.5");
});

test("a dead server is skipped, a real answer is not asked twice", async () => {
  const asked = [];
  const servers = {
    dead: { getLatestLedger: async () => { throw new TypeError("Failed to fetch"); }, getAccount: async () => { throw new TypeError("Failed to fetch"); } },
    limited: { getLatestLedger: async () => { throw { code: -32000, message: "rate limit" }; }, getAccount: async () => { throw new Error("Account not found: G"); } },
    good: { getLatestLedger: async () => ({ sequence: 7 }), getAccount: async () => { asked.push("good"); } },
  };
  const server = new AnyServer(["dead", "limited", "good"], (url) => servers[url]);
  assert.equal((await server.getLatestLedger()).sequence, 7);
  assert.equal(server.url, "good");
  const second = new AnyServer(["dead", "limited", "good"], (url) => servers[url]);
  await assert.rejects(second.getAccount("G"), /Account not found/);
  assert.deepEqual(asked, []);
  const none = new AnyServer(["dead"], (url) => servers[url]);
  await assert.rejects(none.getLatestLedger(), (error) => error.offline === true);
});

test("the server starts from a relative path, a link and a folder with Chinese characters", async () => {
  const folder = mkdtempSync(join(tmpdir(), "跑回去-"));
  const link = join(folder, "連結.mjs");
  symlinkSync(fileURLToPath(new URL("../web/tools/serve.mjs", import.meta.url)), link);
  for (const path of ["web/tools/serve.mjs", "./web/tools/../tools/serve.mjs", link]) {
    const server = spawn(process.execPath, [path, "0"], { cwd: fileURLToPath(new URL("../", import.meta.url)) });
    const [line] = await once(server.stdout, "data", { signal: AbortSignal.timeout(10_000) });
    server.kill();
    assert.match(String(line), /^Run It Back is listening at http:/, path);
  }
  rmSync(folder, { recursive: true });
});

// --- claims, against a stand-in for the hub --------------------------------

const ME = "me";
const RUN = { player: ME, level: "L", name: "Level", inputs: [1, 2, 3], ticks: 100, previous: 150, salt: [9, 9] };

function fakeChain({ record = { holder: "creator", ticks: 150, inputs: [0] }, commitRefusal, lose } = {}) {
  const hub = { record, commitment: undefined, ledger: 10 };
  const sent = [];
  const refuse = (code) => { throw Object.assign(new Error(HUB_ERRORS[code]), { code }); };
  const run = {
    reveal({ salt, inputs }) {
      if (!hub.commitment) refuse(10);
      if (hub.commitment.ledger >= hub.ledger) { hub.ledger++; refuse(11); }
      if (hub.commitment.hash !== `${salt}|${inputs}`) refuse(12);
      if (RUN.ticks >= hub.record.ticks) refuse(13);
      return { holder: ME, ticks: RUN.ticks, inputs };
    },
    commit() {
      if (commitRefusal) refuse(commitRefusal);
    },
  };
  const chain = {
    fund: async () => {},
    untilLedger: async (target) => { hub.ledger = Math.max(hub.ledger, target); },
    hub: { simulate: async (method, args) => { run[method](args); }, view: async () => hub.record },
    async send(method, args, account, onSigned) {
      const value = run[method](args);
      onSigned(`tx-${method}`);
      sent.push(method);
      if (method === "commit") hub.commitment = { hash: args.commitment, ledger: hub.ledger };
      if (method === "reveal") {
        hub.record = value;
        hub.commitment = undefined;
      }
      if (lose === method) {
        lose = undefined;
        throw Object.assign(new Error("Stellar testnet did not answer"), { offline: true });
      }
      return { txHash: `tx-${method}`, ledger: hub.ledger, value };
    },
  };
  return { chain, hub, sent, tools: { chain, account: {}, commitmentFor: ({ salt, inputs }) => `${salt}|${inputs}` } };
}

function memoryStore() {
  const kept = new Map();
  return { get: (key, fallback) => (kept.has(key) ? JSON.parse(kept.get(key)) : fallback), set: (key, value) => kept.set(key, JSON.stringify(value)) };
}

test("a claim seals, waits, opens, and is saved before anything is sent", async () => {
  const store = memoryStore();
  const steps = [];
  const claims = new Claims({ store, onChange: ({ step }) => steps.push(step) });
  const { sent, hub, tools } = fakeChain();
  const claim = claims.begin(RUN);
  assert.deepEqual(sent, []);
  assert.equal(store.get("claims").L.salt, "0909");
  await claims.advance(claim, tools);
  assert.deepEqual(sent, ["commit", "reveal"]);
  assert.equal(hub.record.holder, ME);
  assert.deepEqual([...new Set(steps)], ["account", "seal", "wait", "open", "done"]);
  assert.deepEqual(claims.unfinished(), []);
});

test("an answer lost after either transaction does not lose or repeat the claim", async () => {
  for (const lose of ["commit", "reveal"]) {
    const store = memoryStore();
    const { sent, hub, tools } = fakeChain({ lose });
    const claims = new Claims({ store });
    await claims.advance(claims.begin(RUN), tools);
    const [saved] = new Claims({ store }).unfinished(); // as after opening the page again
    assert.equal(saved.trouble.offline, true, lose);
    await new Claims({ store }).advance(saved, tools);
    assert.deepEqual(sent, ["commit", "reveal"], lose);
    assert.equal(store.get("claims").L.step, "done");
    assert.equal(hub.record.holder, ME);
  }
});

test("a claim that cannot win ends with the reason, and sends nothing more", async () => {
  const cases = [
    [{ record: { holder: "rival", ticks: 100, inputs: [7] } }, 13],
    [{ commitRefusal: 7 }, 7],
    [{ commitRefusal: 8 }, 8],
  ];
  for (const [setup, code] of cases) {
    const { sent, tools } = fakeChain(setup);
    const claims = new Claims({ store: memoryStore() });
    const claim = claims.begin(RUN);
    await claims.advance(claim, tools);
    assert.equal(claim.refused, code);
    assert.deepEqual(sent, []);
    assert.deepEqual(claims.unfinished(), []);
  }
});
