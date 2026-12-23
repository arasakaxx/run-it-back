#!/usr/bin/env node
// Browser tests of the game, in a real Chromium against a local server.
//
//   npm run test:web              no network needed: Stellar's servers are cut off
//   npm run test:web -- --live    also claims a record, publishes a level and pays
//                                 it out on testnet, on a hub made for the test;
//                                 about five minutes (--live-only: just that)
//   npm run test:web -- --only editor   only the steps with this in their name
//   npm run test:web -- --shots   also write the pictures in web/screenshots/
//   npm run test:web -- --live --save   also write web/EVIDENCE-web.md
import { serve } from "../../web/tools/serve.mjs";
import { launch } from "./browser.mjs";
import { Suite } from "./harness.mjs";
import { lowWindowTests } from "./low-windows.mjs";
import { offlineTests } from "./offline.mjs";
import { liveTests } from "./live.mjs";

const at = process.argv.indexOf("--only");
const site = await serve();
const browser = await launch();
const suite = new Suite(browser, at > 0 ? process.argv[at + 1] : "");
const only = process.argv.includes("--live-only");
try {
  if (!only) {
    await offlineTests(suite, browser, site.url);
    await lowWindowTests(suite, browser, site.url);
  }
  if (only || process.argv.includes("--live")) await liveTests(suite, browser, site.url);
} finally {
  await browser.close();
  await site.close();
}
suite.finish();
