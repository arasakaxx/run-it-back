// Everything that must work when Stellar's servers cannot be reached.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeInputs, loadEngine } from "../../engine-web/engine.mjs";
import { solve } from "../../tools/solver.mjs";
import { snapshot } from "../../web/vendor/data.mjs";
import { DESKTOP, PHONE, PHONE_WIDE, drive, layoutFaults, leave, shot, stage, visit } from "./harness.mjs";

export async function offlineTests(suite, browser, url) {
  const engine = await loadEngine();
  const first = snapshot.levels[0];
  const level = Uint8Array.from(Buffer.from(first.data, "hex"));
  const fast = solve(engine, level);
  const record = Uint8Array.from(Buffer.from(first.record.inputs, "hex"));
  const offline = { offline: true };

  await suite.step("the page is playable before any network answer", async () => {
    const page = await visit(browser, url, offline);
    const ready = await page.evaluate(() => performance.now());
    assert.ok(ready < 2000, `ready after ${ready} ms`);
    assert.equal(await page.evaluate(() => window.runItBack.world.live), false);
    await shot(page, "01-first-screen-desktop");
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

  await suite.step("dying restarts at once, counts the attempt, and brings the ghost", async () => {
    const page = await visit(browser, url, offline);
    assert.equal((await stage(page)).ghostVisible, false);
    await page.keyboard.down("ArrowRight"); // straight into the spikes
    await page.waitForFunction(() => window.runItBack.stage.phase === "dead");
    await shot(page, "02-death-desktop");
    const died = await page.evaluate(() => performance.now());
    await page.waitForFunction(() => window.runItBack.stage.phase === "running" && window.runItBack.stage.attempts === 2);
    const back = await page.evaluate(() => performance.now());
    assert.ok(back - died < 800, `back after ${back - died} ms`);
    assert.equal((await stage(page)).ghostVisible, true);
    await page.waitForFunction(() => window.runItBack.stage.ticks > 40);
    await shot(page, "03-ghost-race-desktop");
    assert.match(await page.textContent("#hud-attempt"), /Attempt 2/);
    await page.keyboard.up("ArrowRight");
    await page.keyboard.press("KeyR");
    assert.equal((await stage(page)).attempts, 3);
    await leave(page);
    return `playing again ${Math.round(back - died)} ms after the death screen`;
  });

  await suite.step("a clear with real key events gives the engine's own result", async () => {
    const page = await visit(browser, url, offline);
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
    await shot(page, "04-result-faster-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    await page.getByRole("button", { name: "Check my run" }).click();
    await page.waitForSelector("#result .bad", { timeout: 40_000 });
    assert.match(await page.textContent("#result .bad"), /did not answer/);
    await page.keyboard.press("KeyR");
    assert.equal((await stage(page)).phase, "ready");
    await leave(page);
    return `${run.ticks} ticks, ${run.inputs.length} bytes`;
  });

  await suite.step("a slower clear shows the gap", async () => {
    const page = await visit(browser, url, offline);
    // The record itself plus a pause in front, which starts with a short step left.
    await drive(page, Uint8Array.from([1, 0xf8 & (29 << 3), ...record]));
    await page.waitForFunction(() => ["cleared", "dead"].includes(window.runItBack.stage.phase), null, { timeout: 30_000 });
    assert.equal((await stage(page)).phase, "cleared");
    await page.waitForSelector("#result:not([hidden])");
    assert.match(await page.textContent("#result"), /s behind the record/);
    await page.waitForTimeout(400);
    await shot(page, "05-result-slower-desktop");
    await leave(page);
  });

  await suite.step("the record can be watched, and its buttons are shown", async () => {
    const page = await visit(browser, url, offline);
    await page.keyboard.press("KeyV");
    await page.waitForFunction(() => window.runItBack.stage.ticks > 100);
    await shot(page, "06-watch-record-desktop");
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

  await suite.step("panels: levels, engine room, how it works", async () => {
    const page = await visit(browser, url, offline);
    await page.waitForSelector("#notice:not([hidden])", { timeout: 20_000 });
    await page.getByRole("button", { name: "Levels", exact: true }).click();
    assert.equal(await page.locator("#level-list li").count(), snapshot.levels.length);
    assert.equal(await page.evaluate(() => window.runItBack.stage.paused), true);
    await shot(page, "07-levels-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    const last = snapshot.levels.at(-1).info.address;
    await page.locator(`[data-level="${last}"] button.main`).click();
    assert.equal(await page.evaluate(() => window.runItBack.level.address), last);
    assert.match(page.url(), new RegExp(`level=${last}`));
    await page.getByRole("button", { name: "How it works" }).click();
    await shot(page, "08-how-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !window.runItBack.stage.paused);
    await page.getByRole("button", { name: "Engine room" }).click();
    await page.waitForSelector("#engine-now .bad", { timeout: 40_000 });
    assert.equal(await page.locator("#engine-history a").count(), 4);
    await leave(page);
  });

  await suite.step("a link opens its level, and a bad link says so", async () => {
    const { address } = snapshot.levels[2].info;
    const page = await visit(browser, url, { ...offline, path: `?level=${address}` });
    assert.equal(await page.evaluate(() => window.runItBack.level.address), address);
    await leave(page);
    const lost = await visit(browser, url, { ...offline, path: "?level=nonsense" });
    await lost.waitForFunction(() => /does not name a level/.test(document.querySelector("#notice").textContent));
    await leave(lost);
  });

  await suite.step("editor: draw, undo, clear, save as a file, open it again", async () => {
    const page = await visit(browser, url, { ...offline, path: "#make" });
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
    await shot(page, "09-editor-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    assert.equal(await page.getByRole("button", { name: "Publish…" }).isDisabled(), true);

    const mine = Uint8Array.from(Buffer.from(await bytes(), "hex"));
    const run = solve(engine, mine);
    await page.getByRole("button", { name: "Try it" }).click();
    await drive(page, run);
    await page.waitForFunction(() => window.runItBack.stage.phase === "cleared", null, { timeout: 30_000 });
    await page.waitForSelector("#result:not([hidden])");
    await page.waitForTimeout(400);
    await shot(page, "10-draft-cleared-desktop");
    assert.match(await page.textContent("#result"), /public, and the time to beat/);
    await page.locator("#result").getByRole("button", { name: "Publish…" }).click();
    await shot(page, "11-publish-desktop");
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
