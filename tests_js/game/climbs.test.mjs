/* Flat and uphill stretches are found from the ground, the rider is warned in time, and speed from the hill carries over a short climb. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { layClimbs, climbCue, MARKS } from '../../site/v3/game/modes/climbs.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createBody } from '../../site/v3/game/sim/rider.js';

const base = new URL('../../site/v3/', import.meta.url).href;
const data = await loadWorld({ base, read: async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } });
const world = createWorld(data), routes = data.routes.map(makeRoute), get = (id) => routes.find((r) => r.id === id);
const slope = (f) => ({ surface: (x, z, hx, hz, o) => Object.assign(o, { y: f(x) }) }), line = { length: 600, at: (d, o) => Object.assign(o, { x: d, z: 0, tx: 1, tz: 0 }) };

test('a steady hill has no stretches, a rise and a long flat do, a short dip does not', () => {
  assert.equal(layClimbs(line, slope((x) => 100 - 0.08 * x)).n, 0);
  const c = layClimbs(line, slope((x) => (x < 200 ? 100 - 0.1 * x : x < 250 ? 80 + 0.08 * (x - 200) : x < 400 ? 84 - 0.1 * (x - 250) : 69)));
  assert.deepEqual(c.up, [true, false]); assert.ok(Math.abs(c.s[0] - 200) <= 10 && Math.abs(c.e[0] - 250) <= 10 && Math.abs(c.rise[0] - 4) < 0.5, JSON.stringify(c));
  assert.equal(c.marks.length, 2 * MARKS.length); assert.ok(c.marks.every((m) => m.h === 0));
  assert.equal(layClimbs(line, slope((x) => 100 - 0.08 * x + (x > 300 && x < 315 ? 0.09 * (x - 300) : x >= 315 ? 1.35 : 0))).n, 0);
});
test('the cue comes at least 3 seconds ahead, asks for boost only when slow with some left, and clears after the stretch', () => {
  const c = { n: 1, s: [300], e: [360], up: [true] }, b = (speed, boost = 0) => ({ speed, boost });
  assert.equal(climbCue(c, 100, b(20)), ''); assert.match(climbCue(c, 235, b(20)), /Uphill ahead/); assert.match(climbCue({ ...c, up: [false] }, 260, b(5)), /Flat ahead/);
  assert.equal(climbCue(c, 310, b(15, 1)), ''); assert.match(climbCue(c, 320, b(8, 1)), /boost/); assert.match(climbCue(c, 320, b(3)), /Push/); assert.equal(climbCue(c, 361, b(3)), '');
});
test('real hills: the climbs of 14th and 12th Ave are found, and 9th Ave falls all the way', () => {
  assert.equal(layClimbs(get('ggh-yellow'), world).up.filter(Boolean).length, 3); assert.equal(layClimbs(get('ggh-red'), world).n, 0);
  const c = layClimbs(get('ggh-orange'), world); assert.equal(c.up.filter(Boolean).length, 3); assert.deepEqual(layClimbs(get('ggh-orange'), world), c); assert.ok(c.e[1] - c.s[1] <= 70 && c.rise[1] > 4);
});
test('12th Ave: good speed from the hill before rolls over the short climb without a push', () => {
  const r = get('ggh-orange'), c = layClimbs(r, world), a = r.at(c.s[1] - 5, {}), b = createBody(world, 'skater'), p = {}, q = {}; b.place(a.x, a.z, Math.atan2(a.tz, a.tx), 18);
  let pushes = 0, min = 99, s = 0;
  for (let i = 0; i < 1800 && s < c.e[1] + 10; i++) {
    r.project(b.s.x, b.s.z, 0, r.length, p); s = p.s; r.at(s + 6 + b.s.speed * 0.5, q); const w = Math.atan2(q.z - b.s.z, q.x - b.s.x) - b.s.h, d = w - 2 * Math.PI * Math.round(w / 2 / Math.PI);
    b.step({ steer: Math.round(Math.max(-1, Math.min(1, d * 2.5)) * 127), thr: 0, btn: 0 }, { tick: i, wetMinute: 0, cars: { n: 0 } }, (t) => { if (t === 'push') pushes++; }); min = Math.min(min, b.s.speed);
  }
  assert.ok(s >= c.e[1] + 10, `stopped at ${s}`); assert.equal(pushes, 0); assert.ok(min > 2, `${min}`);
});
