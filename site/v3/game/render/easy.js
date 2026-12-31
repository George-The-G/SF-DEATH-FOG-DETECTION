/** The player's new body for everybody else on the street, looked up instead of worked out. pose.js searches for his posture in every picture, which is too dear for a street full of skaters. Here his postures
    were written down once (tools/npc/bake_poses.mjs, easy_data.js): one for every height, lean and angle of the board, and one push from start to end. In play a skater's own three numbers go through springs, the
    eight nearest postures are mixed, and the limbs get their length back. No physics, no search and no network: about a hundredth of the work.

      const body = createEasy(); after stepRig(mem, p, ...): body(mem, p, dt, slide)   // rewrites mem.j, and sets mem.bow, mem.top and mem.face as pose.js does; returns how much of him it has, 0 to 1

    What it has no postures for (ollies, falls, walking, standing about) stays as rig.js draws it, and it goes over from one to the other smoothly. Drawing only: it reads p and never writes one. */
import { STATE } from '../core/const.js';
import { BONE, J, JOINTS, stanceOf } from './rig.js';
import { GRID, KEYS, WIDE } from './easy_grid.js';
import { RIDE, PUSH } from './easy_data.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, hyp = Math.hypot;
const read = (s) => { const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); return Float32Array.from(new Int16Array(b.buffer), (x) => x / 1000); };
let ride = null, push = null; // read when the first one is drawn
const [DEEP, LEAN, TURN] = GRID, KEY = WIDE + 1, SETS = [[J.HIPN, J.KNEEN, J.ANKN, J.TOEN, J.SHN, J.ELBN, J.HANDN], [J.HIPT, J.KNEET, J.ANKT, J.TOET, J.SHT, J.ELBT, J.HANDT]];
const at = new Int32Array(3), part = new Float32Array(3), mix = new Float32Array(WIDE), stroke = new Float32Array(KEY);

function place(g, x, a) { x = clamp(x, g[0], g[g.length - 1]); let k = 0; while (k < g.length - 2 && x > g[k + 1]) k++; at[a] = k; part[a] = (x - g[k]) / (g[k + 1] - g[k]); }
/** The posture for how low, how far over and how far round: into mix. */
function look(deep, lean, turn) {
  place(DEEP, deep, 0); place(LEAN, lean, 1); place(TURN, turn, 2); mix.fill(0);
  for (let c = 0; c < 8; c++) {
    let w = 1; for (let a = 0; a < 3; a++) w *= (c >> a) & 1 ? part[a] : 1 - part[a]; if (w < 1e-4) continue;
    const from = (((at[0] + (c & 1)) * LEAN.length + at[1] + ((c >> 1) & 1)) * TURN.length + at[2] + ((c >> 2) & 1)) * WIDE; for (let i = 0; i < WIDE; i++) mix[i] += ride[from + i] * w;
  }
}
/** Puts joint c at length l from joint a. */
function reach(j, a, c, l) { a *= 3; c *= 3; const x = j[c] - j[a], y = j[c + 1] - j[a + 1], z = j[c + 2] - j[a + 2], k = l / (hyp(x, y, z) || 1); j[c] = j[a] + x * k; j[c + 1] = j[a + 1] + y * k; j[c + 2] = j[a + 2] + z * k; }
/** The joint b between a and c, where it is now but at the length of its two bones. c comes nearer when it is out of reach. */
function hinge(j, a, b, c, l1, l2) {
  a *= 3; b *= 3; c *= 3; let x = j[c] - j[a], y = j[c + 1] - j[a + 1], z = j[c + 2] - j[a + 2], d = hyp(x, y, z) || 1e-4; const most = (l1 + l2) * 0.998, k = d > most ? most / d : 1;
  if (k < 1) { x *= k; y *= k; z *= k; d = most; j[c] = j[a] + x; j[c + 1] = j[a + 1] + y; j[c + 2] = j[a + 2] + z; } x /= d; y /= d; z /= d;
  let u = j[b] - j[a], v = j[b + 1] - j[a + 1], w = j[b + 2] - j[a + 2]; const o = u * x + v * y + w * z; u -= o * x; v -= o * y; w -= o * z; const n = hyp(u, v, w) || 1, along = (d * d + l1 * l1 - l2 * l2) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)) / n;
  j[b] = j[a] + x * along + u * out; j[b + 1] = j[a + 1] + y * along + v * out; j[b + 2] = j[a + 2] + z * along + w * out;
}
/** Bones as long as they are: mixing two postures shortens them. Feet stay where they are. */
function whole(j) {
  for (let i = 0; i < 3; i++) { const h = (j[J.HIPN * 3 + i] + j[J.HIPT * 3 + i]) / 2 - j[J.HIPS * 3 + i], s = (j[J.SHN * 3 + i] + j[J.SHT * 3 + i]) / 2 - j[J.CHEST * 3 + i]; for (const S of SETS) { j[S[0] * 3 + i] -= h; j[S[4] * 3 + i] -= s; } }
  const c = J.CHEST * 3, x = j[c], y = j[c + 1], z = j[c + 2]; reach(j, J.HIPS, J.CHEST, BONE.spine); const dx = j[c] - x, dy = j[c + 1] - y, dz = j[c + 2] - z;
  for (const k of [J.HEAD, J.SHN, J.SHT, J.ELBN, J.ELBT, J.HANDN, J.HANDT]) { j[k * 3] += dx; j[k * 3 + 1] += dy; j[k * 3 + 2] += dz; } reach(j, J.CHEST, J.HEAD, BONE.neck);
  for (const S of SETS) { reach(j, J.HIPS, S[0], BONE.hip); reach(j, J.CHEST, S[4], BONE.shoulder); hinge(j, S[0], S[1], S[2], BONE.thigh, BONE.shin); hinge(j, S[4], S[5], S[6], BONE.upper, BONE.fore); }
}

const by = (list, x) => { const v = clamp(x || 0, 0, 2), i = Math.min(1, Math.floor(v)); return list[i] + (list[i + 1] - list[i]) * (v - i); };

/** Is p one of the skaters of the streets (npc/), of a mode's crew or rivals (street, set by app.js), or of those who stand about at a start (4e6 on: open/street.js, and a crew in a clip)? Not a player: they have a body of their own. */
export const isStranger = (p) => !p.body && !p.figure && (p.npc != null || !!p.street || (p.id >= 4e6 && p.id < 5e6));

export function createEasy() {
  const low = [0, 0], lean = [0, 0], turn = [0, 0], put = new Float32Array(JOINTS * 3), bow = [0, 0], top = [0, 1, 0]; let on = 0, pushing = 0, clock = 0, fresh = true, own = null, stood = 0, met = false;
  const spring = (s, to, w, dt) => { const n = Math.max(1, Math.ceil(dt * 60)), h = dt / n; for (let i = 0; i < n; i++) { s[1] += ((to - s[0]) * w * w - 1.7 * w * s[1]) * h; s[0] += s[1] * h; } };
  return function body(mem, p, dt, slide = p.slide || 0) {
    ride ||= read(RIDE); push ||= read(PUSH); clock += dt;
    const first = !met || mem.still, still = fresh || mem.still; met = true; const rides = p.state === STATE.RIDE || p.state === STATE.SLIDE, to = rides && !p.air && !p.trick && !(mem.onFoot > 0) ? 1 : 0;
    on = first ? to : clamp(on + Math.sign(to - on) * dt / 0.22, 0, 1); const w = ease(0, 1, on) * (1 - (mem.onFoot || 0)); if (w <= 0) { fresh = true; mem.bow = mem.top = null; return 0; }
    if (!own) { const n = typeof p.id === 'number' ? p.id : 0, r = (k) => ((Math.sin(n * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1; own = Array.from({ length: 6 }, (_, k) => r(k + 1) * 2 - 1); clock = r(9) * 20; } // nobody stands quite like the next one
    const st = stanceOf(p), zs = st === -1 ? 1 : -1, slides = p.state === STATE.SLIDE || Math.abs(slide) > 0.2, tuck = p.tuck || 0;
    /* the runs' own skaters (npc/skaters.js) don't say how low they are; sit: 0 standing slide, 1 squatting, 2 with a glove down */
    const down = slides ? Math.max(p.low || 0, by(SIT, p.sit)) : p.low ?? (tuck ? 0.85 : 0.25), breath = Math.sin(clock * 1.7) * 0.012;
    const round = -zs * slide, over = slides ? -by(LAID, p.sit) * round : zs * (p.lean || 0); // sideways the wheels hold him back, and he leans against that
    if (still) { low[0] = down; lean[0] = over; turn[0] = round; low[1] = lean[1] = turn[1] = 0; } else { spring(low, down, 6, dt); spring(lean, over, 9, dt); spring(turn, round, 22, dt); }
    look(0.31 + 0.7 * clamp(low[0], -0.1, 1) + 0.05 * own[0] * (1 - tuck) + breath + clamp(mem.dip || 0, -0.05, 0.2) * 0.8, lean[0], turn[0]);
    // a push: k is how far through it he is. stroke: the same without steps, from skaters whose kick moves on ten times a second
    const k = slides ? 0 : p.stroke ?? p.kick ?? 0; pushing = still ? (k ? 1 : 0) : clamp(pushing + (k ? dt : -dt) / 0.12, 0, 1);
    if (k) stood = k; if (pushing > 0) { const f = clamp(stood, 0, 1) * (KEYS - 1), i = Math.min(KEYS - 2, Math.floor(f)), t = f - i; for (let n = 0; n < KEY; n++) stroke[n] = push[i * KEY + n] * (1 - t) + push[(i + 1) * KEY + n] * t; const h = pushing * ease(0, 0.25, stroke[WIDE]); for (let n = 0; n < WIDE; n++) mix[n] += (stroke[n] - mix[n]) * h; }
    // arms: a little of his own, and never quite at rest
    const loose = (1 - 0.7 * tuck) * (1 - pushing); for (let s = 0; s < 2; s++) { const h = SETS[s][6] * 3, e = SETS[s][5] * 3, a = (0.05 * own[1 + s] + 0.018 * Math.sin(clock * (1.1 + 0.2 * own[3]) + s * 2)) * loose, b = (0.05 * own[3 + s] + 0.015 * Math.sin(clock * 0.8 + s)) * loose; mix[h + 1] += a; mix[h + 2] += b; mix[e + 1] += a * 0.5; mix[e + 2] += b * 0.5; }
    whole(mix); // front foot at +x and toes at +z, as it was written down
    const c = Math.atan2(mix[J.SHN * 3] - mix[J.SHT * 3], mix[J.SHT * 3 + 2] - mix[J.SHN * 3 + 2]), aim = -round + clamp((p.lean || 0) * zs, -0.4, 0.4) * (slides ? 0 : 0.6) + 0.12 * Math.sin(clock * 0.37 + own[5] * 3), face = c + clamp(aim - c, -1.35, 1.35); // where his chest points; he looks down the road, into a turn
    const o = mem.j, f = Math.atan2(Math.sin(face) * zs, Math.cos(face));
    for (let i = 0; i < JOINTS * 3; i++) { const v = i % 3 === 2 ? mix[i] * zs : mix[i]; o[i] += (v - o[i]) * w; } if (w < 1) { put.set(o); whole(put); o.set(put); }
    bow[0] = mix[51] * w; bow[1] = mix[52] * w; mem.bow = bow; const l = hyp(mix[53], mix[54], mix[55]) || 1; top[0] = mix[53] / l; top[1] = mix[54] / l; top[2] = (mix[55] / l) * zs; mem.top = w > 0.5 ? top : null;
    mem.face += Math.atan2(Math.sin(f - mem.face), Math.cos(f - mem.face)) * w; fresh = false; return w;
  };
}
const SIT = [0.15, 0.6, 0.95], LAID = [0.3, 0.4, 0.55]; // by p.sit, which may lie in between: how low he slides, and how far he lies back for each radian the board is round

/* what they wear: the stiff clothes of kit.js, never cloth. The same number always gives the same person */
const TOPS = ['hoodie', 'tee', 'hoodie', 'tee', 'hoodie'], LEGS = ['long', 'long', 'shorts'], HEADS = ['half', 'none', 'cap', 'beanie', 'half', 'none', 'full'], HAIR = [0x17130f, 0x4a2f1c, 0xa84f20, 0xd9b36a, 0x2b1d14], SHOES = [0xf2f2f2, 0x1c1f26, 0xd03a34, 0x7d8590], WHEELS = [0xf2f2f2, 0xf2c531, 0xff7a2f, 0x2fae9f, 0x7a55d6], HATS = [0x1d2b52, 0x1c1f26, 0xf2f2f2, 0xd03a34, 0x3f8f4b], SKINS = [0xf6d3b8, 0xe2a77a, 0xc68655, 0x9a5f3a, 0x6e4128];
export function dressStranger(p) {
  const n = Math.imul((typeof p.id === 'number' ? p.id : 0) + 17, 2654435761) >>> 0, pick = (list, by) => list[Math.floor(n / by) % list.length], helmet = pick(HEADS, 7), hair = pick(HAIR, 61);
  return { hat: helmet === 'none' ? hair : p.hat ?? pick(HATS, 911), skin: p.skin ?? pick(SKINS, 127), kit: { helmet, hair, glasses: helmet !== 'full' && n % 5 === 0 ? 'shades' : 'none', top: pick(TOPS, 13), legs: pick(LEGS, 29), gloves: n % 3 ? 0x1c1f26 : null, pads: n % 11 === 0 ? 0x1c1f26 : null, shoes: pick(SHOES, 211), board: pick(['plain', 'kick', 'race'], 401), wheels: pick(WHEELS, 53), trucks: 0x7d8590 } };
}
