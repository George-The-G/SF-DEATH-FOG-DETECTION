/** The new skater (spikes/active_rider/rider.js) on the game's own streets: hills, crests, houses, cars, the bay. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { rng } from '../../site/v3/game/core/rng.js';
import { createStreet } from '../../spikes/active_rider/street.js';
import { createRider, MOVE, FOOT } from '../../spikes/active_rider/rider.js';
import { createPose } from '../../spikes/active_rider/pose.js';

const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read }), city = createWorld(sf), IDLE = { steer: 0, thr: 0, btn: 0 }, PUSH = 16;
/** A street along +x whose height is f(x), with a house past wallX. Off the street beyond halfW; under water beyond that if sea. */
const street = (f, { wallX = Infinity, wallZ = Infinity, halfW = 50, sea = false } = {}) => ({
  surface(x, z, hx, hz, o) { const out = Math.abs(z) > halfW, g = (f(x + 0.05) - f(x - 0.05)) / 0.1, l = Math.sqrt(1 + g * g), k = hx < 0 ? -1 : 1; return Object.assign(o, { y: sea && out ? 0 : f(x), nx: -g / l, ny: 1 / l, nz: 0, onRoad: !out, edge: 0, s: x, lat: z * k, halfW, tx: k, tz: 0, grade: g * k, node: -1, wet: 0 }); },
  collide(x, z, r, o) { Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }); if (x > wallX - r) Object.assign(o, { x: wallX - r, nx: -1, hits: 1 }); if (z > wallZ - r) Object.assign(o, { z: wallZ - r, nz: -1, hits: 1 }); return o; }, nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0, s: x }),
});
const on = (world, x, z, h, v) => { const r = createRider(createStreet(world)); r.place(x, z, h, v); return r; }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const car = (x, z, h, speed) => ({ n: 1, id: [7], x: [x], z: [z], h: [h], speed: [speed], halfL: [2.3], halfW: [0.95] });

test('he gets down all six runs, about as fast as the old skater, without falling when he only steers', () => {
  for (const r0 of sf.routes) {
    const route = makeRoute(r0), p = {}, q = {}, tops = [];
    for (const old of [true, false]) {
      route.at(2, p); const h = Math.atan2(p.tz, p.tx), b = old ? createBody(city, 'skater') : createRider(createStreet(city)), s = b.s; b.place(p.x, p.z, h, 4); let at = 2, top = 0, fell = 0, t = 0;
      for (; t < 60 * 420 && at < route.length - 6; t++) {
        for (let k = 0; k < 6; k++) { route.at(Math.min(route.length, at + 1), q); route.at(at, p); if ((q.x - s.x) ** 2 + (q.z - s.z) ** 2 < (p.x - s.x) ** 2 + (p.z - s.z) ** 2) at++; else break; }
        route.at(Math.min(route.length, at + 5 + s.speed * 0.8), q); const push = s.speed < 5 && t % 70 < 20, i = { steer: Math.round(Math.max(-1, Math.min(1, wrap(Math.atan2(q.z - s.z, q.x - s.x) - s.h) * 2.2)) * 110), thr: push ? 70 : 0, btn: push ? PUSH : 0 };
        if (old) b.step(i, { cars: null }, () => {}); else b.step(i, (o) => { if (!o.name && o.tried !== 'hit a wall') fell++; }); top = Math.max(top, s.speed);
      }
      assert.ok(at >= route.length - 6, `stuck at ${at} of ${route.length} m`); assert.equal(fell, 0); tops.push(top);
    }
    assert.ok(Math.abs(tops[0] - tops[1]) < 1, `top speeds ${tops}`);
  }
});

test('any thumb, anywhere in the city: numbers stay sane and he is never inside a house', () => {
  const r = rng(5, 1, 0), g = city.graph; for (let n = 0; n < 60; n++) {
    const e = r.int(g.nEdges), p = city.along(e, g.edgeLen[e] * 0.4, 0, {}), b = on(city, p.x, p.z, Math.atan2(p.tz, p.tx), 5 + r.f() * 14), s = b.s; let i = IDLE;
    for (let t = 0; t < 600; t++) { if (t % 12 === 0) i = { steer: r.int(255) - 127, thr: r.int(255) - 127, btn: (r.f() < 0.3 ? 4 : 0) | (r.f() < 0.15 ? 1 : 0) | (r.f() < 0.15 ? 2 : 0) | (r.f() < 0.2 ? 16 : 0) }; b.step(i); assert.ok([...b.save()[0], ...b.save()[1]].every(Number.isFinite) && s.speed < 40 && b.m.A < 4.5, `street ${e}, tick ${t}`); assert.equal(city.collide(s.x, s.z, 0.3, {}).hits, 0); }
  }
});

test('a crest throws him as high as it throws the old skater, faster is higher, and he rolls on with nothing said about an ollie', () => {
  const crest = street((x) => 100 - 0.28 * Math.max(0, x - 20) + 0.28 * Math.max(0, x - 60)), high = (v, old) => { const b = old ? createBody(crest, 'skater') : on(crest, 0, 0, 0, v), said = []; if (old) b.place(0, 0, 0, v); let h = 0; for (let t = 0; t < 300; t++) { if (old) b.step(IDLE, { cars: null }); else b.step(IDLE, (o) => said.push(o.name)); h = Math.max(h, old ? b.s.air : b.m.move === MOVE.AIR ? b.m.A : 0); } if (!old) { assert.equal(b.m.move, MOVE.RIDE); assert.ok(said.every((n) => n === 'Air'), `${said}`); } return h; };
  const a = high(9), b = high(15); assert.ok(b > a + 0.1 && b > 0.3, `${a} ${b}`); assert.ok(Math.abs(b - high(15, true)) < 0.15); assert.equal(high(3), 0);
});

test('an ollie is as high above a steep street as above a flat one', () => {
  const f = (t) => ({ steer: 0, thr: t < 40 ? 90 : t === 41 ? 110 : 0, btn: t === 40 ? 1 : 0 }), high = (g) => { const b = on(street((x) => 100 - g * x), 0, 0, 0, 8); let h = 0; for (let t = 0; t < 120; t++) { b.step(f(t)); h = Math.max(h, b.m.b); } assert.equal(b.m.move, MOVE.RIDE); return h; };
  assert.ok(Math.abs(high(0) - high(0.2)) < 0.12, `${high(0)} ${high(0.2)}`);
});

test('a house: brushed he goes along it, slowly he stops and can turn and push away, fast he comes off and gets up again', () => {
  const flat = street(() => 10, { wallX: 12 }); let b = on(street(() => 10, { wallZ: 4 }), 0, 0, 0.45, 9); const said = [], hear = (o) => said.push(o.tried); let near = 0; for (let t = 0; t < 300; t++) { b.step({ steer: t < 60 ? 40 : 0, thr: 0, btn: 0 }, hear); near = Math.max(near, b.s.z); } assert.deepEqual(said, []); assert.ok(near > 3.6 && b.s.x > 15 && Math.abs(b.s.slide) < 0.1, `${near} ${b.s.x} ${b.s.slide}`);
  b = on(flat, 8, 0, 0, 3); for (let t = 0; t < 120; t++) b.step(IDLE, hear); assert.deepEqual(said, []); assert.equal(b.m.foot, FOOT.REST); for (let t = 0; t < 400; t++) b.step({ steer: t < 60 ? 127 : 0, thr: 60, btn: t > 60 && t % 60 < 12 ? PUSH : 0 }, hear); assert.ok(b.s.speed > 2);
  b = on(flat, 0, 0, 0, 10); for (let t = 0; t < 700; t++) { b.step(IDLE, hear); assert.ok(b.s.x <= 11.66); } assert.deepEqual(said, ['hit a wall']); assert.equal(b.m.move, MOVE.RIDE);
});

test('a car: a nudge pushes him, a hit takes him off, and then cars leave him alone until he is up and clear', () => {
  const flat = street(() => 10), said = []; let b = on(flat, 0, 0, 0, 5); b.step(IDLE, (o) => said.push(o.tried), car(2.5, 0, 0, 3)); assert.deepEqual(said, []); assert.ok(b.s.speed < 5);
  b = on(flat, 0, 0, 0, 5); let hits = 0, clear = 0; for (let t = 0; t < 500; t++) { b.step(IDLE, (o) => { if (!o.name) hits++; }, car(b.s.x + 1.5, 0, Math.PI, 9)); if (b.m.move === MOVE.RIDE && b.m.safe) clear++; } assert.equal(hits, 1); assert.ok(clear > 100);
});

test('in the bay he is put back on the street, and the reset button does the same', () => {
  const pier = street(() => 5, { halfW: 5, sea: true }); let b = on(pier, 0, 0, Math.PI / 2, 9); for (let t = 0; t < 200; t++) b.step({ steer: 127, thr: 0, btn: 0 }); assert.ok(Math.abs(b.s.z) < 6); b = on(pier, 0, 3, 0, 5); b.step({ steer: 0, thr: 0, btn: 32 }); assert.equal(b.s.speed, 0); assert.equal(b.s.z, 0);
});

test('the body that is drawn stays whole over crests and into walls', () => {
  const crest = street((x) => 100 - 0.28 * Math.max(0, x - 20), { wallX: 60 }), b = on(crest, 0, 0, 0, 13), pose = createPose(), m = { j: new Float32Array(51) }, p = {}; let was = null; for (let t = 0; t < 700; t++) { b.step(IDLE); b.show(p); pose(m, p, 1 / 60, p.slide || 0); assert.ok(m.j.every(Number.isFinite)); if (was) for (let i = 0; i < 51; i += 3) assert.ok(Math.hypot(m.j[i] - was[i], m.j[i + 1] - was[i + 1], m.j[i + 2] - was[i + 2]) < 0.25, `tick ${t}, joint ${i / 3}`); was = Float32Array.from(m.j); }
});

test('saved in the middle of a drop he goes on the same', () => {
  const crest = street((x) => 100 - 0.28 * Math.max(0, x - 20)), a = on(crest, 0, 0, 0, 14); let b = null; for (let t = 0; t < 300; t++) { a.step({ steer: t > 150 ? 60 : 0, thr: 0, btn: 0 }); if (b) b.step({ steer: t > 150 ? 60 : 0, thr: 0, btn: 0 }); else if (a.m.move === MOVE.AIR && a.m.fly > 5) { b = createRider(createStreet(crest)); b.load(a.save()); } } assert.ok(b); assert.equal(a.hash(), b.hash());
});
