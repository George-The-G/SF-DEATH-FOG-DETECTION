/* His skeleton as one jointed body (pose.js, for a figure whose joints the simulation has). pose.js works out the posture he means to have; here his muscles take him there.
   Hips, waist, back, shoulders, elbows, knees and neck are solved together, each part with its own weight, so whatever moves one of them moves the others.
     expects   he knows what he is about to do himself, and his muscles make up for it beforehand: with nothing unforeseen and strength to spare he goes exactly where he means to
     surprise  what the road does to him beyond that (a kerb, a landing, wheels that let go or bite, a knock on an arm) goes through all of him before he has answered it
     strength  no joint pushes harder than a person's; asked for more, the whole move takes longer
   Drawing only, no DOM. His weight stays where the physics has it: everything here is measured from there, and pose.js puts his hips under it afterwards. All masses are shares of his own. */
import { J, BONE } from './rig.js';
import { braceAt, styleOn } from '../skater/biomech.js';

export const SKELETON = {
  expects: [0.55, 0.35], // share of his own arms' swing his trunk makes up for beforehand: no skill, and how much more with full skill [ASSUMED]
  notice: [0.13, -0.07], // s until he has got used to another push from the road: no skill, and how much sooner with full skill [ASSUMED]
  most: { hips: 1.8, waist: 2.2, fold: 3.6, side: 2.6, lift: 0.8, swing: 0.7, bend: 0.55, knee: 1.4 }, // Nm for each kg of him, strength 1
  least: 0.45, // but never slower than this share
  damp: 1.3, // how his joints settle: 1 comes to rest without swinging past, less swings past. Times his style (p.damp)
  loose: 0.35, // share of a knock from the road his relaxed knees and hips leave for the rest of him to feel [ASSUMED]
  neck: [14, 0.1, 22], // his neck is firm: his head goes with his chest and only the quick jolts stay behind. 1/s, how quickly his head comes along; rad it can make up for; 1/s, how quick the neck is. Loose (0.32) it held his head in one place, and that rocked it from side to side
  eyes: [9, 0.5], // what a person does hold still is not where his head is but which way up: 1/s, how quickly it goes over with him, and the share of his lean to the side his eyes take back out of it
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const S = SKELETON.most, H = 1e-4;
/* The joints solved together: where they are in the numbers of pose.js, the most they can push with, and the turning weight of the parts themselves (m2) */
const DOF = [[3, S.hips, 0.004], [4, S.waist, 0.006], [5, S.fold, 0.008], [6, S.side, 0.008], [9, S.lift, 4e-4], [10, S.swing, 4e-4], [11, S.bend, 4e-4], [12, S.lift, 4e-4], [13, S.swing, 4e-4], [14, S.bend, 4e-4], [17, S.knee, 0.002], [18, S.knee, 0.002]], N = DOF.length, ARM = 4;
const LIMB = DOF.map((d, k) => (k < ARM ? 1 : k < ARM + 6 ? 2 : 0)), EASY = [0, 0, 0]; // whose tension it goes by: his legs', his waist's or his arms'
/* his weight in points on the joints: [from, to, how far along, share] */
const PART = [[J.HIPS, J.CHEST, 0.35, 0.16], [J.HIPS, J.CHEST, 0.9, 0.16], [J.HIPN, J.HIPT, 0, 0.03], [J.HIPN, J.HIPT, 1, 0.03], [J.SHN, J.SHT, 0, 0.06], [J.SHN, J.SHT, 1, 0.06], [J.CHEST, J.HEAD, 1, 0.08],
  ...[0, 1].flatMap((s) => [[J.SHN + s, J.ELBN + s, 0.5, 0.027], [J.ELBN + s, J.HANDN + s, 0.6, 0.022], [J.HIPN + s, J.KNEEN + s, 0.45, 0.1], [J.KNEEN + s, J.ANKN + s, 0.5, 0.061]])], P = PART.length;

/** build(x): joints j for the numbers x. neck: where his head is off the line of his back, rad: forward, and out to the front shoulder. */
export function createSkeleton(build, j, neck) {
  const p0 = new Float64Array(P * 3), p1 = new Float64Array(P * 3), Jr = new Float64Array(P * 3 * N), Jc = new Float64Array(3 * N), M = new Float64Array(N * N), L = new Float64Array(N * N), q = new Float64Array(N), a = new Float64Array(N), des = new Float64Array(N), usual = [0, 0, 0], gust = [0, 0, 0], arm = new Float64Array(6), armV = new Float64Array(6), grip = [[1, 1], [1, 1], [1, 1]], head = [0, 0, 0], headV = [0, 0, 0], give = [0, 0];
  const aim = [0, 1, 0], crown = [0, 1, 0], crownV = [0, 0, 0]; let seen = false, level = false, held1 = false;
  const points = (o) => { for (let i = 0; i < P; i++) { const [f, t, k] = PART[i]; for (let n = 0; n < 3; n++) o[i * 3 + n] = j[f * 3 + n] * (1 - k) + j[t * 3 + n] * k; } };
  /* how every part moves with every joint, seen from the middle of his weight */
  function weigh(x) {
    build(x); points(p0);
    for (let k = 0; k < N; k++) {
      const i = DOF[k][0], keep = x[i]; x[i] = keep + H; build(x); points(p1); x[i] = keep;
      for (let n = 0; n < 3; n++) { let c = 0; for (let m = 0; m < P; m++) { const d = (p1[m * 3 + n] - p0[m * 3 + n]) / H; Jr[(m * 3 + n) * N + k] = d; c += d * PART[m][3]; } Jc[n * N + k] = c; for (let m = 0; m < P; m++) Jr[(m * 3 + n) * N + k] -= c; }
    }
    M.fill(0); for (let r = 0; r < P * 3; r++) { const m = PART[(r / 3) | 0][3]; for (let k = 0; k < N; k++) { const f = Jr[r * N + k] * m; if (f) for (let l = 0; l <= k; l++) M[k * N + l] += f * Jr[r * N + l]; } }
    for (let k = 0; k < N; k++) { M[k * N + k] += DOF[k][2]; for (let l = 0; l < k; l++) M[l * N + k] = M[k * N + l]; }
  }
  const held = (k, own) => k >= ARM && k < ARM + 6 && own[k - ARM < 3 ? 0 : 1] > 0.5;
  return {
    q: DOF.map((d) => d[0]),
    /** One frame. x, v: where he is and how fast he goes there; goal: where he means to be; rate(i): how quick that joint is, 1/s. push: what holds him up from the road, m/s2: along the board, up, out over the toes.
        damp, tense: his style, and how far his legs, waist and arms are braced (+) or loose (-) around it just now (TENSE in skater/biomech.js).
        arms: where the simulation has his arms (6 numbers) with own[side]: how much each goes by it; they swing as they do, and the rest of him feels it. */
    step(x, v, goal, rate, dt, { push, arms, own, skill = 0.55, strength = 1, damp = 1, tense = EASY, still = false }) {
      if (!(dt > 0)) return; for (let l = 0; l < 3; l++) braceAt(grip[l], styleOn(l, damp, true), tense[l] || 0); const know = SKELETON.expects[0] + SKELETON.expects[1] * skill, slow = 1 - Math.exp(-dt / (SKELETON.notice[0] + SKELETON.notice[1] * skill)), rest = still || !seen;
      for (let n = 0; n < 3; n++) { if (rest) usual[n] = push[n]; gust[n] = clamp(push[n] - usual[n], -9, 9) * SKELETON.loose * grip[0][0]; usual[n] += (push[n] - usual[n]) * slow; }
      weigh(x); q.fill(0);
      for (let k = 0; k < N; k++) for (let n = 0; n < 3; n++) q[k] -= Jc[n * N + k] * gust[n]; // the road pushes at his hips; his weight stays behind
      for (let i = 0; i < 6; i++) { const s = i < 3 ? 0 : 1, w = (arms[i] - arm[i]) / dt, acc = rest || own[s] < 0.5 ? 0 : clamp(w - armV[i], -8, 8) / dt; armV[i] = rest ? 0 : w; arm[i] = arms[i]; if (acc) for (let k = 0; k < N; k++) if (!held(k, own)) q[k] -= (1 - know) * M[k * N + ARM + i] * acc; }
      for (let k = 0; k < N; k++) for (let l = 0; l < N; l++) L[k * N + l] = held(k, own) || held(l, own) ? +(k === l) : M[k * N + l];
      for (let c = 0; c < N; c++) for (let r = c + 1; r < N; r++) { const f = L[r * N + c] / L[c * N + c]; L[r * N + c] = f; if (f) for (let l = c + 1; l < N; l++) L[r * N + l] -= f * L[c * N + l]; }
      const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
      for (let n = 0; n < steps; n++) {
        for (let k = 0; k < N; k++) { const i = DOF[k][0], w = rate(i); des[k] = held(k, own) ? 0 : (goal[i] - x[i]) * w * w * grip[LIMB[k]][0] - Math.min(1.3 / h, 2 * SKELETON.damp * grip[LIMB[k]][1] * w) * v[i]; /* no more than one small step can take */ }
        let give = 1; for (let k = 0; k < N; k++) { let t = 0; if (!held(k, own)) for (let l = 0; l < N; l++) t += M[k * N + l] * des[l]; a[k] = t; give = Math.min(give, DOF[k][1] * strength / (Math.abs(t) || 1e-9)); }
        give = Math.max(give, SKELETON.least); for (let k = 0; k < N; k++) a[k] = held(k, own) ? 0 : a[k] * give + q[k]; // where one joint can't push harder all of him goes slower: he moves as one, he doesn't fall apart
        for (let r = 1; r < N; r++) for (let l = 0; l < r; l++) a[r] -= L[r * N + l] * a[l];
        for (let r = N - 1; r >= 0; r--) { for (let l = r + 1; l < N; l++) a[r] -= L[r * N + l] * a[l]; a[r] /= L[r * N + r]; }
        for (let k = 0; k < N; k++) if (!held(k, own)) { const i = DOF[k][0]; v[i] = clamp(v[i] + a[k] * h, -14, 14); x[i] += v[i] * h; }
      }
      seen = true;
    },
    /** His head, once the rest of him is in place. His eyes hold it still and his neck makes up for what his chest does: it goes along with where he is going, not with every movement on the way. The neck gives only so far; then the head comes along.
        turn: how far the board has turned under him since the last frame, rad. */
    look(x, turn, dt, still) {
      neck[0] = neck[1] = 0; build(x); const [w, top, quick] = SKELETON.neck, C = J.HEAD * 3, c = Math.cos(x[4]), s = Math.sin(x[4]);
      if (still || !level) { for (let n = 0; n < 3; n++) { head[n] = j[C + n]; headV[n] = 0; } give[0] = give[1] = 0; level = true; return; }
      const ct = Math.cos(turn), st = Math.sin(turn); for (const o of [head, headV]) { const a = o[0], b = o[2]; o[0] = a * ct + b * st; o[2] = b * ct - a * st; }
      const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps; for (let i = 0; i < steps; i++) for (let n = 0; n < 3; n++) { headV[n] += ((j[C + n] - head[n]) * w * w - 2 * w * headV[n]) * h; head[n] += headV[n] * h; }
      const d0 = (head[0] - j[C]) / BONE.neck, d2 = (head[2] - j[C + 2]) / BONE.neck, f = 1 - Math.exp(-quick * dt); let a = d0 * c + d2 * s, b = d0 * s - d2 * c; const l = Math.hypot(a, b), k = l > 1e-6 ? (top * Math.tanh(l / top)) / l : 1;
      give[0] += (a * k - give[0]) * f; give[1] += (b * k - give[1]) * f; neck[0] = give[0]; neck[1] = give[1];
    },
    /** Which way up his head is, drawn by entities.js. o: joints as drawn, h: which way the board points, face: where he looks, from there; to: gets it, in the board's frame. */
    upright(o, h, face, dt, still, to) {
      const [w, side] = SKELETON.eyes, A = J.HEAD * 3, B = J.CHEST * 3, c = Math.cos(h), s = Math.sin(h), sx = -Math.sin(face), sz = Math.cos(face); let x = o[A] - o[B], y = o[A + 1] - o[B + 1], z = o[A + 2] - o[B + 2], l = Math.hypot(x, y, z) || 1; x *= 0.65 / l; y = (y * 0.65) / l + 0.35; z *= 0.65 / l;
      const over = (x * sx + z * sz) * side; x -= over * sx; z -= over * sz; l = Math.hypot(x, y, z) || 1; aim[0] = (x * c - z * s) / l; aim[1] = y / l; aim[2] = (x * s + z * c) / l; // held against the world, the board turns under him
      const steps = Math.max(1, Math.ceil(dt * 120)), q = dt / steps; if (still || !held1) { for (let n = 0; n < 3; n++) { crown[n] = aim[n]; crownV[n] = 0; } held1 = true; } else for (let i = 0; i < steps; i++) for (let n = 0; n < 3; n++) { crownV[n] += ((aim[n] - crown[n]) * w * w - 2 * w * crownV[n]) * q; crown[n] += crownV[n] * q; }
      l = Math.hypot(...crown) || 1; to[0] = (crown[0] * c + crown[2] * s) / l; to[1] = crown[1] / l; to[2] = (crown[2] * c - crown[0] * s) / l; return to;
    },
    forget() { seen = level = held1 = false; neck[0] = neck[1] = 0; },
  };
}
