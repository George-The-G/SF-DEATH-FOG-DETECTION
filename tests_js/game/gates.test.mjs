/* Drift gates: laid the same everywhere, pay once, only while sliding, and the chain breaks on a miss. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGates, layGates, GATE, GATE_HALF } from '../../site/v3/game/modes/gates.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createWorld, gridGraph, gridRoutes } from '../../site/v3/game/stubs/world.js';
import { STATE, BTN } from '../../site/v3/game/core/const.js';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld as createRealWorld } from '../../site/v3/game/world/index.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';

const world = createWorld({ graph: gridGraph() }), route = makeRoute(gridRoutes[0]);
const setup = () => { const got = [], score = { total: 0, add(n) { this.total += n; } }, c = createGates(route, world, score, (type, a, b) => got.push([type, a, b])); return { c, got, score }; };
const ride = (c, i, state = STATE.SLIDE, lat = 0) => { const g = c.gates; c.step({ boost: 0, burst: 0, x: g.x[i] - Math.sin(g.h[i]) * lat, z: g.z[i] + Math.cos(g.h[i]) * lat, state }, g.s[i] + 0.1); };

test('gates alternate, stay on the street and keep away from turns', () => {
  const g = layGates(route, world); assert.ok(g.n >= 9, `${g.n}`); assert.deepEqual(layGates(route, world), g);
  for (let i = 0; i < g.n; i++) { if (i) { assert.equal(g.side[i], -g.side[i - 1]); assert.ok(g.s[i] - g.s[i - 1] >= 65); } const q = world.surface(g.x[i], g.z[i], Math.cos(g.h[i]), Math.sin(g.h[i]), {}); assert.ok(Math.abs(q.lat) + GATE_HALF <= q.halfW, `gate ${i}`); for (const bend of [400, 500]) assert.ok(Math.abs(g.s[i] - bend) > 20); }
});
test('sliding through pays once, more for each in a row', () => {
  const { c, got, score } = setup(); ride(c, 0); ride(c, 0); ride(c, 1); ride(c, 2); assert.deepEqual(got.map((e) => e[2]), [1, 2, 3]); assert.equal(score.total, 200 * 6); assert.equal(c.hits, 3); assert.equal(c.best, 3);
});
test('rolling through, going round or skipping ahead does not pay and breaks the chain', () => {
  const { c, got, score } = setup(); ride(c, 0); ride(c, 1); const had = score.total;
  for (let k = 0; k < 30; k++) c.step({ boost: 0, burst: 0, x: 0, z: 0, state: STATE.RIDE }, 0); ride(c, 2, STATE.RIDE); assert.equal(c.gates.state[2], GATE.MISSED); assert.equal(c.chain, 0); ride(c, 3, STATE.SLIDE, 2.6); assert.equal(score.total, had); assert.deepEqual(got.at(-1), ['gate_miss', 2, undefined]);
  ride(c, 4); assert.deepEqual(got.at(-1).slice(1), [200, 1]); c.step({ boost: 0, burst: 0, x: route.end.x, z: route.end.z, state: STATE.SLIDE }, route.length); assert.equal(c.hits, 3); assert.equal(c.next, c.gates.n);
});

test('a gate gives boost and a burst, a miss gives neither', () => {
  const { c } = setup(), g = c.gates, at = (i, state) => ({ boost: 0.95, burst: 0, x: g.x[i], z: g.z[i], state });
  const hit = at(0, STATE.SLIDE); c.step(hit, g.s[0] + 0.1); assert.equal(hit.boost, 1); assert.ok(hit.burst > 0);
  for (let k = 0; k < 30; k++) c.step(at(0, STATE.RIDE), 0); const miss = at(1, STATE.RIDE); c.step(miss, g.s[1] + 0.1); assert.equal(miss.boost, 0.95); assert.equal(miss.burst, 0);
});

// @sec: the real hills
/* A rider with no foresight beyond the next gate, on the published streets. Shows the gates can be linked at the speed the hills give, by one who checks it above 20 m/s (45 mph). */
const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const real = await loadWorld({ base, read }), streets = createRealWorld(real), wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), cap = (v) => Math.max(-127, Math.min(127, Math.round(v)));
function skate(R) {
  const b = createBody(streets), sc = createScore(), out = { bails: 0 }, emit = (t, a = 0, c = 0) => { sc.on(t, a, c); if (t === 'bail') out.bails++; };
  const G = createGates(R, streets, sc, emit), g = G.gates, pr = {}, a = {}, c = {}, p = {}; let s = 0, n = 0, dir = 0, since = 0, let_go = -99;
  b.place(R.start.x, R.start.z, R.start.h, 0);
  for (; n < 60 * 300 && s < R.length - 14; n++) {
    const v = b.s, k = G.next; R.project(v.x, v.z, Math.max(0, s - 25), s + 90, pr); if (pr.d < 30 && pr.s > s) s = pr.s; G.step(v, s);
    const look = 5 + v.speed * 0.7, bendAt = (d) => { R.at(s + d, c); return wrap(Math.atan2(c.tz, c.tx) - v.h); }, turn = bendAt(Math.min(35, 8 + v.speed * 1.1)), later = bendAt(Math.min(70, v.speed * 2.6)), corner = Math.abs(turn) > 0.5;
    R.at(s + look, a); let tx = a.x, tz = a.z; const dist = k < g.n ? g.s[k] - s : 99;
    if (dist < look * 1.6 && !corner) { R.at(g.s[k] + 2, p); tx = g.x[k] + p.tx * 3; tz = g.z[k] + p.tz * 3; }
    const d = wrap(Math.atan2(tz - v.z, tx - v.x) - v.h), want = v.speed > 6 && (corner || dist < v.speed * 0.9); let steer = cap(d * 200), thr = v.speed > (Math.abs(later) > 0.6 ? 11.5 : 20) ? -90 : 127, btn = 0;
    if (!dir && want && n - let_go > 12) { dir = Math.sign(corner ? turn : Math.abs(d) > 0.03 ? d : g.side[k]) || 1; since = n; }
    if (dir) { btn = BTN.SLIDE; steer = n - since < 6 ? dir * 120 : dir * cap((corner ? -20 : -64) + d * dir * (corner ? 260 : 420)); if (thr < 0 && corner) thr = 0; if (!want && n - since > 12) { dir = 0; let_go = n; btn = 0; } }
    b.step({ steer, thr, btn }, { tick: n }, emit); sc.step(b.s, n);
  }
  return { ...out, secs: n / 60, done: s >= R.length - 14, hits: G.hits, n: g.n, best: G.best };
}
test('every hill: posts stand on the street, and a scripted rider links most gates and gets down', () => {
  for (const def of real.routes) {
    const R = makeRoute(def), g = layGates(R, streets), sf = {}; assert.ok(g.n >= (def.of ? 5 : 10), `${def.id}: ${g.n} gates`);
    for (let i = 0; i < g.n; i++) for (const e of [-1, 1]) { streets.surface(g.x[i] - Math.sin(g.h[i]) * GATE_HALF * e, g.z[i] + Math.cos(g.h[i]) * GATE_HALF * e, Math.cos(g.h[i]), Math.sin(g.h[i]), sf); assert.ok(sf.onRoad, `${def.id} gate ${i}`); }
    if (def.of) continue; const r = skate(R); assert.ok(r.done, def.id); assert.ok(r.hits >= r.n * 0.75 && r.best >= 5 && r.bails <= 2, `${def.id} ${JSON.stringify(r)}`);
  }
});
test('two-way streets: gates keep to your own side, gold ones across it pay double and can be skipped without losing the chain', () => {
  const { c, got } = setup(), g = c.gates, gold = g.gold.map((v, i) => (v ? i : -1)).filter((i) => i >= 0); assert.ok(gold.length >= 2 && gold[0] === 3);
  for (let i = 0; i < g.n; i++) { const q = world.surface(g.x[i], g.z[i], Math.cos(g.h[i]), Math.sin(g.h[i]), {}); assert.equal(q.lat < -0.5, g.gold[i], `gate ${i} at ${q.lat}`); }
  for (let i = 0; i < 3; i++) ride(c, i); ride(c, 3, STATE.SLIDE, 9); assert.equal(g.state[3], GATE.MISSED); assert.equal(c.chain, 3); assert.equal(got.at(-1)[0], 'gate');
  for (let i = 4; i <= gold[1]; i++) ride(c, i); assert.deepEqual(got.at(-1), ['gate', 200 * 7 * 2, 7]);
});
test('a jump along the route pays only the gate being crossed, and a bail ends the slide', () => {
  const { c, score } = setup(), g = c.gates; c.step({ x: g.x[2], z: g.z[2], state: STATE.SLIDE }, g.s[2] + 0.1); assert.deepEqual(g.state.slice(0, 4), [2, 2, 1, 0]); assert.equal(score.total, 200);
  c.step({ x: 0, z: 0, state: STATE.SLIDE }, 0); c.step({ x: 0, z: 0, state: STATE.BAIL }, 0); ride(c, 3, STATE.RIDE); assert.equal(g.state[3], GATE.MISSED);
});
