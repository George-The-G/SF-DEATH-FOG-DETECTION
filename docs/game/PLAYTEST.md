# Death Fog game: automated playtest

Purpose: how to play the game without a person, what the numbers mean, and what still needs a person.
Status: current
Last verified: 2026-12-22

## Run it

```bash
node tools/game/playtest/feel.mjs                 # rider physics only, about 1 second
node tools/game/playtest/hills.mjs                # the real hill run on every hill, no drawing, about 3 seconds
node tools/game/playtest/hills.mjs --density 2 --seeds 3   # the same with cars, and how each car hit happened
node tools/game/playtest/hills.mjs --mode race --density 1 --riders casual,gater --goals 1   # another mode, with its finish rows and what the goal line said
node tools/game/playtest/browser.mjs              # the real page, desktop and phone size
node tools/game/playtest/ride.mjs ride.json      # a ride a player saved (Pause, Save this ride), played again exactly; --from 12 --to 20 prints that stretch
node tools/game/playtest/browser.mjs --mode all   # every mode with a finish, each to its finish panel
node tools/game/playtest/browser.mjs --route all --size phone --clip 10:12   # every route, plus a 12 s video from second 10
```

`feel.mjs --game <dir>/site/v3/game` and `browser.mjs --site <dir>/site/v3` test another checkout. The browser run needs Playwright and ffmpeg, and takes three.js from npm once because the page loads it from a CDN. It writes contact sheets, `report.json` and clips to a temporary folder (`--out` to change), and exits with 1 when the page fails to start, a control does not reach the game, a run does not finish, the finish panel does not open, the skater is hidden in a picture or the console has an error.

## The scripted riders

They see only the rider's state and the street ahead, and answer with the same input a player gives.

| Rider | Plays like | Answers |
|---|---|---|
| `grip` | brakes for corners, never slides | what drifting must beat |
| `drifter` | slides every corner, straight away | the best line a player can grow into |
| `gater`, `casualgater` | the same two, lining up the drift gates | whether gates are reachable and worth it |
| `casual` | 200 ms late, shaky, full lock only, does the same thing | whether a new player stays up |
| `masher` | random buttons | whether noise is rewarded |
| `wiggler` | flicks left and right down straights | whether score can be farmed |
| `circler` | drifts round and round | the same, on the spot |

In the other modes `players.mjs` picks who plays. `casual` is a new player and any other rider name a good one.

| Mode | Player |
|---|---|
| race | the rider, on a board |
| group | the rider, holding 7 m behind the leader |
| bus_line, bus_crazy | a driver who finds the way to the marked stop; in the crazy bus it ignores one-way streets and passes slow cars |
| film | a driver who follows the skater at 9 m |
| freeskate | rides to a junction, stops in the middle and waits there |

The drivers turn round clumsily and never press reset, so read a bad bus run as a lead, not a verdict. `browser.mjs` starts modes past the menu, so the best score on a finish panel can belong to another mode.

## Targets

Dry street, made-up course of eight 90 m blocks at 9% with a 90 degree corner between each. `feel.mjs` prints `ok` or `MISS` for each.

1. Slide plus steer at 10 m/s reaches 15 degrees of slip within 0.25 s.
2. More stick gives more angle, and 25 and 40 degrees can be held for 2 s.
3. Letting go straightens within 0.5 s without snapping to the other side.
4. A drifted corner keeps at least 75% of the speed.
5. The drifter is 3% faster, or scores 50% more, than the rider who never slides.
6. The casual rider finishes and falls less than once a minute.
7. Mashing, wiggling and circling each earn less a minute than drifting the corners.

These are starting values chosen without a player. When a person's hands disagree with a number, change the number.

## What this cannot tell

- **Speed and heat on a phone.** Drawing is done by the processor here. Draw calls, triangles and download size are reported because they carry over; frame rate does not.
- **Whether it is fun.** The numbers catch a slide that is slow, sticky, unfair or farmable. They do not catch one that is dull.
- **Thumbs.** Touches are perfect and land where they are sent. Reach, size and slips are not tested.
- **Sound, screen glare, browser bars and notches**, and Safari: only Chromium is run.
