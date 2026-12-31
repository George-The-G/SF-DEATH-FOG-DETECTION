/* Muni's rails and cable car slots as drawn: thin strips flush with the street, in the same mesh as the asphalt (roads.js buildRoad), so they cost no extra draw. Where they lie is world/rails.js. Render only. */
import { GAUGE, GROOVE, beside } from '../world/rails.js';
import { VIEW_EX } from './scale.js';

const HEAD = 0.063, SLIT = 0.06;                    // m: how wide the rail's head is, outwards from its line; the groove for the flange is on the other side of it (world/rails.js); half the steel with the cable's slot in it
const LIFT = 0.012, LOOK = 1, FLAT = 0.008, SPAN = 24, CELL = 8; // m: over the street; how often its height is looked at, how far a strip may be off it, the longest piece; look-up squares
const STEP = 1.5;                                   // m: the surface does not jump farther than this beside a track
const BED = 1.95, BED_UP = 0.06;                    // m: half the pavement of a track that runs beside the street, where there would be grass, and how far it is over the ground
const ZERO4 = [0, 0, 0, 0], ZERO2 = [0, 0], RANK = 6; // over every street where they compete for the same pixel
export const CODE = -5;                            // in place of a half width: roads.js paints these by it

/** How high the drawn asphalt lies: top(x, z, y), the highest triangle of the mesh so far within a metre of y, or -Infinity. Between its corners a street is drawn straighter than it is ridden, most of all at junctions, and a rail must not sink into that. */
function drawnTop(M, list) {
  const key = (i, j) => i * 65536 + j, want = new Set(), cells = new Map(), P = M.pos, I = M.idx;
  for (const { t, i } of list) { const [ax, az] = t.p[i], [bx, bz] = t.p[i + 1]; for (let q = Math.floor((Math.min(ax, bx) - 2) / CELL); q <= Math.floor((Math.max(ax, bx) + 2) / CELL); q++) for (let w = Math.floor((Math.min(az, bz) - 2) / CELL); w <= Math.floor((Math.max(az, bz) + 2) / CELL); w++) want.add(key(q, w)); }
  for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3; for (let q = Math.floor(Math.min(P[a], P[b], P[c]) / CELL); q <= Math.floor(Math.max(P[a], P[b], P[c]) / CELL); q++) for (let w = Math.floor(Math.min(P[a + 2], P[b + 2], P[c + 2]) / CELL); w <= Math.floor(Math.max(P[a + 2], P[b + 2], P[c + 2]) / CELL); w++) { const n = key(q, w); if (!want.has(n)) continue; const l = cells.get(n); if (l) l.push(a, b, c); else cells.set(n, [a, b, c]); } }
  return (x, z, y) => {
    const l = cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); let top = -Infinity; if (!l) return top;
    for (let k = 0; k < l.length; k += 3) { const a = l[k], b = l[k + 1], c = l[k + 2], ux = P[b] - P[a], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vz = P[c + 2] - P[a + 2], D = ux * vz - uz * vx; if (Math.abs(D) < 1e-9) continue; const px = x - P[a], pz = z - P[a + 2], m = (px * vz - pz * vx) / D, n = (ux * pz - uz * px) / D; if (m < -1e-4 || n < -1e-4 || m + n > 1.0001) continue; const h = (P[a + 1] + m * (P[b + 1] - P[a + 1]) + n * (P[c + 1] - P[a + 1])) / VIEW_EX; if (h > top && Math.abs(h - y) < 1) top = h; }
    return top;
  };
}

/** Add the tracks of a tile to a mesh being built. M: the builder; list: world.rails.of(first, count) for its streets; own: the junctions this mesh has. */
export function buildTracks(...a) { for (const _ of layTracks(...a)); }
/** The same, stopping (yield) after every piece of track, for roads.js, which builds a tile over many pictures. */
export function* layTracks(M, list, world, first, count, own) {
  if (!list.length) return; const top = drawnTop(M, list), U = {}, g = world.graph, mine = new Set(own), others = new Set(); let e = first, s0 = 0; const done = new Map();
  for (let q = first; q < first + count; q++) for (const n of [g.edgeA[q], g.edgeB[q]]) if (!mine.has(n)) others.add(n); // junctions that the next tile draws
  const pad = (x, z, y) => { let h = -Infinity; for (const n of others) { const dx = x - g.nodeX[n], dz = z - g.nodeZ[n]; if (Math.abs(dx) > g.nodeR[n] || Math.abs(dz) > g.nodeR[n] || world.road.pads.inside(n, dx, dz) < 0) continue; const v = g.nodeY[n] + g.nodeGx[n] * dx + g.nodeGz[n] * dz; if (Math.abs(v - y) < 1) h = Math.max(h, v); } return h; };
  let bare = false; const high = (x, z, tx, tz, y) => { const u = world.surface(x, z, tx, tz, U, y); if (u.edge >= 0) { e = u.edge; s0 = u.s; } bare = !(u.onRoad || u.paved); if (Math.abs(u.y - y) > STEP) return y + LIFT; /* the edge of a bridge overhead */ return Math.max(u.y, top(x, z, u.y), pad(x, z, u.y)) + LIFT; };
  /// Where grass would lie under a track, between its rails or at one of them: how high its bed's top is, the same all across. null: street or pavement all the way.
  const beds = new Map(), bedAt = (t, i, q, n, dx, dz, y) => {
    let l = beds.get(t.p[i]); if (!l) beds.set(t.p[i], l = new Map()); const key = q / n; if (l.has(key)) return l.get(key); const [cx, cz] = t.p[i], [ex, ez] = t.p[i + 1], L = Math.hypot(dx, dz) || 1, h = GAUGE[t.kind] / 2; let grass = false, m = -Infinity;
    for (const o of [0, h, -h]) { const v = high(cx + key * (ex - cx) - dz / L * o, cz + key * (ez - cz) + dx / L * o, dx, dz, y); m = Math.max(m, v - LIFT); grass ||= bare; } const out = grass ? m + BED_UP : null; l.set(key, out); return out;
  };
  const linesOf = (t) => { let l = done.get(t); if (!l) { const g = GAUGE[t.kind] / 2, w = [[g + HEAD, g - GROOVE, 0], [-g - HEAD, -g + GROOVE, 0]]; if (t.kind) w.push([-SLIT, SLIT, 1]); w.push([-BED, BED, 2]); done.set(t, l = w.map(([a, b, k]) => ({ a: beside(t.p, a), b: beside(t.p, b), k }))); } return l; };
  for (const { t, i } of list) { yield; for (const { a, b, k } of linesOf(t)) {
    const [ax, az] = a[i], [bx, bz] = b[i], dx = a[i + 1][0] - ax, dz = a[i + 1][1] - az, ex = b[i + 1][0] - bx, ez = b[i + 1][1] - bz, L = Math.hypot(dx, dz) || 1, n = Math.max(1, Math.ceil(L / LOOK)), Y = [], rank = k === 2 ? RANK - 1 : RANK;
    let ya = t.y[i], yb = ya; for (let q = 0; q <= n; q++) { const f = q / n; ya = high(ax + f * dx, az + f * dz, dx, dz, ya); yb = high(bx + f * ex, bz + f * ez, dx, dz, yb); const c = bedAt(t, i, q, n, dx, dz, ya); if (c !== null) ya = yb = c + LIFT; Y.push([ya, yb, e, s0, c !== null]); ya -= LIFT; yb -= LIFT; }
    if (k === 2) { if (!Y.some((y) => y[4])) continue; for (const y of Y) { y[0] -= LIFT; y[1] -= LIFT; } }
    const put = (q) => { const f = q / n, [y, w, edge, s] = Y[q], v = M.vert(ax + f * dx, y * VIEW_EX, az + f * dz, 0, 0, k === 2 ? [0.75, f * L, -1, 0] : [0, f * L, CODE, k], ZERO4, ZERO2, edge, s, undefined, rank); M.vert(bx + f * ex, w * VIEW_EX, bz + f * ez, 0, 0, k === 2 ? [0.75, f * L, -1, 0] : [1, f * L, CODE, k], ZERO4, ZERO2, edge, s, undefined, rank); return v; };
    let from = 0, last = put(0); while (from < n) { // as far as one straight piece goes
      let to = from + 1; for (let c = from + 2; c <= n && (c - from) * L / n <= SPAN; c++) { let ok = true; for (let q = from + 1; q < c && ok; q++) { const f = (q - from) / (c - from); ok = Math.abs(Y[from][0] + f * (Y[c][0] - Y[from][0]) - Y[q][0]) < FLAT && Math.abs(Y[from][1] + f * (Y[c][1] - Y[from][1]) - Y[q][1]) < FLAT; } if (!ok) break; to = c; }
      const now = put(to); if (k < 2 || Y.slice(from, to + 1).every((y) => y[4])) M.idx.push(last, last + 1, now, last + 1, now + 1, now); last = now; from = to;
    }
  } }
}
