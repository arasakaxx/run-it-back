# Notes for the coordinator

1. **After the next `deployment.json`:** run `npm run snapshot:web && npm run build:web` and commit `web/data` and
   `web/vendor`. `npm run build:web -- --check` fails until that is done.
2. **The hub deployed now has no `min_pot`.** The publish panel asks the hub for the smallest prize, so against the
   old hub it shows an error under the prize field (publishing itself is not blocked). It is right against a hub
   built from the current `contracts/hub`, which is what the live browser test uses.
3. **`web/vendor/hub.mjs` was built from the uncommitted `client/hub.mjs`** (retries, `failureOf`) and `data.mjs`
   from the uncommitted `artifacts/hub.wasm`. If those change again before they are committed, rebuild.
4. README.md and STATUS.md still say that the browser game is not in the repository.
5. For GitHub Pages, publish `web/` as the site root, or the whole repository and link to `/web/`. Both work: every
   URL in the site is relative.
6. The demo levels are short (3 to 5 seconds) and the first one kills a player who only holds right after 0.9 s.
   Records found by the solver would be very hard for a person to beat; creators' clears should stay human-like.

No engine change is needed.
