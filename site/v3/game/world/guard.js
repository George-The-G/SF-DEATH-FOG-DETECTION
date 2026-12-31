/* Steel guard rails beside a level's road: where they stand. Worked out from the road and the ground, so there is no file for them. render/roads.js draws exactly these, and world/hard.js
   makes them solid; so the places must not depend on how fine the picture is (STEP). No DOM, no three.js, deterministic.
   Here too: the cross-sections along the edge of a street that both the rails and the drawn curbs, sidewalks and shoulders go by. */
import { isFree, walkWidth } from './walks.js';
import { nearBarrier } from './solids.js';

export const RAIL = { out: 0.24, low: 0.45, high: 0.79, wide: 0.11 }; // out: share of the shoulder's width at which its face stands; m: its lower and upper edge above the road, and how thick it is
const STEP = 6, BRIDGE = 0.8, LEAST = 16, BRIDGED = 18;             // m between two sections on a straight, the shoulder of a bridge, the shortest rail, and the gap that is closed between two
const LEVEL = 1.2, DROP = [[2.2, 1.35], [3.8, 2.6]];                  // m; so many shoulder widths out the ground lies this much lower: a rail is wanted
export const shoulderOf = (road) => Math.min(1.85, road.side);        // m, no wider than the ground beside the road leaves free

/// Where a rail ends: beyond its last point `a` (b: the one before) it runs out END m farther, away from the road and down to the ground. Drawn and solid alike. null where it would lie on asphalt, at a tight bend or where another street joins: the rail just stops there.
const END = 2.4, FLARE = 0.32;
const under = {};
export const railEnd = (world, a, b) => { const dx = a.x - b.x, dz = a.z - b.z, L = Math.sqrt(dx * dx + dz * dz) || 1, x = a.x + dx / L * END + a.ox * FLARE, z = a.z + dz / L * END + a.oz * FLARE;
  for (const k of [0.5, 1]) if (world.surface(a.x + (x - a.x) * k - a.ox * 0.3, a.z + (z - a.z) * k - a.oz * 0.3, 0, 0, under, a.y).onRoad) return null; return { x, z, y: a.y, ox: a.ox, oz: a.oz };
};

/// Sections along the edges of streets. fullAt(e, side): how wide the sidewalk or the dirt shoulder there wants to be.
export function createRims(world, { fullAt }) {
  const g = world.graph, road = world.road, widthAt = walkWidth(g, road), P = {};
  const height = (x, z, tx, tz, hint) => { const r = road.at(x, z, tx, tz, hint); return Math.abs(r.y - hint) < LEVEL && r.found ? r : null; };
  return {
    widthAt, height,
    /// The corners of the asphalt itself, long straights in steps: { s, bend } (bend: a corner is needed there, always if all).
    stations(e, step, all) {
      const len = g.edgeLen[e], p0 = g.polyOff[e], p1 = g.polyOff[e + 1], stations = [0], bend = [true];
      for (let p = p0 + 1; p < p1; p++) {
        const sPrev = stations[stations.length - 1], sNext = g.ps[p], ds = sNext - sPrev;
        if (ds < 0.25 && p < p1 - 1) continue;
        if (ds > step) { const k = Math.ceil(ds / step); for (let q = 1; q < k; q++) stations.push(sPrev + ds * q / k), bend.push(all); }
        stations.push(sNext); bend.push(true);
      }
      if (stations[stations.length - 1] < len - 1e-3) { stations.push(len); bend.push(true); }
      if (world.walks) for (const s of world.walks.bends(e)) { let i = stations.findIndex((q) => q > s - 0.01); if (i < 0) i = stations.length; if (Math.abs(stations[i] - s) < 0.01) bend[i] = true; else { stations.splice(i, 0, s); bend.splice(i, 0, true); } } // where the kerb goes down for a track
      return { stations, bend };
    },
    /// How high the edge of the asphalt is, as it is drawn: (s) -> m.
    edgeLine(e, side) {
      const p0 = g.polyOff[e], p1 = g.polyOff[e + 1], hw = g.edgeHalfW[e], line = [];
      for (let p = p0; p < p1; p++) { const q = Math.min(p, p1 - 2), L = g.ps[q + 1] - g.ps[q] || 1, lat = side * hw, y = g.py[p] + lat * g.pbank[p], r = height(g.px[p] + lat * road.mx[p], g.pz[p] + lat * road.mz[p], (g.px[q + 1] - g.px[q]) / L, (g.pz[q + 1] - g.pz[q]) / L, y); line.push(r ? r.y : y); }
      return (s) => { let i = 0; while (i < line.length - 2 && g.ps[p0 + i + 1] < s) i++; const a = g.ps[p0 + i], t = Math.min(1, Math.max(0, (s - a) / (g.ps[p0 + i + 1] - a || 1))); return line[i] + t * (line[i + 1] - line[i]); };
    },
    full: (e, side) => (g.edgeFlags[e] & 1 ? Math.min(fullAt(e, side), BRIDGE) : fullAt(e, side)),
    /// The places along a street that need a section: calls add(s, width), in order.
    walk(e, side, full, { stations, bend }, add) {
      /// Where the room changes at once (a junction, the end of a street), go nearer until the place is found.
      const close = (s0, w0, s1, w1, n) => { if (n && Math.abs(w0 - w1) > 0.5 && s1 - s0 > 0.2) { const m = (s0 + s1) / 2, w = widthAt(e, m, side, full); close(s0, w0, m, w, n - 1); add(m, w); close(m, w, s1, w1, n - 1); } };
      const ws = stations.map((s) => widthAt(e, s, side, full)); // on a straight stretch only the places where the width changes need corners
      stations.forEach((s, i) => { if (i) close(stations[i - 1], ws[i - 1], s, ws[i], 6); if (bend[i] || ws[i - 1] !== ws[i] || ws[i + 1] !== ws[i]) add(s, ws[i]); });
    },
    /// One section: [inner x z y, outer x z y, width, room for a rail].
    section(e, s, side, w, full, edgeY, rails) {
      const hw = g.edgeHalfW[e]; road.along(e, s, side * hw, P); const c = [P.x, P.z, P.y, 0, 0, 0, w], wide = w || full; road.along(e, s, side * (hw + wide), P); c[3] = P.x; c[4] = P.z; c[5] = P.y;
      if (!(g.edgeFlags[e] & 1)) { const r = height(c[3], c[4], P.tx, P.tz, P.y); if (r) c[5] = r.y; c[2] = edgeY(s); } // twin roadways at different heights are blended into each other, the kerb goes along
      if (rails) { const f = (2 * w + 0.2) / wide; c[7] = w >= full * 0.85 || (w > 0.3 && !!road.twin(c[0] + (c[3] - c[0]) * f, c[1] + (c[4] - c[1]) * f, P.tx, P.tz, P.y)); } // room for a rail: also over a lower roadway
      return c;
    },
  };
}

/** The guard rails of a level: runs(e) -> [{ side, pts: [{ x, z, y, ox, oz, s }] }], each a line along the face toward the road. y: the road's height there, true metres; (ox, oz) points away from the road; s: metres along the street.
    dressing: of the level's meta.json; without its `guardrails` there are none, and null comes back. After createWalks and createEdge. */
export function createGuard(world, dressing) {
  if (!dressing || !dressing.guardrails) return null;
  const g = world.graph, walks = world.walks || null, rural = dressing.sidewalks === false, bare = (e, side) => (walks ? !walks.fullAt(e, side) : rural), made = new Map(), none = [];
  const rims = createRims(world, { fullAt: (e, side) => (bare(e, side) ? shoulderOf(world.road) : walks ? walks.fullAt(e, side) : 3) }), walled = world.barriers && world.barriers.length ? nearBarrier(world.barriers) : null, ground = (x, z) => (world.terrain ? world.terrain.at(x, z) : NaN);
  function plan(e) {
    if (g.edgeFlags[e] & 2 || (world.edge && world.edge.town(e))) return none; const out = [], at = rims.stations(e, STEP, true);
    for (const side of [-1, 1]) {
      if (walks && !bare(e, side)) continue; const full = rims.full(e, side), edgeY = rims.edgeLine(e, side), secs = [], ss = [], open = [];
      rims.walk(e, side, full, at, (s, w) => { const c = rims.section(e, s, side, w, full, edgeY, true); if (secs.length) open.push(secs[secs.length - 1][7] && c[7]); secs.push(c); ss.push(s); });
      if (open.length < 3) continue;
      const want = open.map((ok, i) => {
        if (!ok) return false; const a = secs[i], b = secs[i + 1], mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5, my = (a[2] + b[2]) * 0.5, dx = (a[3] + b[3]) * 0.5 - mx, dz = (a[4] + b[4]) * 0.5 - mz;
        if (walled && walled(mx, mz)) return open[i] = false; // a real wall or barrier stands here
        return DROP.some(([far, deep]) => ground(mx + dx * far, mz + dz * far) < my - deep);
      });
      for (let i = 0; i < want.length; i++) if (!want[i] && open[i]) { // short gaps are closed where the shoulder is free
        const l = i - 1; let r = i + 1; while (r < want.length && !want[r] && open[r] && ss[r] - ss[i] < BRIDGED) r++;
        if (l >= 0 && want[l] && r < want.length && want[r]) for (let k = i; k < r; k++) want[k] = true;
      }
      for (let i = 0; i < want.length;) {
        if (!want[i]) { i++; continue; } let j = i; while (j < want.length && want[j]) j++;
        if (ss[j] - ss[i] >= LEAST) out.push({ side, pts: secs.slice(i, j + 1).map((c, k) => { const dx = c[3] - c[0], dz = c[4] - c[1], L = Math.sqrt(dx * dx + dz * dz) || 1; return { x: c[0] + dx * RAIL.out, z: c[1] + dz * RAIL.out, y: c[2], ox: dx / L, oz: dz / L, s: ss[i + k] }; }) });
        i = j;
      }
    }
    return out;
  }
  return { runs: (e) => { let l = made.get(e); if (!l) made.set(e, l = plan(e)); return l; } };
}
