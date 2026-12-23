// The whole life of a bounty through the page, on Stellar testnet: claim a
// record (with the tab closed half-way), publish a level from the editor, pay it
// out. It runs on a hub made for the test, so the public hub's list stays clean.
// The runs come from levels/shipped.mjs and tools/solver.mjs, and are pressed as real key events.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { loadEngine } from "../../engine-web/engine.mjs";
import { SHIPPED } from "../../levels/shipped.mjs";
import { explorer, server, untilLedger } from "../../scripts/lib/testnet.mjs";
import { solve } from "../../tools/solver.mjs";
import { ENDPOINTS } from "../../web/src/rpc.mjs";
import { makeTestHub } from "./testhub.mjs";
import { PHONE, drive, layoutFaults, leave, shot, visit } from "./harness.mjs";

const XLM = 10_000_000n;
const SHORT_MINUTES = 2;
const root = new URL("../../", import.meta.url);

export async function liveTests(suite, browser, url) {
  const engine = await loadEngine();
  const { name, best: fast, bestTicks: ticks, confident, openingTicks } = SHIPPED[0];
  const lines = [];
  /** A line for EVIDENCE-web.md. `hash` is a transaction; its fee is read from the network. */
  const note = async (text, hash) => {
    const fee = Number((await server.pollTransaction(hash, { attempts: 10 })).resultXdr.feeCharged) / Number(XLM);
    lines.push(`- ${text} (${fee.toFixed(4)} XLM fee): [\`${hash}\`](${explorer.tx(hash)})`);
  };
  let hub;
  let address;
  let second;
  let third;
  let data;

  await suite.setup("live: a hub for this test, with the eight levels", async () => {
    const made = await makeTestHub();
    ({ hub, data } = made);
    [address] = made.addresses;
    [, second, third] = made.addresses.map((one) => ({ address: one }));
    lines.push(`Hub made for this test: [\`${hub.id}\`](${explorer.contract(hub.id)})`, "");
    await note(`"${name}" published by a script with a prize of 250 XLM`, made.publishTx);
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
    await page.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
    await page.getByRole("button", { name: "Check on-chain" }).click();
    await page.waitForSelector("#result .good, #result .bad", { timeout: 40_000 });
    assert.match(await page.textContent("#result"), /The contract agrees/);
    await shot(page, "40-checked-on-chain-desktop");
    assert.deepEqual(await layoutFaults(page), []);

    await page.getByRole("button", { name: "Claim the record" }).click();
    const claims = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("run-it-back:claims") ?? "{}")));
    await page.waitForFunction(() => /"step":"(seal|wait)"/.test(localStorage.getItem("run-it-back:claims")), null, { timeout: 60_000 });
    await shot(page, "41-claiming-desktop");
    await page.waitForFunction(() => /"step":"wait"/.test(localStorage.getItem("run-it-back:claims")), null, { timeout: 60_000, polling: 20 });
    await page.reload(); // the tab closes between the two transactions
    const [half] = await claims();
    assert.equal(half.step, "wait");
    assert.equal((await hub.view("record", { level: address })).ticks, openingTicks);

    await page.waitForFunction(() => /"step":"done"/.test(localStorage.getItem("run-it-back:claims")), null, { timeout: 90_000 });
    await page.locator("#claim-pill").click();
    await page.waitForTimeout(400);
    assert.match(await page.textContent("#result"), /got the same result as your browser/);
    await shot(page, "42-claimed-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    const [claim] = await claims();
    player = claim.player;
    const record = await hub.view("record", { level: address });
    assert.equal(record.holder, player);
    assert.equal(record.ticks, ticks);
    await note("The page sealed a run on a 28-day bounty with this commit", claim.commitTx);
    await note(`After the tab was closed and opened again, the page opened the run (reveal); the contract replayed ${ticks} ticks and moved the record`, claim.revealTx);

    // The new record is the ghost now, and a slower run sees the gap.
    await page.waitForFunction((wanted) => window.runItBack.level.record.ticks === wanted, ticks);
    await page.keyboard.press("KeyR");
    await drive(page, confident);
    await page.waitForFunction(() => window.runItBack.stage.phase === "cleared", null, { timeout: 60_000 });
    await page.waitForFunction(() => /behind the record/.test(document.querySelector("#result").textContent));
    await page.getByRole("button", { name: "Engine room" }).click();
    await page.waitForSelector("#engine-now .facts", { timeout: 40_000 });
    await page.getByRole("button", { name: "Replay every open record" }).click();
    await page.waitForSelector("#engine-now .good", { timeout: 40_000 });
    await shot(page, "43-engine-room-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "How it works" }).click();
    await page.waitForFunction(() => /test XLM$/.test(document.querySelector("#account-info dd:last-child")?.textContent ?? ""), null, { timeout: 30_000 });
    await page.locator("#account-info").scrollIntoViewIfNeeded();
    await shot(page, "44-test-account-desktop");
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
    await page.waitForFunction(() => /At least \d+ XLM/.test(document.querySelector("#publish-body").textContent), null, { timeout: 40_000 });
    assert.match(await page.textContent("#publish-body .hint"), /tie at the top/); // the starter level is a straight run
    const prize = Number(await page.inputValue("#prize"));
    await shot(page, "45-publish-desktop");
    await page.getByRole("button", { name: "Publish on testnet" }).click();
    await page.waitForSelector("#share, #publish-body .bad", { timeout: 120_000 });
    await shot(page, "46-published-desktop");
    assert.deepEqual(await layoutFaults(page), []);
    const share = await page.inputValue("#share");
    const published = new URL(share).searchParams.get("level");
    const tx = (await page.getAttribute("#publish-body .links a", "href")).split("/").at(-1);
    const info = await hub.view("level_info", { level: published });
    assert.equal(info.pot, BigInt(prize) * XLM);
    await note(`The page published a level drawn in its editor, with a prize of ${prize} XLM`, tx);

    await page.goto(share);
    await page.waitForFunction((wanted) => window.runItBack?.level?.address === wanted, published, { timeout: 40_000 });
    await drive(page, quick);
    await page.waitForSelector("#result:not([hidden])", { timeout: 30_000 });
    assert.match(await page.textContent("#result"), /A creator cannot win their own prize/);
    assert.equal(await page.getByRole("button", { name: "Claim the record" }).count(), 0);
    await page.waitForTimeout(400);
    await shot(page, "47-own-level-desktop");

    await untilLedger(info.deadline + 1);
    await page.getByRole("button", { name: "Levels", exact: true }).click();
    await page.evaluate(() => window.runItBack.world.refresh());
    await page.locator(`[data-level="${published}"]`).getByRole("button", { name: "Pay out" }).click();
    await page.waitForSelector("#result a", { timeout: 60_000 });
    assert.match(await page.textContent("#result"), new RegExp(`The contract paid ${prize} XLM`));
    await page.waitForTimeout(400);
    await shot(page, "48-paid-out-desktop");
    const paid = (await page.getAttribute("#result a", "href")).split("/").at(-1);
    assert.equal((await hub.view("level_info", { level: published })).settled, true);
    await note("After the deadline, the page's Pay out button returned the prize, because nobody had beaten it", paid);
    await page.getByRole("button", { name: "Levels", exact: true }).click();
    await shot(page, "49-levels-live-desktop");
    await leave(page);
  });

  await suite.step("live: a phone sees the same", async () => {
    const page = await visit(browser, url, { data, device: PHONE });
    await page.waitForFunction(() => window.runItBack.world.live, null, { timeout: 40_000 });
    await drive(page, fast); // ties the record that the desktop visitor now holds
    await page.waitForSelector("#result:not([hidden])", { timeout: 30_000 });
    assert.match(await page.textContent("#result"), /exactly the record/);
    await page.getByRole("button", { name: "Check on-chain" }).click();
    await page.waitForSelector("#result .good", { timeout: 40_000 });
    await shot(page, "50-checked-on-chain-phone");
    assert.deepEqual(await layoutFaults(page), []);
    await leave(page);
  });

  await suite.step("live: the tab closes right after the reveal is sent", async () => {
    const page = await visit(browser, url, { data, path: `?level=${second.address}` });
    await page.waitForFunction(() => window.runItBack.world.live, null, { timeout: 40_000 });
    await drive(page, SHIPPED[1].best);
    await page.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
    await page.getByRole("button", { name: "Claim the record" }).click();
    const claim = () => page.evaluate((level) => JSON.parse(localStorage.getItem("run-it-back:claims"))[level], second.address);
    // The transaction leaves for the network; the page does not live to hear what became of it.
    let sent = 0;
    const reloaded = page.waitForEvent("load", { timeout: 90_000 });
    await page.route(/soroban|ankr/, async (route) => {
      const { method } = JSON.parse(route.request().postData() ?? "{}");
      if (method === "sendTransaction") sent++;
      if (method === "sendTransaction" && (await claim()).revealTx) {
        await route.fetch();
        await page.unroute(/soroban|ankr/);
        page.reload().catch(() => {});
        return;
      }
      await route.continue();
    });
    await reloaded;
    await page.waitForFunction((level) => JSON.parse(localStorage.getItem("run-it-back:claims"))[level].step === "done", second.address, { timeout: 90_000 });
    const { commitTx, revealTx, trouble } = await claim();
    assert.equal(trouble, undefined);
    assert.equal(sent, 2, "one commit and one reveal");
    const { status } = await server.getTransaction(revealTx);
    assert.equal(status, "SUCCESS", "the linked transaction is the one that worked");
    const record = await hub.view("record", { level: second.address });
    assert.equal(record.ticks, SHIPPED[1].bestTicks);
    await page.locator("#claim-pill").click();
    assert.equal(await page.getByRole("link", { name: "the replay" }).getAttribute("href"), explorer.tx(revealTx));
    // Nothing else was sent from this account: friendbot made it, then two transactions.
    const before = await server.getTransaction(commitTx);
    assert.equal(before.status, "SUCCESS");
    await note("A tab closed right after sending its reveal found it again on return", revealTx);
    await leave(page);
  });

  await suite.step("live: two tabs claim the same level at once", async () => {
    const page = await visit(browser, url, { data, path: `?level=${third.address}` });
    const twin = await page.context().newPage();
    await twin.goto(page.url());
    for (const tab of [page, twin]) {
      await tab.waitForFunction(() => window.runItBack?.world.live, null, { timeout: 40_000 });
      await tab.bringToFront();
      await drive(tab, SHIPPED[2].best);
      await tab.waitForSelector("#result:not([hidden])", { timeout: 60_000 });
    }
    const started = Date.now();
    for (const tab of [page, twin]) await tab.getByRole("button", { name: "Claim the record" }).click();
    await twin.waitForFunction(() => /already being claimed/.test(document.querySelector("#result").textContent), null, { timeout: 20_000 });
    for (const tab of [page, twin]) {
      const hud = await tab.waitForFunction(() => /The record is yours/.test(document.querySelector("#result").textContent) && document.querySelector("#hud-record").innerText, null, { timeout: 90_000 });
      assert.equal(await hud.jsonValue(), `Record ${(SHIPPED[2].bestTicks / 60).toFixed(3)}`, "the number over the level is the new record");
    }
    const links = await Promise.all([page, twin].map((tab) => tab.getByRole("link", { name: "the replay" }).getAttribute("href")));
    assert.equal(links[0], links[1]);
    await note("Two tabs claimed the same level at once: one sent this reveal, and both show it", links[0].split("/").at(-1));
    await leave(page);
    return `both show the record after ${Math.round((Date.now() - started) / 1000)} s, with one pair of transactions`;
  });

  if (suite.failures.length === 0 && process.argv.includes("--save")) {
    writeFileSync(new URL("web/EVIDENCE-web.md", root), [
      "# Evidence: the web page on Stellar testnet", "",
      `Written by \`npm run test:web -- --live\` on ${new Date().toISOString().slice(0, 10)}, after every check passed. A test script pressed`,
      "the keys, with runs that this repository has ready; the transactions were made and signed by the page.", "", ...lines, "",
    ].join("\n"));
    console.log("wrote web/EVIDENCE-web.md");
  }
}
