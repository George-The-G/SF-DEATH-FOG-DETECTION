import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFlyover, FLY } from '../../site/v3/city/flyover.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

const defs = JSON.parse(readFileSync(new URL('../../site/v3/game/data/routes.json', import.meta.url))).routes, ground = (x, z) => 60 + 40 * Math.sin(x / 300) + 20 * Math.cos(z / 200);
const flight = (def, more = {}) => { const r = makeRoute(def); return { r, f: createFlyover({ at: r.at, len: r.length, ground, ...more }) }; };

test('every run: the camera stays near the street, above the ground, and moves without a jump', () => {
  for (const def of defs) {
    const { r, f } = flight(def); let was = null, turn = null, far = 0;
    for (let s = 0; s <= f.len; s += 1) {
      const p = f.pose(s), a = Math.atan2(p.lz - p.z, p.lx - p.x); assert.ok(Object.values(p).every(Number.isFinite)); far = Math.max(far, r.project(p.x, p.z).d);
      assert.ok(p.y - ground(p.x, p.z) > FLY.up * 0.6, `${def.id} low at ${s}`);
      if (was) { assert.ok(Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z) < 4, `${def.id} jumps at ${s}`); const d = Math.abs(Math.atan2(Math.sin(a - turn), Math.cos(a - turn))); assert.ok(d < 0.2, `${def.id} turns ${d} at ${s}`); }
      was = { ...p }; turn = a;
    }
    assert.ok(far < 12, `${def.id} ${far} m off the run`); assert.ok(f.secs <= FLY.longest && f.secs >= 8);
  }
});
test('a tall house beside the line is flown over', () => {
  const { f } = flight(defs[0], { roof: (x, z) => (Math.hypot(x - f0.x, z - f0.z) < 25 ? 150 : -1) }), p = f.pose(300 + FLY.back); assert.ok(p.y > 150, `${p.y}`);
}); const f0 = makeRoute(defs[0]).at(300);
test('the crew rides on the street ahead of the camera, facing down the run', () => {
  const { r, f } = flight(defs[1]), crew = []; for (let s = 60; s < f.len - 120; s += 25) { f.crew(s, 18, s / 18, crew); for (const o of crew) { const q = r.project(o.x, o.z); assert.ok(q.d < 14); assert.ok(o.vx * q.tx + o.vz * q.tz > 0); } } assert.equal(crew.length, 4);
});
