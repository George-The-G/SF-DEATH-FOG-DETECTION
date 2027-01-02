# Death Fog game: multiplayer

Purpose: how devices and the relay stay in one city, and what the relay trusts.
Status: current
Last verified: 2026-12-31

## Who does what

- Every device runs the whole game: its own rider at 60 Hz with no delay, and the same traffic and NPC skaters as everyone else at 10 Hz from the session's seed.
- The relay orders events, passes poses on, and keeps its own copy of traffic and NPCs (about 1 ms a step). It never runs players' physics, except to check a finished run.
- Without a relay, `net/loopback.js` takes its place and nothing else changes.

| File | Job |
|---|---|
| `site/v3/game/net/protocol.js` | message formats, shared with the relay |
| `site/v3/game/net/client.js` | `net` for modes: clock, event queue, remote players |
| `site/v3/game/net/online.js` | joins a game to a session: `join()`, `start()`, `pump()` |
| `site/v3/game/net/switch.js`, `server.js` | the "Online" switch under Pause, off until chosen and then remembered, and the address of the server. Without an address there is no switch. `app.js` moves the player between the city of their own and the shared one while they roam, never in a run or on a bus. Going up to the map, or a page hidden for a minute, leaves the shared city |
| `site/v3/game/net/invite.js`, `site/v3/game/open/crew.js`, `site/v3/game/world/beside.js` | riding with friends: the link and the code kept in this tab; the crew panel under Pause, asking someone nearby, being taken to a friend; the spot uphill of them |
| `site/v3/game/open/match.js`, `site/v3/game/modes/together.js`, `server/relay/match.mjs` | any event with the crew: what the player sees; what is different about each event, and the points for doing it together; who is in, the start, the result |
| `site/v3/game/net/sync.js` | moves the city without a player; used by devices, relay and checker |
| `site/v3/game/net/night.js` | the wetness file everyone uses |
| `server/relay/room.mjs` | the session, without sockets or timers |
| `server/relay/relay.mjs` | web server, sockets, options |
| `server/relay/check.mjs`, `validate.mjs` | replays a run; does so in a worker thread |
| `server/cloud/` | the same session on Cloudflare: one Durable Object for it, one for checking runs |
| `server/relay/bots.mjs` | scripted players |

## To another level together (`travel`, off with `?feat=-travel`)

Every level has a session of its own, so changing levels means leaving one session and joining the next with the same crew code.

- Pause, Crew, Change level lists San Francisco and every level with online play (`site/v3/game/net/places.js`). Whoever picks one sends `travel { to }`; the relay passes it to the crew, the sender too, and the sender leaves when it comes back, or after 1.5 s.
- The others get a notice with Join once they are free (not in a run), and for ten minutes a line in the crew panel. Joining tells nobody again. The new page has the crew's code as a fresh link, so whoever comes later lands next to whoever was there first.
- The relay checks only the form of a level's name; a page goes only to levels in its own catalog.
- Not covered: who was disconnected at that moment hears nothing, and who follows late to a level the crew has left again lands there alone.

## Time

The relay's tick is the wall clock since the session opened. A device estimates it from the quickest of its last ten pings and runs up to 10% faster or slower to stay on it. More than 2 s off, it fetches the city again.

Events are stamped 30 ticks (500 ms) ahead. It was 200 ms, and on the first test over the internet 8 of 22 runs could not be confirmed, most likely because one lost packet takes 200 to 300 ms to arrive again. If one arrives with under 3 ticks to spare, the device hangs back that much more, up to a second, and eases forward again when all is calm. An event that arrives too late makes the device fetch the city again. So does a city that differs from the relay's, compared every 10 s. Three differences in a row mean that the page has other rules than the relay, because one of them was updated: the relay sends it away, the switch says "reload the page", and the player rides on alone.

## Messages

JSON text, except poses, snapshots and finished runs.

| From device | Relay's answer |
|---|---|
| `hello` version, worldId, weatherId, name, look, token | `welcome` id, session, tick, players; or `refuse` |
| `name` name | `name` id, name, to everyone, the sender too (nothing if unchanged, or past 5 in a row and then one every 2 s) |
| `look` look | `look` id, look, to everyone else, under the same limits as a name. `welcome` lists the players as `[id, name, look]`, and `join` brings theirs |
| `party` code (null = out of it), or `yes` id | `party` code, why, who `[[id, x, z, h]...]` to everyone in that crew and the one left: who is in it and where each was last seen. why: `full` or `gone`, and nothing changed |
| `party_ask` id | `party_ask` id, to the one who is asked |
| `map` | the crew's `party` message again: `who` has a fifth value, 1 for a friend who looks at the map, until their next pose |
| `regroup` | `regroup` id (who calls), to their whole crew, the caller too, who knows by it that the call went out; once every 10 s |
| `match` mode, route | to the whole crew at every change: `match` n, mode, route, by, at (tick), state, why, team, who `[[id, name, state, score, timeMs, checked]...]`. state: `wait` (at = when it closes), `on` (at = the start; who is in order of place), `over`. `match_no` when the crew is in the middle of another, `match_none` when there is none (any more) for this player |
| `match_in`, `match_go`, `match_out` n; `match_done` n, score, timeMs | the same `match` again |
| | `match_now` n, team, now, twice a second while the relay counts points for doing it together |
| `cars` cars, floor (levels only) | `ev` of type `CARS` to everyone, when that changes anything |
| `ping` | `pong` with the tick |
| `ev` type, payload | `ev` to everyone, with `seq`, `tick` and `from` |
| pose, 25 bytes (197 with the new skater, whose feet, hands, joints and board go along, and how many ticks he has gone back in time, for 3 s) at 10 Hz, or 2 Hz with nobody within 200 m | batches: the nearest 20 players at 10 Hz, the rest at 2 Hz |
| `sync` | snapshot of traffic and NPCs up to 2 s old, plus the events since |
| `hash` every 10 s | nothing, or `resync` when it differs |
| `run_start`, then the run with its inputs | `run`: confirmed, to everyone; not confirmed, to the sender only |

- Player numbers start at 1 and are not reused in a session. The token gives a returning device its number back.
- A session opens with the first player and is forgotten a minute after the last one leaves. A device that comes back later gets a new session and starts its mode again.
- Remote players are drawn at least 150 ms behind, more when their poses need longer to arrive.
- Somebody who goes back in time ([REWIND.md](REWIND.md)) stands still and then flies back: bit 8 of the pose's flags says so. Others draw them glowing, and neither carry them on past their last pose nor jump to the new place. Such a run is not confirmed.
- Pausing does not stop the city. After 3 s without a pose the relay takes a player out of every junction (`VACATE` with `away: 1`) and others stop drawing them. The device claims its junction again when it returns.

## Levels

- A level (`game/tracks/`) can be ridden with others where it is switched on, as every level is unless its `source/level.toml` says `online = false`. From there the build writes `"online": true` in its `meta.json` (read by the page) and in its entry in `catalog.json` (read by the server). Without it the page offers neither Online nor a crew there. The page also needs the switch `friends`. Turning one on needs no work on the server: merging publishes it with that level's files.
- The measured San Francisco has a session of its own, at `/relay?city=<id>` (`HOSTED` in `site/v3/city/cities.js`); `/relay` alone is the old city. Phone, relay and checker make it with `site/v3/city/made.js`, and its `worldId` names the version of every file one can feel, houses and ground included. Anything new that can be felt gets one line in `PARTS` there.
- Each level has a session of its own, at `/relay?level=<id>`; on Cloudflare one Durable Object `level:<id>` for it and one for checking its runs. It ends 15 s after the last player has left (the city's: 60 s), because every open session uses up the free hours of all. Page, relay and checker make the level in one place, `world/level.js`.
- The uphill traffic is everybody's. The first one there brings the number they had chosen; after that whoever moves the slider at the top changes it for all, and the others are told who did. Something that needs cars (the bumper car) asks for at least so many while it lasts (`floor`). Only the relay can order `CARS`. No car comes or goes within 260 m of anybody. The crowd is each player's own.
- Parked cars are solid and nobody can move them (`world.parking.fixed`), because a knocked car would be on one device only.
- Everybody rides at real speeds on a level, and runs are checked that way.
- The drive back up is one car for the crew (event `drive_up`, `lone` in `modes/together.js`): whoever took it drives, the others play `modes/ride_along.js`, see the driver's car from the seat and send no poses. When the driver is at the top or gone, so is everybody.
- A link into a crew keeps the level, the run and the page's switches (`net/invite.js`).

When the free hours of the day are used up, Cloudflare refuses the session. The Worker then answers itself with `refuse`, code `spent`, and the page says so and rides on alone until the player asks again.

## What the relay trusts

- A name comes from a stranger. The relay passes it through `cleanName` (`net/protocol.js`): at most 32 characters, one line, no invisible or direction-changing characters, no markup; nothing left means `Skater <id>`. Devices only ever set it as text. Names are not unique and not checked for rude words.
- A look (what the skater page set: clothes, colours, the board and the way of moving) is an object of words and numbers from the table in `game/open/gear.js`, and holds only what differs from the start. The relay rebuilds it with `cleanLook`, so nothing the table doesn't know gets through. It is sent on joining and when it has changed, never with a pose. Not covered: whether somebody has the stars a colour costs. Strength, trucks, bushings and wheels are not sent: online everybody rides the same.
- A crew of friends (`party`; in the code `crew` is the pack of a mode) is a code of 12 to 20 letters and digits that the first device makes up and sends round in a link. Whoever knows the code is in, up to six; it exists while someone is in it, and the relay stores nothing. Asking someone needs them within 100 m, stands for a minute and can be repeated after 20 s; the code reaches them only with their yes. Devices say their code again after every reconnection.
- An event with friends: the relay decides who is in and when it starts, one event at a time for each crew. A device says how its own player did; the entry is marked checked once the run has been played again and agrees. A run with friends is replayed with the player's place on the start line, which the relay knows itself. No run depends on where a friend was: points for riding close, sliding together or being in the picture are counted by the relay from everyone's poses. Whoever is away for 10 s, or sends no pose for a minute, no longer holds the others up; two minutes after the first one is done, those who are done may begin something new. Not covered: a changed client can claim any score or time, which then is not marked checked but still counts among friends. The hosted relay has no walls, so there the film car sees through houses.
- `from` is the connection, never the message. A player speaks for themselves and for their own crew, `payload.player` = 2e6 + 16 x id + 0..15.
- Junction events must be within 120 m of the sender's last pose (400 m for a crew), and one player may send 15 a second. Each player can have one run in the checker at a time, and hand in one every 5 s.
- With others everyone rides the same board or the ready-made one they picked, equally strong, and clothes make no difference to the wind (`TOGETHER` in `game/open/gear.js`). Boards of their own count too. `skater` in the head of a run says which skater rode it (2: the realistic one) and `preset` on which ready-made board; the checker takes only boards it knows. `own` is a board the player built and what he weighs, as the numbers of `packOwn` (`skater/workshop.js`); the checker takes them only if the workshop itself could have made them (`soundOwn`), so its limits stand in one place. A run on which the board changes counts as one with a gap.
- The inputs of the realistic skater come with his intent (`minds` in the head of the run says so): after each run of equal inputs, two bytes for which numbers of `MIND` changed, then those (`packInputs` in `net/protocol.js`). More than 400 KB is not handed in: the head says `long`, and the player reads "too long to check". A thumb that never rests gets there after some 18 minutes.
- A run counts as confirmed when replaying its inputs from the relay's own copy of the city, with the relay's own list of events, gives the same score, time and end state. Its length must match the relay's clock, so it cannot be played in slow motion.
- A run with a connection gap or a pause in it is shown to its player and not confirmed.

Not covered: poses are only drawn, so a changed client can show itself anywhere and claim junctions there. Scripted play with real inputs passes the check. Mode tricks between friends, such as a false `PASS` near a real blocker, are not caught.

## Limits to know

- The traffic setting belongs to the session (`--density`), not to the mode.
- Players in the same hill run start on the same spot, friends in one event beside each other. All pass through each other.
- A crew or rivals of your own are drawn on your device only, though everyone's traffic stops for them.
- Everyone needs the same version of the game files, which is why the relay serves the page.
