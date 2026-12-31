/* What stands beside a road and stops whoever runs into it: guard rails, concrete barriers, stone walls, fences, gates, and the trunks of trees. Houses are in walls.js, parked cars in parking.js.
   No DOM, no three.js, deterministic (CONTRACTS.md sections 3 and 4): the page, the relay and whoever checks a run have the same ones, so nothing here may depend on how it is drawn.
     world.hard.line(pts, high, half)            pts: [[x, z, y], ...] along its middle, y the ground's true height; high: m above that from which one goes over it; half: half its thickness, m
     world.hard.trunks(S)                        S: standing trees (readStand in render/trees.js), or trunksOf() of the unpacked file
     world.hard.push(ox, oz, x, z, r, out, y, up)   a circle that went from (ox, oz) to (x, z): out gets the place where it ends up (x, z), hits, and the way off what it met (nx, nz)
     bump(world, ox, oz, x, z, r, out, y, up)    the same with houses and parked cars, for whoever rides
   The way is gone along in small steps, so that nobody is through a rail between two ticks. */
import { eachTree, trunkOf } from '../render/trees.js';
import { WIDTH } from './solids.js';
import { createGuard, RAIL, railEnd } from './guard.js';
import { fenceLines, TOP } from './fence.js';

const CELL = 8, WIDEST = 4;                   // m: squares of the look-up, and the widest circle with what it meets: every line is in all squares within that
const STRIDE = 0.25, JUMP = 4;                 // m between two looks on the way; farther than that in one tick is no ride, he was put there
const LEVEL = 1.6, SLOPE = 2.5;                // m higher or lower counts as another road; for a trunk, whose foot is less exact
const PIECE = 64, KEPT = 24;                   // m: a square of trunks, and how many squares are kept ready
const NEAR = 90;                               // m from a road: farther out a level's trees thin out as they are drawn (woods.js), and nobody rides there

/// The trunks of standing trees in little room, 5 bytes each: the places in quarter metres from a corner, in order of their squares. each(fn) calls fn(x, z, kind, height) for every tree.
function pack(each) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; each((x, z, kind, h) => { if (!trunkOf(kind, h)) return; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }); if (x1 < x0) return null;
  x0 = Math.floor(x0); z0 = Math.floor(z0); const q = Math.max(0.25, Math.ceil(Math.max(x1 - x0, z1 - z0) / 65535 * 4) / 4), nx = Math.floor((x1 - x0) / PIECE) + 1, nz = Math.floor((z1 - z0) / PIECE) + 1, go = new Uint32Array(nx * nz + 1), at = (x, z) => Math.floor((z - z0) / PIECE) * nx + Math.floor((x - x0) / PIECE);
  each((x, z, kind, h) => { if (trunkOf(kind, h)) go[at(x, z) + 1]++; }); for (let c = 0; c < nx * nz; c++) go[c + 1] += go[c];
  const n = go[nx * nz], X = new Uint16Array(n), Z = new Uint16Array(n), R = new Uint8Array(n), fill = go.slice(0, -1);
  each((x, z, kind, h) => { const r = trunkOf(kind, h); if (!r) return; const k = fill[at(x, z)]++; X[k] = Math.round((x - x0) / q); Z[k] = Math.round((z - z0) / q); R[k] = Math.min(255, Math.max(1, Math.round(r * 100))); });
  return { n, x0, z0, q, nx, nz, go, X, Z, R };
}
/// Of the unpacked file of standing trees, without keeping any of it (the online server has little memory).
export const trunksOf = (buffer) => pack((fn) => eachTree(buffer, fn));
export const packTrunks = (S) => pack((fn) => { for (let i = 0; i < S.n; i++) fn(S.x[i], S.z[i], S.kind[i], S.h[i]); });

/// Give a world its hard things: none yet.
export function createHard(world) {
  const cells = new Map(), key = (i, j) => i * 65536 + j, sf = {}; let T = null, pieces = new Map(), lines = 0;
  function line(pts, high, half) {
    lines++; for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], o = { a, b, high, half }, m = WIDEST; if (a[0] === b[0] && a[1] === b[1]) continue;
      for (let u = Math.floor((Math.min(a[0], b[0]) - m) / CELL); u <= Math.floor((Math.max(a[0], b[0]) + m) / CELL); u++) for (let v = Math.floor((Math.min(a[1], b[1]) - m) / CELL); v <= Math.floor((Math.max(a[1], b[1]) + m) / CELL); v++) { const k = key(u, v), l = cells.get(k); if (l) l.push(o); else cells.set(k, [o]); }
    }
  }
  /// The trunks that can be touched from square (i, j), as [x, z, radius, foot] one after the other. One that would stand on a street is left out: nobody expects it there.
  function piece(i, j) {
    const k = key(i, j); let l = pieces.get(k); if (l) return l; l = [];
    const m = WIDEST, a0 = Math.max(0, Math.floor((i * PIECE - m - T.x0) / PIECE)), a1 = Math.min(T.nx - 1, Math.floor(((i + 1) * PIECE + m - T.x0) / PIECE)), b0 = Math.max(0, Math.floor((j * PIECE - m - T.z0) / PIECE)), b1 = Math.min(T.nz - 1, Math.floor(((j + 1) * PIECE + m - T.z0) / PIECE));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) for (let c = b * T.nx + a, q = T.go[c]; q < T.go[c + 1]; q++) {
      const x = T.x0 + T.X[q] * T.q, z = T.z0 + T.Z[q] * T.q; if (x < i * PIECE - m || x > (i + 1) * PIECE + m || z < j * PIECE - m || z > (j + 1) * PIECE + m) continue;
      world.surface(x, z, 0, 0, sf); if (sf.onRoad || !world.nearestRoad(x, z, NEAR)) continue; l.push(x, z, T.R[q] / 100, sf.y);
    }
    if (pieces.size >= KEPT) pieces.delete(pieces.keys().next().value); pieces.set(k, l); return l;
  }
  const off = (out, qx, qz, wide, sx, sz) => { // away from the place (qx, qz) of something; (sx, sz): the way to take from its very middle
    let dx = out.x - qx, dz = out.z - qz; const d = Math.sqrt(dx * dx + dz * dz); if (d >= wide) return; if (d < 1e-6) { dx = sx; dz = sz; } else { dx /= d; dz /= d; }
    out.x = qx + dx * wide; out.z = qz + dz * wide; out.nx += dx; out.nz += dz; out.hits++;
  };
  function touch(out, r, y, up) {
    const known = y === y && y !== undefined, l = cells.get(key(Math.floor(out.x / CELL), Math.floor(out.z / CELL)));
    if (l) for (const o of l) {
      if (up > o.high) continue; const { a, b } = o, dx = b[0] - a[0], dz = b[1] - a[1], n = dx * dx + dz * dz, u = Math.min(1, Math.max(0, ((out.x - a[0]) * dx + (out.z - a[1]) * dz) / n)); if (known && Math.abs(a[2] + (b[2] - a[2]) * u - y) > LEVEL) continue;
      const s = Math.sqrt(n); off(out, a[0] + dx * u, a[1] + dz * u, r + o.half, -dz / s, dx / s);
    }
    if (T) { const t = piece(Math.floor(out.x / PIECE), Math.floor(out.z / PIECE)); for (let i = 0; i < t.length; i += 4) { const wide = r + t[i + 2], dx = out.x - t[i], dz = out.z - t[i + 1]; if (dx * dx + dz * dz < wide * wide && !(known && Math.abs(t[i + 3] - y) > SLOPE)) off(out, t[i], t[i + 1], wide, 1, 0); } }
  }
  world.hard = {
    line, get lines() { return lines; }, get trees() { return T ? T.n : 0; },
    trunks(S) { T = S && S.go ? S : S && S.n ? packTrunks(S) : null; pieces = new Map(); },
    push(ox, oz, x, z, r, out, y = undefined, up = 0) {
      out.x = x; out.z = z; out.nx = out.nz = 0; out.hits = 0; r = Math.min(r, 1.5); if (!lines && !T) return out;
      const dx = x - ox, dz = z - oz, far = Math.sqrt(dx * dx + dz * dz), n = far > STRIDE && far < JUMP ? Math.ceil(far / STRIDE) : 1; if (n > 1) { out.x = ox + dx / n; out.z = oz + dz / n; }
      for (let k = 0; k < n; k++) { if (k) { out.x += dx / n; out.z += dz / n; } touch(out, r, y, up); }
      if (out.hits) { touch(out, r, y, up); const m = Math.sqrt(out.nx * out.nx + out.nz * out.nz); if (m > 1e-9) { out.nx /= m; out.nz /= m; } } return out;
    },
  };
  return world.hard;
}

const first = {};
/** Whoever rides went from (ox, oz) to (x, z): off all that is solid there. y: the height of his ground, up: how far he is off it (m). out: { x, z, nx, nz, hits, wedged } as from world.collide. */
export function bump(world, ox, oz, x, z, r, out, y = undefined, up = 0) {
  const H = world.hard; if (H) { H.push(ox, oz, x, z, r, first, y, up); x = first.x; z = first.z; }
  if (world.meet) world.meet(x, z, r, out, y, up); else world.collide(x, z, r, out);
  if (H && first.hits) { let nx = out.nx + first.nx, nz = out.nz + first.nz; const m = Math.sqrt(nx * nx + nz * nz); if (m > 1e-9) { nx /= m; nz /= m; } out.nx = nx; out.nz = nz; out.hits += first.hits; }
  return out;
}

/// What the id of a level's world says where these things are solid: the same ride goes another way there.
export const HARD_ID = '-hard1';
const BACK = 0.02, FENCE = { wire: 0.04, chain: 0.04, boards: 0.06, gate: 0.06 }; // m: half of how thick a fence is
/** The hard things of a level but its trees, which come later (trunks): its barriers, guard rails and fences. data: loadWorld() with { ridden: true } or { drawn: true }, and data.dressing of its meta.json. */
export function hardLevel(world, data) {
  const H = createHard(world); world.guard = createGuard(world, data.dressing);
  for (const b of data.barriers || []) { const w = WIDTH[b.kind] / 2; H.line(b.pts.map(([x, z, y], i) => [x + b.out[i][0] * w, z + b.out[i][1] * w, y]), b.h, w); }
  if (world.guard) for (let e = 0; e < world.graph.nEdges; e++) for (const { pts } of world.guard.runs(e)) {
    const rail = (l, high) => H.line(l.map((p) => [p.x + p.ox * RAIL.wide / 2, p.z + p.oz * RAIL.wide / 2, p.y]), high, RAIL.wide / 2 + BACK), n = pts.length - 1;
    rail(pts, RAIL.high); for (const [a, b] of [[pts[0], pts[1]], [pts[n], pts[n - 1]]]) { const end = railEnd(world, a, b); if (end) rail([a, end], RAIL.high / 2); } // its ends go down to the ground
  }
  if (data.fences) for (const { kind, line } of fenceLines(world, data.fences)) H.line(line.map((p) => [p.x, p.z, p.y]), TOP[kind], FENCE[kind]);
  return H;
}
