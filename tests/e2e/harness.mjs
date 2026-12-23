// What the browser tests share: pages, real key events on exact ticks, screenshots.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodeInputs } from "../../engine-web/engine.mjs";

export const DESKTOP = { viewport: { width: 1920, height: 1080 } };
export const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true };
export const PHONE_WIDE = { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true };
const SHOTS = fileURLToPath(new URL("../../web/screenshots/", import.meta.url));
const NETWORK = /soroban|ankr|friendbot/;

/** Runs named steps one after another and counts them. */
export class Suite {
  passed = 0;
  failures = [];
  /**
   * `only` is a part of the names of the steps to run; without it all of them do.
   * A step that fails leaves its pages open: they are closed before the next one.
   */
  constructor(browser, only = "") {
    this.browser = browser;
    this.only = only;
  }
  async step(name, action) {
    if (name.includes(this.only)) await this.setup(name, action);
  }
  /** A step that others build on: it always runs. */
  async setup(name, action) {
    const started = performance.now();
    try {
      const note = await action();
      this.passed++;
      console.log(`ok    ${name}${note ? `: ${note}` : ""} (${((performance.now() - started) / 1000).toFixed(1)} s)`);
    } catch (error) {
      this.failures.push(name);
      console.log(`FAIL  ${name}\n${error.stack}`);
      await Promise.all(this.browser.contexts().map((context) => context.close()));
    }
  }
  finish() {
    console.log(`\n${this.passed} passed, ${this.failures.length} failed`);
    process.exitCode = this.failures.length ? 1 : 0;
  }
}

/** A fresh visitor. `offline` cuts off the Stellar servers but not the site. */
export async function visit(browser, url, { offline = false, device = DESKTOP, data, path = "" } = {}) {
  const context = await browser.newContext({ ...device, acceptDownloads: true });
  const page = await context.newPage();
  page.problems = [];
  page.on("pageerror", (error) => page.problems.push(error.stack));
  page.on("console", (message) => {
    if (message.type() !== "error" && message.type() !== "warning") return;
    if (offline && /Failed to load resource/.test(message.text())) return; // the servers this test cut off
    page.problems.push(`${message.type()}: ${message.text()}`);
  });
  if (offline) await context.route(NETWORK, (route) => route.abort());
  if (data) await context.route("**/vendor/data.mjs", (route) => route.fulfill({ contentType: "text/javascript", body: data }));
  await page.goto(url + path);
  await page.waitForFunction(() => window.runItBack?.stage.phase === "ready");
  return page;
}

/** No errors in the console, then close. */
export async function leave(page) {
  assert.deepEqual(page.problems, []);
  await page.context().close();
}

export const stage = (page) => page.evaluate(() => {
  const { stage: s } = window.runItBack;
  const { x, y, vx, vy, tick } = s.attempt.now;
  return { phase: s.phase, attempts: s.attempts, ghostVisible: s.ghostVisible, x, y, vx, vy, tick };
});

/**
 * Plays an input log with real KeyboardEvents, sent just before each tick, so
 * they go through the same listeners as a person's keys.
 */
export async function drive(page, log) {
  await page.evaluate((masks) => {
    const keys = { 1: "ArrowLeft", 2: "ArrowRight", 4: "Space" };
    const { stage: s } = window.runItBack;
    window.letGo?.(); // of any key that the run before this one still holds
    const press = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    let held = 0;
    let at = 0;
    const hold = (mask) => {
      for (const [bit, code] of Object.entries(keys)) {
        if (mask & bit && !(held & bit)) press("keydown", code);
        if (!(mask & bit) && held & bit) press("keyup", code);
      }
      held = mask;
    };
    s.beforeTick = () => {
      hold(masks[at++] ?? 0);
      if (at > masks.length) s.beforeTick = null;
    };
    const watch = setInterval(() => {
      if (s.phase === "cleared" || s.phase === "dead") window.letGo();
    }, 5);
    window.letGo = () => {
      s.beforeTick = null;
      hold(0);
      clearInterval(watch);
      window.letGo = null;
    };
  }, decodeInputs(log));
}

/** The same run with a pause at the start, for a clear that is behind it. */
export function slower(engine, level, log) {
  for (let pause = 1; pause <= 32; pause++) {
    const late = Uint8Array.from([1, (pause - 1) << 3, ...log]); // a touch to the left starts the clock
    if (pause > 15 && engine.replay(level, late).cleared) return late;
  }
  throw new Error("no slower run found");
}

/**
 * From now on, note every frame in which the bear is not fully in the clear part
 * of the picture: off screen, or under the numbers, the tools or the controls.
 */
export async function watchBear(page) {
  await page.evaluate(() => {
    const { renderer } = window.runItBack.stage;
    const draw = renderer.draw.bind(renderer);
    window.hidden = { frames: 0, faults: [] };
    renderer.draw = (scene) => {
      draw(scene);
      if (!scene.hero) return;
      window.hidden.frames++;
      const { camera, screen, scale, canvas } = renderer;
      const css = scale / (canvas.width / canvas.clientWidth);
      const box = canvas.getBoundingClientRect();
      const at = { x: box.left + (scene.hero.x - camera.x) * css, y: box.top + (scene.hero.y - camera.y) * css };
      const bear = { left: at.x - 5 * css, right: at.x + 5 * css, top: at.y - 15 * css, bottom: at.y - 1 };
      const over = [...document.querySelectorAll(".tools, .hud b, .hud span")].some((element) => {
        const r = element.getBoundingClientRect();
        return r.width && r.left < bear.right && r.right > bear.left && r.top < bear.bottom && r.bottom > bear.top;
      });
      if (over || bear.left < box.left - 1 || bear.right > box.right + 1 || bear.top < box.top || at.y > box.top + screen.free * css + 1) {
        window.hidden.faults.push({ tick: window.runItBack.stage.ticks, over, ...bear });
      }
    };
  });
}

/** Load a level by its place in the hub's order. */
export const playNth = (page, n) => page.evaluate((id) => {
  const { world } = window.runItBack;
  window.runItBack.play(world.list()[id].address);
}, n);

/** Pictures are kept only when asked for (--shots), so that a test run leaves the repository as it was. */
export async function shot(page, name) {
  if (!process.argv.includes("--shots")) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}${name}.png` });
}

/** Text that is cut off, or buttons that are off screen or cover each other. */
export async function layoutFaults(page) {
  return page.evaluate(() => {
    const seen = (element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const top = document.querySelector("dialog[open]") ?? document.body;
    const faults = [];
    const items = [...top.querySelectorAll("button, .hud b, .hud span, h1, h2, h3, p, .keys, a, label, input, select")]
      .filter((element) => seen(element) && element.textContent + element.tagName !== "");
    for (const element of items) {
      const box = element.getBoundingClientRect();
      if (box.width === 0) continue;
      const name = `${element.tagName}#${element.id} "${element.textContent.trim().slice(0, 30)}"`;
      if (box.left < -1 || box.right > innerWidth + 1) faults.push(`${name} leaves the screen sideways`);
      if (element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== "inline" && element.tagName !== "INPUT" && element.tagName !== "SELECT") {
        faults.push(`${name} is cut off`);
      }
    }
    const buttons = items.filter((element) => element.matches("button, .hud b, .hud span, .intro h1, .intro p, .keys, .death") && element.textContent.trim());
    buttons.forEach((a, i) => buttons.slice(i + 1).forEach((b) => {
      if (a.contains(b) || b.contains(a)) return;
      const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
      const wide = Math.min(p.right, q.right) - Math.max(p.left, q.left);
      const high = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (wide > 1 && high > 1) faults.push(`"${a.textContent.trim().slice(0, 24)}" overlaps "${b.textContent.trim().slice(0, 24)}"`);
    }));
    return faults;
  });
}
