// Which city a visit gets, and the city playground's switching between them.   node --test tests_js/game/cities.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES, DEFAULT, pickCity, withOthers } from '../../site/v3/city/cities.js';
import * as own from '../../site/v3/city/laser_files.js';
import world from '../../site/v3/play/world.js';

const q = (s) => new URLSearchParams(s), OWN = { ...own };

test('the public page gets its default or the old city with online play, whatever else the address says', () => {
  assert.deepEqual(DEFAULT, { live: 'laser', beta: 'laser' }); assert.deepEqual(pickCity(false, q('city=today')), { id: 'today', laser: false, name: '' });
  for (const s of ['', 'city=laser', 'city=some-idea', 'play=world&city=laser', 'feat=lasercity']) assert.deepEqual(pickCity(false, q(s)), { id: DEFAULT.live, laser: DEFAULT.live !== 'today', name: '' });
});

test('beta gets its default, a named city, a variant, or what the public page has', () => {
  assert.deepEqual(pickCity(true, q('')), { id: DEFAULT.beta, laser: true, name: '' }); assert.deepEqual(pickCity(true, q('city=../x')), pickCity(true, q('')));
  assert.deepEqual(pickCity(true, q('city=some-idea')), { id: 'some-idea', laser: true, name: 'some-idea' });
  for (const s of ['city=today', 'feat=-lasercity', 'feat=x,-lasercity&city=laser']) assert.deepEqual(pickCity(true, q(s)), { id: 'today', laser: false, name: '' });
  assert.ok(CITIES.every((c) => c.id && c.name) && Object.values(DEFAULT).every((id) => CITIES.some((c) => c.id === id)));
});

test('the way to online play and back keeps the rest of the address', () => {
  assert.equal(withOthers('', true), '?city=today'); assert.equal(withOthers('?beta=1', true), '?beta=1&city=today'); assert.equal(withOthers('?beta=1&city=today', false), '?beta=1'); assert.equal(withOthers('?city=today', false), '');
});

/* the app as the playground sees it, and three variants: other buildings, other ground, and a list entry without a file */
function app(id = 'laser', asked = id) {
  const files = { 'lasercity/about.json': { city: .92, off: 1e6, places: [[1, 2, 'curved', 300, 40, -2]], what: { curved: 'curved roof' } }, 'play/notes.json': { world: { idea: { name: 'An idea', where: 'Only in the playground', how: 'So', looks: 'Good' } } }, 'lasercity/try/index.json': ['idea', 'streets', 'gone'], 'lasercity/try/idea.json': { ...OWN, FILE: 'lasercity/try/city.abc123.bin', squares: [2, 532], changed: [[5, 6, .8, .9]] }, 'lasercity/try/streets.json': { ...OWN, GROUND: 'lasercity/try/ground.abc123.bin' } };
  const log = [], first = { name: 'first' };
  return { log, first, host: { EX: 1.5, THREE: {}, scene: {}, renderer: {}, heightAt: () => 10, fog: { setVisible() {} }, invalidate() {}, fly() {}, read: async (p) => { if (!files[p]) throw new Error('404'); return new TextEncoder().encode(JSON.stringify(files[p])).buffer; },
    q: q('') },
    city: { id, asked, own: first, meshes: [], make: async (n) => { log.push(`make ${n || 'laser'}`); return { name: n }; }, show: (a, b, at) => log.push(`show ${a.name}${b ? ` | ${b.name} ${at}` : ''}`), cut: (at) => log.push(`cut ${at}`), drop: (m) => log.push(`drop ${m.name}`) } };
}
globalThis.window = { __ready: true };
const soon = () => new Promise((r) => setTimeout(r, 20));

test('other buildings are swapped in while the app runs, made once, and at most two cities are kept', async () => {
  const { host, city, log } = app(), G = await world(host, city); assert.deepEqual(G.list.map((x) => x.id), ['laser', 'fronts', 'idea', 'streets', 'today']); assert.match(G.list[2].where, /2 of 532/);
  await G.show('A'); await G.use('idea', 'B'); assert.deepEqual(log, ['show first']); // the side that is not in the picture waits
  await G.show('B'); await G.show('A'); await G.show('B'); assert.deepEqual(log.splice(0), ['show first', 'make idea', 'show idea', 'show first', 'show idea']);
  await G.use('laser', 'B'); assert.deepEqual(log, ['show first', 'drop idea']);
});

test('a city on other ground, and today\'s, start the app again; a city that did not load does not do so for ever', async () => {
  for (const [from, to] of [['laser', 'streets'], ['laser', 'today'], ['today', 'laser']]) { const { host, city, log } = app(from), G = await world(host, city), asked = []; G.restart = (c) => asked.push(c); G.use(to, 'B'); G.show('B'); await soon(); assert.deepEqual(asked, [{ city: to, side: 'B' }]); assert.deepEqual(log, []); }
  const { host, city } = app('today', 'idea'), G = await world(host, city); G.restart = () => assert.fail('started again'); await G.use('idea', 'B'); await assert.rejects(G.show('B'));
});

test('a flip back while the other city still loads wins', async () => {
  const { host, city, log } = app(), G = await world(host, city); let done; city.make = () => new Promise((r) => { done = r; }); await G.use('idea', 'B'); const late = G.show('B'); await soon(); await G.show('A'); done({ name: 'idea' }); await late;
  assert.deepEqual(log, ['show first']); assert.ok(G.views.every((v) => v.p.every(Number.isFinite) && v.t.every(Number.isFinite)));
});

test('two cities side by side: only on the same ground and not on a phone, and dragging the line loads nothing', async () => {
  const { host, city, log } = app(), G = await world(host, city); assert.equal(G.both, true);
  await G.use('laser', 'A'); await G.use('idea', 'B'); await G.show('both', .5); assert.deepEqual(log.splice(0), ['show first', 'make idea', 'show first | idea 0.5']); await G.show('both', .7); assert.deepEqual(log.splice(0), ['cut 0.7']);
  await G.use('laser', 'B'); assert.deepEqual(log.splice(0), ['show first | first 0.7', 'drop idea']);
  G.restart = (c) => log.push(`start ${c.city} ${c.side}`); G.use('streets', 'B'); await soon(); assert.equal(G.both, false); assert.deepEqual(log, ['start streets B']);
  const phone = app(); phone.host.isTouch = true; assert.equal((await world(phone.host, phone.city)).both, false);
});

test('a city that cannot be loaded leaves its side as it was, and can be tried again', async () => {
  const { host, city } = app(), G = await world(host, city), make = city.make; await G.show('both', .5); city.make = async () => { throw new Error('404'); };
  await assert.rejects(G.use('idea', 'B')); assert.equal(G.id('B'), 'laser'); await soon(); city.make = make; await G.use('idea', 'B'); assert.equal(G.id('B'), 'idea');
});

test('building fronts: two bytes a building, and only for the buildings they were made for', async () => {
  const { parseFronts, STYLES } = await import('../../site/v3/city/fronts.js'), { FRONTS, FRONTS_BYTES, FRONTS_FOR } = await import('../../site/v3/city/fronts_file.js'), { FILE, BYTES } = await import('../../site/v3/city/laser_files.js'), { parse } = await import('../../site/v3/city/laser.js');
  const { gunzipSync } = await import('node:zlib'), { readFileSync } = await import('node:fs'), get = (f, n) => { const b = gunzipSync(readFileSync(new URL('../../site/v3/' + f, import.meta.url))); assert.equal(b.length, n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  assert.equal(FRONTS_FOR, FILE); const { squares } = parse(get(FILE, BYTES)), fronts = parseFronts(get(FRONTS, FRONTS_BYTES), squares), seen = new Set();
  fronts.forEach((f, i) => { assert.equal(f.length, squares[i].foot.length * 4); for (let k = 0; k < f.length; k += 4) { seen.add(f[k] % 32); assert.ok(f[k] >> 5 < 3 && f[k + 2] < 4); } });
  assert.deepEqual([...seen].sort((a, b) => a - b), STYLES.map((_, i) => i)); assert.throws(() => parseFronts(new ArrayBuffer(8), squares));
});

test('building fronts: the wall shader still has the place they go to', async () => {
  const { dressFronts } = await import('../../site/v3/city/fronts.js'), { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../../site/v3/game/render/city.js', import.meta.url), 'utf8');
  const m = dressFronts({ vertexShader: 'void main(){\n}', fragmentShader: src.slice(src.indexOf('const BLD_FS'), src.indexOf('const GND_VS')) });
  assert.ok(m.fragmentShader.includes('roofTone(') && !m.fragmentShader.includes('float floorH = 3.1') && m.vertexShader.includes('aFront'));
});
