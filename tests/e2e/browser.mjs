// Finds a Chromium that Playwright has downloaded, or uses CHROME_PATH.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const CACHES = [
  process.env.PLAYWRIGHT_BROWSERS_PATH, join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright"),
  join(homedir(), "AppData/Local/ms-playwright"),
].filter(Boolean);
const PROGRAMS = [
  "chrome-headless-shell-mac-arm64/chrome-headless-shell", "chrome-headless-shell-mac-x64/chrome-headless-shell",
  "chrome-headless-shell-linux64/chrome-headless-shell", "chrome-headless-shell-win64/chrome-headless-shell.exe",
  "chrome-linux/headless_shell",
];

export async function launch(options = {}) {
  return chromium.launch({ executablePath: process.env.CHROME_PATH ?? find(), ...options });
}

function find() {
  for (const cache of CACHES.filter(existsSync)) {
    const builds = readdirSync(cache).filter((name) => name.startsWith("chromium_headless_shell-"));
    builds.sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const build of builds) {
      const program = PROGRAMS.map((path) => join(cache, build, path)).find(existsSync);
      if (program) return program;
    }
  }
  throw new Error("No Chromium found. Run: npx playwright-core install chromium-headless-shell, or set CHROME_PATH");
}
