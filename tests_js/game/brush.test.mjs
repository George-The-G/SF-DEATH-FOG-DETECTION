/* The bushes and walls beside a level's own road, as the game reads them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { readBrush } from '../../site/v3/game/render/brush.js';
import { nearBarrier } from '../../site/v3/game/render/barriers.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';

const V3 = new URL('../../site/v3/', import.meta.url), cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const levels = readdirSync(new URL('game/tracks/', V3)).filter((id) => existsSync(new URL(`game/tracks/${id}/brush.bin`, V3)));

for (const id of levels) test(`${id}: bushes stand on the ground and off the asphalt, walls beside it`, async () => {
  const data = await loadWorld({ base: '', drawn: true, dataDir: `game/tracks/${id}/`, buildings: null, read: async (p) => cut(readFileSync(new URL(p, V3))) }), world = createWorld(data), b = await readBrush(data.brush);
  assert.ok(b.n > 1000); assert.equal(b.squares.reduce((n, s) => n + s.count, 0), b.n);
  let off = 0, on = 0; const step = 7;
  for (let i = 0; i < b.n; i += step) { if (Math.abs(world.terrain.at(b.x[i], b.z[i]) - b.y[i]) > 1) off++; const r = world.road.at(b.x[i], b.z[i], 0, 0, b.y[i]); if (r.onRoad && Math.abs(r.y - b.y[i]) < 1.5) on++; }
  assert.equal(on, 0); assert.ok(off / (b.n / step) < 0.08, `${off} of ${Math.round(b.n / step)} bushes are over 1 m off the drawn ground`);
  for (const w of data.barriers || []) for (const [x, z, y] of w.pts) { const r = world.road.at(x, z, 0, 0, y); assert.ok(!(r.onRoad && Math.abs(r.y - y) < 1.5), `a ${w.kind} stands on the road at ${x}, ${z}`); }
  if (data.barriers && data.barriers.length) assert.ok(nearBarrier(data.barriers)(data.barriers[0].pts[0][0], data.barriers[0].pts[0][1]));
});
