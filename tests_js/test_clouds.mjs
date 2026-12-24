// The cloud techniques: which one a visit gets, and the switch the playground uses to run two of them behind the app's one fog controller.   node --test tests_js/test_clouds.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLOUDS, DEFAULT, cloudById, pickCloud } from '../site/v3/clouds/registry.js';
import { createSwitch } from '../site/v3/clouds/switch.js';

const q = (s) => new URLSearchParams(s);

test('the public page always gets its default, whatever the address says', () => {
  for (const s of ['', 'clouds=column', 'play=clouds&clouds=column']) assert.equal(pickCloud(false, q(s)).id, DEFAULT.live);
});

test('beta gets its default, a named one, or the public one', () => {
  assert.equal(pickCloud(true, q('')).id, DEFAULT.beta);
  assert.equal(pickCloud(true, q('clouds=nonsense')).id, DEFAULT.beta);
  for (const c of CLOUDS) assert.equal(pickCloud(true, q('clouds=' + c.id)).id, c.id);
  assert.equal(pickCloud(true, q('oldclouds=1')).id, DEFAULT.live);
});

test('every technique explains itself and has both presets', () => {
  assert.equal(new Set(CLOUDS.map((c) => c.id)).size, CLOUDS.length);
  for (const c of CLOUDS) { for (const k of ['name', 'how', 'good', 'bad', 'where']) assert.ok(c[k], `${c.id}: ${k}`); assert.ok(c.presets.phone.tier && c.presets.strong.tier && c.density > 0 && typeof c.create === 'function'); }
});

/* a controller that writes down what it is told */
const fake = (log) => ({ build: async (...a) => { log.push(['build', ...a]); return true; }, ...Object.fromEntries(['setMsaa', 'setData3d', 'setTravel', 'setSky', 'setVisible', 'setDensity', 'setLight', 'setWeather', 'setFrame', 'setMix', 'setStreet', 'setParams', 'setTier', 'dispose', 'update'].map((n) => [n, (...a) => { log.push([n, ...a]); }])), busy: () => false, info: () => '', get params() { return {}; }, get tier() { return 2; } });

test('a side made later hears what the app said before, in starting order; the old one is freed', async (t) => {
  const first = [], second = [], fog = fake(first), col = cloudById('column'); t.mock.method(col, 'create', () => fake(second));
  const sw = createSwitch(fog, {}, 'classic');
  fog.setFrame(5); fog.setSky({ url: 'x' }); await fog.build('fog0.png', { w: 1 }); fog.setMix(0);
  assert.deepEqual(first.filter(([n]) => n === 'setDensity').at(-1), ['setDensity', .33]); // 100 % in the old technique's own numbers
  assert.deepEqual(first.at(-1), ['setMix', 1]); // clouds stay overhead on the street
  await sw.use('column', 'A');
  const names = second.map(([n]) => n); assert.ok(names.indexOf('setSky') < names.indexOf('build') && names.indexOf('build') < names.indexOf('setFrame'));
  assert.deepEqual(second.find(([n]) => n === 'setDensity'), ['setDensity', 1]);
  assert.ok(first.some(([n]) => n === 'dispose')); assert.equal(sw.id('A'), 'column');
  sw.overhead = false; assert.deepEqual(second.at(-1), ['setMix', 0]);
});
