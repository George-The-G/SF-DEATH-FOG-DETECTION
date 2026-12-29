# WebGPU trial (one road)

Old San Marcos's ground, road, plants and power lines, drawn with today's WebGL (three.js 0.160) and with WebGPU (0.187) from the game's own modules. Not part of the game.

- `scene.js` builds the road; `port.js` holds the shaders rewritten for WebGPU; `cull.js` lets the graphics chip pick the plants; `finer.js` picks trees one by one on WebGL (the fair control).
- `trial.js` takes turns between the five ways and keeps every round. `poses.json` are cameras of a real ride.
- Pictures: `node build.mjs`, `node shots.cjs webgl <dir>`, `node shots.cjs webgpu <dir>`, `python3 diff.py <dir> today_1 webgpu_1`.
- Page: `node page.mjs files.txt <start picture>`, try it with `node try_page.cjs ../../playground_pages/webgpu-trial/page`.

Met on the way: a WebGPU draw may read 8 vertex buffers (the fine trees had 11); materials with `onBeforeCompile` and `ShaderMaterial` have to be rewritten; three adds a full-screen pass for sRGB unless the materials convert themselves; slopes taken from the screen (`dFdx`) come out slightly different, so rock looks a touch smoother.

## Clouds (clouds/)
The game's clouds drawn four ways: today, WebGPU, WebGPU with a faster last pass (`faster()` in prep.js), and three's WebGL fallback. fog2.js, skydeck.js and clouds/steady.js run unchanged with the THREE that pass.js makes.
- `node translate.mjs shaders.json passes.json`, and `... quick.json quick` for the faster pass: the game's shaders to WGSL with naga (npm naga-wasm, `NAGA` = its folder). Run it again when a cloud shader changes; `shots.cjs <dir> today 0 collect` writes shaders.json. quick.json keeps only the passes that differ.
- `node build.mjs`, `node shots.cjs <dir> today,webgpu,quick,fallback 0,1,2`, `python3 ../alike.py <dir>/today_0.raw <dir>/webgpu_0.raw out.png`.
- The made-up fog starts at the current hour. shots.cjs freezes the clock; otherwise compare only pictures of one run.
- A container has no graphics chip and seems to run both sides of every branch: judge speed on a phone only.
- Page: `node page.mjs clouds/files.txt <start picture> clouds`.
