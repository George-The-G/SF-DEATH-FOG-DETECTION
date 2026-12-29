import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allRuns, binsOf, brief, pageOf, partOf, slowest, stopsOf } from '../../site/v3/play/bench_ride.js';
import { createRidePath, RIDE } from '../../site/v3/play/bench_path.js';
import { forecast } from '../../site/v3/clouds/madeup.js';
import { check, gains, fit, price, samplesOf } from '../../tools/play/ride_bench.mjs';

const V3 = new URL('../../site/v3/', import.meta.url), json = (p) => JSON.parse(readFileSync(new URL(p, V3)));
const line = (len, turn = 0) => ({ length: len, at(m, o) { if (!turn || m < 400) { o.x = m; o.z = 0; } else { const a = (m - 400) / turn; o.x = 400 + Math.sin(a) * turn; o.z = (1 - Math.cos(a)) * turn; } return o; } });

test('the skater gets down every road, without a jump, slower in a bend, the same way every time', () => {
  const r = line(700, 25), hill = (x) => 100 - x * .12, make = () => createRidePath(r, hill), a = make(), b = make(); let was = null, straight = 0, bend = 99;
  for (let t = 0; t <= a.seconds; t += 1 / 60) {
    const q = { ...a.at(t) }; assert.deepEqual(q, { ...b.at(t) }); assert.ok(q.speed >= RIDE.least - 1e-9 && q.speed <= RIDE.most); if (was) { const d = Math.hypot(q.x - was.x, q.z - was.z); assert.ok(d < RIDE.most / 60 + .05, `jumps ${d} at ${t}`); }
    if (q.m > 200 && q.m < 380) straight = Math.max(straight, q.speed); if (q.m > 430 && q.m < 460) { bend = Math.min(bend, q.speed); assert.ok(q.bend > 0, 'to the right'); } was = q;
  }
  assert.ok(straight > 13 && bend ** 2 / 25 < RIDE.grip * 1.15, `${straight} ${bend}`); assert.ok(Math.abs(a.at(a.time(333)).m - 333) < .5); assert.ok(createRidePath(line(300), () => 0).seconds < 300 / RIDE.least + 1); // flat: he still arrives
});
test('every run has a page, and a level of the catalogue is in without being named here', async () => {
  const all = await allRuns(async (u) => json(u)); assert.ok(all.some((e) => e.city === 'potrero')); for (const t of json('game/tracks/catalog.json').tracks) assert.ok(all.some((e) => e.track === t.id && e.route), t.id);
  assert.match(pageOf({ track: 'a', route: 'b' }), /^game\.html\?track=a&route=b&.*beta=1&bench=ride$/); assert.match(pageOf({ city: 'x,y' }, true), /^index\.html\?runs=x%2Cy&beta=1&bench=ride&full=1$/);
  for (const e of all) assert.doesNotMatch(pageOf(e), /friends|online|undefined/); // nobody else may be in the picture
});
test('a thing belongs to the nearest part that is known', () => {
  const o = (name, parent = null) => ({ name, parent }), city = o('city'), roads = o('roads');
  assert.equal(partOf(o('', o('brush', roads))), 'plants'); assert.equal(partOf(o('', roads)), 'road'); assert.equal(partOf(o('terrain-far', city)), 'ground'); assert.equal(partOf(o('buildings', city)), 'buildings'); assert.equal(partOf(o('dress-trees', city)), 'plants'); assert.equal(partOf(o('dress-wires', city)), 'road'); assert.equal(partOf(o('wind')), '');
});
test('stops and stretches', () => {
  assert.equal(stopsOf(931).length, 6); assert.equal(stopsOf(10187).length, 24); assert.ok(stopsOf(5000).every((m, i, a) => m > 0 && m < 5000 && (!i || m > a[i - 1])));
  const row = (m, ms) => ({ m, ms, cpu: 1, gpu: null, calls: 5, triangles: 9, clouds: 0 }), b = binsOf([row(5, 10), row(95, 30), row(105, 20)]); assert.equal(b.length, 2); assert.equal(b[0].fps, 50); assert.equal(b[0].worst, 30); assert.equal(b[1].from, 100);
});
const stop = (m, tri, calls, w) => { const at = (t, c, px, cl) => price(w, [1, t / 1e6, c / 100, px, cl ? px : 0]); return { m, ms: at(tri, calls, .5, 1), swing: .1, cpu: 3, game: 1, calls, triangles: tri, size: '500x1000', without: { plants: { ms: at(tri * .4, calls * .5, .5, 1), calls: calls * .5, triangles: tri * .4 }, clouds: { ms: at(tri, calls, .5, 0), calls, triangles: tri }, 'half the pixels': { ms: at(tri, calls, .25, 1), calls, triangles: tri } } }; };
const RUNS = (w) => [3, 5, 8].map((k, i) => ({ id: `r${i}`, name: `Run ${i}`, metres: 1000, seconds: 80, load: { readyMs: 900, network: { MB: 3, fromCache: 0, files: 9 } }, memory: { shapesMB: 1, picturesMB: 1 }, stops: [1, 2, 3, 4].map((n) => stop(n * 200, 2e5 * k + 1e5 * n, 40 * k + 30 * ((n * 7) % 5), w)) }));
test('the estimate finds the prices a device has, and never a negative one', () => {
  const w = [2, 6, 1.5, 4, 3], runs = RUNS(w), got = fit(runs.flatMap(samplesOf)); got.forEach((v, i) => assert.ok(Math.abs(v - w[i]) < .05, `${i}: ${v}`)); const c = check(runs); assert.ok(c.off < .01 && c.plain > .1); const g = gains(runs); assert.ok(g.length && g.every((e) => Math.abs(e.measured - e.estimated) < .1));
  assert.ok(fit([{ x: [1, 1, 0, 0, 0], ms: 5 }, { x: [1, 2, 0, 0, 0], ms: 3 }]).every((v) => v >= 0)); assert.equal(check(runs.slice(0, 1)), null);
});
test('the slowest place names what costs most there; the copied text has every run', () => {
  const runs = RUNS([2, 6, 1.5, 4, 1]), s = slowest(runs[2], 1)[0]; assert.equal(s.ms, Math.max(...runs[2].stops.map((q) => q.ms))); assert.equal(s.most, 'plants');
  const R = { bench: 1, way: 'quick', made: '2026-12-29T01:00Z', app: null, device: { browser: 'Safari 27', system: 'iOS', gpu: 'Apple GPU', window: [390, 844], pixelRatio: 3, webgpu: 'yes' }, interrupted: 0, lost: [{ name: 'X', why: 'gone' }], runs }, t = brief(R); assert.doesNotMatch(t, /undefined|NaN/); for (const r of runs) assert.ok(t.includes(r.name)); assert.match(t, /not measured: X: gone/);
});
test('the made-up weather answers as the service does', async () => {
  const get = forecast('fair', undefined, Date.UTC(2026, 9, 1, 22)), many = await (await get('https://a.b/?latitude=1,2')).json(), one = await (await get('https://a.b/?latitude=1')).json(); assert.equal(many.length, 25); assert.equal(one.hourly.time.length, many[0].hourly.time.length); assert.ok(one.hourly.geopotential_height_900hPa.length);
});
