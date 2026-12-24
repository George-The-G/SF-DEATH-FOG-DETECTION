import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { back, createPath, LEGS, PARTS, PICTURES, spread, sum, there } from '../../site/v3/play/bench.js';
import { parseSky } from '../../site/v3/skydeck.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

const V3 = new URL('../../site/v3/', import.meta.url), json = (p) => JSON.parse(readFileSync(new URL(p, V3)));
const def = json('game/data/routes.json').routes.find((r) => r.id === 'potrero'), ground = (x, z) => 60 + 40 * Math.sin(x / 300) + 20 * Math.cos(z / 200);

test('the flight has no jump, stays above the ground, and is the same every time', () => {
  const r = makeRoute(def), make = () => createPath({ at: r.at, len: r.length, ground, roof: () => -Infinity }), a = make(), b = make(); let was = null, look = null;
  for (let i = 0; i <= PICTURES; i++) {
    const p = a(i / PICTURES), q = b(i / PICTURES), L = Math.hypot(p.lx - p.x, p.ly - p.y, p.lz - p.z), d = [(p.lx - p.x) / L, (p.ly - p.y) / L, (p.lz - p.z) / L]; assert.deepEqual(p, q);
    assert.ok(p.y > ground(p.x, p.z) + 5, `low at ${i}`); assert.equal(p.crew.length, 12); for (const o of p.crew) assert.ok(Number.isFinite(o.x + o.z + o.h + o.speed));
    if (was) { assert.ok(Math.hypot(p.x - was[0], p.y - was[1], p.z - was[2]) < 25, `jumps at ${i}`); assert.ok(d[0] * look[0] + d[1] * look[1] + d[2] * look[2] > Math.cos(.06), `turns at ${i}`); }
    was = [p.x, p.y, p.z]; look = d;
  }
});
test('the parts cover the flight', () => { let at = 0; for (const [, a, b] of PARTS) { assert.equal(a, at); at = b; } assert.equal(at, 1); });
test('every hour of the flight has its recorded weather', () => {
  const idx = json('play/weather/index.json'), sky = json('play/weather/sky/index.json'), there = (f) => existsSync(new URL('play/weather/' + f, V3));
  assert.ok(parseSky(sky)); assert.equal(readFileSync(new URL('play/weather/day.u8', V3)).length, idx.n_frames * (idx.ribbons_n + idx.ribbons_city_n));
  for (const f of [...idx.fog_files, ...idx.fog3d.files, ...sky.frames.map((s) => 'sky/' + s.file)]) assert.ok(there(f), f); for (const l of LEGS) assert.ok(l.hour + 1 < idx.n_frames);
});
test('numbers', () => {
  assert.equal(spread([null]), null); assert.deepEqual(spread([4, 1, 2, 3]), { mean: 2.5, median: 3, p95: 4, p99: 4, worst: 4 });
  const s = sum([{ ms: 10, cpu: 1, gpu: null, calls: 5, triangles: 9, clouds: 1 }, { ms: 30, cpu: 3, gpu: null, calls: 7, triangles: 5, clouds: 0 }, { ms: null, cpu: 1, gpu: null, calls: 5, triangles: 9, clouds: 1 }]);
  assert.equal(s.fps, 50); assert.equal(s.over20ms, 1); assert.equal(s.gpu, null); assert.equal(s.cloudsDrawn, 2);
});
test('after the benchmark the page is the one it was started from', () => {
  for (const q of ['', 'beta=1', 'beta=1&oldclouds=1&route=22', 'night=2026-07-01&live=0', 'beta=1&play=clouds&a=column&b=film']) {
    const p = there('?' + q, { clouds: 'film', city: 'laser' }), at = new URLSearchParams(p); assert.equal(at.get('bench'), '1'); assert.equal(at.get('clouds'), 'film');
    for (const k of ['play', 'route', 'night', 'live', 'oldclouds']) assert.equal(at.get(k), null, k); assert.equal(back('?' + p), q);
  }
  assert.equal(back('?beta=1&bench=1'), 'beta=1');
});
