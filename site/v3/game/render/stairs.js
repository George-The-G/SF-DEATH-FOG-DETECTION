/* Stairs as drawn: a tread and a riser for every step and a solid side down to the ground, in the same mesh as the sidewalks (roads.js buildWalk), so they cost no extra draw. The shape is world/stairs.js. Render only. */
import { RAIL_UP } from '../world/stairs.js';
import { ENTITY_SCALE, VIEW_EX } from './scale.js';

const ZERO4 = [0, 0, 0, 0], ZERO2 = [0, 0], FOOT = 0.4; // m the sides go into the ground
const DARK = 3.2;                                       // risers against treads, in the sidewalk shader's darker slabs (vA.w)

const BAR = 0.03, POSTS = 3, SAG = 0.07, LEVEL = 1.6;   // m: half as thick as a handrail, how far apart its posts stand, how far a straight bar may be off its true line, and a landing this long makes it level

/** The handrails: a bar of two crossed strips and thin posts, 8 triangles every few metres. world: world.stairs. */
export function buildRails(M, f, e, s0, world) {
  if (!f.rails) return; const N = f.noses, end = N[N.length - 1][0], up = RAIL_UP * ENTITY_SCALE, S = [0, 0, -3, 0]; let j = 0;
  const over = (s) => { while (j > 0 && N[j][0] > s) j--; while (j < N.length - 2 && N[j + 1][0] <= s) j++; const [a, y0] = N[j], [b, y1] = N[j + 1], c = Math.max(a, b - LEVEL); return y0 + (y1 - y0) * Math.min(1, Math.max(0, s - c) / (b - c || 1)); }; // from step to step, level over a landing
  const v = (x, y, z, gx, gz) => M.vert(x, y, z, gx, gz, S, ZERO4, ZERO2, e, s0), quad = (p, q, r, t) => M.idx.push(p, q, r, q, t, r);
  for (const o of world.railsOf(f)) {
    const where = (s) => { const q = Math.min(f.n - 1.0001, Math.max(0, s / f.d)), i = Math.floor(q), t = q - i, k = i + 1, tx = f.tx[i] + t * (f.tx[k] - f.tx[i]), tz = f.tz[i] + t * (f.tz[k] - f.tz[i]); return [f.x[i] + t * (f.x[k] - f.x[i]) - tz * o, over(s) * VIEW_EX, f.z[i] + t * (f.z[k] - f.z[i]) + tx * o, tx, tz]; };
    let last = null; for (let s = N[0][0]; ;) {
      const [x, y, z, tx, tz] = where(s), h = y + up, now = [v(x, h - BAR, z, -tz * 4, tx * 4), v(x, h + BAR, z, -tz * 4, tx * 4), v(x + tz * BAR, h, z - tx * BAR, 0, 0), v(x - tz * BAR, h, z + tx * BAR, 0, 0)];
      if (last) { quad(last[0], now[0], last[1], now[1]); quad(last[2], now[2], last[3], now[3]); } last = now;
      for (const [dx, dz] of [[tx, tz], [-tz, tx]]) quad(v(x - dx * BAR, y - 0.1, z - dz * BAR, dz * 4, -dx * 4), v(x + dx * BAR, y - 0.1, z + dz * BAR, dz * 4, -dx * 4), v(x - dx * BAR, h, z - dz * BAR, dz * 4, -dx * 4), v(x + dx * BAR, h, z + dz * BAR, dz * 4, -dx * 4));
      if (s >= end) break; let to = Math.min(end, s + POSTS); const p = [x, y, z]; // the next post: as far as one straight bar goes
      for (; to > s + 0.6; to -= 0.4) { const q = where(to); if ([0.25, 0.5, 0.75].every((t) => { const m = where(s + t * (to - s)); return p.every((a, c) => Math.abs(a + t * (q[c] - a) - m[c]) < (c === 1 ? 2 * SAG : SAG)); })) break; }
      s = end - to < 0.5 ? end : to;
    }
  }
}

/** Add a stairway to a mesh being built. M: the builder; e, s: the street whose weather it has; ground(x, z). */
export function buildStairs(M, f, e, s0, ground) {
  const at = (s) => { const q = Math.min(f.n - 1.0001, Math.max(0, s / f.d)), i = Math.floor(q), t = q - i; return [f.x[i] + t * (f.x[i + 1] - f.x[i]), f.z[i] + t * (f.z[i + 1] - f.z[i]), f.tx[i], f.tz[i]]; }, len = (f.n - 1) * f.d;
  const edge = (s, o) => { const [x, z, tx, tz] = at(s); return [x - tz * o * f.half, z + tx * o * f.half, tx, tz]; }, vert = (p, y, gx, gz, lat, s, w) => M.vert(p[0], y * VIEW_EX, p[1], gx, gz, [lat, s, -1, w], ZERO4, ZERO2, e, s0);
  const quad = (a, b, c, d) => M.idx.push(a, b, c, b, d, c);
  const first = f.noses.length ? f.noses[0][0] : len, treads = first > 0.3 ? [[0, f.lo], ...f.noses] : f.noses; // level ground before the first step, or a landing without any
  treads.forEach(([s, y], k) => {
    const to = k + 1 < treads.length ? treads[k + 1][0] : len, l = edge(s, -1), r = edge(s, 1), n = 6;
    quad(...[[l, y - f.up], [r, y - f.up], [l, y], [r, y]].map(([p, v], i) => vert(p, v, l[2] * n, l[3] * n, i & 1 ? f.half : -f.half, s, DARK))); // the riser looks down the hill
    const cuts = [s]; for (let q = s + 2; q < to - 0.5; q += 2) cuts.push(q); cuts.push(to); // a landing may bend
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1], P = [edge(a, -1), edge(a, 1), edge(b, -1), edge(b, 1)]; quad(...P.map((p, q) => vert(p, y + 0.01, 0, 0, q & 1 ? f.half : -f.half, q < 2 ? a : b, 0)));
      for (const o of [0, 1]) { const p = P[o], q = P[o + 2], w = o ? 1 : -1, gx = w * p[3] * n, gz = -w * p[2] * n, low = Math.min(ground(p[0], p[1]), ground(q[0], q[1]), y - f.up) - FOOT; quad(vert(p, low, gx, gz, 0, a, 1.5), vert(q, low, gx, gz, 0, b, 1.5), vert(p, y, gx, gz, 0, a, 1.5), vert(q, y, gx, gz, 0, b, 1.5)); }
    }
  });
}
