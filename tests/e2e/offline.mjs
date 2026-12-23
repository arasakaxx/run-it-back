// Everything that must work when Stellar's servers cannot be reached.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeInputs, loadEngine } from "../../engine-web/engine.mjs";
import { SHIPPED } from "../../levels/shipped.mjs";
import { solve } from "../../tools/solver.mjs";
import { serve } from "../../web/tools/serve.mjs";
import { history, snapshot } from "../../web/vendor/data.mjs";
import { DESKTOP, PHONE, PHONE_WIDE, drive, layoutFaults, leave, playNth, shot, slower, stage, visit, watchBear } from "./harness.mjs";
import { LAPTOP } from "./low-windows.mjs";

export async function offlineTests(suite, browser, url) {
  const engine = await loadEngine();
  const first = snapshot.levels[0];
  const { level, best: fast, opening: record } = SHIPPED[0];
  const second = `?level=${snapshot.levels[1].info.address}`;
  const offline = { offline: true };

  await suite.step("the site ships with the eight levels and their opening records", async () => {
    assert.equal(snapshot.levels.length >= SHIPPED.length, true, "run npm run snapshot:web after deploying the eight levels");
    SHIPPED.forEach((shipped, n) => {
      assert.equal(snapshot.levels[n].data, Buffer.from(shipped.level).toString("hex"), shipped.name);
    });
  });

  for (const [size, device] of [["desktop", DESKTOP], ["laptop", LAPTOP]]) {
    await suite.step(`${size}: the page is playable before any network answer`, async () => {
      const page = await visit(browser, url, { ...offline, device });
      const ready = await page.evaluate(() => performance.now());
      assert.ok(ready < 2000, `ready after ${ready} ms`);
      assert.equal(await page.evaluate(() => window.runItBack.world.live), false);
      await shot(page, `01-first-screen-${size}`);
      assert.deepEqual(await layoutFaults(page), []);
      const before = await stage(page);
      await page.keyboard.down("ArrowRight");
      await page.waitForFunction(() => window.runItBack.stage.ticks > 20);
      await page.keyboard.up("ArrowRight");
      const after = await stage(page);
      assert.ok(after.x > before.x + 256 * 16, "the arrow key moves the bear");
      assert.equal(await page.evaluate(() => document.querySelector("#intro").classList.contains("gone")), true);
      await page.waitForSelector("#notice:not([hidden])", { timeout: 20_000 });
      assert.match(await page.textContent("#notice"), /Offline play/);
      await leave(page);
      return `ready ${Math.round(ready)} ms after navigation`;
    });

    await suite.step(`${size}: dying restarts at once, counts the attempt, and brings the ghost`, async () => {
      const page = await visit(browser, url, { ...offline, device, path: second });
      assert.equal((await stage(page)).ghostVisible, false);
      await page.keyboard.down("ArrowRight"); // straight into the spikes
      await page.waitForFunction(() => window.runItBack.stage.phase === "dead");
      await shot(page, `02-death-${size}`);
      const died = await page.evaluate(() => performance.now());
      await page.waitForFunction(() => window.runItBack.stage.phase === "running" && window.runItBack.stage.attempts === 2);
      const back = await page.evaluate(() => performance.now());
      assert.ok(back - died < 800, `back after ${back - died} ms`);
      assert.equal((await stage(page)).ghostVisible, true);
      await page.waitForFunction(() => window.runItBack.stage.ticks > 40);
      await shot(page, `03-ghost-race-${size}`);
      assert.match(await page.textContent("#hud-attempt"), /Attempt 2/);
      await page.keyboard.up("ArrowRight");
      await page.keyboard.press("KeyR");
      assert.equal((await stage(page)).attempts, 3);
      await leave(page);
      return `playing again ${Math.round(back - died)} ms after the death screen`;
    });

    await suite.step(`${size}: a clear with real key events gives the engine's own result`, async () => {
      const page = await visit(browser, url, { ...offline, device });
      await drive(page, fast);
      await page.waitForFunction(() => window.runItBack.stage.phase === "cleared", null, { timeout: 30_000 });
      const run = await page.evaluate(() => {
        const { attempt } = window.runItBack.stage;
        return { ticks: attempt.now.tick, stateHash: String(attempt.now.stateHash), inputs: Array.from(attempt.inputs) };
      });
      const replay = engine.replay(level, Uint8Array.from(run.inputs));
      const expected = engine.replay(level, fast);
      assert.equal(run.ticks, expected.ticks);
      assert.equal(run.stateHash, String(expected.stateHash));
      assert.equal(replay.stateHash, expected.stateHash);
      assert.deepEqual(decodeInputs(run.inputs), decodeInputs(fast).slice(0, expected.ticks));
      await page.waitForSelector("#result:not([hidden])");
      assert.match(await page.textContent("#result"), /Faster than the record/);
      await page.waitForTimeout(400);
      await shot(page, `04-result-faster-${size}`);
      assert.deepEqual(await layoutFaults(page), []);
      await page.getByRole("button", { name: "Check on-chain" }).click();
      await page.waitForSelector("#result .bad", { timeout: 40_000 });
      assert.match(await page.textContent("#result .bad"), /did not answer/);
      await page.keyboard.press("KeyR");
      assert.equal((await stage(page)).phase, "ready");
      await leave(page);
      return `${run.ticks} ticks, ${run.inputs.length} bytes`;
    });

    await suite.step(`${size}: a slower clear shows the gap`, async () => {
      const page = await visit(browser, url, { ...offline, device });
      await drive(page, slower(engine, level, record));
      await page.waitForFunction(() => ["cleared", "dead"].includes(window.runItBack.stage.phase), null, { timeout: 30_000 });
      assert.equal((await stage(page)).phase, "cleared");
      await page.waitForSelector("#result:not([hidden])");
      assert.match(await page.textContent("#result"), /s behind the record/);
      await page.waitForTimeout(400);
      await shot(page, `05-result-slower-${size}`);
      await leave(page);
    });
  }

  await suite.step("a visitor is led through all eight levels without the chain", async () => {
    const page = await visit(browser, url, offline);
    for (const [n, { name, confident }] of SHIPPED.entries()) {
      assert.equal(await page.textContent("#hud-name"), name);
      await drive(page, confident);
      await page.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
      assert.match(await page.textContent("#result"), n === 7 ? /cleared all 8 levels/ : new RegExp(`cleared ${n + 1} of 8 levels`));
      if (n === 4) await page.reload(); // progress is kept: the site opens on the next level
      else if (n < 7) await page.keyboard.press("KeyN");
      if (n === 4) {
        await page.waitForFunction(() => window.runItBack?.stage.phase === "ready");
        await page.goto(url);
        await page.waitForFunction(() => window.runItBack?.stage.phase === "ready");
      }
    }
    await page.waitForTimeout(400);
    await shot(page, "19-last-level-cleared-desktop");
    await page.getByRole("button", { name: "All levels" }).click();
    assert.equal(await page.locator("#level-list .cleared").count(), 8);
    await shot(page, "07-levels-all-cleared-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    await leave(page);
  });

  for (const [device, name] of [[DESKTOP, "desktop"], [PHONE, "phone"], [PHONE_WIDE, "phone-wide"]]) {
    await suite.step(`${name}: the bear stays in view through every level's opening and best run`, async () => {
      let frames = 0;
      await pairwise(SHIPPED, async ({ opening, best, openingTicks, bestTicks }, n) => {
        const page = await visit(browser, url, { ...offline, device });
        await playNth(page, n);
        await watchBear(page);
        for (const [log, ticks] of [[opening, openingTicks], [best, bestTicks]]) {
          await drive(page, log);
          const half = Math.round(ticks * 0.55);
          await page.waitForFunction((at) => window.runItBack.stage.ticks >= at, half, { timeout: 120_000 });
          assert.deepEqual(await layoutFaults(page), [], SHIPPED[n].name);
          if (log === best) await shot(page, `3${n + 1}-level-${name}`);
          await page.waitForFunction(() => window.runItBack.stage.phase === "cleared", null, { timeout: 120_000 });
          assert.equal((await stage(page)).tick, ticks);
          await page.keyboard.press("KeyR");
        }
        const { hidden } = await page.evaluate(() => ({ hidden: window.hidden }));
        assert.deepEqual(hidden.faults.slice(0, 3), [], `${SHIPPED[n].name}: ${hidden.faults.length} of ${hidden.frames} frames`);
        await leave(page);
        frames += hidden.frames;
      });
      return `${frames} frames checked`;
    });
  }

  for (const [name, device] of [["desktop", DESKTOP], ["phone, less motion", { ...PHONE, reducedMotion: "reduce" }]]) {
    await suite.step(`${name}: a newcomer who only holds right is shown the way back`, async () => {
      const page = await visit(browser, url, { ...offline, device });
      await page.waitForSelector("#notice:not([hidden])", { timeout: 20_000 }); // the layout is settled
      await watchBear(page);
      await newcomer(page);
      await page.waitForFunction(() => window.runItBack.stage.phase === "cleared", null, { timeout: 60_000 });
      const { frames, touching, before, places } = await page.evaluate(() => window.arrow);
      assert.ok(frames > 30, `the arrow was drawn in ${frames} frames`);
      assert.deepEqual(touching.slice(0, 3), [], "the arrow lies on the bear or on the numbers");
      assert.ok(before > 4 * 60 && before < 8 * 60, `the arrow came ${before} ticks after the bear had passed the lantern`);
      assert.equal(places > 1, device === DESKTOP, "it moves a little, unless the visitor asked for less motion");
      assert.deepEqual((await page.evaluate(() => window.hidden.faults)).slice(0, 3), [], "the bear stays in view");
      // Whoever has cleared the level does not need it again, today or tomorrow.
      await page.keyboard.press("KeyR");
      assert.equal(await page.evaluate(() => window.runItBack.stage.guided), false);
      const address = await page.evaluate(() => window.runItBack.level.address);
      await page.goto(`${url}?level=${address}`);
      await page.waitForFunction(() => window.runItBack?.stage.phase === "ready");
      assert.equal(await page.evaluate(() => window.runItBack.stage.guided), false);
      await leave(page);
      return `${before} ticks after passing the lantern, ${frames} frames`;
    });
  }

  await suite.step("the lantern is dark until the last firefly is in", async () => {
    const page = await visit(browser, url, offline);
    await playNth(page, 4); // Cable Car at Midnight: the last firefly is behind the lantern
    await drive(page, SHIPPED[4].best);
    await page.waitForFunction(() => {
      const { stage: s } = window.runItBack;
      return Math.abs(s.attempt.now.x / 256 - s.renderer.goals[0].x) < 40;
    }, null, { timeout: 60_000, polling: 16 });
    assert.equal(await page.evaluate(() => window.runItBack.stage.phase), "running");
    assert.match(await page.textContent("#hud-split"), /Firefly 2 of 3/);
    await shot(page, "20-dark-lantern-desktop");
    await page.waitForFunction(() => {
      const { stage: s } = window.runItBack;
      return s.starsTaken === 2 ** s.level.stars.length - 1;
    }, null, { timeout: 30_000, polling: 16 });
    await page.waitForTimeout(120);
    await shot(page, "21-lit-lantern-desktop");
    await leave(page);
  });

  for (const [size, device] of [["desktop", DESKTOP], ["laptop", LAPTOP]]) {
    await suite.step(`${size}: the record can be watched, and its buttons are shown`, async () => {
      const page = await visit(browser, url, { ...offline, device });
      await page.keyboard.press("KeyV");
      await page.waitForFunction(() => window.runItBack.stage.ticks > 100);
      await shot(page, `06-watch-record-${size}`);
      assert.deepEqual(await layoutFaults(page), []);
      const film = await page.evaluate(() => {
        const { film: f } = window.runItBack.stage;
        return { cleared: f.cleared, ticks: f.ticks, stateHash: String(f.end.stateHash) };
      });
      assert.deepEqual(film, { cleared: true, ticks: first.record.ticks, stateHash: first.record.state_hash });
      await page.getByRole("button", { name: "Race it" }).click();
      assert.equal((await stage(page)).phase, "ready");
      await leave(page);
    });

    await suite.step(`${size}: panels: levels, engine room, how it works`, async () => {
      const page = await visit(browser, url, { ...offline, device });
      await page.waitForSelector("#notice:not([hidden])", { timeout: 20_000 });
      await page.getByRole("button", { name: "Levels", exact: true }).click();
      assert.equal(await page.locator("#level-list li").count(), snapshot.levels.length);
      assert.equal(await page.evaluate(() => window.runItBack.stage.paused), true);
      await shot(page, `07-levels-${size}`);
      assert.deepEqual(await layoutFaults(page), []);
      const last = snapshot.levels[7].info.address;
      await page.locator(`[data-level="${last}"] button.main`).click();
      assert.equal(await page.evaluate(() => window.runItBack.level.address), last);
      assert.match(page.url(), new RegExp(`level=${last}`));
      await page.getByRole("button", { name: "How it works" }).click();
      await shot(page, `08-how-${size}`);
      assert.deepEqual(await layoutFaults(page), []);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !window.runItBack.stage.paused);
      await page.getByRole("button", { name: "Engine room" }).click();
      await page.waitForSelector("#engine-now .bad", { timeout: 40_000 });
      // Every number and link in the history is one that EVIDENCE.md has.
      const { demo, full } = history;
      const told = await page.evaluate(() => `${document.querySelector("#engine-history-note").innerText}\n${document.querySelector("#engine-history").innerText}`);
      const numbers = told.replaceAll(demo.date, "").replaceAll(full.date, "").match(/\d[\d,.]*\d|\d/g).map(Number);
      assert.deepEqual(numbers, [demo.levels, demo.levels, full.replayed, full.levels, Math.round(full.instructions / 1e6), full.limit / 1e6]);
      assert.doesNotMatch(told, /\b(two|three|four|five|eight|thirty)\b/i, "a number written out by hand");
      const hrefs = await page.locator("#engine-history a, #engine-history-note a").evaluateAll((links) => links.map(({ href }) => href.split("/").at(-1)));
      assert.deepEqual(hrefs, [demo.hub, demo.proposedBad, demo.rejected, demo.proposedGood, demo.accepted, full.hub, full.accepted]);
      await leave(page);
    });
  }

  await suite.step("a link opens its level, and a bad link says so", async () => {
    const { address } = snapshot.levels[2].info;
    const page = await visit(browser, url, { ...offline, path: `?level=${address}` });
    assert.equal(await page.evaluate(() => window.runItBack.level.address), address);
    await leave(page);
    const lost = await visit(browser, url, { ...offline, path: "?level=nonsense" });
    await lost.waitForFunction(() => /does not name a level/.test(document.querySelector("#notice").textContent));
    await leave(lost);
  });

  for (const [size, device] of [["desktop", DESKTOP], ["laptop", LAPTOP]]) {
    await suite.step(`${size}: editor: draw, undo, clear, save as a file, open it again`, async () => {
      const page = await visit(browser, url, { ...offline, device, path: "#make" });
      await page.waitForSelector("#editor canvas");
      const cell = async (x, y) => {
        const box = await page.locator("#editor .view > canvas").boundingBox();
        const { width } = await page.evaluate(() => ({ width: document.querySelector("#editor .view > canvas").width }));
        const unit = (box.width / width) * 16;
        return [box.x + (x + 1.5) * unit, box.y + (y + 1.5) * unit];
      };
      const paint = async (tool, from, to = from) => {
        await page.locator(`[data-tool="${tool}"]`).click();
        await page.mouse.move(...(await cell(...from)));
        await page.mouse.down();
        await page.mouse.move(...(await cell(...to)), { steps: 3 });
        await page.mouse.up();
      };
      const bytes = () => page.evaluate(async () => {
        const drafts = JSON.parse(localStorage.getItem("run-it-back:drafts"));
        return drafts[0].level;
      });
      const starter = await bytes();
      await paint("solid", [11, 9], [14, 9]); // close the gap
      await paint("spike", [17, 8]);
      await paint("spring", [6, 8]);
      await paint("burr", [20, 3]);
      const drawn = await bytes();
      assert.notEqual(drawn, starter);
      for (let n = 0; n < 4; n++) await page.getByRole("button", { name: "Undo" }).click();
      assert.equal(await bytes(), starter);
      for (let n = 0; n < 4; n++) await page.getByRole("button", { name: "Redo" }).click();
      assert.equal(await bytes(), drawn);
      await page.locator("#editor input[type=text]").fill("Test Ridge");
      await page.locator("#editor input[type=text]").press("Enter");
      await page.waitForTimeout(100);
      await shot(page, `09-editor-${size}`);
      assert.deepEqual(await layoutFaults(page), []);
      assert.equal(await page.getByRole("button", { name: "Publish…" }).isDisabled(), true);

      const mine = Uint8Array.from(Buffer.from(await bytes(), "hex"));
      const run = solve(engine, mine);
      await page.getByRole("button", { name: "Try it" }).click();
      await drive(page, run);
      await page.waitForFunction(() => window.runItBack.stage.phase === "cleared", null, { timeout: 30_000 });
      await page.waitForSelector("#result:not([hidden])");
      await page.waitForTimeout(400);
      await shot(page, `10-draft-cleared-${size}`);
      assert.match(await page.textContent("#result"), /public, and the time to beat/);
      await page.locator("#result").getByRole("button", { name: "Publish…" }).click();
      await page.waitForSelector("#publish[open] #prize"); // its code is loaded on demand
      await shot(page, `11-publish-${size}`);
      assert.match(await page.textContent("#publish-body"), /Your clear becomes public/);
      assert.deepEqual(await layoutFaults(page), []);
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Back to the editor" }).first().click();
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save as a file" }).click()]);
      const text = readFileSync(await download.path(), "utf8");
      assert.match(text, /^Run It Back level 1\nname: Test Ridge\nburr: /);
      const saved = await bytes();
      await page.locator("#editor input[type=file]").setInputFiles({ name: "level.txt", mimeType: "text/plain", buffer: Buffer.from(text) });
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("run-it-back:drafts")).length === 2);
      assert.equal(await bytes(), saved);
      await page.locator("#editor input[type=file]").setInputFiles({ name: "level.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
      await page.waitForFunction(() => /not a level file/.test(document.querySelector("#editor .status").textContent));
      await leave(page);
      return `cleared in ${engine.replay(mine, run).ticks} ticks`;
    });
  }

  await suite.step("a copy of web/ alone, somewhere else, is the whole game", async () => {
    const folder = mkdtempSync(join(tmpdir(), "run-it-back-site-"));
    cpSync(fileURLToPath(new URL("../../web/", import.meta.url)), folder, {
      recursive: true, filter: (path) => !["screenshots", "clips", "tools"].includes(basename(path)),
    });
    const copy = await serve(0, folder);
    try {
      const context = await browser.newContext(DESKTOP);
      const page = await context.newPage();
      const answers = [];
      page.on("response", (response) => answers.push([response.status(), response.url()]));
      await context.route(/^https:/, (route) => route.abort());
      await page.goto(copy.url);
      await page.waitForFunction(() => window.runItBack?.stage.phase === "ready");
      await drive(page, fast);
      await page.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
      assert.match(await page.textContent("#result"), /Faster than the record/);
      for (const [status, address] of answers) {
        assert.ok(status === 200 && address.startsWith(copy.url), `${status} ${address}`);
      }
      await context.close();
      return `${answers.length} files, all from under ${new URL(copy.url).pathname}`;
    } finally {
      await copy.close(); // an open server would keep the whole run from ending
      rmSync(folder, { recursive: true });
    }
  });

  await suite.step("a browser with no room left keeps everything while the tab is open, and says so", async () => {
    const page = await visit(browser, url, offline);
    await page.evaluate(() => {
      for (let size = 1 << 20; size >= 1; size >>= 1) {
        try {
          for (let n = 0; ; n++) localStorage.setItem(`filler-${size}-${n}`, "x".repeat(size));
        } catch { /* full for this size */ }
      }
    });
    await drive(page, fast);
    await page.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
    assert.match(await page.textContent("#notice"), /no room left .* Nothing is lost while this tab stays open/);
    assert.match(await page.textContent("#result"), /cleared 1 of 8/);
    const made = await page.evaluate(async () => {
      const { account } = await import("./src/chain.mjs");
      return account.getOrMake().address === account.get().address;
    });
    assert.equal(made, true, "the test account exists at least in this tab");
    await leave(page);
  });

  await suite.step("a site without levels and without the chain says what is wrong", async () => {
    const source = readFileSync(new URL("../../web/vendor/data.mjs", import.meta.url), "utf8");
    const data = source.replace(/^export const snapshot = .*$/m, () => `export const snapshot = ${JSON.stringify({ ...snapshot, levels: [] })};`);
    const context = await browser.newContext(DESKTOP);
    await context.route(/^https:/, (route) => route.abort());
    await context.route("**/vendor/data.mjs", (route) => route.fulfill({ contentType: "text/javascript", body: data }));
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForSelector("body > p.noscript", { timeout: 60_000 });
    assert.match(await page.textContent("body > p.noscript"), /has no levels of its own, and Stellar testnet did not answer/);
    assert.doesNotMatch(await page.textContent("body > p.noscript"), /undefined|WebAssembly/);
    await context.close();
  });

  await suite.step("phone: touch buttons play, everything fits", async () => {
    for (const [device, name] of [[PHONE, "phone"], [PHONE_WIDE, "phone-wide"]]) {
      const page = await visit(browser, url, { ...offline, device });
      await shot(page, `12-first-screen-${name}`);
      assert.deepEqual(await layoutFaults(page), [], name);
      const touch = await page.context().newCDPSession(page);
      const at = async (button) => {
        const box = await page.locator(`[data-button="${button}"]`).boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44);
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const [right, jump] = [{ ...(await at("right")), id: 1 }, { ...(await at("jump")), id: 2 }];
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [right] });
      await page.waitForFunction(() => window.runItBack.stage.ticks > 15);
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [right, jump] });
      await page.waitForFunction(() => window.runItBack.stage.attempt.now.vy < 0);
      await shot(page, `13-playing-${name}`);
      await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
      await page.waitForFunction(() => window.runItBack.input.sample() === 0);
      for (const [button, shotName] of [["Levels", "14-levels"], ["Make a level", "15-editor"], ["Engine room", "16-engine-room"], ["How it works", "17-how"]]) {
        await page.getByRole("button", { name: button, exact: true }).click();
        await page.waitForTimeout(300);
        await shot(page, `${shotName}-${name}`);
        assert.deepEqual(await layoutFaults(page), [], `${name} ${button}`);
        await page.keyboard.press("Escape");
      }
      await page.keyboard.press("KeyR");
      await drive(page, fast);
      await page.waitForSelector("#result:not([hidden])", { timeout: 30_000 });
      await page.waitForTimeout(400);
      await shot(page, `18-result-${name}`);
      assert.deepEqual(await layoutFaults(page), [], `${name} result`);
      await leave(page);
    }
  });

  await suite.step("frame time while playing", async () => {
    const page = await visit(browser, url, { ...offline, device: DESKTOP });
    const times = await page.evaluate(async () => {
      const { stage: s } = window.runItBack;
      const work = [];
      const draw = s.renderer.draw.bind(s.renderer);
      s.renderer.draw = (scene) => { const t = performance.now(); draw(scene); work.push(performance.now() - t); };
      const gaps = [];
      let last = 0;
      const loop = (now) => { if (last) gaps.push(now - last); last = now; if (gaps.length < 600) requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      window.dispatchEvent(new KeyboardEvent("keydown", { code: "ArrowRight" }));
      while (gaps.length < 600) await new Promise((resolve) => setTimeout(resolve, 50));
      const at = (list, share) => [...list].sort((a, b) => a - b)[Math.floor(list.length * share)];
      return { gap50: at(gaps, 0.5), gap95: at(gaps, 0.95), gap99: at(gaps, 0.99), draw50: at(work, 0.5), draw99: at(work, 0.99) };
    });
    await leave(page);
    // Gaps depend on what else this machine is doing; the page's own work does not.
    assert.ok(times.draw99 < 4 && times.gap50 < 18, JSON.stringify(times));
    return `1920x1080, 600 frames: median ${times.gap50.toFixed(1)} ms, p95 ${times.gap95.toFixed(1)}, p99 ${times.gap99.toFixed(1)}; drawing calls take ${times.draw50.toFixed(2)} ms, p99 ${times.draw99.toFixed(2)}`;
  });
}

/**
 * Presses keys like somebody who does not know the level: right all the way with
 * a jump every half second, up to the wall. Once the arrow has been there for a
 * second and a half, back to the left with one jump at the edge. Notes where the
 * arrow and the bear are drawn, from the canvas itself.
 */
async function newcomer(page) {
  await page.evaluate(() => {
    const { stage: s } = window.runItBack;
    const { context, canvas } = s.renderer;
    const notes = window.arrow = { frames: 0, touching: [], before: 0, places: 0 };
    const standing = new Set();
    const boxes = {};
    const drawImage = context.drawImage.bind(context);
    context.drawImage = (image, x, y, ...rest) => {
      drawImage(image, x, y, ...rest);
      const kind = { 11: "arrow", 18: "bear" }[image.width];
      if (!kind || (kind === "bear" && context.globalAlpha < 1)) return; // or it is the ghost
      const { a, d, e, f } = context.getTransform();
      const [ends, tops] = [[e + a * x, e + a * (x + image.width)], [f + d * y, f + d * (y + image.height)]];
      boxes[kind] = { left: Math.min(...ends), right: Math.max(...ends), top: Math.min(...tops), bottom: Math.max(...tops) };
    };
    const draw = s.renderer.draw.bind(s.renderer);
    s.renderer.draw = (scene) => {
      delete boxes.arrow;
      draw(scene);
      const { arrow, bear } = boxes;
      if (!arrow) return;
      notes.frames++;
      if (s.attempt.now.vx === 0 && s.attempt.now.grounded) notes.places = standing.add(Math.round(arrow.left)).size;
      const perCss = canvas.width / canvas.clientWidth;
      const at = canvas.getBoundingClientRect();
      const onPage = [...document.querySelectorAll(".hud b, .hud span, .tools button, .pad button, .keys")].filter((element) => element.checkVisibility({ opacityProperty: true }) && element.textContent.trim()).map((element) => {
        const box = element.getBoundingClientRect();
        return { what: element.id || element.textContent, left: (box.left - at.left) * perCss, right: (box.right - at.left) * perCss, top: (box.top - at.top) * perCss, bottom: (box.bottom - at.top) * perCss };
      });
      for (const other of [{ what: "bear", ...bear }, ...onPage]) {
        if (arrow.left < other.right && arrow.right > other.left && arrow.top < other.bottom && arrow.bottom > other.top) notes.touching.push(`${other.what} at tick ${s.ticks}`);
      }
    };

    const held = new Set();
    const hold = (code, down) => {
      if (held.has(code) === down) return;
      held[down ? "add" : "delete"](code);
      window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, bubbles: true, cancelable: true }));
    };
    let [seen, jumped] = [0, 0];
    s.beforeTick = (tick) => {
      const { x } = s.attempt.now;
      if (s.guide.arrow) seen++;
      else if (x / 256 > s.guide.lantern.x) notes.before++;
      const back = seen > 90;
      if (back && x / 4096 < 76 && !jumped) jumped = tick;
      hold("ArrowRight", !back);
      hold("ArrowLeft", back);
      hold("Space", back ? jumped > 0 && tick < jumped + 30 : seen < 30 && tick % 33 < 18);
    };
  });
}

/** Two at a time: more pages at once than that slow a laptop to a crawl. */
async function pairwise(items, action) {
  const queue = items.map((item, n) => () => action(item, n));
  await Promise.all([0, 1].map(async () => {
    while (queue.length) await queue.shift()();
  }));
}
