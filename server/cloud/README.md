# Multiplayer relay on Cloudflare

The relay of [server/relay](../relay/README.md) on Cloudflare's free plan, as two Workers. The rules of a session are the same file, `server/relay/room.mjs`.

| Worker | Does | Public address |
|---|---|---|
| `deathfog-relay-test` | Durable Object `Room`: the one open session | `deathfog-relay-test.<account>.workers.dev`, with `/relay` for players and `/status` |
| `deathfog-check-test` | Durable Object `Checker`: replays finished runs | none |

They are two Workers because objects of one Worker can share a thread and 128 MB of memory. A check takes up to 1.7 s, and the session would stand still for it. Both carry 8 MB of map files, copied from `site/v3` by `files.mjs`. Nothing is stored about players.

## Run it on your own machine

```bash
cd server/cloud
npx wrangler@4 dev -c relay.jsonc -c check.jsonc --port 8930
node ../relay/bots.mjs --url ws://127.0.0.1:8930/relay --n 8 --sec 60   # in another terminal, after npm ci in server/relay
```

## Put it on Cloudflare, and take it away

Only with George's yes: this creates things in his account.

```bash
npx wrangler@4 deploy -c check.jsonc     # first, because the relay is bound to it
npx wrangler@4 deploy -c relay.jsonc
npx wrangler@4 delete -c relay.jsonc     # this and the next line remove everything
npx wrangler@4 delete -c check.jsonc
```

Then put `wss://deathfog-relay-test.<account>.workers.dev/relay` into `site/v3/game/net/server.js`. That shows the "Online" switch under Pause. Empty hides it.

The account also holds `bus-proxy`, `deathfog-cron-trigger` and the database `bus-log` (`edge/`), which this never touches. `ORIGINS` in `relay.jsonc` lists the sites whose pages may connect.

Deploy both again whenever the map files or anything under `site/v3/game` that moves traffic, skaters or the rider changes. Until then the relay refuses pages with another map, and runs may not be confirmed.

## What the free plan allows

Looked up on 2026-12-23 in Cloudflare's [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [limits](https://developers.cloudflare.com/workers/platform/limits/). Over a daily limit, calls fail until midnight UTC; nothing is charged.

| Limit | Use |
|---|---|
| 100,000 requests a day; 20 received messages count as one | A player sends about 11 messages a second with others near and 3 when alone, so 50 player-hours a day together, or about 190 alone |
| 13,000 GB-s a day, 0.125 for each second an object is awake | About 29 hours a day of one object. The room sleeps when everyone has left for a minute |
| 128 MB of memory | See below |

## Measured

2026-12-23, in Cloudflare's own runtime on a cloud container (`wrangler dev`), not on Cloudflare. 20 scripted players on hill runs at Low traffic: the session held 65 MB after a clean-up and 100 MB at most in between. The checker held 72 MB, at most 99. Both together used about a tenth of one core. All 13 finished runs were confirmed. The local runtime does not enforce the 128 MB limit, so the first test on Cloudflare must watch it.

A Worker cannot see how much waits on a slow connection. Instead, whoever has been silent for 3 seconds gets no poses until they speak again. One connection may send 15 messages a second on average and about 600 kB at once; past that it is dropped.
