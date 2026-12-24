/* Spike: where freeways and streets still collide in the city as the app draws it.
     node spikes/pointcloud/crossings.mjs [variant]        no name: the laser city on beta
   Four kinds, each with its number of places (samples closer than 50 m are one) and the worst as x,z:smallest-largest in metres. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { filesOf, loadLaser, loadLaserGround } from '../../site/v3/city/laser.js';
import { lay, parseRoads, stations } from '../../site/v3/city/laser_roads.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';

const site = new URL('../../site/v3/', import.meta.url), name = process.argv[2] || '', whole = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), read = async (p) => whole(readFileSync(new URL(p, site)));
const F = await filesOf(read, name), L = await loadLaser(read, name), land = await loadLaserGround(read, name), data = await loadWorld({ base: site.href + '?', read: async (u) => { const p = u.slice(u.indexOf('?') + 1); return land.get(p) || read(p); } });
const world = createWorld({ ...data, graph: { ...data.graph, passages: L.passages }, walls: L.walls() }), g = data.graph, o = {}, list = parseRoads(whole(gunzipSync(readFileSync(new URL(F.ROADS, site)))));

const onBridge = [], byGround = [], tight = [], slab = [];
for (const R of list) {
  if (R.foot) continue; const at = stations(R.s), run = [0]; for (let i = 1; i < R.s.length; i++) run.push(run[i - 1] + Math.hypot(R.s[i][0] - R.s[i - 1][0], R.s[i][1] - R.s[i - 1][1]));
  if (R.ground) { // how far above its measured height is it drawn?
    for (const { q: [[x, Y, z]], o: [l], from } of lay(R, world)) {
      let i = 0; while (i < R.s.length - 2 && run[i + 1] <= from + 1e-6) i++;
      const t = (from - run[i]) / Math.max(run[i + 1] - run[i], 1e-9), a = at[i](l, 0)[1], b = at[i + 1](l, 0)[1], v = Y - (a + (b - a) * t); if (v < 1) continue;
      world.surface(x, z, 0, 0, o); (o.edge >= 0 && g.edgeFlags[o.edge] & 1 ? onBridge : byGround).push({ x, z, v });
    }
  } else for (let i = 0; i < R.s.length - 1; i++) for (let t = 0; t < 1; t += .25) for (const w of [.1, .5, .9]) { // room over a street; under 1 m the two meet, and the street has to be the one you see
    const [p, q] = [0, 1].map((j) => { const s = R.s[i + j]; return at[i + j](s[3] + (s[4] - s[3]) * w, 0); }), [x, y, z] = p.map((c, k) => c + (q[k] - c) * t); world.surface(x, z, 0, 0, o); const v = y - o.y; if (o.onRoad && v > 1 && v < 4.3) tight.push({ x, z, v }); if (o.onRoad && v > .05 && v <= 1) slab.push({ x, z, v });
  }
}
for (const [what, all] of [['freeway drawn up onto a street bridge (over 1 m)', onBridge], ['freeway pushed up by the ground (over 1 m)', byGround], ['street with 1 to 4.3 m of room under a freeway bridge', tight], ['freeway bridge lying 5 cm to 1 m on top of a street', slab]]) {
  const P = []; for (const { x, z, v } of all) { const p = P.find((p) => Math.hypot(p.x - x, p.z - z) < 50); if (p) { p.lo = Math.min(p.lo, v); p.hi = Math.max(p.hi, v); } else P.push({ x, z, lo: v, hi: v }); }
  console.log(`${P.length} places: ${what}\n   ${P.sort((a, b) => b.hi - a.hi).slice(0, 12).map((p) => `${Math.round(p.x)},${Math.round(p.z)}:${p.lo.toFixed(1)}-${p.hi.toFixed(1)}`).join('  ')}`);
}
