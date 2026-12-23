# Multiplayer relay

Serves the game page and connects its players, on one port. Written for a Raspberry Pi 5 and works on any machine with Node.js 18.17 or newer.

## Install on the Pi

**If the machine also runs something important, such as Home Assistant, look first.** From a copy of this repository on it:

```bash
bash server/relay/install.sh             # only looks, changes nothing
bash server/relay/install.sh --install   # looks again, then installs if nothing stands in the way
bash server/relay/install.sh --remove    # takes everything away
```

Then open the address it prints on any phone or computer on the same Wi-Fi.

| To | Do |
|---|---|
| Update | `git pull`, then install again |
| See if it is well | open `/status` at the same address, or `journalctl -u deathfog-relay -f` |
| Stop or start it | `sudo systemctl stop deathfog-relay`, or `start` |
| Change traffic, port or player limit | install again with `--density 0..3`, `--port N`, `--players N` |
| Start it after every reboot | install again with `--at-boot` |

`?name=Dana` in the address sets the name others see. `game.html` without `?online=1` is the normal single-player game. The page still loads three.js from its public address, so players need internet access.

### Beside Home Assistant

It adds the folder `/opt/deathfog-relay` (about 130 MB, with its own copy of Node.js) and one systemd service. It does not install or update packages, and does not touch Docker, the firewall, network settings, a proxy, kernel settings or the system's Node.js. `systemctl daemon-reload` is the only thing it does that reaches beyond its own service, and that restarts nothing.

It stops before changing anything when:

- the machine runs Home Assistant OS or Supervised, or the shell belongs to an add-on. Use another machine then.
- the port is in use, or is one that Home Assistant or its usual companions use, such as 8123 or 1883. The relay's own is 8787.
- less than 1200 MB of memory or 1500 MB of disk is free, or the system is 32-bit.
- nothing answers on port 8123. If Home Assistant is elsewhere, say so with `--ha-port N`.

After installing it watches Home Assistant for 30 seconds and removes the relay if Home Assistant stops answering.

| Limit | Setting |
|---|---|
| Processor | low priority, and never more than one and a half of the four cores |
| Memory | the relay stops itself above 600 MB, and is the first to go if memory runs out |
| Disk | writes only log lines, at most 60 a minute, with idle priority |
| Boot | does not start by itself unless installed with `--at-boot` |
| Access | its own user without rights: no home folders, no Docker, no devices. It answers only addresses on the local network |

Raspberry Pi OS switches off systemd's memory limits by default, which is why the relay also watches its own memory. The script does not see containers that are stopped, and may not be allowed to list running ones; it says so when that happens.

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
