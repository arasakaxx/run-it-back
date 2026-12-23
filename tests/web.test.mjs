// The parts of the web page that need no browser. `npm test`
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { HUB_ERRORS } from "../client/hub.mjs";
import { BUTTON, levelFromArt, loadEngine } from "../engine-web/engine.mjs";
import { LEVELS } from "../levels/levels.mjs";
import { SHIPPED } from "../levels/shipped.mjs";
import { relinked } from "../scripts/lib/evidence.mjs";
import { fullness, tieHint } from "../web/src/advice.mjs";
import { Camera } from "../web/src/camera.mjs";
import { Claims } from "../web/src/claims.mjs";
import { Clock, TICKS_PER_SECOND } from "../web/src/clock.mjs";
import { Guide, PATIENCE } from "../web/src/guide.mjs";
import { fromText, toText } from "../web/src/levelfile.mjs";
import { AnyServer } from "../web/src/rpc.mjs";
import { Track, openLevel } from "../web/src/run.mjs";
import { createStore } from "../web/src/store.mjs";
import { SECONDS_PER_LEDGER, explain, toStroops, xlm } from "../web/src/text.mjs";
import { World } from "../web/src/world.mjs";
import { history, snapshot } from "../web/vendor/data.mjs";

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

const feetOf = (state) => ({ x: state.x / 256 + 5, y: state.y / 256 + 14 });

test("the arrow back to the lantern never shows during any level's recorded runs", async () => {
  const engine = await loadEngine();
  for (const { name, level, opening, confident, best } of SHIPPED) {
    for (const inputs of [opening, confident, best]) {
      const guide = new Guide(openLevel(level));
      for (const state of new Track(engine, level, inputs).states) {
        guide.tick(feetOf(state), state.stars);
        assert.equal(guide.arrow, null, `${name}, tick ${state.tick}`);
      }
    }
  }
});

test("a newcomer who only holds right in the first level is shown the way back", async () => {
  const engine = await loadEngine();
  const { level } = SHIPPED[0];
  const art = openLevel(level);
  const guide = new Guide(art);
  const sim = engine.play(level);
  const walk = (ticks, buttons) => {
    for (let n = 0; n < ticks; n++) {
      sim.step(buttons(n));
      guide.tick(feetOf(sim.state), sim.state.stars);
    }
  };
  const jumping = (n) => BUTTON.RIGHT | (n % 33 < 18 ? BUTTON.JUMP : 0);
  let steps = 0;
  while (sim.state.x / 256 < guide.lantern.x) walk(1, () => jumping(steps++));
  assert.equal(guide.arrow, null, "on the way there");
  walk(PATIENCE / 2, jumping);
  assert.equal(guide.arrow, null, "a short look around");
  walk(PATIENCE * 1.5, jumping);
  walk(60, () => BUTTON.RIGHT);
  assert.ok(sim.state.x / 256 > (art.width - 2) * 16, "the bear stands at the wall");
  assert.deepEqual(guide.arrow, { left: true, up: false, alpha: 1 });
  walk(50, () => BUTTON.LEFT);
  assert.deepEqual(guide.arrow, { left: true, up: true, alpha: 1 }, "below the lantern");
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
  try {
    for (const path of ["web/tools/serve.mjs", "./web/tools/../tools/serve.mjs", link]) {
      const server = spawn(process.execPath, [path, "0"], { cwd: fileURLToPath(new URL("../", import.meta.url)) });
      try {
        const [line] = await once(server.stdout, "data", { signal: AbortSignal.timeout(10_000) });
        assert.match(String(line), /^Run It Back is listening at http:/, path);
      } finally {
        server.kill();
      }
    }
  } finally {
    rmSync(folder, { recursive: true });
  }
});

// --- claims, against a stand-in for the hub --------------------------------

const ME = "me";
const RUN = { player: ME, level: "L", name: "Level", inputs: [1, 2, 3], ticks: 100, previous: 150, salt: [9, 9] };
const NO_LOCKS = { locks: null };

/**
 * A hub and a network that behave as the real ones do. `lose` is a transaction
 * that lands although its answer never comes back; `die` is one after whose
 * signing the page goes away: `died` resolves, and it lands only afterwards.
 * `overtake(hub)` runs once, between signing the first reveal and its ledger.
 */
function fakeChain({ record = { holder: "creator", ticks: 150, inputs: [0] }, commitRefusal, lose, die, overtake } = {}) {
  const hub = { record, commitment: undefined, ledger: 10 };
  const sent = [];
  const outcomes = new Map();
  let landed = () => {};
  const died = new Promise((resolve) => { landed = resolve; });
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
  const apply = (method, args, txHash) => {
    const value = run[method](args);
    if (method === "commit") hub.commitment = { hash: args.commitment, ledger: hub.ledger };
    else [hub.record, hub.commitment] = [value, undefined];
    outcomes.set(txHash, { worked: true, ledger: hub.ledger });
    return value;
  };
  const chain = {
    fund: async () => {},
    untilLedger: async (target) => { hub.ledger = Math.max(hub.ledger, target); },
    finished: async (txHash) => outcomes.get(txHash) ?? null,
    hub: { simulate: async (method, args) => { run[method](args); }, view: async () => hub.record },
    async send(method, args, account, onSigned) {
      run[method](args); // refused in simulation: nothing is signed
      const txHash = `tx-${method}-${sent.length}`;
      onSigned(txHash);
      sent.push(method);
      if (die === method) {
        die = undefined;
        landed(() => apply(method, args, txHash));
        return new Promise(() => {}); // the page is gone
      }
      if (method === "reveal" && overtake) {
        overtake(hub);
        overtake = undefined;
      }
      let value;
      try {
        value = apply(method, args, txHash);
      } catch (error) {
        throw Object.assign(error, { txHash }); // it is in a ledger, as a failure
      }
      if (lose === method) {
        lose = undefined;
        throw Object.assign(new Error("Stellar testnet did not answer"), { offline: true });
      }
      return { txHash, ledger: hub.ledger, value };
    },
  };
  return { chain, hub, sent, outcomes, died, tools: { chain, account: {}, commitmentFor: ({ salt, inputs }) => `${salt}|${inputs}` } };
}

function memoryStore() {
  const kept = new Map();
  return { get: (key, fallback) => (kept.has(key) ? JSON.parse(kept.get(key)) : fallback), set: (key, value) => kept.set(key, JSON.stringify(value)) };
}

test("a claim seals, waits, opens, and is saved before anything is sent", async () => {
  const store = memoryStore();
  const steps = [];
  const { sent, hub, tools } = fakeChain();
  let savedFirst;
  const claims = new Claims({ store, ...NO_LOCKS, onChange: ({ step }) => {
    savedFirst ??= sent.length === 0 && store.get("claims").L.salt === "0909";
    steps.push(step);
  } });
  const claim = await claims.start(RUN, tools);
  assert.equal(savedFirst, true);
  assert.deepEqual(sent, ["commit", "reveal"]);
  assert.equal(hub.record.holder, ME);
  assert.deepEqual([...new Set(steps)], ["account", "seal", "wait", "open", "done"]);
  assert.deepEqual([claim.commitTx, claim.revealTx], ["tx-commit-0", "tx-reveal-1"]);
  assert.deepEqual(claims.unfinished(), []);
});

test("an answer lost after either transaction does not lose or repeat the claim", async () => {
  for (const lose of ["commit", "reveal"]) {
    const store = memoryStore();
    const { sent, hub, tools } = fakeChain({ lose });
    const first = await new Claims({ store, ...NO_LOCKS }).start(RUN, tools);
    assert.equal(first.trouble.offline, true, lose);
    const claim = await new Claims({ store, ...NO_LOCKS }).carryOn("L", tools);
    assert.deepEqual(sent, ["commit", "reveal"], lose);
    assert.equal(claim.step, "done");
    assert.equal(claim.revealTx, "tx-reveal-1");
    assert.equal(hub.record.holder, ME);
  }
});

test("a page closed between sending and landing sends nothing twice and links what worked", async () => {
  for (const die of ["commit", "reveal"]) {
    const store = memoryStore();
    const { sent, died, tools } = fakeChain({ die });
    void new Claims({ store, ...NO_LOCKS }).start(RUN, tools);
    const land = await died;
    // The next page opens before the transaction is in a ledger.
    const { chain } = tools;
    const { finished } = chain;
    chain.finished = async (txHash) => {
      if (land) land();
      chain.finished = finished;
      return finished(txHash);
    };
    const claim = await new Claims({ store, ...NO_LOCKS }).carryOn("L", tools);
    assert.deepEqual(sent, ["commit", "reveal"], `${die} was sent again`);
    assert.equal(claim.step, "done");
    assert.equal(claim.trouble, undefined);
    assert.deepEqual([claim.commitTx, claim.revealTx], ["tx-commit-0", "tx-reveal-1"]);
  }
});

test("a reveal that never got into a ledger is sent again, and only the one that worked is linked", async () => {
  const store = memoryStore();
  const { sent, died, tools } = fakeChain({ die: "reveal" });
  void new Claims({ store, ...NO_LOCKS }).start(RUN, tools);
  await died; // and it never lands
  const claim = await new Claims({ store, ...NO_LOCKS }).carryOn("L", tools);
  assert.deepEqual(sent, ["commit", "reveal", "reveal"]);
  assert.equal(claim.step, "done");
  assert.equal(claim.revealTx, "tx-reveal-2");
});

const RIVAL = { holder: "rival", ticks: 90, inputs: [7] };

test("a reveal that never got into a ledger is not linked when a rival has won in the meantime", async () => {
  const store = memoryStore();
  const { sent, hub, died, tools } = fakeChain({ die: "reveal" });
  void new Claims({ store, ...NO_LOCKS }).start(RUN, tools);
  await died; // and it never lands
  assert.equal(store.get("claims").L.revealTx, "tx-reveal-1", "saved before it was sent");
  hub.record = RIVAL;
  const claim = await new Claims({ store, ...NO_LOCKS }).carryOn("L", tools);
  assert.deepEqual([claim.refused, claim.revealTx], [13, undefined]);
  assert.equal(store.get("claims").L.revealTx, undefined);
  assert.deepEqual(sent, ["commit", "reveal"]);
});

test("a reveal that failed on the ledger is not linked as the replay", async () => {
  const { sent, tools } = fakeChain({ overtake: (hub) => { hub.record = RIVAL; } });
  const claim = await new Claims({ store: memoryStore(), ...NO_LOCKS }).start(RUN, tools);
  assert.deepEqual(sent, ["commit", "reveal"]);
  assert.deepEqual([claim.refused, claim.commitTx, claim.revealTx], [13, "tx-commit-0", undefined]);
});

test("a sealed run that is gone when its reveal lands is sealed again", async () => {
  const { sent, hub, tools } = fakeChain({ overtake: (one) => { one.commitment = undefined; } });
  const claim = await new Claims({ store: memoryStore(), ...NO_LOCKS }).start(RUN, tools);
  assert.deepEqual(sent, ["commit", "reveal", "commit", "reveal"]);
  assert.equal(claim.step, "done");
  assert.equal(hub.record.holder, ME);
  assert.deepEqual([claim.commitTx, claim.revealTx], ["tx-commit-2", "tx-reveal-3"]);
});

test("a claim that cannot win ends with the reason, and sends nothing more", async () => {
  const cases = [
    [{ record: { holder: "rival", ticks: 100, inputs: [7] } }, 13],
    [{ commitRefusal: 7 }, 7],
    [{ commitRefusal: 8 }, 8],
  ];
  for (const [setup, code] of cases) {
    const { sent, tools } = fakeChain(setup);
    const claims = new Claims({ store: memoryStore(), ...NO_LOCKS });
    const claim = await claims.start(RUN, tools);
    assert.equal(claim.refused, code);
    assert.deepEqual(sent, []);
    assert.deepEqual(claims.unfinished(), []);
  }
});

test("two tabs claiming the same level: one does it, the other follows", async () => {
  // Node has the same Web Locks as browsers from version 24; this is the part we use.
  let tail = Promise.resolve();
  let busy = false;
  const locks = { request(name, options, work = options) {
    if (options.ifAvailable && busy) return Promise.resolve(work(null));
    busy = true;
    const turn = tail.then(() => { busy = true; return work({ name }); }).finally(() => { busy = false; });
    tail = turn.catch(() => {});
    return turn;
  } };
  const store = memoryStore();
  const { sent, hub, tools } = fakeChain();
  const seen = [];
  const [a, b] = await Promise.all([
    new Claims({ store, locks }).start(RUN, tools),
    new Claims({ store, locks, onChange: ({ elsewhere, step }) => seen.push(elsewhere ? "elsewhere" : step) }).start({ ...RUN, salt: [7, 7] }, tools),
  ]);
  assert.deepEqual(sent, ["commit", "reveal"]);
  assert.equal(hub.record.holder, ME);
  assert.deepEqual([a.step, b.step], ["done", "done"]);
  assert.equal(b.revealTx, a.revealTx);
  assert.deepEqual(seen, ["elsewhere", "done"]);
});

test("an accepted claim is the record at once, and never replaces a faster one", () => {
  let changes = 0;
  const world = new World(() => changes++);
  const [{ address, record }] = world.list();
  const claim = { level: address, player: ME, ticks: record.ticks - 10, inputs: "0a0b" };
  world.taken(claim);
  assert.deepEqual(world.levels.get(address).record, { holder: ME, ticks: record.ticks - 10, inputs: Uint8Array.from([10, 11]) });
  world.taken({ ...claim, player: "slower", ticks: record.ticks - 5 });
  assert.equal(world.levels.get(address).record.holder, ME);
  world.taken({ ...claim, level: "a level this page does not know" });
  assert.equal(changes, 1);
});

// --- what the browser remembers ---------------------------------------------

test("a full storage loses nothing while the tab is open, and says so once per change", () => {
  const kept = new Map();
  let full = false;
  const area = { getItem: (key) => kept.get(key) ?? null, removeItem: (key) => kept.delete(key), setItem: (key, text) => {
    if (full) throw new DOMException("full", "QuotaExceededError");
    kept.set(key, text);
  } };
  const store = createStore(() => area);
  const missed = [];
  store.onFull = (key) => missed.push(key);
  assert.equal(store.set("best", 1), true);
  full = true;
  assert.equal(store.set("best", 2), false);
  assert.equal(store.get("best"), 2, "not the older value that storage still has");
  assert.equal(store.set("account", "secret"), false);
  assert.equal(store.get("account"), "secret");
  assert.deepEqual(missed, ["best", "account"]);
  full = false;
  assert.equal(store.set("best", 3), true);
  assert.equal(createStore(() => area).get("best"), 3);
  const blocked = createStore(() => { throw new Error("denied"); });
  assert.equal(blocked.lasting, false);
  blocked.set("best", 4);
  assert.equal(blocked.get("best"), 4);
});

// --- facts on the page --------------------------------------------------------

const text = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("what the page says about past upgrades is what EVIDENCE.md records", () => {
  const { demo, full } = history;
  const evidence = text("EVIDENCE.md");
  const line = (hash) => evidence.split("\n").find((candidate) => candidate.includes(`\`${hash}\``)) ?? assert.fail(`${hash} is not in EVIDENCE.md`);
  assert.match(line(demo.rejected), /REJECTED activation of the bad engine/);
  assert.match(line(demo.accepted), new RegExp(`ACCEPTED activation: ${demo.levels} records? replayed`));
  assert.match(line(demo.hub), /Hub:/);
  const published = evidence.slice(evidence.indexOf(demo.hub), evidence.indexOf(demo.rejected)).match(/^- Published "/gm);
  assert.equal(published.length, demo.levels, "levels published on the demo hub before the upgrade");
  assert.match(line(full.accepted), new RegExp(`all ${full.replayed} records replayed .* \\*\\*${(full.instructions / 1e6).toFixed(1)}M instructions\\*\\* of the ${full.limit / 1e6}M`));
  assert.equal(full.levels, full.replayed);
});

test("the transactions README.md links to are the ones in EVIDENCE.md", () => {
  const readme = text("README.md");
  const target = (label) => readme.split(`[${label}](https://stellar.expert/explorer/testnet/tx/`)[1]?.split(")")[0];
  assert.equal(target("one patch refused"), history.demo.rejected);
  assert.equal(target("thirty levels moved at once"), history.full.accepted);
  assert.equal(history.full.levels, 30);
  const evidence = text("EVIDENCE.md");
  const linked = [...readme.matchAll(/testnet\/tx\/([0-9a-f]{64})/g)].map(([, hash]) => hash);
  assert.equal(linked.length, 6);
  for (const hash of linked) assert.ok(evidence.includes(hash), `${hash} is not in EVIDENCE.md`);

  const url = "https://example.org/new";
  assert.equal(relinked("a [one](https://old) b [two](x)", "one", url), `a [one](${url}) b [two](x)`);
  assert.throws(() => relinked("[one](a) [one](b)", "one", url), /not exactly one/);
  assert.throws(() => relinked("nothing", "one", url), /not exactly one/);
});

test("numbers written into the page's text match the engine and the contract", () => {
  const constant = (name) => Function("DAY", `return ${new RegExp(`const ${name}: u32 = ([^;]+);`).exec(text("contracts/hub/src/lib.rs"))[1].replace("storage::DAY", "DAY")}`)(17_280);
  const minutes = (ledgers) => (ledgers * SECONDS_PER_LEDGER) / 60;
  assert.match(text("web/index.html"), new RegExp(`each of the ${TICKS_PER_SECOND} ticks in a second`));
  assert.match(text("SPEC.md"), new RegExp(`There are ${TICKS_PER_SECOND} ticks per second`));
  assert.equal(minutes(constant("MIN_DURATION")), 1);
  assert.equal(minutes(constant("MAX_DURATION")), 30 * 1440);
  assert.match(explain({ code: 2 }), /from about 1 minute to 30 days/);
  assert.equal(minutes(constant("MAX_REVEAL_ONLY")), 5);
  assert.match(explain({ code: 7 }), /a few minutes before the deadline/);
  const offered = [...text("web/src/ui/publish.mjs").matchAll(/\["(\d+) (minute|day)s?[^"]*", ([\d_]+)\]/g)];
  assert.equal(offered.length, 4);
  for (const [, n, unit, value] of offered) {
    assert.equal(Number(value.replace("_", "")), Number(n) * (unit === "day" ? 1440 : 1));
    assert.ok(Number(value.replace("_", "")) <= minutes(constant("MAX_DURATION")));
  }
});

test("no other number is written into the page's text by hand", () => {
  // Every digit in the visible text of index.html, tags and attributes removed.
  const visible = text("web/index.html").replace(/<head>[\s\S]*<\/head>/, "").replace(/<[^>]+>/g, " ");
  assert.deepEqual(visible.match(/\d+(\.\d+)?/g).sort(), ["0.000", "1", "60"]); // the clock, "Speed 1x", ticks per second
});

test("the bundled packages keep their licences", () => {
  const licences = text("web/vendor/THIRD-PARTY-LICENSES.txt");
  for (const name of ["@stellar/stellar-sdk", "@stellar/js-xdr", "@noble/hashes", "@noble/ed25519", "bignumber.js"]) {
    assert.match(licences, new RegExp(`^${name} \\d`, "m"));
  }
  assert.match(licences, /Apache License/);
  assert.match(licences, /Permission is hereby granted/);
});

test("nothing the site loads is outside web/", () => {
  const web = fileURLToPath(new URL("../web/", import.meta.url));
  const files = readdirSync(join(web, "src"), { recursive: true }).filter((name) => name.endsWith(".mjs")).map((name) => join("src", name));
  for (const file of [...files, "vendor/hub.mjs", "vendor/engine.mjs", "vendor/data.mjs", "index.html", "style.css"]) {
    const source = readFileSync(join(web, file), "utf8");
    const paths = [
      ...source.matchAll(/(?:from|import\(|new URL\()\s*"([^"]+)"/g), ...source.matchAll(/(?:src|href)="([^"#]+)"/g), ...source.matchAll(/url\(([^)"]+)\)/g),
    ].map(([, path]) => path).filter((path) => !/^(https?|node|data):/.test(path));
    for (const path of paths) {
      const target = join(web, dirname(file), path);
      assert.ok(target.startsWith(web) && existsSync(target), `${file} loads ${path}`);
    }
  }
});
