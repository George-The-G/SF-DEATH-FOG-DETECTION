# One sky: the wide clouds and the city's fog as one body of cloud

Purpose: how the clouds of the 3D viewer are made since 2026-12-23, what each part guarantees, and how it was checked.
Status: current (beta; switch `sky` in `microclimate/live/config.py`)

## Why
The wide clouds (satellite mask, `macro/`) and the city's fog (`fog3d`, `fog5`) were two products drawn by two shaders. They disagreed about how much fog there is, the wide one existed only
for past hours, and the fine texture was a tile that repeated every 230 m and every 2 to 5 km.

## The field
`skyobs.py` reads GOES-18 every 10 minutes (hourly beyond 6 h) as cloud water on a 480 m grid over 138 x 138 km: the red band by day, the 10.3 - 3.9 um difference by night, high cloud
apart from low cloud by height and temperature. `skyfield.py` gives the field at any time of the page's window:

- **between and after the scans** a slow envelope times a texture that is carried by a terrain-aware wind (`flowwind.py`: round the hills, through the Golden Gate);
- **in the forecast** the envelope goes over (e-folding time 3 hours: about a third of the scan is left by then) to the coast's fog series of the model, lagged with the wind, times the measured reach of the fog (`sky_static.png`,
  made by `tools/build_sky_static.py` from 44 fog scenes).

The two scales are each other's boundary condition:

| direction | what passes |
|---|---|
| wide to city | the city's hourly and 5-minute fog amounts are the wide field over the 2 km mean of the wind simulation's tracer: the 3D fog holds the water the satellite sees, and the wind simulation decides between which hills it lies |
| city to wide | how the simulated city fog changes with the wind direction scales the forecast inside the city box and is carried on downwind over the bay |

Files: `sky/index.json`, `sky/s_<time>_<hash>.webp`, `sky/obs.npz` (the scans, carried to the next run by `live_ci/fetch_previous.py` and `refresh.sh`). Layout: module text of `skyfield.py`.
Any failure leaves the model's own fog and the older products in place.

## The picture
`site/v3/skydeck.js` bakes the low cloud of the moment into two flat maps (138 km, and 26 km round the city) and marches once through them and the city's 3D fog. Brightness follows from
optical depth, so a cloud is as bright as the satellite measured it. What is finer than the data comes from integer-hashed noise, which has no period, and drifts with the wind. The share of
made-up texture grows with the distance to the nearest scan (`synth`).

High cloud is one flat sheet at the mean height of what there is (a height that changes from place to place tore and folded at flat angles). `city/streets.js` draws the streets in front of the
ground by up to 1.26 % of the distance; from more than 7 km the march over the city goes on to the ground, or the streets would show through the fog.

## Checks (2026-12-23)
- Seen from above at 10:30 on 2026-08-08, against the satellite picture of the same minute: correlation 0.95 (0.98 without the outer rim), texture of the deck 0.061 of its brightness (satellite 0.063).
- The 2 km mean of the city's fog equals the wide field within 8 %, in observed and forecast hours (`tests_mc/test_sky.py`).
- Cost of the fog pass at the phone setting (software renderer, not yet measured on a phone): near about the old city fog's; from far 35 to 58 ms, where the old pass had next to nothing to draw (1 to 2 ms).

## Limits
The satellite gives 0.5 km by day and 2 km by night; no scan can tell the texture of a forecast hour. In twilight the field is carried over from the last usable scan. The base of the cloud
comes from the model, not from the satellite.
