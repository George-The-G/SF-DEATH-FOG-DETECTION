import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allRuns, binsOf, brief, compared, costs, guard, inPlay, pageOf, partOf, quit, readQueue, slowest, stopsOf, unsteady, waysOf, sortParts, IN_VIEW, IN_SIGHT } from '../../site/v3/play/bench_ride.js';
import { createRidePath, RIDE } from '../../site/v3/play/bench_path.js';
import { forecast } from '../../site/v3/clouds/madeup.js';
import { check, gains, fit, price, samplesOf, sizesApart, valid } from '../../tools/play/ride_bench.mjs';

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
  assert.match(pageOf({ track: 'a', route: 'b' }), /^game\.html\?track=a&route=b&.*beta=1&bench=ride&feat=-outlook$/); assert.match(pageOf({ city: 'x,y' }, true), /^index\.html\?runs=x%2Cy&beta=1&bench=ride&feat=-outlook&full=1$/);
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
  const R = { bench: 1, way: 'quick', made: '2026-12-29T01:00Z', app: null, device: { browser: 'Safari 27', system: 'iOS', gpu: 'Apple GPU', window: [390, 844], pixelRatio: 3, webgpu: 'yes' }, interrupted: 0, lost: [{ name: 'X', why: 'gone' }], runs }, t = brief(R); assert.doesNotMatch(t, /undefined|NaN/); for (const r of runs) assert.ok(t.includes(r.name)); assert.match(t, /not measured: X: gone/); assert.doesNotMatch(t, /screen not kept on/); assert.match(brief({ ...R, screenKeptOn: false }), /screen not kept on/);
});
test('the made-up weather answers as the service does', async () => {
  const get = forecast('fair', undefined, Date.UTC(2026, 9, 1, 22)), many = await (await get('https://a.b/?latitude=1,2')).json(), one = await (await get('https://a.b/?latitude=1')).json(); assert.equal(many.length, 25); assert.equal(one.hourly.time.length, many[0].hourly.time.length); assert.ok(one.hourly.geopotential_height_900hPa.length);
});

test('nothing the game keeps changes while the benchmark has the page, and its results do get through', () => {
  class Store { #m = new Map(); getItem(k) { return this.#m.get(k) ?? null; } setItem(k, v) { this.#m.set(k, String(v)); } removeItem(k) { this.#m.delete(k); } }
  const local = new Store(), session = new Store(); local.setItem('deathfog.me', 'his'); local.setItem('deathfog.hilltop', '{"company":"rider"}'); guard(local); assert.equal(local.getItem('deathfog.hilltop'), null, 'his crowd and company stay out of the picture'); assert.equal(local.getItem('deathfog.me'), 'his');
  local.setItem('deathfog.me', 'moved'); local.setItem('deathfog.hintsOffered', '1'); local.removeItem('deathfog.me'); local.setItem('deathfog.benchride.last', 'R'); session.setItem('q', '1'); session.removeItem('q');
  assert.deepEqual(['deathfog.me', 'deathfog.hintsOffered', 'deathfog.benchride.last'].map((k) => local.getItem(k)), ['his', null, 'R']); assert.equal(session.getItem('q'), null);
});
test('a ride that the game paused goes on by itself; Stop ends the measurement at the next picture', async () => {
  let resumed = 0; const app = { phase: 'pause', resume() { resumed++; this.phase = 'play'; } }, host = { app, next: async () => 7 };
  assert.equal(await inPlay(host), 7); assert.equal(await inPlay(host), 7); assert.equal(resumed, 1); await assert.rejects(inPlay(host, { stopped: () => true }), /stopped/);
});
test('Stop with nothing finished empties the queue and goes back', async (t) => {
  const m = new Map([['deathfog.benchride', JSON.stringify({ full: false, back: 'there', pages: [1, 2], at: 0, runs: [], lost: [], interrupted: 0 })]]);
  globalThis.sessionStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; t.after(() => { delete globalThis.sessionStorage; });
  let to = ''; await quit([], [], 0, (u) => { to = u; }); assert.equal(to, 'there'); assert.equal(readQueue(), null);
});
test('down on the street the city hides everything else on the page, but not the benchmark: its bar with Stop, and its results', () => {
  const rules = readFileSync(new URL('city/city.css', V3), 'utf8').match(/body\.cl-(on-street|going) > :not\([^,{]*/g); assert.equal(rules?.length, 2); for (const r of rules) assert.ok(r.includes(':not(.bench)'), r);
});
test('files that cannot be used say why; sizes are held against each other run by run', () => {
  const run = (id, size, ms) => ({ id, name: id, stops: [{ size, ms, swing: 1, without: {} }] }), file = (...runs) => JSON.stringify({ runs });
  for (const [text, why] of [['', /empty/], ['x', /not a results file/], ['{}', /not a file of the ride/], ['{"legs":[],"runs":null}', /flyover/], ['{"runs":[]}', /no measured run/], [file(run('a', '1x1', null)), /holds counts/]]) assert.throws(() => valid(text, 'f', true), why);
  assert.equal(valid(file(run('a', '1x1', null)), 'f').runs.length, 1);
  const A = { runs: [run('city', '344x745', 5), run('level', '487x1055', 5)] }; assert.deepEqual(sizesApart({ runs: [A.runs[1]] }, A), []); assert.deepEqual(sizesApart({ runs: [run('level', '344x745', 5)] }, A).map((d) => d.name), ['level']);
  assert.equal(unsteady({ stops: [{ ms: 8, swing: 3 }, { ms: 8, swing: 1 }, { ms: null, swing: 9 }] }), 1);
});
test('today, WebGPU and its fallback take turns, there and back, at one place; the comparison takes the middle of each', () => {
  const list = waysOf(new URLSearchParams('ways=1')); assert.deepEqual(list.map((e) => e.gpu), ['', '1', 'webgl', 'webgl', '1', '']); const u = list.map((e) => new URLSearchParams(pageOf(e).split('?')[1])); assert.equal(u[0].get('gpu'), '0'); assert.equal(u[1].get('gpu'), '1'); for (const q of u) { assert.equal(q.get('bare'), '1'); assert.equal(q.get('at'), '1647'); assert.equal(q.get('runs'), 'ggh-yellow'); assert.equal(q.get('ways'), null); }
  assert.equal(new URLSearchParams(pageOf({ city: 'a' }).split('?')[1]).get('bare'), null);
  const run = (way, ms, row) => ({ way, stops: [{ ms, inRow: { ms: row }, cpu: 1 }] }); assert.deepEqual(compared([run('today', 10, 8), run('webgpu', 7, 5), run('webgpu', 8, 6), run('today', 12, 9)]).map((w) => [w.way, w.ms, w.inRow]), [['today', 11, 8.5], ['webgpu', 7.5, 5.5]]); assert.deepEqual(compared([{ stops: [{ ms: 3 }] }]), []);
});
test('where the time goes: WebGPU first, then today, one thing changed at a time, side by side', () => {
  const list = waysOf(new URLSearchParams('ways=cost')); assert.deepEqual(list.map((e) => e.gpu), ['1', '']); const u = new URLSearchParams(pageOf(list[0]).split('?')[1]); assert.equal(u.get('cost'), '1'); assert.equal(u.get('bare'), null, 'the clouds are drawn'); assert.equal(u.get('hour'), '2.5'); assert.equal(waysOf(new URLSearchParams('ways=cost&track=a&route=b'))[0].hour, undefined);
  const run = (way, ms, without) => ({ way, cost: true, stops: [{ ms, swing: .4, cpu: 3, chip: null, without }] }), runs = [run('webgpu', 5, { 'a dot': { ms: 3, cpu: 3 }, buildings: { ms: 2, cpu: 2 }, clouds: { ms: 4, cpu: 3, clouds: 0 }, 'samples stored': { ms: 6, cpu: 3 } }), run('today', 5.2, { 'a dot': { ms: 3.1, cpu: 3 }, buildings: { ms: 2.2, cpu: 2 } })];
  assert.deepEqual(costs(runs).map((l) => [l.what, l.webgpu?.ms, l.today?.ms]), [['as it is', 5, 5.2], ['a dot', 3, 3.1], ['without buildings', 2, 2.2], ['without clouds', 4, undefined], ['samples stored', 6, undefined]]); assert.deepEqual(compared(runs), []); assert.deepEqual(costs([{ way: 'today', stops: [{ ms: 1 }] }]), []);
});
test('old corners against new: both renderers, there and back, and the table keeps the four apart', () => {
  const list = waysOf(new URLSearchParams('ways=corners')).map((e) => new URLSearchParams(pageOf(e).split('?')[1])); assert.deepEqual(list.map((u) => `${u.get('gpu')}${u.get('corners') || ''}`), ['1', '1old', '0', '0old', '0old', '0', '1old', '1']); assert.ok(list.every((u) => u.get('bare') === '1'));
  const run = (way, ms) => ({ way, stops: [{ ms, inRow: { ms }, cpu: 1 }] }); assert.deepEqual(compared([run('webgpu', 3), run('webgpu-old', 5), run('today', 4), run('today-old', 6)]).map((w) => w.name), ['Today', 'Today, old corners', 'WebGPU', 'WebGPU, old corners']);
});
test('the test of unseen building parts: two pages without clouds, one row for each step', () => {
  const list = waysOf(new URLSearchParams('ways=parts')).map((e) => new URLSearchParams(pageOf(e).split('?')[1])); assert.deepEqual(list.map((u) => [u.get('gpu'), u.get('cost'), u.get('parts'), u.get('bare')]), [['1', '1', '1', '1'], ['0', '1', '1', '1']]);
  const run = (way) => ({ way, cost: true, stops: [{ ms: 4, without: { [IN_VIEW]: { ms: 3 }, [IN_SIGHT]: { ms: 2 }, buildings: { ms: 1 } } }] }); assert.deepEqual(costs([run('webgpu'), run('today')]).map((l) => [l.what, l.webgpu.ms, l.today.ms]), [['as it is', 4, 4], [IN_VIEW, 3, 3], [IN_SIGHT, 2, 2], ['without buildings', 1, 1]]);
});
test('the test of the moving fog: one page with WebGPU and the fog on; every other test leaves it out', () => {
  const pages = (w) => waysOf(new URLSearchParams(`ways=${w}`)).map((e) => new URLSearchParams(pageOf(e).split('?')[1])); assert.deepEqual(pages('air').map((u) => [u.get('gpu'), u.get('air'), u.get('cost'), u.get('bare')]), [['1', '1', '1', '1']]);
  for (const w of ['1', 'cost', 'parts', 'corners']) for (const u of pages(w)) assert.equal(u.get('air'), u.get('gpu') !== '0' ? '0' : null);
});
test('the test of the fog on the hills: a sea of fog on Old San Marcos Road, both renderers; no other test turns it on', () => {
  const pages = (w) => waysOf(new URLSearchParams(`ways=${w}`)).map((e) => new URLSearchParams(pageOf(e).split('?')[1])); assert.deepEqual(pages('hills').map((u) => [u.get('gpu'), u.get('track'), u.get('clouds'), u.get('hills'), u.get('cost'), u.get('bare')]), [['1', 'old-san-marcos', 'column-hills', '1', '1', null], ['0', 'old-san-marcos', 'column-hills', '1', '1', null]]);
  for (const w of ['1', 'cost', 'parts', 'corners', 'air']) for (const u of pages(w)) assert.equal(u.get('clouds') || u.get('hills'), null);
});
let T3 = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) try { T3 = await import(p); break; } catch { /* not installed */ }
test('building parts are sorted: in the picture, too small, outside; every part keeps its own numbers', { skip: !T3 && 'three is not installed (set THREE_PATH)' }, () => {
  const cam = new T3.PerspectiveCamera(60, .5, .3, 12000), scene = new T3.Scene(), g = new T3.BufferGeometry(), at = [[0, 0, 5300], [0, 0, -4000], [0, 0, 4900], [900, 0, 4900], [5, 0, 4800]], m = new T3.InstancedMesh(g, new T3.MeshBasicMaterial(), 5), M = new T3.Matrix4();
  g.setAttribute('aHome', new T3.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4]), 1)); at.forEach((p, i) => { m.setMatrixAt(i, M.makeScale(8, 8, 8).setPosition(...p)); m.setColorAt(i, new T3.Color(i, 0, 0)); }); m.name = 'buildings'; scene.add(m); m.position.z = -5000; /* sorted before the first picture: nobody has worked out where it stands */
  const S = sortParts(scene, cam, 1000, 8), z = (i) => m.instanceMatrix.array[i * 16 + 14]; assert.deepEqual(S.counts, [2, 1, 2]); assert.deepEqual([...g.attributes.aHome.array], [2, 4, 1, 0, 3]); for (let i = 0; i < 5; i++) { const was = g.attributes.aHome.array[i]; assert.equal(z(i), at[was][2]); assert.equal(m.instanceColor.array[i * 3], was); }
  S.show(1); assert.equal(m.count, 3); S.show(2); assert.equal(m.count, 2); S.show(0); assert.equal(m.count, 5);
});
