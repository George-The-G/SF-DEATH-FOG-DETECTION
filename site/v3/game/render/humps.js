/* Speed humps as drawn: a piece of street laid over the street, in the same mesh as the sidewalks (roads.js buildWalk), so they cost no extra draw. The shape is world/humps.js. Render only.
   White arrowheads point the way traffic goes, on the side it comes from, as San Francisco paints them: a hump has one with a small triangle under it, a cushion two. */
import { GUTTER, SIDE, RAMP, CUSHION, TABLE, along, across } from '../world/humps.js';
import { VIEW_EX } from './scale.js';

const ROWS = 6, WIDE = 2.5, OVER = 1, PAINT = 1.5, UP = 0.004; // pieces along it, and m across it at most (the depth offset of a larger triangle near the camera is far too big, and it covers the paint); how far asphalt and paint win over the street under them (aSpot.w in roads.js), as little as will do, or they cover the wheels on them; m the paint lies above the asphalt
/* The street shader paints a stop line from 4.1 to 4.5 m before a junction. A place that says it is there, wherever it is, is worn white paint. On country roads, which have no stop lines, it knows the paint by these very numbers (roads.js). */
const WHITE = [[0, 4.3, 9, 100], [0, 1, 0, 1], [0, 0]]; // one lane, arriving there
const A = [0, 0], B = [0, 0], far = (bs, b) => Math.max(0, bs[0] - b, b - bs.at(-1)); // m from a piece

/** Add one to a mesh being built. M: the builder; q: of world.humps.list; g: the graph; road: world.road; marks: [aB, aPad] of the street, so that its own lines go on over it. */
export function buildHump(M, q, g, road, [lanes, pads]) {
  const l = q.len / 2, mine = q.e & 3, put = (a, b, rank, [va, vb, vp]) => {
    const x = q.x + a * q.tx - b * q.tz, z = q.z + a * q.tz + b * q.tx, r = road.at(x, z, q.tx, q.tz, q.y), found = r.found && Math.abs(r.y - q.y) < 2, up = q.h * along(q, a, A)[0] * across(q, b, B)[0], da = q.h * A[1] * B[0], db = q.h * A[0] * B[1];
    return M.vert(x, ((found ? r.y : q.y) + up) * VIEW_EX, z, (found ? r.gx : 0) + da * q.tx - db * q.tz, (found ? r.gz : 0) + da * q.tz + db * q.tx, va, vb, vp, q.e, q.s, undefined, mine + rank);
  };
  // the asphalt
  const as = []; if (q.kind === TABLE) { const r = Math.min(RAMP, l); for (const t of [0, 0.25, 0.5, 0.75, 1]) as.push(-l + r * t); for (const t of [1, 0.75, 0.5, 0.25, 0]) as.push(l - r * t); } else for (let i = 0; i <= ROWS; i++) as.push(-l + 2 * l * i / ROWS);
  const laid = q.cut.map(([from, to], k) => {
    const sl = k ? SIDE : GUTTER, sr = k < q.cut.length - 1 ? SIDE : GUTTER, lo = from + sl, hi = to - sr, k1 = Math.max(1, Math.ceil((hi - lo) / WIDE)), bs = [from, from + sl / 2, ...Array.from({ length: k1 + 1 }, (_, i) => lo + (hi - lo) * i / k1), to - sr / 2, to], n = bs.length, v = as.map((a) => bs.map((b) => put(a, b, OVER, [[b, q.s + a, q.hw, g.edgeLen[q.e]], lanes, pads])));
    for (let i = 0; i + 1 < v.length; i++) for (let j = 0; j + 1 < n; j++) M.idx.push(v[i][j], v[i][j + 1], v[i + 1][j], v[i][j + 1], v[i + 1][j + 1], v[i + 1][j]);
    return { bs, v, lo, hi };
  });
  /* The paint is cut along the corners of the asphalt and lies in the same planes. Only so is it drawn whole at a flat angle, where the depth offset of the street material grows with the slope of each triangle. */
  const cut = (P, T) => { for (let i = 0; i < 3 && P.length; i++) { const [x0, y0] = T[i], [x1, y1] = T[(i + 1) % 3], side = (p) => (x1 - x0) * (p[1] - y0) - (y1 - y0) * (p[0] - x0), out = []; P.forEach((p, k) => { const o = P[(k + P.length - 1) % P.length], a = side(o), b = side(p); if (a * b < 0) { const t = a / (a - b); out.push([o[0] + (p[0] - o[0]) * t, o[1] + (p[1] - o[1]) * t]); } if (b >= 0) out.push(p); }); P = out; } return P; };
  const area = (P) => P.reduce((t, p, k) => { const o = P[(k + 1) % P.length]; return t + p[0] * o[1] - o[0] * p[1]; }, 0) / 2, high = (n) => M.pos[3 * n + 1];
  const paint = (P, { bs, v }) => {
    if (area(P) < 0) P.reverse(); const as0 = Math.min(...P.map((p) => p[0])), as1 = Math.max(...P.map((p) => p[0])), bs0 = Math.min(...P.map((p) => p[1])), bs1 = Math.max(...P.map((p) => p[1]));
    for (let i = 0; i + 1 < as.length; i++) for (let j = 0; j + 1 < bs.length; j++) {
      if (as[i + 1] <= as0 || as[i] >= as1 || bs[j + 1] <= bs0 || bs[j] >= bs1) continue; const da = as[i + 1] - as[i], db = bs[j + 1] - bs[j], y = [high(v[i][j]), high(v[i][j + 1]), high(v[i + 1][j]), high(v[i + 1][j + 1])];
      for (const far of [false, true]) {
        const C = far ? [[as[i + 1], bs[j + 1]], [as[i], bs[j + 1]], [as[i + 1], bs[j]]] : [[as[i], bs[j]], [as[i + 1], bs[j]], [as[i], bs[j + 1]]], Q = cut(P, C); if (Q.length < 3 || area(Q) < 1e-4) continue;
        const N = Q.map(([a, b]) => { const n = put(a, b, PAINT, WHITE), f = (a - as[i]) / da, e = (b - bs[j]) / db; M.pos[3 * n + 1] = (far ? y[3] * (e + f - 1) + y[1] * (1 - f) + y[2] * (1 - e) : y[0] * (1 - e - f) + y[1] * e + y[2] * f) + UP * VIEW_EX; return n; });
        for (let k = 1; k + 1 < N.length; k++) M.idx.push(N[0], N[k + 1], N[k]);
      }
    }
  };
  // the paint: way 1 goes from A to B on the right half, way -1 comes back on the left one
  const F = Math.max(0, g.edgeLanesF[q.e]), R = Math.max(0, g.edgeLanesB[q.e]), all = F + R || 1, W = Math.min(3.3, 2 * q.hw / all), mid = (R - F) * W / 2;
  for (const way of [1, -1]) for (let i = 0; i < (way > 0 ? F : R); i++) {
    const at = mid + way * (i + 0.5) * W, on = laid.reduce((o, p) => (far(p.bs, at) < far(o.bs, at) ? p : o)), { lo, hi } = on, w = Math.min(0.95, W * 0.32, (hi - lo) / 2), c = Math.min(hi - w, Math.max(lo + w, at)), // on one piece of a cushion, not across a gap
      start = -Math.min(l, q.kind === TABLE ? l : 1.85), deep = Math.min(1.75, l * 0.95), spot = (a, b) => [way * a, c + way * b];
    const strip = (P) => { let last = null; for (const [a0, a1, b] of P) { const now = [spot(a0, b), spot(a1, b)]; if (last) paint([last[0], last[1], now[1], now[0]], on); last = now; } };
    const arrow = (tip, arm, thick) => strip([-1, -0.5, 0, 0.5, 1].map((t) => [tip - arm * Math.abs(t) - thick, tip - arm * Math.abs(t), t * w])); // an arrowhead of two arms
    if (q.kind === CUSHION) { arrow(start + deep, 0.4, 0.42); arrow(start + deep * 0.5, 0.4, 0.42); } else arrow(start + deep, deep * 0.62, 0.42);
    strip([-1, 0, 1].map((t) => [start + 0.06, start + 0.06 + (q.kind === CUSHION ? 0.3 : 0.6) * (1 - Math.abs(t)), t * w * 0.42]));
  }
}
