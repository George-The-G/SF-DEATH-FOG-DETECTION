/* The underside of a level's road must not show: with measured ground (tools/tracks/near.py) the hill reaches up to the pavement also inside a hairpin, and never over it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { loadWorld } from '../../site/v3/game/world/index.js';

const V3 = new URL('../../site/v3/', import.meta.url), cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const levels = readdirSync(new URL('game/tracks/', V3)).filter((id) => existsSync(new URL(`game/tracks/${id}/terrain_near.bin`, V3)));

/** How many places on the streets lie more than 1 m over the ground (deep), how many under it (over), of n looked at. Where another arm of the same bend, tighter than the road is wide, passes lower under a place, there is no hole: that arm covers it. */
function holes(g, at, near = () => true) {
  const segs = []; for (let e = 0; e < g.nEdges; e++) { let s = 0; for (let p = g.polyOff[e] + 1; p < g.polyOff[e + 1]; p++) { const ax = g.px[p - 1], az = g.pz[p - 1], dx = g.px[p] - ax, dz = g.pz[p] - az, l = Math.hypot(dx, dz); if (l) segs.push({ e, s, ax, az, dx, dz, l, y: g.py[p - 1], dy: g.py[p] - g.py[p - 1], hw: g.edgeHalfW[e] }); s += l; } }
  const otherArm = (x, z, y, e, s) => segs.some((q) => { // it runs square past the place, some way further along: the road just ahead never does, however steep it is
    const t = ((x - q.ax) * q.dx + (z - q.az) * q.dz) / (q.l * q.l); if (t < 0 || t > 1 || (q.e === e && Math.abs(q.s + t * q.l - s) < q.hw)) return false;
    const low = y - (q.y + t * q.dy); return low > 0.3 && low < 4 && Math.hypot(q.ax + t * q.dx - x, q.az + t * q.dz - z) < q.hw;
  });
  let deep = 0, over = 0, n = 0, saved = 0;
  for (let e = 0; e < g.nEdges; e++) {
    if (g.edgeFlags[e] & 3) continue; const hw = g.edgeHalfW[e]; let s = 0; // no bridges, no tunnels
    for (let p = g.polyOff[e] + 1; p < g.polyOff[e + 1]; p++) {
      const dx = g.px[p] - g.px[p - 1], dz = g.pz[p] - g.pz[p - 1], len = Math.hypot(dx, dz), l = len || 1, m = Math.max(1, Math.round(l / 2));
      for (let q = 0; q < m; q++) {
        const t = (q + .5) / m, x = g.px[p - 1] + dx * t, z = g.pz[p - 1] + dz * t; if (!near(x, z)) continue;
        const y = g.py[p - 1] + (g.py[p] - g.py[p - 1]) * t, bank = g.pbank[p - 1] + (g.pbank[p] - g.pbank[p - 1]) * t, places = [-hw, 0, hw].map((a) => [x - dz / l * a, z + dx / l * a, y + a * bank]), gap = places.map(([X, Z, Y]) => Y - at(X, Z)); n++;
        if (gap.some((d, i) => { if (d <= 1) return false; const arm = otherArm(...places[i], e, s + t * len); if (arm) saved++; return !arm; })) deep++; if (Math.min(...gap) < 0) over++;
      }
      s += len;
    }
  }
  return { deep, over, n, saved };
}

for (const id of levels) test(`${id}: the ground lies close under the road beside the runs`, async () => {
  const { graph: g, terrain, routes } = await loadWorld({ base: '', dataDir: `game/tracks/${id}/`, buildings: null, read: async (p) => cut(readFileSync(new URL(p, V3))) });
  const near = new Set(routes.flatMap((r) => r.poly).map((p) => `${Math.floor(p[0] / 8)},${Math.floor(p[2] / 8)}`)), { deep, over, n } = holes(g, (x, z) => terrain.at(x, z), (x, z) => near.has(`${Math.floor(x / 8)},${Math.floor(z / 8)}`));
  if (process.env.SHOW) console.log(id, deep, n);
  assert.ok(n > 500); assert.equal(over, 0, 'ground over the asphalt'); assert.ok(deep / n < .002, `${deep} of ${n} places hang more than 1 m over the ground`);
});

test('a hole under a steep road is found, straight or bent, in the middle and at the edge', () => {
  for (const turn of [0, 0.03, -0.05]) { // radians a metre
    const px = [0], pz = [0], py = [100]; let h = 0; for (let i = 1; i <= 100; i++) { h += turn * 2; px.push(px[i - 1] + 2 * Math.cos(h)); pz.push(pz[i - 1] + 2 * Math.sin(h)); py.push(100 - 0.4 * i); if (Math.abs(h) > 2.5) break; } // falls 20 %
    const k = px.length, g = { nEdges: 1, polyOff: [0, k], px, pz, py, pbank: px.map(() => 0), edgeHalfW: [4.6], edgeFlags: [0] }, own = (x, z) => { let b = 0, d = 1e9; for (let i = 0; i < k; i++) { const q = Math.hypot(px[i] - x, pz[i] - z); if (q < d) { d = q; b = i; } } return b; };
    const mid = k >> 1; assert.equal(holes(g, (x, z) => py[own(x, z)] - 0.6).deep, 0);
    for (const side of [-4.6, 0, 4.6]) { const dx = (px[mid + 1] - px[mid]) / 2, dz = (pz[mid + 1] - pz[mid]) / 2, X = px[mid] - dz * side, Z = pz[mid] + dx * side, got = holes(g, (x, z) => py[own(x, z)] - (Math.hypot(x - X, z - Z) < 2.5 ? 2 : 0.6)); assert.ok(got.deep > 0 && got.saved === 0, `turn ${turn}, side ${side}: ${JSON.stringify(got)}`); }
  }
});
