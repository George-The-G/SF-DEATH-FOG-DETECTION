// Gear bench: the warmth a slide leaves in a wheel (tools/gear-lab/warm.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wheelWarmth, ride, slideLoop, gameWarmth, airTakes, GAME } from '../../tools/gear-lab/warm.mjs';
import { build } from '../../tools/gear-lab/summary.mjs';
import { sideForce } from '../../tools/gear-lab/wheel.mjs';
import { WHEELS } from '../../tools/gear-lab/reference.mjs';
import { HEAT } from '../../tools/gear-lab/urethane.mjs';

const D = Math.PI / 180, usual = build(WHEELS.usual);

test('a steady flow of heat warms the surface as the textbook says, and none of it is lost or made', () => {
  const w = usual.w, h = wheelWarmth(w, { air: 0, lose: { air: 0, road: 0 } }), P = 200, wide = 0.05, q = P / (2 * Math.PI * w.R * wide);
  for (let t = 0; t < 1 - 1e-9; t += 0.002) h.step(0.002, { V: 10, warm: P, wide });
  const book = 2 * q * Math.sqrt(1 / Math.PI) / Math.sqrt(HEAT.lambda * HEAT.rhoC);
  assert.ok(Math.abs(h.surface() / book - 1) < 0.03, `surface ${h.surface()} for ${book}`);
  assert.ok(Math.abs(h.heat() * wide / P - 1) < 1e-3, `holds ${h.heat() * wide} J of ${P}`);
  assert.ok(h.at(0.005) < 0.01, 'a second does not reach 5 mm down');
});

test('road and air cool a warm wheel, more at speed, and without them it keeps its heat', () => {
  const run = (lose, V) => { const h = wheelWarmth(usual.w, { air: 20, lose }); for (let i = 0; i < 100; i++) h.step(0.002, { V: 10, warm: 300 }); const had = h.heat(); for (let i = 0; i < 1000; i++) h.step(0.01, { V }); return h.heat() / had; };
  assert.ok(Math.abs(run({ air: 0, road: 0 }, 10) - 1) < 1e-6);
  const slow = run({ air: 1, road: 1 }, 3), fast = run({ air: 1, road: 1 }, 15); assert.ok(fast < slow && slow < 1 && fast > 0.2, `${slow} ${fast}`);
  assert.ok(airTakes(15, 0.072) > airTakes(5, 0.072) && airTakes(0, 0.072) > 0);
});

test('the wheel says how much heat a slide makes: the side force times the sliding speed, and a share of it for the wheel', () => {
  const { w, st, mu } = usual, q = sideForce(w, st, mu, 233, 60 * D, 10), all = q.Fy * 10 * Math.sin(60 * D);
  assert.ok(Math.abs(q.work / all - 1) < 0.03, `${q.work} W for ${all}`);
  assert.ok(q.warm / q.work > 0.15 && q.warm / q.work < 0.35, `share ${q.warm / q.work}`);
  const held = sideForce(w, st, mu, 233, 12 * D, 10), takes = held.Fy * 10 * Math.sin(12 * D); assert.ok(Math.abs((held.work + held.inside) / takes - 1) < 1e-9 && held.inside > 0.3 * takes && held.inside < 0.85 * takes, `a holding wheel loses much of it inside: ${held.inside} of ${takes}`);
  assert.ok(q.inside < 0.03 * all, 'a sliding wheel hardly any');
  const none = sideForce(w, st, mu, 233, 0, 10); assert.equal(none.work, 0); assert.equal(none.warm, 0); assert.equal(none.inside, 0);
});

test('a slide gets easier as the surface warms, and the next one starts easier', () => {
  const legs = [{ secs: 1.5, V: 10, deg: 45 }, { secs: 3, V: 10, deg: 0 }], one = ride(usual, legs, { every: 0.1 }), s = one.filter((r) => r.deg), two = ride(usual, legs, { every: 0.1, start: one.wheel }), s2 = two.filter((r) => r.deg);
  assert.ok(s.at(-1).T0 > s[0].T0 + 10 && s.at(-1).T0 < 90, `surface ${s[0].T0} to ${s.at(-1).T0}`);
  assert.ok(s.at(-1).muY < 0.95 * s[0].muY && s.at(-1).muY > 0.6 * s[0].muY, `${s[0].muY} to ${s.at(-1).muY}`);
  const after = one.at(-1); assert.ok(after.T0 < s.at(-1).T0 - 5 && after.T0 > 21, `3 s later ${after.T0}`); assert.ok(after.deep > 20.5, 'the heat has soaked in');
  assert.ok(s2[0].T0 > 22 && s2[0].muY < s[0].muY, `second slide starts at ${s2[0].muY} against ${s[0].muY}`);
  const fine = ride(usual, legs, { every: 0.05, dt: 0.001, sectors: 72 }).filter((r) => r.deg); assert.ok(Math.abs(fine.at(-1).T0 - s.at(-1).T0) < 1.5, `step sizes: ${fine.at(-1).T0} against ${s.at(-1).T0}`);
});

test('held at the limit a wheel warms from inside and holds less', () => {
  const r = ride(usual, [{ secs: 3, V: 10, deg: 16 }], { every: 0.1 }), first = r[0], last = r.at(-2);
  assert.ok(first.inside > 3 * first.warm, `inside ${first.inside} W, through the surface ${first.warm} W`);
  assert.ok(r.at(-1).deep > 24 && last.muY < 0.97 * first.muY && last.muY > 0.7 * first.muY, `1 mm down ${r.at(-1).deep} C, ${first.muY} to ${last.muY}`);
});

test('into a slide and out again: a wheel hooks up with less than it took to break it loose', () => {
  const L = slideLoop(usual), grippy = slideLoop(build(WHEELS.grippy82)), snakes = slideLoop(build(WHEELS.snakes75));
  assert.ok(L.breaks.muY > 1 && L.breaks.deg > 8 && L.breaks.deg < 25, `breaks loose at ${L.breaks.muY}, ${L.breaks.deg} degrees`);
  assert.ok(L.slideEnd.muY < L.slideStart.muY && L.slideEnd.muY < 0.6 * L.breaks.muY, `slides at ${L.slideStart.muY} to ${L.slideEnd.muY}`);
  assert.ok(L.hooks.muY < 0.95 * L.breaks.muY && L.hooks.muY > 1.3 * L.slideEnd.muY && L.hooks.T0 > 30, `hooks up at ${L.hooks.muY}, surface ${L.hooks.T0} C`);
  assert.equal(L.rows.at(-1).deg, 0);
  assert.ok(grippy.breaks.muY / grippy.slideEnd.muY > snakes.breaks.muY / snakes.slideEnd.muY && grippy.hooks.muY / grippy.slideEnd.muY > snakes.hooks.muY / snakes.slideEnd.muY, 'the 82A of low rebound lets go and takes hold more sharply than the 75A Snakes');
});

test('rolling warms a wheel of low rebound more', () => {
  const end = (k) => { const r = ride(build(WHEELS[k]), [{ secs: 60, V: 15, deg: 0 }], { dt: 0.01, every: 1 }); return { in: r.wheel.at(0.004), W: r[0].bulk }; }, lossy = end('grippy82'), lively = end('snakes75');
  assert.ok(lossy.W > 1.5 * lively.W && lossy.in > lively.in + 1 && lively.in > 20.5, `${JSON.stringify(lossy)} ${JSON.stringify(lively)}`);
});

test("the game's wheel heat is copied number for number", () => {
  const src = readFileSync(new URL('../../site/v3/game/skater/board_sim.js', import.meta.url), 'utf8'), num = (name) => +src.match(new RegExp(`const ${name} = ([0-9.]+)`))[1];
  assert.equal(num('SKIN_J'), GAME.SKIN_J); assert.equal(num('SKIN_SHARE'), GAME.SKIN_SHARE); assert.equal(num('SKIN_TO_CORE'), GAME.SKIN_TO_CORE);
  assert.match(src, /const patchLen = 0\.022/); assert.match(src, /\(0\.08 \+ 0\.032 \* vWheel\)/); assert.match(src, /\(0\.1 \* soak - 0\.004 \* tCore\[idx\]\)/); assert.match(src, /tempRiseC \/ 40\.0/); assert.match(src, /thermalSoft \?\? 0\.16\) \* 0\.45/);
  const rows = ride(usual, [{ secs: 1, V: 10, deg: 45 }, { secs: 1, V: 10, deg: 0 }], { every: 0.1 }), g = gameWarmth(usual.w, rows); assert.ok(g[10].skin > 23 && g[10].skin < 40 && g.at(-1).skin < g[10].skin, `${g[10].skin}`);
});
