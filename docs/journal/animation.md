# Skater animation: research journal

Purpose: Current best version, full audit of what we have, every move we reasonably expect skaters to do in our game, and the roadmap to deliver the best animations possible. How to add an entry: [README.md](README.md).
Status: current
Last verified: 2026-12-23

The physics (`sim/rider.js`, `sim/tricks.js`) decides everything. The body (`render/rig.js`, `frames.js`, `moves.js`, `walk.js`, `human.js`, `ragdoll.js`, `entities.js`) only reads `body.s` and never writes to it, so replays and multiplayer stay bit-identical.

## Current best
| Where | Rig | What runs |
|---|---|---|
| Live | [classic](animation/classic.md) | 27 base riding poses (`POSES`), procedural `push`, springs, 17-joint IK, joint limits, Verlet ragdoll fall, 18 on-foot moves (4-frame walk/jog) |
| Beta | [frames](animation/frames.md) | `classic` + 57 extra poses (`FRAMES`, **84 total**), **21** monotone-Hermite tracks (`TRACKS`), 8-frame walk/jog + 4 extra wait/talk moves (`phone`, `stretch`, `point`, `laugh`). Falls back to `classic` past 45 m |
| Research only | [ref-study](animation/ref-study.md) | 272 frames of MediaPipe 3D pose landmarks + 7 annotated strips + 6 proposed pose adjustments ([`ANIMATION_REFERENCE.md`](../game/ANIMATION_REFERENCE.md)) |
| Playground | `site/v3/animations.html` | Side-by-side A/B studio (`classic` vs `frames`) over every pose, track, move, hold, diagnostic overlay and expected-move checklist |

**No device timing exists yet.** Node timings (48 near skaters, 2026-12-23): `0.7–0.9 ms/frame` for both `classic` and `frames`, `~1,870 triangles` each.

## How the project does animations (review)
1. **Stance-agnostic key poses (`rig.js`, `frames.js`).** Every pose is written once in `(along, up, toes)`. Goofy (`1`), regular (`-1`) and switch/fakie (`lead = -1`) mirror mathematically at the end of `poseGoal()`.
2. **Smooth pose blending & springs (`rig.js`).** Blends active poses via weighted sum (`add`/`over`) and monotone-Hermite spline tracks (`row`/`sample`/`lay`/`shift` — zero overshoot, rests on duplicate keys). Per-channel 2nd-order springs (`STIFF`/`DAMP`: feet 800/54, hips 200/26, chest 120/20, arms 100/17) absorb road bumps (`dip`), speed changes (`surge`), shoulder wind-up (`twist`), throw arm fling (`arm`), and lean (`lean`).
3. **Analytic 2-bone IK + feet locked to board (`rig.js`, `walk.js`).** `bend()` keeps exact bone lengths (`thigh 0.44`, `shin 0.44`, `spine 0.48`, `upper 0.29`, `fore 0.28`, `shoulder 0.19`, `hip 0.10`, `neck 0.20`). On the deck, `DECK = 0.115 m`, `ANKLE = 0.075 m`, front foot at `45°`, back foot pivots (`90°` heelside, `45→25°` toeside). On foot, `stepWalk()` plants feet in world space so they never slide on hills, turns, or bus steps.
4. **Anatomical limits (`human.js`).** `LIMIT` clamps elbows (`145°`), knees (`150°`), upper-arm/thigh roll, cross-body bounds, waist (`50°`), and neck (`78°`). `strain(j, stance)` reports any violation in degrees.
5. **Verlet ragdoll (`ragdoll.js`).** 3 phases on bail: fight (`0.42 s`, muscles pull toward `brace`), limp (`0.3 s` + curl, ground plane friction `5`), and get-up blend (`0.6 s` into `getUp` / `onHands -> getUp -> rising -> stopped`). Leashed within `0.7 m` of the sim body.
6. **Instanced rendering & LOD (`entities.js`).** Near skaters (`<= 45 m`, up to 96) draw articulated box limbs, board deck/grip/tails/4 wheels, hat, hoodie, pants, shadow, skid marks and wheel smoke/sparks. Far skaters (`> 45 m`, up to 320) use 11 boxes in one draw call, always running `classic` poses, updated every 2nd/3rd/6th frame. Secondary motion outside `rig.js`: board flip rotation (`FLIPS`), camera rush/FOV/orbit (`camera.js`), Waymo spinning lidar (`entities.js`), skid marks and charge sparks.

## Empirical findings & bugs spotted (2026-12-23 audit)
- **`heelGlove` exceeds `LIMIT.legAcross`:** `+8.4°` raw at `slide = 0.9, sh = 0` (`{}` with `sh: undefined`), and `+11.2°` raw / **`+11.7°`** through `entities.js` (`shownSlide`) at the playground clip's `slide = 1.15` — both over the `6°` held-pose guideline in `ANIMATION.md`.
- **`toeGlove` IK lift & waist limit:** authored `hipY = 0.46 m`, actual solved `hipY = 0.544 m` (`slide = -0.9`, lean `83.8°`, waist `-32.1°`) / `0.539 m` (`slide = -1.15`, lean `83.7°` raw / `82.7°` with `shownSlide`, and **waist pegs `-50.0°` against `LIMIT.waist`**).
- **`toeStand` waist twist:** `-43.4°`, only `6.6°` shy of `LIMIT.waist = 50°`.
- **`ollie` drag asymmetry gap:** even with `frames.js`, `drag` bends knees nearly symmetrically (`77.8°` front / `81.2°` back) vs footage `S17 f988` (`121.0°` front / `28.4°` back).
- **`ride` default knee flex is quite deep:** `67.7° / 63.9°` because `hipY = 0.91 m` puts only `0.72 m` between hip and ankle over `0.88 m` of leg (`BONE.thigh + BONE.shin`).
- **Unused sim fields in `rig.js`:** `burst`, `chargeLvl`, and `NEAR_MISS` drive sparks/score events but trigger **no** body animation reaction. (`wobble` *is* wired: hips sway at `15 rad/s`, arms wave at `13 rad/s`.)
- **Comment drift:** `entities.js` line 12 says *"the first 29 poses"*, but `Object.keys(POSES).length` is **27**.
- **Ragdoll ground plane only:** `stepFall()` collides against a single flat tangent plane (`g0, sx, sz`), so falls can clip into cars, curbs, walls, and poles. Board bail path is a fixed offset `[1.5, 0.1, 0.6]` rather than physics.
- **`pushStroke()` is procedural only:** intentionally tuned by hand, so it has no inspectable entry in `FRAMES`/`TRACKS` (sampled live in the playground).
- **No dynamic props or soft body:** no backpack/scarf/jacket/hood secondary spring, no board-foot magnetic grip during flips.

## Inventory of every animation we have today
- **27 base riding poses (`POSES` in `rig.js`):** `ride`, `tall`, `lean`, `crouch`, `tuck`, `coil`, `ready`, `rise`, `brakeT`, `heelStand`, `toeStand`, `heelSquat`, `toeSquat`, `heelLate`, `toeLate`, `heelHeld`, `toeHeld`, `heelGrab`, `toeGrab`, `heelGlove`, `toeGlove`, `air`, `manual`, `stopped`, `block`, `brace`, `getUp`.
- **57 beta key-frame poses (`FRAMES` in `frames.js`):**
  - *Rolling & carve (12):* `rollA`, `rollB`, `easy`, `soft`, `half`, `tuckIn`, `heelEdge`, `heelCarve`, `toeEdge`, `toeCarve`, `manualBack`, `manualNose`.
  - *Sliding transitions (6):* `heelTip`, `toeTip`, `heelHalf`, `toeHalf`, `heelDrop`, `toeDrop`.
  - *Air, landing, flips & grabs (27):* `popReady`, `pop`, `drag`, `level`, `open`, `meet`, `lift`, `float`, `spinTight`, `absorb`, `rebound`, `kickOut`, `heelOut`, `shoveOut`, `treOut`, `wrapOut`, `hang`, `wrapHang`, `catch`, `indy`, `indyOut`, `melon`, `melonOut`, `nose`, `noseOut`, `tail`, `tailOut`.
  - *Idle, blocking & recovery (12):* `stopBreath`, `stopLook`, `stopBack`, `stopShift`, `stopGloves`, `stopGlove`, `palmOut`, `palmIn`, `fingerA`, `fingerB`, `onHands`, `rising`.
- **21 key-frame tracks (`TRACKS` in `frames.js`):** `height`, `roll`, `heelCarve`, `toeCarve`, `manual`, `ollie`, `launch`, `land`, `flip1..flip5`, `grab10..grab13`, `still`, `palm`, `finger`, `getUp`.
- **1 procedural riding cycle:** `pushStroke` (`kick 0..1`, `kickF 0..1`, front/back/goofy/regular, follow-through hold).
- **29 on-foot shapes (`SHAPES` in `moves.js`, mirrored via `~name`)** & **18 on-foot moves (`MOVES`):** `walk` (4/8-frame stride), `jog` (4/8-frame stride), `stand`, `rest`, `shift`, `look`, `hip`, `scratch`, `wave`, `phone`*, `stretch`*, `point`*, `laugh`*, `talk` (randomizer), `tell`, `listen`, `sit`, `wait` (randomizer). (* = beta `more` pool only.)
- **4 board carry holds (`HOLDS`):** `arm`, `truck`, `beside`, `stood` (plus `step off / pick up / put down / step on` transitions in `walk.js`).
- **33 scored tricks (`TRICKS` in `sim/tricks.js`):** 5 flips, 4 grabs, 4 spins (`180/360/540/720`), 15 drift/slide tricks, 1 manual, 3 airs, 1 near miss.

## Expected skater moves: coverage matrix
| Category | Move | State | Notes / what to improve |
|---|---|---|---|
| **Rolling & pushing** | Cruise / relaxed ride | Live (`ride`), Beta (`rollA/B`) | Default knee flex is deep (`68°/64°`); tune cruise height vs `easy` |
| | Variable height (`tall` → `crouch` → `tuck`) | Live, Beta (`height`, `tuckIn`) | `tuckIn` routes hands around hips instead of through torso |
| | Push (light → hard + follow-through) | Live (`pushStroke`) | Tuned formula; consider adding optional **mongo push** style for NPC variety |
| | Push-to-ride / ride-to-push blend | Live | Smooth; test chaining multiple kicks in the playground |
| | Pumping (gentle hills / transitions) | **Missing** | Vertical unweight/press cycle tied to turn rate & slope curvature |
| | Carving (heelside & toeside) | Live, Beta (`heelCarve`, `toeCarve`) | Add deep rail-to-rail counter-rotation & subtle shoulder anticipation |
| | Speed wobble | Partial (`wobble` sway) | Add tense micro-crouch & ankle/knee tremor distinct from calm carve |
| **Braking & stopping** | Air brake (T-pose) | Live (`brakeT`) | Good readability; consider speed-scaled torso angle |
| | **Foot brake** (dragging back sole) | **Missing** | Essential SF downhill move! Needs pose, contact sparks/smoke, sim trigger |
| | Hard shutdown slide | Live (`heelGlove`/`toeGlove`) | Fix audited `heelGlove` `legT across` (`+8.4°` at `0.9` / `+11.7°` at `1.15`) & `toeGlove` IK lift / `-50°` waist clamp |
| | Step-off / run-out bail | Partial (`walk.js` step-off) | Needs high-speed **run-out** stumble before transitioning to `jog` |
| **Slides & drifts** | Stand-up heelside / toeside | Live, Beta (`Tip` entry) | Test deeper `toeStand` forward hinge (`45–65°`) + wide-wing fast variant (`S06`/`S15`) |
| | Squat heelside / toeside | Live, Beta (`Half` transition) | Check back-knee tuck readability from rear chase cam |
| | Squat grab (`heelGrab` / `toeGrab`) | Live | Add optional upright heroic `heelGrab` (`S20 f1117`: `~10°` lean, high arm) |
| | Glove-down (Coleman / toeside) | Live, Beta (`Drop` transition) | Add **double-glove / push-up slide** variation if holding steep lines |
| | Late / blown-out slide (`creep`) | Live (`heelLate`/`toeLate`) | Check snap recovery back into `coil` |
| | Caught spin (`hung` / `270 check`) | Live (`heelHeld`/`toeHeld`) | Add dedicated snap-back/counter-whip anticipation |
| | Slide 180 / 360 / Switchback / Pendulum | Live (blended) | Verify continuous twist wrap and no waist popping across `fakie` flip |
| | Balance-save hand dab (`dab`) | Live | Fast arm spring (`k=30`); verify hand meets road on steep slopes |
| | Post-slide hook-up compression | Live (`mem.load`) | Check rear-camera readability of the `~0.3 s` squat (`S15 f894–f909`) |
| **Air, ollies & flips** | Ollie (crouch → pop → drag → apex → land) | Beta (`ollie`, `land`) | **High priority:** make `drag` asymmetric (`S17`: front knee `~121°`, back `~28°`) |
| | Hill launch / big air | Beta (`launch`) | Distinct relaxed float vs snapped ollie |
| | Deep landing absorb & rebound | Beta (`land`) | Test deeper `absorb` lean (`55–70°`) for big drops (`S17 f1005`) |
| | Kickflip / Heelflip / Pop shove-it / 360 flip / Impossible | Beta (`flip1..5`) | Tune foot-clear arc so board never clips shins; inspect frame-by-frame |
| | **Boneless / No-comply** | **Missing** | Full 4-beat reference data already exists in `S18` (`~1.08 s` cycle) |
| | **Late flip / double flip** | **Missing** | Future stretch once core flip arcs shine |
| **Grabs** | Indy / Melon / Nosegrab / Tailgrab | Beta (`grab10..13`) | Held `Out` tweak poses are awesome; check board-edge hand contact |
| | **Stalefish / Mute / Japan / Method** | **Missing** | Easy data-only additions on top of `TRACKS.grab*` |
| | **Combo spin + grab** | Partial | `spinTight` lowers when grabbing; add styled tweak during 180/360 |
| **Spins & pivots** | 180 / 360 in air | Live + Beta (`spinTight`) | Add clear head-spotting lead ahead of chest |
| | **540 / 720 distinction** | Partial | `TRICKS` scores them; no tighter wrap or dramatic landing absorb yet |
| | **Kickturn / tic-tac / revert** | **Missing** | Low-speed tail lift & pivot for street/roam feel |
| **Manuals & street** | Manual / Nose manual | Beta (`manual`) | Test nose/tail balance extremes & drop-out recovery |
| | **Curb hop / curb drop / stair drop** | **Missing** | Terrain-driven knee preload & absorb without requiring a full ollie |
| | **Grinds / boardslides (curb, rail)** | **Missing** | Requires rail/curb physics before animations |
| | **Wallride / bank carve** | **Missing** | Future street-feature expansion |
| **Falls & recoveries** | Bail fight -> limp tumble -> get-up | Live, Beta (`getUp` track) | Add car/wall/curb collision so falls never clip; physics-driven board tumble |
| | **Crash roll / shoulder tuck** | **Missing** | Intentional skater tuck-and-roll bail on moderate slams |
| **On foot & bus loop** | Walk & jog (with slope & kerb steps) | Live, Beta (8-frame) | Check ankle/heel roll at fast jog & downhill walk |
| | **Throwdown** (running board drop) | **Missing** | Iconic transition from `jog` straight onto rolling board |
| | Idle waiting, phone, stretch, scratch, hip | Live / Beta (`wait`) | Good crowd personality; add **check-behind-shoulder** for traffic |
| | Talking, pointing, laughing, waving | Live / Beta (`talk`, `wave`) | Ready for group runs and lobbies |
| | Sitting on kerb | Live (`sit`) | Add **bus seat / standing handrail hold** for the ride back up |
| | Blocking car (palm / finger) | Live, Beta (`palm`, `finger`) | Verify head/chest turn toward oncoming car |
| **Polish & juice** | **Near-miss flinch** | **Missing** | `T.NEAR_MISS` fires with zero body reaction |
| | **Boost / release burst surge** | **Missing** | `p.burst > 0` fires sparks with zero body tuck/pump cue |
| | **Head spotting & traffic look-back** | Partial | Eyes stay forward; add brief look toward approaching cars or turn apex |
| | **Secondary cloth / backpack / hood** | **Missing** | 1–2 damped spring boxes per skater would add huge life at low cost |
| | **High-five / finish celebration** | **Missing** | Great for multiplayer group runs & hill-run finishes |
| | **Hand/glove ground spark & wear** | Partial | Wheel smoke/sparks exist; glove-down puck sparks would sell slides |

## Roadmap: delivering the best animations possible
Ordered by player impact per unit of complexity (keeping the zero-dependency pure-JS pose architecture and phone budget):
1. **Fix audited defects first (quick wins, data-only):** fix `heelGlove` `legT across` (`8.4°` -> `<= 4°`), check `toeGlove` hip height / lean (`0.544 m`, `83.9°`), update `entities.js` comment (`29` -> `27`).
2. **Apply reference study refinements in the playground (`frames` v2 variant):** asymmetric `ollie` drag (`S17`), deeper `toeStand` hinge & speed-scaled wide-wing arms (`S06`/`S15`), optional upright heroic `heelGrab` (`S20`), deeper `absorb` on hard landings (`S17 f1005`). Compare side-by-side with `frames` before switching beta default.
3. **Wire existing sim signals with zero physics change:** `NEAR_MISS` flinch, `p.burst > 0` surge tuck/pump, `chargeLvl` anticipation crouch, `spinV` head spotting, glove-down puck sparks.
4. **Add missing core downhill & street moves (data + small sim triggers):** foot brake, throwdown (jog-to-ride), high-speed run-out bail, kickturn/revert, boneless (`S18` reference ready), curb-drop knee absorb, extra grabs (`method`, `stalefish`, `mute`).
5. **Upgrade physics-animation fidelity:** multi-shape ragdoll collision (cars/curbs/walls), physics-driven loose board during bails, subtle backpack/hood/scarf secondary springs, board-to-foot proximity curves for flips.
6. **Phone & crowd performance:** measure `classic` vs `frames` on a real phone; consider LOD distance tuning (`45 m`) or `frames` for the player + nearest 8 skaters only if needed.
7. **Close the loop with `animations.html`:** every future pose tweak gets tested from rear chase cam (what the player actually sees), with `strain()`, CoM plumb line, ghost trails, and A/B comparison before touching beta.

## Open questions
- Should we promote `frames` (84 poses) from beta to live after reviewing it side-by-side with `classic` in `site/v3/animations.html`?
- Do you prefer keeping `toeStand` tight and upright (current) or pushing a deeper `45–65°` forward hinge with wide-wing arms at high speed?
- Which missing move matters most first: **foot brake**, **throwdown**, **near-miss / burst reactions**, or **boneless**?
- Should `heelGrab` keep the low compact squat, switch to the upright heroic raised-arm pose (`S20`), or mix both based on speed/hold time?
