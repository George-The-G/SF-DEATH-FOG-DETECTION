# The WebGPU port (`site/v3/gpu/`)

Purpose: how the game draws with WebGPU, how to switch it on, how its pictures are checked.
Status: the default on every page, on beta since 2026-12-30 (George's decision, for the effects it allows, not for speed) and on the normal page with the release after it. `FOR_ALL = false` in `site/v3/gpu/map.js` and a release: only on beta again.
Last verified: 2026-12-30

## Switch
| Address | Draws with |
|---|---|
| nothing | WebGPU where the browser has it and it starts, otherwise 0.160 (below) |
| `gpu=0` | 0.160: the way back, and the one to compare with |
| `gpu=1` | three.js 0.187's WebGPU renderer; on a browser without WebGPU it falls back to WebGL 2 by itself |
| `gpu=webgl` | that fallback, on any browser |
| `gpu=1&air=1` | WebGPU with the moving road fog, a trial that is off otherwise |
| `gpu=1&pool=0` | WebGPU with one draw for each object, to see what sharing buffers saves |

Works on the map, on the street and on level pages. The clouds and San Francisco's street fog are the game's own (`fog2.js`, `skydeck.js`, `clouds/`), translated like the rest; there is no second set of them. The Overworld's own map, the story and the animation pages keep 0.160; a level or San Francisco opened from the Overworld runs in a frame with its own three.js.

**The player's choice.** Nobody but the player can see that a picture is wrong or slow. So where the browser has WebGPU, "Graphics" in the map's Settings and in the pause menu's Settings says New (WebGPU) or Classic (`engine` in `index.js`). Classic is kept as `chosen` in `deathfog.nogpu` until the player changes it back; New also forgets an earlier failure. A `gpu=` in the address wins over it, and goes when the choice is made.

**When WebGPU is not there.** `map.js` decides before any module loads, so the page cannot change its three.js later. If the page chose WebGPU by itself and there is no graphics chip for it, it does not start within 8 s (downloads not counted), the chip is lost for the third time in five minutes, or more than 60 pictures in a row cannot be drawn (`straws()`, on the street, the map and levels), `fallBack()` (`index.js`) notes the time in `deathfog.nogpu` and the page starts again with 0.160, for a week. If the renderer's file could not be downloaded, only this visit gets 0.160 (`gpu=0` in the address). three.js's own WebGL 2 fallback is never taken by itself: on George's iPhone it was slower than 0.160 (6.12 against 5.01 ms). An effect made only for WebGPU asks `renderer.gpu?.name === 'webgpu'` and is left out otherwise; nothing a player needs may depend on it.

The map's benchmark (`bench=`, not `bench=ride`) and the playgrounds (`play=`) keep 0.160, because they read its pictures back. Add `gpu=1` to look at one with WebGPU.

## How it works
- `map.js` puts an import map ahead of the page's own, so `three` means `gpu/three.js` (0.187 plus a few old names).
- **The GLSL in the game stays the only source.** `bridge.js` builds each material's shader as three 0.160 would (its text is in `chunks.js`), including what `onBeforeCompile` adds. `glsl.js` reads it, `wgsl.js` writes WGSL, `fallback.js` hands the GLSL to the fallback. A word the translator does not know, or a kind of material that is not in `KIND`, is an error in the console (`gpu: ...`, also in `renderer.gpu.stats.failed`), and the object is missing from the picture. A new kind of material goes into `KIND` and into `tools/gpu/chunks.mjs`, which writes `chunks.js` again; a test finds a forgotten one.
- `renderer.js` keeps what the game expects of a WebGLRenderer. Colours are written as sRGB by each material on the screen, as today. **Depth is -1 to 1 for every shader and camera**, as in WebGL; the bridge halves it as the last step of the vertex stage. A shader ported by hand has to do the same.
- `objects.js`: points are drawn as squares (WebGPU's are one pixel); more than 8 vertex buffers are interleaved (WebGPU allows no more).
- `keepShared` (`pool.js`): three deletes numbers that a shape no longer has when it goes. The game takes shared ones off first, so without this rule buildings lost their corners and WebGPU threw away whole pictures while a city loaded.
- `pool.js` (WebGPU only): three's new renderer costs about three times as much page time for each separate object (three.js issue 30560). Things of one kind (same shape, paint and place) therefore share one buffer: the state is set once and each thing is one short call. Things that change or move all the time (a moving one joins the others again when it has stood still for a while), see-through ones and those with their own order are drawn as before.
- **When the phone takes the graphics chip away**, three.js never draws again, also when the chip comes back. So the page starts itself again: San Francisco through its usual way for a lost picture (`app.js`, after 4 s, back on the same street), a level from the start of its road, online and with its crew as before, and says so (`lost.js`). Twice in five minutes at most, counted together (`mayReload` in `city/trail.js`); then it says that the device keeps losing the picture and offers a button.

Page code for 60 pictures at 14th Ave 1647 m, 553 draws (container, no graphics card, so only the page's own code): today 145 to 153 ms, WebGPU 169, WebGPU without sharing 452, fallback 427.

## Checking the pictures
`node tools/gpu/shots.cjs today /tmp/a` and `... gpu /tmp/b` draw the same places of a level, a run or the map in a container; `tools/gpu/alike.py` compares them. The header of `shots.cjs` has the words. Look at the pictures as well: missing shoes on far skaters were within its limits.

`node tools/gpu/modes.cjs today /tmp/a run,race,bus_line,car` and `... auto /tmp/b ...` play every mode for some seconds, take one picture and print what the console said.

Checked 2026-12-30 in a container, both renderers: hill run, race, group run, crazy bus, bus line, film car, bumper car, free roam, the drive back up, filming a friend; San Francisco from the map to the street; the Overworld's way down; two players online on a relay of its own; one player on the split screen page; a browser without a chip; a chip lost three times. Not tried: a real phone losing its chip, four players on one computer, other cloud kinds than the default.

## Timing on a phone
`index.html?beta=1&bench=ride&ways=1` draws 14th Ave 1647 m with today's renderer, WebGPU and the fallback, there and back again, clouds left out in all three, and shows one table. `&at=`, `&runs=` choose another place, `&track=old-san-marcos&route=<route>` a level. See [perf/README.md](../perf/README.md). Container times say nothing about a phone.

`&ways=cost` instead shows where the time goes: the same place in rows of 24 pictures with one thing changed at a time (fewer pixels, a picture of a few dots, no smooth edges, one triangle a draw, a part left out, the clouds left out), first with WebGPU, then with today's renderer. San Francisco has the recorded overcast hour there (`&hour=2.5`), so the clouds fill the view; the last number of a line in the copied text says how often they were drawn in the 24 pictures. A row cannot be faster than the page's own code, which is listed beside it. The chip's own clock is added where the browser has one.

First run on George's iPhone 17 Pro Max, 2026-12-29 (ms a picture / in a row / page code): today 9.25 / 5.01 / 2.97, WebGPU 9.38 / 4.95 / 3.04, fallback 10.57 / 6.12 / 4.78. The port alone gains nothing there.

Second run (`ways=cost`, same day, WebGPU, ms in a row): as it is 5.4, half the pixels 4.9, a picture of a few dots 3.8, one triangle a draw 2.15, **without buildings 2.2**, without plants 5.0, every other part 5.1 to 5.3. Today's renderer: 5.2, without buildings 2.0. So the time goes to the corners of the buildings, with either renderer; the number of draws and the pixels matter little.

`&ways=corners` times the buildings as they are now against the way before (`&corners=old`), with both renderers, there and back again.

Third run (`ways=corners`, same day, ms in a row / a picture): today 3.72 / 8.13, with the old corners 4.71 / 9.57; WebGPU 3.97 / 9.38, old 4.68 / 9.57. Fewer corners help with both renderers; WebGPU is still no faster than today's.

`&ways=parts` tells the most that skipping unseen building parts could save: the parts are sorted beforehand, so a row leaves some out at no cost. A real way to skip them has to find them in every picture and will save less.

Fourth run (`ways=parts`, 2026-12-30, ms in a row, WebGPU / today): as it is 4.71 / 4.23, only parts in the picture 4.44 / 4.56, none under 2 pixels 4.44 / 4.31, no buildings 3.29 / 2.69. At most 0.3 ms: skipping unseen parts was not built. George then chose to try one effect that only WebGPU can do: the moving road fog below.

`&ways=air` times that fog, WebGPU only: as it is, worked out but not drawn, without it. All other tests leave it out.

## Fewer corners for the buildings (`city/laser.js`, both renderers)
- Every shape shares its corners through an index (`shared`), so each is worked out once and not once a triangle.
- A box brings two walls and its roof, 12 corners instead of 30. Nobody sees more than two walls of a box, so `TURN` in the vertex shader turns each to the side the camera is on. A new material for these shapes must call `turned()` as `together()` and `turning` do, or half of the walls are missing. Such a wall is marked by `normal.y = -.6`.
- 14th Ave 1647 m at 440x796 pixel ratio 3: 3.81 to 1.72 million corners. Pictures of the buildings alone are equal to the last bit.

## Made for WebGPU
- Targets marked `once` (`aaRT` in `app.js`) do not store their 4 samples of colour and depth after a picture: 32 bytes a pixel that nobody reads. three.js stores them by default. Never mark a target that is drawn into twice without clearing, or whose depth is read. On the phone it saved nothing in a row (5.44 against 5.4 ms); `samples stored` in `ways=cost` is the old way, and is drawn without clouds: they draw the scene into a target of their own.

## Moving road fog (`air.js`, WebGPU only, a trial)
- Low fog that opens in front of a rider, curls in behind, and is pushed by cars and other skaters. Off unless `air=1` asks for it, then in any weather: George liked the effect but saw no use for it on the road (2026-12-30). It takes the place of the drifting wisps of `fx.js`; `LOW` to `FULL` would tie it to the weather's fog.
- A box of 128 x 12 x 128 cells (58 x 2.4 x 58 m) goes along with the player and follows the ground. Its cells are reused around the edges, so nothing is copied when it moves. Each picture runs compute shaders written in WGSL: the air carries itself and the fog, is pushed by up to 16 movers (everybody `entities` draws), then `ROUNDS` rounds of pressure, then light (shade from the fog above, headlights and tail lights at night).
- It is drawn as 26 curtains across the view that stand on the ground, each for the air up to the next one. So it needs no depth picture, and buildings and people cover it as they cover anything else.
- Fog runs off steep ground. Walls and buildings do not hold the air back. The speed blur is laid over it, so at high speed the fog near the camera turns into streaks.
- Not in the fallback: WebGL has no compute shaders.

## Clouds

- The clouds read the depth of a multisampled picture. WebGL hands on the first of the four depths in a pixel, which lies near its lower edge; WebGPU counts from the top, so there it is number `LOWEST` (`wgsl.js`). With the first one, a dashed line shows on the horizon.
- How a shader reads a texture (flipped, number of samples, filtered) is written into it. When a uniform gets a texture of another kind, for example because smooth edges were switched off, `check()` in `bridge.js` has the material written anew.
- A shader may write a second output (`out` at location 1), and a function may be handed a texture: it is then written once for each texture. 3D textures have no smaller sizes on WebGPU, so they are read at full size.
- Compare with clouds: `CLOUDS=1 node tools/gpu/shots.cjs <way> <out> map 4@4 "&src=play/weather/"` (street fog), `CLOUDS=broken` or `CLOUDS=sea` with a level, `r600` for riding. The clouds keep what they drew and count their pictures, so the tool holds back the whole cloud frame between pictures, never only `render`.
- Checked 2026-12-29 in a container: San Francisco's fog, Old San Marcos under broken clouds, above a sea of fog and riding. The fallback is equal or nearly so, WebGPU differs in single points along edges. The other kinds of clouds in `clouds/registry.js` were not compared.
