/* What his hips and waist can do in a pose (POWER in biomech.js), and how hard he could still be pushed (spare). Off in the game. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POWER, hipPower, waistPower } from '../../site/v3/game/skater/biomech.js';
import { createCompare } from '../../site/v3/animations/compare.js';

const ON = { 'biomech.POWER.on': 1 }, ride = (c, n, see) => { const C = createCompare(); C.load({ id: 'x', name: '', lb: 180, shape: 'none', ...c }); C.still = true; C.reset(); for (let i = 0; i < n; i++) { C.step(1 / 60 + 1e-7); see?.(C, i); } return C; };

test('it is off in the game, and a side that turns it on is alone with it', () => { assert.equal(POWER.on, 0); const C = ride({ ride: 'slide', sides: [{ name: 'A' }, { name: 'B', tune: ON }, { name: 'C' }] }, 120), x = C.riders.map((q) => q.body.s.x); assert.equal(x[0], x[2]); assert.notEqual(x[0], x[1]); assert.equal(POWER.on, 0); });
test('folded up his hips are weak, above all at straightening; fast they are weaker than slow', () => {
  const at = (h, v = 0) => hipPower([], h, v, 80, 1), low = at(0.44), mid = at(0.7), tall = at(0.94); assert.ok(low[1] < 0.3 * tall[1] && low[0] < tall[0], `${low} ${tall}`); assert.ok(mid[1] > low[1] && mid[1] < tall[1]); assert.ok(at(0.7, 3)[0] < mid[0] && at(0.7, -3)[1] < mid[1]);
  assert.ok(low[2] < tall[2] && low[3] > 0.3, 'folded right over he has less left to fold'); for (const h of [0.3, 0.44, 0.6, 0.8, 1, 1.2]) for (const v of [-20, 0, 20]) for (const n of at(h, v)) assert.ok(Number.isFinite(n) && n > 0, `${h} ${v}`);
});
test('a wound waist has less left to wind further and more to come back', () => { assert.equal(waistPower(0, 1), 1); assert.ok(waistPower(0.9, 1) < 0.8 && waistPower(0.9, -1) > 1); assert.equal(waistPower(0.5, 1), waistPower(-0.5, -1)); });
test('what he can still take, in every direction: whole numbers from the first moment, and real pushes agree', () => {
  const b = createCompare(); b.load({ id: 'x', name: '', ride: 'slide', sides: [{ name: 'A' }] }); b.reset(); assert.deepEqual(b.riders[0].body.sim.bio.spare(), Array(11).fill(0));
  for (const tune of [undefined, ON]) ride({ ride: 'slide', up: -75, sides: [{ name: 'A', tune }] }, 190, (C, i) => { const o = C.riders[0].body.sim.bio.spare(); assert.equal(o.length, 11); for (const v of o) assert.ok(Number.isFinite(v) && v >= 0, `${i} ${o}`); });
  // rolling straight, a push to the right of what it says leaves him at the edge of what he can catch: a tenth less he is inside it, a tenth more outside
  const pushed = (f) => { const C = ride({ ride: 'straight', mph: 20, sides: [{ name: 'A', tune: ON }] }, 60), r = C.riders[0], bio = r.body.sim.bio, h = bio.s.hCom, J = f * bio.spare()[2]; bio.s.thetaLatV += J * h / bio.heavy[0]; C.step(1 / 60 + 1e-7); return Math.abs(bio.s.tipLat); };
  const less = pushed(0.8), more = pushed(1.2); assert.ok(less < 1 && more > 1, `${less} ${more}`);
});
test('the patch on the road is smaller in a tuck than standing', () => { const C = ride({ ride: 'carves', sides: [{ name: 'T', up: -75, tune: ON }, { name: 'S', up: 75, tune: ON }] }, 300), [t, s] = C.riders.map((q) => C.numbers(q).left); assert.ok(t < 0.85 * s && t > 10, `${t} ${s}`); });
