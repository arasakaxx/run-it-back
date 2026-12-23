# Notes for the coordinator

1. **After the next `deployment.json`:** run `npm run snapshot:web && npm run build:web` and commit `web/data` and
   `web/vendor`. `npm run build:web -- --check` fails until that is done.
2. Last done for hub `CAL2JZO53K2A63B3ZXRJJOK3T5BA6ISQXA23BJ5A6AEWAU52QWQIHIG6` on 2026-12-23: the page read all
   five levels, and each contract replayed its record to the same time and fingerprint.
3. The status line at the top of README.md can now say that the browser game is done; see `web/STATUS.md`.
4. For GitHub Pages, publish `web/` as the site root, or the whole repository and link to `/web/`. Both work: every
   URL in the site is relative.
5. The demo levels are short (3 to 5 seconds) and the first one kills a player who only holds right after 0.9 s.
   Records found by the solver would be very hard for a person to beat; creators' clears should stay human-like.

No engine change is needed.
