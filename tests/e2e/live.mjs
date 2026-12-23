// The whole life of a bounty through the page, on Stellar testnet: claim a
// record (with the tab closed half-way), publish a level from the editor, pay it
// out. It runs on a hub made for the test, so the public hub's list stays clean.
// The runs come from tools/solver.mjs and are pressed as real key events.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { loadEngine } from "../../engine-web/engine.mjs";
import { LEVELS } from "../../levels/levels.mjs";
import { accounts, createHub, explorer, hubCaller, untilLedger, upload } from "../../scripts/lib/testnet.mjs";
import { solve } from "../../tools/solver.mjs";
import { takeSnapshot } from "../../web/tools/snapshot.mjs";
import { ENDPOINTS } from "../../web/src/rpc.mjs";
import { PHONE, drive, layoutFaults, leave, shot, visit } from "./harness.mjs";

const XLM = 10_000_000n;
const DAY = 17_280;
const SHORT_MINUTES = 2;
const root = new URL("../../", import.meta.url);

export async function liveTests(suite, browser, url) {
  const engine = await loadEngine();
  const { name, bytes } = LEVELS[0];
  const fast = solve(engine, bytes);
  const opening = solve(engine, bytes, { wait: 45, shave: false });
  const ticks = engine.replay(bytes, fast).ticks;
  const lines = [];
  const note = (text, hash) => lines.push(`- ${text}${hash ? `: [\`${hash}\`](${explorer.tx(hash)})` : ""}`);
  let hub;
  let address;
  let data;

  await suite.step("live: a hub and a first level for this test", async () => {
    const { admin, creator } = await accounts(["admin", "creator"]);
    const [hubWasm, engineWasm] = [await upload("hub", admin.signer), await upload("level_v1", admin.signer)];
    const created = await createHub({ admin, hubHash: hubWasm.wasmHash, engineHash: engineWasm.wasmHash, timelock: 720 });
    hub = hubCaller(created.id);
    const sent = await hub.send("create_level", {
      creator: creator.address, level: bytes, inputs: opening, pot: 250n * XLM, duration_ledgers: 28 * DAY,
    }, creator.signer);
    address = sent.value;
    data = await dataFor(hub.id, address, sent.txHash);
    lines.push(`Hub made for this test: [\`${hub.id}\`](${explorer.contract(hub.id)})`, "");
    note(`"${name}" published by a script with a prize of 250 XLM`, sent.txHash);
  });
  if (!hub || !data) return;

  await suite.step("live: every RPC server answers a browser", async () => {
    const page = await visit(browser, url, { data });
    const answers = await page.evaluate(async (urls) => {
      const { AnyServer } = await import("./src/rpc.mjs");
      const ask = async (one) => {
        let last;
        for (let n = 0; n < 3; n++) { // a public server may be slow once; it has to answer a browser at all
          try {
            return (await new AnyServer([one]).getLatestLedger()).sequence;
          } catch (error) {
            last = String(error.cause ?? error);
          }
        }
        return last;
      };
      return Promise.all(urls.map(ask));
    }, ENDPOINTS);
    for (const [i, answer] of answers.entries()) assert.equal(typeof answer, "number", `${ENDPOINTS[i]}: ${answer}`);
    // With the first server cut off, the page finds the next one by itself.
    await page.context().route("https://soroban-testnet.stellar.org/**", (route) => route.abort());
    const fallback = await page.evaluate(async () => {
      const { AnyServer } = await import("./src/rpc.mjs");
      const server = new AnyServer();
      await server.getLatestLedger();
      return server.url;
    });
    assert.equal(fallback, ENDPOINTS[1]);
    page.problems = page.problems.filter((text) => !/Failed to load resource/.test(text));
    await leave(page);
    return `ledgers ${answers.join(", ")}`;
  });

  let player;
  await suite.step("live: check for free, claim, close the tab half-way, finish on return", async () => {
    const page = await visit(browser, url, { data });
    await page.waitForFunction(() => window.runItBack.world.live, null, { timeout: 40_000 });
    await drive(page, fast);
    await page.waitForSelector("#result:not([hidden])", { timeout: 30_000 });
    await page.getByRole("button", { name: "Check my run" }).click();
    await page.waitForSelector("#result .good, #result .bad", { timeout: 40_000 });
    assert.match(await page.textContent("#result"), /The contract agrees/);
    await shot(page, "20-checked-on-chain-desktop");
    assert.deepEqual(await layoutFaults(page), []);

    await page.getByRole("button", { name: "Claim the record" }).click();
    const claims = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("run-it-back:claims") ?? "{}")));
    await page.waitForFunction(() => /"step":"(seal|wait)"/.test(localStorage.getItem("run-it-back:claims")), null, { timeout: 60_000 });
    await shot(page, "21-claiming-desktop");
    await page.waitForFunction(() => /"commitLedger"/.test(localStorage.getItem("run-it-back:claims")), null, { timeout: 60_000, polling: 20 });
    await page.reload(); // the tab closes between the two transactions
    const [half] = await claims();
    assert.equal(half.step, "wait");
    assert.equal((await hub.view("record", { level: address })).ticks, engine.replay(bytes, opening).ticks);

    await page.waitForFunction(() => /"step":"done"/.test(localStorage.getItem("run-it-back:claims")), null, { timeout: 90_000 });
    await page.locator("#claim-pill").click();
    await page.waitForTimeout(400);
    assert.match(await page.textContent("#result"), /got the same result as your browser/);
    await shot(page, "22-claimed-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    const [claim] = await claims();
    player = claim.player;
    const record = await hub.view("record", { level: address });
    assert.equal(record.holder, player);
    assert.equal(record.ticks, ticks);
    note("The page sealed a run (commit)", claim.commitTx);
    note(`After the tab was closed and opened again, the page opened the run (reveal); the contract replayed ${ticks} ticks and moved the record`, claim.revealTx);

    // The new record is the ghost now, and a slower run sees the gap.
    await page.waitForFunction((wanted) => window.runItBack.level.record.ticks === wanted, ticks);
    await page.keyboard.press("KeyR");
    await drive(page, opening.slice(1)); // without part of the creator's wait
    await page.waitForFunction(() => ["cleared", "dead"].includes(window.runItBack.stage.phase), null, { timeout: 30_000 });
    await page.getByRole("button", { name: "Engine room" }).click();
    await page.waitForSelector("#engine-now .facts", { timeout: 40_000 });
    await page.getByRole("button", { name: "Replay every open record" }).click();
    await page.waitForSelector("#engine-now .good", { timeout: 40_000 });
    await shot(page, "23-engine-room-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "How it works" }).click();
    await page.waitForFunction(() => /test XLM$/.test(document.querySelector("#account-info dd:last-child")?.textContent ?? ""), null, { timeout: 30_000 });
    await page.locator("#account-info").scrollIntoViewIfNeeded();
    await shot(page, "23-test-account-desktop");
    await leave(page);
    return `record ${ticks} ticks held by the page's own account`;
  });

  await suite.step("live: publish from the editor, be refused as its creator, pay it out", async () => {
    const page = await visit(browser, url, { data, path: "#make" });
    await page.waitForSelector("#editor canvas");
    await page.locator("#editor input[type=text]").fill("Editor Test");
    await page.locator("#editor input[type=text]").press("Enter");
    const mine = Uint8Array.from(Buffer.from(await page.evaluate(() => JSON.parse(localStorage.getItem("run-it-back:drafts"))[0].level), "hex"));
    await page.getByRole("button", { name: "Try it" }).click();
    const quick = solve(engine, mine);
    // Half a second against the wall first, so that the creator can be faster later.
    await drive(page, Uint8Array.from([1 | (29 << 3), ...quick]));
    await page.waitForSelector("#result:not([hidden])", { timeout: 30_000 });
    await page.locator("#result").getByRole("button", { name: "Publish…" }).click();
    await page.waitForSelector("#duration");
    // The shortest choice on the page is ten minutes; the test asks for less, to end sooner.
    await page.evaluate((minutes) => {
      const [option] = document.querySelector("#duration").options;
      option.value = minutes;
      option.selected = true;
    }, SHORT_MINUTES);
    await page.waitForFunction(() => /at least \d+ XLM/.test(document.querySelector("#publish-body").textContent), null, { timeout: 40_000 });
    const prize = Number(await page.inputValue("#prize"));
    await shot(page, "24-publish-desktop");
    await page.getByRole("button", { name: "Publish on testnet" }).click();
    await page.waitForSelector("#share, #publish-body .bad", { timeout: 120_000 });
    await shot(page, "25-published-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    const share = await page.inputValue("#share");
    const published = new URL(share).searchParams.get("level");
    const tx = (await page.getAttribute("#publish-body .links a", "href")).split("/").at(-1);
    const info = await hub.view("level_info", { level: published });
    assert.equal(info.pot, BigInt(prize) * XLM);
    note(`The page published a level drawn in its editor, with a prize of ${prize} XLM`, tx);

    await page.goto(share);
    await page.waitForFunction((wanted) => window.runItBack?.level?.address === wanted, published, { timeout: 40_000 });
    await drive(page, quick);
    await page.waitForSelector("#result:not([hidden])", { timeout: 30_000 });
    assert.match(await page.textContent("#result"), /A creator cannot win their own prize/);
    assert.equal(await page.getByRole("button", { name: "Claim the record" }).count(), 0);
    await page.waitForTimeout(400);
    await shot(page, "25-own-level-desktop");

    await untilLedger(info.deadline + 1);
    await page.getByRole("button", { name: "Levels", exact: true }).click();
    await page.evaluate(() => window.runItBack.world.refresh());
    await page.locator(`[data-level="${published}"]`).getByRole("button", { name: "Pay out" }).click();
    await page.waitForSelector("#result a", { timeout: 60_000 });
    assert.match(await page.textContent("#result"), new RegExp(`The contract paid ${prize} XLM`));
    await page.waitForTimeout(400);
    await shot(page, "26-paid-out-desktop");
    const paid = (await page.getAttribute("#result a", "href")).split("/").at(-1);
    assert.equal((await hub.view("level_info", { level: published })).settled, true);
    note("After the deadline, the page's Pay out button returned the prize, because nobody had beaten it", paid);
    await page.getByRole("button", { name: "Levels", exact: true }).click();
    await shot(page, "27-levels-live-desktop");
    await leave(page);
  });

  await suite.step("live: a phone sees the same", async () => {
    const page = await visit(browser, url, { data, device: PHONE });
    await page.waitForFunction(() => window.runItBack.world.live, null, { timeout: 40_000 });
    await drive(page, fast); // ties the record that the desktop visitor now holds
    await page.waitForSelector("#result:not([hidden])", { timeout: 30_000 });
    assert.match(await page.textContent("#result"), /exactly the record/);
    await page.getByRole("button", { name: "Check my run" }).click();
    await page.waitForSelector("#result .good", { timeout: 40_000 });
    await shot(page, "28-checked-on-chain-phone");
    assert.deepEqual(await layoutFaults(page), []);
    await leave(page);
  });

  if (suite.failures.length === 0) {
    writeFileSync(new URL("web/EVIDENCE-web.md", root), [
      "# Evidence: the web page on Stellar testnet", "",
      `Written by \`npm run test:web -- --live\` on ${new Date().toISOString().slice(0, 10)}, after every check passed. A test script pressed`,
      "the keys, with runs from `tools/solver.mjs`; the transactions were made and signed by the page.", "", ...lines, "",
    ].join("\n"));
    console.log("wrote web/EVIDENCE-web.md");
  }
}

/** web/vendor/data.mjs for another hub, so that the page under test uses that one. */
async function dataFor(hubId, level, tx) {
  const source = readFileSync(new URL("web/vendor/data.mjs", root), "utf8");
  const { deployment } = await import("../../web/vendor/data.mjs");
  const replace = (text, key, value) => text.replace(new RegExp(`^export const ${key} = .*$`, "m"), () => `export const ${key} = ${JSON.stringify(value)};`);
  const changed = replace(source, "deployment", { ...deployment, hub: hubId, levels: [{ address: level, tx }] });
  return replace(changed, "snapshot", await takeSnapshot(hubId));
}
