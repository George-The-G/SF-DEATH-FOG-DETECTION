/* A fall in the game, from the moment rider.js throws him off until he is on his way up: the body with weight (tumble.js), what it does to save itself (reflex.js, fall_net.js), what it costs him (harm.js),
   the road and the walls he meets, and the player's say in it. rider.js keeps the rest: the board that rolls on, getting up, stepping back on. Deterministic; save() holds all of it. No DOM. */
import { cos, sin, atan2, clamp, wrap, PI } from '../core/dmath.js';
import { DT, BTN } from '../core/const.js';
import { createTumble, quat, PARTS, PELVIS, CHEST, THIGH, SIZE } from './tumble.js';
import { createReflex, standing, SAYS, SEES } from './reflex.js';
import { mindOf } from './fall_net.js';
import { OUT } from './harm.js';
import WEIGHTS from './fall_weights.js';

export const FALLEN = {
  slow: 0.4, still: 20, cold: 150, longest: 60 * 14, tires: 60 * 5, // m/s under which he lies still, for how many ticks until he gets up, and how many when he was knocked out; ticks after which it ends whatever happens, and from which the road holds him harder, so that nobody slides down a whole mountain
  over: 34,                                                       // ticks in which he goes from lying there to getting up
  near: 0.45, thin: 0.15, wall: 8,                                // m around his hips in which a wall is felt, and that never get into one; ticks it stays after it was last met
  // by WHY in rider.js: how much sooner his feet stop than he does (less than 0: they go on ahead), and how fast he is thrown up (m/s)
  trip: [0.4, -0.5, 0.45, 0.8, 0.85, 0.1, 0.1, 0.3], up: [0, 0, 0, 0.3, 0.8, 0, 0.4, 0],
  car: 0.55,                                                      // the share of a car's push that meets his legs and hips, not all of him
};
export const JOINT_NUMBERS = 51;

export function createFallen(course) {
  let body = null, reflex = null, mind = null; const see = new Float64Array(SEES), say = new Float64Array(SAYS), st = { on: 0, t: 0, still: 0, wall: 0, wx: 0, wz: 0, nx: 0, nz: 0, stance: 1, k: 0, h: 0, held: 1, x: 0, y: 0, z: 0, up: 0 }, KEYS = Object.keys(st), hit = {}, mid = [0, 0, 0], face = [0, 0, 0];
  const make = () => { if (body) return; body = createTumble(); reflex = createReflex(body); mind = mindOf(WEIGHTS); };
  /** The road under him as a flat piece, and the wall he is at. */
  function ground() {
    const g = body.planes[0], x = body.P[0], z = body.P[2], q = course.at(x, z), n = 1 / Math.sqrt(1 + q.gx * q.gx + q.gz * q.gz); g.x = x; g.y = q.y; g.z = z; g.nx = -q.gx * n; g.ny = n; g.nz = -q.gz * n; g.rub = 1 + Math.max(0, st.t - FALLEN.tires) * 0.01; st.y = q.y;
    if (!course.walls) return; const v = body.V, high = Math.max(0, body.P[1] - q.y - 0.25), w = course.walls(x + v[0] * DT * 1.5, z + v[2] * DT * 1.5, FALLEN.near, high, x, z), l = Math.sqrt(w.nx * w.nx + w.nz * w.nz);
    if (w.hits && !w.wedged && l > 0.1) { st.nx = w.nx / l; st.nz = w.nz / l; st.wx = w.x - st.nx * FALLEN.near; st.wz = w.z - st.nz * FALLEN.near; st.wall = FALLEN.wall; } else if (st.wall > 0) st.wall--;
    body.planes.length = 1; if (st.wall > 0) body.planes.push({ x: st.wx, y: 0, z: st.wz, nx: st.nx, ny: 0, nz: st.nz, vx: 0, vz: 0, rub: 1 });
  }
  /** Never into a wall with his hips, whatever threw him at it. */
  function keepOut(ox, oz) {
    if (!course.walls) return; const { P, V } = body, w = course.walls(P[0], P[2], FALLEN.thin, Math.max(0, P[1] - st.y - 0.25), ox, oz); if (!w.hits && !w.wedged) return;
    const dx = (w.wedged ? ox : w.x) - P[0], dz = (w.wedged ? oz : w.z) - P[2], l = Math.sqrt(w.nx * w.nx + w.nz * w.nz) || 1, nx = w.nx / l, nz = w.nz / l; for (let i = 0; i < PARTS * 3; i += 3) { P[i] += dx; P[i + 2] += dz; const into = V[i] * nx + V[i + 2] * nz; if (into < 0) { V[i] -= nx * into; V[i + 2] -= nz * into; } }
  }
  const api = {
    get on() { return st.on === 1; }, /** the part of him that is this fall, not the pose: 1 falling, going to 0 as he gets up */ get k() { return st.k; }, /** damage so far, 100 is out cold */ get hurt() { return st.on ? reflex.m.hurt : 0; }, get body() { return body; }, get reflex() { return reflex; },
    /** Off he goes. s: slide.js' state; A: how far he is off the road (m), vA: how fast that grows; low: hips over the board (m); why: of WHY in rider.js; was: { vx, vz } a tick before, when something stopped him. */
    start(s, { A = 0, vA = 0, low = 0.8, why = 0, stance = 1, was = null }) {
      make(); for (const k of KEYS) st[k] = 0; st.on = st.k = st.held = 1; st.stance = stance; const F = FALLEN, odd = Math.abs(s.x * 12.9898 + s.z * 78.233 + s.vx * 37.719), r1 = odd - Math.floor(odd), r2 = odd * 7.31 - Math.floor(odd * 7.31); // two falls in two places are not the same
      let vx = s.vx, vz = s.vz; const hard = why === 5 || why === 6; let px = 0, pz = 0; if (hard && was) { px = vx - was.vx; pz = vz - was.vz; vx = was.vx; vz = was.vz; } if (why === 6) { vx += px * (1 - F.car); vz += pz * (1 - F.car); }
      const q = course.at(s.x, s.z), hill = [q.gx, q.gz], y0 = q.y, yaw = s.psi - (PI / 2) * stance + (r1 - 0.5) * 0.4, f = [cos(yaw), sin(yaw)], rt = [-f[1], f[0]], at = (x, z) => y0 + (x - s.x) * hill[0] + (z - s.z) * hill[1], deck = 0.115 + SIZE.ankle + A;
      const foot = (n) => { const x = s.x + rt[0] * n * 0.26, z = s.z + rt[1] * n * 0.26; return [x, at(x, z) + deck, z]; }, hips = [s.x - f[0] * 0.08, y0 + deck + clamp(low, 0.42, 0.86), s.z - f[1] * 0.08];
      const p = standing({ yaw, feet: [foot(-1), foot(1)], hips, pitch: 0.45 * (1.3 - low), side: 0, twist: 0, arms: [[0.5 + 0.6 * r2, 0.3, 0.7], [0.9 - 0.5 * r2, 0.5, 0.9]] }), v = Math.sqrt(vx * vx + vz * vz), up = vx * hill[0] + vz * hill[1]; body.planes.length = 1; body.posts.length = 0;
      body.place(p.q, ...hips, vx, up + (A > 0 ? vA : 0) + F.up[why] * Math.min(1, v / 8), vz);
      if (v > 0.3) { // turning over: his feet stop, or run ahead, and his head doesn't
        const c = body.middle(mid), dx = vx / v, dz = vz / v, trip = F.trip[why] * (0.8 + 0.4 * r2), w = (trip * Math.min(v, 9) * 0.62) / (Math.max(0.4, low + 0.15) + 0.35), ax = dz * w, az = -dx * w; for (let i = 0; i < PARTS; i++) { const k = i * 3, X = body.P[k] - c[0], Y = body.P[k + 1] - c[1], Z = body.P[k + 2] - c[2]; body.V[k] -= az * Y; body.V[k + 1] += az * X - ax * Z; body.V[k + 2] += ax * Y; body.W[k] += ax; body.W[k + 2] += az; }
      }
      reflex.start(stance > 0 ? 0 : 1); st.h = s.h; ground(); if (why === 6) { const m = body.mass * F.car; body.knock(PELVIS, px * m * 0.4, 0.15 * m, pz * m * 0.4); body.knock(THIGH, px * m * 0.3, 0, pz * m * 0.3); body.knock(THIGH + 1, px * m * 0.3, 0, pz * m * 0.3); }
      say.fill(0); st.x = body.P[0]; st.z = body.P[2];
    },
    /** One tick. steer, thr -1..1: the thumb, to his right and on ahead; btn: HOLD or GRAB (a second finger), pressed after he fell, lets him go limp for as long. Moves s. Gives -1 while it goes on, else how he gets up: 0 he stands, 1 off his knees, 2 off his seat. */
    step(s, steer, thr, btn) {
      const F = FALLEN, { P, V } = body; st.t++; course.tell && course.tell(st.y, 0); ground();
      const limp = btn & (BTN.HOLD | BTN.GRAB); if (!limp) st.held = 0; if (limp && !st.held) { reflex.feel(); body.firm.fill(0.02); } else { if (st.t % 2) { reflex.sense(see); mind(see, say); } reflex.act(say); }
      const c = cos(st.h), n = sin(st.h); reflex.steer(c * thr - n * steer, n * thr + c * steer); const ox = P[0], oz = P[2]; body.step(); keepOut(ox, oz);
      const v = Math.sqrt(V[0] * V[0] + V[2] * V[2]); if (v > 1.2) st.h = wrap(st.h + wrap(atan2(V[2], V[0]) - st.h) * 0.15); st.x = P[0]; st.z = P[2]; s.x = P[0]; s.z = P[2]; s.vx = V[0]; s.vz = V[2]; s.speed = v; s.h = st.h; s.y = st.y = course.at(P[0], P[2]).y; st.up = P[1] - s.y;
      st.still = v < F.slow ? st.still + 1 : 0; const cold = reflex.m.hurt >= OUT; if (st.still < (cold ? F.cold : F.still) && st.t < F.longest) return -1;
      return st.up > 0.68 ? 0 : (quat.turn(face, 0, body.Q, CHEST * 4, 1, 0, 0), face[1] < 0.1) ? 1 : 2; // which way his chest faces
    },
    /** While he gets up: how much of the fall is still in the picture. */
    rise() { if (st.k > 0) { st.k = Math.max(0, st.k - 1 / FALLEN.over); if (st.k <= 0) st.on = 0; } },
    stop() { st.on = st.k = 0; },
    /** What the drawing needs, as numbers that travel: how much of him it is, then his joints, each 4 more than it is, so that whoever mixes two ticks never mixes a fall with none. */
    pack(o, at, x, z) { const was = o[at]; if (st.k > 0) { body.joints(joints, x, z, st.stance); for (let i = 0; i < JOINT_NUMBERS; i++) o[at + 1 + i] = joints[i] + 4; o[at] = soft(st.k); } else { o[at] = 0; if (!was && o[at + 2]) o.fill(0, at, at + 1 + JOINT_NUMBERS); } },
    /** All of it in SIZE numbers, only while he is down. */
    get SIZE() { make(); return KEYS.length + SAYS + body.save().length + reflex.save().length; },
    save(o, k) { for (const n of KEYS) o[k++] = st[n]; o.set(say, k); k += SAYS; const b = body.save(); o.set(b, k); o.set(reflex.save(), k + b.length); },
    load(a, k) { make(); for (const n of KEYS) st[n] = a[k++]; say.set(a.subarray(k, k + SAYS)); k += SAYS; const b = body.save().length; body.load(a, k); reflex.load(a.subarray(k + b, k + b + reflex.save().length)); body.planes.length = 1; body.posts.length = 0; const q = course.at(st.x, st.z), n = 1 / Math.sqrt(1 + q.gx * q.gx + q.gz * q.gz); Object.assign(body.planes[0], { x: st.x, y: q.y, z: st.z, nx: -q.gx * n, ny: n, nz: -q.gz * n }); },
  };
  const joints = new Float32Array(JOINT_NUMBERS), soft = (t) => t * t * (3 - 2 * t);
  return api;
}
