# The WebGPU port (`site/v3/gpu/`)

Purpose: how the game draws with WebGPU, how to switch it on, how its pictures are checked.
Status: off for everyone; on only with `gpu=1` in the address. George decides when players get it.
Last verified: 2026-12-29

## Switch
| Address | Draws with |
|---|---|
| nothing | three.js 0.160's WebGL renderer, as always. Of this folder only `index.js` is loaded |
| `gpu=1` | three.js 0.187's WebGPU renderer; on a browser without WebGPU it falls back to WebGL 2 by itself |
| `gpu=webgl` | that fallback, on any browser |
| `gpu=1&pool=0` | WebGPU with one draw for each object, to see what sharing buffers saves |

Works on the map, on the street and on level pages. **Not drawn yet: the clouds and fog layers** (they come from `claude/project-thread-1nann6`). Not tried: buses, online play, the overworld, story and animation pages.

## How it works
- `map.js` puts an import map ahead of the page's own, so `three` means `gpu/three.js` (0.187 plus a few old names).
- **The GLSL in the game stays the only source.** `bridge.js` builds each material's shader as three 0.160 would (its text is in `chunks.js`), including what `onBeforeCompile` adds. `glsl.js` reads it, `wgsl.js` writes WGSL, `fallback.js` hands the GLSL to the fallback. A word the translator does not know is an error in the console and a magenta object, not a silent difference.
- `renderer.js` keeps what the game expects of a WebGLRenderer. Colours are written as sRGB by each material on the screen, as today. **Depth is -1 to 1 for every shader and camera**, as in WebGL; the bridge halves it as the last step of the vertex stage. A shader ported by hand has to do the same.
- `objects.js`: points are drawn as squares (WebGPU's are one pixel); more than 8 vertex buffers are interleaved (WebGPU allows no more).
- `pool.js` (WebGPU only): three's new renderer costs about three times as much page time for each separate object (three.js issue 30560). Things of one kind (same shape, paint and place) therefore share one buffer: the state is set once and each thing is one short call. Things that change all the time, see-through ones and those with their own order are drawn as before.

Page code for 60 pictures at 14th Ave 1647 m, 553 draws (container, no graphics card, so only the page's own code): today 145 to 153 ms, WebGPU 169, WebGPU without sharing 452, fallback 427.

## Checking the pictures
`node tools/gpu/shots.cjs today /tmp/a` and `... gpu /tmp/b` draw the same places of a level, a run or the map in a container; `tools/gpu/alike.py` compares them. The header of `shots.cjs` has the words. Look at the pictures as well: missing shoes on far skaters were within its limits.

## Timing on a phone
`index.html?beta=1&bench=ride&ways=1` draws 14th Ave 1647 m with today's renderer, WebGPU and the fallback, there and back again, clouds left out in all three, and shows one table. `&at=`, `&runs=` choose another place, `&track=old-san-marcos&route=<route>` a level. See [perf/README.md](../perf/README.md). Container times say nothing about a phone.

`&ways=cost` instead shows where the time goes: the same place in rows of 24 pictures with one thing changed at a time (fewer pixels, a picture of a few dots, no smooth edges, one triangle a draw, a part left out), first with WebGPU, then with today's renderer. A row cannot be faster than the page's own code, which is listed beside it. The chip's own clock is added where the browser has one.

First run on George's iPhone 17 Pro Max, 2026-12-29 (ms a picture / in a row / page code): today 9.25 / 5.01 / 2.97, WebGPU 9.38 / 4.95 / 3.04, fallback 10.57 / 6.12 / 4.78. The port alone gains nothing there.

Second run (`ways=cost`, same day, WebGPU, ms in a row): as it is 5.4, half the pixels 4.9, a picture of a few dots 3.8, one triangle a draw 2.15, **without buildings 2.2**, without plants 5.0, every other part 5.1 to 5.3. Today's renderer: 5.2, without buildings 2.0. So the time goes to the corners of the buildings, with either renderer; the number of draws and the pixels matter little.

`&ways=corners` times the buildings as they are now against the way before (`&corners=old`), with both renderers, there and back again.

## Fewer corners for the buildings (`city/laser.js`, both renderers)
- Every shape shares its corners through an index (`shared`), so each is worked out once and not once a triangle.
- A box brings two walls and its roof, 12 corners instead of 30. Nobody sees more than two walls of a box, so `TURN` in the vertex shader turns each to the side the camera is on. A new material for these shapes must call `turned()` as `together()` and `turning` do, or half of the walls are missing. Such a wall is marked by `normal.y = -.6`.
- 14th Ave 1647 m at 440x796 pixel ratio 3: 3.81 to 1.72 million corners. Pictures of the buildings alone are equal to the last bit.

## Made for WebGPU
- Targets marked `once` (`aaRT` in `app.js`) do not store their 4 samples of colour and depth after a picture: 32 bytes a pixel that nobody reads. three.js stores them by default. Never mark a target that is drawn into twice without clearing, or whose depth is read. On the phone it saved nothing in a row (5.44 against 5.4 ms); `samples stored` in `ways=cost` is the old way.
