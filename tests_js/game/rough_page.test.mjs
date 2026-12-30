/** The Rough road page of the animations playground: what it calls the old ride is the ride without the new parts, and both sides get the same thumb. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRough, GEAR, RIDES, ROADS } from '../../site/v3/animations/rough.js';

import { BRACE } from '../../site/v3/game/skater/slide_sense.js';
import { CALM } from '../../site/v3/game/skater/board_sim.js';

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
const gear = (set, s = 6) => { const R = createRough(); R.show('gear'); Object.assign(R.set, set); R.reset(); for (let k = 0; k < s * 60; k++) R.step(1 / 60); return R; };
test('trucks and deck: on the old side firm ankles hide the steep rear truck, on the new one it wobbles at speed and not when slow, and the ankles are put back', () => {
  const own = CALM.own, R = gear({}, 10); assert.ok(R.b.shake > 3 * R.a.shake, `${R.a.shake} ${R.b.shake}`); const slow = gear({ mph: 30 }, 10); assert.ok(slow.b.shake < 2 * slow.a.shake + 0.5, `${slow.a.shake} ${slow.b.shake}`); assert.equal(CALM.own, own);
});
test('every slider of trucks and deck reaches the build and rides at both ends, and against the start board nothing differs until one is moved', () => {
  const same = gear({ against: 'stock', gear: {} }, 3); assert.equal(same.a.body.sim.s.x, same.b.body.sim.s.x);
  for (const list of Object.values(GEAR)) for (const [k, , min, max, , , read] of list) for (const v of [min, max]) { const R = gear({ against: 'stock', gear: k === 'behind' ? { lb: 4, behind: v } : { [k]: v } }, 1); assert.ok(Number.isFinite(R.b.body.sim.s.x), `${k} ${v}`); const b = read(R.build()); assert.ok(b >= min - 1e-9 && b <= max + 1e-9, `${k} ${v} ${b}`); }
});
test('each tab keeps its own settings', () => { const R = createRough(); R.show('gear'); R.set.mph = 30; R.show('wheels'); assert.equal(R.set.mph, 22); R.show('gear'); assert.equal(R.set.mph, 30); });
test('bracing: the new side is lower and tenser as the wheels grip, and with it off both sides ride alike', () => {
  const grip = (set, s = 10) => { const R = createRough(); R.show('grip'); Object.assign(R.set, set); R.reset(); for (let k = 0; k < s * 60; k++) R.step(1 / 60); return R; };
  const R = grip({}); assert.ok(R.a.grip && R.b.grip); assert.ok(R.b.grip.tense > R.a.grip.tense + 0.4, `${R.a.grip.tense} ${R.b.grip.tense}`); assert.ok(R.b.grip.high < R.a.grip.high - 0.02, `${R.a.grip.high} ${R.b.grip.high}`);
  assert.equal(BRACE.on, true); R.b.braces = false; R.reset(); R.b.braces = false; for (let k = 0; k < 300; k++) R.step(1 / 60); assert.equal(R.a.body.sim.s.x, R.b.body.sim.s.x);
});
test('a ride saved while he braces goes on bit for bit', () => {
  const R = createRough(); R.show('grip'); R.reset(); let k = 0; while (R.b.body.sim.bio.s.tenseLegs < 0.2 && k++ < 600) R.step(1 / 60); assert.ok(k < 600);
  const go = (b) => { for (let i = 0; i < 40; i++) b.step({ steer: 0, thr: 0, btn: 0, intent: { leanTarget: 0, heightTarget: 0.65, kickUrgency: 0, foreAftTarget: 0, twistTarget: 0 } }, {}, () => {}); return b.save(); };
  const b = R.b.body, kept = b.save().slice(), one = go(b).slice(); b.load(kept); assert.deepEqual(go(b), one);
});
