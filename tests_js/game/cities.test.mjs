// Which city a visit gets, and the city playground's switching between them.   node --test tests_js/game/cities.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES, DEFAULT, pickCity } from '../../site/v3/city/cities.js';
import * as own from '../../site/v3/city/laser_files.js';
import world from '../../site/v3/play/world.js';

const q = (s) => new URLSearchParams(s), OWN = { ...own };

test('the public page always gets its default, whatever the address says', () => {
  for (const s of ['', 'city=laser', 'city=some-idea', 'play=world&city=laser', 'feat=lasercity']) assert.deepEqual(pickCity(false, q(s)), { id: DEFAULT.live, laser: DEFAULT.live !== 'today', name: '' });
});

test('beta gets its default, a named city, a variant, or what the public page has', () => {
  assert.deepEqual(pickCity(true, q('')), { id: DEFAULT.beta, laser: true, name: '' }); assert.deepEqual(pickCity(true, q('city=../x')), pickCity(true, q('')));
  assert.deepEqual(pickCity(true, q('city=some-idea')), { id: 'some-idea', laser: true, name: 'some-idea' });
  for (const s of ['city=today', 'feat=-lasercity', 'feat=x,-lasercity&city=laser']) assert.deepEqual(pickCity(true, q(s)), { id: 'today', laser: false, name: '' });
  assert.ok(CITIES.every((c) => c.id && c.name) && Object.values(DEFAULT).every((id) => CITIES.some((c) => c.id === id)));
});

/* the app as the playground sees it, and three variants: other buildings, other ground, and a list entry without a file */
function app(id = 'laser', asked = id) {
  const files = { 'lasercity/about.json': { city: .92, off: 1e6, places: [[1, 2, 'curved', 300, 40, -2]], what: { curved: 'curved roof' } }, 'play/notes.json': { world: { idea: { name: 'An idea', where: 'Only in the playground', how: 'So', looks: 'Good' } } }, 'lasercity/try/index.json': ['idea', 'streets', 'gone'], 'lasercity/try/idea.json': { ...OWN, FILE: 'lasercity/try/city.abc123.bin', squares: [2, 532], changed: [[5, 6, .8, .9]] }, 'lasercity/try/streets.json': { ...OWN, GROUND: 'lasercity/try/ground.abc123.bin' } };
  const log = [], first = { name: 'first' };
  return { log, first, host: { EX: 1.5, THREE: {}, scene: {}, renderer: {}, heightAt: () => 10, fog: { setVisible() {} }, invalidate() {}, fly() {}, read: async (p) => { if (!files[p]) throw new Error('404'); return new TextEncoder().encode(JSON.stringify(files[p])).buffer; },
    city: { id, asked, own: first, make: async (n) => { log.push(`make ${n || 'laser'}`); return { name: n }; }, show: (m) => log.push(`show ${m.name}`), drop: (m) => log.push(`drop ${m.name}`) } } };
}
globalThis.window = { __ready: true };
const soon = () => new Promise((r) => setTimeout(r, 20));

test('other buildings are swapped in while the app runs, made once, and at most two cities are kept', async () => {
  const { host, log } = app(), G = await world(host); assert.deepEqual(G.list.map((x) => x.id), ['laser', 'idea', 'streets', 'today']); assert.match(G.list[1].where, /2 of 532/);
  await G.show('A'); await G.use('idea', 'B'); assert.deepEqual(log, ['show first']); // the side that is not in the picture waits
  await G.show('B'); await G.show('A'); await G.show('B'); assert.deepEqual(log.splice(0), ['show first', 'make idea', 'show idea', 'show first', 'show idea']);
  await G.use('laser', 'B'); assert.deepEqual(log, ['show first', 'drop idea']);
});

test('a city with other streets or ground, and today\'s, start the app again; a city that did not load does not do so for ever', async () => {
  for (const [from, to] of [['laser', 'streets'], ['laser', 'today'], ['today', 'laser']]) { const { host, log } = app(from), G = await world(host), asked = []; G.restart = (c) => asked.push(c); G.use(to, 'B'); G.show('B'); await soon(); assert.deepEqual(asked, [{ city: to, side: 'B' }]); assert.deepEqual(log, []); }
  const { host } = app('today', 'idea'), G = await world(host); G.restart = () => assert.fail('started again'); await G.use('idea', 'B'); await assert.rejects(G.show('B'));
});

test('a flip back while the other city still loads wins', async () => {
  const { host, log } = app(), G = await world(host); let done; host.city.make = () => new Promise((r) => { done = r; }); await G.use('idea', 'B'); const late = G.show('B'); await soon(); await G.show('A'); done({ name: 'idea' }); await late;
  assert.deepEqual(log, ['show first', 'drop idea']); assert.ok(G.views.every((v) => v.p.every(Number.isFinite) && v.t.every(Number.isFinite)));
});
