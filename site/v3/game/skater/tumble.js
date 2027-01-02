/** His body in a fall: thirteen parts with weight, held together by joints, moved only by muscles, the road and what he hits. No DOM, deterministic (core/dmath.js).

    What decides a fall is here; what he tries to do about it is in reflex.js, which gives every joint an angle to go to and how firmly.
      muscles   a joint pulls toward its angle like a spring with a damper and never harder than a person can (JOINT.most). Limp, only the joint's own friction is left
      limits    joints stop where a person's do
      road      balls on the body touch a plane under him. Gloves and knee pads slide, cloth and skin catch, shoes grip (SPOT.rub)
      knocks    what each of those balls was hit with, N, is kept (`hit`), so that anybody can tell what hurt
    Frame of every part, standing with the arms hanging: x ahead, y up, z to his right. Side 0 is his left, 1 his right. Metres, kilograms, seconds, true size. */
import { sin, cos, atan2 } from '../core/dmath.js';
import { J } from '../render/rig.js';

export const PELVIS = 0, CHEST = 1, HEAD = 2, UPPER = 3, FORE = 5, THIGH = 7, SHIN = 9, FOOT = 11, PARTS = 13; // limbs: + side
export const SIZE = { thigh: 0.44, shin: 0.44, spine: 0.48, upper: 0.29, fore: 0.28, shoulder: 0.19, hip: 0.1, neck: 0.2, ankle: 0.075, waist: 0.12 };
const G = 9.81;
/* weight (kg of 75), half sizes of the box that turns like it (m) */
const PART = [[11, 0.1, 0.1, 0.15], [25, 0.11, 0.2, 0.17], [5.5, 0.1, 0.12, 0.08], [2.1, 0.045, 0.15, 0.045], [2.1, 0.045, 0.15, 0.045], [1.7, 0.04, 0.17, 0.04], [1.7, 0.04, 0.17, 0.04], [8.5, 0.07, 0.22, 0.07], [8.5, 0.07, 0.22, 0.07], [3.4, 0.05, 0.22, 0.05], [3.4, 0.05, 0.22, 0.05], [1.2, 0.13, 0.04, 0.045], [1.2, 0.13, 0.04, 0.045]];
/* where the middle of each part is, standing, from the middle of the hips */
const S = SIZE, MID = [[0, 0.03, 0], [0.01, 0.31, 0], [0.025, 0.7, 0], ...[-1, 1].map((s) => [0, S.spine - S.upper / 2, s * S.shoulder]), ...[-1, 1].map((s) => [0, S.spine - S.upper - S.fore / 2, s * S.shoulder]),
  ...[-1, 1].map((s) => [0, -S.thigh * 0.45, s * S.hip]), ...[-1, 1].map((s) => [0, -S.thigh - S.shin * 0.45, s * S.hip]), ...[-1, 1].map((s) => [0.06, -S.thigh - S.shin - 0.035, s * S.hip])];

/** The joints: [part it hangs from, part, where (standing, from the hips), hinge?, least and most bend about x, y, z (rad; x and y for the right side), Nm it can push with, firmness, how much of that is damping].
    About z: a thigh or an arm swings ahead with +, a knee folds with -, an elbow with +, the back and the neck bend ahead with -. */
export const WAIST = 0, NECK = 1, SHOULDER = 2, ELBOW = 4, HIP = 6, KNEE = 8, ANKLE = 10, JOINTS = 12;
const arm = (s) => [CHEST, UPPER + s, [0, S.spine, (s ? 1 : -1) * S.shoulder], 0, [-2.3, -1.3, -1.0], [0.5, 1.3, 2.8], [110, 60, 110], 230], elbow = (s) => [UPPER + s, FORE + s, [0, S.spine - S.upper, (s ? 1 : -1) * S.shoulder], 1, [0, 0, 0.03], [0, 0, 2.5], [0, 0, 95], 170];
const hip = (s) => [PELVIS, THIGH + s, [0, 0, (s ? 1 : -1) * S.hip], 0, [-0.95, -0.6, -0.45], [0.4, 0.7, 2.15], [150, 70, 210], 420], knee = (s) => [THIGH + s, SHIN + s, [0, -S.thigh, (s ? 1 : -1) * S.hip], 1, [0, 0, -2.6], [0, 0, -0.02], [0, 0, 220], 380], ankle = (s) => [SHIN + s, FOOT + s, [0, -S.thigh - S.shin, (s ? 1 : -1) * S.hip], 0, [-0.35, -0.3, -0.85], [0.35, 0.3, 0.5], [40, 25, 130], 160];
const JOINT = [[PELVIS, CHEST, [0, S.waist, 0], 0, [-0.5, -0.75, -1.1], [0.5, 0.75, 0.45], [160, 90, 200], 420], [CHEST, HEAD, [0, S.spine + 0.03, 0], 0, [-0.65, -1.2, -0.85], [0.65, 1.2, 0.95], [28, 18, 32], 55], arm(0), arm(1), elbow(0), elbow(1), hip(0), hip(1), knee(0), knee(1), ankle(0), ankle(1)];

/** What can touch: [part, middle (standing, from the hips), how big, grip on the road, name]. */
const spot = (part, at, r, rub, name) => ({ part, at, r, rub, name });
export const SPOT = [spot(HEAD, [0.03, 0.7, 0], 0.115, 0.45, 'head'), spot(CHEST, [0.05, 0.36, 0], 0.115, 0.6, 'chest'), spot(CHEST, [-0.04, 0.36, 0], 0.11, 0.6, 'back'), spot(CHEST, [0, 0.45, -0.17], 0.075, 0.6, 'shoulder'), spot(CHEST, [0, 0.45, 0.17], 0.075, 0.6, 'shoulder'),
  spot(PELVIS, [-0.03, 0, -0.08], 0.11, 0.6, 'seat'), spot(PELVIS, [-0.03, 0, 0.08], 0.11, 0.6, 'seat'), ...[-1, 1].map((s) => spot(UPPER + (s + 1) / 2, [-0.005, S.spine - S.upper, s * S.shoulder], 0.045, 0.6, 'elbow')), ...[-1, 1].map((s) => spot(FORE + (s + 1) / 2, [0, S.spine - S.upper - S.fore, s * S.shoulder], 0.05, 0.32, 'glove')),
  ...[-1, 1].map((s) => spot(THIGH + (s + 1) / 2, [0.02, -S.thigh, s * S.hip], 0.065, 0.36, 'pad')), ...[-1, 1].map((s) => spot(SHIN + (s + 1) / 2, [-0.005, -S.thigh - S.shin, s * S.hip], 0.05, 0.6, 'ankle')), ...[-1, 1].map((s) => spot(FOOT + (s + 1) / 2, [-0.05, -S.thigh - S.shin - 0.035, s * S.hip], 0.04, 0.8, 'shoe')), ...[-1, 1].map((s) => spot(FOOT + (s + 1) / 2, [0.16, -S.thigh - S.shin - 0.035, s * S.hip], 0.04, 0.8, 'shoe'))];
export const HEADS = 0, TRUNK = [1, 7], ELBOWS = 7, GLOVES = 9, PADS = 11, ANKLES = 13, HEELS = 15, TOES = 17, SPOTS = SPOT.length;
/* balls that may not go through each other */
const PAIRS = [[GLOVES, 1], [GLOVES + 1, 1], [GLOVES, 2], [GLOVES + 1, 2], [GLOVES, 5], [GLOVES + 1, 6], [GLOVES, HEADS], [GLOVES + 1, HEADS], [PADS, PADS + 1], [PADS, 1], [PADS + 1, 1], [ANKLES, ANKLES + 1], [ANKLES, PADS + 1], [ANKLES + 1, PADS], [HEADS, PADS], [HEADS, PADS + 1], [GLOVES, PADS], [GLOVES + 1, PADS + 1], [ELBOWS, 1], [ELBOWS + 1, 1], [ANKLES, 5], [ANKLES + 1, 6]];

export const BODY = { steps: 6, rounds: 5, stiff: 0.22, damp: 0.09, own: 2.2, soft: 0.004 }; // small steps a tick; rounds of the solver; share of a joint's error taken back a step; damping for each unit of firmness, s; Nm s of a limp joint; m a ball may sink in unanswered

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const quat = {
  mul(o, k, a, i, b, j) { const aw = a[i], ax = a[i + 1], ay = a[i + 2], az = a[i + 3], bw = b[j], bx = b[j + 1], by = b[j + 2], bz = b[j + 3]; o[k] = aw * bw - ax * bx - ay * by - az * bz; o[k + 1] = aw * bx + ax * bw + ay * bz - az * by; o[k + 2] = aw * by - ax * bz + ay * bw + az * bx; o[k + 3] = aw * bz + ax * by - ay * bx + az * bw; },
  /** conj(a) * b: b as seen from a. */
  from(o, k, a, i, b, j) { const aw = a[i], ax = -a[i + 1], ay = -a[i + 2], az = -a[i + 3], bw = b[j], bx = b[j + 1], by = b[j + 2], bz = b[j + 3]; o[k] = aw * bw - ax * bx - ay * by - az * bz; o[k + 1] = aw * bx + ax * bw + ay * bz - az * by; o[k + 2] = aw * by - ax * bz + ay * bw + az * bx; o[k + 3] = aw * bz + ax * by - ay * bx + az * bw; },
  /** a turn (rad about x, y, z at once) as a quaternion, and back. */
  exp(o, k, x, y, z) { const a = Math.sqrt(x * x + y * y + z * z), f = a < 1e-6 ? 0.5 : sin(a / 2) / a; o[k] = a < 1e-6 ? 1 : cos(a / 2); o[k + 1] = x * f; o[k + 2] = y * f; o[k + 3] = z * f; },
  log(o, k, q, i) { let w = q[i], s = 1; if (w < 0) { w = -w; s = -1; } const x = q[i + 1] * s, y = q[i + 2] * s, z = q[i + 3] * s, n = Math.sqrt(x * x + y * y + z * z), f = n < 1e-6 ? 2 : (2 * atan2(n, w)) / n; o[k] = x * f; o[k + 1] = y * f; o[k + 2] = z * f; },
  /** v turned by q. */
  turn(o, k, q, i, x, y, z) { const w = q[i], a = q[i + 1], b = q[i + 2], c = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[k] = x + w * tx + b * tz - c * ty; o[k + 1] = y + w * ty + c * tx - a * tz; o[k + 2] = z + w * tz + a * ty - b * tx; },
  back(o, k, q, i, x, y, z) { const w = -q[i], a = q[i + 1], b = q[i + 2], c = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[k] = x + w * tx + b * tz - c * ty; o[k + 1] = y + w * ty + c * tx - a * tz; o[k + 2] = z + w * tz + a * ty - b * tx; },
  /** from three axes at right angles. */
  axes(o, k, X, Y, Z) { const a = X[0], d = X[1], g = X[2], b = Y[0], e = Y[1], h = Y[2], c = Z[0], f = Z[1], i = Z[2], t = a + e + i; let s; if (t > 0) { s = 2 * Math.sqrt(t + 1); o[k] = s / 4; o[k + 1] = (h - f) / s; o[k + 2] = (c - g) / s; o[k + 3] = (d - b) / s; } else if (a > e && a > i) { s = 2 * Math.sqrt(1 + a - e - i); o[k] = (h - f) / s; o[k + 1] = s / 4; o[k + 2] = (b + d) / s; o[k + 3] = (c + g) / s; } else if (e > i) { s = 2 * Math.sqrt(1 + e - a - i); o[k] = (c - g) / s; o[k + 1] = (b + d) / s; o[k + 2] = s / 4; o[k + 3] = (f + h) / s; } else { s = 2 * Math.sqrt(1 + i - a - e); o[k] = (d - b) / s; o[k + 1] = (c + g) / s; o[k + 2] = (f + h) / s; o[k + 3] = s / 4; } },
};

/** The body. want (JOINTS x 4): the turn each joint goes to, as a quaternion; firm (JOINTS): how firmly, 0 limp, 1 as people hold themselves; strength: 1 as people are. */
export function createTumble({ mass = 75, strength = 1 } = {}) {
  const P = new Float64Array(PARTS * 3), Q = new Float64Array(PARTS * 4), V = new Float64Array(PARTS * 3), W = new Float64Array(PARTS * 3), want = new Float64Array(JOINTS * 4), firm = new Float64Array(JOINTS).fill(1), kg = mass / PART.reduce((n, p) => n + p[0], 0);
  const im = new Float64Array(PARTS), il = new Float64Array(PARTS * 3), I = new Float64Array(PARTS * 9); PART.forEach(([m, a, b, c], i) => { im[i] = 1 / (m * kg); il[i * 3] = 3 / (m * kg * (b * b + c * c)); il[i * 3 + 1] = 3 / (m * kg * (a * a + c * c)); il[i * 3 + 2] = 3 / (m * kg * (a * a + b * b)); });
  const la = new Float64Array(JOINTS * 3), lb = new Float64Array(JOINTS * 3), ra = new Float64Array(JOINTS * 3), rb = new Float64Array(JOINTS * 3), K = new Float64Array(JOINTS * 9), err = new Float64Array(JOINTS * 3), jl = new Float64Array(JOINTS * 3);
  const A = JOINT.map((j) => j[0]), B = JOINT.map((j) => j[1]), hinge = JOINT.map((j) => j[3]), lo = new Float64Array(JOINTS * 3), hi = new Float64Array(JOINTS * 3), most = new Float64Array(JOINTS * 3), kp = JOINT.map((j) => j[7]);
  JOINT.forEach(([a, b, at, , l, h, t], j) => { for (let n = 0; n < 3; n++) { la[j * 3 + n] = at[n] - MID[a][n]; lb[j * 3 + n] = at[n] - MID[b][n]; const flip = j > 1 && j % 2 === 0 && n < 2; lo[j * 3 + n] = flip ? -h[n] : l[n]; hi[j * 3 + n] = flip ? -l[n] : h[n]; most[j * 3 + n] = t[n] * strength; } want[j * 4] = 1; });
  // rows of the solver that turn: drives and limits, three each a joint
  const ax = new Float64Array(JOINTS * 9), am = new Float64Array(JOINTS * 6), ag = new Float64Array(JOINTS * 6), ab = new Float64Array(JOINTS * 6), al = new Float64Array(JOINTS * 6), cap = new Float64Array(JOINTS * 6), on = new Int8Array(JOINTS * 6);
  const ls = new Float64Array(SPOTS * 3), C = new Float64Array(SPOTS * 3), hit = new Float64Array(SPOTS), rub = new Float64Array(SPOTS), radius = SPOT.map((s) => s.r), of = SPOT.map((s) => s.part); SPOT.forEach((s, i) => { for (let n = 0; n < 3; n++) ls[i * 3 + n] = s.at[n] - MID[s.part][n]; });
  // contacts: [ball, plane or other ball], made anew every small step. Those with the same key keep what they pushed with
  const MAX = 48, ck = new Int32Array(MAX), cs = new Int32Array(MAX), ct = new Int32Array(MAX), cn = new Float64Array(MAX * 9), cr = new Float64Array(MAX * 6), cm = new Float64Array(MAX * 3), cb = new Float64Array(MAX), cv = new Float64Array(MAX * 3), cl = new Float64Array(MAX * 3), old = new Map(); let nc = 0;
  const kept = [P, Q, V, W, want, firm, jl, al, on, hit, rub, C, ck, cl], KEPT = 1 + kept.reduce((n, a) => n + a.length, 0);
  /* a plane may also have vy, turns (rad/s about x, y, z, about its own point) and from, to: which balls it is there for. A deck has them (animations/whole.js), the road doesn't */
  const t = new Float64Array(12), planes = [{ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, vx: 0, vz: 0, rub: 1 }], posts = [];

  const spin = (i, x, y, z, k) => { const m = i * 9, w = i * 3; W[w] += k * (I[m] * x + I[m + 1] * y + I[m + 2] * z); W[w + 1] += k * (I[m + 3] * x + I[m + 4] * y + I[m + 5] * z); W[w + 2] += k * (I[m + 6] * x + I[m + 7] * y + I[m + 8] * z); };
  /** 1 / how easily part i turns about an axis. */
  const ease = (i, x, y, z) => { const m = i * 9; return x * (I[m] * x + I[m + 1] * y + I[m + 2] * z) + y * (I[m + 3] * x + I[m + 4] * y + I[m + 5] * z) + z * (I[m + 6] * x + I[m + 7] * y + I[m + 8] * z); };
  const push = (i, rx, ry, rz, x, y, z, s) => { const w = i * 3, m = im[i] * s; V[w] += x * m; V[w + 1] += y * m; V[w + 2] += z * m; spin(i, ry * z - rz * y, rz * x - rx * z, rx * y - ry * x, s); };
  const alongEase = (i, rx, ry, rz, x, y, z) => im[i] + ease(i, ry * z - rz * y, rz * x - rx * z, rx * y - ry * x);

  function inertia() {
    for (let i = 0; i < PARTS; i++) { const q = i * 4, w = Q[q], x = Q[q + 1], y = Q[q + 2], z = Q[q + 3], m = i * 9, a = il[i * 3], b = il[i * 3 + 1], c = il[i * 3 + 2], r0 = 1 - 2 * (y * y + z * z), r1 = 2 * (x * y - w * z), r2 = 2 * (x * z + w * y), r3 = 2 * (x * y + w * z), r4 = 1 - 2 * (x * x + z * z), r5 = 2 * (y * z - w * x), r6 = 2 * (x * z - w * y), r7 = 2 * (y * z + w * x), r8 = 1 - 2 * (x * x + y * y);
      I[m] = a * r0 * r0 + b * r1 * r1 + c * r2 * r2; I[m + 1] = I[m + 3] = a * r0 * r3 + b * r1 * r4 + c * r2 * r5; I[m + 2] = I[m + 6] = a * r0 * r6 + b * r1 * r7 + c * r2 * r8; I[m + 4] = a * r3 * r3 + b * r4 * r4 + c * r5 * r5; I[m + 5] = I[m + 7] = a * r3 * r6 + b * r4 * r7 + c * r5 * r8; I[m + 8] = a * r6 * r6 + b * r7 * r7 + c * r8 * r8; }
  }
  /** How joint j is bent now: t[0..3] the turn, t[4..6] the same as rad about x, y, z. */
  const bend = (j) => { quat.from(t, 0, Q, A[j] * 4, Q, B[j] * 4); quat.log(t, 4, t, 0); };

  function joints(h) {
    for (let j = 0; j < JOINTS; j++) {
      const a = A[j], b = B[j], k = j * 3; quat.turn(ra, k, Q, a * 4, la[k], la[k + 1], la[k + 2]); quat.turn(rb, k, Q, b * 4, lb[k], lb[k + 1], lb[k + 2]);
      for (let n = 0; n < 3; n++) err[k + n] = (P[b * 3 + n] + rb[k + n] - P[a * 3 + n] - ra[k + n]) * (BODY.stiff / h);
      // how the joint gives when pushed (symmetric 3 x 3), turned round
      let k0 = im[a] + im[b], k1 = 0, k2 = 0, k4 = k0, k5 = 0, k8 = k0;
      for (let e = 0; e < 2; e++) {
        const m = (e ? b : a) * 9, r = e ? rb : ra, x = r[k], y = r[k + 1], z = r[k + 2], i0 = I[m], i1 = I[m + 1], i2 = I[m + 2], i4 = I[m + 4], i5 = I[m + 5], i8 = I[m + 8];
        // what a push along y, then along z, turns it by
        const y0 = i2 * x - i0 * z, y1 = i5 * x - i1 * z, y2 = i8 * x - i2 * z, z0 = i0 * y - i1 * x, z1 = i1 * y - i4 * x, z2 = i2 * y - i5 * x, x1 = i4 * z - i5 * y, x2 = i5 * z - i8 * y;
        k0 += x1 * z - x2 * y; k1 += y1 * z - y2 * y; k2 += z1 * z - z2 * y; k4 += y2 * x - y0 * z; k5 += z2 * x - z0 * z; k8 += z0 * y - z1 * x;
      }
      const c0 = k4 * k8 - k5 * k5, c1 = k2 * k5 - k1 * k8, c2 = k1 * k5 - k2 * k4, d = 1 / (k0 * c0 + k1 * c1 + k2 * c2), m = j * 9; K[m] = c0 * d; K[m + 1] = K[m + 3] = c1 * d; K[m + 2] = K[m + 6] = c2 * d; K[m + 4] = (k0 * k8 - k2 * k2) * d; K[m + 5] = K[m + 7] = (k1 * k2 - k0 * k5) * d; K[m + 8] = (k0 * k4 - k1 * k1) * d;
      // the muscles, about the axes of the part it hangs from
      for (let n = 0; n < 3; n++) quat.turn(ax, j * 9 + n * 3, Q, a * 4, n === 0 ? 1 : 0, n === 1 ? 1 : 0, n === 2 ? 1 : 0);
      bend(j); const x0 = t[4], y0 = t[5], z0 = t[6]; quat.mul(t, 7, t, 0, [want[j * 4], -want[j * 4 + 1], -want[j * 4 + 2], -want[j * 4 + 3]], 0); quat.log(t, 4, t, 7); const now = [x0, y0, z0], f = Math.max(0, firm[j]);
      for (let n = 0; n < 3; n++) {
        const i = j * 6 + n, q = j * 9 + n * 3, e = ease(a, ax[q], ax[q + 1], ax[q + 2]) + ease(b, ax[q], ax[q + 1], ax[q + 2]), stiff = hinge[j] && n < 2, kk = stiff ? 0 : kp[j] * f, dd = stiff ? 0 : kk * BODY.damp + BODY.own * (j === NECK ? 0.4 : 1);
        if (stiff) { ag[i] = 0; ab[i] = now[n] * (BODY.stiff / h); cap[i] = 1e9; } else { const g = 1 / (h * (dd + h * kk)); ag[i] = g; ab[i] = t[4 + n] * h * kk * g; cap[i] = (most[j * 3 + n] * Math.min(1, f * 1.5 + 0.03) + BODY.own) * h; if (api.drive) { ab[i] -= api.drive[j * 3 + n] * h * g; cap[i] = most[j * 3 + n] * h; } }
        am[i] = 1 / (e + ag[i]); al[i] = clamp(al[i], -cap[i], cap[i]);
        const l = i + 3, over = now[n] > hi[j * 3 + n] ? now[n] - hi[j * 3 + n] : now[n] < lo[j * 3 + n] ? now[n] - lo[j * 3 + n] : 0, was = on[l]; on[l] = stiff || !over ? 0 : over > 0 ? 1 : -1; if (on[l] !== was) al[l] = 0; if (on[l]) { am[l] = 1 / e; ab[l] = clamp(over * (0.15 / h), -6, 6); }
        const s = al[i] + (on[l] ? al[l] : 0); if (s) { spin(b, ax[q], ax[q + 1], ax[q + 2], s); spin(a, ax[q], ax[q + 1], ax[q + 2], -s); }
      }
      push(b, rb[k], rb[k + 1], rb[k + 2], jl[k], jl[k + 1], jl[k + 2], 1); push(a, ra[k], ra[k + 1], ra[k + 2], jl[k], jl[k + 1], jl[k + 2], -1);
    }
  }

  /** One touch: ball s against something that pushes along n. o: the other ball, or -1 - plane. */
  function touch(s, o, nx, ny, nz, deep, h, key) {
    if (nc >= MAX) return; const c = nc++, i = of[s], q = c * 9, r = c * 6, p = i * 3; ck[c] = key; cs[c] = s; ct[c] = o;
    // where: under the ball
    const px = C[s * 3] - nx * radius[s], py = C[s * 3 + 1] - ny * radius[s], pz = C[s * 3 + 2] - nz * radius[s]; cr[r] = px - P[p]; cr[r + 1] = py - P[p + 1]; cr[r + 2] = pz - P[p + 2];
    let ux, uy, uz; if (Math.abs(nx) < 0.7) { const l = 1 / Math.sqrt(1 - nx * nx); ux = (1 - nx * nx) * l; uy = -nx * ny * l; uz = -nx * nz * l; } else { const l = 1 / Math.sqrt(1 - nz * nz); ux = -nz * nx * l; uy = -nz * ny * l; uz = (1 - nz * nz) * l; }
    cn[q] = nx; cn[q + 1] = ny; cn[q + 2] = nz; cn[q + 3] = ux; cn[q + 4] = uy; cn[q + 5] = uz; cn[q + 6] = ny * uz - nz * uy; cn[q + 7] = nz * ux - nx * uz; cn[q + 8] = nx * uy - ny * ux;
    const g = o < 0 && o > -100 ? planes[-1 - o] : null; if (g) { const u = c * 3; cv[u] = g.vx; cv[u + 1] = g.vy || 0; cv[u + 2] = g.vz; if (g.turns) { const [wx, wy, wz] = g.turns, x = px - g.x, y = py - g.y, z = pz - g.z; cv[u] += wy * z - wz * y; cv[u + 1] += wz * x - wx * z; cv[u + 2] += wx * y - wy * x; } } // how fast what he touches goes there
    let b = -1; if (o >= 0) { b = of[o]; cr[r + 3] = px - P[b * 3]; cr[r + 4] = py - P[b * 3 + 1]; cr[r + 5] = pz - P[b * 3 + 2]; }
    for (let n = 0; n < 3; n++) { const x = cn[q + n * 3], y = cn[q + n * 3 + 1], z = cn[q + n * 3 + 2]; cm[c * 3 + n] = 1 / (alongEase(i, cr[r], cr[r + 1], cr[r + 2], x, y, z) + (b >= 0 ? alongEase(b, cr[r + 3], cr[r + 4], cr[r + 5], x, y, z) : 0)); }
    cb[c] = deep > 0 ? deep / h : Math.max(-1.6, (deep + BODY.soft) * (0.12 / h)) * (deep < -BODY.soft ? 1 : 0); // still a gap: it may close it and no more
    const w = old.get(key); for (let n = 0; n < 3; n++) { const l = w ? w[n] : 0; cl[c * 3 + n] = l; if (l) { const x = cn[q + n * 3], y = cn[q + n * 3 + 1], z = cn[q + n * 3 + 2]; push(i, cr[r], cr[r + 1], cr[r + 2], x, y, z, l); if (b >= 0) push(b, cr[r + 3], cr[r + 4], cr[r + 5], x, y, z, -l); } }
  }
  function touches(h) {
    old.clear(); for (let c = 0; c < nc; c++) old.set(ck[c], [cl[c * 3], cl[c * 3 + 1], cl[c * 3 + 2]]); nc = 0;
    for (let s = 0; s < SPOTS; s++) { const i = of[s], k = s * 3; quat.turn(C, k, Q, i * 4, ls[k], ls[k + 1], ls[k + 2]); C[k] += P[i * 3]; C[k + 1] += P[i * 3 + 1]; C[k + 2] += P[i * 3 + 2]; }
    for (let p = 0; p < planes.length; p++) { const g = planes[p]; for (let s = g.from || 0; s < (g.to || SPOTS); s++) { const k = s * 3, d = (C[k] - g.x) * g.nx + (C[k + 1] - g.y) * g.ny + (C[k + 2] - g.z) * g.nz - radius[s]; if (d < 0.02 && d > -0.6) touch(s, -1 - p, g.nx, g.ny, g.nz, d, h, p * 100 + s); } }
    for (let p = 0; p < posts.length; p++) { const g = posts[p]; for (let s = 0; s < SPOTS; s++) { const k = s * 3, x = C[k] - g.x, z = C[k + 2] - g.z, l = Math.sqrt(x * x + z * z) || 1e-6, d = l - g.r - radius[s]; if (d < 0.02 && C[k + 1] < g.top) touch(s, -100, x / l, 0, z / l, d, h, 10000 + p * 100 + s); } }
    if (!api.thin) for (let p = 0; p < PAIRS.length; p++) { const [a, b] = PAIRS[p], x = C[a * 3] - C[b * 3], y = C[a * 3 + 1] - C[b * 3 + 1], z = C[a * 3 + 2] - C[b * 3 + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, d = l - radius[a] - radius[b]; if (d < 0.01) touch(a, b, x / l, y / l, z / l, d, h, 20000 + p); }
  }
  function solve() {
    for (let j = 0; j < JOINTS; j++) {
      const a = A[j], b = B[j], k = j * 3, wa = a * 3, wb = b * 3;
      for (let n = 0; n < 3; n++) {
        const i = j * 6 + n, q = j * 9 + n * 3, x = ax[q], y = ax[q + 1], z = ax[q + 2]; let w = (W[wb] - W[wa]) * x + (W[wb + 1] - W[wa + 1]) * y + (W[wb + 2] - W[wa + 2]) * z, d = 0;
        const l0 = al[i], l1 = clamp(l0 - am[i] * (w + ab[i] + ag[i] * l0), -cap[i], cap[i]); d = l1 - l0; al[i] = l1; if (d) { spin(b, x, y, z, d); spin(a, x, y, z, -d); }
        const l = i + 3; if (on[l]) { w = (W[wb] - W[wa]) * x + (W[wb + 1] - W[wa + 1]) * y + (W[wb + 2] - W[wa + 2]) * z; const m0 = al[l]; let m1 = m0 - am[l] * (w + ab[l]); m1 = on[l] > 0 ? Math.min(0, m1) : Math.max(0, m1); d = m1 - m0; al[l] = m1; if (d) { spin(b, x, y, z, d); spin(a, x, y, z, -d); } }
      }
      const ux = V[wb] + W[wb + 1] * rb[k + 2] - W[wb + 2] * rb[k + 1] - V[wa] - W[wa + 1] * ra[k + 2] + W[wa + 2] * ra[k + 1] + err[k], uy = V[wb + 1] + W[wb + 2] * rb[k] - W[wb] * rb[k + 2] - V[wa + 1] - W[wa + 2] * ra[k] + W[wa] * ra[k + 2] + err[k + 1], uz = V[wb + 2] + W[wb] * rb[k + 1] - W[wb + 1] * rb[k] - V[wa + 2] - W[wa] * ra[k + 1] + W[wa + 1] * ra[k] + err[k + 2], m = j * 9;
      const x = -(K[m] * ux + K[m + 1] * uy + K[m + 2] * uz), y = -(K[m + 3] * ux + K[m + 4] * uy + K[m + 5] * uz), z = -(K[m + 6] * ux + K[m + 7] * uy + K[m + 8] * uz); jl[k] += x; jl[k + 1] += y; jl[k + 2] += z; push(b, rb[k], rb[k + 1], rb[k + 2], x, y, z, 1); push(a, ra[k], ra[k + 1], ra[k + 2], x, y, z, -1);
    }
    for (let c = 0; c < nc; c++) {
      const s = cs[c], o = ct[c], i = of[s], b = o >= 0 ? of[o] : -1, q = c * 9, r = c * 6, p = i * 3, g = o < 0 && o > -100 ? planes[-1 - o] : null, rx = cr[r], ry = cr[r + 1], rz = cr[r + 2];
      let vx = V[p] + W[p + 1] * rz - W[p + 2] * ry, vy = V[p + 1] + W[p + 2] * rx - W[p] * rz, vz = V[p + 2] + W[p] * ry - W[p + 1] * rx; if (b >= 0) { const e = b * 3, sx = cr[r + 3], sy = cr[r + 4], sz = cr[r + 5]; vx -= V[e] + W[e + 1] * sz - W[e + 2] * sy; vy -= V[e + 1] + W[e + 2] * sx - W[e] * sz; vz -= V[e + 2] + W[e] * sy - W[e + 1] * sx; } else if (g) { vx -= cv[c * 3]; vy -= cv[c * 3 + 1]; vz -= cv[c * 3 + 2]; }
      const l0 = cl[c * 3], l1 = Math.max(0, l0 - cm[c * 3] * (vx * cn[q] + vy * cn[q + 1] + vz * cn[q + 2] + cb[c])), d = l1 - l0; cl[c * 3] = l1; if (d) { push(i, rx, ry, rz, cn[q], cn[q + 1], cn[q + 2], d); if (b >= 0) push(b, cr[r + 3], cr[r + 4], cr[r + 5], cn[q], cn[q + 1], cn[q + 2], -d); }
      if (b >= 0) continue; // parts of him slide past each other
      vx = V[p] + W[p + 1] * rz - W[p + 2] * ry - (g ? cv[c * 3] : 0); vy = V[p + 1] + W[p + 2] * rx - W[p] * rz - (g ? cv[c * 3 + 1] : 0); vz = V[p + 2] + W[p] * ry - W[p + 1] * rx - (g ? cv[c * 3 + 2] : 0); const u0 = cl[c * 3 + 1], w0 = cl[c * 3 + 2]; let u1 = u0 - cm[c * 3 + 1] * (vx * cn[q + 3] + vy * cn[q + 4] + vz * cn[q + 5]), w1 = w0 - cm[c * 3 + 2] * (vx * cn[q + 6] + vy * cn[q + 7] + vz * cn[q + 8]);
      const f = SPOT[s].rub * (g ? g.rub : 0.7) * l1, l = Math.sqrt(u1 * u1 + w1 * w1); if (l > f) { u1 *= f / l; w1 *= f / l; } cl[c * 3 + 1] = u1; cl[c * 3 + 2] = w1; push(i, rx, ry, rz, cn[q + 3], cn[q + 4], cn[q + 5], u1 - u0); push(i, rx, ry, rz, cn[q + 6], cn[q + 7], cn[q + 8], w1 - w0);
    }
  }

  const api = {
    /** Nm each joint pushes with besides (JOINTS x 3, about the axes of the part it hangs from), or null. Set anew every tick, not saved. */ drive: null, /** true: parts of him go through each other. */ thin: false, push: al, most, stops: on, touching: () => Array.from({ length: nc }, (_, c) => [cs[c], ct[c]]),
    P, Q, V, W, im, il, want, firm, hit, rub, spots: C, planes, posts, mass: kg * PART.reduce((n, p) => n + p[0], 0), JOINT,
    /** Put him down: q every part's turn (PARTS x 4), hips at x, y, z, all of him going vx, vy, vz and turning wx, wy, wz about his middle. */
    place(turns, x, y, z, vx = 0, vy = 0, vz = 0, wx = 0, wy = 0, wz = 0) {
      Q.set(turns); V.fill(0); W.fill(0); jl.fill(0); al.fill(0); on.fill(0); nc = 0; old.clear(); hit.fill(0); rub.fill(0); ck.fill(0); cl.fill(0); firm.fill(1); want.fill(0); for (let j = 0; j < JOINTS; j++) want[j * 4] = 1; // nothing of an earlier fall: save() holds all of it
      quat.turn(t, 0, Q, 0, ...MID[0]); P[0] = x + t[0]; P[1] = y + t[1]; P[2] = z + t[2]; for (let j = 0; j < JOINTS; j++) { const a = A[j], b = B[j], k = j * 3; quat.turn(ra, k, Q, a * 4, la[k], la[k + 1], la[k + 2]); quat.turn(rb, k, Q, b * 4, lb[k], lb[k + 1], lb[k + 2]); for (let n = 0; n < 3; n++) P[b * 3 + n] = P[a * 3 + n] + ra[k + n] - rb[k + n]; }
      const c = api.middle([0, 0, 0]); for (let i = 0; i < PARTS; i++) { const k = i * 3, dx = P[k] - c[0], dy = P[k + 1] - c[1], dz = P[k + 2] - c[2]; V[k] = vx + wy * dz - wz * dy; V[k + 1] = vy + wz * dx - wx * dz; V[k + 2] = vz + wx * dy - wy * dx; W[k] = wx; W[k + 1] = wy; W[k + 2] = wz; } touches(1 / 360); nc = 0;
    },
    /** A knock on a part: kg m/s, at a point given from its middle (world). */
    knock(i, x, y, z, rx = 0, ry = 0, rz = 0) { inertia(); push(i, rx, ry, rz, x, y, z, 1); },
    /** A turning knock on a part, Nm s (world). */
    twist(i, x, y, z) { inertia(); spin(i, x, y, z, 1); },
    /** The middle of his weight; of: P for where, V for how fast. */
    middle(o, what = P) { o[0] = o[1] = o[2] = 0; let m = 0; for (let i = 0; i < PARTS; i++) { const w = 1 / im[i]; m += w; for (let n = 0; n < 3; n++) o[n] += what[i * 3 + n] * w; } for (let n = 0; n < 3; n++) o[n] /= m; return o; },
    /** One tick. */
    step(dt = 1 / 60) {
      const h = dt / BODY.steps; hit.fill(0); rub.fill(0);
      for (let n = 0; n < BODY.steps; n++) {
        inertia(); for (let i = 0; i < PARTS; i++) V[i * 3 + 1] -= G * h; joints(h); touches(h); for (let r = 0; r < BODY.rounds; r++) solve();
        for (let c = 0; c < nc; c++) { const s = cs[c]; if (ct[c] >= 0) continue; hit[s] += cl[c * 3] / dt; rub[s] += Math.sqrt(cl[c * 3 + 1] * cl[c * 3 + 1] + cl[c * 3 + 2] * cl[c * 3 + 2]) / dt; }
        for (const g of planes) if (g.turns) { const [wx, wy, wz] = g.turns, { nx, ny, nz } = g; g.x += g.vx * h; g.y += (g.vy || 0) * h; g.z += g.vz * h; g.nx += (wy * nz - wz * ny) * h; g.ny += (wz * nx - wx * nz) * h; g.nz += (wx * ny - wy * nx) * h; } // it goes on while he does
        for (let i = 0; i < PARTS; i++) { const k = i * 3, q = i * 4; P[k] += V[k] * h; P[k + 1] += V[k + 1] * h; P[k + 2] += V[k + 2] * h; let x = W[k], y = W[k + 1], z = W[k + 2]; const l = x * x + y * y + z * z; if (l > 1600) { const f = 40 / Math.sqrt(l); W[k] = x *= f; W[k + 1] = y *= f; W[k + 2] = z *= f; } x *= h / 2; y *= h / 2; z *= h / 2; const w = Q[q], a = Q[q + 1], b = Q[q + 2], c = Q[q + 3]; let e = w - x * a - y * b - z * c, f = a + x * w + y * c - z * b, g = b + y * w + z * a - x * c, d = c + z * w + x * b - y * a; const s = 1 / Math.sqrt(e * e + f * f + g * g + d * d); Q[q] = e * s; Q[q + 1] = f * s; Q[q + 2] = g * s; Q[q + 3] = d * s; }
      }
    },
    lo, hi,
    /** How joint j is bent, rad about x, y, z. */
    bent(o, j) { bend(j); o[0] = t[4]; o[1] = t[5]; o[2] = t[6]; return o; },
    /** A point of a part (from the hips, standing) in the world. */
    at(o, k, part, x, y, z) { quat.turn(o, k, Q, part * 4, x - MID[part][0], y - MID[part][1], z - MID[part][2]); for (let n = 0; n < 3; n++) o[k + n] += P[part * 3 + n]; return o; },
    /** The seventeen joints as they are drawn (J in render/rig.js), m from (x, z), heights over plane 0. stance: 1 his right foot is the front one, -1 his left. */
    joints(o, x, z, stance = 1) {
      const g = planes[0], put = (j, part, a, b, c) => { api.at(t, 0, part, a, b, c); o[j * 3] = t[0] - x; o[j * 3 + 1] = t[1] - (g.y - ((t[0] - g.x) * g.nx + (t[2] - g.z) * g.nz) / g.ny); o[j * 3 + 2] = t[2] - z; }; put(J.HIPS, PELVIS, 0, 0, 0); put(J.CHEST, CHEST, 0, S.spine, 0); put(J.HEAD, HEAD, 0, S.spine + S.neck, 0);
      for (let s = 0; s < 2; s++) { const z = s ? 1 : -1, n = z * stance > 0 ? 0 : 1; put(J.HIPN + n, PELVIS, 0, 0, z * S.hip); put(J.SHN + n, CHEST, 0, S.spine, z * S.shoulder); put(J.ELBN + n, UPPER + s, 0, S.spine - S.upper, z * S.shoulder); put(J.HANDN + n, FORE + s, 0, S.spine - S.upper - S.fore, z * S.shoulder); put(J.KNEEN + n, THIGH + s, 0, -S.thigh, z * S.hip); put(J.ANKN + n, SHIN + s, 0, -S.thigh - S.shin, z * S.hip); put(J.TOEN + n, FOOT + s, 0.16, -S.thigh - S.shin - 0.045, z * S.hip); }
      return o;
    },
    /** Worst gap in his joints, m: for the tests. */
    gap() { let w = 0; for (let j = 0; j < JOINTS; j++) { const k = j * 3; quat.turn(t, 0, Q, A[j] * 4, la[k], la[k + 1], la[k + 2]); quat.turn(t, 3, Q, B[j] * 4, lb[k], lb[k + 1], lb[k + 2]); let d = 0; for (let n = 0; n < 3; n++) { const o = P[B[j] * 3 + n] + t[3 + n] - P[A[j] * 3 + n] - t[n]; d += o * o; }; w = Math.max(w, Math.sqrt(d)); } return w; },
    /** All of him as flat numbers (KEPT of them), also what his joints and the road pushed with: gone on from there he falls exactly as he would have. */
    save(o = new Float64Array(KEPT), k = 0) { o[k++] = nc; for (const a of kept) { o.set(a, k); k += a.length; } return o; },
    load(o, k = 0) { nc = o[k++]; for (const a of kept) { a.set(o.subarray(k, k + a.length)); k += a.length; } old.clear(); },
  };
  return api;
}
