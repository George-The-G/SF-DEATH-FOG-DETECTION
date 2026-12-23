import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody, STATE, BTN, TUNE } from '../../site/v3/game/sim/rider.js';
import { SWING } from '../../site/v3/game/sim/swing.js';
import { T } from '../../site/v3/game/sim/tricks.js';
import { createScore } from '../../site/v3/game/sim/score.js';

/* a wide, dry, straight 8% hill */
const world = { minute: 0, surface: (x, z, hx, hz, o) => Object.assign(o, { y: 100 - 0.08 * x, nx: 0.08, ny: 0.997, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -0.08, node: -1, wet: 0 }), collide: (x, z, r, o) => Object.assign(o || {}, { hit: false }), nearestRoad: () => null, roofAt: () => -1 };
function ride(speed, control, ticks = 170, set = {}, look = () => {}) {
  const b = createBody(world, 'skater'), tricks = [], pushes = []; let wide = 0; Object.assign(b.s, set); b.place(0, 0, 0, speed);
  for (let i = 0; i < ticks; i++) { const [steer, thr = 0, btn = 0] = control(i); b.step({ steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn }, { tick: i, wetMinute: 0 }, (type, a) => { if (type === 'trick') tricks.push(a); if (type === 'push') pushes.push(i); }); wide = Math.max(wide, Math.abs(b.s.slide)); look(b.s, i); }
  return { s: b.s, tricks, pushes, wide };
}
const flick = (i, dir = 1) => (i < 10 ? 0 : i < 35 ? -dir * 0.85 : i < 40 ? dir * ((i - 35) * 0.4 - 1) : dir), S = BTN.SLIDE; // 0.85: as hard as the wheels hold
const spin = (i, d = 1, load = 0.65, end = 90) => (i < end ? [flick(i, d), i < 35 ? load : -0.2, i >= 38 ? S : 0] : [0]); // crouched and leaning one way, then up and swept over to the other

test('a push is felt at once and pushing alone tops out at 16 mph', () => {
  const r = ride(1, (i) => [0, 0, i === 0 ? BTN.GRAB : 0], 8); assert.ok(r.s.speed > 3, `after 8 ticks: ${r.s.speed}`);
  const fast = ride(TUNE.kickTop + 1, (i) => [0, 0, i === 0 ? BTN.GRAB : 0], 8), coast = ride(TUNE.kickTop + 1, () => [0], 8); assert.ok(Math.abs(fast.s.speed - coast.s.speed) < 0.01);
});

test('pushes come from the back foot and not too close together, and a crouch never pushes', () => {
  const again = (gap) => ride(1, (i) => [0, 0, i === 0 || i === gap ? BTN.GRAB : 0], 40).pushes.length;
  assert.equal(again(8), 1); assert.equal(again(18), 2); assert.equal(ride(3, () => [0, 0.8], 100).pushes.length, 0);
  for (const stance of [1, -1]) assert.equal(ride(3, (i) => [0, 0, i === 2 ? BTN.GRAB : 0], 10, { stance }).s.foot, -stance);
});

const fast = (i) => { const steer = i < 10 ? 0 : i < 34 ? -0.85 : Math.min(1, -0.85 + (i - 33) * 0.25); return i < 90 ? [steer, i < 36 ? 0.8 : -0.2, i > 34 && steer > 0.2 ? S : 0] : [0]; }; // the same from deeper down, rising in the middle of the sweep: a 360
const held = (d = 1, from = 41, back = 0) => (i) => (i < from ? spin(i, d) : i < 90 ? [back * d, -0.2, S] : [0]); // the same, then the stick eased back while SLIDE stays held
const SPINS = [T.SLIDE_180, T.SLIDE_360], spun = (r) => r.tricks.some((id) => SPINS.includes(id));

test('with weight on the wheels no sweep goes round; crouched, risen and swept it does; easing back in time makes it a check, on either side', () => {
  for (const v of [8, 14, 20]) for (const d of [1, -1]) {
    for (const c of [(i) => (i < 60 ? [d, 0, i > 10 ? S : 0] : [0]), (i) => spin(i, d, 0), (i) => (i < 90 ? [flick(i, d), 0.65, i >= 38 ? S : 0] : [0])]) { const r = ride(v, c); assert.ok(r.wide < 1.25 && !spun(r), `${v} ${r.wide} ${r.tricks}`); assert.equal(r.s.fakie, false); }
    const round = ride(v, (i) => spin(i, d)); assert.ok(spun(round), String(round.tricks)); assert.ok(Math.abs(round.s.slide) < 0.05); assert.notEqual(round.s.state, STATE.BAIL);
    const check = ride(v, held(d, 46)); assert.ok(check.wide > 1.05 && check.wide < 1.75, `check ${check.wide}`); assert.ok(check.tricks.includes(d > 0 ? T.HEEL_CHECK : T.TOE_CHECK), String(check.tricks)); // goofy: the chest faces left
    assert.equal(check.s.fakie, false);
  }
});

test('a deeper crouch and a harder sweep spin further, and crouching again stops it at the half turn', () => {
  assert.deepEqual([(i) => spin(i, 1, 0.3), (i) => spin(i, 1, 0.65), fast].map((c) => { const r = ride(12, c).tricks; return r.includes(T.SLIDE_360) ? 2 : r.includes(T.SLIDE_180) ? 1 : 0; }), [0, 1, 2]);
  const caught = ride(12, (i) => { const c = fast(i); return i > 40 && i < 90 ? [c[0], 0.6, c[2]] : c; }); assert.ok(caught.tricks.includes(T.SLIDE_180) && !caught.tricks.includes(T.SLIDE_360), String(caught.tricks)); assert.equal(caught.s.fakie, true);
});

test('nothing speeds a spin up: once the sweep is over the board only slows, and a slow one never quickens past broadside', () => {
  for (const load of [0.45, 0.65, 0.8]) { let last = Infinity; ride(14, (i) => spin(i, 1, load), 90, {}, (s, i) => { if (s.state !== STATE.SLIDE || i < 42) return; assert.ok(s.slideV <= Math.max(last, SWING.roll) + 1e-9, `${load} tick ${i}: ${last} to ${s.slideV}`); last = s.slideV; }); }
  let top = 0; const lost = ride(24, (i) => (i < 330 ? [1, 0, i > 5 ? S : 0] : [0]), 360, {}, (s, i) => { if (i > 40 && i < 330 && s.state === STATE.SLIDE) top = Math.max(top, Math.abs(s.slideV)); }); assert.ok(lost.tricks.includes(T.SLIDE_180), String(lost.tricks)); assert.ok(top <= SWING.roll + 0.01, `slow: ${top}`);
  assert.ok(!spun(ride(14, (i) => (i < 330 ? [1, 0, i > 5 ? S : 0] : [0]), 360)), 'at town speed a held slide just holds');
  assert.equal(ride(24, (i) => (i < 160 ? [1, 0, i > 5 ? S : 0] : i < 330 ? [0.3, 0, S] : [0]), 360).s.fakie, false, 'eased back in time');
});

test('a carve asked for more than the wheels hold slips out gradually and grips again as you ease off', () => {
  let wide = 0, jump = 0, was = 0; const at = (steer, slick = 0.4, set = {}) => { wide = jump = was = 0; return ride(12, (i) => [i < 5 ? 0 : i < 70 ? steer : steer * 0.6], 130, { slick, ...set }, (s) => { wide = Math.max(wide, Math.abs(s.slide)); jump = Math.max(jump, Math.abs(s.slide - was)); was = s.slide; }); };
  assert.equal(at(0.8).wide, 0); let r = at(1); assert.ok(wide > 0.3 && wide < 0.7, `full lean ${wide}`); assert.ok(jump < 0.04, 'no jump'); assert.equal(r.s.state, STATE.RIDE); assert.ok(Math.abs(r.s.slide) < 0.02); assert.ok(!spun(r));
  at(0.8, 1); assert.ok(wide > 0.2, 'slidy wheels let go in a gentler carve'); at(1, 0); assert.equal(wide, 0, 'grippy ones hold a full lean'); at(1, 1); const slidy = wide; at(1); assert.ok(slidy > wide);
  let warned = 0; ride(12, (i) => [Math.min(1, i / 90)], 100, {}, (s) => { if (s.state === STATE.RIDE && s.load > 0.85 && s.load <= 1) warned++; }); assert.ok(warned >= 6, `load warns for ${warned} ticks`);
});

test('rising in a carve near the limit lets go; in a gentle one it does nothing', () => {
  const go = (steer) => ride(12, (i) => [i < 5 ? 0 : steer, i < 40 ? 0.7 : -0.2], 80).wide; assert.ok(go(0.8) > 0.1, String(go(0.8))); assert.equal(go(0.5), 0);
});

test('let go in mid-swing and the board runs on round to a 180, straight down the hill', () => {
  for (const v of [8, 14]) for (const d of [1, -1]) { const r = ride(v, (i) => (i < 46 ? spin(i, d) : [0])); assert.ok(r.tricks.includes(T.SLIDE_180), String(r.tricks)); assert.equal(r.s.fakie, true); assert.ok(Math.abs(r.s.slide) < 0.05 && Math.abs(r.s.h) < 0.3); }
});

test('the wind-up turns an ollie: stick held is a 180, wound and flicked a 360; a straight one does not turn', () => {
  const pop = (i, from, to) => (i >= from && i < to ? BTN.JUMP : 0);
  assert.deepEqual(ride(10, (i) => [i >= 30 && i < 70 ? 1 : 0, 0, pop(i, 5, 34)]).tricks, [T.S180]);
  assert.deepEqual(ride(10, (i) => [i < 75 ? flick(i + 5) : 0, 0, pop(i, 5, 36)]).tricks, [T.S360]);
  assert.deepEqual(ride(10, (i) => [0, 0, pop(i, 5, 30)]).tricks, [T.OLLIE]);
});

test('at walking pace a held slide scrubs to a stop and does not whip round uphill', () => { const r = ride(6, (i) => [i < 50 ? 1 : 0, 0, i > 5 && i < 50 ? S : 0], 60); assert.ok(Math.abs(r.s.h) < 1.4, `turned ${r.s.h}`); });

test('checks and slide spins raise the multiplier once between them', () => { const c = createScore(); for (const id of [T.HEEL_CHECK, T.TOE_CHECK, T.SLIDE_180, T.SLIDE_360]) c.on('trick', id, 100); assert.equal(c.multiplier, 1); c.on('trick', T.KICKFLIP, 100); assert.equal(c.multiplier, 2); });

test('the shoulders lead a spin and stand still, turned back toward the road, to hold a slide', () => {
  let led = 0; ride(10, (i) => (i < 60 ? [...spin(i).slice(0, 2), i >= 38 && i < 46 ? S : 0] : [0]), 60, {}, (s) => { if (s.state === STATE.SLIDE && !s.turned && s.slideV > 4) { assert.ok(s.sh > s.slide); led++; } }); assert.ok(led > 5);
  let still = 0; ride(10, (i) => [1, 0, i > 10 ? S : 0], 100, {}, (s, i) => { if (i > 65) { assert.ok(Math.abs(s.sh - s.slide * 0.5) < 0.06 && Math.abs(s.shV) < 0.3, `${s.sh} ${s.slide} ${s.shV}`); still++; } }); assert.ok(still > 20);
});

test('regular swaps toes and heels and rides exactly the same', () => {
  const go = (stance) => ride(10, held(1, 46), 160, { stance }), a = go(1), b = go(-1);
  assert.ok(a.tricks.includes(T.HEEL_CHECK) && b.tricks.includes(T.TOE_CHECK)); for (const k of ['x', 'z', 'h', 'speed']) assert.equal(a.s[k], b.s[k]);
});

test('height through the slide names it: stand-up, squat or glove-down', () => {
  for (const [thr, id] of [[-0.2, T.HEEL_CHECK], [0.5, T.HEEL_SQUAT], [0.8, T.HEEL_GLOVE]]) { const c = id === T.HEEL_CHECK ? held(1, 46) : (i) => spin(i), r = ride(12, (i) => { const [a, , b] = c(i); return [a, i < 35 ? 0.7 : i < 90 ? thr : 0, b]; }); assert.ok(r.tricks.includes(id), `${thr}: ${r.tricks}`); }
});

test('rising out of a crouch as the board is thrown swings it wider and costs less speed; a steady crouch has no such lift', () => {
  const go = (low, rise) => ride(12, (i) => [i >= 40 ? 1 : i < 5 ? 0 : -0.5, i < rise ? low : 0, i >= 40 ? S : 0], 56).s, up = go(0.8, 36), tall = go(0, 0), late = go(0.8, 99);
  assert.ok(up.peak > tall.peak + 0.07, `${up.peak} ${tall.peak}`); assert.ok(late.light < 0.02); assert.ok(up.light > 0.1);
});

const goRound = (caught, then = () => [0, 0, S]) => (i) => (i < caught ? fast(i) : then(i));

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
  const at = (steer) => { let a = 0; ride(12, goRound(49, (i) => [i < 53 ? 0 : steer, 0, S]), 85, {}, (s) => { a = Math.abs(s.slide); }); return a; };
  assert.ok(Math.abs(at(0.5) - at(-0.5)) > 0.2, `${at(0.5)} ${at(-0.5)}`);
  const r = ride(12, goRound(49, (i) => (i < 75 ? [0, 0, S] : i < 110 ? [-1, 0, S] : [0])), 180); assert.ok(r.tricks.includes(T.PENDULUM), String(r.tricks)); assert.equal(r.s.fakie, false);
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
