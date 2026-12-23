// Laptop windows are low: every message on the page has to be read without
// hunting for it. The chain is played by a stand-in here, so that every state of
// the result card, the claim, the publish panel and the engine room can be shown.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SHIPPED } from "../../levels/shipped.mjs";

/** The engine the standing hub runs, so the stand-in chain shows a real code hash. */
const ENGINE = JSON.parse(readFileSync(new URL("../../deployment.json", import.meta.url), "utf8")).engineWasmHash;
import { DESKTOP, PHONE, drive, layoutFaults, leave, playNth, shot, visit, watchBear } from "./harness.mjs";

const SIZES = [[1366, 625], [1280, 680], [1440, 720], [1536, 730]];
export const LAPTOP = { viewport: { width: 1366, height: 625 } };
const TX = "5".repeat(64);

export async function lowWindowTests(suite, browser, url) {
  const screens = [
    ...SIZES.map(([width, height]) => [`${width}x${height}`, { viewport: { width, height } }]), ["1920x1080", DESKTOP], ["phone", PHONE],
  ];
  for (const [name, device] of screens) {
    await suite.step(`${name}: every answer, step and button can be seen`, async () => {
      const page = await visit(browser, url, { offline: true, device });
      let looked = 0;
      /** The whole element is in the window and nothing lies over it. */
      const see = async (selector, what) => {
        await page.waitForSelector(selector, { timeout: 10_000 });
        await page.waitForTimeout(260); // the card's entrance
        assert.deepEqual(await hiddenParts(page, selector), [], what);
        looked++;
      };
      const buttons = (box) => `${box} .actions button`;
      await page.waitForSelector("#notice:not([hidden])", { timeout: 20_000 }); // the banner takes room too

      // The result card and the contract's answer.
      await drive(page, SHIPPED[0].best);
      await page.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
      await see(buttons("#result"), "buttons of the result");
      await see("#result .bars", "times in the result");
      if (device !== PHONE) {
        await page.waitForTimeout(700); // the view glides aside
        const bear = await page.evaluate(() => {
          const { renderer, attempt } = window.runItBack.stage;
          const css = renderer.scale / (renderer.canvas.width / renderer.canvas.clientWidth);
          return (attempt.now.x / 256 + 16 - renderer.camera.x) * css;
        });
        assert.ok(bear < (await page.locator("#result").boundingBox()).x, "the bear at the lantern is beside the card");
      }
      await standIn(page);
      await page.getByRole("button", { name: "Check on-chain" }).click();
      await see("#result .good", "the contract's answer");
      await see(buttons("#result"), "buttons beside the answer");
      await shot(page, `60-answer-${name}`);
      await page.evaluate(() => { window.answer.state_hash = 1n; });
      await page.getByRole("button", { name: "Check on-chain" }).click();
      await see("#result .bad", "a different answer");

      // The claim: every step, every way it can stop, and its end.
      const show = (change) => page.evaluate(([more, tx]) => {
        const { level, result } = window.runItBack;
        result.showClaim({ level: level.address, name: level.name, player: "G", ticks: 515, previous: 626, commitTx: tx, step: "account", ...more });
      }, [change, TX]);
      for (const step of ["account", "seal", "wait", "open"]) {
        await show({ step });
        await see("#result .progress .now", `claim step ${step}`);
        await see(buttons("#result"), `buttons at step ${step}`);
      }
      await shot(page, `61-claiming-${name}`);
      await show({ step: "seal", elsewhere: true });
      await see("#result .info", "a claim in another tab");
      await show({ step: "open", trouble: { message: "", offline: true } });
      await see("#result .bad", "a claim that stopped");
      await see(buttons("#result"), "Carry on");
      for (const refused of [7, 9, 13]) {
        await show({ refused });
        await see("#result .bad", `refusal ${refused}`);
      }
      // The numbers over the level change with the card, not when the chain is read again.
      const before = await page.innerText("#hud-record");
      const after = await page.evaluate(([tx, inputs]) => {
        const { level, claims } = window.runItBack;
        claims.onChange({ level: level.address, name: level.name, player: "G", ticks: 515, previous: 626, inputs, commitTx: tx, revealTx: tx, step: "done" });
        return document.querySelector("#hud-record").innerText;
      }, [TX, Buffer.from(SHIPPED[0].best).toString("hex")]);
      const label = device === PHONE ? "Beat" : "Record";
      assert.deepEqual([before, after], [`${label} 10.433`, `${label} 8.583`]);
      await see("#result .good", "the record is taken");
      await see("#result .links", "links to the transactions");
      await see(buttons("#result"), "buttons at the end");
      await shot(page, `62-claimed-${name}`);
      assert.deepEqual(await layoutFaults(page), []);

      // Watching the record: the controls are in view and do not hide the bear.
      await page.keyboard.press("KeyR");
      await playNth(page, 6);
      await page.keyboard.press("KeyV");
      await watchBear(page);
      await see("#film button", "replay buttons");
      await see("#film-title", "replay title");
      await page.waitForFunction(() => window.runItBack.stage.ticks > 240, null, { timeout: 20_000 });
      await shot(page, `63-replay-${name}`);
      assert.deepEqual((await page.evaluate(() => window.hidden.faults)).slice(0, 2), [], "the bear during the replay");
      await page.keyboard.press("KeyV");

      // The engine room's answer.
      await page.getByRole("button", { name: "Engine room" }).click();
      await page.getByRole("button", { name: "Replay every open record" }).click();
      await see("#engine-now .good", "the replayed records");
      await shot(page, `64-engine-room-${name}`);
      await page.keyboard.press("Escape");

      // Publishing: what it says while it works, when it fails, and at the end.
      await page.getByRole("button", { name: "Make a level" }).click();
      await page.getByRole("button", { name: "Try it" }).click();
      await drive(page, Uint8Array.from([...Array(5).fill(0xfa), ...Array(3).fill(0xfe), ...Array(12).fill(0xfa)]));
      await page.evaluate(() => { window.runItBack.stage.on.clear({ ticks: 200, inputs: Uint8Array.from([0xfa]), stateHash: 1n }); });
      await page.waitForSelector("#result:not([hidden])");
      await see(buttons("#result"), "buttons after clearing a draft");
      await page.locator("#result").getByRole("button", { name: "Publish…" }).click();
      await page.waitForFunction(() => /At least 30 XLM/.test(document.querySelector("#publish-body").textContent));
      for (const field of ["#prize", "#duration", "#publish-body .actions button"]) {
        await page.locator(field).scrollIntoViewIfNeeded();
        await see(field, `publish panel: ${field}`);
      }
      const go = page.getByRole("button", { name: "Publish on testnet" });
      await go.click();
      await see("#publish-body [aria-live] .info", "what publishing is doing");
      await shot(page, `65-publishing-${name}`);
      await page.evaluate(() => window.finish.fail());
      await see("#publish-body [aria-live] .bad", "why publishing failed");
      await see("#publish-body .actions button", "the button to try again");
      await go.click();
      await page.waitForSelector("#publish-body [aria-live] .info");
      await page.evaluate(() => window.finish.succeed());
      await see("#publish-body .good", "published");
      await see("#share", "the link to share");
      await see("#publish-body .actions button", "Copy the link");
      await leave(page);
      return `${looked} looks`;
    });
  }
}

/** Points of the matching elements that are outside the window or under something else. */
function hiddenParts(page, selector) {
  return page.evaluate((wanted) => [...document.querySelectorAll(wanted)].flatMap((element) => {
    const box = element.getBoundingClientRect();
    const faults = [];
    for (const across of [0.02, 0.5, 0.98]) {
      for (const down of [0.05, 0.5, 0.95]) {
        const [x, y] = [box.left + box.width * across, box.top + box.height * down];
        const top = document.elementFromPoint(x, y);
        if (!element.contains(top)) {
          faults.push(`${element.textContent.slice(0, 30)} at ${Math.round(x)},${Math.round(y)}: ${top ? top.id || top.className || top.tagName : "outside"}`);
        }
      }
    }
    return faults;
  }), selector);
}

/** A chain that agrees with everything, and publishing that ends when the test says so. */
function standIn(page) {
  return page.evaluate((engine) => {
    const app = window.runItBack;
    const { tick, stateHash } = app.stage.attempt.now;
    window.answer = { cleared: true, ticks: tick, state_hash: stateHash, death: 0 };
    app.world.refresh = async () => true;
    app.world.chain = {
      check: async () => window.answer,
      smallestPrize: async () => 300_000_000n,
      limits: async () => ({ levels: 30, ticks: 18_000 }),
      engineRoom: async () => ({
        engine, pending: null, config: { timelock_ledgers: 720 }, open: Array(8).fill("C"), version: 1, latest: app.world.latest,
      }),
      hub: { view: async () => true },
    };
    app.publish = (_, say) => new Promise((resolve, reject) => {
      say("The contract is replaying your clear and creating the level. About 5 seconds…");
      window.finish = {
        fail: () => reject(Object.assign(new Error("test"), { code: 3 })),
        succeed: () => resolve({ address: app.level?.address ?? app.world.first().address, txHash: "5".repeat(64), creator: "G".repeat(56) }),
      };
    });
  }, ENGINE);
}
