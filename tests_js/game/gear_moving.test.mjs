/** The moving rides of the gear test (tools/gear-test/moving.mjs) and the same questions put to the detailed models (tools/gear-lab/moving_lab.mjs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, MOVING, shapeOf, swings, size, against } from '../../tools/gear-test/moving.mjs';
import { settings, baseOf } from '../../site/v3/game/open/settings.js';
import { movingOf, ASKED } from '../../tools/gear-lab/moving_lab.mjs';

test('the moving rides give the same numbers twice, all of them', () => {
  const a = measure(baseOf('none')); assert.deepEqual(measure(baseOf('none')), a); for (const q of MOVING) assert.ok(Number.isFinite(a[q.key]), q.key);
});

test('the shape of an effect', () => {
  const x = [0, 1, 2, 3, 4, 5, 6], s = (y) => shapeOf(x, y, 1).shape;
  assert.equal(s([0, 0.1, 0.2, 0.3, 0.2, 0.1, 0]), 'none'); assert.equal(s(x), 'even'); assert.equal(s([0, 2, 4, 6, 4, 2, 0]), 'turns round'); assert.equal(s([0, 0, 0, 5, 5, 5, 5]), 'jumps between 2 and 3'); assert.match(s([0, 4, 6, 7, 7.5, 7.8, 8]), /at the low end/);
  assert.equal(shapeOf(x, [0, 1, 2, 3, 4, 5, 6], 1, 4).shape, 'none'); // the ride's own luck is larger
});

test('even steps leave what people use, and what is only drawn, as they are marked', () => {
  const s = settings({ fine: 7 }).find((q) => q.key === 'wheels.dia').ways[0].at; assert.equal(s.filter((q) => q.usual).length, 7); assert.ok(!settings().some((q) => q.soon)); assert.ok(settings().some((q) => q.key === 'wheels.skin')); // since the wheels warm and wear, nothing on the board page waits for the ride
});

test('in the detailed models a bump swings the board by what its trucks and its track make of it', () => {
  const wide = baseOf('single'), narrow = baseOf('single'); for (const e of ['front', 'rear']) narrow.build[e].hanger -= 60; const a = movingOf(wide), b = movingOf(narrow); for (const [k] of ASKED) assert.ok(Number.isFinite(a[k]), k);
  assert.ok(b.bump6 > 1.2 * a.bump6 && b.bump12 > 1.2 * a.bump12); assert.ok(Math.abs(b.quickTurn / a.quickTurn - 1) < 0.02); // held carves do not know the hanger's width
});

test('a dying shake is read by its own swings', () => {
  const r = (left) => Array.from({ length: 90 }, (_, k) => 5 * left ** (k / 6) * Math.sin(Math.PI * (k + 2) / 6)); // half a swing is 6 ticks
  for (const left of [0.3, 0.6, 0.95, 1.05]) { const h = swings(r(left)).slice(0, 5); assert.ok(Math.abs((h.at(-1) / h[0]) ** (1 / (h.length - 1)) / left - 1) < 0.03, `${left}`); }
});

test('a row says steps and percent, and which boards go opposite ways', () => {
  assert.equal(size(2.6, 1.5, 7.8), '2.6 steps, +19 %'); assert.equal(size(1, -1, 4), '1.0 step, -25 %'); assert.equal(against({ a: 1, b: 2 }), null); assert.equal(against({ a: 1, b: -0.1 }), null); assert.deepEqual(against({ a: 3.5, b: -4 }), { a: 3.5, b: -4 });
});
