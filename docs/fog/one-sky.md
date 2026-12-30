# One sky: the wide clouds and the city's fog as one body of cloud

Purpose: how the clouds of the 3D viewer are made since 2026-12-23, what each part guarantees, and how it was checked.
Status: current (normal page and beta since 2026-12-23; switch `sky` in `microclimate/live/config.py`. Undo on the normal page: take `**FOG_SET` out of `PROMOTED`)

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
| wide to city | the city's 3D fog, hourly and every 5 minutes, is the wind simulation's tracer times the wide field over the 2 km mean of the tracer's columns: it holds the water the satellite sees, and the wind simulation decides between which hills it lies |
| city to wide | how the simulated city fog changes with the wind direction scales the forecast inside the city box and is carried on downwind over the bay; the higher the cloud base, the less, and none above the hill tops (280 m) |
| shared | the layer of air the cloud lies in, base to top (`skyfield.Layer`) |

The base comes from temperature and dew point, the top from soundings, satellite and the model, and they can contradict each other: on a dry winter day the fog top was 62 m and the cloud base 510 m.
Up to 150 m of the contradiction the base gives way, beyond that the top rises: such a cloud lies above the city, not on the ground. (Before, the wide field ignored the base and the city was cut
by it, which left a clear box round the city.) The city's 3D grid ends at 600 m; above that the page draws the wide field over the city too.

Files: `sky/index.json`, `sky/s_<time>_<hash>.webp`, `sky/obs.npz` (the scans, carried to the next run by `live_ci/fetch_previous.py` and `refresh.sh`). Layout: module text of `skyfield.py`.
Any failure leaves the model's own fog and the older products in place.

## The picture
`site/v3/skydeck.js` bakes the low cloud of the moment into two flat maps (138 km, and 26 km round the city) and marches once through them and the city's 3D fog. Brightness follows from
optical depth, so a cloud is as bright as the satellite measured it. What is finer than the data comes from integer-hashed noise, which has no period, and drifts with the wind. The share of
made-up texture grows with the distance to the nearest scan (`synth`).

High cloud is one flat sheet at the mean height of what there is (a height that changes from place to place tore and folded at flat angles). `city/streets.js` draws the streets in front of the
ground by up to 1.26 % of the distance; from more than 7 km the march over the city goes on to the ground, or the streets would show through the fog.

### The column march (beta only; `?beta=1&oldclouds=1` shows the first march)
George, 2026-12-23: the clouds look noisy instead of fluffy, most of all thin ones; make them faster. Two causes: every ray started at a random place, and while the clock runs at real speed each
frame was drawn anew, so the refinement that averages the grain away never got to run; and the made-up detail was strongest in thin cloud, down to 90 m.

- **Drawing (`MARCH_SOFT`)**: the water of a column is known, and how it is spread over the height (`under(h) = h^3 (4 - 3h)`). The water on a piece of a ray is the difference of two such sums,
  not a sample, so no random start is needed. The ray first looks for the top of the cloud; the short steps go there. In the city the density still comes from the 3D files of the wind simulation.
- **Shape (`PUFFS`)**: domes of 2 km to 80 m, small ones on big ones, instead of grain; domes of 220 to 55 m in 3D within 6 km of the eye. The mean water of a column stays within 3 % (checked on 600,000 points;
  the first look was up to 20 % too thick where the texture is made up), except the last wisps under about 5 % of full fog, which lose 15 % (before: 40 to 75 %).
- **When it draws**: only when the clouds have moved most of a pixel; half resolution while the camera or a fast clock moves; the two maps slide with the wind between bakes.
- **Tried and dropped**: steps that adapt to the distance from the top (neighbouring pixels step differently: edges), one pixel in 16 with reuse (stripes and smear), domes from 2 x 2 cells (cheaper, but the grid shows).

- **Into the distance**: past the edge of the data (69 km from the middle) the high layer goes on as its mirror image and fades out by 240 km; without that it ended in an arc across the sky. That far part is made up.
  A low layer far away at the height of the eye was a hard bar over the horizon. At flat angles low cloud now fades between 3 and 17 km, so from low down a real bank offshore is fainter than it should be.
- **Close to the cloud**: the search for the cloud top has to start where the city's density starts (`above`, `inCity`). With a lower top, thin cloud near the eye ended in creases like folded paper.
- **Colour**: a high sun lights cloud white, only a low sun colours it, and thin cloud gets more light when the sun is low (it crosses the layer at a slant). Before, thin fog at midday was tan.

Counted at 60 frames a second, 900 x 560: whole-screen cloud drawings per second 60 -> 10 with the clock at real speed, 60 -> 15 at x60 and x600; map pixels baked at x600 337 -> 57 million a second.
While only the camera moves it is 15 against 5 plus a full-screen repair pass 60 times a second: about the same time. One drawing takes about as long as before (software renderer). Not measured on a real phone or graphics card.

The fog menu on beta has two settings: how far you see through the clouds (100 % = as measured) and quality. The old ones shaped a cloud that is no longer drawn, or made the measured one less true.

## Fog that runs over the hills (`clouds/spill.js`, a trial: `?beta=1&clouds=column-hills`, or the clouds playground)
George, 2026-12-30: be above the clouds at Old San Marcos Road, or level with them and see fingers come over the next hill crest; it must be generic and work in San Francisco, steered by the wind simulation.

- **What it is**: a low cloud is treated as heavy air on the real ground. A window of 384 x 384 cells of 16 m follows the camera; each cell keeps a depth, a speed and how much dry air has mixed in. It climbs canyons, pours
  through the low gaps and dries up on the far side. Two steps a second, blended in between; the first 800 steps run over some pictures and the fog then grows in.
- **Where the fog comes from**: only from the weather. On a level that is the forecast's cloud and wind. In San Francisco the wind simulation's fog volume says where fog is; there it is drawn as before, and the flow
  adds only what runs out of it. Clouds above every hill in the window cost nothing.
- **How it is drawn**: by the same march as the deck (`SPILL_MARCH`, `laid()` in `skydeck.js`): each column has its own lower edge and top. For every other entry of the registry the shader is letter for letter the one before.
- **Needs**: `landAt(x, z)` in metres and `landVersion()` in the context the clouds are made with. Plain fragment shaders, so today's renderer, WebGPU and its fallback all draw it.
- **Cost on a phone**: `index.html?beta=1&bench=ride&ways=hills`; not timed yet. The clouds are drawn on every frame while it moves.
- **Traps**: the time step must stay at .5 s (checkerboard at fast wind above that); more drying than `.35` empties every canyon; the search for the cloud's top must skip empty columns quickly (`above`), otherwise stripes at eye level.

## The ground under it
`site/v3/macro.js` draws the land and sea out to about 60 km (400 m cells). A strip of 1 km round the city's map, the apron, goes over from the map's own edge to the wide terrain, so there is one surface
everywhere and no overlap. Both use the water of `city/water.js` with the same time of day and the same clock for the ripples, set for every picture. The shore between the 400 m cells is drawn from a
blurred map of land and sea, so it runs in curves instead of steps.

## Checks (2026-12-23)
- Seen from above at 10:30 on 2026-08-08, against the satellite picture of the same minute: correlation 0.95 (0.98 without the outer rim), texture of the deck 0.061 of its brightness (satellite 0.063).
- The 2 km mean of the city's fog equals the wide field within 10 %, in observed and forecast hours, also where fog top and cloud base disagree (`tests_mc/test_sky.py`); within 0.013 of full fog on average in every hour of the beta data of 2026-12-23 20:31 UTC.
- Cost of the fog pass at the phone setting (software renderer, not yet measured on a phone): near about the old city fog's; from far 35 to 58 ms, where the old pass had next to nothing to draw (1 to 2 ms).

## Limits
The satellite gives 0.5 km by day and 2 km by night; no scan can tell the texture of a forecast hour. In twilight the field is carried over from the last usable scan. The base of the cloud
comes from the model, not from the satellite.
