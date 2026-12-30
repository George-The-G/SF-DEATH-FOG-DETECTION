/** The Rough road page of the animations playground: what it calls the old ride is the ride without the new parts, and both sides get the same thumb. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRough, RIDES, ROADS } from '../../site/v3/animations/rough.js';

const go = (set, s = 6) => { const R = createRough(); Object.assign(R.set, set); R.reset(); for (let k = 0; k < s * 60; k++) R.step(1 / 60); return R; };

test('on good pavement with usual wheels both sides ride alike (the wheels stand 1.5 mm further in now), on a rough road the new one shakes more', () => {
  for (const ride of ['straight', 'carves', 'slides']) { const R = go({ road: 'good', ride }); const d = Math.hypot(R.a.body.sim.s.x - R.b.body.sim.s.x, R.a.body.sim.s.z - R.b.body.sim.s.z); assert.ok(d < (ride === 'straight' ? 1e-9 : 0.6), `${ride} ${d}`); }
  const R = go({ road: 'bad' }); assert.ok(R.b.shake > R.a.shake, `${R.a.shake} ${R.b.shake}`);
});
test('every road and ride runs, and he slides where he should', () => {
  for (const road in ROADS) for (const ride in RIDES) { const R = createRough(); Object.assign(R.set, { road, ride }); R.reset(); let most = 0; for (let k = 0; k < 480; k++) { R.step(1 / 60); most = Math.max(most, Math.abs(R.b.body.sim.s.slide)); assert.ok(Number.isFinite(R.b.body.sim.s.x)); } assert.equal(most > 0.3, ride === 'slides', `${road} ${ride} ${most}`); }
});
test('against the start wheels only the wheels differ', () => {
  const same = go({ against: 'stock' }); assert.equal(same.a.body.sim.s.x, same.b.body.sim.s.x); const sharp = go({ against: 'stock', wheels: { lipR: 1 } }); assert.ok(sharp.b.shake > 1.2 * sharp.a.shake, `${sharp.a.shake} ${sharp.b.shake}`);
});
