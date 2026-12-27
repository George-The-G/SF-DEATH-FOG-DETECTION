# New Levels From Real Roads

Purpose: How to build roads into levels on George's computer, several at once, and put them on beta. For people and agents.
Status: current
Last verified: 2026-12-26

Players cannot order roads themselves. George takes requests and builds them in batches (his decision, 2026-12-26).

## Build

In the folder of the checkout, with the Python that has the map packages (the `.venv` of the main checkout):

```bash
C:/Users/George/source/repos/SF-DEATH-FOG-DETECTION/.venv/Scripts/python.exe tools/preview.py --serve --port 8147
```

Open http://localhost:8147/overworld.html. "New road" is there only on this computer.

1. **New road:** tap the start at the top and the finish at the bottom, then **Add to batch**. Repeat for each road.
2. **Build all.** The page may be closed meanwhile; the window with the server must stay open. After a restart, press it again.
3. The list says for each road "Ready", or "Failed" and why. "Try again" puts a failed road back in the list.
4. **Online play** is a switch on the level's card under "Roads". It is off for a new level.

A road is refused when it is no descent (it climbs more than 4 m above its start, or ends more than 4 m above its lowest point) or when USGS has no aerial photo of it, which leaves out everything beyond the United States.

## Put it on beta

A ready level is the folder `site/v3/game/tracks/<id>/` and its entry in `site/v3/game/tracks/catalog.json`. Copy its spec from `data/raw/tracks/<id>.toml` to `tracks/<id>.toml`, commit these three, and release as in [RELEASE.md](RELEASE.md). Every level in the list must have its folder on beta, so delete a level you do not want first (**Edit**, then **Delete**).

A switch of "Online play" alone changes `meta.json`, `catalog.json` and `tracks/<id>.toml`. Release those.

## How it works

- `tools/tracks/batch.py` runs the list, one road at a time, each with `tools/tracks/build_all.py`. What a build printed is in `data/raw/tracks/<id>_build.log`.
- While a level is built, `.building` stands in its folder and the list of levels leaves it out. If the build fails or is cut off, the level is as it was before.
- After the last road, the tests of the game that ride every level run once over all of them. A new level that fails one is taken out.
- `online` is true or false in the level's `meta.json` (the game reads it) and in `catalog.json` (the server reads it). It comes from `online = true` under `[track]` in the level's `.toml`.
- A level is about 2 MB in about 18 files, kept in git, and every rebuild adds that much again to the history. From about 100 levels on they belong in a storage bucket; that needs George's yes.
