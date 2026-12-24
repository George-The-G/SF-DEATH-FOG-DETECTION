# Reference footage study (Byron Essert spring edit)

**Question.** How do real downhill freeride skaters position knees, hips, torso, heels and arms through slides, grabs, ollies and vaults compared to our authored poses?

**Method.** Frame-by-frame inspection of 1,525 frames (720p, 23.976 fps) using MediaPipe Pose Landmarker Heavy (`IMAGE` mode) with visual left/right verification on zoomed shoe and hip crops. Exported 272 frames of 3D world landmarks and anatomical flexion angles to `docs/game/ref/skater_ref_poses.json` and `docs/game/ref/skater_ref_angles.csv`, plus 7 annotated contact strips in `docs/game/img/ref/`. Study is for body mechanics and silhouettes only; no likeness or name is used in the game.

**Key empirical comparisons vs `rig.js` / `frames.js`.**
- **Ollie pop/drag (`S17 f985–f988`):** Footage bends the front knee far deeper than the back (`121.0°` vs `28.4°`). Even with `frames.js`, our `drag` pose is nearly symmetric (`77.8°` vs `81.2°`).
- **Ollie landing absorb (`S17 f1005`):** Footage compresses sharply (~48% relative hip drop, `70.4°` torso hinge, `132.3°` back knee). Worth checking our `absorb` pose from behind!
- **Toeside stand-up (`S15 f813`):** Footage hinges forward deeply (`74.0°` torso lean vs `25.5°` in `toeStand`) with a pronounced back-heel lift.
- **Fast stand-up slide arms (`S06`, `S15`):** Wide straighter wings (`85–100°` shoulder elevation) improve rear chase-camera readability at high speed; keep low-speed checks tight near the ribs per George's riding notes.
- **Heelside squat grab (`S20 f1117`):** Upright heroic torso (`5.2°` lean vs `53.2°` in `heelGrab`) with the free front arm raised overhead (`136.7°`).
- **Future move (`S18 f1018–f1043`):** Full 4-beat boneless (rail-grab foot-plant vault, ~1.08 s cycle) ready to author if street/bank vaults are added.

**Caveats.**
- Known MediaPipe L/R swaps (`S12b f660–f686`, `S15 f894`) and occlusions (`S09`, `S11 f566`, `S18 f1018`) are documented in `ANIMATION_REFERENCE.md`.
- Raw meter offsets differ between MediaPipe (~1.75 m rider, feet on road) and `rig.js` (0.88 m leg sum, `DECK = 0.115 m`); compare relative changes and angles.

**Links.** [`../../game/ANIMATION_REFERENCE.md`](../../game/ANIMATION_REFERENCE.md), [`../../game/img/ref/`](../../game/img/ref/), [`../../game/ref/skater_ref_angles.csv`](../../game/ref/skater_ref_angles.csv), [`../../game/ref/skater_ref_poses.json`](../../game/ref/skater_ref_poses.json).
