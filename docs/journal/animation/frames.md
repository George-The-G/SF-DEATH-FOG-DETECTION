---
id: frames
name: Key-frame rig (84 poses)
where: On beta now
date: 2026-12-23
status: waiting
how: Adds 57 more riding poses in frames.js strung into 21 monotone-Hermite tracks (no overshoot), plus 11 extra on-foot poses (8-frame walk/jog, phone, stretch, point, laugh). Falls back to classic beyond 45 m.
good: Jumps, carves, landings, all five flips, all four grabs, standing idle, blocking gestures and getting up each get distinct multi-beat silhouettes. Zero change without morePoses, bit for bit.
bad: Ollie drag still lifts both knees nearly symmetrically (77.8 vs 81.2 deg) compared to footage (121 vs 28 deg). Inherits classic's heelGlove legT across strain (+8.4 deg at slide 0.9 / +11.7 deg with shownSlide at 1.15). Foot brake, boneless, pump and burst reactions are still missing.
score: Node (48 near skaters, 2026-12-23): 0.7 to 0.9 ms/frame (same as classic). All 76 non-Three animation tests pass. Device speed not measured.
looks: 2026-12-25: George did not really like the results at first, then: "just bring in the new animations since we have them. Idk how much better they actually are but hopefully won't hurt."
decision: On beta (?beta=1; off with &feat=-poses) since George asked for it on 2026-12-25. The normal page keeps classic until he approves more.
---

# Key-frame rig (84 poses)

**Question.** Can monotone-Hermite key-frame tracks over 57 extra poses give every trick, carve, landing, idle and walk cycle distinct readable motion without hurting crowd frame time?

**Method.** `site/v3/game/render/frames.js` defines 57 additional riding poses (`FRAMES`, 84 total with `POSES`) and 21 `TRACKS` interpolated by `row()` in `rig.js` using Fritsch-Carlson-style monotone Hermite tangents (passes through every pose without stopping, never overshoots, rests when two adjacent poses match). `moves.js` adds `more` sequences for `walk`, `jog` (8 frames over 2 steps instead of 4), `talk` (adds `point`, `laugh`) and `wait` (adds `phone`, `stretch`). Enabled via `createRig(true)` / `createEntities({ morePoses: true })` (`?beta=1`, disable with `&feat=-poses`, or `?poses=1` in `game.html`).

**Measured** (Node, 2026-12-23; `frames.test.mjs`, `rig.test.mjs`, `walk.test.mjs`, and headless audit):
- Riding poses: 27 base + 57 extra = **84**. Tracks: **21**.
- Bit-for-bit fallback verified: `createRig(false)` matches `v3-dev` `f0f893c` joint averages (`[3.60749, 12.92447, 2.44994]`).
- 2026-12-25: in heelside turns (left for regular, right for goofy) the torso tipped out of the turn at every height, 5 to 23 degrees above a tuck. George: "Left turn left lean. Right turn right lean." Now 9 to 15 degrees into the turn from standing tall to leaning, more in a crouch, and in a tuck it reaches forward into the turn. The body also no longer starts a turn with a short lean the other way (the head moved up to 18 cm out). Only in this rig: `classic`, on the normal page, keeps the fault, because George wants animation work on beta until it is ready.
- Ollie track vs classic: `pop` hipY `0.990 m` (60.4°/56.1°) -> `drag` `0.880 m` (77.8°/81.2°) -> `apex` `0.690 m` (105.1°/110.2°) -> `meet` `0.985 m` (47.8°/41.9°). Clear improvement in vertical arc, though still symmetric at drag compared to `S17 f988` (`121.0°/28.4°`).
- Inherits `heelGlove` (`legT across: +8.4°` at `slide = 0.9` / `+11.2°` raw / `+11.7°` with `shownSlide` at `1.15`) and `toeGlove` IK lift (`hipY: 0.544 m` at `-0.9` / `0.539 m`, `waist: -50.0°` at `-1.15`) from `POSES`.
- 48 near skaters in Node: 0.7 to 0.9 ms/frame (identical to `classic`). Device speed not measured.

**Reaction and decision.**
- 2026-12-25: brought in on beta at George's request (his words above). Compare with `classic` in `site/v3/animations.html`.
- The normal page stays on `classic` until he approves more.

**Links.** `site/v3/game/render/frames.js`, `docs/game/img/key-frames.jpg`, `tests_js/game/frames.test.mjs`, `docs/game/ANIMATION.md`.
