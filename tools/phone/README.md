# Speed tests that run by themselves on George's phone

A private claude.ai page (an artifact) stays open on the phone. It takes the next test from its own small store, rides the real game in a frame, files the numbers of every single picture, rests, and goes on. No server and no key.

| File | What it does |
| --- | --- |
| `build.mjs` | `node tools/phone/build.mjs playground_pages/phone [levels]` packs the game and the page into about 60 files. |
| `index.html`, `bench.js` | The page: takes jobs, opens the game, files results, rests. |
| `probe.js` | Runs first inside the game's frame: serves the packed files, counts what is made and sent for each picture. |
| `ride.js` | Rides a fixed stretch at the screen's own pace and records each picture. |
| `try.py` | The same job on this PC in Edge, with a store in memory. Run it before a job goes to the phone. |
| `fetched.mjs` | Puts results saved from the store (`db_query` with `as_file`) together again and lists them. |
| `dips.mjs` | `node tools/phone/dips.mjs result.json [n] [--profile p.cpuprofile]` lists the slowest pictures and what ran in them. |

## The store

- `jobs/<id>`: `{ n, state: "new", spec }`. The lowest `n` goes first. `spec`: `page`, `q` (the address), `route` (San Francisco), `from`, `seconds`, `passes`, `hour`, `rest` (seconds, 60), `limit` (seconds, 600), `code` (ids), `anywhere` (true: a computer may take it too; without it only an iPhone or iPad does).
- `code/<id>`: `{ path, text }`, a changed script to try. No new version of the page is needed, and a new version reloads the open page and loses the touch.
- `results/<id>` has the summary, `results/<id>-<k>` the single pictures in pieces. `phone/state` says what the page is doing.

## Rules that cost time to learn

- Safari gives a frame of another site 30 pictures a second until it was touched. The page was touched once (Start) and lends its own rhythm to the game's frame.
- The page may do nothing while a ride is on. A sum it ran on a timer once looked like a 0.36 s freeze of the game.
- When a test ends, `__phone.close()` stops the game's loop and gives its graphics memory back. On the phone the page was closed by the system in 4 of the first 7 tests; whether games left running were the reason is not proven (in Edge they are not). `before.left` in a result counts pictures somebody still asks for between tests and must be 0.
- The phone does not need long rests. Measured on George's iPhone 17 Pro Max, 2026-12-31: after 4 minute rides (one at 60 a second, the others at 30) the speed check read 149 to 152, before them 144 to 153, and the work a picture took stayed level through each ride. So 5 seconds between tests; the page itself waits longer (2 minutes at most) while the check is over 8% slower than its best. Still compare in alternating order.
- Pass 1 has the one-time costs, pass 2 does not. A player feels pass 1.
