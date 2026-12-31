/** Weather and time of day chosen for a level (site/v3/game/open/outlook.js): one choice for the Overworld and the road. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEATHERS, weathersOf, TIMES, outlookOf, readOutlook, keepOutlook, outlookWords, momentOf, createOutlook } from '../../site/v3/game/open/outlook.js';
import { createHilltop } from '../../site/v3/game/open/hilltop.js';
import { DAYS, madeUp, seaTop } from '../../site/v3/clouds/madeup.js';
import { buildPlayUrl } from '../../site/v3/game/tracks/registry.js';
import { ephemeris } from '../../site/v3/sky.js';

const REAL = { weather: 'real', time: 'real' }, HOUR = 3600000, TUNA = { lat: 34.05, lon: -118.6 };
const box = () => { const kept = new Map(); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; };

test('real until something is chosen, safe from anything stored, and kept', () => {
  for (const o of [null, 7, 'x', { weather: 'constructor', time: '__proto__' }]) assert.deepEqual(outlookOf(o), REAL);
  assert.deepEqual(readOutlook({ getItem: () => '{' }), REAL); assert.deepEqual(readOutlook(null), REAL);
  const s = box(); keepOutlook(s, { weather: 'rain' }); keepOutlook(s, { time: 'dusk' }); assert.deepEqual(readOutlook(s), { weather: 'rain', time: 'dusk' });
  assert.equal(outlookWords(REAL), ''); assert.equal(outlookWords({ weather: 'fog', time: 'golden' }), 'Foggy road, golden hour'); assert.equal(outlookWords({ weather: 'real', time: 'night' }), 'Night');
});

test('a weather still on trial is only there on beta; a kept one counts as real elsewhere', () => {
  assert.ok(weathersOf(false).some((w) => w.id === 'storm'), 'Storm is for everyone'); WEATHERS.push({ id: 'trial', name: 'Trial', beta: true, day: 'rain' });
  try {
    const s = box(); keepOutlook(s, { weather: 'trial', time: 'dusk' }, true); assert.equal(readOutlook(s, true).weather, 'trial'); assert.deepEqual(readOutlook(s), { weather: 'real', time: 'dusk' });
    const go = { rain() {}, changed() {}, sunAt: () => 0 }, cards = (beta) => createOutlook({ storage: s, go, beta }).sections()[0]; assert.equal(cards(true).sel, 'trial'); assert.equal(cards(false).sel, 'real'); assert.ok(!cards(false).cards.some((w) => w.id === 'trial'));
    const o = createOutlook({ storage: s, go }); o.set({ weather: 'trial' }); assert.equal(o.value.weather, 'real');
  } finally { WEATHERS.pop(); }
});
  const go = { rain() {}, changed() {}, sunAt: () => 0 }, cards = (beta) => createOutlook({ storage: s, go, beta }).sections()[0]; assert.equal(cards(true).sel, 'storm'); assert.equal(cards(false).sel, 'real'); assert.ok(!cards(false).cards.some((w) => w.id === 'storm'));
  const o = createOutlook({ storage: s, go }); o.set({ weather: 'storm' }); assert.equal(o.value.weather, 'real');
});

test('each time of day is found by the sun, within the forecast, at any hour, season and place', () => {
  for (const place of [TUNA, { lat: 48, lon: 11 }]) for (const day of [Date.UTC(2026, 5, 21), Date.UTC(2026, 11, 29)]) for (let h = 0; h < 24; h += 3) {
    const now = day + h * HOUR, sun = (ms) => ephemeris(ms, place).sun.alt, at = Object.fromEntries(TIMES.map((q) => [q.id, momentOf(q.id, now, sun)]));
    assert.equal(at.real, now); for (const id in at) assert.ok(Math.abs(at[id] - now) <= 13 * HOUR, id);
    assert.ok(Math.abs(sun(at.sunrise) - 3) < 1.5 && sun(at.sunrise + HOUR / 2) > sun(at.sunrise)); assert.ok(Math.abs(sun(at.golden) - 8) < 1.5 && sun(at.golden + HOUR / 2) < sun(at.golden));
    assert.ok(sun(at.midday) > sun(at.midday - HOUR) && sun(at.midday) > sun(at.midday + HOUR)); assert.ok(Math.abs(sun(at.dusk) + 4) < 1.5); assert.ok(sun(at.night) < -15 && sun(at.morning) > 10);
  }
  assert.equal(momentOf('sunrise', 5, () => 40), 5, 'where the sun never gets there it stays as it is');
});

test('the game: clouds, rain, fog and the hour follow the choice, and real brings the forecast back', () => {
  const log = [], real = {}, s = box(), T0 = Date.UTC(2026, 11, 29, 8); let t = T0;
  const make = () => createOutlook({ storage: s, now: () => t, go: { clouds: { real, swap: (q) => log.push(q === real ? 'real' : q) }, sky: (d) => `made ${d}`, sunAt: (ms) => ephemeris(ms, TUNA).sun.alt, rain: (w) => log.push(w ? 'rain' : 'dry'), changed: () => log.push('fog') } });
  const o = make(); o.begun(); o.apply(); assert.deepEqual(log.splice(0), ['dry', 'fog']); assert.equal(o.ms, undefined); assert.equal(o.fog, undefined); assert.equal(o.day, null);
  o.set({ weather: 'rain' }); assert.deepEqual(log.splice(0), ['made rain', 'rain', 'fog']); assert.ok(o.fog > 0); o.set({ weather: 'clear' }); assert.deepEqual(log.splice(0), ['made bare', 'dry', 'fog']); assert.equal(o.fog, undefined);
  o.set({ time: 'golden' }); assert.deepEqual(log.splice(0), ['fog']); const g = o.ms; t += HOUR; assert.equal(o.ms, g + HOUR, 'the clouds go on'); o.apply(); assert.ok(Math.abs(o.ms - g) <= 300000, 'the next run has the same light'); log.length = 0;
  const again = make(); assert.equal(again.day, 'bare'); again.begun(); again.apply(); assert.deepEqual(log.splice(0), ['dry', 'fog'], 'the clouds were made that way already');
  again.set(REAL); assert.deepEqual(log.splice(0), ['real', 'dry', 'fog']); assert.equal(again.ms, undefined);
});

test('the panel at the top has both rows, takes a pick at once and stays open; without them it is as before', () => {
  let panel; const calls = [], menu = { showPanel: (p, focus) => { panel = p; calls.push(focus); }, hide: () => calls.push('hide') }, go = { parts: () => null, at: () => ({}), hold() {}, resume() {}, changed() {} };
  const outlook = createOutlook({ storage: box(), go: { clouds: null, sky() {}, sunAt: () => 0, rain() {}, changed() {} } }), h = createHilltop({ menu, go, outlook }); assert.equal(h.label, 'No traffic · Medium crowd');
  h.open({ head: 'Top' }); calls.length = 0; panel.onPick('outlook-weather', 'sea'); assert.deepEqual(calls, ['[data-pick="outlook-weather"][data-id="sea"]']); assert.equal(panel.sections.find((q) => q.kind === 'outlook-weather').sel, 'sea');
  panel.onPick('outlook-time', 'dusk'); assert.equal(h.label, 'No traffic · Medium crowd · Sea of fog, dusk');
  createHilltop({ menu, go }).open({ head: 'Top' }); assert.equal(panel.sections.length, 2);
});

test('every weather has clouds that can be made, for the hours that can be chosen', async () => {
  for (const w of WEATHERS) if (w.day) {
    assert.ok(DAYS[w.day], w.id); const src = madeUp(w.day, { ...TUNA, x: 0, y: 0 }), i = await src.index(), t = i.frames.map((f) => Date.parse(f.t)); assert.ok(t[0] < Date.now() - 13 * HOUR && t.at(-1) > Date.now() + 13 * HOUR);
    const a = src.air(Date.now()); assert.equal(a.rain > 0, !!w.rain); if (w.fog) assert.ok(i.frames[0].base > 2000 && a.low === 1, 'above every summit');
  }
});

test('the sea of fog lies below the start of any road, and one rides into it', async () => {
  for (const [top, bottom] of [[1280, 490], [650, 140], [460, 35], [250, 5]]) {
    const T = seaTop(top, bottom), i = await madeUp('sea', { ...TUNA, x: 0, y: 0, sea: T }).index(), f = i.frames[0]; assert.ok(f.top <= top - 100 && f.top > bottom + 80, `${top}: ${f.base} to ${f.top}`);
  }
});

test('a level\'s chosen sky does not wait for the forecast before it; the city\'s files load as they did', async (t) => {
  const { createSkyDeck } = await import('../../site/v3/skydeck.js'), THREE = await import(process.env.THREE_PATH ? `file://${process.env.THREE_PATH}` : 'three').catch(() => null); if (!THREE) { t.skip('three.js is not here'); return; }
  const rest = () => new Promise((r) => setTimeout(r, 20)), make = () => createSkyDeck({ THREE, EX: 1, isTouch: false, quad: () => ({}), ortho: null, getOrigin: () => null, soft: true }), deck = make(), city = make(), never = { index: () => new Promise(() => {}) };
  deck.setSource(never); deck.setSource(madeUp('sea', { ...TUNA, x: 0, y: 0 })); await rest(); assert.equal(deck.on, true, 'the first one never answers');
  let fail; deck.setSource({ index: () => new Promise((_, no) => { fail = no; }) }); deck.setSource(never); fail(new Error('late')); await rest(); assert.equal(deck.waiting, true, 'an old failure is not the new one\'s'); deck.setSource(null);
  const asked = [], was = globalThis.fetch; globalThis.fetch = (u) => { asked.push(u); return new Promise(() => {}); }; try { city.setSource({ url: 'a' }); city.setSource({ url: 'b' }); await rest(); assert.deepEqual(asked, ['a']); } finally { globalThis.fetch = was; city.setSource(null); }
});

test('the switch goes along from the Overworld to the level', () => {
  const feat = (o) => new URL(buildPlayUrl({ id: 'x' }, { beta: true, ...o }), 'http://a/').searchParams.get('feat'); assert.equal(feat({}), null); assert.equal(feat({ sim2: false }), '-sim2'); assert.equal(feat({ outlook: false }), '-outlook'); assert.equal(feat({ sim2: false, outlook: false }), '-sim2,-outlook');
});
