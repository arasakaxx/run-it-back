#!/usr/bin/env node
// Renders web/icon.png (the page's icon) from the bear in web/src/sprites.mjs.
//
//   node web/tools/make-icon.mjs
import { writeFileSync } from "node:fs";
import { launch } from "../../tests/e2e/browser.mjs";
import { serve } from "./serve.mjs";

const site = await serve();
const browser = await launch();
const page = await browser.newPage();
await page.goto(site.url);
const url = await page.evaluate(async () => {
  const { BEAR, canvasOf } = await import("./src/sprites.mjs");
  const canvas = canvasOf(128, 128);
  const context = canvas.getContext("2d");
  context.fillStyle = "#f6b93b";
  context.fillRect(0, 0, 128, 128);
  context.imageSmoothingEnabled = false;
  context.drawImage(BEAR.idle, 0, 0, 18, 18, 1, 2, 126, 126); // seven screen pixels per art pixel
  return canvas.toDataURL("image/png");
});
writeFileSync(new URL("../icon.png", import.meta.url), Buffer.from(url.split(",")[1], "base64"));
await browser.close();
await site.close();
console.log("wrote web/icon.png");
