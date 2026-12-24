/** Animations Playground catalog: pure JS (no DOM, no three.js) so Node tests verify 100% coverage of POSES, FRAMES, TRACKS, MOVES, HOLDS, SHAPES, and TRICKS.
    Maps every existing animation and every move we reasonably expect skaters to do in Death Fog onto runnable clips driven by the real rig.js / frames.js / moves.js / walk.js. */
import { POSES, J } from '../game/render/rig.js';
import { FRAMES, TRACKS } from '../game/render/frames.js';
import { SHAPES, MOVES, HOLDS } from '../game/render/moves.js';
import { strain, waist } from '../game/render/human.js';
import { TRICKS, T } from '../game/sim/tricks.js';
import { STATE } from '../game/core/const.js';

const DEG = 180 / Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrapDeg = (d) => ((d + 180) % 360 + 360) % 360 - 180;
const sub3 = (j, a, b) => [j[b * 3] - j[a * 3], j[b * 3 + 1] - j[a * 3 + 1], j[b * 3 + 2] - j[a * 3 + 2]];
const ang3 = (u, v) => Math.acos(clamp((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.hypot(...u) * Math.hypot(...v)) || 1), -1, 1)) * DEG;

/** Compute display metrics from a 17-joint pose array in the board frame (or world frame for strain during bails).
    Matches rig.js convention: zs = -stance, and fakie swaps front/back limbs relative to travel direction. */
export function computeMetrics(j, stance = 1, fakie = false, strainJoints = j) {
  const nIdx = fakie ? [J.HIPT, J.KNEET, J.ANKT, J.TOET] : [J.HIPN, J.KNEEN, J.ANKN, J.TOEN];
  const tIdx = fakie ? [J.HIPN, J.KNEEN, J.ANKN, J.TOEN] : [J.HIPT, J.KNEET, J.ANKT, J.TOET];
  const fKnee = 180 - ang3(sub3(j, nIdx[1], nIdx[0]), sub3(j, nIdx[1], nIdx[2]));
  const bKnee = 180 - ang3(sub3(j, tIdx[1], tIdx[0]), sub3(j, tIdx[1], tIdx[2]));
  const lean = ang3(sub3(j, J.HIPS, J.CHEST), [0, 1, 0]);
  const rawFoot = (a, t) => {
    const yaw = Math.atan2(j[t * 3 + 2] - j[a * 3 + 2], j[t * 3] - j[a * 3]) * DEG * -stance;
    return fakie ? wrapDeg(180 - yaw) : yaw;
  };
  return {
    hipY: j[J.HIPS * 3 + 1],
    fKnee, bKnee, lean,
    waist: waist(j),
    fFoot: rawFoot(nIdx[2], nIdx[3]),
    bFoot: rawFoot(tIdx[2], tIdx[3]),
    strain: strain(strainJoints, stance),
  };
}
const base = (o = {}) => ({
  id: 1, x: 0, y: 0, z: 0, h: 0, yaw: 0, vx: 9, vz: 0, speed: 9, air: 0,
  lean: 0, pitch: 0, state: STATE.RIDE, trick: 0, flip: 0, grab: 0,
  kick: 0, kickF: 0.6, tuck: 0, crouch: 0, slide: 0, slideV: 0, sh: 0, shV: 0,
  brace: 1, low: 0, stance: 1, fakie: false, style: undefined, sit: undefined,
  light: undefined, press: 0, airbrake: 0, wobble: 0, bal: 0, holdT: 90,
  popped: true, vAir: 0, gvy: 0, spinV: 0, creep: 0, hung: false, dab: 0,
  gesture: 0, downT: 0, ...o,
});
const applyOpts = (p, o) => {
  p.stance = o.stance ?? 1;
  p.fakie = !!o.fakie;
  // o.grade > 0 slopes downhill toward +x (groundAt(x) = -x * grade), so pitch is negative radians.
  if (o.grade != null) p.pitch = -Math.atan(o.grade);
  else if (o.pitch != null) p.pitch = o.pitch;
  if (o.rise != null) p.rise = o.rise;
  return p;
};
const slideOf = (side, o) => {
  // side: 'heel' or 'toe'. In rig.js: goofy (1) facing +x (yaw=0), positive slide = heelside.
  const eff = (o.stance ?? 1) * (o.fakie ? -1 : 1);
  return (side === 'heel' ? 1 : -1) * eff;
};

/** Annotated MediaPipe strips from docs/game/ANIMATION_REFERENCE.md (loaded with graceful fallback when docs/ isn't served). */
export const REF_STRIPS = {
  heelSquat: {
    file: '01_heelside_squat_footwork.jpg',
    shot: 'S01 (f12–f138, Regular L)',
    title: 'Heelside squat slide footwork',
    compare: 'Back shin tucks nearly parallel to the deck (S01 f135); knees fold inward toward the front knee.',
  },
  heelStand: {
    file: '02_heelside_standup_pose.jpg',
    shot: 'S06 (f368–f453)',
    title: 'Heelside stand-up slide',
    compare: 'Wide, straighter arms (85–100° sh elev) help rear chase-camera readability at speed.',
  },
  toeFront: {
    file: '03_toeside_standup_front_pose.jpg',
    shot: 'S12b (f660–f686)',
    title: 'Toeside stand-up (front 3/4)',
    compare: 'Deep forward hinge and back-heel lift. Note: MediaPipe swapped lower-leg L/R labels in S12b.',
  },
  toeRear: {
    file: '04_toeside_standup_rear_pose.jpg',
    shot: 'S15 (f789–f876, Goofy/switch)',
    title: 'Toeside stand-up (rear 3/4)',
    compare: 'Footage f813 leans 74.0° forward (vs 25.5° in toeStand) and drops 46% on post-slide hook-up.',
  },
  glove: {
    file: '05_crouch_glovedown_squat_pose.jpg',
    shot: 'S09 (f518–f528) & S11 (f566–f580)',
    title: 'Glove-down & squat check',
    compare: 'Inside hand meets road under the shoulder. Prefer S11 f580 (vis 0.87) for leg angles.',
  },
  ollie: {
    file: '06_ollie_sequence_pose.jpg',
    shot: 'S17 (f985–f1005)',
    title: 'Ollie pop, drag, apex & absorb',
    compare: 'Footage drag f988: front knee 121.0°, back knee 28.4° (frames.js drag: 77.8° / 81.2°). Landing f1005: 70.4° lean.',
  },
  bonelessGrab: {
    file: '07_boneless_and_squat_grab_pose.jpg',
    shot: 'S18 (f1018–f1043) & S20 (f1117–f1131)',
    title: 'Boneless vault & heelside squat grab',
    compare: 'S20 f1117: upright torso (5.2° vs 53.2° in heelGrab), raised arm 136.7°. S18 gives a 1.08 s boneless template.',
  },
};

/** Runnable clips driven through the real rig.js / frames.js / moves.js / walk.js.
    sample(t, opts) returns { p, name, dt?, walkSpeed?, bail?, track? }. */
export const CLIPS = [
  // ---- Rolling, height & carve ----
  { id: 'ride', label: 'Cruise / idle roll', group: 'Rolling', track: 'roll', duration: 7.5, loop: true,
    notes: 'Default riding stance. Compare static classic ride vs subtle rollA/rollB weight shifts in frames.js.',
    sample: (t, o) => ({ p: applyOpts(base({ speed: 9 }), o), name: 'ride' }) },
  { id: 'height', label: 'Height sweep (tall → tuck)', group: 'Rolling', track: 'height', duration: 4.5, loop: true,
    notes: 'Sweeps s.low from -0.6 (tall) through 0.0 (ride), 0.3 (lean), 0.6 (crouch) to 0.95 (tuck via tuckIn).',
    sample: (t, o) => {
      const k = 0.5 - 0.5 * Math.cos((t / 4.5) * Math.PI * 2);
      const low = -0.6 + k * 1.55;
      const tuck = clamp((low - 0.6) / 0.35, 0, 1);
      return { p: applyOpts(base({ low, tuck, speed: 12 + tuck * 12 }), o), name: tuck > 0.5 ? 'tuck' : 'ride' };
    } },
  { id: 'tuck', label: 'Speed tuck hold', group: 'Rolling', duration: 3, loop: true,
    notes: 'Full aero tuck: front thigh near chest, back knee tucked, hands behind the small of the back.',
    sample: (t, o) => ({ p: applyOpts(base({ low: 0.95, tuck: 1, speed: 22 }), o), name: 'tuck' }) },
  { id: 'heelCarve', label: 'Heelside carve', group: 'Rolling', track: 'heelCarve', duration: 3.5, loop: true,
    notes: 'Hips sit back on heels, back foot pivots toward 90°, chest stays over board. Beta adds heelEdge & heelCarve.',
    sample: (t, o) => {
      const k = 0.5 - 0.5 * Math.cos((t / 3.5) * Math.PI * 2);
      const s = slideOf('heel', o);
      return { p: applyOpts(base({ lean: -s * 0.78 * k, speed: 11 }), o), name: 'ride' };
    } },
  { id: 'toeCarve', label: 'Toeside carve', group: 'Rolling', track: 'toeCarve', duration: 3.5, loop: true,
    notes: 'Back heel lifts, hips press into toes, chest opens. Beta adds toeEdge & toeCarve.',
    sample: (t, o) => {
      const k = 0.5 - 0.5 * Math.cos((t / 3.5) * Math.PI * 2);
      const s = slideOf('toe', o);
      return { p: applyOpts(base({ lean: -s * 0.78 * k, speed: 11 }), o), name: 'ride' };
    } },
  { id: 'carveLink', label: 'Rail-to-rail S-carve', group: 'Rolling', duration: 4, loop: true,
    notes: 'Continuous heelside-to-toeside carve transitions to inspect spring lag, feet pivoting and arm counter-balance.',
    sample: (t, o) => ({ p: applyOpts(base({ lean: Math.sin((t / 4) * Math.PI * 2) * 0.75, speed: 12 }), o), name: 'ride' }) },
  { id: 'pushLight', label: 'Push (light)', group: 'Rolling', duration: 1.5, loop: true,
    notes: 'Tuned procedural pushStroke in rig.js (kickF = 0.25): short upright stroke.',
    sample: (t, o) => ({ p: applyOpts(base({ kick: (t / 1.5) % 1, kickF: 0.25, speed: 4 }), o), name: 'push' }) },
  { id: 'pushHard', label: 'Push (hard + follow-through)', group: 'Rolling', duration: 1.8, loop: true,
    notes: 'kickF = 1.0: deep front-knee sink, long sweep, trailing leg hold & chest counter-balance.',
    sample: (t, o) => ({ p: applyOpts(base({ kick: Math.min(0.999, (t / 1.8) % 1), kickF: 1.0, speed: 7 }), o), name: 'push' }) },
  { id: 'brakeT', label: 'Air brake (T-pose)', group: 'Rolling', duration: 3, loop: true,
    notes: 'Tall chest square to the wind with subtle live micro-corrections in the arms.',
    sample: (t, o) => ({ p: applyOpts(base({ airbrake: 1, low: -0.4, speed: 18 }), o), name: 'ride' }) },
  { id: 'wobble', label: 'Speed wobble', group: 'Rolling', duration: 2.5, loop: true,
    notes: 'Tests p.wobble = 0.85: hips sway at 15 rad/s, arms wave at 13 rad/s.',
    sample: (t, o) => ({ p: applyOpts(base({ wobble: 0.85, low: 0.2, speed: 20 }), o), name: 'ride' }) },
  { id: 'ready', label: 'Slide setup (ready)', group: 'Rolling', duration: 2.5, loop: true,
    notes: 'Wound shoulders (sh = 0.65) + low crouch (0.72) drops hands forward near the road before a slide.',
    sample: (t, o) => ({ p: applyOpts(base({ low: 0.72, sh: 0.65, speed: 12 }), o), name: 'ride' }) },

  // ---- Slides & drifts ----
  { id: 'heelStand', label: 'Heelside stand-up', group: 'Slides', ref: 'heelStand', duration: 3.0, loop: true,
    notes: 'Stand-up heelside check (style 0). Beta adds heelTip entry frame.',
    sample: (t, o) => {
      const w = 0.55 + 0.45 * Math.sin(clamp(t / 3, 0, 1) * Math.PI);
      const s = slideOf('heel', o) * 0.9 * w;
      return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 0, speed: 12, holdT: 90 }), o), name: 'slide' };
    } },
  { id: 'toeStand', label: 'Toeside stand-up', group: 'Slides', ref: 'toeRear', duration: 3.0, loop: true,
    notes: 'Stand-up toeside check (style 0). Compare waist twist (-43.4°) and lean (25.5°) vs footage S15 (74.0°).',
    sample: (t, o) => {
      const w = 0.55 + 0.45 * Math.sin(clamp(t / 3, 0, 1) * Math.PI);
      const s = slideOf('toe', o) * 0.9 * w;
      return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 0, speed: 12, holdT: 90 }), o), name: 'slide' };
    } },
  { id: 'heelSquat', label: 'Heelside squat', group: 'Slides', ref: 'heelSquat', duration: 3.0, loop: true,
    notes: 'Squat heelside (style 1, no hand on road). Back knee folds down and inward toward front knee.',
    sample: (t, o) => { const s = slideOf('heel', o) * 1.0; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 1, sit: 1, holdT: 20, speed: 12 }), o), name: 'slide' }; } },
  { id: 'toeSquat', label: 'Toeside squat', group: 'Slides', ref: 'toeFront', duration: 3.0, loop: true,
    notes: 'Squat toeside (style 1). Back heel lifts off deck.',
    sample: (t, o) => { const s = slideOf('toe', o) * 1.0; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 1, sit: 1, holdT: 20, speed: 12 }), o), name: 'slide' }; } },
  { id: 'heelGrab', label: 'Heelside squat grab', group: 'Slides', ref: 'bonelessGrab', duration: 3.0, loop: true,
    notes: 'Long squat slide (holdT >= 75) grabs the outside rail so the inside hand stays free. Compare vs S20 upright grab.',
    sample: (t, o) => { const s = slideOf('heel', o) * 1.05; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 1, sit: 1, holdT: 95, speed: 13 }), o), name: 'slide' }; } },
  { id: 'toeGrab', label: 'Toeside squat grab', group: 'Slides', ref: 'bonelessGrab', duration: 3.0, loop: true,
    notes: 'Long toeside squat slide grabbing the heel rail with the leading hand.',
    sample: (t, o) => { const s = slideOf('toe', o) * 1.05; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 1, sit: 1, holdT: 95, speed: 13 }), o), name: 'slide' }; } },
  { id: 'heelGlove', label: 'Heelside glove-down (Coleman)', group: 'Slides', ref: 'glove', duration: 3.0, loop: true,
    notes: 'AUDIT: hits legT across +8.4° raw (slide 0.9, sh 0) / +11.2° raw (+11.7° with shownSlide) at slide 1.15. Inside hand plants on road.',
    sample: (t, o) => { const s = slideOf('heel', o) * 1.15; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 2, sit: 2, holdT: 90, speed: 13 }), o), name: 'slide' }; } },
  { id: 'toeGlove', label: 'Toeside glove-down', group: 'Slides', ref: 'glove', duration: 3.0, loop: true,
    notes: 'AUDIT: IK lifts hipY from 0.46 m authored to 0.544 m (slide 0.9) / 0.539 m (slide 1.15), lean ~83°, waist hits -50.0° limit.',
    sample: (t, o) => { const s = slideOf('toe', o) * 1.15; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 2, sit: 2, holdT: 90, speed: 13 }), o), name: 'slide' }; } },
  { id: 'slideSweep', label: 'Stand -> squat -> glove sweep', group: 'Slides', ref: 'glove', duration: 5.0, loop: true,
    notes: 'Sweeps s.sit 0 -> 1 -> 2 -> 0 to test smooth transitions through beta heelHalf/heelDrop frames.',
    sample: (t, o) => {
      const sit = 1 - Math.cos((t / 5) * Math.PI * 2), s = slideOf('heel', o) * 1.05;
      return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, sit, holdT: 90, speed: 13 }), o), name: 'slide' };
    } },
  { id: 'heelLate', label: 'Late / blown-out slide', group: 'Slides', duration: 2.5, loop: true,
    notes: 's.creep = 0.6: legs go stiff, torso stays behind, arms rise.',
    sample: (t, o) => { const s = slideOf('heel', o) * 1.25; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 0, creep: 0.6, speed: 10 }), o), name: 'slide' }; } },
  { id: 'heelHeld', label: 'Caught spin (hung)', group: 'Slides', duration: 2.5, loop: true,
    notes: 's.hung = true: sunk into legs, arms spread wide as brakes.',
    sample: (t, o) => { const s = slideOf('heel', o) * 1.1; return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 0, hung: true, speed: 11 }), o), name: 'slide' }; } },
  { id: 'dab', label: 'Balance-save hand dab', group: 'Slides', duration: 2.0, loop: true,
    notes: 'Rapid arm plant (k=30) to recover a slip.',
    sample: (t, o) => {
      const dab = t > 0.3 && t < 1.3 ? Math.min(1, (t - 0.3) * 8) : 0, s = slideOf('heel', o) * 0.7;
      return { p: applyOpts(base({ state: STATE.SLIDE, slide: s, yaw: s, style: 0, dab, speed: 10 }), o), name: 'slide' };
    } },

  // ---- Air, ollies, flips, grabs, manual ----
  { id: 'manual', label: 'Manual balance sweep', group: 'Air & Tricks', track: 'manual', duration: 3.5, loop: true,
    notes: 'Sweeps s.bal from -1 (tail heavy) to +1 (nose dropping). Beta adds manualBack & manualNose.',
    sample: (t, o) => ({ p: applyOpts(base({ state: STATE.MANUAL, bal: Math.sin((t / 3.5) * Math.PI * 2) * 0.95, speed: 8 }), o), name: 'manual' }) },
  { id: 'ollie', label: 'Ollie + landing absorb', group: 'Air & Tricks', track: 'ollie', ref: 'ollie', duration: 1.8, loop: true,
    notes: 'Full crouch -> pop -> drag -> level -> open -> meet -> land absorb. Compare vs S17 asymmetric drag (121°/28°).',
    sample: (t, o) => {
      if (t < 0.28) return { p: applyOpts(base({ crouch: t / 0.28, low: 0.4 * (t / 0.28), speed: 10 }), o), name: 'ride' };
      if (t < 1.08) {
        const u = (t - 0.28) / 0.8;
        return { p: applyOpts(base({ state: STATE.AIR, popped: true, air: 3.2 * u * (1 - u), vAir: 3.9 - 7.8 * u, gvy: 0, speed: 10 }), o), name: 'air' };
      }
      return { p: applyOpts(base({ speed: 10 }), o), name: 'ride' };
    } },
  { id: 'launch', label: 'Hill launch (big air)', group: 'Air & Tricks', track: 'launch', duration: 1.8, loop: true,
    notes: 'Unpopped crest launch (popped: false). Beta uses lift -> float -> open -> meet.',
    sample: (t, o) => {
      if (t < 1.2) {
        const u = t / 1.2;
        return { p: applyOpts(base({ state: STATE.AIR, popped: false, air: 4.2 * u * (1 - u), vAir: 4.5 - 9 * u, gvy: 0, speed: 16 }), o), name: 'air' };
      }
      return { p: applyOpts(base({ speed: 16 }), o), name: 'ride' };
    } },
  { id: 'land', label: 'Hard landing absorb', group: 'Air & Tricks', track: 'land', ref: 'ollie', duration: 1.1, loop: true,
    notes: 'Drops from air onto the deck to inspect absorb -> rebound -> ride recovery.',
    sample: (t, o) => {
      if (t < 0.18) return { p: applyOpts(base({ state: STATE.AIR, popped: false, air: 0.6 * (1 - t / 0.18), vAir: -5.5, gvy: 0, speed: 12 }), o), name: 'air' };
      return { p: applyOpts(base({ speed: 12 }), o), name: 'ride' };
    } },
  ...[
    [T.KICKFLIP, 'flip1', 'Kickflip', 'Front foot flicks over heel edge (kickOut).'],
    [T.HEELFLIP, 'flip2', 'Heelflip', 'Front foot flicks over toe edge (heelOut).'],
    [T.SHUVIT, 'flip3', 'Pop shove-it', 'Back foot scoops board 180° (shoveOut).'],
    [T.TREFLIP, 'flip4', '360 flip', 'Kickflip + 360 shove-it combo (treOut).'],
    [T.IMPOSSIBLE, 'flip5', 'Impossible', 'Board wraps vertically over back foot (wrapOut / wrapHang).'],
  ].map(([tid, track, label, notes]) => ({
    id: track, label, group: 'Air & Tricks', track, duration: 1.25, loop: true, notes,
    sample: (t, o) => {
      if (t < 0.12) return { p: applyOpts(base({ crouch: t / 0.12, speed: 10 }), o), name: 'ride' };
      const u = clamp((t - 0.12) / 0.85, 0, 1);
      if (t < 0.97) return { p: applyOpts(base({ state: STATE.AIR, popped: true, air: 3.0 * u * (1 - u), vAir: 3.9 - 7.8 * u, gvy: 0, trick: u < 0.88 ? tid : 0, flip: Math.min(1, u / 0.88), speed: 10 }), o), name: 'air' };
      return { p: applyOpts(base({ speed: 10 }), o), name: 'ride' };
    },
  })),
  ...[
    [T.INDY, 'grab10', 'Indy grab', 'Trailing hand grabs toe edge, then tweaks to indyOut.'],
    [T.MELON, 'grab11', 'Melon grab', 'Leading hand grabs heel edge, then tweaks to melonOut.'],
    [T.NOSE, 'grab12', 'Nosegrab', 'Leading hand grabs nose, then tweaks to noseOut.'],
    [T.TAIL, 'grab13', 'Tailgrab', 'Trailing hand grabs tail, then tweaks to tailOut.'],
  ].map(([tid, track, label, notes]) => ({
    id: track, label, group: 'Air & Tricks', track, duration: 1.5, loop: true, notes,
    sample: (t, o) => {
      if (t < 1.2) {
        const u = t / 1.2;
        return { p: applyOpts(base({ state: STATE.AIR, popped: true, air: 3.4 * u * (1 - u), vAir: 3.6 - 7.2 * u, gvy: 0, grab: u > 0.1 && u < 0.9 ? tid : 0, speed: 11 }), o), name: 'air' };
      }
      return { p: applyOpts(base({ speed: 11 }), o), name: 'ride' };
    },
  })),
  { id: 'spinAir', label: '360 air spin (spinTight)', group: 'Air & Tricks', duration: 1.4, loop: true,
    notes: 'High spinV (7.5 rad/s) pulls arms inward in frames.js (spinTight).',
    sample: (t, o) => {
      const u = clamp(t / 1.1, 0, 1);
      if (t < 1.1) {
        const yaw = u * Math.PI * 2;
        return { p: applyOpts(base({ state: STATE.AIR, popped: true, air: 3.5 * u * (1 - u), vAir: 4 - 8 * u, spinV: 7.5, yaw, speed: 11 }), o), name: 'air' };
      }
      return { p: applyOpts(base({ speed: 11 }), o), name: 'ride' };
    } },

  // ---- Idle, blocking, bail & recovery ----
  { id: 'still', label: 'Stopped idle cycle (24 s)', group: 'Idle & Falls', track: 'still', duration: 24, loop: true,
    notes: 'Classic holds one frozen stopped pose; frames.js breathes, looks around, shifts weight & adjusts gloves.',
    sample: (t, o) => ({ p: applyOpts(base({ state: STATE.STOPPED, speed: 0, vx: 0 }), o), name: 'stopped' }) },
  { id: 'palm', label: 'Block traffic (palm)', group: 'Idle & Falls', track: 'palm', duration: 2.0, loop: true,
    notes: 'gesture = 1. Beta pulses palmIn -> palmOut.',
    sample: (t, o) => ({ p: applyOpts(base({ state: STATE.BLOCKING, speed: 0, vx: 0, gesture: 1 }), o), name: 'block' }) },
  { id: 'finger', label: 'Block traffic (finger)', group: 'Idle & Falls', track: 'finger', duration: 1.5, loop: true,
    notes: 'gesture = 2. Beta jabs fingerA -> fingerB.',
    sample: (t, o) => ({ p: applyOpts(base({ state: STATE.BLOCKING, speed: 0, vx: 0, gesture: 2 }), o), name: 'block' }) },
  { id: 'bail', label: 'Fall (ragdoll + get-up)', group: 'Idle & Falls', track: 'getUp', duration: 2.4, loop: true, bail: true,
    notes: 'Runs real Verlet ragdoll: fight (0.42 s) -> limp tumble -> get-up blend (0.6 s). Beta adds onHands -> getUp -> rising -> stopped.',
    sample: (t, o) => {
      if (t < 0.35) return { p: applyOpts(base({ speed: 11, low: 0.2 }), o), name: 'ride' };
      if (t < 2.02) {
        const downT = Math.round((t - 0.35) * 60);
        return { p: applyOpts(base({ state: STATE.BAIL, speed: Math.max(0, 11 - (t - 0.35) * 9), vx: Math.max(0, 11 - (t - 0.35) * 9), downT }), o), name: 'bail' };
      }
      return { p: applyOpts(base({ state: STATE.STOPPED, speed: 0, vx: 0 }), o), name: 'stopped' };
    } },

  // ---- On-foot moves (all 18 MOVES) ----
  ...Object.entries(MOVES).map(([mk, mv]) => {
    const isStride = !!mv.stride;
    const speed = mk === 'jog' ? 3.4 : mk === 'walk' ? 1.35 : 0;
    const duration = isStride ? 4.0 : mk === 'wait' || mk === 'talk' ? 14.0 : Math.max(2.5, (mv.time || 4) + 0.2);
    const note = mv.more
      ? `Beta extends ${mk} with richer key frames (${isStride ? '8 frames/cycle vs 4' : `${mv.more.length} choices vs ${mv.pick.length}`}).`
      : mv.pick
        ? `Cycles through: ${mv.pick.join(', ')}.`
        : `On-foot move (${mv.time || '?'} s, ${mv.loop ? 'loops' : 'one-shot'}).`;
    return {
      id: `foot_${mk}`,
      label: mk === 'walk' ? 'Walk (1.35 m/s)' : mk === 'jog' ? 'Jog (3.4 m/s)' : `${mk[0].toUpperCase() + mk.slice(1)}`,
      group: 'On foot',
      move: mk,
      duration,
      loop: true,
      walkSpeed: speed,
      notes: note,
      sample: (t, o) => {
        const x = speed * t;
        const p = applyOpts(base({
          state: STATE.STOPPED, speed, vx: speed, vz: 0, x, z: 0,
          move: mk === 'walk' || mk === 'jog' ? 'walk' : mk,
          rise: o.rise || 0,
        }), o);
        return { p, name: 'stopped', walkSpeed: speed };
      },
    };
  }),
];

/** Complete catalog of every move skaters reasonably expect in Death Fog, mapped to current implementation status. */
export const EXPECTED_MOVES = [
  // Rolling & pushing
  { id: 'exp_cruise', category: 'Rolling & pushing', name: 'Cruise / relaxed ride', status: 'beta', clipId: 'ride', notes: 'Live has static ride (deep 68°/64° knees). Beta adds subtle rollA/rollB shifts.' },
  { id: 'exp_height', category: 'Rolling & pushing', name: 'Height control (tall → tuck)', status: 'beta', clipId: 'height', notes: 'Beta adds easy, soft, half & tuckIn so hands route around hips.' },
  { id: 'exp_push', category: 'Rolling & pushing', name: 'Push (light to hard + follow-through)', status: 'live', clipId: 'pushHard', notes: 'Hand-tuned procedural pushStroke(). Optional mongo push for NPC variety is not built.' },
  { id: 'exp_carve', category: 'Rolling & pushing', name: 'Carving (heelside & toeside)', status: 'beta', clipId: 'carveLink', notes: 'Beta adds heelEdge/heelCarve and toeEdge/toeCarve.' },
  { id: 'exp_pump', category: 'Rolling & pushing', name: 'Pumping (gentle hills / bowls)', status: 'missing', notes: 'Vertical unweight/press cycle tied to turn rate & slope curvature.' },
  { id: 'exp_wobble', category: 'Rolling & pushing', name: 'Speed wobble', status: 'partial', clipId: 'wobble', notes: 'p.wobble sways hips/arms. Needs tense micro-crouch & ankle tremor.' },

  // Braking & stopping
  { id: 'exp_brake_t', category: 'Braking & stopping', name: 'Air brake (T-pose)', status: 'live', clipId: 'brakeT', notes: 'Readable chest-to-wind stance with small live arm corrections.' },
  { id: 'exp_foot_brake', category: 'Braking & stopping', name: 'Foot brake (sole drag)', status: 'missing', notes: 'Essential SF downhill move: drag trailing sole on asphalt with smoke/sparks.' },
  { id: 'exp_shutdown', category: 'Braking & stopping', name: 'Hard shutdown slide', status: 'live', clipId: 'heelGlove', notes: 'Fix audited heelGlove legT across (+8.4°) & toeGlove IK lift (0.544 m).' },
  { id: 'exp_runout', category: 'Braking & stopping', name: 'High-speed run-out bail', status: 'partial', clipId: 'foot_jog', notes: 'walk.js steps off smoothly; needs fast stumble-to-sprint run-out.' },

  // Slides & drifts
  { id: 'exp_heel_stand', category: 'Slides & drifts', name: 'Stand-up heelside', status: 'beta', clipId: 'heelStand', ref: 'heelStand', trickIds: [T.HEEL_CHECK], notes: 'Test wider straighter wings at high speed (S06).' },
  { id: 'exp_toe_stand', category: 'Slides & drifts', name: 'Stand-up toeside', status: 'beta', clipId: 'toeStand', ref: 'toeRear', trickIds: [T.TOE_CHECK], notes: 'Compare 25.5° lean vs footage S15 (74.0°).' },
  { id: 'exp_heel_squat', category: 'Slides & drifts', name: 'Squat heelside', status: 'beta', clipId: 'heelSquat', ref: 'heelSquat', trickIds: [T.HEEL_SQUAT], notes: 'Beta adds heelHalf transition frame.' },
  { id: 'exp_toe_squat', category: 'Slides & drifts', name: 'Squat toeside', status: 'beta', clipId: 'toeSquat', ref: 'toeFront', trickIds: [T.TOE_SQUAT], notes: 'Beta adds toeHalf transition frame.' },
  { id: 'exp_heel_grab', category: 'Slides & drifts', name: 'Squat grab (heel & toe)', status: 'live', clipId: 'heelGrab', ref: 'bonelessGrab', notes: 'Consider upright heroic variant (S20 f1117: 5.2° lean, 136.7° arm).' },
  { id: 'exp_glove', category: 'Slides & drifts', name: 'Glove-down (Coleman & toeside)', status: 'beta', clipId: 'slideSweep', ref: 'glove', trickIds: [T.HEEL_GLOVE, T.TOE_GLOVE], notes: 'Audit: heelGlove 8.4° legT across; add puck sparks.' },
  { id: 'exp_late', category: 'Slides & drifts', name: 'Late / blown-out slide', status: 'live', clipId: 'heelLate', notes: 'Stiff legs, chest left behind on creep > 0.' },
  { id: 'exp_hung', category: 'Slides & drifts', name: 'Caught spin (270 check)', status: 'live', clipId: 'heelHeld', trickIds: [T.CHECK_270], notes: 'Arms wide braking the slide.' },
  { id: 'exp_slide_180', category: 'Slides & drifts', name: '180 / 360 / Switchback / Pendulum', status: 'live', clipId: 'slideSweep', trickIds: [T.DRIFT, T.LONG_DRIFT, T.MONSTER, T.CORNER, T.SWITCHBACK, T.SLIDE_180, T.SLIDE_360, T.PENDULUM], notes: 'Driven by slide blend + twist spring; check fakie wrap.' },
  { id: 'exp_dab', category: 'Slides & drifts', name: 'Balance-save hand dab', status: 'live', clipId: 'dab', notes: 'Fast arm plant (k=30) to catch a slip.' },
  { id: 'exp_double_glove', category: 'Slides & drifts', name: 'Push-up / double-glove slide', status: 'missing', notes: 'Optional steep-hill shutdown style with both hands down.' },

  // Air, ollies & flips
  { id: 'exp_ollie', category: 'Air, ollies & flips', name: 'Ollie + landing absorb', status: 'beta', clipId: 'ollie', ref: 'ollie', trickIds: [T.OLLIE], notes: 'Priority: asymmetric drag (S17: 121° front / 28° back) & deeper absorb.' },
  { id: 'exp_launch', category: 'Air, ollies & flips', name: 'Hill launch / big air', status: 'beta', clipId: 'launch', trickIds: [T.BIG_AIR, T.CAR_AIR], notes: 'Beta adds relaxed lift -> float -> open -> meet.' },
  { id: 'exp_kickflip', category: 'Air, ollies & flips', name: 'Kickflip', status: 'beta', clipId: 'flip1', trickIds: [T.KICKFLIP], notes: 'Beta adds kickOut -> hang -> catch.' },
  { id: 'exp_heelflip', category: 'Air, ollies & flips', name: 'Heelflip', status: 'beta', clipId: 'flip2', trickIds: [T.HEELFLIP], notes: 'Beta adds heelOut -> hang -> catch.' },
  { id: 'exp_shuvit', category: 'Air, ollies & flips', name: 'Pop shove-it', status: 'beta', clipId: 'flip3', trickIds: [T.SHUVIT], notes: 'Beta adds shoveOut back-foot scoop.' },
  { id: 'exp_treflip', category: 'Air, ollies & flips', name: '360 flip', status: 'beta', clipId: 'flip4', trickIds: [T.TREFLIP], notes: 'Beta adds treOut combo flick.' },
  { id: 'exp_impossible', category: 'Air, ollies & flips', name: 'Impossible', status: 'beta', clipId: 'flip5', trickIds: [T.IMPOSSIBLE], notes: 'Beta adds wrapOut / wrapHang over back foot.' },
  { id: 'exp_boneless', category: 'Air, ollies & flips', name: 'Boneless / No-comply', status: 'missing', ref: 'bonelessGrab', notes: 'Full 4-beat reference data already exists in S18 (1.08 s cycle).' },

  // Grabs
  { id: 'exp_indy', category: 'Grabs', name: 'Indy grab', status: 'beta', clipId: 'grab10', trickIds: [T.INDY], notes: 'Beta adds indy -> indyOut tweak.' },
  { id: 'exp_melon', category: 'Grabs', name: 'Melon grab', status: 'beta', clipId: 'grab11', trickIds: [T.MELON], notes: 'Beta adds melon -> melonOut tweak.' },
  { id: 'exp_nosegrab', category: 'Grabs', name: 'Nosegrab', status: 'beta', clipId: 'grab12', trickIds: [T.NOSE], notes: 'Beta adds nose -> noseOut tweak.' },
  { id: 'exp_tailgrab', category: 'Grabs', name: 'Tailgrab', status: 'beta', clipId: 'grab13', trickIds: [T.TAIL], notes: 'Beta adds tail -> tailOut tweak.' },
  { id: 'exp_extra_grabs', category: 'Grabs', name: 'Method / Stalefish / Mute / Japan', status: 'missing', notes: 'Data-only additions on top of TRACKS.grab*.' },

  // Spins & pivots
  { id: 'exp_spin_180_360', category: 'Spins & pivots', name: '180 / 360 air spin', status: 'beta', clipId: 'spinAir', trickIds: [T.S180, T.S360], notes: 'Beta tucks arms in via spinTight. Add head spotting.' },
  { id: 'exp_spin_540_720', category: 'Spins & pivots', name: '540 / 720 tight spin', status: 'partial', clipId: 'spinAir', trickIds: [T.S540, T.S720], notes: 'Scored in TRICKS, shares spinTight with 360.' },
  { id: 'exp_kickturn', category: 'Spins & pivots', name: 'Kickturn / tic-tac / revert', status: 'missing', notes: 'Low-speed tail pivot for roaming & turning around.' },

  // Manuals & street
  { id: 'exp_manual', category: 'Manuals & street', name: 'Manual / nose manual', status: 'beta', clipId: 'manual', trickIds: [T.MANUAL], notes: 'Beta adds manualBack & manualNose balance extremes.' },
  { id: 'exp_curb_drop', category: 'Manuals & street', name: 'Curb hop / curb drop', status: 'missing', notes: 'Terrain-driven knee absorb without needing a full ollie.' },
  { id: 'exp_grinds', category: 'Manuals & street', name: 'Grinds / boardslides', status: 'missing', notes: 'Requires rail/curb contact physics first.' },

  // Falls & recoveries
  { id: 'exp_bail', category: 'Falls & recoveries', name: 'Fall ragdoll + get-up', status: 'beta', clipId: 'bail', notes: 'Beta adds onHands -> getUp -> rising. Needs car/wall collision & loose board physics.' },
  { id: 'exp_tuck_roll', category: 'Falls & recoveries', name: 'Tuck-and-roll bail recovery', status: 'missing', notes: 'Intentional skater shoulder roll for moderate slams.' },

  // On foot & bus loop
  { id: 'exp_walk', category: 'On foot & bus loop', name: 'Walk & jog (planted feet)', status: 'beta', clipId: 'foot_walk', notes: 'Beta doubles stride keys (8 vs 4 frames).' },
  { id: 'exp_throwdown', category: 'On foot & bus loop', name: 'Throwdown (running hop-on)', status: 'missing', notes: 'Iconic transition from jog straight onto a rolling board.' },
  { id: 'exp_wait_talk', category: 'On foot & bus loop', name: 'Idle, wait, talk, wave, sit', status: 'beta', clipId: 'foot_wait', notes: 'Beta adds phone, stretch, point, laugh.' },
  { id: 'exp_bus_ride', category: 'On foot & bus loop', name: 'Bus seat / handrail hold', status: 'missing', notes: 'Riding the shuttle back to the top of the hill.' },
  { id: 'exp_block', category: 'On foot & bus loop', name: 'Block car (palm / finger)', status: 'beta', clipId: 'palm', notes: 'Beta animates palmIn/Out & fingerA/B.' },

  // Polish & juice
  { id: 'exp_near_miss', category: 'Polish & juice', name: 'Near-miss flinch', status: 'missing', trickIds: [T.NEAR_MISS], notes: 'T.NEAR_MISS exists in sim/tricks.js; rig.js never reacts.' },
  { id: 'exp_burst', category: 'Polish & juice', name: 'Boost / release burst surge', status: 'missing', notes: 'p.burst drives sparks only; rig.js has no body surge cue.' },
  { id: 'exp_look_back', category: 'Polish & juice', name: 'Check over shoulder for traffic', status: 'partial', clipId: 'still', notes: 'stopLook/stopBack exist while stopped; none while riding.' },
  { id: 'exp_cloth', category: 'Polish & juice', name: 'Backpack / hood / scarf spring', status: 'missing', notes: 'Low-cost secondary spring motion.' },
  { id: 'exp_celebrate', category: 'Polish & juice', name: 'High-five / finish celebration', status: 'missing', notes: 'For multiplayer group runs & hill-run finishes.' },
];

/** All 84 riding poses (27 POSES + 57 FRAMES) listed with source and authored fields. */
export const POSE_LIBRARY = [
  ...Object.entries(POSES).map(([name, data]) => ({ name, source: 'POSES', data })),
  ...Object.entries(FRAMES).map(([name, data]) => ({ name, source: 'FRAMES', data })),
];

export const TRACK_LIST = Object.entries(TRACKS).map(([name, t]) => ({ name, loop: t.loop || 0, keys: t.keys }));
export const SHAPE_LIST = Object.keys(SHAPES);
export const MOVE_LIST = Object.keys(MOVES);
export const HOLD_LIST = Object.keys(HOLDS);
export const TRICK_LIST = TRICKS.map((t, id) => (t ? { id, ...t } : null)).filter(Boolean);
export const CLIP_BY_ID = Object.fromEntries(CLIPS.map((c) => [c.id, c]));
