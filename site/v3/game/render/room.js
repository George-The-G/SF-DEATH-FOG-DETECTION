/* Room for clothes between the parts of the body, in the picture only. In the lowest tucks the pose folds him up like a stick figure: a knee ends up inside the chest and a forearm inside the back. There no cloth can lie between them.
   So before the clothes go on, the chest comes up off the knees and the arms come off the back, as far as flesh and fabric are thick. Hands that hold something (the road, the board) stay where they are. No three.js, no DOM. Lengths in metres of the usual figure (K = 1). */
import { J } from './rig.js';
const { hypot, min, max } = Math, TRUNK = 0.078, CLOTH = 0.032, SIDE = 0.235, MOST = 0.15; // half as deep as the trunk under clothes; two layers of cloth; half as wide as a shirt; how far the chest may move
const LEGS = [[J.HIPN, J.KNEEN, 0.074, 0.066], [J.HIPT, J.KNEET, 0.074, 0.066], [J.KNEEN, J.ANKN, 0.066, 0.05], [J.KNEET, J.ANKT, 0.066, 0.05]], ARMS = [[J.SHN, J.ELBN, J.HANDN], [J.SHT, J.ELBT, J.HANDT]];

/** w: 17 x 3 numbers, changed in place. bow: the bend of the back [across, ahead] or null; side: 1 or -1, the stance; K: his size; floor: how high the road is.
    held: [near, far], 0..1, how much each hand holds the board: it stays there, as one on the road does; or null.
    ease: { by, k, turn } or null: by, 51 numbers that belong to him, is what was added in the last picture; k is how much of the way to the new it goes in this one, 1 for all of it; turn is where he faces. So nothing jumps when a knee comes near or a hand lets go of the road. */
export function makeRoom(w, bow, side, K, floor = -1e9, ease = null, held = null) {
  if (!ease) return shove(w, bow, side, K, floor, held); was.set(w); shove(w, bow, side, K, floor, held); const { by, k, turn } = ease, c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i < 51; i += 3) { const x = w[i] - was[i], y = w[i + 1] - was[i + 1], z = w[i + 2] - was[i + 2]; by[i] += (x * c + z * s - by[i]) * k; by[i + 1] += (y - by[i + 1]) * k; by[i + 2] += (z * c - x * s - by[i + 2]) * k; w[i] = was[i] + by[i] * c - by[i + 2] * s; w[i + 1] = was[i + 1] + by[i + 1]; w[i + 2] = was[i + 2] + by[i] * s + by[i + 2] * c; }
}
const was = new Float64Array(51), slope = (x) => { x = min(1, max(0, x)); return x * x * (3 - 2 * x); };
function shove(w, bow, side, K, floor, held) {
  const g = (i, k) => w[3 * i + k], H = [g(J.HIPS, 0), g(J.HIPS, 1), g(J.HIPS, 2)], C = [g(J.CHEST, 0), g(J.CHEST, 1), g(J.CHEST, 2)], S = C.map((c, k) => c - H[k]), l = hypot(...S) || 1, up = S.map((x) => x / l); let O = [0, 1, 2].map((k) => g(J.SHN, k) - g(J.SHT, k)); const lo = hypot(...O) || 1; O = O.map((x) => x / lo);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], F = cross(up, O).map((x) => x * side), lf = hypot(...F) || 1; for (let k = 0; k < 3; k++) F[k] /= lf; // out of the chest
  /* how far the chest has to come back, so that every place of the trunk clears every leg in front of it */
  const off = (y, a) => slope((y - floor - 0.17 * K) / (0.12 * K)) * (1 - (held ? held[a] : 0)); // 0: his hand is on the road, or holds the board, and stays there
  let back = 0; for (let i = 0; i <= 6; i++) {
    const s = 0.4 + 0.1 * i, arch = bow ? bow[1] * K * 4 * s * (1 - s) : 0, p = [0, 1, 2].map((k) => H[k] + S[k] * s + F[k] * arch);
    for (const [a, b, r0, r1] of LEGS) for (let q = 0; q <= 5; q++) { const u = q / 5, d = [0, 1, 2].map((k) => g(a, k) + (g(b, k) - g(a, k)) * u - p[k]), ahead = d[0] * F[0] + d[1] * F[1] + d[2] * F[2], wide = d[0] * O[0] + d[1] * O[1] + d[2] * O[2], along = d[0] * up[0] + d[1] * up[1] + d[2] * up[2], r = (TRUNK + CLOTH + r0 + (r1 - r0) * u) * K, away = hypot(max(0, Math.abs(wide) - 0.1 * K), along); if (away >= r || ahead < -0.12 * K) continue; back = max(back, ((Math.sqrt(r * r - away * away) - ahead) / s) * slope((ahead / K + 0.12) / 0.09)); }
  }
  back = back > 0 ? MOST * K * (1 - Math.exp(-back / (MOST * K) * 1.15)) : 0;
  const old = ARMS.map(([s, e, h]) => [s, e, h].map((i) => [g(i, 0), g(i, 1), g(i, 2)])); if (back > 0) { const N = S.map((x, k) => x - F[k] * back), n = l / (hypot(...N) || 1), M = N.map((x, k) => H[k] + x * n - C[k]);
    let part = 1; old.forEach(([s, e, h], a) => { const stay = 1 - off(h[1], a); if (stay <= 0) return; const l1 = hypot(e[0] - s[0], e[1] - s[1], e[2] - s[2]) + hypot(h[0] - e[0], h[1] - e[1], h[2] - e[2]), far = (t) => hypot(...[0, 1, 2].map((k) => s[k] + M[k] * stay * t - h[k])) > l1 * 0.995; if (!far(1)) return; let lo = 0, hi = 1; for (let i = 0; i < 6; i++) { const t = (lo + hi) / 2; if (far(t)) hi = t; else lo = t; } part = min(part, lo); }); for (let k = 0; k < 3; k++) M[k] *= part; // no further than an arm is long whose hand stays where it is
    for (const i of [J.CHEST, J.HEAD, J.SHN, J.SHT]) for (let k = 0; k < 3; k++) w[3 * i + k] += M[k]; ARMS.forEach(([, e, h], a) => { const go = off(old[a][2][1], a); for (let k = 0; k < 3; k++) { w[3 * e + k] += M[k] * (0.5 + 0.5 * go); w[3 * h + k] += M[k] * go; } }); for (let k = 0; k < 3; k++) { C[k] += M[k]; S[k] = C[k] - H[k]; } }
  /* the arms off the trunk: whatever of a forearm lies inside it goes the shortest way out */
  const L = S[0] * S[0] + S[1] * S[1] + S[2] * S[2], out = (p, r) => { const u0 = ((p[0] - H[0]) * S[0] + (p[1] - H[1]) * S[1] + (p[2] - H[2]) * S[2]) / L, u = min(1.05, max(-0.35, u0)), fade = min(1, max(0, (u0 + 0.65) / 0.3)) * min(1, max(0, (1.2 - u0) / 0.15)), arch = bow ? bow[1] * K * 4 * min(1, max(0, u)) * (1 - min(1, max(0, u))) : 0, d = [0, 1, 2].map((k) => p[k] - H[k] - S[k] * u - F[k] * arch), x = d[0] * O[0] + d[1] * O[1] + d[2] * O[2], z = d[0] * F[0] + d[1] * F[1] + d[2] * F[2], a = (SIDE + r) * K, b = (TRUNK + 0.035 + r) * K, q = hypot(x / a, z / b); if (q >= 1 || fade <= 0) return null; const gx = x / (a * a), gz = z / (b * b) + (Math.abs(z) < 1e-4 ? -1e-3 : 0), n = hypot(gx, gz) || 1, go = fade * min(0.16 * K, (1 - q) * (a * Math.abs(gx) + b * Math.abs(gz)) / n); return [0, 1, 2].map((k) => (O[k] * gx + F[k] * gz) / n * go); };
  for (const [a1, [s, e, h]] of ARMS.entries()) {
    const free = off(g(h, 1), a1); for (let turn = 0; turn < 2; turn++) {
      const E = [g(e, 0), g(e, 1), g(e, 2)], A = [g(h, 0), g(h, 1), g(h, 2)], m1 = out(E, 0.05), m2 = free > 0 ? out(A, 0.05) : null, m3 = out(E.map((x, k) => (x + A[k]) / 2), 0.045); for (let k = 0; k < 3; k++) { if (m1) w[3 * e + k] += m1[k]; if (m2) w[3 * h + k] += m2[k] * free; if (m3 && !m1 && !m2) { w[3 * e + k] += m3[k]; w[3 * h + k] += m3[k] * free; } }
    }
    const [s0, e0, h0] = old[a1], l1 = hypot(e0[0] - s0[0], e0[1] - s0[1], e0[2] - s0[2]), l2 = hypot(h0[0] - e0[0], h0[1] - e0[1], h0[2] - e0[2]); // the bones keep their length: the elbow goes where both reach
    const D = [0, 1, 2].map((k) => g(h, k) - g(s, k)); let d = hypot(...D) || 1e-6; const reach = (l1 + l2) * 0.99999; if (d > reach) { if (free > 0) for (let k = 0; k < 3; k++) w[3 * h + k] += (g(s, k) + (D[k] / d) * reach - w[3 * h + k]) * free; d = reach; } const n = D.map((x) => x / (hypot(...D) || 1)), t = min(l1, max(-l1, (d * d + l1 * l1 - l2 * l2) / (2 * d))), bend = Math.sqrt(max(0, l1 * l1 - t * t)); let P = [0, 1, 2].map((k) => g(e, k) - g(s, k)); const pn = P[0] * n[0] + P[1] * n[1] + P[2] * n[2]; P = P.map((x, k) => x - n[k] * pn); const lp = hypot(...P); if (lp > 1e-4) for (let k = 0; k < 3; k++) w[3 * e + k] = g(s, k) + n[k] * t + (P[k] / lp) * bend;
  }
}
