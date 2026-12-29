/* site/v3/held.js: roads kept on the device. site/v3/overworld_tiles.js: which air photos a view needs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createAhead, openRoad, spared, tooMany } from '../../site/v3/held.js';
import { asking, tilesFor } from '../../site/v3/overworld_tiles.js';

const BASE = 'https://x.test/v3/', sum = (t) => createHash('sha1').update(t).digest('hex').slice(0, 16), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** A site with roads { id: { file: text } } and a browser that keeps files. */
function world(roads) {
  const kept = new Map(), asked = [], w = { roads, listed: null, asked, kept };
  const store = { match: async (k) => kept.get(k)?.clone(), put: async (k, r) => { kept.set(k, r); }, keys: async () => [...kept.keys()].map((url) => ({ url })), delete: async (k) => kept.delete(k) };
  globalThis.caches = { open: async () => store };
  globalThis.fetch = async (u, o = {}) => {
    const p = String(u).replace(BASE, ''); asked.push(p); await wait(1); if (o.signal?.aborted) throw new Error('aborted');
    if (p === 'game/tracks/files.json') return w.none ? new Response('', { status: 404 }) : new Response(JSON.stringify(w.listed || { v: 'v1', code: ['game/main.js?v=v1'], roads: Object.fromEntries(Object.entries(w.roads).map(([id, f]) => [id, Object.fromEntries(Object.entries(f).map(([n, t]) => [n, [t.length, sum(t)]]))])) }));
    const m = p.match(/^game\/tracks\/([^/]+)\/(.+)$/), t = m ? w.roads[m[1]]?.[m[2]] : 'code'; return t === undefined ? new Response('', { status: 404 }) : new Response(t);
  };
  w.ahead = () => createAhead({ calm: () => !w.busy, base: BASE, doc: { hidden: false }, wait: () => wait(2) });
  w.until = async (f) => { for (let i = 0; i < 1500 && !f(); i++) await wait(5); assert.ok(f(), 'in time'); };
  return w;
}
const text = (b) => b && new TextDecoder().decode(b), road = (k) => ({ 'meta.json': `{"k":"${k}"}`, 'terrain_city.bin': `ground ${k}` });

test('the road looked at is loaded ahead and then opens without the network', async () => {
  const w = world({ a: road('a'), b: road('b') }), h = w.ahead(); w.busy = true; h.want('a'); await wait(60); assert.deepEqual(w.asked, [], 'nothing while the map moves');
  w.busy = false; await w.until(() => h.state.ready === 'a'); assert.ok(!w.asked.some((p) => p.includes('/b/')), 'only that road'); w.asked.length = 0;
  const r = await openRoad('a', BASE); assert.equal(text(await r.read('game/tracks/a/meta.json')), '{"k":"a"}'); assert.equal(text(await r.read(`${BASE}game/tracks/a/terrain_city.bin`)), 'ground a'); assert.equal(await r.read('stars.bin'), null);
  assert.deepEqual(w.asked, ['game/tracks/files.json']);
});
test('a file that changed on the site is never taken from the device', async () => {
  const w = world({ a: road('a') }), h = w.ahead(); h.want('a'); await w.until(() => h.state.ready === 'a');
  w.roads = { a: { ...road('a'), 'terrain_city.bin': 'new ground' } }; const r = await openRoad('a', BASE); assert.equal(text(await r.read('game/tracks/a/terrain_city.bin')), 'new ground'); await r.keep();
  assert.equal([...w.kept.keys()].filter((k) => k.includes('terrain_city')).length, 1, 'the old one is gone');
});
test('while the site is being replaced, a file that is not what the list says is played but not kept', async () => {
  const w = world({ a: road('a') }); w.listed = { v: 'v2', code: [], roads: { a: { 'meta.json': [9, 'not this one'] } } };
  const r = await openRoad('a', BASE); assert.equal(text(await r.read('game/tracks/a/meta.json')), '{"k":"a"}'); await r.keep(); assert.ok(![...w.kept.keys()].some((k) => k.includes('meta.json')));
});
test('choosing another road stops the one before', async () => {
  const w = world({ a: road('a'), b: road('b') }), h = w.ahead(); h.want('a'); h.want('b'); await w.until(() => h.state.ready === 'b'); assert.ok(!w.asked.some((p) => p.includes('/a/'))); h.want(null); assert.equal(h.state.ready, null);
});
test('three roads stay, 12 MB together, the one used longest ago goes first', () => {
  const used = { a: { at: 1, bytes: 3e6 }, b: { at: 2, bytes: 3e6 }, c: { at: 3, bytes: 3e6 }, d: { at: 4, bytes: 3e6 } };
  assert.deepEqual(tooMany(used, 'd'), ['a']); assert.deepEqual(tooMany(used, 'a'), ['b']); assert.deepEqual(tooMany({ ...used, d: { at: 4, bytes: 11e6 } }, 'd').sort(), ['a', 'b', 'c']);
});
test('without the list or a place to keep files the game loads as ever', async () => {
  const w = world({ a: road('a') }); w.none = true; assert.equal(await openRoad('a', BASE), null); delete globalThis.caches; assert.equal(await openRoad('a', BASE), null);
});
test('a storage that never answers does not keep a level from opening', async () => {
  const never = () => new Promise(() => {}), w = world({ a: road('a') }); globalThis.caches = { open: never }; assert.equal(await openRoad('a', BASE, 30), null);
  globalThis.caches = { open: async () => ({ match: never }) }; const r = await openRoad('a', BASE, 30); assert.equal(text(await r.read('game/tracks/a/meta.json')), '{"k":"a"}'); assert.equal((await r.pictures())('x.jpg'), `${BASE}x.jpg`); assert.ok(w.asked.includes('game/tracks/a/meta.json'));
});
test('a road that could not be loaded without a connection is loaded when it is chosen again', async () => {
  const w = world({ a: road('a') }), h = w.ahead(), online = globalThis.fetch; let tries = 0; globalThis.fetch = async () => { tries++; throw new Error('offline'); };
  h.want('a'); await w.until(() => tries > 0); await wait(30); assert.equal(h.state.ready, null); globalThis.fetch = online; h.want('a'); await w.until(() => h.state.ready === 'a');
});
test('data saver and slow connections are spared', () => { assert.ok(spared({ saveData: true })); assert.ok(spared({ effectiveType: '3g' })); assert.ok(!spared({ effectiveType: '4g' })); assert.ok(!spared(undefined)); });

test('air photos: finer near the camera, never more than there is room for, coarse ones asked for first', () => {
  const metres = (z) => 2 * 2 ** (16 - z), see = (z, x, y) => { const s = 2 ** (16 - z) * 500; return Math.hypot(Math.max(0, x * s - 900), Math.max(0, y * s - 900)) + 400; }, view = { roots: [[0, 0], [1, 0]], see, metres, pixel: 1 / 800 };
  const t = tilesFor({ ...view, most: 200 }); assert.ok(t[0].z > t.at(-1).z); assert.ok(t.every((q, i) => !i || q.d >= t[i - 1].d)); const few = tilesFor({ ...view, most: 20 }); assert.ok(few.length <= 20 && few.length > 0);
  assert.deepEqual(tilesFor({ ...view, see: () => -1 }), []);
  assert.deepEqual(asking([{ z: 16, x: 9, y: 8 }, { z: 16, x: 8, y: 8 }], (k) => k === '16/8/8').map((q) => q.z), [13, 16]);
});
