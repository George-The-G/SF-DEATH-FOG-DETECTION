// The cloud techniques: which one a visit gets, and the switch the playground uses to run two of them behind the app's one fog controller.   node --test tests_js/test_clouds.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CLOUDS, DEFAULT, cloudById, pickCloud, startCloud } from '../site/v3/clouds/registry.js';
import { createSwitch } from '../site/v3/clouds/switch.js';

const q = (s) => new URLSearchParams(s);

test('the public page always gets its default, whatever the address says', () => {
  for (const s of ['', 'clouds=column', 'play=clouds&clouds=column']) assert.equal(pickCloud(false, q(s)).id, DEFAULT.live);
});

test('beta gets its default, a named one, or the public one', () => {
  assert.equal(pickCloud(true, q('')).id, DEFAULT.beta); assert.deepEqual(DEFAULT, { live: 'column-bright', beta: 'column-bright' });
  assert.equal(pickCloud(true, q('clouds=nonsense')).id, DEFAULT.beta);
  for (const c of CLOUDS) assert.equal(pickCloud(true, q('clouds=' + c.id)).id, c.id);
  assert.equal(pickCloud(true, q('oldclouds=1')).id, 'classic');
});

test('every technique has a name, both presets and a page in the research journal', () => {
  assert.equal(new Set(CLOUDS.map((c) => c.id)).size, CLOUDS.length);
  for (const c of CLOUDS) { assert.ok(c.name); assert.ok(existsSync(new URL(`../docs/journal/fog/${c.id}.md`, import.meta.url)), c.id); assert.ok(c.presets.phone.tier && c.presets.strong.tier && c.density > 0 && typeof c.create === 'function'); }
});

/* a controller that writes down what it is told */
const fake = (log) => ({ build: async (...a) => { log.push(['build', ...a]); return true; }, ...Object.fromEntries(['setMsaa', 'setData3d', 'setTravel', 'setSky', 'setVisible', 'setDensity', 'setLight', 'setWeather', 'setFrame', 'setMix', 'setStreet', 'setAir', 'setParams', 'setTier', 'dispose', 'update'].map((n) => [n, (...a) => { log.push([n, ...a]); }])), busy: () => false, info: () => '', get params() { return {}; }, get tier() { return 2; } });

test('a side made later hears what the app said before, in starting order; the old one is freed', async (t) => {
  const first = [], second = [], fog = fake(first), col = cloudById('column'); t.mock.method(col, 'create', () => fake(second));
  const sw = createSwitch(fog, {}, 'classic');
  fog.setFrame(5); fog.setSky({ url: 'x' }); await fog.build('fog0.png', { w: 1 }); fog.setAir(4, 0); fog.setMix(0);
  assert.deepEqual(first.filter(([n]) => n === 'setDensity').at(-1), ['setDensity', .33]); // 100 % in the old technique's own numbers
  assert.deepEqual(first.at(-1), ['setMix', 0]); // the haze near the street, as the app has it
  await sw.use('column', 'A');
  const names = second.map(([n]) => n); assert.ok(names.indexOf('setSky') < names.indexOf('build') && names.indexOf('build') < names.indexOf('setFrame'));
  assert.deepEqual(second.find(([n]) => n === 'setDensity'), ['setDensity', 1]);
  assert.ok(first.some(([n]) => n === 'dispose')); assert.equal(sw.id('A'), 'column');
  assert.deepEqual(second.findLast(([n]) => n === 'setMix'), ['setMix', 0]); assert.equal(sw.values('A').near, 'haze');
  sw.set('A', { near: 'clear' }); assert.deepEqual(second.findLast(([n]) => n === 'setMix'), ['setMix', 1]); assert.ok(sw.anyClear); // clear air: the clouds stay overhead
  const air = () => second.findLast(([n]) => n === 'setAir').slice(1); assert.deepEqual(air(), [1]); sw.set('A', { near: 'weather' }); assert.deepEqual(air(), [4, 0]); // only the third choice has the weather's haze
  t.mock.method(cloudById('column-next'), 'create', () => fake([])); await sw.use('column-next', 'B'); assert.equal(sw.values('B').near, 'weather'); // a technique's own choice
});

test('a technique that does not load gives way to one that does', async (t) => {
  t.mock.method(console, 'warn', () => {}); const made = [], bad = { id: 'bad', load: () => Promise.reject(new SyntaxError('broken file')), create: () => assert.fail('made without its code') };
  for (const c of CLOUDS) if (!c.load) t.mock.method(c, 'create', () => { made.push(c.id); return fake([]); });
  const safe = (id) => (cloudById(id).load ? 'classic' : id); // a default with a file of its own could fail the same way, so then the old clouds
  assert.equal((await startCloud(bad, true, {})).cloud.id, safe(DEFAULT.beta)); assert.equal((await startCloud(bad, false, {})).cloud.id, safe(DEFAULT.live));
  assert.deepEqual(made, [safe(DEFAULT.beta), safe(DEFAULT.live)]);
  const next = cloudById('column-next'); t.mock.method(next, 'load', bad.load); assert.equal((await startCloud(next, true, {})).cloud.id, 'classic'); // beta still opens
  const film = cloudById('film'), sw = createSwitch(fake([]), {}, 'classic'); t.mock.method(film, 'load', bad.load);
  await assert.rejects(sw.use('film', 'A')); assert.equal(sw.id('A'), 'classic');
});

/* just enough of a page for play/play.js */
class El {
  constructor(tag) { this.tag = tag; this.kids = []; this.style = {}; this.cls = new Set(); this.attrs = {}; this.textContent = ''; const c = this.cls; this.classList = { add: (n) => c.add(n), contains: (n) => c.has(n), toggle: (n, on = !c.has(n)) => { if (on) c.add(n); else c.delete(n); return on; } }; }
  append(...k) { this.kids.push(...k); } replaceChildren(...k) { this.kids = k; } setAttribute(k, v) { this.attrs[k] = v; }
  all() { return this.kids.flatMap((k) => (k instanceof El ? [k, ...k.all()] : [])); }
}
for (const [name, innerWidth, isTouch] of [['a computer', 1280, false], ['a phone', 390, true]]) test(`the playground opens on ${name}, and the names follow the choice`, async (t) => {
  const body = new El('body'), page = { document: { createElement: (x) => new El(x), body, head: new El('head') }, window: {}, location: { search: '' }, innerWidth, addEventListener() {}, requestAnimationFrame() {}, setInterval() {}, sessionStorage: { setItem() {} } };
  for (const [k, v] of Object.entries(page)) { const old = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); t.after(() => { if (old) Object.defineProperty(globalThis, k, old); else delete globalThis[k]; }); }
  for (const c of CLOUDS) { t.mock.method(c, 'create', () => fake([])); if (c.load) t.mock.method(c, 'load', async () => ({})); }
  const { start } = await import('../site/v3/play/play.js'), none = () => {};
  page.window.__ready = page.window.__liveFull = true;
  await start('clouds', { q: q(''), isTouch, fog: fake([]), fogCtx: {}, cloud: DEFAULT.beta, controls: {}, heightAt: () => 0, renderer: { info: { render: { frame: 0 } } }, invalidate: none, setPlaying: none, setSpeed: none, fly: none });
  const byId = (id) => body.all().find((e) => e.id === id), button = (text) => body.all().find((e) => e.tag === 'button' && e.textContent === text), nameOf = (id) => cloudById(id).name;
  const names = () => body.all().filter((e) => e.className === 'playname').map((e) => e.textContent.trim());
  assert.deepEqual(names(), [nameOf(DEFAULT.beta), nameOf('column-even')]); assert.equal(byId('playcut').style.display, isTouch ? 'none' : 'block');
  assert.equal(body.all().filter((e) => e.textContent === 'Set up for').length, isTouch ? 1 : 2); // a panel for each side where there is room
  for (const b of ['Side by side', 'Only A', 'Only B', 'Side by side', 'Only A']) button(b).onclick();
  const pick = body.all().find((e) => e.attrs['aria-label'] === 'Side A'); pick.value = 'classic'; await pick.onchange();
  assert.equal(names()[0], nameOf('classic')); assert.ok(byId('playflip').textContent.startsWith(nameOf('classic'))); assert.ok(byId('playflip').attrs['aria-label'].includes(nameOf('classic')));
});
