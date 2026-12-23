# Notes for the coordinator

1. **After the next `deployment.json`:** run `npm run snapshot:web && npm run build:web` and commit `web/data` and
   `web/vendor`. `npm run build:web -- --check` fails until that is done, and also after any change to
   `client/hub.mjs`, `artifacts/` or `EVIDENCE.md`.
2. For GitHub Pages, publish `web/` as the site root, or the whole repository and link to `/web/`. Both work: every
   URL in the site is relative.
3. Clips for the video: `node web/tools/capture.mjs all`, or by name; see `web/STATUS.md`. The claim, level list,
   editor and engine room clips are filmed on a hub made for them, so their addresses are not the public hub's.
4. The page calls the engine's goal a lantern, a star a firefly and a hazard a burr. README and video should too.

No engine change is needed.
