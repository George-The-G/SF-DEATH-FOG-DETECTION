/* Drift gates: laid the same everywhere, pay once, only while sliding, and the chain breaks on a miss. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGates, layGates, GATE, GATE_HALF } from '../../site/v3/game/modes/gates.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createWorld, gridGraph, gridRoutes } from '../../site/v3/game/stubs/world.js';
import { STATE } from '../../site/v3/game/core/const.js';

const world = createWorld({ graph: gridGraph() }), route = makeRoute(gridRoutes[0]);
const setup = () => { const got = [], score = { total: 0, add(n) { this.total += n; } }, c = createGates(route, world, score, (type, a, b) => got.push([type, a, b])); return { c, got, score }; };
const ride = (c, i, state = STATE.SLIDE, lat = 0) => { const g = c.gates; c.step({ x: g.x[i] - Math.sin(g.h[i]) * lat, z: g.z[i] + Math.cos(g.h[i]) * lat, state }, g.s[i] + 0.1); };

test('gates alternate, stay on the street and keep away from turns', () => {
  const g = layGates(route, world); assert.ok(g.n >= 9, `${g.n}`); assert.deepEqual(layGates(route, world), g);
  for (let i = 0; i < g.n; i++) { if (i) { assert.equal(g.side[i], -g.side[i - 1]); assert.ok(g.s[i] - g.s[i - 1] >= 65); } const q = world.surface(g.x[i], g.z[i], Math.cos(g.h[i]), Math.sin(g.h[i]), {}); assert.ok(Math.abs(q.lat) + GATE_HALF <= q.halfW, `gate ${i}`); for (const bend of [400, 500]) assert.ok(Math.abs(g.s[i] - bend) > 20); }
});
test('sliding through pays once, more for each in a row', () => {
  const { c, got, score } = setup(); ride(c, 0); ride(c, 0); ride(c, 1); ride(c, 2); assert.deepEqual(got.map((e) => e[2]), [1, 2, 3]); assert.equal(score.total, 400 * 6); assert.equal(c.hits, 3); assert.equal(c.best, 3);
});
test('rolling through, going round or skipping ahead does not pay and breaks the chain', () => {
  const { c, got, score } = setup(); ride(c, 0); ride(c, 1); const had = score.total;
  for (let k = 0; k < 30; k++) c.step({ x: 0, z: 0, state: STATE.RIDE }, 0); ride(c, 2, STATE.RIDE); assert.equal(c.gates.state[2], GATE.MISSED); assert.equal(c.chain, 0); ride(c, 3, STATE.SLIDE, 2.6); assert.equal(score.total, had); assert.deepEqual(got.at(-1), ['gate_miss', 2, undefined]);
  ride(c, 4); assert.deepEqual(got.at(-1).slice(1), [400, 1]); c.step({ x: route.end.x, z: route.end.z, state: STATE.SLIDE }, route.length); assert.equal(c.hits, 3); assert.equal(c.next, c.gates.n);
});
test('a jump along the route pays only the gate being crossed, and a bail ends the slide', () => {
  const { c, score } = setup(), g = c.gates; c.step({ x: g.x[2], z: g.z[2], state: STATE.SLIDE }, g.s[2] + 0.1); assert.deepEqual(g.state.slice(0, 4), [2, 2, 1, 0]); assert.equal(score.total, 400);
  c.step({ x: 0, z: 0, state: STATE.SLIDE }, 0); c.step({ x: 0, z: 0, state: STATE.BAIL }, 0); ride(c, 3, STATE.RIDE); assert.equal(g.state[3], GATE.MISSED);
});
