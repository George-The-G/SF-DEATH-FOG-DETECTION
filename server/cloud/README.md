# Multiplayer relay on Cloudflare

The relay of [server/relay](../relay/README.md) on Cloudflare's free plan, as two Workers. The rules of a session are the same file, `server/relay/room.mjs`.

| Worker | Does | Public address |
|---|---|---|
| `deathfog-relay` | Durable Object `Room`: one for each place somebody is online in: the old city, a measured city (`/relay?city=<id>`, `HOSTED` in `site/v3/city/cities.js`) or a level (`/relay?level=<id>`) | `deathfog-relay.<account>.workers.dev`, with `/relay` for players and `/status` |
| `deathfog-check` | Durable Object `Checker`: replays finished runs | none |

They are two Workers because objects of one Worker can share a thread and 128 MB of memory. A check takes up to 1.7 s, and the session would stand still for it. Both carry 8 MB of map files, copied from `site/v3` by `files.mjs`. Nothing is stored about players.

## Run it on your own machine

```bash
cd server/cloud
npm ci --ignore-scripts && npx wrangler dev -c relay.jsonc -c check.jsonc --port 8930
node ../relay/bots.mjs --url ws://127.0.0.1:8930/relay --n 8 --sec 60 --city beta   # in another terminal, after npm ci in server/relay
```

## Put it on Cloudflare, and take it away

`.github/workflows/server.yml` runs `publish.mjs` after a merge into `v3-dev` or the side branch that changes a file the server is built from. It needs the secret `CLOUDFLARE_API_TOKEN` in the GitHub environment `cloudflare`, which only `v3-dev` and the side branch may use. Do not make it a repository secret: a workflow on any branch could read that, so the run stops when it finds one there. It is a Cloudflare API token from the template "Edit Cloudflare Workers", for this one account and without the zone policy. George saves it himself; it never goes into a chat or a file.

`publish.json` names the branches that may publish, each its own pair (`SERVERS` in `publish.mjs`). Changing it needs George's yes, like every merge into these branches. Beta's pair exists since George's yes of 2026-12-26.

| In `branches` | What happens |
|---|---|
| none | Every run only reads the account and shows what it would create |
| `claude/project-thread-3tee9c` | The side branch publishes beta's pair, `deathfog-relay-beta` and `deathfog-check-beta` (`relay.beta.jsonc`, `check.beta.jsonc`), and `load.mjs` then rides 6 scripted players on it for three minutes |
| `v3-dev` | The live pair, `deathfog-relay` and `deathfog-check`. A release publishes page and server together, and an undo puts both back. Needed as soon as `site/v3/game/net/server.js` has the address; a test insists on it |

- `publish.mjs` stops when a setting file names another Worker, or asks for a route, a timer or a database. It also stops when the account already has a different Worker under one of its names. `bus-proxy`, `deathfog-cron-trigger` and the database `bus-log` (`edge/`) are never named. The token itself could change them, so keep other uses of it out of this repository.
- The log is public. It shows no token, account name, account number or email address, and of wrangler's errors only the error lines.
- The server is ready a few minutes before the page. Until a phone has the new page, the new server may refuse it, and its player rides on alone.
- If publishing fails, the page still goes live. Press **Re-run jobs** once the cause is fixed, and only on the newest run: an older one would publish its older server.

The addresses stand in `site/v3/game/net/server.js`. The one for the page's own host shows the "Online" switch under Pause; an empty one hides it. `ORIGINS` in `relay.jsonc` and `relay.beta.jsonc` lists the sites whose pages may connect, and `serverFor` in `server.js` says which host uses which server. Keep the two alike.

To see that online play works on the live page, run `node tools/game/playtest/online.mjs` where Playwright is installed with Chromium and WebKit, Safari's engine. Both go online with the button, ride a run together and must get it confirmed.

To remove everything, delete `deathfog-relay` and then `deathfog-check` (for beta, the two that end in `-beta`) in the Cloudflare dashboard under Workers, after emptying the addresses and `publish.json`.

## What the free plan allows

Looked up on 2026-12-23 in Cloudflare's [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [limits](https://developers.cloudflare.com/workers/platform/limits/). Over a daily limit, calls fail until midnight UTC; nothing is charged.

| Limit | Use |
|---|---|
| 100,000 requests a day; 20 received messages count as one | A player sends about 11 messages a second with others near and 3 when alone, so 50 player-hours a day together, or about 190 alone. Beta's pair, the live pair and the page's other Workers share it |
| 13,000 GB-s a day, 0.125 for each second an object is awake | About 29 hours a day of one object. The room sleeps when everyone has left for a minute |
| 128 MB of memory | See below |

## Measured

2026-12-29, the measured city (`?city=widths`), in `wrangler dev` with 20 scripted players for 3 minutes. Heap and buffers of the session: 70 to 77 MB after a clean-up, 114 MB at most. Of the checker: 78 MB when it starts, 120 to 126 MB at most. All finished runs were confirmed. The old city in the same test: 62 and 104, the checker 74 and 85. What keeps it that small:

- The street network keeps at most 3,000 of its curves through junctions (`site/v3/game/traffic/network.js`). Before that, 22,500 of them took 25 to 35 MB in the session and in the checker, which left no room for the finer ground. In Node, after a checked run with the realistic skater: 124 MB before, 88 now (`whole`); 100 before, 72 now (`widths`).
- The street lists keep runs of points instead of single ones, and headings are worked out instead of stored (`site/v3/game/world/roads.js`, `traffic/network.js`): 21 MB less in the session, in the checker and on the phone, with the same results.
- All checker objects of one Worker share the map of the last run (`mapFor` in `check.mjs`). Another city or level lets the first one go before it loads.
- With all of that, `whole` with sidewalks, stairs, humps and rails, 20 scripted players for 215 seconds: checker 81 MB after a clean-up and 106 at most, session 68 and 101.
- The checker makes walls only near the rider (`createNearWalls` in `site/v3/game/world/walls.js`). They answer to the last digit as the phone's do.
- The session reads only what traffic feels. Every other part of the city is just named (`PARTS` in `site/v3/city/made.js`).
- A city goes when its session closes, because sessions can share the 128 MB.

There is little room left in the checker, so measure again when the city gets something new that a rider feels.


2026-12-23, in Cloudflare's own runtime on a cloud container (`wrangler dev`), not on Cloudflare. 20 scripted players on hill runs at Low traffic: the session held 65 MB after a clean-up and 100 MB at most in between. The checker held 72 MB, at most 99. Both together used about a tenth of one core. All 13 finished runs were confirmed. The local runtime does not enforce the 128 MB limit, so the first test on Cloudflare must watch it.

A Worker cannot see how much waits on a slow connection. Instead, whoever has been silent for 3 seconds gets no poses until they speak again. One connection may send 15 messages a second on average and about 600 kB at once; past that it is dropped.
