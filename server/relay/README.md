# Multiplayer relay

Serves the game page and connects its players, on one port. Written for a Raspberry Pi 5 and works on any machine with Node.js 18.17 or newer.

## Install on the Pi

From a copy of this repository on the Pi:

```bash
bash server/relay/install.sh
```

It installs Node.js if needed, starts the relay as a service that comes back after a reboot, and prints the address. Open that address on any phone or computer on the same Wi-Fi. The relay is not reachable from outside your network unless you set that up yourself.

| To | Do |
|---|---|
| Update | `git pull`, then run the install command again |
| See if it is well | open `/status` at the same address, or `journalctl -u deathfog-relay -f` |
| Change traffic, port or player limit | run it again with `--density 0..3`, `--port N`, `--players N` |
| Remove it | `bash server/relay/install.sh --remove` |

`?name=Dana` in the address sets the name others see. `game.html` without `?online=1` is the normal single-player game. The page still loads three.js from its public address, so players need internet access.

## Run by hand

```bash
cd server/relay && npm ci
node relay.mjs                 # this machine only: http://127.0.0.1:8787/
node bots.mjs --n 8 --sec 60   # scripted players, Node 22 or newer
```

## Later, for players outside your network

Browsers need `https` pages to use `wss`. Install with `--local` and put a tunnel or a proxy with a certificate in front. It must pass WebSockets on `/relay`. There are no accounts: anyone who can open the page can play.

## Measured

2026-12-22, in a 4-core cloud container, not on a Pi: 60 scripted players riding hill runs on the real map for 85 s at Low traffic. The relay used 7% of one core and at most 330 MB of memory with the run checker, sent about 63 kbit/s to each player, and its longest round took 14 ms. All 60 stayed in the same city as the relay, and all 10 finished runs were confirmed. Expect a Pi 5 core to be slower than this one; `/status` shows `slowest` (ms) and `memoryMB`.

How it works: [docs/game/NETWORK.md](../../docs/game/NETWORK.md).
