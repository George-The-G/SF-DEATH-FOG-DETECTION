// Gear bench: the whole board in a steady turn (tools/gear-lab/board.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, turn, limit, character, wheelSpecOf, GRID } from '../../tools/gear-lab/board.mjs';
import { sideForce } from '../../tools/gear-lab/wheel.mjs';
import { SOLES } from '../../tools/gear-lab/truck.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';

const D = Math.PI / 180, G = 9.81, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const grid = { angles: GRID.angles.filter((_, i) => i % 2 === 0 || i === GRID.angles.length - 1), loads: GRID.loads.filter((_, i) => i % 2 === 0 || i === GRID.loads.length - 1) }; // half the grid: quick, and within half a percent of the whole one
const race = freshBuild('none'), b = boardOf(race, { grid }), low = boardOf(race, { grid, high: 0 }); // low: no load moved forward by the turn's drag

test('a build becomes a board: its weight sits on two trucks, its wheel is the page\'s', () => {
  near(b.ends[0].N + b.ends[1].N, b.kg * G, 1e-6, 'both trucks carry everything'); assert.ok(b.front > 0.4 && b.front < 0.7);
  assert.ok(b.ends.every((e) => !e.fast), 'the start board\'s bushings are solved ones');
  const w = wheelSpecOf(race.wheels); near(w.dia, race.wheels.dia / 1e3, 1e-12, 'mm to m'); near(w.rebound, race.wheels.reb / 100, 1e-12, 'rebound'); assert.equal(w.skin, 'none'); assert.equal(wheelSpecOf({ skin: 'mold' }).skin, 'all');
  assert.ok(boardOf(race, { share: 0.7, grid }).front > b.front, 'weight on the front foot is weight on the front truck');
});

test('at a crawl the board turns as its trucks point', () => {
  for (const lean of [3, 8]) { const t = turn(b, { lean: lean * D, V: 0.3 }); assert.ok(t.holds); near(t.radius / t.ideal, 1, 0.01, `radius at ${lean} degrees`); assert.ok(t.slip.every((s) => s < 0.1 * D)); near(t.ideal, b.base / (Math.tan(t.steer[0]) + Math.tan(t.steer[1])), 0.02 * t.ideal, 'the two axles\' own turn'); }
});

test('in a turn every wheel\'s load and every end\'s side force add up', () => {
  const V = 8, t = turn(b, { lean: 2 * D, V }), wheel = b.wheelAt(V); assert.ok(t.holds && t.g > 0.3);
  near(t.g, V * V / t.radius / G, 1e-9, 'pull and radius');
  near(t.wheels.flat().reduce((n, v) => n + v, 0), b.kg * G, 1e-6, 'four wheels carry everything'); assert.ok(t.toFront > 0, 'the turn\'s drag moves load forward');
  t.wheels.forEach(([inner, outer], i) => { const N = b.ends[i].N + (i ? -1 : 1) * t.toFront; near(inner + outer, N, 0.5, 'an end\'s two wheels'); near(outer * wheel(t.slip[i], outer, 1) + inner * wheel(t.slip[i], inner, -1), b.ends[i].N * t.g, 2, 'what an end\'s wheels give is the turn\'s pull on the weight over it'); });
  assert.ok(t.wheels[0][1] > t.wheels[0][0], 'the turn presses the front\'s outer wheel down');
  near(V * V * (Math.tan(t.steer[0] - t.slip[0]) + Math.tan(t.steer[1] + t.slip[1])) / b.base / G, t.g, 3e-3, 'where the two ends point is the turn');
  assert.ok(t.radius > t.ideal, 'slipping wheels turn wider than the trucks point here');
});

test('the wheel grid reads as the wheel itself', () => {
  const wheel = b.wheelAt(8); for (const [a, N] of [[2.5, 200], [11.5, 400], [8.5, 520]]) near(wheel(a * D, N, 1) / sideForce(b.built.w, b.built.st, b.built.mu, N, a * D, 8, 1).muY, 1, 0.03, `${a} degrees, ${N} N`);
  near(wheel(-5 * D, 300, 1), -wheel(5 * D, 300, 1), 1e-12, 'mirror image'); assert.equal(wheel(5 * D, 0, 1), 0);
});

test('more lean turns harder until an end lets go, and the limit names it', () => {
  const L = limit(b, 8); assert.ok(L.g > 0.6 && L.g < 1.4); assert.ok(['front', 'rear'].includes(L.first)); assert.ok(['grip', 'spin', 'lift', 'bite', 'rail'].includes(L.by));
  const held = L.turns.filter((t) => t.holds); for (let i = 1; i < held.length; i++) assert.ok(held[i].g > held[i - 1].g - 1e-3, 'more lean, more turn');
  assert.ok(held.every((t) => t.g <= L.g + 1e-9)); assert.ok(Math.max(...L.turns.at(-1).used) > 0.97, 'the last turn is at an end\'s limit');
  const c = character(b, 8); near(c.most.g, L.g, 1e-9, 'the same limit'); assert.ok(c.at && c.at.lean > 0 && c.at.lean < L.lean); near(turn(b, { lean: c.at.lean, V: 8 }).g, 0.4, 5e-3, 'the lean it names for 0.4 g gives 0.4 g'); assert.ok(c.gain > 0);
});

test('the heavier end slips more, so weight forward makes the front run wide', () => {
  const push = (share) => { const t = turn(boardOf(race, { share, grid, high: 0 }), { lean: 1.5 * D, V: 8 }); return (t.slip[0] - t.slip[1]) / t.g; }, fore = push(0.75), aft = push(0.45); assert.ok(fore > aft, `${fore} against ${aft}`);
});

test('the same truck at both ends under even weight: both ends do the same', () => {
  const even = { ...race, rear: race.front }, f = (share) => boardOf(even, { share, grid }).front, share = 0.5 + (0.5 - f(0.5)) * 0.2 / (f(0.7) - f(0.5)), s = boardOf(even, { share, grid, high: 0 }); near(s.front, 0.5, 1e-6, 'even weight');
  const t = turn(s, { lean: 1.5 * D, V: 8 }); assert.ok(t.holds); near(t.steer[0], t.steer[1], 1e-6, 'steer'); near(t.slip[0], t.slip[1], 0.02 * D, 'slip'); near(t.wheels[0][0], t.wheels[1][0], 0.5, 'inner wheels');
});

test('the turn\'s own drag moves load to the front wheels, and then the rear gives first', () => {
  const lean = 2 * D, a = turn(low, { lean, V: 8 }), c = turn(b, { lean, V: 8 }); assert.equal(a.toFront, 0); assert.ok(c.toFront > 10 && c.toFront < 60, `${c.toFront} N`);
  assert.ok(c.slip[1] - c.slip[0] > a.slip[1] - a.slip[0], 'the rear slips more against the front than without'); assert.ok(c.g > a.g, 'so the same lean turns harder');
  const L = limit(b, 8), L0 = limit(low, 8); assert.equal(L.first, 'rear'); assert.equal(L.by, 'spin'); assert.ok(L.lean < L0.lean, 'and it lets go at less lean'); near(L.g, L.held, 1e-12, 'before a spin the last steady turn counts');
  assert.equal(L0.first, 'front'); assert.equal(L0.by, 'grip'); near(L0.g, 0.94, 0.02, 'without the shift: the front at 0.94 g'); near(turn(low, { lean: 3 * D, V: 8 }).g, 0.755, 0.01, 'and 0.755 g at 3 degrees');
});

test('what the feet hold is what the four wheels push back with', () => {
  /* about the line under his soles: each wheel's load at its place across the road, the side force at the road */
  const t = turn(b, { lean: 2 * D, V: 8 }); let sum = 0;
  t.trucks.forEach((s, i) => { const e = b.ends[i], [inner, outer] = t.wheels[i], F = e.N * t.g, off = e.t.around.micro * 1e-3 - SOLES, across = s.across + off * Math.sin(s.lean), deep = s.height - off * Math.cos(s.lean), c = Math.cos(t.steer[i]); sum += (inner + outer) * across + (inner - outer) * e.track / 2 * c + F * c * (deep + b.R); });
  near(sum, t.hold, 0.02 * Math.abs(t.hold) + 0.2, 'moments from the wheels up');
});

test('a board that carries more behind spins at speed at any lean, and that is named', () => {
  const back = boardOf(race, { share: 0.4, grid }), t = turn(back, { lean: 0.1 * D, V: 20 }); assert.ok(!t.holds && t.spins); assert.equal(t.first, 'rear');
  const L = limit(back, 20); assert.equal(L.by, 'spin'); assert.equal(L.g, 0, 'no lean gives a steady turn');
  assert.ok(turn(back, { lean: 1 * D, V: 3 }).holds, 'slowly it turns steadily');
});

test('a lean to the left is the mirror image', () => {
  const r = turn(b, { lean: 1.5 * D, V: 8 }), l = turn(b, { lean: -1.5 * D, V: 8 }); assert.ok(l.holds); near(l.g, -r.g, 1e-12, 'g'); near(l.steer[0], -r.steer[0], 1e-12, 'steer'); near(l.hold, -r.hold, 1e-12, 'hold'); near(l.wheels[0][0], r.wheels[0][0], 1e-12, 'inner wheel');
});
