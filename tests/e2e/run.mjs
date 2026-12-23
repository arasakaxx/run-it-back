#!/usr/bin/env node
// Browser tests of the game, in a real Chromium against a local server.
//
//   npm run test:web              no network needed: Stellar's servers are cut off
//   npm run test:web -- --live    also claims a record, publishes a level and pays
//                                 it out on testnet, on a hub made for the test;
//                                 writes web/EVIDENCE-web.md (--live-only: just that)
import { serve } from "../../web/tools/serve.mjs";
import { launch } from "./browser.mjs";
import { Suite } from "./harness.mjs";
import { offlineTests } from "./offline.mjs";
import { liveTests } from "./live.mjs";

const suite = new Suite();
const site = await serve();
const browser = await launch();
const only = process.argv.includes("--live-only");
try {
  if (!only) await offlineTests(suite, browser, site.url);
  if (only || process.argv.includes("--live")) await liveTests(suite, browser, site.url);
} finally {
  await browser.close();
  await site.close();
}
suite.finish();
