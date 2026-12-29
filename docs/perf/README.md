# Viewer performance options

On for everyone since 2026-11-14 (Settings > Performance). `?perf=0` gives the old code path for comparison; reverting PR #32 rolls it back.

| Option | Default | What it does |
|---|---|---|
| Simpler far buildings | on | Tiles whose nearest point is further than `16 m * bufferHeight / (2 tan(fov/2) * 4)` times a factor draw roofs only (base about 5.6 km on a phone). The factor is `clamp(sqrt(tallest/30), 1, 2.5) * (1 + 1.2 * side^2)`, where `side = 1 - sin(elevation)^2` (1 when the tile is seen side-on), so towers and low camera angles keep walls longer (downtown skyline). Roofs carry a dark contact quad on the ground (0.3 x tint, 1.5x footprint) so the ground does not look lighter where walls are missing. Hysteresis 0.9 / 1.1. Near and far meshes share buffers. Polygon buildings are split per km tile; far tiles drop their walls. |
| Lower resolution while moving | off; on for weak devices | Pixel ratio x0.7 while the camera moves (and 220 ms after). Weak = touch device with memory <= 3 GB, cores <= 4, or an older Mali/Adreno/PowerVR GPU. Any device turns it on by itself if the median moving frame stays above 30 ms over 90 frames (unless you chose). |
| Smooth edges | on; off for weak devices | Own 4x multisampled target, blitted with the sRGB conversion. With fog on, the fog pass's own target is used (`fog.setMsaa`). The canvas itself no longer asks for antialiasing on beta. |

Also: **render on demand**. A frame is drawn only when the camera, an input, a download or an animation changed something (fog still refining, playing, fly-along, live buses). Idle full redraw every 4 s as a safety net. `?ondemand=0` switches it off.

URL overrides: `?perf=0` (everything off) `?lod=0|1 &dynres=0|1 &aa=0|1 &ondemand=0`. Saved choices: localStorage `df3.perf`.

## The benchmark (real devices)
Settings > Performance > **Run benchmark**, on the normal page and on beta. The camera flies the same way over Potrero Hill four times, in recorded weather (clear day, overcast, fog on the ground, night with low clouds), with 12 scripted skaters and the usual traffic. Then it times single pictures with parts left out. About two minutes at 60 pictures a second; a slow device takes longer, because no picture is skipped. "Share results" (phone) or "Save results" (computer) gives one JSON file, on a phone named .txt so that every app takes it; "Copy results" gives a short text to paste, without the single pictures. The last run stays in the browser: Run benchmark > **Last results**. On beta the panel lets you pick the clouds and the city; the address does the same: `?beta=1&bench=1&clouds=column-next&city=laser`.

Two runs with the same settings draw the same pictures, pixel for pixel: the weather, the traffic's seed and the page's clock are fixed (`site/v3/play/bench.js`). So a difference between two files comes from the code, the settings or the device. Heat counts too: let a phone cool down between runs.

`node tools/play/bench.cjs compare a.json b.json` puts two files side by side. What to look at:

| In the file | Tells |
|---|---|
| `legs[].all.ms`, `.parts` | Time from one picture to the next, for the whole flight and for each part of it: `above` (down through the clouds), `roofs`, `street`, `sky` (looking up). Never less than the screen's own rhythm (`device.screenHz`), so a fast device shows 60 whatever changes |
| `costs` | The same pictures drawn as fast as they go, without that floor. "without: nothing" minus "without: clouds" is what the clouds cost; the same for buildings. Each is timed in four rounds, there and back; `swing` is how far the rounds were apart, and a difference smaller than that means nothing. Files without `timing: 2` were timed once, in a fixed order, and their differences can be off by 5 ms or more. If "half the pixels" helps much, pixels are the limit, otherwise geometry or the page's code |
| `cpu`, `gpu` | The page's code against the graphics chip. `gpu` is null in Safari |
| `calls`, `triangles`, `cloudsDrawn`, `hiddenBeyond` | How much was drawn: all passes of a picture, how often the clouds were drawn anew, and beyond how many metres buildings were left out |
| `legs[].sizes` | How many pictures were drawn at which size, for the flight and each part. A phone draws fewer pixels while the camera moves, so 60 pictures a second is not at full sharpness (older files only have the list `renderSizes`) |
| `slowest`, `newDuringFlight` | The ten slowest pictures with what was drawn in them; things built on the way |
| `interrupted` | Not 0: the page was in the background, run it again |

The file holds the graphics chip's name, browser, screen size and settings, and nothing about the person. It is not sent anywhere unless the person shares it.

Without a person: `node tools/play/bench.cjs run out.json "beta=1" --pictures 40 --shots dir`. A machine without a graphics card gives valid counts and pictures; its times say nothing about a phone. The weather comes from `tools/play/bench_weather.py`. Whoever changes the flight, the weather or the steps raises `BENCH`, and older files can no longer be compared.

## The ride benchmark (every run, real devices)
Settings > Performance > Run benchmark > **Skate the runs instead** (beta only; also `?beta=1&bench=ride`). Only when someone asks for it; nothing runs it by itself. A simulated skater goes down the real runs at a speed worked out from slope and bends (`site/v3/play/bench_path.js`), at a fixed hour in a made-up fair day, so two runs draw the same.
- **Three ways to draw**: `?beta=1&bench=ride&ways=1` times one place with today's renderer, WebGPU and its fallback by turns, without clouds. "In a row" is 24 pictures with one wait at the end, closest to playing; "A picture" waits after each. More: [architecture/webgpu.md](../architecture/webgpu.md).
- **Quick, every run**: about every 300 m (6 to 24 places a run) the skater stops, and one picture is timed as fast as the device can draw it: whole, without plants, buildings, road, people, ground or clouds, and with half the pixels. "Room for 80 fps" is 1000 / that time. The roads open one after the other by themselves; one that does not load is listed as not measured and the rest go on.
  A phone's chip runs up to three times slower while little is asked of it, so every stop is drawn for a moment before it is timed. Still look at `swing` before believing a small difference.
  `&at=1647,2245` times only these metres of a run, in this order (give the run with `&runs=ggh-yellow`). A phone slows down after about half a minute of this, so time what matters first. `&farblock=0` draws San Francisco's buildings square by square, as before 2026-12-29, to time the difference; `&farblock=1500` joins more of them than the 1000 m in use.
- **Full, this run**: also the whole ride at the screen's own pace, with the frame rate per 100 m and the slowest places. As long as a real ride.

The ride is not the player's: while the benchmark has the page, nothing the game keeps (metres, place, hints) changes. If the page is hidden or the phone is turned, the ride waits, goes on when it is back as it was, and quick measures that place again. Stop shows the runs that are done.

The file has one entry a run: `stops` (ms, page's own code, game work, triangles, draw calls, each part's `without`), `ride` (full only), `memory` (shapes and pictures of the scene), `load` (time and download). `read` in the file explains the fields. Whoever changes what is measured raises `RIDE_BENCH`. `screenKeptOn` false: the browser let the screen go dark by itself (as in low power mode); set the phone's auto-lock to never.

`node tools/play/ride_bench.mjs` works without a device:
- `count out.json` counts triangles, draw calls, memory and download on every run, several at once, in about 75 seconds. The same code always gives the same counts. It times nothing.
- `estimate device.json counts.json [before.json]` turns counts into frame times with the prices found in a file from that device. It first prints how far off it is on runs it was not told about, for whole pictures and for the saving when a part is left out: do not trust a gain smaller than that. Counts did not predict the phone once before (hiding unseen buildings), so measure on the device before building for speed.
- `compare a.json b.json` puts two files side by side.

## Counting triangles without a device
`node tools/perfbench.cjs "beta=1&lod=0"` vs `lod=1` (needs Playwright; set `THREE_DIR` to an unpacked three@0.160.0 if the CDN is blocked). Counts only: headless software GL gives no usable frame times. Baseline in `baseline.json` (taken before the angle/height factor and contact quad: whole city 0.58 M triangles then, about 0.91 M now).

## Known limits
- Live bus markers keep drawing every frame (they move). 
- `fog2.js` got three small hooks: `busy()`, `setMsaa(n)`, and an optional `plain` draw callback in `renderFrame`. Fog owner should review.
