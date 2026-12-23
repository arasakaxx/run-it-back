#!/usr/bin/env node
// Records raw clips of the real page for a demo video, in real time at 1920x1080.
//
//   node web/tools/capture.mjs                 list the scenarios
//   node web/tools/capture.mjs first-visit     record one (or several, by name)
//   node web/tools/capture.mjs all             record everything, about eight minutes
//   node web/tools/capture.mjs media           make web/media/ for the README
//
// Clips go to web/clips/ (ignored by git) as MP4, 60 frames a second, with the
// game's own sound. Needs ffmpeg. The runs are recorded ones from
// levels/shipped.mjs, pressed as key events: say so if a clip is shown as play.
// Scenarios marked "testnet" make a hub of their own with the eight levels and
// use real transactions there. The public hub is only read.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SHIPPED } from "../../levels/shipped.mjs";
import { launch } from "../../tests/e2e/browser.mjs";
import { drive, playNth } from "../../tests/e2e/harness.mjs";
import { makeTestHub } from "../../tests/e2e/testhub.mjs";
import { serve } from "./serve.mjs";

const SIZE = { width: 1920, height: 1080 };
const LOOP_SECONDS = 7.2;
const HERO_TICK = 338;
const OUT = fileURLToPath(new URL("../clips/", import.meta.url));
const wait = (page, seconds) => page.waitForTimeout(seconds * 1000);
const phase = (page, name) => page.waitForFunction((wanted) => window.runItBack.stage.phase === wanted, name, { timeout: 90_000 });
const live = (page) => page.waitForFunction(() => window.runItBack.world.live, null, { timeout: 60_000 });

/** Moves the drawn pointer there first, so that a viewer sees what is clicked. */
async function click(page, locator) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 25 });
  await wait(page, 0.35);
  await locator.click();
}
const named = (page, name) => page.getByRole("button", { name }).first();

/** Clear the level with a recorded run and wait for the card. */
async function clear(page, log) {
  await drive(page, log);
  await page.waitForSelector("#result:not([hidden])", { timeout: 90_000 });
}

const SCENARIOS = {
  "first-visit": { about: "the page opens, and level 1 is played from the first press to the result", async run(page) {
    await wait(page, 2.5);
    await clear(page, SHIPPED[0].confident);
    await wait(page, 4);
  } },
  "two-deaths": { about: "level 2: two deaths, each followed by the next try at once, then a clear with the ghost", async prepare(page) {
    await playNth(page, 1);
  }, async run(page) {
    await wait(page, 1);
    for (const share of [0.35, 0.6]) {
      // Stop jumping part of the way through, and run on into the thorns.
      const log = SHIPPED[1].confident;
      await drive(page, Uint8Array.from([...log.slice(0, Math.floor(log.length * share)), ...Array(12).fill(0xfa)]));
      await page.waitForFunction((n) => window.runItBack.stage.attempts > n, await page.evaluate(() => window.runItBack.stage.attempts), { timeout: 60_000 });
      await wait(page, 0.7);
      await page.keyboard.press("KeyR");
    }
    await clear(page, SHIPPED[1].confident);
    await wait(page, 3);
  } },
  "ghost-race": { about: "level 6: the shortcut, against the ghost of the record", async prepare(page) {
    await playNth(page, 5);
    await page.keyboard.press("KeyG");
  }, async run(page) {
    await wait(page, 1);
    await clear(page, SHIPPED[5].best);
    await wait(page, 3);
  } },
  "all-levels": { about: "all eight levels, one after another", async run(page) {
    for (const { confident } of SHIPPED) {
      await wait(page, 1);
      await clear(page, confident);
      await wait(page, 1.5);
      await page.keyboard.press("KeyN");
    }
    await wait(page, 1);
  } },
  claim: { about: "level 1: check on-chain, claim the record, see it accepted", testnet: true, async run(page) {
    await live(page);
    await wait(page, 1);
    await clear(page, SHIPPED[0].best);
    await wait(page, 2.5);
    await click(page, named(page, "Check on-chain"));
    await page.waitForSelector("#result .good", { timeout: 60_000 });
    await wait(page, 4);
    await click(page, named(page, "Claim the record"));
    await page.waitForFunction(() => /The record is yours/.test(document.querySelector("#result").textContent), null, { timeout: 120_000 });
    await wait(page, 6);
  } },
  "watch-record": { about: "the record of level 7 replayed from its bytes, at full and half speed", async prepare(page) {
    await playNth(page, 6);
  }, async run(page) {
    await wait(page, 1);
    await click(page, named(page, "Watch the record"));
    await wait(page, 7);
    await click(page, page.locator("#film-speed"));
    await wait(page, 5);
    await click(page, named(page, "Race it"));
    await wait(page, 1.5);
  } },
  "level-list": { about: "the list of levels, scrolled, and one opened", testnet: true, async prepare(page) {
    await live(page);
  }, async run(page) {
    await wait(page, 1);
    await click(page, page.getByRole("button", { name: "Levels", exact: true }));
    await wait(page, 1);
    await page.mouse.move(SIZE.width / 2, SIZE.height / 2, { steps: 25 }); // the wheel scrolls what is under it
    await wait(page, 1.5);
    for (let n = 0; n < 40; n++) {
      await page.mouse.wheel(0, 14);
      await wait(page, 0.03);
    }
    await wait(page, 1.5);
    await click(page, named(page, `Play ${SHIPPED[4].name}`));
    await wait(page, 2.5);
  } },
  "editor-publish": { about: "a level drawn, cleared by its creator, and published", testnet: true, async prepare(page) {
    await live(page);
  }, async run(page) {
    await wait(page, 0.5);
    await click(page, named(page, "Make a level"));
    await page.waitForSelector("#editor canvas");
    await page.locator("#editor input[type=text]").fill("Ridge Walk");
    await page.locator("#editor input[type=text]").press("Enter");
    await wait(page, 1);
    await paint(page, "solid", [11, 9], [14, 9]);
    await paint(page, "spike", [17, 8], [18, 8]);
    await paint(page, "one-way", [19, 4], [21, 4]);
    await paint(page, "star", [20, 3]);
    await paint(page, "spring", [15, 8]);
    await paint(page, "burr", [6, 3]);
    await wait(page, 1);
    const { solve } = await import("../../tools/solver.mjs");
    const { loadEngine } = await import("../../engine-web/engine.mjs");
    const hex = await page.evaluate(() => JSON.parse(localStorage.getItem("run-it-back:drafts"))[0].level);
    const run = solve(await loadEngine(), Uint8Array.from(Buffer.from(hex, "hex")));
    if (!run) throw new Error("the level drawn in this scenario cannot be cleared");
    await click(page, named(page, "Try it"));
    await wait(page, 1);
    await clear(page, run);
    await wait(page, 3);
    await click(page, page.locator("#result").getByRole("button", { name: "Publish…" }));
    await page.waitForFunction(() => document.querySelector("#publish-body button.main")?.disabled === false, null, { timeout: 60_000 });
    await wait(page, 4);
    await click(page, named(page, "Publish on testnet"));
    await page.waitForSelector("#share", { timeout: 120_000 });
    await wait(page, 5);
  } },
  "engine-room": { about: "which engine runs, and every open record replayed on it", testnet: true, async prepare(page) {
    await live(page);
  }, async run(page) {
    await wait(page, 0.5);
    await click(page, named(page, "Engine room"));
    await page.waitForSelector("#engine-now .facts", { timeout: 60_000 });
    await wait(page, 4);
    await click(page, named(page, "Replay every open record now"));
    await page.waitForSelector("#engine-now .good", { timeout: 60_000 });
    await wait(page, 3);
    for (let n = 0; n < 40; n++) {
      await page.mouse.wheel(0, 14);
      await wait(page, 0.03);
    }
    await wait(page, 5);
  } },
};

/** Drag a tool over the editor's grid, slowly enough to follow. */
async function paint(page, tool, from, to = from) {
  await click(page, page.locator(`[data-tool="${tool}"]`));
  const canvas = page.locator("#editor .view > canvas");
  const box = await canvas.boundingBox();
  const unit = (box.width / (await canvas.evaluate((element) => element.width))) * 16;
  const at = ([x, y]) => [box.x + (x + 1.5) * unit, box.y + (y + 1.5) * unit];
  await page.mouse.move(...at(from), { steps: 20 });
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps: 20 });
  await page.mouse.up();
  await wait(page, 0.4);
}

/** Runs in the page before anything else: a visible pointer, and the sound on tape. */
function instrument() {
  const wire = AudioNode.prototype.connect;
  window.tape = null;
  AudioNode.prototype.connect = function connect(target, ...rest) {
    if (target instanceof AudioDestinationNode && !window.tape) {
      const stream = this.context.createMediaStreamDestination();
      const recorder = new MediaRecorder(stream.stream, { audioBitsPerSecond: 192_000 });
      const parts = [];
      recorder.ondataavailable = ({ data }) => parts.push(data);
      window.tape = { startedAt: 0, stop: () => new Promise((resolve) => {
        recorder.onstop = async () => resolve(Array.from(new Uint8Array(await new Blob(parts).arrayBuffer())));
        recorder.stop();
      }) };
      recorder.onstart = () => { window.tape.startedAt = Date.now() / 1000; };
      recorder.start();
      wire.call(this, stream);
    }
    return wire.call(this, target, ...rest);
  };
  addEventListener("DOMContentLoaded", () => {
    const pointer = document.createElement("canvas");
    [pointer.width, pointer.height] = [24, 34];
    const context = pointer.getContext("2d");
    const shape = new Path2D("M2 2 L2 27 L8 21 L12 31 L17 29 L13 19 L22 19 Z");
    context.fillStyle = "#fff";
    context.fill(shape);
    context.lineWidth = 2;
    context.stroke(shape);
    Object.assign(pointer.style, { position: "fixed", zIndex: 99, pointerEvents: "none", display: "none", margin: 0, padding: 0, border: 0, background: "none" });
    pointer.popover = "manual"; // so that it can be above open dialogs
    document.body.append(pointer);
    addEventListener("mousemove", ({ clientX, clientY }) => {
      pointer.hidePopover();
      pointer.showPopover();
      Object.assign(pointer.style, { display: "block", inset: "auto", left: `${clientX}px`, top: `${clientY}px` });
    }, true);
    addEventListener("keydown", () => { pointer.style.display = "none"; }, true);
  });
}

/** Save every picture the page draws, with its time. `stop` writes frames.txt for ffmpeg. */
async function startFilm(page, folder, { width, height }) {
  const frames = [];
  const camera = await page.context().newCDPSession(page);
  camera.on("Page.screencastFrame", ({ data: image, metadata, sessionId }) => {
    const file = `${String(frames.length).padStart(6, "0")}.jpg`;
    writeFileSync(join(folder, file), Buffer.from(image, "base64"));
    frames.push({ file, at: metadata.timestamp });
    camera.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await camera.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
  return { async stop() {
    await camera.send("Page.stopScreencast");
    const list = frames.map(({ file, at }, i) => `file '${file}'\nduration ${((frames[i + 1]?.at ?? at + 1 / 60) - at).toFixed(5)}`);
    writeFileSync(join(folder, "frames.txt"), `${list.join("\n")}\n`);
    return frames;
  } };
}

async function record(browser, url, name, { run, prepare, testnet }, data) {
  const folder = mkdtempSync(join(tmpdir(), "run-it-back-clip-"));
  const context = await browser.newContext({ viewport: SIZE });
  await context.addInitScript(instrument);
  if (testnet) await context.route("**/vendor/data.mjs", (route) => route.fulfill({ contentType: "text/javascript", body: data }));
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => window.runItBack?.stage.phase === "ready");
  await page.mouse.click(5, SIZE.height - 5); // lets the page make sound; nothing is there
  await prepare?.(page);

  const film = await startFilm(page, folder, SIZE);
  await run(page);
  const frames = await film.stop();
  const sound = await page.evaluate(async () => window.tape && { startedAt: window.tape.startedAt, bytes: await window.tape.stop() });
  await context.close();

  const seconds = frames.at(-1).at - frames[0].at;
  const input = ["-f", "concat", "-i", join(folder, "frames.txt")];
  if (sound) {
    writeFileSync(join(folder, "sound.webm"), Uint8Array.from(sound.bytes));
    // Both clocks are the computer's own, so the difference between the two starts lines them up.
    input.push("-itsoffset", (sound.startedAt - frames[0].at).toFixed(3), "-i", join(folder, "sound.webm"));
  }
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}.mp4`);
  execFileSync("ffmpeg", ["-v", "error", "-y", ...input, "-t", seconds.toFixed(3), "-r", "60", "-c:v", "libx264", "-preset", "medium", "-crf", "14",
    "-pix_fmt", "yuv420p", ...(sound ? ["-c:a", "aac", "-b:a", "192k"] : []), "-movflags", "+faststart", file]);
  rmSync(folder, { recursive: true });
  console.log(`web/clips/${name}.mp4: ${seconds.toFixed(1)} s, ${(frames.length / seconds).toFixed(0)} new pictures a second${sound ? ", with sound" : ""}`);
}

/**
 * The picture and the loop at the top of the README: level 1, against the ghost of
 * its real opening record. The player's run is the "best" one of levels/shipped.mjs.
 */
async function media(browser, url) {
  const { best } = SHIPPED[0];
  const folder = new URL("../media/", import.meta.url);
  mkdirSync(folder, { recursive: true });

  /** A page with the race on, whose network never answers and whose banner stays away. */
  const race = async (viewport) => {
    const context = await browser.newContext({ viewport });
    await context.route(/^https:/, () => {});
    await context.addInitScript(() => localStorage.setItem("run-it-back:learnt", "true")); // no key hints: somebody who has played before
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.runItBack?.stage.phase === "ready");
    await page.keyboard.press("KeyG");
    return page;
  };
  const until = (page, tick) => page.waitForFunction((wanted) => window.runItBack.stage.ticks >= wanted, tick, { polling: "raf", timeout: 60_000 });

  const still = await race({ width: 1280, height: 720 });
  await drive(still, best);
  await until(still, HERO_TICK);
  await still.screenshot({ path: fileURLToPath(new URL("hero.png", folder)) });
  await still.context().close();

  // At this size one art pixel is four screen pixels, so half the size is still sharp.
  const size = { width: 1280, height: 800 };
  const page = await race(size);
  const temporary = mkdtempSync(join(tmpdir(), "run-it-back-media-"));
  const film = await startFilm(page, temporary, size);
  await drive(page, best);
  await page.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
  await wait(page, 1.6);
  const frames = await film.stop();
  await page.context().close();
  const total = frames.at(-1).at - frames[0].at;
  const palette = "split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle";
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-i", join(temporary, "frames.txt"), "-ss", Math.max(0, total - LOOP_SECONDS).toFixed(2),
    "-vf", `fps=20,scale=640:-1:flags=area,${palette}`, "-loop", "0", fileURLToPath(new URL("play.gif", folder))]);
  rmSync(temporary, { recursive: true });
  for (const name of ["hero.png", "play.gif"]) console.log(`web/media/${name}: ${Math.round(statSync(new URL(name, folder)).size / 1024)} KB`);
}

const asked = process.argv.slice(2);
const names = asked[0] === "media" ? [] : asked[0] === "all" ? Object.keys(SCENARIOS) : asked;
const unknown = names.filter((name) => !SCENARIOS[name]);
if ((names.length === 0 && asked[0] !== "media") || unknown.length) {
  if (unknown.length) console.error(`Unknown: ${unknown.join(", ")}`);
  console.log("Scenarios (or all):");
  for (const [name, { about, testnet }] of Object.entries(SCENARIOS)) console.log(`  ${name.padEnd(16)}${about}${testnet ? " (testnet)" : ""}`);
  process.exit(unknown.length ? 1 : 0);
}
const site = await serve();
const browser = await launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  if (asked[0] === "media") await media(browser, site.url);
  const hub = names.some((name) => SCENARIOS[name].testnet) && (console.log("making a hub on testnet for the clips…"), await makeTestHub());
  for (const name of names) await record(browser, site.url, name, SCENARIOS[name], hub?.data);
} finally {
  await browser.close();
  await site.close();
}
