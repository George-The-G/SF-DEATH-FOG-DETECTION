import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody, STATE, BTN, TUNE } from '../../site/v3/game/sim/rider.js';
import { T } from '../../site/v3/game/sim/tricks.js';
import { createScore } from '../../site/v3/game/sim/score.js';

/* a wide, dry, straight 8% hill */
const world = { minute: 0, surface: (x, z, hx, hz, o) => Object.assign(o, { y: 100 - 0.08 * x, nx: 0.08, ny: 0.997, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -0.08, node: -1, wet: 0 }), collide: (x, z, r, o) => Object.assign(o || {}, { hit: false }), nearestRoad: () => null, roofAt: () => -1 };
function ride(speed, control, ticks = 170) {
  const b = createBody(world, 'skater'), tricks = [], pushes = []; let wide = 0; b.place(0, 0, 0, speed);
  for (let i = 0; i < ticks; i++) { const [steer, thr = 0, btn = 0] = control(i); b.step({ steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn }, { tick: i, wetMinute: 0 }, (type, a) => { if (type === 'trick') tricks.push(a); if (type === 'push') pushes.push(i); }); wide = Math.max(wide, Math.abs(b.s.slide)); }
  return { s: b.s, tricks, pushes, wide };
}
const flick = (i, dir = 1) => (i < 10 ? 0 : i < 35 ? -dir : i < 40 ? dir * ((i - 35) * 0.4 - 1) : dir), S = BTN.SLIDE;

test('a push is felt at once and pushing alone tops out at 16 mph', () => {
  const r = ride(1, (i) => [0, 0, i === 0 ? BTN.GRAB : 0], 8); assert.ok(r.s.speed > 3, `after 8 ticks: ${r.s.speed}`);
  const fast = ride(TUNE.kickTop + 1, (i) => [0, 0, i === 0 ? BTN.GRAB : 0], 8), coast = ride(TUNE.kickTop + 1, () => [0], 8); assert.ok(Math.abs(fast.s.speed - coast.s.speed) < 0.01);
});

test('the other foot can push sooner than the same one, and a crouch never pushes', () => {
  const at = (foot) => ride(1, (i) => [i === 16 ? foot * 0.2 : i === 0 ? 0.2 : 0, 0, i === 0 || i === 16 ? BTN.GRAB : 0], 30).pushes.length;
  assert.equal(at(-1), 2); assert.equal(at(1), 1); assert.equal(ride(3, () => [0, 0.8], 100).pushes.length, 0);
});

test('no wind-up is a drift; wound up and flicked is a check, on either side', () => {
  for (const v of [8, 14]) for (const d of [1, -1]) {
    const plain = ride(v, (i) => (i < 50 ? [d, 0, i > 10 ? S : 0] : [0])); assert.ok(plain.wide < 1, `drift ${plain.wide}`); assert.ok(!plain.tricks.includes(T.TOE_CHECK) && !plain.tricks.includes(T.HEEL_CHECK));
    const check = ride(v, (i) => (i < 90 ? [flick(i, d), 0, i >= 38 ? S : 0] : [0])); assert.ok(check.wide > 1.1 && check.wide < 1.75, `check ${check.wide}`);
    assert.ok(check.tricks.includes(d > 0 ? T.TOE_CHECK : T.HEEL_CHECK)); assert.equal(check.s.fakie, false); assert.notEqual(check.s.state, STATE.BAIL);
  }
});

test('let go in mid-swing and the board goes round to a 180, straight down the hill', () => {
  for (const v of [8, 14]) for (const d of [1, -1]) { const r = ride(v, (i) => (i < 60 ? [flick(i, d), 0, i >= 38 && i < 46 ? S : 0] : [0])); assert.ok(r.tricks.includes(T.SLIDE_180)); assert.equal(r.s.fakie, true); assert.ok(Math.abs(r.s.slide) < 0.05 && Math.abs(r.s.h) < 0.3); }
});

test('the wind-up turns an ollie: stick held is a 180, wound and flicked a 360; a straight one does not turn', () => {
  const pop = (i, from, to) => (i >= from && i < to ? BTN.JUMP : 0);
  assert.deepEqual(ride(10, (i) => [i >= 30 && i < 70 ? 1 : 0, 0, pop(i, 5, 34)]).tricks, [T.S180]);
  assert.deepEqual(ride(10, (i) => [i < 75 ? flick(i + 5) : 0, 0, pop(i, 5, 36)]).tricks, [T.S360]);
  assert.deepEqual(ride(10, (i) => [0, 0, pop(i, 5, 30)]).tricks, [T.OLLIE]);
});

test('at walking pace a held slide scrubs to a stop and does not whip round uphill', () => { const r = ride(6, (i) => [i < 50 ? 1 : 0, 0, i > 5 && i < 50 ? S : 0], 60); assert.ok(Math.abs(r.s.h) < 1.4, `turned ${r.s.h}`); });

test('checks and slide spins raise the multiplier once between them', () => { const c = createScore(); for (const id of [T.HEEL_CHECK, T.TOE_CHECK, T.SLIDE_180, T.SLIDE_360]) c.on('trick', id, 100); assert.equal(c.multiplier, 1); c.on('trick', T.KICKFLIP, 100); assert.equal(c.multiplier, 2); });

test('let go in mid-swing with the stick kept over goes round twice as far', () => { for (const d of [1, -1]) { const r = ride(10, (i) => (i < 95 ? [flick(i, d), 0, i >= 38 && i < 46 ? S : 0] : [0])); assert.ok(r.tricks.includes(T.SLIDE_360), String(r.tricks)); assert.equal(r.s.fakie, false); assert.notEqual(r.s.state, STATE.BAIL); } });
