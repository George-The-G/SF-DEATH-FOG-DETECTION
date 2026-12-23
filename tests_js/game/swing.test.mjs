import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody, STATE, BTN, TUNE } from '../../site/v3/game/sim/rider.js';
import { T } from '../../site/v3/game/sim/tricks.js';
import { createScore } from '../../site/v3/game/sim/score.js';

/* a wide, dry, straight 8% hill */
const world = { minute: 0, surface: (x, z, hx, hz, o) => Object.assign(o, { y: 100 - 0.08 * x, nx: 0.08, ny: 0.997, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -0.08, node: -1, wet: 0 }), collide: (x, z, r, o) => Object.assign(o || {}, { hit: false }), nearestRoad: () => null, roofAt: () => -1 };
function ride(speed, control, ticks = 170, set = {}, look = () => {}) {
  const b = createBody(world, 'skater'), tricks = [], pushes = []; let wide = 0; Object.assign(b.s, set); b.place(0, 0, 0, speed);
  for (let i = 0; i < ticks; i++) { const [steer, thr = 0, btn = 0] = control(i); b.step({ steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn }, { tick: i, wetMinute: 0 }, (type, a) => { if (type === 'trick') tricks.push(a); if (type === 'push') pushes.push(i); }); wide = Math.max(wide, Math.abs(b.s.slide)); look(b.s, i); }
  return { s: b.s, tricks, pushes, wide };
}
const flick = (i, dir = 1) => (i < 10 ? 0 : i < 35 ? -dir : i < 40 ? dir * ((i - 35) * 0.4 - 1) : dir), S = BTN.SLIDE;

test('a push is felt at once and pushing alone tops out at 16 mph', () => {
  const r = ride(1, (i) => [0, 0, i === 0 ? BTN.GRAB : 0], 8); assert.ok(r.s.speed > 3, `after 8 ticks: ${r.s.speed}`);
  const fast = ride(TUNE.kickTop + 1, (i) => [0, 0, i === 0 ? BTN.GRAB : 0], 8), coast = ride(TUNE.kickTop + 1, () => [0], 8); assert.ok(Math.abs(fast.s.speed - coast.s.speed) < 0.01);
});

test('pushes come from the back foot and not too close together, and a crouch never pushes', () => {
  const again = (gap) => ride(1, (i) => [0, 0, i === 0 || i === gap ? BTN.GRAB : 0], 40).pushes.length;
  assert.equal(again(8), 1); assert.equal(again(18), 2); assert.equal(ride(3, () => [0, 0.8], 100).pushes.length, 0);
  for (const stance of [1, -1]) assert.equal(ride(3, (i) => [0, 0, i === 2 ? BTN.GRAB : 0], 10, { stance }).s.foot, -stance);
});

const held = (d = 1, from = 41, back = 0) => (i) => (i < from ? [flick(i, d), 0, i >= 38 ? S : 0] : i < 90 ? [back * d, 0, S] : [0]); // wound up and thrown, then the stick eased back while SLIDE stays held

test('no wind-up is a drift; wound up and unloaded it goes round by itself; easing back in time makes it a check, on either side', () => {
  for (const v of [8, 14]) for (const d of [1, -1]) {
    const plain = ride(v, (i) => (i < 50 ? [d, 0, i > 10 ? S : 0] : [0])); assert.ok(plain.wide < 1.1, `drift ${plain.wide}`); assert.ok(!plain.tricks.includes(T.SLIDE_180));
    const round = ride(v, (i) => (i < 90 ? [flick(i, d), 0, i >= 38 ? S : 0] : [0])); assert.ok(round.tricks.includes(T.SLIDE_180) || round.tricks.includes(T.SLIDE_360), String(round.tricks)); assert.ok(Math.abs(round.s.slide) < 0.05); assert.notEqual(round.s.state, STATE.BAIL);
    const check = ride(v, held(d, 48)); assert.ok(check.wide > 1.05 && check.wide < 1.75, `check ${check.wide}`);
    assert.ok(check.tricks.includes(d > 0 ? T.HEEL_CHECK : T.TOE_CHECK), String(check.tricks)); // goofy: the chest faces left
    assert.equal(check.s.fakie, false);
  }
});

test('a longer wind-up spins further', () => {
  const go = (n) => ride(12, (i) => (i < 20 ? [0] : i < 20 + n ? [-0.8] : i < 24 + n ? [1, 0, i > 21 + n ? S : 0] : i < 110 + n ? [1, 0, S] : [0]), 200).tricks; assert.ok(go(6).includes(T.SLIDE_180), String(go(6))); assert.ok(go(45).includes(T.SLIDE_360), String(go(45)));
});

test('a slide held right over keeps coming round and ends as a slow 180; easing back in time saves it', () => {
  let at90 = 0; const lost = ride(12, (i) => (i < 200 ? [1, 0, i > 5 ? S : 0] : [0]), 230, {}, (s, i) => { if (!at90 && Math.abs(s.slide) > 1.5) at90 = i; assert.ok(!s.spun); });
  assert.ok(at90 > 70 && at90 < 140, `broadside at ${at90}`); assert.ok(lost.tricks.includes(T.SLIDE_180)); assert.equal(lost.s.fakie, true);
  const saved = ride(12, (i) => (i < 85 ? [1, 0, i > 5 ? S : 0] : i < 170 ? [0.3, 0, S] : [0]), 230); assert.equal(saved.s.fakie, false); assert.ok(saved.wide > 0.95 && saved.wide < 1.6, String(saved.wide));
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

test('the shoulders lead a spin and stand still, turned back toward the road, to hold a slide', () => {
  let led = 0; ride(10, (i) => (i < 60 ? [flick(i), 0, i >= 38 && i < 46 ? S : 0] : [0]), 60, {}, (s) => { if (s.state === STATE.SLIDE && !s.turned && s.slideV > 4) { assert.ok(s.sh > s.slide); led++; } }); assert.ok(led > 5);
  let still = 0; ride(10, (i) => [1, 0, i > 10 ? S : 0], 100, {}, (s, i) => { if (i > 65) { assert.ok(Math.abs(s.sh - s.slide * 0.5) < 0.06 && Math.abs(s.shV) < 0.3, `${s.sh} ${s.slide} ${s.shV}`); still++; } }); assert.ok(still > 20);
});

test('regular swaps toes and heels and rides exactly the same', () => {
  const go = (stance) => ride(10, held(1, 48), 160, { stance }), a = go(1), b = go(-1);
  assert.ok(a.tricks.includes(T.HEEL_CHECK) && b.tricks.includes(T.TOE_CHECK)); for (const k of ['x', 'z', 'h', 'speed']) assert.equal(a.s[k], b.s[k]);
});

test('height through the slide names it: stand-up, squat or glove-down', () => {
  for (const [thr, id] of [[0, T.HEEL_CHECK], [0.5, T.HEEL_SQUAT], [0.8, T.HEEL_GLOVE]]) { const c = held(1, 48), r = ride(12, (i) => { const [a, , b] = c(i); return [a, i < 90 ? thr : 0, b]; }); assert.ok(r.tricks.includes(id), `${thr}: ${r.tricks}`); }
});

test('rising out of a crouch as the board is thrown swings it wider and costs less speed; a steady crouch has no such lift', () => {
  const go = (low, rise) => ride(12, (i) => [i >= 40 ? 1 : 0, i < rise ? low : 0, i >= 40 ? S : 0], 56).s, up = go(0.8, 36), tall = go(0, 0), late = go(0.8, 99);
  assert.ok(up.peak > tall.peak + 0.07, `${up.peak} ${tall.peak}`); assert.ok(late.light < 0.02); assert.ok(up.light > 0.1);
});

const goRound = (caught, then = () => [0, 0, S]) => (i) => (i < caught ? [flick(i), 0, i >= 38 && i < 46 ? S : 0] : then(i));

test('a 360 caught at three quarters holds there as a check, then falls back to switch', () => {
  let hung = 0; const r = ride(12, goRound(72, (i) => [0, 0, i < 100 ? S : 0]), 170, {}, (s, i) => { if (i > 85 && i < 100) { hung++; assert.ok(s.hung && Math.abs(s.slideV) < 1.5 && Math.abs(s.slide) > 0.8, `${s.slide} ${s.slideV}`); } });
  assert.equal(hung, 14); assert.ok(r.tricks.includes(T.CHECK_270), String(r.tricks)); assert.ok(!r.tricks.includes(T.SLIDE_360)); assert.equal(r.s.fakie, true); assert.ok(Math.abs(r.s.slide) < 0.05); assert.notEqual(r.s.state, STATE.BAIL);
});

test('a held slide snapped over the other way is a pendulum; easing the stick across only trims', () => {
  const swing = ride(12, (i) => (i < 40 ? [1, 0, i > 5 ? S : 0] : i < 80 ? [-1, 0, S] : [0]), 140, {}, (s, i) => { if (i === 70) assert.ok(s.slide < -0.6, String(s.slide)); });
  assert.ok(swing.tricks.includes(T.PENDULUM)); let last = 9;
  const ease = ride(12, (i) => (i < 40 ? [1, 0, i > 5 ? S : 0] : [1 - (i - 40) / 25, 0, S]), 85, {}, (s, i) => { if (i > 42) { assert.ok(s.slide > 0 && s.slide < last + 0.01); last = s.slide; } });
  assert.ok(!ease.tricks.includes(T.PENDULUM)); assert.equal(ease.s.fakie, false);
});

test('a caught board can be trimmed, and thrown back past where it started', () => {
  const at = (steer) => { let a = 0; ride(12, goRound(52, (i) => [i < 56 ? 0 : steer, 0, S]), 85, {}, (s) => { a = Math.abs(s.slide); }); return a; };
  assert.ok(Math.abs(at(0.5) - at(-0.5)) > 0.2, `${at(0.5)} ${at(-0.5)}`);
  const r = ride(12, goRound(52, (i) => (i < 75 ? [0, 0, S] : i < 110 ? [-1, 0, S] : [0])), 180); assert.ok(r.tricks.includes(T.PENDULUM), String(r.tricks)); assert.equal(r.s.fakie, false);
});

test('a save in the middle of a catch carries on the same', () => {
  const step = (b, i) => { const [st, thr = 0, btn = 0] = goRound(72, (k) => [k < 95 ? 0.2 : -1, 0, k < 130 ? S : 0])(i); b.step({ steer: Math.round(st * 127), thr, btn }, { tick: i, wetMinute: 0 }, () => {}); };
  const a = createBody(world, 'skater'); a.place(0, 0, 0, 12); for (let i = 0; i < 80; i++) step(a, i); const b = createBody(world, 'skater'); b.load(a.save()); for (let i = 80; i < 200; i++) { step(a, i); step(b, i); } assert.equal(b.hash(), a.hash());
});

test('arms out is an air brake: strong when fast, weak when slow, and gone in a slide', () => {
  const lose = (v, thr) => v - ride(v, () => [0, thr], 60).s.speed; assert.ok(lose(18, -1) - lose(18, 0) > 3, `${lose(18, -1)}`); assert.ok(lose(18, -0.3) - lose(18, 0) < 1.2, 'standing tall alone hardly slows');
  let into = 1; ride(14, (i) => (i < 40 ? [0, -1] : [0.6, 0, S]), 60, {}, (s, i) => { if (i === 39) assert.equal(s.airbrake, 1); if (i >= 40) { assert.ok(s.airbrake <= into); into = s.airbrake; } }); assert.equal(into, 0);
});

test('a long stand-up slide goes as far standing tall as at riding height', () => {
  const far = (thr) => { const r = ride(16, (i) => [i < 5 ? 0 : 0.6, i < 5 ? 0 : thr, i >= 5 ? S : 0], 150).s; assert.equal(r.state, STATE.SLIDE); assert.equal(r.airbrake, 0); return [r.x, r.z, r.speed]; };
  assert.deepEqual(far(-0.25), far(0));
});
