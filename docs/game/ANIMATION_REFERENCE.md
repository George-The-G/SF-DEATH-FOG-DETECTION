# Skater Animation Reference: Downhill Freeride & Urban Keyframe Study

Purpose: frame-by-frame keyframe analysis, annotated reference strips, and 3D pose estimation data for animating the skater in `site/v3/game/render/`.
Status: current
Last verified: 2026-12-23
Related: [`ANIMATION.md`](ANIMATION.md) (current rig architecture & George's riding rules)

> **Usage rule (from [`ANIMATION.md`](ANIMATION.md)):** Study is for body mechanics, timing, and pose silhouettes only. No likeness or rider name is used inside the game itself.

---

## 1. Source Video & Capture Specs

| Field | Value |
|---|---|
| Reference URL | <https://www.youtube.com/watch?v=vJAV6Cbco8I> |
| Title / Channel | *Byron Essert Celebrates Spring* (`thesewheels`) |
| Resolution & Frame Rate | 1280 × 720, **23.976 fps** (1,525 frames, 63.605 s) |
| Pose Estimation Model | MediaPipe Pose Landmarker Heavy (`pose_landmarker_heavy_fp16`, `IMAGE` mode per frame) |
| Exported Pose Data | [`ref/skater_ref_poses.json`](ref/skater_ref_poses.json) (382 KB, 272 frames, 3D `world_landmarks` + angles)<br>[`ref/skater_ref_angles.csv`](ref/skater_ref_angles.csv) (26 KB, flat angle table for spreadsheets) |
| Reference Image Strips | [`img/ref/`](img/ref/) (7 JPEG strips, ~1.04 MB total, max 193 KB) |

---

## 2. Coordinate Systems & Stance Mapping (Read First!)

Every shot in the footage was visually inspected via zoomed shoe/hip crops so left/right labels are verified:

- **Mixed stances appear in the edit!** Both regular (left foot forward) and goofy/switch (right foot forward) shots occur — check the shot catalog below before interpreting raw `L`/`R` indices.
- **Game rig convention ([`site/v3/game/render/rig.js`](../../site/v3/game/render/rig.js)):** Poses are written **once**, stance-agnostic, as `(along, up, toes)`:
  - `along`: forward direction of travel
  - `up`: vertical above the road (`DECK = 0.115 m`)
  - `toes`: direction the chest faces in a neutral stance
  - `stance`: `1` goofy (right foot forward, game default), `-1` regular (left foot forward)
  - Never write a mirrored pose for goofy vs regular; map reference **front/back** and **toeside/heelside** to `l`/`t` (leading/trailing limbs).
- **Pose JSON convention ([`ref/skater_ref_poses.json`](ref/skater_ref_poses.json)):**
  - `wl3d`: MediaPipe `pose_world_landmarks`, metric meters centered at hip midpoint (`+X` right, `+Y` **down**, `+Z` into camera).
  - `angles`: anatomical flexion degrees (`0°` = straight leg/arm or upright torso; larger = more bent/leaned).
  - `vis_mean` / `vis_min`: landmark visibility confidence (0–1).
- **Overlay color key in `img/ref/`:** **GREEN** = MediaPipe `left` limbs, **ORANGE** = MediaPipe `right` limbs, **CYAN** = torso box.

> [!WARNING]
> **Known MediaPipe L/R swaps & occlusion caveats (empirically checked on overlays):**
> - **S12b (`f660–f686`, toeside front-3/4):** Arms are labeled correctly (right arm reaching forward), but MediaPipe swaps the lower-leg labels (front foot drawn green instead of orange). Trust the visual image for front/back leg assignment.
> - **S15 (`f789–f876`, toeside rear-3/4):** Back of helmet/hips face camera, right foot is on nose (`goofy`/switch toeside). MediaPipe locks cleanly onto both feet and shoulders in `f789–f876`, but `f765` has low leg visibility (`0.48`) and `f894` (transition spin) swaps arms across the chest.
> - **S09 (`f518–f528`, glove-down rear-3/4):** Great right-arm plant + torso + right-leg lock; left leg/arm are heavily occluded behind the torso.
> - **S11 (`f566`, hairpin squat rear):** Arms are nailed cleanly; legs sit in deep shadow (`vis = 0.62`). Prefer `f580` (`vis = 0.87`) for leg angle numbers.
> - **S18 (`f1018`, boneless approach):** Low confidence (`0.42`) due to motion blur; use `f1025–f1043` for bone angles.
> - **S20 (`f1117–f1131`, front-view squat grab):** Great silhouette & raised-arm elevation; note that the back knee drops straight toward camera so perspective slightly foreshortens the back thigh.

---

## 3. Complete Video Shot Catalog

| Shot | Frames | Time (s) | Dur (s) | Speed | Observed Lead | Maneuver & Camera Angle | Pose Export |
|---|---:|---:|---:|---|---|---|:-:|
| `S00` | 0–11 | 0.00–0.46 | 0.50 | — | — | Intro fade | — |
| `S01` | 12–138 | 0.50–5.76 | 5.26 | Slow-mo | Regular (L) | **Heelside squat slide** close-up of feet & back-knee drop | Image strip only |
| `S02` | 139–207 | 5.80–8.63 | 2.83 | Real-time | Regular (L) | Rear-wide bend/squat behind foreground foliage | — |
| `S03` | 208–283 | 8.68–11.80 | 3.12 | Real-time | — | Partial tree peek, crouched setup | — |
| `S04` | 284–308 | 11.85–12.85 | 1.00 | Real-time | — | Fast motion-blurred pass-by | — |
| `S05` | 309–367 | 12.89–15.31 | 2.42 | Real-time | — | Distant bend carve & pre-drift setup | 8/18 (`vis=0.80`) |
| `S06` | 368–453 | 15.35–18.89 | 3.54 | Slow-mo | Regular (L) | **Heelside stand-up slide**, front-3/4 full body | **43/43** (`vis=0.81`) |
| `S07` | 454–485 | 18.94–20.23 | 1.29 | Real-time | — | Tight rear follow entering glove-down | — |
| `S08` | 486–507 | 20.27–21.15 | 0.88 | Real-time | Goofy/Sw (R) | Close-up feet & inside glove plant during toeside slide | Visual ref |
| `S09` | 508–538 | 21.19–22.44 | 1.25 | Real-time | Goofy/Sw (R) | **Toeside glove-down slide**, rear-3/4 | 12/14 (`vis=0.58`) |
| `S10` | 539–558 | 22.48–23.27 | 0.79 | Real-time | — | Low static road-level pass-by (glove down) | — |
| `S11` | 559–588 | 23.31–24.52 | 1.21 | Real-time | — | **Heelside squat hairpin slide**, rear follow (arms high) | 10/14 (`vis=0.70`) |
| `S12a` | 589–638 | 24.57–26.61 | 2.04 | Real-time | Goofy/Sw (R) | **Crouch → glove-down entry**, side tracking | **25/25** (`vis=0.78`) |
| `S12b` | 639–688 | 26.65–28.70 | 2.05 | Slow-mo | Goofy/Sw (R) | **Toeside stand-up slide**, front-3/4 (heel lift clear) | **23/25** (`vis=0.84`) |
| `S13` | 689–733 | 28.74–30.57 | 1.83 | Real-time | — | Distant foliage tracking shot | — |
| `S14` | 734–754 | 30.61–31.45 | 0.84 | Real-time | — | Quick transition cut | — |
| `S15` | 755–912 | 31.49–38.04 | 6.55 | Slow-mo | Goofy/Sw (R) | **Toeside stand-up check → exit**, sunlit rear-3/4 w/ shadow | **53/53** (`vis=0.82`) |
| `S16` | 913–974 | 38.08–40.62 | 2.54 | Real-time | Regular (L) | Sidewalk carve / setup for driveway hits | — |
| `S17` | 975–1011 | 40.67–42.17 | 1.50 | Real-time | Regular (L) | **Driveway bank ollie**, clean full-body side view | **37/37** (`vis=0.87`) |
| `S18` | 1012–1050 | 42.21–43.79 | 1.58 | Real-time | Regular (L) | **Boneless foot-plant grab air** off driveway bank | **36/39** (`vis=0.65`) |
| `S19` | 1051–1086 | 43.84–45.30 | 1.46 | Real-time | — | Sunset silhouette standing w/ board | — |
| `S20` | 1087–1524 | 45.34–63.56 | 18.22 | Slow-mo | Regular (L) | **Heelside squat rail-grab slide**, front view (clean `f1087–1135`) | **25/25** (`vis=0.74`) |

---

## 4. Keyframe-by-Keyframe Analysis

### 4.1 Heelside Squat Footwork & Back-Knee Drop (`S01`, Slow-Mo)

![Heelside squat footwork close-up](img/ref/01_heelside_squat_footwork.jpg)

- **Key animation takeaway:** This close-up solves the classic "stinkbug" error in low heelside squats. The back knee **never** flares outward behind the tail.
- **Front foot (left, over front bolts):** Planted completely flat, angled ~45–55° toward the nose/travel edge, ankle deeply dorsiflexed so the shin leans over the toe edge.
- **Back foot (right, tail-side):** Rotated toward ~75–85° across the deck early (`f15`), then rolls subtly forward onto the ball/inside edge (`f95–f135`) as the **back knee folds straight down and inward behind the front ankle**.
- **Progression (`f15 → f135`):** By `f135`, the trailing shin is **nearly parallel to the grip tape**, tucked snugly next to the leading calf with ~5–8 cm clearance above the deck.
- **Board contact:** All four wheels remain flush on the asphalt throughout — body lean is absorbed entirely by ankle/knee/hip geometry.

---

### 4.2 Heelside Stand-Up Slide (`S06`, Slow-Mo Front-3/4)

![Heelside stand-up slide pose sequence](img/ref/02_heelside_standup_pose.jpg)

| Phase | Frame | Time | fKnee | bKnee | fHip | bHip | fElb | bElb | fSh | bSh | Torso Lean | Twist | Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Open / lean | `372` | 15.52 s | 32.6° | 45.6° | 40.4° | 34.3° | 4.6° | 54.4° | 92.0° | 81.2° | 18.6° | +11.0° | Tall lean into hill, wide wings |
| Hold 1 | `392` | 16.35 s | 33.2° | 51.2° | 46.4° | 37.6° | 7.5° | 55.5° | 87.1° | 93.3° | 22.1° | +12.3° | Slight hip drop, front arm locked straight |
| Peak drift | `412` | 17.18 s | 34.4° | 49.2° | 48.2° | 34.6° | 7.7° | 43.7° | 84.2° | 92.9° | 20.7° | +11.5° | Rock-steady hold; back elbow softens |
| Begin exit | `442` | 18.43 s | 36.5° | 45.5° | 41.0° | 38.2° | 6.3° | 42.5° | 82.6° | 103.0° | 21.5° | +12.9° | Trailing arm rises slightly to pull board in |

- **Silhouette:** Tall, confident diagonal leaning back into the slope (~20° from vertical), chest mostly square to the camera/down-hill line, **hips tucked behind the heels** so the straight-ish legs act like a single strut resisting sideways urethane drag.
- **Arm arc:** Unlike a low-speed check where elbows stay pinned near the ribs, a fast stand-up opens both arms to **shoulder-height wings (`83–103°` elevation)**: leading arm almost fully extended (`5–8°` elbow bend) pointing along travel; trailing arm softly bent (`43–56°`) and held slightly higher on exit.
- **Gaze:** Head stays remarkably still, eyes locked straight down-road across all 86 frames.
- **Subtle secondary motion:** Hip height drifts down only `7 cm` (`0.577 m → 0.506 m`) over the entire hold — tiny springy adjustments, zero jitter.

---

### 4.3 Toeside Stand-Up Slide — Front-3/4 (`S12b`, Slow-Mo)

![Toeside stand-up front-3/4 pose sequence](img/ref/03_toeside_standup_front_pose.jpg)

- *Visual note:* `f648` is mid-transition blur right after the cut; `f660–f686` are crisp holds. MediaPipe swaps L/R lower legs here, so the table uses **visually verified Front/Back** labels (refer to green/orange overlay carefully).
- **Back foot pivot:** Classic textbook toeside — **back heel lifted high off the deck (near-vertical ankle on the ball of the foot)** while the **front foot remains flat** over the front bolts.
- **Back knee:** Tucked down and **forward toward the front knee** (almost kissing behind the front calf as the lean deepens in `f672–f686`).
- **Torso fold:** Progressively folds forward and down over the board: `40.7°` (`f660`) → `49.3°` (`f672`) → `53.5°` (`f686`).
- **Asymmetric arms:** Leading/downhill arm drives straight out and forward (`~25–28°` elbow flex in `f660–f672`, `97–105°` elevation) like a rudder aiming the nose; trailing/uphill arm lifts behind/up (`109°` elevation) to balance the hip hinge.

---

### 4.4 Toeside Stand-Up Check & Exit — Chase Camera View (`S15`, Sunlit Slow-Mo)

![Toeside stand-up rear-3/4 chase camera sequence](img/ref/04_toeside_standup_rear_pose.jpg)

This is the **highest-value shot for the game's chase camera** — crisp sunlit rear-3/4 angle with cast shadow clearly reading board-to-body spacing!

| Phase | Frame | Time | Visually Verified Notes | Torso Lean | Back Heel Lift | Hip Height | Vis |
|---|---:|---:|---|---:|---:|---:|---:|
| Load / open | `765` | 31.91 s | Opening shoulders toward nose; low leg vis | 49.0° | +0.060 m | 0.502 m | 0.48 |
| Peak check | `789` | 32.91 s | Deep forward hinge, back heel way up, trailing arm high | **70.1°** | **+0.075 m** | 0.554 m | 0.85 |
| Hold 1 | `813` | 33.91 s | Locked silhouette; downhill arm straight toward curb/apex | **74.0°** | **+0.082 m** | 0.572 m | 0.71 |
| Hold 2 | `837` | 34.91 s | Subtle knee sink; hips remain stacked over front heel | **73.3°** | +0.060 m | 0.583 m | 0.78 |
| Re-center | `876` | 36.54 s | Deepest fold as board begins hooking up; heel drops | **82.9°** | +0.044 m | 0.565 m | 0.97 |
| Drop low exit | `909` | 37.91 s | Post-hookup compression squat absorbing snap back | **23.1°** | −0.018 m | **0.307 m** | 0.75 |

- **Why this looks so good from behind:** The **extreme diagonal line** from the raised trailing hand straight through the torso down to the reaching downhill hand reads instantaneously even at small screen sizes in a third-person chase camera!
- **Hook-up recovery (`f876 → f909`):** Notice the two-beat exit — torso briefly drops nearly flat (`83°`) as the wheels bite, then the **hips plunge 26 cm straight down** (`0.565 → 0.307 m`) with torso springing upright (`23°`) and arms pulling forward/level (`92° / 89°` elev) to absorb the whip before rising to ride.
- **Heel lift:** `+0.06` to `+0.082 m` measured directly in MediaPipe world Y (matching the dramatic visual angle in `f813`).

---

### 4.5 Crouch-to-Glove-Down Entry (`S12a`) & Rear Glove / Hairpin Squat (`S09`, `S11`)

![Crouch to glove-down entry and rear squat references](img/ref/05_crouch_glovedown_squat_pose.jpg)

#### Toeside Glove-Down Entry Beat Sheet (`S12a`, Side View)

| Beat | Frame | Time | fKnee | bKnee | Torso Lean | Hip Height | Action |
|---|---:|---:|---:|---:|---:|---:|---|
| 1. Cruise crouch | `594` | 24.77 s | 63.7° | 23.6° | 50.9° | 0.742 m | Hands low & relaxed near knees, weight slightly forward |
| 2. Compress | `614` | 25.61 s | 84.2° | 84.0° | 49.1° | 0.581 m | Both knees bend together; inside hand shifts forward |
| 3. Drop hand | `626` | 26.11 s | 113.2° | 124.2° | 38.5° | **0.225 m** | Hips drop 0.36 m over 0.5 s; inside shoulder opens down |
| 4. Plant reach | `636` | 26.53 s | 124.8° | 119.6° | 38.5° | **0.206 m** | Back heel rises, inside arm vertical toward asphalt |

#### Rear Glove-Down Hold (`S09`) & Rear Hairpin Squat (`S11`)

- **`S09` (`f518–f528`, toeside glove-down rear):** Inside arm acts as a rigid tripod strut (**only `16.5–17.1°` elbow flex!**) directly inside the curve apex, torso pitched `54–67°`, back foot up on toes.
- **`S11` (`f566–f580`, heelside hairpin squat rear):** A great **expressive high-arms squat variant** — during a high-G hairpin squat, both arms sweep up above shoulder height (`102–127°` elevation) while hips stay tucked low (`0.23–0.36 m`) before returning out to wide side balance on exit (`f580`).

---

### 4.6 Driveway Bank Ollie (`S17`, Full Side Cycle — 24 fps)

![Driveway bank ollie sequence](img/ref/06_ollie_sequence_pose.jpg)

Total cycle: **~30 frames / 1.25 s** (launch `f981` → touchdown `f997` = 16 frames / 0.67 s air time).

| Phase | Frame | Δt (s) | fKnee (L) | bKnee (R) | fHip (L) | bHip (R) | Torso Lean | Hip Height | Key Pose Cue |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Pre-load | `976` | 0.00 | 75.4° | 74.4° | 105.3° | 88.3° | 53.2° | 0.592 m | Symmetric deep crouch, hands low near rails |
| Unweight / snap | `981` | 0.21 | 46.0° | 68.7° | 62.2° | 55.8° | 23.9° | 0.609 m | Chest snaps upright (`-29°`); arms begin rise |
| Tail pop | `985` | 0.38 | **92.0°** | **29.7°** | 83.5° | 27.7° | 21.0° | **0.849 m** | Back leg drives nearly straight; front knee snaps up |
| Front drag | `988` | 0.50 | **121.0°** | **28.4°** | 95.7° | 19.4° | 15.7° | 0.825 m | **Peak asymmetry** — front knee tucked tight while back trails! |
| Apex tuck | `991` | 0.63 | 91.2° | 79.7° | 104.1° | 77.6° | 32.5° | 0.672 m | Back leg catches up & levels board in air |
| Extend | `994` | 0.75 | 46.9° | 97.5° | 101.4° | 106.7° | 52.8° | 0.597 m | Front foot reaches down slope ahead of landing |
| Touchdown | `997` | 0.88 | 37.5° | 70.2° | 98.0° | 88.4° | 60.0° | 0.722 m | Nearly straight front leg meets pitched driveway |
| Deep absorb | `1005` | 1.21 | 71.3° | **132.3°** | 135.2° | 134.7° | **70.4°** | **0.364 m** | Massive shock-absorb squat; arms drop forward |

- **Timing takeaway for animators:** Snapping from `pre-load` → `peak asymmetry` takes `~0.50 s`, while `front drag → apex tuck` happens in only **3 frames (`0.13 s`)**! Keep the transition snappy into the apex and linger briefly on the level tuck before extending down.

---

### 4.7 Boneless Foot-Plant Grab Air (`S18`) & Heelside Squat Grab Slide (`S20`)

![Boneless foot-plant grab air and SF hill heelside squat grab slide](img/ref/07_boneless_and_squat_grab_pose.jpg)

#### Boneless Grab Air (`S18`, Not Yet in Game Rig)

| Phase | Frame | Time | Action & Key Silhouette |
|---|---:|---:|---|
| 1. Reach rail | `1018` | 42.46 s | Deep forward fold, inside/back hand reaches down to grip deck rail |
| 2. Plant off-foot | `1025` | 42.75 s | Trailing/front foot steps off onto driveway bank lip (`L/R` crouch compressed `hipH = 0.36 m`) |
| 3. Vault air | `1033` | 43.09 s | Explosive jump holding deck vertically against thigh; trailing leg tucks sharp under hips (`bHip = 128.8°`), non-grab arm lifts behind (`133.8°`) |
| 4. Re-mount & land | `1043` | 43.50 s | Both feet back over bolts, wide counter-balance arms, bent-knee absorb |

#### Heelside Squat Grab Slide (`S20`, Front View — Iconic Silhouette)

| Phase | Frame | Time | fKnee (L) | bKnee (R) | fSh (L) | bSh (R) | Torso Lean | Hip Height |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Squat entry | `1091` | 45.50 s | 106.2° | 127.6° | 30.8° | 26.3° | 41.1° | 0.387 m |
| Fold back knee | `1103` | 46.00 s | 77.5° | 106.3° | 76.6° | 14.5° | 25.0° | 0.259 m |
| Rail grab hold | `1117` | 46.59 s | 114.8° | **131.1°** | **136.7°** | 10.6° | **5.2°** | 0.338 m |
| Sustained hold | `1131` | 47.17 s | 115.6° | 80.9° | **134.9°** | 25.5° | **7.6°** | 0.367 m |

- **Signature silhouette (`f1117`):** Torso almost **perfectly upright (`5–8°` lean)** directly over the front calf, **back knee folded down & tucked tightly behind/inside**, **back hand resting/bracing near the center rail behind the front heel**, and **front arm raised nearly straight overhead (`135–137°`)**! Looks heroic from front AND 3/4 angles.

---

## 5. Comparison: Real Footage vs. Current `rig.js` Poses

Current `rig.js` values measured directly in Node (`stance: -1`, settled 60 ticks @ 60 Hz; all zero `human.js` strain):

| Maneuver | Source | Front Knee | Back Knee | Front Elbow | Back Elbow | Front Sh Elev | Back Sh Elev | Torso Lean | Hip Height |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Heelside stand-up** | `rig.js` `heelStand` | 78.4° | 73.9° | 81.8° | 93.1° | 46.2° | 47.2° | 21.5° | 0.850 m* |
| | Footage `S06 f412` | **34.4°** | **49.2°** | **7.7°** | **43.7°** | **84.2°** | **92.9°** | 20.7° | 0.532 m* |
| **Toeside stand-up** | `rig.js` `toeStand` | 79.9° | 87.8° | 112.8° | 115.9° | 27.1° | 40.9° | 25.5° | 0.870 m* |
| | Footage `S15 f813` | ~50° | ~84° | ~8–23° | ~43° | ~113–130° | ~79–83° | **74.0°** | 0.572 m* |
| **Heelside squat grab** | `rig.js` `heelGrab` | 123.3° | 140.2° | 54.5° | 11.5° | 80.4° | 40.7° | 53.2° | 0.410 m* |
| | Footage `S20 f1117` | 114.8° | 131.1° | 48.3° | 12.4° | **136.7°** | 10.6° | **5.2°** | 0.338 m* |
| **Ollie pop/drag** | `rig.js` `airPop` | 79.7° | 79.0° | 96.5° | 95.8° | 51.4° | 62.8° | 26.9° | 0.866 m* |
| | Footage `S17 f988` | **121.0°** | **28.4°** | **10.0°** | **72.9°** | 85.6° | 37.5° | 15.7° | 0.825 m* |
| **Ollie apex tuck** | `rig.js` `airTop` | 114.2° | 113.5° | 89.6° | 92.3° | 45.5° | 51.4° | 29.0° | 0.660 m* |
| | Footage `S17 f991` | 91.2° | 79.7° | 7.5° | 25.2° | 78.0° | 32.7° | 32.5° | 0.672 m* |
| **Ollie deep absorb** | `rig.js` `airLand` | 67.1° | 66.5° | 95.4° | 95.8° | 46.5° | 63.7° | 26.8° | 0.925 m* |
| | Footage `S17 f1005` | 71.3° | **132.3°** | 8.2° | 92.3° | 83.5° | 69.2° | **70.4°** | **0.364 m*** |

*\*Note on Hip Height:* `rig.js` reports `HIPS.y` above wheel contact (`DECK = 0.115 m` + ankle `0.075 m`). MediaPipe reports `hip_midpoint` above the lowest foot landmark (no deck offset, and scaled to real rider height ~1.75 m vs rig bone sum `0.88 m`). Compare **relative changes** (e.g. `S17` drops 48% on landing absorb, `S15` drops 46% on slide hook-up) rather than raw meter offsets.

---

## 6. Actionable Recommendations for the Animator & Game Rig

All adjustments stay compatible with [`human.js`](../../site/v3/game/render/human.js) `LIMIT` constraints and George's balance principles in [`ANIMATION.md`](ANIMATION.md):

1. **Separate `ollie` pop/drag asymmetry (`S17 f985–f988`):**
   - Current `rig.js` lifts both knees symmetrically (`79°/79°`). Add distinct **pop** (`fKnee ≈ 90°`, `bKnee ≈ 30°`) → **front-foot drag** (`fKnee ≈ 120°`, `bKnee ≈ 28°`) → **apex tuck** → **deep landing absorb** (`lean ≈ 55–70°`, `hip drop ~0.25 m` with quick spring rebound). *(Note: if the `frames.js` key-frame track system from the beta pose branch lands, these map cleanly onto `TRACKS.ollie` and `TRACKS.land`!)*
2. **Add expressive wide-wing option to fast stand-up slides (`S06`, `S15`):**
   - Keep low-speed/calm checks tight near the ribs (per George's riding notes). Blend toward wider, straighter wings (`85–100°` shoulder elev, `10–45°` elbow flex) as speed or slide angle (`wide`) rises — it massively boosts rear chase-camera readability!
3. **Deepen the toeside check forward hinge & back-heel lift (`S12b`, `S15`):**
   - Current `toeStand` leans only `25.5°` with subtle heel lift (`0.09`). Pushing deep toeside checks toward **`45–65°` forward hinge** with a clearer **back-heel lift (`0.13–0.16`)** and asymmetric diagonal arms matches real downhill freeride biomechanics immediately.
4. **Upright heroic variant for `heelGrab` (`S20 f1117`):**
   - Try an optional upright torso (`~8–15°` lean) with the free front arm raised **high above the shoulder (`125–137°`)** and the back shin tucked parallel to the deck (`S01 f135`). Keep it behind a grab/style variation so low-tuck squats stay distinct.
5. **Post-slide hook-up compression (`S15 f894–f909`):**
   - Real riders drop straight into a brief `~0.3 s` squat immediately after a toeside check hooks up. `rig.js` already triggers `mem.load = 0.8` when leaving `STATE.SLIDE` — check visually from behind that the drop reads cleanly and the arms float level forward for balance.
6. **Optional future trick: Boneless (`S18`):**
   - If street/bank tricks expand beyond ollies and flips, `S18` (`f1018–f1043`) provides full 4-beat pose data + timing (`~1.08 s` cycle) for a rail-grab foot-plant vault.

---

## 7. Working With the Exported Pose Data

- **Quick spreadsheet review:** Open [`ref/skater_ref_angles.csv`](ref/skater_ref_angles.csv) — one row per detected frame (`shot, frame, time_s, l/r_knee_flex_deg, l/r_hip_flex_deg, l/r_elbow_flex_deg, l/r_sh_elev_deg, torso_lean_deg, sh_hip_twist_deg, l/r_heel_lift_m, hip_height_m, vis_mean, vis_min`). Filter `vis_mean >= 0.75` for cleanest curves.
- **Blender / Maya / Three.js retargeting:** Load [`ref/skater_ref_poses.json`](ref/skater_ref_poses.json). Each frame contains `wl3d` (19 core MediaPipe landmarks: `nose`, `l/r_ear`, `l/r_sh`, `l/r_elb`, `l/r_wri`, `l/r_hip`, `l/r_knee`, `l/r_ank`, `l/r_heel`, `l/r_toe`). Convert MediaPipe world axes to `rig.js` / Three.js Y-up via `(x, -y, -z)`, align pelvis-to-shoulder midpoint to `BONE.spine = 0.48 m`, and validate any new pose with:
  ```powershell
  node --test tests_js/game/rig.test.mjs
  ```
  and `strain(joints, stance)` from [`site/v3/game/render/human.js`](../../site/v3/game/render/human.js).
