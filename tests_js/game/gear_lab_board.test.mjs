// Gear bench: the whole board in a steady turn (tools/gear-lab/board.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, turn, limit, character, wheelSpecOf, GRID } from '../../tools/gear-lab/board.mjs';
import { sideForce } from '../../tools/gear-lab/wheel.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';

const D = Math.PI / 180, G = 9.81, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const grid = { angles: GRID.angles.filter((_, i) => i % 2 === 0 || i === GRID.angles.length - 1), loads: GRID.loads.filter((_, i) => i % 2 === 0 || i === GRID.loads.length - 1) }; // half the grid: quick, and within half a percent of the whole one
const race = freshBuild('none'), b = boardOf(race, { grid });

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
  const V = 8, t = turn(b, { lean: 3 * D, V }), wheel = b.wheelAt(V); assert.ok(t.holds && t.g > 0.3);
  near(t.g, V * V / t.radius / G, 1e-9, 'pull and radius');
  t.wheels.forEach(([inner, outer], i) => { const N = b.ends[i].N; near(inner + outer, N, 1e-6, 'an end\'s two wheels'); near((outer * wheel(t.slip[i], outer, 1) + inner * wheel(t.slip[i], inner, -1)) / N, t.g, 2e-3, 'what an end\'s wheels give is what the turn takes'); });
  assert.ok(t.wheels[0][1] > t.wheels[0][0], 'the turn presses the front\'s outer wheel down');
  near(V * V * (Math.tan(t.steer[0] - t.slip[0]) + Math.tan(t.steer[1] + t.slip[1])) / b.base / G, t.g, 3e-3, 'where the two ends point is the turn');
  assert.ok(t.radius > t.ideal, 'slipping wheels turn wider than the trucks point here');
});

test('the wheel grid reads as the wheel itself', () => {
  const wheel = b.wheelAt(8); for (const [a, N] of [[2.5, 200], [11.5, 400], [8.5, 520]]) near(wheel(a * D, N, 1) / sideForce(b.built.w, b.built.st, b.built.mu, N, a * D, 8, 1).muY, 1, 0.03, `${a} degrees, ${N} N`);
  near(wheel(-5 * D, 300, 1), -wheel(5 * D, 300, 1), 1e-12, 'mirror image'); assert.equal(wheel(5 * D, 0, 1), 0);
});

test('more lean turns harder until an end lets go, and the limit names it', () => {
  const L = limit(b, 8); assert.ok(L.g > 0.6 && L.g < 1.4); assert.ok(['front', 'rear'].includes(L.first)); assert.ok(['grip', 'lift', 'bite', 'rail'].includes(L.by));
  const held = L.turns.filter((t) => t.holds); for (let i = 1; i < held.length; i++) assert.ok(held[i].g > held[i - 1].g - 1e-3, 'more lean, more turn');
  assert.ok(L.turns.every((t) => t.g <= L.g + 1e-9)); assert.ok(Math.max(...L.turns.at(-1).used) > 0.97, 'the last turn is at an end\'s limit');
  const c = character(b, 8); near(c.most.g, L.g, 1e-9, 'the same limit'); assert.ok(c.at && c.at.lean > 0 && c.at.lean < L.lean); near(turn(b, { lean: c.at.lean, V: 8 }).g, 0.4, 5e-3, 'the lean it names for 0.4 g gives 0.4 g'); assert.ok(c.gain > 0);
});

test('the heavier end slips more, so weight forward makes the front run wide', () => {
  const push = (share) => { const t = turn(boardOf(race, { share, grid }), { lean: 1.5 * D, V: 8 }); return (t.slip[0] - t.slip[1]) / t.g; }, fore = push(0.75), aft = push(0.45); assert.ok(fore > aft, `${fore} against ${aft}`);
});

test('the same truck at both ends under even weight: both ends do the same', () => {
  const even = { ...race, rear: race.front }, f = (share) => boardOf(even, { share, grid }).front, share = 0.5 + (0.5 - f(0.5)) * 0.2 / (f(0.7) - f(0.5)), s = boardOf(even, { share, grid }); near(s.front, 0.5, 1e-6, 'even weight');
  const t = turn(s, { lean: 1.5 * D, V: 8 }); assert.ok(t.holds); near(t.steer[0], t.steer[1], 1e-6, 'steer'); near(t.slip[0], t.slip[1], 0.02 * D, 'slip'); near(t.wheels[0][0], t.wheels[1][0], 0.5, 'inner wheels');
});
