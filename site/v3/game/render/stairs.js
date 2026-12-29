/* Stairs as drawn: a tread and a riser for every step and a solid side down to the ground, in the same mesh as the sidewalks (roads.js buildWalk), so they cost no extra draw. The shape is world/stairs.js. Render only. */
import { VIEW_EX } from './scale.js';

const ZERO4 = [0, 0, 0, 0], ZERO2 = [0, 0], FOOT = 0.4; // m the sides go into the ground
const DARK = 3.2;                                       // risers against treads, in the sidewalk shader's darker slabs (vA.w)

/** Add a stairway to a mesh being built. M: the builder; e, s: the street whose weather it has; ground(x, z). */
export function buildStairs(M, f, e, s0, ground) {
  const at = (s) => { const q = Math.min(f.n - 1.0001, Math.max(0, s / f.d)), i = Math.floor(q), t = q - i; return [f.x[i] + t * (f.x[i + 1] - f.x[i]), f.z[i] + t * (f.z[i + 1] - f.z[i]), f.tx[i], f.tz[i]]; }, len = (f.n - 1) * f.d;
  const edge = (s, o) => { const [x, z, tx, tz] = at(s); return [x - tz * o * f.half, z + tx * o * f.half, tx, tz]; }, vert = (p, y, gx, gz, lat, s, w) => M.vert(p[0], y * VIEW_EX, p[1], gx, gz, [lat, s, -1, w], ZERO4, ZERO2, e, s0);
  const quad = (a, b, c, d) => M.idx.push(a, b, c, b, d, c);
  f.noses.forEach(([s, y], k) => {
    const to = k + 1 < f.noses.length ? f.noses[k + 1][0] : len, l = edge(s, -1), r = edge(s, 1), n = 6;
    quad(...[[l, y - f.up], [r, y - f.up], [l, y], [r, y]].map(([p, v], i) => vert(p, v, l[2] * n, l[3] * n, i & 1 ? f.half : -f.half, s, DARK))); // the riser looks down the hill
    const cuts = [s]; for (let q = s + 2; q < to - 0.5; q += 2) cuts.push(q); cuts.push(to); // a landing may bend
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], P = [edge(a, -1), edge(a, 1), edge(b, -1), edge(b, 1)]; quad(...P.map((p, q) => vert(p, y + 0.01, 0, 0, q & 1 ? f.half : -f.half, q < 2 ? a : b, 0)));
      for (const o of [0, 1]) { const p = P[o], q = P[o + 2], w = o ? 1 : -1, gx = w * p[3] * n, gz = -w * p[2] * n, low = Math.min(ground(p[0], p[1]), ground(q[0], q[1]), y - f.up) - FOOT; quad(vert(p, low, gx, gz, 0, a, 1.5), vert(q, low, gx, gz, 0, b, 1.5), vert(p, y, gx, gz, 0, a, 1.5), vert(q, y, gx, gz, 0, b, 1.5)); }
    }
  });
}
