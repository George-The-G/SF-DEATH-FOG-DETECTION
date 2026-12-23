import test from 'node:test';
import assert from 'node:assert/strict';
import { createDriveThumb, DRIVE } from '../../site/v3/game/ui/thumb_drive.js';
import { BTN } from '../../site/v3/game/core/const.js';

const make = (kind = 'bus') => { const d = createDriveThumb({ kind }); d.size(390, 800, 560); return d; };
const run = (d, n) => { let r, seen = 0; for (let i = 0; i < n; i++) { r = d.read(); seen |= r.btn; } return { ...r, seen }; };
const tap = (d, t, y = 400) => { d.down(9, 100, y, t); d.up(9, t + 60); };

test('the weight takes time, a bus more than a car, and goes home on its own', () => {
  const got = ['car', 'bus'].map((k) => { const d = make(k); d.down(1, 200, 700, 0); d.move(1, 280, 700, 400); return run(d, 10).steer; });
  assert.ok(got[0] > got[1] && got[1] > 0 && got[0] < 127, String(got));
  const d = make(); d.down(1, 200, 700, 0); d.move(1, 280, 700, 400); run(d, 90);
  d.up(1, 2000); assert.ok(run(d, 6).steer > 0, 'not at once');
  assert.equal(run(d, 120).steer, 0);
});

test('forward is gas, back is brake, and a lifted thumb coasts', () => {
  const d = make(); d.down(1, 200, 700, 0); d.move(1, 200, 660, 300); assert.ok(run(d, 90).thr > 40);
  d.move(1, 200, 760, 600); assert.ok(run(d, 90).thr < -100);
  d.up(1, 900); assert.equal(run(d, 1).thr, 0);
});

test('a thumb pushed right up cruises for a moment after it lifts, and pulling back ends it', () => {
  const d = make(); d.down(1, 200, 700, 0); d.move(1, 200, 630, 300); run(d, 30); d.up(1, 600);
  assert.equal(run(d, DRIVE.grace - 1).thr, 127);
  assert.equal(run(d, 5).thr, 0);
  d.down(1, 200, 700, 3000); d.move(1, 200, 630, 3300); d.move(1, 200, 730, 3600); d.up(1, 3700); assert.equal(run(d, 1).thr, 0);
});

test('a hard flick drifts, a slow push of the same size does not', () => {
  const slow = make('car'); slow.down(1, 200, 700, 0); for (let i = 1; i <= 10; i++) slow.move(1, 200 + i * 7, 700, i * 60);
  assert.equal(run(slow, 60).seen & BTN.SLIDE, 0);
  const d = make('car'); d.down(1, 200, 700, 0); d.move(1, 270, 700, 40); assert.ok(run(d, 30).btn & BTN.SLIDE);
  d.move(1, 205, 700, 900); assert.equal(run(d, 30).btn & BTN.SLIDE, 0);
});

test('above the deck: boost up, brake down, doors sideways, once each', () => {
  const d = make();
  d.down(1, 200, 400, 0); d.move(1, 200, 340, 80); assert.ok(run(d, 60).btn & BTN.BOOST); d.up(1, 1200); assert.equal(run(d, 40).btn & BTN.BOOST, 0);
  d.down(1, 200, 400, 2000); d.move(1, 200, 460, 2080); assert.equal(run(d, 5).thr, -127); d.up(1, 2200);
  d.down(1, 200, 400, 3000); d.move(1, 260, 402, 3080); assert.equal(run(d, 1).btn, BTN.GRAB); assert.equal(run(d, 1).btn, 0); d.up(1, 3100);
});

test('the horn button only honks; two taps on open glass hop', () => {
  const d = make(); d.horn(); assert.equal(run(d, 1).btn, BTN.HORN); d.horn(); assert.equal(run(d, 1).btn, BTN.HORN);
  tap(d, 1000); assert.equal(run(d, 2).seen, 0); tap(d, 1200); assert.equal(run(d, 1).btn, BTN.JUMP);
  tap(d, 5000); tap(d, 6000); assert.equal(run(d, 2).seen, 0, 'too far apart');
});
