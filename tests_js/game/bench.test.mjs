import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { back, brief, createPath, LEGS, PARTS, PICTURES, settle, sizesOf, spread, sum, there } from '../../site/v3/play/bench.js';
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
test('the copied text is short and has every weather, part and cost', () => {
  const part = sum([{ ms: 16.7, cpu: 5, gpu: null, calls: 400, triangles: 1e6, clouds: 1 }]), long = (id) => ({ id, name: id, all: part, parts: Object.fromEntries(PARTS.map(([p]) => [p, part])), sizes: { all: { '819x1772': 400, '731x1582': 800 } }, hiddenBeyond: [2600], newDuringFlight: { geometries: 10, textures: 0 }, slowest: [{ picture: 7, ms: 50 }] });
  const costs = LEGS.flatMap((l) => ['above', 'roofs', 'street', 'sky'].flatMap((spot) => ['nothing', 'clouds', 'buildings', 'half the pixels'].map((without) => ({ weather: l.id, spot, without, ms: 12.34, swing: 1 }))));
  const R = { bench: 1, made: '2026-12-25T03:00Z', app: null, channel: 'beta', clouds: 'column', city: 'laser', device: { browser: 'Safari 26', system: 'iOS', gpu: 'Apple GPU', cores: 6, window: [390, 844], pixelRatio: 3, screenHz: 60 }, quality: {}, flight: { picturesPerWeather: 1200 }, loadedAfterMs: 9000, interrupted: 0, costs, legs: LEGS.map((l) => long(l.id)) };
  const t = brief(R); assert.ok(t.length < 4000, String(t.length)); assert.doesNotMatch(t, /undefined|NaN/); for (const l of LEGS) assert.match(t, new RegExp(`^${l.id}: above 12.3/12.3/12.3/12.3~1,`, 'm')); assert.equal(t.match(/^ street: 59.9/gm).length, 4);
  const old = { ...R, legs: R.legs.map((l) => ({ ...l, sizes: undefined, renderSizes: ['880x1592'] })), costs: costs.map((c) => ({ ...c, swing: undefined })) }; for (const x of [{ ...R, costs: [] }, old]) assert.doesNotMatch(brief(x), /undefined|NaN/); // a run kept from the version before too
});
test('sizes and rounds', () => {
  assert.deepEqual(sizesOf([{ size: 'a', part: 'sky' }, { size: 'a', part: 'roofs' }, { size: 'b', part: 'sky' }]), { all: { a: 2, b: 1 }, sky: { a: 1, b: 1 }, roofs: { a: 1 } });
  assert.deepEqual(settle([10, 30, 12, 14]), { ms: 13, swing: 20 }); assert.deepEqual(settle([7]), { ms: 7, swing: 0 });
});
