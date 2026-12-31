/* Skate routes: a line on the ground, where you are along it, and where it starts and ends. Built from data/routes.json. */
import { atan2 } from './dmath.js';
import { placeName } from './units.js';

/// Build a route from { id, name, zone, color, poly: [[x, y, z], ...] }. A point is 1 m or more from the one before.
export function makeRoute(def) {
  const px = [], pz = [], ps = []; let s = 0;
  for (const p of def.poly) {
    const n = px.length, x = p[0], z = p[2];
    if (n) { const dx = x - px[n - 1], dz = z - pz[n - 1], d = Math.sqrt(dx * dx + dz * dz); if (d < 1) continue; s += d; }
    px.push(x); pz.push(z); ps.push(s);
  }
  const n = px.length; if (n < 2) throw new Error(`route ${def.id} has fewer than 2 points`);
  /// Point and direction at distance d along the route.
  function at(d, out = {}) {
    let i = 0; while (i < n - 2 && ps[i + 1] < d) i++;
    const L = ps[i + 1] - ps[i], tx = (px[i + 1] - px[i]) / L, tz = (pz[i + 1] - pz[i]) / L, t = Math.min(L, Math.max(0, d - ps[i]));
    out.x = px[i] + tx * t; out.z = pz[i] + tz * t; out.tx = tx; out.tz = tz; return out;
  }
  /// Nearest point on the route to (x, z), looking only between distances from and to: { s, d, tx, tz }.
  function project(x, z, from = 0, to = s, out = {}) {
    let best = Infinity; out.s = from; out.d = Infinity; out.tx = 1; out.tz = 0;
    for (let i = 0; i < n - 1; i++) {
      if (ps[i + 1] < from || ps[i] > to) continue;
      const L = ps[i + 1] - ps[i], tx = (px[i + 1] - px[i]) / L, tz = (pz[i + 1] - pz[i]) / L;
      let t = (x - px[i]) * tx + (z - pz[i]) * tz; t = t < 0 ? 0 : t > L ? L : t;
      const dx = px[i] + tx * t - x, dz = pz[i] + tz * t - z, d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; out.s = ps[i] + t; out.tx = tx; out.tz = tz; }
    }
    out.d = Math.sqrt(best); return out;
  }
  const a = at(0);
  const said = (o) => o && { ...o, get name() { return placeName(o.name); } }; // names with a distance in them follow the units in force
  return { id: def.id, get name() { return placeName(def.name); }, zone: def.zone, color: def.color, ...(def.of ? { of: def.of, from: said(def.from), to: said(def.to), a: def.a, b: def.b } : null), length: s, drop: def.drop_m || 0, px, pz, ps, at, project,
    start: { x: px[0], z: pz[0], h: atan2(a.tz, a.tx) }, end: { x: px[n - 1], z: pz[n - 1] } };
}
