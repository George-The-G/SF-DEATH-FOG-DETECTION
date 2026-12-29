import test from 'node:test';
import assert from 'node:assert/strict';
import { placeLamps, lampObject, LAMP_H, ARM } from '../../site/v3/game/world/lamps.js';
import { faults } from '../../site/v3/game/world/build.js';

/* one street along x, 8 m wide, from 0 to 200, on level ground; its right side is z > 0 */
const world = (poles = []) => ({
  graph: { edgeHalfW: [4], edgeFlags: [0] },
  road: { nearest: (x, z, R) => (Math.abs(z) < R ? { x, z: 0, y: 10, tx: 1, tz: 0, edge: 0, s: x } : null), along: (e, s, lat, o) => Object.assign(o, { x: s, y: 10, z: lat, tx: 1, tz: 0, grade: 0 }) },
  surface: (x, z, u, v, o) => Object.assign(o, { y: 10, kerb: 0, onRoad: Math.abs(z) < 4 }),
  overhead: { near: (x, z, R) => ({ poles: poles.filter((p) => Math.hypot(p[0] - x, p[2] - z) < R) }) },
});

test('a lamp of the list stands beside its street, on the side it was seen, each once', () => {
  const got = placeLamps(world(), { lamps: [[500, 20, 0], [530, 50, 0], [1000, -70, 1], [1500, 400, 1]] });
  assert.deepEqual(got.map((p) => [p.x, p.z]), [[50, 4.5], [100, -7]], 'from over the street to its kerb; the second is the first again; the last has no street');
});

test('its light hangs out over the street, on a post that goes into the ground', () => {
  for (const p of placeLamps(world(), { lamps: [[500, 60, 1], [1000, -60, 1]] })) {
    const o = lampObject(p, 9.7), [, y, z] = o.holds.light; assert.deepEqual(faults(o, () => 10), []);
    assert.ok(y === 10 + LAMP_H && Math.abs(z) < Math.abs(p.z) - ARM / 2);
  }
});

test('where a wooden pole stands the lamp hangs on it, under its top', () => {
  const [p] = placeLamps(world([[52, 10, 6, 16]]), { lamps: [[500, 30, 0]] }), post = lampObject(p, 9.7).parts[0];
  assert.deepEqual([p.x, p.z, p.pole, post.there], [52, 6, true, true]); assert.ok(p.y + p.h < 16);
});
