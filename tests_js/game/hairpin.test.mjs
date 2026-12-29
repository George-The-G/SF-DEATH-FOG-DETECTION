/* The underside of a level's road must not show: with measured ground (tools/tracks/near.py) the hill reaches up to the pavement also inside a hairpin, and never over it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { loadWorld } from '../../site/v3/game/world/index.js';

const V3 = new URL('../../site/v3/', import.meta.url), cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const levels = readdirSync(new URL('game/tracks/', V3)).filter((id) => existsSync(new URL(`game/tracks/${id}/terrain_near.bin`, V3)));

for (const id of levels) test(`${id}: the ground lies close under the road beside the runs`, async () => {
  const { graph: g, terrain, routes } = await loadWorld({ base: '', dataDir: `game/tracks/${id}/`, buildings: null, read: async (p) => cut(readFileSync(new URL(p, V3))) });
  const near = new Set(routes.flatMap((r) => r.poly).map((p) => `${Math.floor(p[0] / 8)},${Math.floor(p[2] / 8)}`)); let deep = 0, over = 0, n = 0;
  const rows = []; for (let e = 0; e < g.nEdges; e++) for (let p = g.polyOff[e] + 1; p < g.polyOff[e + 1]; p++) rows.push([g.px[p - 1], g.pz[p - 1], g.px[p], g.pz[p], g.py[p - 1], g.edgeHalfW[e]]);
  const paved = (x, z, below) => rows.some(([ax, az, bx, bz, y, hw]) => { if (y > below || Math.abs(ax - x) > 30 || Math.abs(az - z) > 30) return false; const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + t * dx - x, az + t * dz - z) < hw && Math.abs(y + 1 - below) < 4; }); // the other arm of a bend tighter than the road is wide lies under this one: no hole
  for (let e = 0; e < g.nEdges; e++) {
    if (g.edgeFlags[e] & 3) continue; const hw = g.edgeHalfW[e]; // no bridges, no tunnels
    for (let p = g.polyOff[e] + 1; p < g.polyOff[e + 1]; p++) {
      const dx = g.px[p] - g.px[p - 1], dz = g.pz[p] - g.pz[p - 1], l = Math.hypot(dx, dz) || 1, m = Math.max(1, Math.round(l / 2));
      for (let q = 0; q < m; q++) {
        const t = (q + .5) / m, x = g.px[p - 1] + dx * t, z = g.pz[p - 1] + dz * t; if (!near.has(`${Math.floor(x / 8)},${Math.floor(z / 8)}`)) continue;
        const y = g.py[p - 1] + (g.py[p] - g.py[p - 1]) * t, bank = g.pbank[p - 1] + (g.pbank[p] - g.pbank[p - 1]) * t; n++;
        const gap = [-hw, 0, hw].map((s) => y + s * bank - terrain.at(x - dz / l * s, z + dx / l * s)); if (gap.some((d, i) => d > 1 && !paved(x - dz / l * [-hw, 0, hw][i], z + dx / l * [-hw, 0, hw][i], y - 0.3))) deep++; if (Math.min(...gap) < 0) over++;
      }
    }
  }
  assert.ok(n > 500); assert.equal(over, 0, 'ground over the asphalt'); assert.ok(deep / n < .002, `${deep} of ${n} places hang more than 1 m over the ground`);
});
