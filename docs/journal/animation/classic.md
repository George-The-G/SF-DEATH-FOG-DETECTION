---
id: classic
name: Classic rig (27 poses)
where: On the live site now
date: 2026-12-23
status: keep
how: Uses 27 hand-tuned riding poses in rig.js blended by physics state and smoothed with per-channel springs. One pose stands for each jump, flip, grab and idle state, while pushing uses a tuned procedural formula.
good: Small, fast and predictable. Every pose mirrors cleanly between goofy, regular and switch. Foot placement and knee suspension are battle-tested in unit tests.
bad: One static pose carries an entire ollie, all five flips share the same foot lift, grabs cannot show off when held, standing still freezes, and getting up jumps straight from brace to one knee.
score: Node (48 near skaters, 2026-12-23): ~0.8 ms/frame, ~1,870 triangles each (no extra draw calls for the crowd). Device speed not measured.
looks: 2026-12-23: George asked for "more animations and frames. That way, there's more poses to interpolate between in general."
decision: Stays on the live site (and beyond 45 m LOD) until George approves the beta key-frame rig.
---

# Classic rig (27 poses)

**Question.** Can a small set of stance-agnostic key poses plus springs, IK feet and joint limits carry an entire downhill freeride game?

**Method.** 27 riding poses in `site/v3/game/render/rig.js` (`POSES`), written once in `(along, up, toes)` so goofy, regular and switch mirror automatically. 17 joints (`J`), 2-bone analytic IK (`bend`), 2nd-order per-channel springs (`STIFF`, `DAMP`), anatomical clamping in `human.js`, Verlet ragdoll falls in `ragdoll.js`, and 18 on-foot moves in `moves.js` / `walk.js` (4-frame walk/jog stride cycles).

**Measured** (Node, 2026-12-23; `rig.test.mjs`, `walk.test.mjs`, and headless audit):
- Riding poses: 27 (`POSES`). On-foot shapes: 29 defined, **18** active without `morePoses` (11 are `more`-only: `load`, `pushOff`, `jogLoad`, `jogDrive`, `phone`, `phoneFar`, `stretchUp`, `stretchOver`, `point`, `laughIn`, `laughBack`).
- 48 near skaters: ~0.8 ms/frame (up from 0.44 ms before the articulated body, 0.72 ms before joint limits); ~1,870 triangles each. Device speed not measured.
- Note on comment drift: `entities.js` line 12 says "first 29 poses", while `Object.keys(POSES).length` is 27.
- Empirical joint strain check (goofy, `sh: 0`, steady hold 60 ticks): `heelGlove` passes `legT across` by **+8.4°** raw at `slide = 0.9` (**+11.2°** raw / **+11.7°** via `shownSlide` at `slide = 1.15`; `{}` with `sh: undefined`). `toeGlove` at `slide = -1.15` pegs `waist` at **-50.0°**. `toeStand` waist twist is **-43.4°** (6.6° under `LIMIT.waist = 50°`).
- Empirical ollie check: `pop` (hipY 0.880 m, knees 76.9°/76.3°), `drag` (0.833 m, 86.0°/85.4°), `apex` (0.701 m, 108.0°/107.4°), `meet` (0.868 m, 79.3°/78.7°) — almost no vertical range or asymmetry.

**Reaction and decision.**
- Stays on the public site and serves as the baseline A side in the animations playground (`animations.html`), and as the far-LOD (> 45 m) pose set.
- All new pose refinements should compare against this baseline and `frames` side by side.

**Links.** `site/v3/game/render/rig.js`, `site/v3/game/render/human.js`, `site/v3/game/render/ragdoll.js`, `site/v3/game/render/moves.js`, `site/v3/game/render/walk.js`, `docs/game/ANIMATION.md`.
