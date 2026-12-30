/** The skater's skeleton: a few key poses, blended by what the physics is doing, moved by springs, with the feet held on the board.
    No DOM, no three.js. Drawing only: it reads a body.s and never writes one, so replays are not affected by it.

      const mem = createRig(); stepRig(mem, p, dt); mem.j   // joints, in the frame of the board: +x to the nose, +y up, +z right of the nose

    Key poses are written once, for a rider who may face either way: (along, up, toes), where "along" points the way the rider travels and
    "toes" the way the chest faces in a normal stance. Goofy, regular and riding switch are the same poses turned round at the end:
      stance  1 goofy (right foot forward, the default), -1 regular
      lead    1 the nose goes first, -1 the tail goes first (switch, s.fakie)
    Angles of the hips, chest and feet are in degrees from "along" (0) toward the toe side (90).
    createRig(true) also draws the poses and rows of key frames in frames.js. How the poses were chosen: docs/game/ANIMATION.md. */
import { STATE } from '../core/const.js';
import { tameArms, kneeStrained, tameWaist, LIMIT } from './human.js';
import { SHAPES, MOVES, HOLDS, CARRY } from './moves.js';
import { FRAMES, TRACKS, pose } from './frames.js';

// @sec: joints and pose channels
export const BONE = { thigh: 0.44, shin: 0.44, spine: 0.48, upper: 0.29, fore: 0.28, shoulder: 0.19, hip: 0.1, neck: 0.2 };
/** Joint numbers in mem.j (three numbers each). N is the limb on the side of the board's nose, T on the side of its tail. */
export const J = { HIPS: 0, HIPN: 1, HIPT: 2, CHEST: 3, SHN: 4, SHT: 5, HEAD: 6, KNEEN: 7, KNEET: 8, ANKN: 9, ANKT: 10, TOEN: 11, TOET: 12, ELBN: 13, ELBT: 14, HANDN: 15, HANDT: 16 };
export const JOINTS = 17;

/* channels of a blended pose. A limb's block sits twice, for the nose side and the tail side */
const HIP = 0, CHEST = 3, HYAW = 6, CYAW = 7, FN = 8, FT = 15, HN = 22, HT = 27, GX = 32, GT = 33, RAIL = 34, LOOK = 35, N = 36;
/* in a foot block: along, up, toes, heel lift, yaw, on the board 0..1, knee dropped 0..1. In a hand block: out along the shoulders, up, forward, hand on the ground, hand on the board */
const HEEL = 3, YAW = 4, ON = 5, KNEE = 6, GROUND = 3, GRAB = 4;
const ANKLE = 0.075; // ankle above the sole
export const DECK = 0.115; // top of the deck above the wheels' contact
export const TILT_LIFT = 0.07; // m the deck comes up, per unit of sine, when the trucks let it lean over, so that it clears its own wheels

/** The first key poses (what the numbers mean: `pose` in frames.js, where the rest of them are). */
export const POSES = {
  // Small, controlled shapes: the weight over the board and a little on the front foot, the front foot at 45 degrees, hands low and quiet.
  // Arms stay in by the ribs with bent elbows, loose rather than pinned. They open only through `rise` (weight off the board), a lean (`counter` below) or a thrown spin.
  // riding: loose knees, shoulders half open to the road
  ride: pose([0.02, 0.91, -0.06], [0.04, 0.46, 0.12], [60, 46], [0.25, 0, 0, 45, 0], [-0.24, 0, 0, 74, 0], [0.03, -0.31, 0.22], [0.05, -0.30, 0.19]),
  // between standing and the tuck, by height (s.low): tall and easy, leaning forward over soft knees, crouched with the forearms over the front knee
  tall: pose([0.03, 0.97, -0.03], [0.0, 0.47, 0.06], [56, 42], [0.25, 0, 0, 45, 0], [-0.24, 0, 0, 74, 0], [0.03, -0.37, 0.16], [0.05, -0.37, 0.12]),
  lean: pose([-0.01, 0.81, -0.08], [0.23, 0.39, 0.15], [54, 36], [0.25, 0, 0, 45, 0], [-0.23, 0, 0, 70, 0.1], [0.02, -0.28, 0.25], [0.04, -0.28, 0.21]),
  crouch: pose([-0.11, 0.67, -0.07], [0.36, 0.28, 0.13], [46, 26], [0.24, 0, 0, 45, 0], [-0.19, 0, 0.04, 56, 0.4], [-0.03, -0.25, 0.27], [-0.03, -0.23, 0.25]),
  // speed tuck: front thigh to the chest, back knee tucked in behind the front one, hands behind the back
  tuck: pose([-0.13, 0.56, -0.03], [0.44, 0.14, 0.07], [34, 14], [0.24, 0, 0, 45, 0], [-0.13, 0, 0.09, 40, 0.8], [-0.11, -0.02, -0.42], [-0.13, 0.0, -0.40]),
  // loading the legs before a slide or a throw
  coil: pose([0.0, 0.66, -0.13], [0.10, 0.42, 0.20], [60, 46], [0.27, 0, 0, 45, 0], [-0.25, 0, 0, 76, 0], [0.06, -0.28, 0.25], [0.08, -0.27, 0.19]),
  // right down to set up a slide: both hands out in front of the knees, near enough to the road to catch a slip
  ready: pose([-0.01, 0.52, -0.17], [0.14, 0.35, 0.28], [62, 50], [0.28, 0, 0, 45, 0], [-0.26, 0, 0, 78, 0], [0.06, -0.24, 0.40], [0.08, -0.22, 0.38]),
  // coming up off the board: legs long, arms lifting. This takes the weight off the wheels
  rise: pose([0.03, 1.00, -0.03], [0.04, 0.47, 0.07], [58, 44], [0.26, 0, 0, 45, 0], [-0.25, 0, 0.03, 74, 0], [0.22, -0.17, 0.19], [0.23, -0.14, 0.13]),
  // air brake: as tall and wide as a body gets, chest square to the wind, arms in a T
  brakeT: pose([0.03, 0.985, -0.03], [-0.01, 0.48, 0.05], [46, 14], [0.25, 0, 0, 45, 0], [-0.24, 0, 0, 72, 0], [0.55, -0.02, -0.02], [0.55, -0.02, -0.02]),
  // stand-up slides. Heelside the back foot is flat and straight across; toeside it is up on its toes and points forward (see `feet` below)
  heelStand: pose([0.05, 0.85, -0.15], [0.05, 0.45, 0.17], [66, 54], [0.27, 0, 0, 45, 0], [-0.28, -0.01, 0, 90, 0], [0.12, -0.26, 0.23], [0.16, -0.22, 0.14]),
  toeStand: pose([0.05, 0.87, 0.0], [0.14, 0.43, 0.15], [52, 42], [0.25, 0, 0.02, 45, 0.1], [-0.27, 0.03, 0.09, 45, 0.55], [0.12, -0.26, 0.21], [0.16, -0.22, 0.12]),
  // squat slides: right down over the board, no hand on the road. Heelside the front knee is up by the chest and the back knee is folded down and in toward it
  heelSquat: pose([-0.04, 0.44, -0.20], [0.10, 0.41, 0.20], [42, 36], [0.30, 0, 0, 45, 0], [-0.28, -0.01, 0.03, 90, 0.65], [0.32, 0.14, 0.14], [0.42, -0.02, 0.08]),
  toeSquat: pose([-0.05, 0.49, -0.06], [0.22, 0.35, 0.21], [54, 42], [0.27, 0, 0.03, 45, 0.1], [-0.27, 0.03, 0.10, 45, 0.6], [0.26, -0.16, 0.20], [0.38, -0.02, 0.06]),
  // a slide held too long: the board drifts round on its own, the legs go stiff, the weight is left behind and the arms come up
  heelLate: pose([0.02, 0.90, -0.18], [-0.05, 0.47, -0.01], [84, 88], [0.27, 0, 0.02, 50, 0], [-0.28, 0, 0.03, 90, 0], [0.34, 0.10, 0.16], [0.40, -0.12, -0.06]),
  toeLate: pose([0.05, 0.92, -0.02], [-0.06, 0.47, 0.04], [42, 30], [0.25, 0, 0.05, 50, 0], [-0.26, 0.02, 0.09, 52, 0.3], [0.34, 0.08, 0.18], [0.40, -0.10, -0.04]),
  // a spin caught and held: sunk into the legs, arms out as brakes
  heelHeld: pose([0.0, 0.70, -0.20], [0.06, 0.43, 0.22], [72, 58], [0.30, 0, 0, 45, 0], [-0.30, -0.01, 0, 90, 0], [0.42, -0.20, 0.14], [0.44, -0.16, 0.02]),
  toeHeld: pose([0.0, 0.70, -0.02], [0.16, 0.39, 0.20], [54, 44], [0.27, 0, 0.03, 45, 0.1], [-0.28, 0.03, 0.10, 45, 0.6], [0.42, -0.20, 0.14], [0.44, -0.14, -0.02]),
  // the same with the outside hand on the rail, so that the inside one stays free for the road: heelside the back hand on the toe edge, toeside the front hand on the heel edge
  heelGrab: pose([-0.02, 0.43, -0.20], [0.10, 0.32, 0.32], [44, 40], [0.31, 0, 0, 45, 0], [-0.28, -0.01, 0.03, 90, 0.6], [0.38, 0.14, 0.04], [0.1, -0.5, 0.1], { grabT: 1, rail: 1 }),
  toeGrab: pose([-0.07, 0.50, -0.02], [0.24, 0.10, 0.02], [54, 62], [0.27, 0, 0.03, 45, 0.1], [-0.27, 0.03, 0.11, 45, 0.6], [0.1, -0.5, -0.1], [0.38, 0.06, 0.06], { grabL: 1, rail: -1 }),
  // glove down: low to the inside of the turn with the inside hand on the road. That is the front hand heelside and the back hand toeside (goofy: right turn right hand,
  // left turn left hand). The chest opens down the road, which brings that shoulder over the hand
  heelGlove: pose([-0.05, 0.42, -0.26], [0.12, 0.26, -0.27], [36, 24], [0.30, 0, 0, 45, 0], [-0.28, -0.01, 0.03, 90, 0.55], [0.3, -0.4, 0.1], [0.40, 0.10, 0.06], { groundL: 1, at: [0.28, -0.66] }),
  toeGlove: pose([-0.08, 0.46, 0.04], [0.14, 0.26, 0.32], [48, 46], [0.27, 0, 0.03, 45, 0.1], [-0.24, 0.04, 0.12, 40, 0.9], [0.36, 0.10, 0.04], [0.1, -0.5, 0.1], { groundT: 1, at: [-0.06, 0.62] }),
  air: pose([0.01, 0.80, -0.09], [0.07, 0.42, 0.20], [62, 50], [0.25, 0, 0.02, 45, 0], [-0.24, 0, 0.02, 74, 0], [0.36, -0.14, 0.12], [0.38, -0.10, 0.04]),
  manual: pose([-0.13, 0.92, -0.04], [0.06, 0.46, 0.12], [62, 50], [0.24, 0, 0, 45, 0], [-0.24, 0, 0, 78, 0], [0.34, -0.16, 0.12], [0.36, -0.12, 0.04]),
  stopped: pose([0.02, 0.96, 0.05], [0.01, 0.48, 0.03], [42, 34], [0.18, 0, 0, 48, 0], [-0.07, 0.25, 0, 44, 0], [0.10, -0.50, 0.12], [0.10, -0.50, 0.08], { offT: 1 }),
  block: pose([0.04, 0.97, 0.04], [0.02, 0.48, 0], [8, 0], [0.18, -0.02, 0, 20, 0], [-0.08, 0.24, 0, 10, 0], [0.02, 0.1, 0.52], [0.10, -0.50, 0.04], { offT: 1 }),
  // falling: hands out in front to meet the road. The ragdoll pulls toward this until it lets go
  brace: pose([0, 0.62, 0], [0.30, 0.38, 0.05], [20, 5], [0.24, -0.10, 0.03, 20, 0], [-0.22, 0.12, 0.10, 20, 0.3], [0.12, -0.12, 0.52], [0.12, -0.10, 0.52], { offL: 1, offT: 1 }),
  // getting up: one knee down, a hand on the road, looking up
  getUp: pose([0, 0.46, 0.18], [0.28, 0.38, 0.04], [20, 10], [0.24, 0.10, 0, 15, 0], [-0.32, 0.26, 0.14, 15, 0.9], [0.14, -0.30, 0.24], [0.1, -0.5, 0.1], { offL: 1, offT: 1, groundT: 1, at: [0.24, 0.42] }),
};

const RAD = Math.PI / 180, WAIST = (LIMIT.waist - 4) * RAD, NEAR = (BONE.thigh + BONE.shin) * Math.cos((LIMIT.knee - 4) * RAD / 2);
/** Pose object -> channels, in the travel frame with the leading limb in the N block. */
function compile(o) {
  const q = new Float32Array(N); q.set(o.hip, HIP); q.set(o.chest, CHEST); q[HYAW] = o.turn[0] * RAD; q[CYAW] = o.turn[1] * RAD;
  const foot = (i, f, off) => { q[i] = f[0]; q[i + 1] = f[5] ?? (off ? 0 : DECK); q[i + 2] = f[1]; q[i + HEEL] = f[2]; q[i + YAW] = f[3] * RAD; q[i + ON] = f[6] ?? (off ? 0 : 1); q[i + KNEE] = f[4]; };
  foot(FN, o.l, o.offL); foot(FT, o.t, o.offT);
  q.set(o.hl, HN); q.set(o.ht, HT);
  q[HN + GROUND] = o.groundL || 0; q[HT + GROUND] = o.groundT || 0; q[HN + GRAB] = o.grabL || 0; q[HT + GRAB] = o.grabT || 0;
  if (o.at) { q[GX] = o.at[0]; q[GT] = o.at[1]; } q[RAIL] = o.rail || 0; q[LOOK] = (o.look || 0) * RAD;
  return q;
}
const KEY = {}; for (const k in POSES) KEY[k] = compile(POSES[k]); for (const k in FRAMES) KEY[k] = compile(FRAMES[k]);
/* the shapes of moves.js use the same channels: limb a is the leading one. '~' swaps the limbs and turns the sides round */
const flat = [0, 0, 0, 0, 0];
for (const k in SHAPES) {
  if (KEY[k]) throw new Error(`two poses are called ${k}`);
  const o = SHAPES[k], q = compile(pose(o.hips, o.chest, o.turn, flat, flat, o.a, o.b, { offL: 1, offT: 1 })), m = Float32Array.from(q); q[LOOK] = o.look * RAD; KEY[k] = q;
  for (const i of [HIP + 2, CHEST + 2, HYAW, CYAW]) m[i] = -q[i]; m[LOOK] = -q[LOOK]; for (let i = 0; i < 5; i++) { m[HN + i] = q[HT + i]; m[HT + i] = q[HN + i]; } KEY[`~${k}`] = m;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** 1 goofy, -1 regular. A body that does not say is goofy, except the crowd, which is mixed. */
export const stanceOf = (p) => (p.stance ? (p.stance < 0 ? -1 : 1) : p.npc != null && typeof p.id === 'number' ? (p.id % 5 < 3 ? -1 : 1) : 1);
/** 1 toeside, -1 heelside, 0 straight. A goofy rider faces left of travel, so a nose turned right is a heelside. */
export function sideOf(p) { const s = p.slide || 0; return Math.abs(s) < 0.02 ? 0 : (s > 0) === (stanceOf(p) * (p.fakie ? -1 : 1) > 0) ? -1 : 1; }

/** How much of a slide is stand-up, squat, squat with a grab, and glove-down (adds up to 1). s.sit is one sliding scale from 0 standing tall through 1 squat to
    2 hand down, so any slide can flow into any other. A body without it says s.style (0, 1, 2). */
const mixed = { stand: 1, squat: 0, grab: 0, glove: 0 };
export function slideStyle(p, sit = p.sit) {
  const held = p.holdT ?? 90, low = p.low || 0; let squat, glove;
  if (sit != null) { glove = clamp(sit - 1, 0, 1); squat = clamp(sit, 0, 1) - glove; }
  else if (p.style != null) { glove = clamp(p.style - 1, 0, 1); squat = clamp(1 - Math.abs(p.style - 1), 0, 1); }
  else {
    const thrown = p.turned || p.thrown > 4.5 || p.peak > 1.05;
    squat = ease(0.25, 0.7, low); glove = thrown ? 0 : (1 - squat) * (1 - ease(0, 0.4, -low)) * ease(20, 65, held);
  }
  if (p.dab > 0) { const d = clamp(p.dab, 0, 1); squat *= 1 - d; glove += (1 - glove) * d; } // balance lost: the hand goes down to catch it
  const grab = squat * ease(0.8, 1, squat) * ease(45, 75, p.holdT == null ? 0 : held) * (p.turned || Math.abs(p.slideV || 0) > 3 ? 0 : 1);
  mixed.grab = grab; mixed.squat = squat - grab; mixed.glove = glove; mixed.stand = Math.max(0, 1 - squat - glove);
  return mixed;
}

/** Where the rider's weight hangs off the board, -1 heels .. 1 toes. It goes first and the board answers it. s.wt says so (signed like s.slide); without it, the
    shoulders do until the slide has opened. */
export const weightOf = (p) => -stanceOf(p) * (p.fakie ? -1 : 1) * clamp(p.wt ?? (p.sh || 0) * 0.8 * (1 - ease(0.05, 0.5, Math.abs(p.slide || 0))), -1, 1);

/** 0..1: how far a slide held too long has got away from the rider (s.creep, rad). A spin thrown on purpose is never late. */
export const lateness = (p) => (p.creep > 0 && !p.spun && !p.letGo && !p.hung ? ease(0.04, 0.5, p.creep) : 0);

/** more: draw between the poses and tracks of frames.js as well. */
export function createRig(more = false) {
  return { rich: more, coarse: false, stillT: 0, landT: 9, hard: 0, sink: 0, grabT: 0, upT: 0, walk: null, onFoot: 0, move: '', moveT: 0, turnNo: 0, seed: 0, hold: 'arm', q: new Float32Array(N), v: new Float32Array(N), goal: new Float32Array(N), j: new Float32Array(JOINTS * 3), fresh: true, clock: 0,
    twist: 0, twistV: 0, look: 0, dip: 0, dipV: 0, surge: 0, surgeV: 0, lean: 0, leanV: 0, y: 0, vy: 0, speed: 0, slideV: 0, brake: 0, load: 0, thrown: 0, stroke: 0, phase: 0, force: 0.6, kick: 9, fromX: 0, fromOn: 1, footX: 0, footOn: 1, sit: undefined, sliding: false, air: false, holdSim: 0, slideT: 0,
    arm: 0, armV: 0, rate: 0, elbow: new Float32Array(6), arms: new Float32Array(12), still: true, dt: 0, after: 9, tuck: 0, turned: 0, more: false, catching: 0, caught: 0, pitch: 0, offX: 0, offT: 0, offBal: 0, strayX: 0, strayZ: 0 };
}

/* spring stiffness and damping of each channel: feet are quick and dead, legs firm, the chest slower, the arms last. A foot turns on the board slower than it steps */
const STIFF = new Float32Array(N).fill(230), DAMP = new Float32Array(N).fill(24);
const tune = (a, b, k, d) => { for (let i = a; i < b; i++) { STIFF[i] = k; DAMP[i] = d; } };
tune(HIP, HIP + 3, 200, 26); tune(CHEST, CHEST + 3, 120, 20); tune(HYAW, HYAW + 1, 220, 24); tune(CYAW, CYAW + 1, 130, 19); tune(FN, HN, 800, 54); tune(HN, GX, 100, 17); tune(FN + YAW, FN + YAW + 1, 170, 24); tune(FT + YAW, FT + YAW + 1, 170, 24); tune(GX, N, 300, 34);
for (const i of [HN + GROUND, HN + GRAB, HT + GROUND, HT + GRAB]) tune(i, i + 1, 160, 26);

const acc = new Float32Array(N); let total = 0;
const add = (name, w) => { if (w <= 0) return; const k = KEY[name]; for (let i = 0; i < N; i++) acc[i] += k[i] * w; total += w; };
/** Put `w` of a pose over what is there. */
const over = (name, w) => { if (w <= 0) return; const k = KEY[name], g = total || 1; for (let i = 0; i < N; i++) acc[i] = (acc[i] / g) * (1 - w) + k[i] * w; total = 1; };

/** A row of poses as one smooth movement: through every pose without stopping at it, never past the two it is between, and at rest where two in a row are the same.
    loop: how long until it starts over. */
function row(keys, loop = 0) {
  const n = keys.length, t = keys.map((k) => k[0]), k = keys.map((x) => { if (!KEY[x[1]]) throw new Error(`no pose ${x[1]}`); return KEY[x[1]]; }), m = k.map(() => new Float32Array(N));
  for (let a = 0; a < n; a++) for (let i = 0; i < N; i++) {
    if (!loop && (a === 0 || a === n - 1)) continue; const b = (a + n - 1) % n, c = (a + 1) % n, h0 = t[a] - t[b] + (a ? 0 : loop), h1 = t[c] - t[a] + (c ? 0 : loop), d0 = (k[a][i] - k[b][i]) / h0, d1 = (k[c][i] - k[a][i]) / h1;
    if (d0 * d1 > 0) m[a][i] = (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1); // the slope that cannot overshoot
  }
  return { t, k, m, loop };
}
const ROW = {}; for (const k in TRACKS) ROW[k] = row(TRACKS[k].keys, TRACKS[k].loop);
const at = new Float32Array(N);
/** The body at moment x of a row, into `at`. */
function sample(r, x) {
  const { t, k, m, loop } = r, n = t.length; if (loop) x = t[0] + (((x - t[0]) % loop) + loop) % loop; else x = clamp(x, t[0], t[n - 1]);
  let a = n - 1; while (a > 0 && t[a] > x) a--; const c = (a + 1) % n, h = c ? t[c] - t[a] : loop; if (!h) { at.set(k[a]); return; }
  const u = clamp((x - t[a]) / h, 0, 1), u2 = u * u, u3 = u2 * u, A = 2 * u3 - 3 * u2 + 1, B = (u3 - 2 * u2 + u) * h, C = 3 * u2 - 2 * u3, D = (u3 - u2) * h, p0 = k[a], p1 = k[c], m0 = m[a], m1 = m[c];
  for (let i = 0; i < N; i++) at[i] = p0[i] * A + m0[i] * B + p1[i] * C + m1[i] * D;
}
/** Put `w` of a row at moment x over what is there; or add only what it changes against just riding, so that it goes with any height. */
function lay(r, x, w) { if (w <= 0) return; sample(r, x); const g = total || 1; for (let i = 0; i < N; i++) acc[i] = (acc[i] / g) * (1 - w) + at[i] * w; total = 1; }
function shift(r, x, w) { if (w <= 0) return; sample(r, x); const g = total || 1; for (let i = 0; i < N; i++) acc[i] = acc[i] / g + (at[i] - KEY.ride[i]) * w; total = 1; }
/* the moves on foot as rows, every key frame included */
const STEPS = {}; for (const k in MOVES) { const m = MOVES[k]; m.id = k; if (m.keys) { const own = m.stride && m.more ? m.more : m.keys, end = m.stride ? 1 : m.time; STEPS[k] = row(m.loop && own[own.length - 1][0] >= end ? own.slice(0, -1) : own, m.loop ? end : 0); } }
const midway = (x) => 4 * x * (1 - x); // 0 at both ends of a change from one pose to another, 1 half way

/** Any height, riding straight: standing tall from s.low -0.6 down, riding at 0, leaning forward at 0.3, crouched from 0.6. The last step down, into the tuck, is on top of this. */
function height(low) {
  over('tall', ease(0.03, 0.6, -low)); if (low <= 0) return;
  over('lean', clamp(low / 0.3, 0, 1)); over('crouch', clamp((low - 0.3) / 0.3, 0, 1));
}

/* the two keys around time t of a move, blended over what is there */
function keys(m, t, w) {
  const k = m.keys, end = m.stride ? 1 : m.time; let i = k.length - 1; while (i > 0 && k[i][0] > t) i--;
  const a = k[i], b = k[i + 1] || (m.loop ? k[0] : a), span = (k[i + 1] ? b[0] : end) - a[0], u = span > 0 ? clamp((t - a[0]) / span, 0, 1) : 0; over(a[1], w); over(b[1], w * ease(0, 1, u));
}
const blendFew = (m, t, w) => { if (w <= 0) return; if (w >= 1) { keys(m, t, 1); return; } const was = Float32Array.from(acc), wasT = total || 1; keys(m, t, 1); for (let i = 0; i < N; i++) acc[i] = acc[i] * w + (was[i] / wasT) * (1 - w); total = 1; };
/** What a body on foot is doing. Walking comes from the steps, everything else runs on its own clock and lies over it. */
function onFoot(mem, p, dt) {
  const w = mem.walk, walk = MOVES.walk, id = typeof p.id === 'number' ? p.id : 7; let name = MOVES[p.move] ? p.move : mem.move && !p.move ? mem.move : 'walk';
  if (name !== mem.move) { mem.move = name; mem.moveT = 0; mem.turnNo = id % 11; mem.seed = id; } else mem.moveT += dt;
  let m = MOVES[name]; w.goAhead = m.feet && w.v < 0.3 ? m.feet[0] : 0; w.goHalf = m.feet ? m.feet[1] : 0.095; const holds = m.hold || CARRY; mem.hold = holds[id % holds.length];
  const pace = ease(0.15, 0.7, w.v), go = m.stride ? 1 : 0, rich = mem.rich && !mem.coarse, blendKeys = (m, t, w) => (rich ? lay(STEPS[m.id], t, w) : blendFew(m, t, w)); blendKeys(MOVES[walk.still], (mem.clock + id) % MOVES[walk.still].time, 1);
  if (m.pick) { const pick = (mem.rich && m.more) || m.pick; m = MOVES[pick[(mem.turnNo * 5 + mem.seed) % pick.length]]; if (mem.moveT > m.time) { mem.moveT = 0; mem.turnNo++; } }
  if (!go) blendKeys(m, m.loop ? mem.moveT % m.time : Math.min(mem.moveT, m.time), 1);
  if (pace > 0) { const slow = go ? pace : pace * 0.55; blendKeys(walk, w.phase, slow); blendKeys(MOVES[walk.fast], w.phase, slow * w.run); if (w.run > 0) acc[HIP + 1] += 0.06 * w.run * Math.abs(Math.cos(w.phase * 2 * Math.PI)); }
  const g = total || 1; for (let i = 0; i < N; i++) acc[i] /= g; total = 1;
  // the hand with the board, b. Picking it up the body dips and the hand goes to meet it
  const h = HOLDS[mem.hold].hand, s = HOLDS[mem.hold].swing, c = p.bare ? 0 : w.carry, dip = Math.sin(Math.PI * c); for (let i = 0; i < 3; i++) { const swing = i === 2 ? (acc[HT + 2] - 0.04) * s : 0; acc[HT + i] += (h[i] + swing - acc[HT + i]) * c; }
  acc[HIP + 1] -= 0.09 * dip; acc[CHEST] += 0.14 * dip; acc[HT + 1] -= 0.06 * dip; mem.goal.set(acc);
}
/* the feet of walk.js, in the frame of the body: [ahead, up, toes, heel lift, turn] */
const step = new Float32Array(5);
function footOf(mem, i, scale, zs) { const w = mem.walk, f = w.foot[i], dx = f.x - w.x, dz = f.z - w.z, c = Math.cos(w.h), n = Math.sin(w.h); step[0] = (c * dx + n * dz) / scale; step[1] = (f.y - w.y) / scale; step[2] = (c * dz - n * dx) / scale * zs; step[3] = f.heel; step[4] = wrap(f.h - w.h) * zs; return step; }

const HEELS = 0.04; // where the chest sits toward the toes in a heelside turn: with the body's own lean, 9 to 15 degrees into the turn
/** Which key poses the physics asks for right now, into mem.goal (board frame). Returns the angle from the way of travel to the leading end of the board, as drawn. */
function aim(mem, p, name, drawn) {
  acc.fill(0); total = 0;
  const eff = stanceOf(p) * (p.fakie ? -1 : 1), lead = p.fakie ? -1 : 1, side = drawn * eff > 0 ? -1 : 1, wide = Math.abs(drawn);
  const rich = mem.rich && !mem.coarse, id = typeof p.id === 'number' ? p.id : 0;
  if (rich && name in OWN) { add('ride', 1); OWN[name](mem, p, id); }
  else if (name === 'bail') add(mem.up ? 'getUp' : 'brace', 1);
  else if (name === 'air') add('air', 1);
  else if (name === 'manual') add('manual', 1);
  else if (name === 'stopped') add('stopped', 1);
  else if (name === 'block') add('block', 1);
  else {
    // a crouch with the shoulders winding up, or one that has just caught a slide, is a loaded stance with the arms free, not a speed tuck
    const free = Math.max(p.sh != null ? ease(0.4, 0.75, Math.abs(p.sh - (p.slide || 0))) : 0, 1 - ease(0.35, 0.9, mem.after)), high = p.low == null ? 1 : clamp((p.low - 0.6) / 0.35, 0, 1), tuck = Math.min(p.tuck ?? (name === 'tuck' ? 1 : 0), high) * (1 - free), low = Math.max(p.crouch || 0, ease(0, 0.9, p.low || 0) * 0.9);
    add('ride', 1); if (rich) rolling(mem, p, eff, tuck, name, id); else height(p.low || 0); over('coil', Math.max(p.crouch || 0, low * free)); over('tuck', ease(0.05, 0.9, tuck) * (name === 'push' ? 0 : 1)); if (rich && name !== 'push') { over('tuckIn', 0.8 * midway(ease(0.05, 0.9, tuck))); over('popReady', ease(0.15, 0.8, p.crouch || 0) * (1 - ease(0.05, 0.3, wide))); }
    // winding the shoulders up loads the legs too, and so does a hard carve
    const wound = p.sh != null && !p.slide ? Math.max(ease(0.35, 0.95, Math.abs(p.sh)), ease(3, 8, Math.abs(p.pow || 0))) : 0;
    over('coil', Math.max(wound * 0.85, mem.load, Math.abs(p.lean || 0) * 0.6) * (1 - tuck * 0.7) * (p.speed > 2 ? 1 : 0));
    over('brakeT', ease(0, 1, airBrake(p)) * (name === 'push' ? 0 : 1 - low * 0.7));
    // low with the shoulders wound up: a slide is coming, so the hands go in front. Higher up, or straight ahead, they do not
    mem.tuck = tuck; over('ready', p.sh != null && !p.slide ? ease(0.45, 0.75, p.low || 0) * ease(0.3, 0.6, Math.abs(p.sh)) * 0.9 : 0);
    const slide = p.state === STATE.SLIDE ? Math.max(ease(0.05, 0.4, wide), clamp(p.dab || 0, 0, 1)) : ease(0.2, 0.6, wide);
    if (slide > 0) {
      const m = slideStyle(p, mem.sit), s = side > 0 ? 'toe' : 'heel', late = lateness(p), down = Math.max(ease(0.15, 0.6, wide), clamp(p.dab || 0, 0, 1)); const { stand, squat, grab, glove } = m;
      const was = Float32Array.from(acc), wasT = total || 1; acc.fill(0); total = 0;
      add(`${s}Stand`, stand); add(`${s}Squat`, squat); add(`${s}Grab`, grab); add(`${s}Glove`, glove * down); add(`${s}Squat`, glove * (1 - down));
      over(`${s}Late`, late * 0.9); over(`${s}Held`, p.hung ? 0.8 * (1 - glove) * (1 - squat - grab) : 0);
      if (rich) { over(`${s}Half`, 0.85 * midway(Math.min(1, squat + grab)) * (1 - glove) * (p.hung ? 0 : 1)); over(`${s}Drop`, 0.85 * midway(glove) * down * (p.dab > 0 ? 0 : 1)); }
      for (let i = 0; i < N; i++) acc[i] = (acc[i] / total) * slide + (was[i] / wasT) * (1 - slide); total = 1;
      if (rich) over(`${s}Tip`, 0.7 * midway(slide) * stand * (1 - late)); // just as the wheels let go
    }
    // the rise that takes the weight off the wheels: from the physics, or for a third of a second as the slide starts
    const rise = p.light != null ? p.light : p.state === STATE.SLIDE && mem.slideT < 0.34 ? Math.sin((mem.slideT / 0.34) * Math.PI) : 0;
    if (rise > 0 && !(p.dab > 0)) { const low1 = p.state === STATE.SLIDE ? Math.max(slideStyle(p, mem.sit).stand, mem.thrown) : 1; over('rise', ease(0, 0.75, rise) * (0.35 + 0.5 * low1) * (p.shV != null ? 0.55 + 0.45 * mem.thrown : 1)); } // eased into, the body only floats up a little
    if (p.press > 0 && p.state === STATE.SLIDE) { const w = clamp(p.press, 0, 1); acc[HIP + 1] -= 0.13 * w * total; acc[HN + 1] += 0.10 * w * total; acc[HT + 1] += 0.10 * w * total; } // the weight lands: the knees take it and the arms float
    over('coil', mem.caught * 0.8); // the crouch that catches a spin
    if (rich && mem.landT < 0.6 && name !== 'push') lay(ROW.land, mem.landT, mem.hard * (1 - ease(0.3, 0.6, mem.landT)) * (1 - 0.6 * slide));
  }
  const g = total || 1; for (let i = 0; i < N; i++) acc[i] /= g;
  if (name === 'push') pushStroke(p, eff, mem); else mem.stroke = 0;
  if (name === 'manual' && !rich) { acc[HIP] -= (p.bal || 0) * 0.08; acc[CHEST] += (p.bal || 0) * 0.12; }
  if (name === 'air' && p.vAir != null && !rich) { // knees come up under the rider at the top, legs reach for the landing
    const rise = p.vAir - (p.gvy || 0), top = 1 - clamp(Math.abs(rise) / 3.2, 0, 1), reach = clamp((-rise - 1.5) / 3, 0, 1);
    acc[HIP + 1] += 0.08 - 0.22 * top + 0.08 * reach; acc[CHEST] += 0.05 * top; acc[HN + 1] += 0.14 * (1 - top) - 0.1 * reach; acc[HT + 1] += 0.1 * (1 - top);
  }
  if (p.grab && name === 'air' && !rich) airGrab(p.grab);
  if (p.trick && !(rich && name === 'air')) { const lift = Math.sin(Math.PI * clamp(p.flip || 0, 0, 1)); for (const i of [FN, FT]) { acc[i + 1] += 0.2 * lift; acc[i + 2] -= 0.05 * lift; acc[i + ON] = 1 - lift; } }

  // the board leans the rider: into a carve, and uphill in a slide, against the way it is dragged. Everything else keeps the weight over it (balance, in solve)
  const riding = name !== 'bail' && name !== 'air' && name !== 'stopped' && name !== 'block', sn = riding ? Math.sin(wide) : 0, carve = riding && name !== 'push' ? clamp(-eff * (p.lean || 0), -0.6, 0.6) * (1 - sn) : 0; // carve: + to the toes
  const wt = riding && name !== 'push' ? weightOf(p) * ease(1.5, 4, p.speed || 0) : 0, ahead = wt * (1 - sn), put = ahead * (1 - 0.6 * ease(0.1, 0.6, mem.tuck)); // ahead: weight already moved that the board has not answered yet
  const k = (0.03 + 0.05 * clamp((p.speed || 0) / 14, 0, 1)) * (p.wt != null ? 0.6 + 0.6 * Math.abs(wt) : 1), ux = -Math.cos(wide) * sn, ut = side * sn, hand = Math.min(1, acc[HN + GROUND] + acc[HT + GROUND]);
  mem.offX = ux * k * 0.5 * lead; mem.offT = ut * k * (1 + 1.5 * hand) + put * 0.11; if (hand > 0.05) acc[GX] += ux * 0.12;
  if (p.off) { const o = Math.tan(clamp(p.off, 0, 0.7)) * 0.7; mem.offX += ux * o * lead; mem.offT += ut * o; } // a body that leans back against the wheels' push (skater/slide.js, beta)
  // hips go into the carve first and the chest stays above the board
  acc[HIP + 2] += carve * 0.10 + put * 0.13; acc[CHEST + 2] -= carve * 0.16 + put * 0.10;
  // the torso goes into the turn on either edge (with the key frames only, createRig(true): the page's `morePoses` is the one switch for all of it). On the toes the poses do that; on the heels they sit the chest forward over the toes, out of the turn, so it is brought back
  const hold = mem.rich && riding && name !== 'push' ? 1 - ease(0.05, 0.3, wide) : 0, heels = hold * ease(0, 0.12, -carve); acc[CHEST + 2] += (HEELS - acc[CHEST + 2]) * heels;
  // low down the back is nearly flat, and it reaches forward into the turn as far to the heels as to the toes
  const into = hold * Math.max(mem.tuck, ease(0.45, 0.8, p.low || 0)) * ease(0, 0.12, Math.abs(carve));
  if (into > 0) { acc[CHEST] += (0.40 - acc[CHEST]) * into; acc[CHEST + 1] += (0.16 - acc[CHEST + 1]) * into; acc[CHEST + 2] += (0.02 + carve * 0.36 - acc[CHEST + 2]) * into; }
  if (riding) { feet(p, carve, side, sn); counter(ut * 0.35 + carve * 0.8 + put * 0.22, 1 - Math.max(ease(0.1, 0.6, mem.tuck), airBrake(p) * 0.7)); if (airBrake(p) > 0 && name !== 'push') steady(mem, p, carve); }
  // turn it from the travel frame into the board's: riding switch swaps which limb is on the nose
  const q = mem.goal; q.set(acc);
  if (lead < 0) {
    for (const i of [HIP, CHEST, GX]) q[i] = -acc[i];
    q[HYAW] = Math.PI - acc[HYAW]; q[CYAW] = Math.PI - acc[CYAW];
    for (let i = 0; i < 7; i++) { q[FN + i] = acc[FT + i]; q[FT + i] = acc[FN + i]; }
    for (let i = 0; i < 5; i++) { q[HN + i] = acc[HT + i]; q[HT + i] = acc[HN + i]; }
    for (const i of [FN, FT]) { q[i] = -q[i]; q[i + YAW] = Math.PI - q[i + YAW]; }
  }
  return eff;
}

/* what replaces the single pose of the first version, by what the rider is doing */
const OWN = {
  /* an ollie or a launch by how fast the board rises or falls, then the flip, the grab or the spin over it */
  air(mem, p) {
    const u = p.vAir == null ? 0 : (0.6 - (p.vAir - (p.gvy || 0))) / 3.2; lay(p.popped === false ? ROW.launch : ROW.ollie, u, 1); // a little early, because the body follows its goal a little late
    over('spinTight', 0.85 * ease(3, 8, Math.abs(p.spinV || 0)) * (1 - ease(0.45, 0.9, u)) * (p.trick || p.grab ? 0.4 : 1));
    const f = ROW[`flip${p.trick}`], g = ROW[`grab${p.grab}`], t = clamp((p.flip || 0) + 0.05, 0, 1);
    if (p.trick && f) lay(f, t, ease(0, 0.12, t) * (1 - ease(0.86, 1, t))); if (p.grab && g) lay(g, mem.grabT, 1);
  },
  manual(mem, p) { lay(ROW.manual, p.bal || 0, 1); },
  stopped(mem, p, id) { lay(ROW.still, mem.stillT + (id % 9) * 2.7, 1); },
  block(mem, p, id) { lay(p.gesture === 2 || p.gesture === 'finger' ? ROW.finger : ROW.palm, mem.clock + id * 0.37, 1); },
  bail(mem) { if (mem.up) lay(ROW.getUp, mem.upT, 1); else over('brace', 1); },
};
/** Rolling along: the height, small shifts of weight when nothing else is going on, and the lean of a carve on either edge. */
function rolling(mem, p, eff, tuck, name, id) {
  const low = clamp(p.low || 0, -0.6, 0.6); lay(ROW.height, low, 1); if (name === 'push') return;
  const lean = clamp(-eff * (p.lean || 0), -0.8, 0.8), busy = Math.max(ease(0.05, 0.3, Math.abs(low)), ease(0.03, 0.2, Math.abs(lean)), ease(0.1, 0.4, Math.abs(p.sh || 0)), ease(0.05, 0.3, airBrake(p)), ease(0.02, 0.2, p.crouch || 0));
  shift(ROW.roll, mem.clock + (id % 7) * 1.3, 1 - busy);
  shift(lean > 0 ? ROW.toeCarve : ROW.heelCarve, Math.abs(lean), (1 - 0.6 * ease(0.1, 0.6, Math.abs(low))) * (1 - tuck) * ease(1.5, 4, p.speed || 0) * (1 - ease(0.05, 0.3, Math.abs(p.slide || 0))));
}

/** The front foot stands at 45 degrees. The back one pivots on its ball: straight across for the heels, and for the toes turned from 45 to 25 degrees off
    the nose as the slide opens. In a fast spin both come square, because the front foot is about to be the back one. */
function feet(p, carve, side, sn) {
  const y = FT + YAW, on = acc[FT + ON] * acc[FN + ON]; if (on < 0.5) return;
  if (side > 0 && sn > 0) acc[y] += (RAD * (45 - 20 * ease(0.35, 0.95, sn)) - acc[y]) * ease(0.1, 0.4, sn);
  acc[y] += carve > 0 ? (52 * RAD - acc[y]) * ease(0.05, 0.4, carve) : (90 * RAD - acc[y]) * ease(0.05, 0.4, -carve); acc[FT + HEEL] += 0.05 * ease(0.1, 0.4, carve);
  const spin = ease(2.5, 6, Math.abs(p.slideV || 0)); acc[y] += (82 * RAD - acc[y]) * spin; acc[FN + YAW] += (72 * RAD - acc[FN + YAW]) * spin;
}
/** Arms against a lean: off is how far the body hangs off the board, + to the toes. The hands go the other way, and out. */
function counter(off, w) {
  const a = Math.min(0.4, Math.abs(off)) * w; if (a < 0.01) return;
  for (const [i, m] of [[HN, 0.8], [HT, 1]]) { const f = (1 - acc[i + GROUND]) * (1 - acc[i + GRAB]) * m; acc[i] += a * 0.34 * f; acc[i + 1] += a * 0.2 * f; acc[i + 2] -= clamp(off, -0.4, 0.4) * w * 0.4 * f; }
}

/** How far the rider stands up into the wind to slow down, 0..1 (s.airbrake, when the physics says so). */
const airBrake = (p) => clamp(p.airbrake || 0, 0, 1);
/** Arms out in the wind are never quite still: one dips as the other lifts, more with speed, and they tip against a carve. */
function steady(mem, p, carve) {
  const w = airBrake(p) * (1 - ease(0.05, 0.4, Math.abs(p.slide || 0))), t = mem.clock + (typeof p.id === 'number' ? p.id * 1.7 : 0), a = 0.035 * clamp((p.speed || 0) / 14, 0, 1);
  const d = (Math.sin(t * 4.1) * 0.6 + Math.sin(t * 6.7 + 1) * 0.4) * a * w + carve * 0.25 * w; acc[HN + 1] += d; acc[HT + 1] -= d;
}

/** A push. One foot steps off, meets the road beside the front foot, sweeps back, trails and comes home to the tail, while the front leg carries the weight.
    s.kick runs 0..1 through it: the foot is on the road from PLANT to LEAVE. s.kickF 0..1 is how hard: an easy kick is short and upright, a hard one is sunk deep into
    the front knee, reaches far ahead and drives far behind. The hardest follow through: the leg stays out behind for a beat with the chest tipped forward against it, one
    long line over the standing leg. That beat runs on mem.phase, which lags s.kick and finishes after it (see followThrough). */
export const PLANT = 0.14, LEAVE = 0.55;
const HOLD = 0.74, strong = (f) => ease(0.6, 1, f);
/** How far through the stroke the body is, and whether it is still in one after the physics has finished. Anything else the rider does cuts it short. */
function followThrough(mem, p, name, dt) {
  if (name === 'push') {
    const t = p.kick || mPhase, f = clamp(p.kickF ?? 0.6, 0, 1), fresh = !(t >= mem.kick); mem.kick = t; mem.force = fresh ? f : mem.force + (f - mem.force) * (1 - Math.exp(-dt * 14)); // the swipe may still be going, and the kick grows with it
    const u = t < LEAVE ? t : LEAVE + (t - LEAVE) * (1 - (1 - (HOLD - LEAVE) / (1 - LEAVE)) * strong(mem.force)); mem.phase = fresh ? u : Math.max(mem.phase, u); return name; }
  mem.kick = 9;
  const busy = name !== 'ride' || (p.low || 0) > 0.25 || Math.abs(p.slide || 0) > 0.05 || Math.abs(p.sh || 0) > 0.35 || Math.abs(p.lean || 0) > 0.45 || airBrake(p) > 0.2;
  if (busy || !(mem.phase > LEAVE)) { mem.phase = 0; return name; }
  mem.phase += dt * 0.8; if (mem.phase >= 1) { mem.phase = 0; return name; } return 'push';
}
function pushStroke(p, eff, mem) {
  const t = clamp(mem.phase, 0, 0.999), f = mem.force, far = strong(f), right = (p.foot ?? -eff) > 0, front = right === eff > 0, fi = front ? FN : FT, st = front ? FT : FN; // goofy: the right foot is in front
  const ahead = 0.17 + 0.17 * f, behind = -0.18 - 0.52 * f, home = front ? 0.25 : -0.22, side = front ? -0.22 : 0.22, off = ease(0, PLANT, t), k = clamp((t - PLANT) / (LEAVE - PLANT), 0, 1), back = ease(LEAVE + 0.08 + (HOLD - LEAVE - 0.08) * far, 0.97, t); // k: the sweep; back: the way home
  const sink = ease(0, PLANT + 0.1, t) * (1 - ease(LEAVE + (HOLD - LEAVE) * far, 1, t)), drive = Math.sin(k * Math.PI) * (t < LEAVE ? 1 : 0), trail = ease(LEAVE - 0.03, LEAVE + 0.1, t) * (1 - ease(0.72, 1, t)), long = far * ease(LEAVE - 0.06, LEAVE + 0.07, t) * (1 - ease(HOLD, 0.95, t));
  // the weight is over the front foot, and goes down into that knee and forward over it. Following through, the standing leg pushes up and the chest tips to balance the other
  acc[HIP] = 0.03 + (0.04 + 0.05 * f) * sink + 0.03 * long; acc[HIP + 1] = 0.91 - (0.07 + 0.13 * f) * sink - 0.03 * f * drive + 0.10 * long; acc[HIP + 2] = (front ? -0.05 : 0.05) * sink; acc[CHEST] = 0.10 + (0.08 + 0.20 * f) * sink + 0.05 * f * k * sink + 0.12 * long; acc[CHEST + 1] = 0.44 - 0.27 * long; acc[CHEST + 2] = 0.03 * (1 - sink);
  const swing = (0.5 - k) * sink * (0.35 + 0.65 * f); // arms and shoulders go against the leg
  acc[HYAW] = 0.9 - 0.72 * sink; acc[CYAW] = 0.75 - 0.58 * sink + (front ? -1 : 1) * swing * 0.45;
  acc[st] = front ? -0.04 : 0.17; acc[st + 1] = DECK; acc[st + 2] = 0; acc[st + HEEL] = 0; acc[st + YAW] = 0.78 - 0.5 * sink; acc[st + ON] = 1; acc[st + KNEE] = 0;
  if (t < mem.stroke) { mem.fromX = mem.footX; mem.fromOn = mem.footOn; } else if (!mem.stroke) { mem.fromX = home; mem.fromOn = 1; } mem.stroke = t || 1e-3; // pushing again before the foot is home: it swings straight through to the next one
  const x = t < PLANT ? mem.fromX + (ahead - mem.fromX) * off : behind - 0.10 * long + (ahead - behind) * (1 - k), x1 = x + (home - x) * back, on = t < PLANT ? mem.fromOn * (1 - off) : back; mem.footX = x1; mem.footOn = on;
  acc[fi] = x1; acc[fi + 1] = (t < PLANT ? DECK * mem.fromOn * (1 - off * off) + (1 - mem.fromOn) * 0.10 * Math.sin(off * Math.PI) : DECK * back) + (0.08 + 0.20 * f) * trail + 0.22 * long + 0.09 * Math.sin(back * Math.PI); acc[fi + 2] = side * (1 - on * on) * (1 - 0.45 * long);
  acc[fi + HEEL] = t < PLANT ? 0.02 : 0.03 + (0.07 + 0.07 * f) * k * (1 - back); acc[fi + YAW] = 0.1 + 1.15 * on * on; acc[fi + ON] = on > 0.97 ? 1 : 0; acc[fi + KNEE] = 0;
  const same = front ? HN : HT, other = front ? HT : HN; // the hand on the pushing side goes forward as the foot goes back. Elbows stay bent and by the ribs
  for (const [h, w] of [[same, -swing], [other, swing]]) { acc[h] = 0.04 + 0.05 * f * sink; acc[h + 1] = -0.31 + (0.03 + 0.16 * Math.abs(w)) * sink; acc[h + 2] = 0.20 + w * 0.42 - 0.04 * long; }
}
let mPhase = 0;

const GRABS = { 10: ['T', 0.02, 1], 11: ['L', 0.0, -1], 12: ['L', 0.40, 0], 13: ['T', -0.40, 0] }; // indy, melon, nose, tail: which hand, where along the board, which edge
function airGrab(id) { const g = GRABS[id] || GRABS[10], i = g[0] === 'L' ? HN : HT; acc[i + GRAB] = 1; acc[RAIL] = g[2]; acc[HIP + 1] -= 0.2; acc[CHEST + 1] = 0.36; acc[CHEST + 2] += g[2] >= 0 ? 0.08 : -0.02; const o = i === HN ? HT : HN; acc[o + 1] = 0.22; }

const ride = new Float32Array(N);
/** Move the body by dt. name: what the rider is doing (poseName in entities.js). drawn: the drift angle as drawn. p.id seeds small differences between people. */
export function stepRig(mem, p, name, dt, drawn = p.slide || 0) {
  const y = p.y + (p.air || 0), inAir = p.state === STATE.AIR, sliding = p.state === STATE.SLIDE, slideV = p.slideV || 0;
  mem.clock += dt; mPhase = (mem.clock * 1.3) % 1;
  if (sliding && !mem.sliding) mem.slideT = 0; else mem.slideT = p.holdT != null && sliding ? p.holdT / 60 : mem.slideT + dt;
  if (!sliding && mem.sliding && !inAir) mem.load = 0.8; // the wheels grip again and the legs take it: a deep bend, then up
  mem.after = sliding ? 0 : mem.after + dt;
  // clocks of the key frames: since the wheels touched down, a grab was taken, the rider began to get up, the board stood still
  if (inAir) { mem.landT = 9; if (p.vAir != null) mem.sink = (p.gvy || 0) - p.vAir; } else { if (mem.air && !mem.fresh) { mem.landT = 0; mem.hard = 0.25 + 0.75 * ease(1.5, 6.5, mem.sink); } else mem.landT += dt; }
  mem.grabT = p.grab ? mem.grabT + dt : 0; mem.upT = mem.up && p.state === STATE.BAIL ? mem.upT + dt : 0; mem.stillT = p.state === STATE.STOPPED ? mem.stillT + dt : 0;
  // a spin is caught by crouching into it: from broadside on, when the board is not going round again, until the wheels have hold
  const caughtIt = p.turned && p.turned !== mem.turned && !p.more && sliding && !mem.fresh; mem.turned = p.turned || 0; if (caughtIt || (mem.more && !p.more && p.turned)) mem.catching = 0.32; mem.more = !!p.more;
  mem.catching = Math.max(0, mem.catching - dt); mem.caught += ((mem.catching > 0 ? 1 : 0) - mem.caught) * (1 - Math.exp(-dt * (mem.catching > 0 ? 16 : 5)));
  mem.load *= Math.exp(-dt * 4.5); if (mem.load < 0.01) mem.load = 0;
  if (sliding || p.sit == null) mem.sit = p.sit; // it says nothing between slides, so the way out keeps the last one
  mem.thrown = Math.max(mem.thrown * Math.exp(-dt * 1.6), ease(2.5, 7, Math.abs(p.shV || 0))); // a built-up release: the shoulders whipped round
  const walk = mem.walk && mem.walk.active ? mem.walk : null, foot = walk ? ease(0, 1, walk.on) : 0; mem.onFoot = foot;
  if (foot < 1) name = followThrough(mem, p, name, dt); else mem.phase = 0;
  const eff = foot < 1 ? aim(mem, p, name, drawn) : stanceOf(p); if (foot > 0) { if (foot < 1) ride.set(mem.goal); acc.fill(0); total = 0; onFoot(mem, p, dt); if (foot < 1) for (let i = 0; i < N; i++) mem.goal[i] = ride[i] + (acc[i] - ride[i]) * foot; } else mem.move = '';
  const q = mem.q, v = mem.v, goal = mem.goal;
  if (mem.fresh) { q.set(goal); mem.y = y; mem.speed = p.speed; mem.lean = p.lean || 0; mem.look = q[CYAW]; mem.stance = stanceOf(p); mem.slideV = slideV; mem.sliding = sliding; mem.air = inAir; }
  if (mem.stance !== stanceOf(p)) { mem.stance = stanceOf(p); q.set(goal); v.fill(0); } // changed in the menu: no passing through the board

  // what the motion does to a body with weight
  const vy = dt > 0 ? clamp((y - mem.y) / dt, -12, 12) : 0, lift = dt > 0 && !mem.fresh && !(mem.rich && !mem.coarse && inAir) ? (vy - mem.vy) / dt : 0, gain = dt > 0 ? (p.speed - mem.speed) / dt : 0;
  if (mem.air && !inAir) mem.dipV += 1.8; // landing
  const stop = dt > 0 ? (Math.abs(slideV) - Math.abs(mem.slideV)) / dt : 0; // a spin being caught: the shoulders brake it and swing the other way
  const caught = clamp(-stop / 90, 0, 1) * (mem.slideV < 0 ? -1 : 1) * (Math.abs(mem.slideV) > 1.5 ? 1 : 0);
  if (foot > 0 && !mem.fresh) { mem.air = false; }
  mem.brake += (caught - mem.brake) * (1 - Math.exp(-dt * (Math.abs(caught) > Math.abs(mem.brake) ? 40 : 7)));
  mem.y = y; mem.vy = mem.fresh ? 0 : vy; mem.speed = p.speed; mem.slideV = slideV; mem.sliding = sliding; mem.air = inAir;

  // the shoulders. Still, they hold the angle of a slide while the hips and board turn under them; thrown, they go first and pull the rest round
  const live = name !== 'bail' && name !== 'block' && name !== 'stopped';
  let twist = 0, rate = 0;
  if (live) {
    if (p.sh != null) twist = -eff * (p.sh - (p.slide || 0) - (p.spin || 0));
    if (p.brace == null) twist += eff * drawn * 0.35 * (p.turned ? 0.3 : 1); // a body that does not say where its shoulders are held
    twist += eff * drawn * 0.3 * lateness(p); // caught out: the chest is still facing where the slide began
    twist = clamp(twist + eff * mem.brake * 0.7, -1.15, 1.15); rate = clamp(p.shV || 0, -10, 10);
  }
  if (p.fakie) twist = -twist;
  const armGoal = clamp(-rate * 0.06, -0.6, 0.6) * ease(2, 6, Math.abs(rate)); // only a real throw swings the arms

  const steps = Math.max(1, Math.ceil(dt * (mem.coarse ? 40 : 90))), h = dt / steps, pushing = name === 'push';
  for (let n = 0; n < steps; n++) {
    for (let i = 0; i < N; i++) { v[i] += ((goal[i] - q[i]) * STIFF[i] - v[i] * DAMP[i]) * h; q[i] += v[i] * h; }
    if (p.dab > 0) for (let i = HN; i < RAIL; i++) q[i] += (goal[i] - q[i]) * Math.min(1, h * 30); // a hand put out to save a fall is quick
    mem.twistV += ((twist - mem.twist) * 260 - mem.twistV * 26) * h; mem.twist += mem.twistV * h;
    mem.armV += ((armGoal - mem.arm) * 90 - mem.armV * 9) * h; mem.arm += mem.armV * h;
    mem.leanV += (((p.lean || 0) - mem.lean) * 95 - mem.leanV * 11) * h; mem.lean += mem.leanV * h;
    mem.dipV += (clamp(lift, -40, 40) * 0.95 * (1 - foot) - mem.dip * 45 - mem.dipV * 9) * h; mem.dip = clamp(mem.dip + mem.dipV * h, -0.12, 0.34); // the knees take the road's ups and downs, so the hips and head hardly do
    mem.surgeV += (clamp(gain, -12, 12) * 0.9 - mem.surge * 110 - mem.surgeV * 13) * h; mem.surge = clamp(mem.surge + mem.surgeV * h, -0.16, 0.16);
  }
  mem.still = mem.fresh || mem.stance !== mem.was; mem.was = mem.stance; mem.dt = dt; mem.rate += (rate - mem.rate) * (1 - Math.exp(-dt * 16)); mem.fresh = false; // arms fly out over a few frames, not in one
  if (pushing || name === 'manual') for (const i of [FN, FT]) if (goal[i + ON] > 0.99 && q[i + ON] > 0.9) { q[i] = q[i] + (goal[i] - q[i]) * Math.min(1, dt * 14); }
  if (foot > 0) for (let i = 0; i < 2; i++) { const s = footOf(mem, i, mem.scale || 1, -stanceOf(p)), b = i ? FT : FN; for (let k = 0; k < 5; k++) q[b + k] += (s[k] - q[b + k]) * foot; q[b + ON] *= 1 - foot; if (foot === 1) for (let k = 0; k < 7; k++) v[b + k] = 0; } // straight from the steps: a foot on the ground does not lag
  solve(mem, p, name, drawn);
  if (p.body) p.body(mem, p, dt, drawn); // a body worked out some other way (pose.js, beta)
  return mem;
}

const P = (j, i, x, y, z) => { j[i * 3] = x; j[i * 3 + 1] = y; j[i * 3 + 2] = z; };
/** Two bones from joint a to joint c with the middle joint pushed toward (bx, by, bz). Moves c when it is out of reach. */
function bend(j, a, b, c, L1, L2, bx, by, bz) {
  const A = a * 3, B = b * 3, C = c * 3; let dx = j[C] - j[A], dy = j[C + 1] - j[A + 1], dz = j[C + 2] - j[A + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
  dx /= d; dy /= d; dz /= d; const max = (L1 + L2) * 0.995; if (d > max) { d = max; j[C] = j[A] + dx * d; j[C + 1] = j[A + 1] + dy * d; j[C + 2] = j[A + 2] + dz * d; }
  const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, L1 * L1 - along * along)), dot = bx * dx + by * dy + bz * dz;
  bx -= dot * dx; by -= dot * dy; bz -= dot * dz; let bl = Math.sqrt(bx * bx + by * by + bz * bz); if (bl < 1e-4) { bx = 0; by = 0; bz = 1; bl = 1; }
  j[B] = j[A] + dx * along + (bx / bl) * out; j[B + 1] = j[A + 1] + dy * along + (by / bl) * out; j[B + 2] = j[A + 2] + dz * along + (bz / bl) * out;
}

/** How far the weight has strayed from where it belongs: over the board, about 60% on the front foot, plus what the slide itself holds off it. Small shifts are left alone. */
const FRONT = 0.62, stray = [0, 0], slack = (d, free) => (d > free ? d - free : d < -free ? d + free : 0);
function balance(mem, name, lead, zs, hx, hz, bx, bz) {
  stray[0] = stray[1] = 0; if (name === 'air' && mem.rich) { mem.offBal *= Math.exp(-mem.dt * 14); stray[0] = mem.strayX * mem.offBal; stray[1] = mem.strayZ * mem.offBal; return stray; } // leaving the road out of a lean, the hips come free over a few frames, not in one
  mem.offBal = 1; mem.strayX = mem.strayZ = 0; if (name === 'bail' || name === 'air' || name === 'manual' || name === 'block') return stray;
  const q = mem.q, j = mem.j, n = q[FN + ON] * (lead > 0 ? FRONT : 1 - FRONT), t = q[FT + ON] * (lead > 0 ? 1 - FRONT : FRONT), sum = n + t; if (sum < 0.05) return stray;
  const A = J.ANKN * 3, B = J.ANKT * 3, toX = (q[FN] * n + q[FT] * t) / sum + mem.offX, toZ = (q[FN + 2] * n + q[FT + 2] * t) / sum * zs + mem.offT * zs, w = 1 / 0.76; // moving the hips moves all but the feet
  const x = hx + bx * 0.46 + ((j[A] + j[B]) / 2 - hx) * 0.24, z = hz + bz * 0.46 + ((j[A + 2] + j[B + 2]) / 2 - hz) * 0.24, k = w * Math.min(1, sum * 2) * (1 - 0.9 * Math.min(1, q[HN + GROUND] + q[HT + GROUND])); // a hand on the road carries some of it
  stray[0] = slack(x - toX, 0.03) * k; stray[1] = slack(z - toZ, 0.025) * k; mem.strayX = stray[0]; mem.strayZ = stray[1]; return stray;
}

/** An arm swings no faster than an arm can. Where a joint limit lets go of it on one side and takes it on the other, it would jump: instead it goes there a step
    at a time, each step kept inside the limits. Remembered against the trunk: t up the back, g out of the chest. */
const SWING = 15, ARM = [[J.SHN, J.ELBN, J.HANDN], [J.SHT, J.ELBT, J.HANDT]], AX = new Float32Array(9), got = new Float32Array(3);
const local = (j, a, b, L) => { const x = j[b] - j[a], y = j[b + 1] - j[a + 1], z = j[b + 2] - j[a + 2]; for (let i = 0; i < 3; i++) got[i] = (x * AX[i * 3] + y * AX[i * 3 + 1] + z * AX[i * 3 + 2]) / L; };
function steadyArms(mem, stance, quick, tx, ty, tz, gx, gy, gz) {
  const j = mem.j, m = mem.arms, most = (quick ? 9 : 1) * SWING * Math.max(mem.dt, 1 / 240); AX.set([tx, ty, tz, gx, gy, gz, ty * gz - tz * gy, tz * gx - tx * gz, tx * gy - ty * gx]);
  if (!mem.still) {
    let held = false;
    for (let s = 0; s < 2; s++) {
      const [S, E, H] = ARM[s], fx = j[H * 3] - j[E * 3], fy = j[H * 3 + 1] - j[E * 3 + 1], fz = j[H * 3 + 2] - j[E * 3 + 2]; let slow = false;
      for (let b = 0; b < 2; b++) {
        const L = b ? BONE.fore : BONE.upper, A = (b ? E : S) * 3, B = (b ? H : E) * 3, k = s * 6 + b * 3; local(j, A, B, L);
        const turn = Math.acos(clamp(got[0] * m[k] + got[1] * m[k + 1] + got[2] * m[k + 2], -1, 1));
        if (turn > most) { const t = Math.min(turn, 3), p = Math.sin(t - most) / Math.sin(t), q = Math.sin(most) / Math.sin(t); for (let i = 0; i < 3; i++) got[i] = m[k + i] * p + got[i] * q; const l = Math.hypot(got[0], got[1], got[2]) || 1; for (let i = 0; i < 3; i++) got[i] /= l; slow = true; }
        if (slow) for (let i = 0; i < 3; i++) j[B + i] = j[A + i] + (got[0] * AX[i] + got[1] * AX[3 + i] + got[2] * AX[6 + i]) * L;
        if (slow && !b) { j[H * 3] = j[E * 3] + fx; j[H * 3 + 1] = j[E * 3 + 1] + fy; j[H * 3 + 2] = j[E * 3 + 2] + fz; }
      }
      held = held || slow;
    }
    if (held) tameArms(j, stance);
  }
  for (let s = 0; s < 2; s++) for (let b = 0; b < 2; b++) { local(j, ARM[s][b] * 3, ARM[s][b + 1] * 3, b ? BONE.fore : BONE.upper); m.set(got, s * 6 + b * 3); }
}

/** Channels -> joints. The feet are placed first, on the board; the hips come down until both legs reach; hands on the road or the rail pull the chest after them. */
function solve(mem, p, name, drawn) {
  const q = mem.q, j = mem.j, zs = -stanceOf(p), lead = p.fakie && !mem.onFoot ? -1 : 1; // toes point to z * zs
  const pitch = mem.pitch * (1 - mem.onFoot), cp = Math.cos(pitch), sp = Math.sin(pitch), live = name !== 'bail';
  const foot = (i, ank, toe) => {
    const on = clamp(q[i + ON], 0, 1), x = q[i], yaw = q[i + YAW], heel = Math.max(0, q[i + HEEL]);
    let u = Math.max(0, q[i + 1]) + ANKLE; const bx = x * cp, by = u + x * sp; // on a tipped board the foot goes up with the deck
    const X = x + (bx - x) * on, U = u + (by - u) * on, cx = Math.cos(yaw), ct = Math.sin(yaw) * zs;
    const fwd = heel * 0.35; // the ball of the foot stays put when the heel comes up
    P(j, ank, X + cx * fwd - cx * 0.05, U + heel, q[i + 2] * zs + ct * fwd - ct * 0.05); P(j, toe, X + cx * 0.13, U - 0.045 + Math.max(0, -q[i + HEEL]) * 1.6 * (1 - on), q[i + 2] * zs + ct * 0.13);
  };
  foot(FN, J.ANKN, J.TOEN); foot(FT, J.ANKT, J.TOET);

  // hips
  const hy = q[HYAW] + mem.twist * 0.32; let hx = q[HIP] - mem.surge * 0.4 * lead, hu = Math.max(0.24, q[HIP + 1] - (live ? mem.dip : 0)), hz = q[HIP + 2] * zs;
  if (p.hips && live) { hu = Math.max(0.24, p.hips.up); hx += p.hips.along * lead; } // a body whose height comes from the physics (spikes/active_rider). Nothing in the game sends this
  if (p.wobble) hz += Math.sin(mem.clock * 15 + (p.id | 0)) * 0.09 * p.wobble;
  const sx = Math.sin(hy) * BONE.hip, sz = -Math.cos(hy) * zs * BONE.hip; // the nose-side hip, from the middle
  let bx = q[CHEST] - mem.surge * 0.7 * lead, bu = q[CHEST + 1], bz = q[CHEST + 2] * zs; const bl = BONE.spine / (Math.sqrt(bx * bx + bu * bu + bz * bz) || 1); bx *= bl; bz *= bl;
  const held = balance(mem, name, lead, zs, hx, hz, bx, bz); hx -= held[0]; hz -= held[1];
  const reach = () => { for (let n = 0; n < 4; n++) for (const [s, a] of [[1, J.ANKN], [-1, J.ANKT]]) {
    const dx = j[a * 3] - hx - s * sx, dy = j[a * 3 + 1] - hu, dz = j[a * 3 + 2] - hz - s * sz, d = Math.sqrt(dx * dx + dy * dy + dz * dz), max = (BONE.thigh + BONE.shin) * 0.985;
    if (d > max) { const k = (d - max) / d; hx += dx * k * 0.5; hu += dy * k; hz += dz * k * 0.5; } else if (d < NEAR) hu += NEAR - d; // a knee folds only so far
  } }; reach();

  // chest: the spine keeps its length whatever the blend says
  let cx = q[CHEST] - mem.surge * 0.7 * lead, cu = q[CHEST + 1], cz = q[CHEST + 2] * zs; let cl = BONE.spine / (Math.sqrt(cx * cx + cu * cu + cz * cz) || 1); cx = hx + cx * cl; cu = hu + cu * cl; cz = hz + cz * cl;
  const cy = hy + clamp(q[CYAW] + mem.twist - hy, -WAIST, WAIST), fx = Math.cos(cy), fz = Math.sin(cy) * zs, ox = Math.sin(cy), oz = -Math.cos(cy) * zs; // chest forward, and out to the nose-side shoulder
  // hands
  const fling = ease(2.5, 9, Math.abs(mem.rate || 0)), arm = mem.arm * zs * -1, tc = Math.cos(arm), ts = Math.sin(arm), hand = [0, 0, 0, 0, 0, 0];
  const first = Math.max(q[HT + GROUND], q[HT + GRAB]) > Math.max(q[HN + GROUND], q[HN + GRAB]) ? 1 : 0; // the hand that holds something moves the chest, so it goes first
  for (let n = 0; n < 2; n++) {
    const s = n ? 1 - first : first, i = s ? HT : HN, sg = s ? -1 : 1, out = (q[i] + BONE.shoulder) * (1 + 0.25 * fling) * sg, f = q[i + 2], O = out * tc + f * ts, F = f * tc - out * ts, w = p.wobble ? Math.sin(mem.clock * 13 + s * 2.6 + (p.id | 0)) * 0.22 * p.wobble : 0;
    let x = cx + ox * O + fx * F, u = cu + q[i + 1] + 0.2 * fling + w, z = cz + oz * O + fz * F;
    const tuckd = (1 - mem.onFoot) * ease(0.06, 0.34, -q[i + 2]) * (1 - Math.max(q[i + GROUND], q[i + GRAB])); // a hand that goes behind stays on the small of the back, however far up the back has come
    if (tuckd > 0.01) {
      const X = (cx - hx) / BONE.spine, Y = (cu - hu) / BONE.spine, Z = (cz - hz) / BONE.spine, d = fx * X + fz * Z, l = Math.sqrt(Math.max(0.05, 1 - d * d)), side = 0.07 * sg;
      x += (hx + X * 0.13 - (fx - d * X) / l * 0.14 + ox * side - x) * tuckd; u += (hu + Y * 0.13 + d * Y / l * 0.14 - u) * tuckd; z += (hz + Z * 0.13 - (fz - d * Z) / l * 0.14 + oz * side - z) * tuckd;
    }
    const gr = clamp(q[i + GROUND], 0, 1), rl = clamp(q[i + GRAB], 0, 1);
    if (gr > 0.01) { x += (q[GX] - x) * gr; u += (0.03 - u) * gr; z += (q[GT] * zs - z) * gr; }
    if (rl > 0.01) { const nose = p.grab === 12, tail = p.grab === 13, rx = nose ? 0.42 * lead : tail ? -0.42 * lead : 0.05 * sg; x += (rx - x) * rl; u += (DECK + 0.02 + rx * sp - u) * rl; z += (q[RAIL] * 0.13 * zs - z) * rl; }
    hand[s * 3] = x; hand[s * 3 + 1] = u; hand[s * 3 + 2] = z;
    const w2 = Math.max(gr, rl); if (w2 > 0.05) { // reach with the whole back
      const dx = x - cx - ox * BONE.shoulder * sg, dy = u - cu, dz = z - cz - oz * BONE.shoulder * sg, d = Math.sqrt(dx * dx + dy * dy + dz * dz), max = (BONE.upper + BONE.fore) * 0.97;
      if (d > max) { const k = ((d - max) / d) * w2; cx += dx * k; cu += dy * k; cz += dz * k; cl = Math.sqrt((cx - hx) ** 2 + (cu - hu) ** 2 + (cz - hz) ** 2) || 1; const e = 1 - BONE.spine / cl; hx += (cx - hx) * e * 0.6; hu = Math.max(0.24, hu + (cu - hu) * e * 0.6); hz += (cz - hz) * e * 0.6; cl = BONE.spine / (Math.sqrt((cx - hx) ** 2 + (cu - hu) ** 2 + (cz - hz) ** 2) || 1); cx = hx + (cx - hx) * cl; cu = hu + (cu - hu) * cl; cz = hz + (cz - hz) * cl; }
    }
  }
  const ox0 = hx, ou0 = hu, oz0 = hz; reach(); cx += hx - ox0; cu += hu - ou0; cz += hz - oz0; // the hands may have pulled the hips past what the legs allow
  P(j, J.HIPS, hx, hu, hz); P(j, J.HIPN, hx + sx, hu, hz + sz); P(j, J.HIPT, hx - sx, hu, hz - sz); P(j, J.CHEST, cx, cu, cz);
  P(j, J.SHN, cx + ox * BONE.shoulder, cu, cz + oz * BONE.shoulder); P(j, J.SHT, cx - ox * BONE.shoulder, cu, cz - oz * BONE.shoulder);
  // the head carries on up from the spine but stays more upright, and is set further forward the lower the back is
  let nx = cx - hx, nu = cu - hu + 0.35, nz = cz - hz; const nl = BONE.neck / (Math.sqrt(nx * nx + nu * nu + nz * nz) || 1); P(j, J.HEAD, cx + nx * nl, cu + nu * nl, cz + nz * nl);
  tameWaist(j); // a bent back twists about itself, not about the upright
  // the trunk's own frame: t up the back, g out of the chest
  const tx = (cx - hx) / BONE.spine, ty = (cu - hu) / BONE.spine, tz = (cz - hz) / BONE.spine; let gx = fx - (fx * tx + fz * tz) * tx, gy = -(fx * tx + fz * tz) * ty, gz = fz - (fx * tx + fz * tz) * tz; const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= gl; gy /= gl; gz /= gl;
  for (let s = 0; s < 2; s++) {
    const i = s ? FT : FN, a = s ? J.ANKT : J.ANKN, k = clamp(q[i + KNEE], 0, 1), yaw = q[i + YAW], sg = s ? -1 : 1;
    // knees go over the toes, and a little outward when deep, but the back knee points somewhat forward, toward the front one; a dropped knee goes in and down behind the other one
    const deep = clamp((0.8 - hu) * 1.2, 0, 0.6), rear = live && (lead > 0) === (s === 1), kx = (Math.cos(yaw) + (rear ? -0.4 : deep) * sg) * (1 - k) - sg * 0.9 * k, kz = (Math.sin(yaw) * (1 - k) + 0.55 * k) * zs;
    // the knee of a leg that is out behind faces the road
    const hip = s ? J.HIPT : J.HIPN, knee = s ? J.KNEET : J.KNEEN, behind = (1 - clamp(q[i + ON], 0, 1)) * ease(0.25, 0.6, (hx - j[a * 3]) * lead), ky = 0.15 - 0.6 * k - 1.6 * behind; bend(j, hip, knee, a, BONE.thigh, BONE.shin, kx, ky, kz);
    const bad = live ? kneeStrained(j, s, -zs) : 0; if (bad) { // turn the knee back toward the front of the hips, only as far as it takes
      const aside = (0.4 + 0.9 * bad) * sg, ax = Math.cos(hy) + Math.sin(hy) * aside, az = (Math.sin(hy) - Math.cos(hy) * aside) * zs; let lo = 0, hi = 1;
      for (let n = 0; n < 6; n++) { const m = n === 5 ? hi : (lo + hi) / 2; bend(j, hip, knee, a, BONE.thigh, BONE.shin, kx + (ax - kx) * m, ky + (0.1 - ky) * m, kz + (az - kz) * m); if (kneeStrained(j, s, -zs) === bad) lo = m; else hi = m; }
    }
    P(j, s ? J.HANDT : J.HANDN, hand[s * 3], hand[s * 3 + 1], hand[s * 3 + 2]);
    // elbows hang down the back and a little out; with the hand behind the back they stick out sideways, as they must to get it there
    const H3 = (s ? J.HANDT : J.HANDN) * 3, S3 = (s ? J.SHT : J.SHN) * 3, bk = ease(-0.02, 0.2, -((j[H3] - j[S3]) * gx + (j[H3 + 1] - j[S3 + 1]) * gy + (j[H3 + 2] - j[S3 + 2]) * gz)), dn = -0.9 + 0.55 * bk, ba = -0.6 + 0.2 * bk, ou = (0.35 + 0.4 * bk) * sg;
    const e = mem.elbow, E3 = s * 3, soft = mem.still ? 1 : 1 - Math.exp(-mem.dt * 18); // the elbow swings round, it does not flip
    e[E3] += (gx * ba + ox * ou + tx * dn - e[E3]) * soft; e[E3 + 1] += (gy * ba + ty * dn - e[E3 + 1]) * soft; e[E3 + 2] += (gz * ba + oz * ou + tz * dn - e[E3 + 2]) * soft;
    bend(j, s ? J.SHT : J.SHN, s ? J.ELBT : J.ELBN, s ? J.HANDT : J.HANDN, BONE.upper, BONE.fore, e[E3], e[E3 + 1], e[E3 + 2]);
  }
  tameArms(j, stanceOf(p)); steadyArms(mem, stanceOf(p), p.dab > 0 || p.state === STATE.BAIL, tx, ty, tz, gx, gy, gz);
  // the eyes stay on the road: toward the way of travel, as far as the neck allows
  const travel = live && !mem.onFoot ? Math.atan2(-Math.sin(drawn), Math.cos(drawn)) + (lead < 0 ? Math.PI : 0) : 0, chestTo = Math.atan2(fz, fx), look = q[LOOK] * zs;
  mem.face = chestTo + clamp(wrap(travel + look - chestTo), -1.35, 1.35);
}
