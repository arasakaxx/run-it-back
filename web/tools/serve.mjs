#!/usr/bin/env node
// A static file server for web/, for playing locally and for the browser tests.
//
//   npm run web                 http://localhost:8080/run-it-back/
//   npm run web -- 9000         another port
//
// It serves under a sub-path, like GitHub Pages does for a project site.
import { readFile } from "node:fs/promises";
import http from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain } from "./is-main.mjs";

const SITE = fileURLToPath(new URL("../", import.meta.url));
const BASE = "/run-it-back/";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".wasm": "application/wasm", ".ttf": "font/ttf", ".png": "image/png",
  ".svg": "image/svg+xml",
};

/** Resolves with { url, close }. Port 0 picks a free one; `folder` is web/ unless a test has a copy. */
export function serve(port = 0, folder = SITE) {
  const server = http.createServer(async (request, response) => {
    const reply = (status, type, body) => {
      response.writeHead(status, { "content-type": type, "cache-control": "no-store" });
      response.end(body);
    };
    const { pathname } = new URL(request.url, "http://localhost");
    if (pathname === "/" || `${pathname}/` === BASE) {
      response.writeHead(302, { location: BASE });
      return response.end();
    }
    const file = normalize(join(folder, decodeURIComponent(pathname.slice(BASE.length)) || "index.html"));
    if (!pathname.startsWith(BASE) || !file.startsWith(folder.replace(/[/\\]?$/, sep))) {
      return reply(404, "text/plain", "not found");
    }
    try {
      reply(200, TYPES[extname(file)] ?? "application/octet-stream", await readFile(file));
    } catch {
      reply(404, "text/plain", "not found");
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      resolve({
        url: `http://localhost:${server.address().port}${BASE}`,
        close: () => {
          server.closeAllConnections();
          return new Promise((done) => server.close(done));
        },
      });
    });
  });
}

if (isMain(import.meta.url)) {
  const { url } = await serve(Number(process.argv[2] ?? 8080));
  console.log(`Run It Back is listening at ${url} (Ctrl-C to stop)`);
}
