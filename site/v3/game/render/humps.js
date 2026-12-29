/* Speed humps as drawn: a piece of street laid over the street, in the same mesh as the sidewalks (roads.js buildWalk), so they cost no extra draw. The shape is world/humps.js. Render only.
   White arrowheads point the way traffic goes, on the side it comes from, as San Francisco paints them: a hump has one with a small triangle under it, a cushion two. */
import { GUTTER, SIDE, RAMP, CUSHION, TABLE, along, across } from '../world/humps.js';
import { VIEW_EX } from './scale.js';

const ROWS = 8, OVER = 5, PAINT = 13, UP = 0.006; // pieces along it; which of two surfaces wins where they meet (aSpot.w in roads.js); m the paint lies above it; the paint is far ahead, or the street wins where it is seen at a flat angle
/* The street shader paints a stop line from 4.1 to 4.5 m before a junction. A place that says it is there, wherever it is, is worn white paint. */
const WHITE = [[0, 4.3, 9, 100], [0, 1, 0, 1], [0, 0]]; // one lane, arriving there
const A = [0, 0], B = [0, 0], far = (bs, b) => Math.max(0, bs[0] - b, b - bs[5]); // m from a piece

/** Add one to a mesh being built. M: the builder; q: of world.humps.list; g: the graph; road: world.road; marks: [aB, aPad] of the street, so that its own lines go on over it. */
export function buildHump(M, q, g, road, [lanes, pads]) {
  const l = q.len / 2, put = (a, b, rank, [va, vb, vp]) => {
    const x = q.x + a * q.tx - b * q.tz, z = q.z + a * q.tz + b * q.tx, r = road.at(x, z, q.tx, q.tz, q.y), found = r.found && Math.abs(r.y - q.y) < 2, up = q.h * along(q, a, A)[0] * across(q, b, B)[0], da = q.h * A[1] * B[0], db = q.h * A[0] * B[1];
    return M.vert(x, ((found ? r.y : q.y) + up) * VIEW_EX, z, (found ? r.gx : 0) + da * q.tx - db * q.tz, (found ? r.gz : 0) + da * q.tz + db * q.tx, va, vb, vp, q.e, q.s, undefined, rank);
  };
  // the asphalt
  const as = []; if (q.kind === TABLE) { const r = Math.min(RAMP, l); for (const t of [0, 0.25, 0.5, 0.75, 1]) as.push(-l + r * t); for (const t of [1, 0.75, 0.5, 0.25, 0]) as.push(l - r * t); } else for (let i = 0; i <= ROWS; i++) as.push(-l + 2 * l * i / ROWS);
  const laid = q.cut.map(([from, to], k) => {
    const sl = k ? SIDE : GUTTER, sr = k < q.cut.length - 1 ? SIDE : GUTTER, bs = [from, from + sl / 2, from + sl, to - sr, to - sr / 2, to], n = bs.length, v = as.map((a) => bs.map((b) => put(a, b, OVER, [[b, q.s + a, q.hw, g.edgeLen[q.e]], lanes, pads])));
    for (let i = 0; i + 1 < v.length; i++) for (let j = 0; j + 1 < n; j++) M.idx.push(v[i][j], v[i][j + 1], v[i + 1][j], v[i][j + 1], v[i + 1][j + 1], v[i + 1][j]);
    return { bs, v };
  });
  /* The paint lies on the asphalt as it is drawn, not as it is worked out: between two corners of it the two differ by more than the paint is thick. */
  const place = (list, t) => { let i = 0; while (i < list.length - 2 && t > list[i + 1]) i++; return [i, Math.min(1, Math.max(0, (t - list[i]) / (list[i + 1] - list[i] || 1)))]; };
  const drape = (n, a, b, { bs, v }) => { const [i, f] = place(as, a), [j, e] = place(bs, b), y = (k, m) => M.pos[3 * v[k][m] + 1]; const p = y(i, j + 1), r = y(i + 1, j); M.pos[3 * n + 1] = (e + f <= 1 ? y(i, j) * (1 - e - f) + p * e + r * f : y(i + 1, j + 1) * (e + f - 1) + p * (1 - f) + r * (1 - e)) + UP * VIEW_EX; return n; };
  // the paint: way 1 goes from A to B on the right half, way -1 comes back on the left one
  const F = Math.max(0, g.edgeLanesF[q.e]), R = Math.max(0, g.edgeLanesB[q.e]), all = F + R || 1, W = Math.min(3.3, 2 * q.hw / all), mid = (R - F) * W / 2;
  for (const way of [1, -1]) for (let i = 0; i < (way > 0 ? F : R); i++) {
    const at = mid + way * (i + 0.5) * W, on = laid.reduce((o, p) => (far(p.bs, at) < far(o.bs, at) ? p : o)), lo = on.bs[2], hi = on.bs[3], w = Math.min(0.95, W * 0.32, (hi - lo) / 2), c = Math.min(hi - w, Math.max(lo + w, at)), // on one piece of a cushion, not across a gap
      start = -Math.min(l, q.kind === TABLE ? l : 1.85), deep = Math.min(1.75, l * 0.95), spot = (a, b) => drape(put(way * a, c + way * b, PAINT, WHITE), way * a, c + way * b, on);
    const strip = (P) => { let last = null; for (const [a0, a1, b] of P) { const now = [spot(a0, b), spot(a1, b)]; if (last) M.idx.push(last[0], now[0], last[1], now[0], now[1], last[1]); last = now; } };
    const arrow = (tip, arm, thick) => strip([-1, -0.5, 0, 0.5, 1].map((t) => [tip - arm * Math.abs(t) - thick, tip - arm * Math.abs(t), t * w])); // an arrowhead of two arms
    if (q.kind === CUSHION) { arrow(start + deep, 0.4, 0.42); arrow(start + deep * 0.5, 0.4, 0.42); } else arrow(start + deep, deep * 0.62, 0.42);
    strip([-1, 0, 1].map((t) => [start + 0.06, start + 0.06 + (q.kind === CUSHION ? 0.3 : 0.6) * (1 - Math.abs(t)), t * w * 0.42]));
  }
}
