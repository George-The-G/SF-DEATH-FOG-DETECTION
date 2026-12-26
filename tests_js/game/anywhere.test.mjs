/** Clouds for a place outside the city (site/v3/clouds/anywhere.js): the sky pictures made from a forecast are what skydeck.js reads from the server for the city. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { gridPoints, layerOf, skyFrom, amount, picture, placeSky } from '../../site/v3/clouds/anywhere.js';
import { parseSky } from '../../site/v3/skydeck.js';
import { ephemeris } from '../../site/v3/sky.js';

const T = [1798326000, 1798329600], LV = { 1000: 170, 975: 390, 950: 610, 925: 830, 900: 1050, 850: 1520, 800: 2010, 700: 3050 };
const point = (low, mid, high, elevation) => ({ elevation, hourly: { time: T, cloud_cover_low: [low, low], cloud_cover_mid: [mid, mid], cloud_cover_high: [high, high], relative_humidity_2m: [90, 50], precipitation: [0, 0] } });
const column = (cover) => { const hourly = { time: T, wind_speed_900hPa: [10, 10], wind_direction_900hPa: [270, 270], wind_speed_300hPa: [30, 30], wind_direction_300hPa: [180, 180] }; for (const [p, h] of Object.entries(LV)) { hourly[`geopotential_height_${p}hPa`] = [h, h]; hourly[`cloud_cover_${p}hPa`] = [cover[p] || 0, cover[p] || 0]; } return { hourly }; };
const FOG = { 975: 90, 950: 80 }, west = Array.from({ length: 25 }, (_, k) => point(k % 5 < 2 ? 100 : 0, 0, 80, k === 11 ? 20 : 500));

test('the points lie round the place, the north-west one first', () => {
  const P = gridPoints(37.33, -121.66); assert.equal(P.length, 25); assert.deepEqual(P[12], [37.33, -121.66]);
  assert.ok(P[0][0] > P[24][0] && P[0][1] < P[24][1]); assert.ok(Math.abs((P[0][0] - P[20][0]) * 111.32 - 138) < .5);
});

test('base and top of the lowest layer, from the cover at each height', () => {
  const l = layerOf([170, 390, 610, 830, 1050].map((h, i) => ({ h, c: [0, 90, 80, 5, 0][i] }))); assert.deepEqual(l, { base: 280, top: 720 });
  assert.equal(layerOf([{ h: 170, c: 0 }, { h: 390, c: 4 }]), null); assert.equal(layerOf([{ h: 5000, c: 100 }]), null);
  assert.equal(layerOf([{ h: 390, c: 90 }, { h: 1500, c: null }]).base, 290, 'a missing level is skipped');
});

test('skydeck.js takes the index, and the wind blows where it should', () => {
  const s = skyFrom(west, column(FOG), { x: 619000, y: 4132000, now: T[0] * 1000 }), p = parseSky(s.index); assert.ok(p);
  assert.equal(p.frames.length, 7, 'every ten minutes, so that the clouds drift'); assert.equal(p.x0 + p.n * p.cell / 2, 619000); assert.equal(p.y0 - p.n * p.cell / 2, 4132000);
  const f = p.frames[0]; assert.ok(Math.abs(f.wind[0] - 10) < 1e-9 && Math.abs(f.wind[1]) < 1e-9, 'a west wind goes east'); assert.ok(f.windHi[1] < -29, 'a south wind goes north, which is -z');
  assert.ok(Math.abs(f.dx) < 1e-9 && Math.abs(p.frames[6].dx - 36000) < 1); assert.ok(Math.abs([...s.frames.values()][6].e - 36) < .01, 'the gaps go as far as the air'); assert.equal(f.base, 280); assert.equal(f.top, 720);
  assert.deepEqual(s.air(T[0] * 1000 + 60000), { rh: .9, rain: 0, low: 0 }); assert.equal(s.air(T[1] * 1000 + 9e9).rh, .5);
});

test('the picture: low cloud in the west, a high veil and its height', () => {
  const s = skyFrom(west, column(FOG), { x: 0, y: 0, now: 0 }), n = 288, W = 432, px = picture([...s.frames.values()][0]); assert.equal(px.length, W * n);
  assert.ok(px[148 * W + 5] > 170 && px[148 * W + 270] === 0); assert.equal(px[10 * W + n + 10], Math.round(255 * .35 * .8)); assert.equal(px[160 * W + n + 10] * 60, 7980);
});

test('a share of the sky is covered, not all of it a little', () => {
  const of = (c) => { const px = picture([...skyFrom(Array.from({ length: 25 }, () => point(c, 0, 0, 0)), column(FOG), { x: 0, y: 0, now: 0 }).frames.values()][3]); let k = 0; for (let r = 0; r < 288; r++) for (let i = 0; i < 288; i++) k += px[r * 432 + i] > 60; return k / 288 / 288; };
  assert.equal(of(0), 0); assert.equal(of(100), 1); assert.ok(Math.abs(of(30) - .3) < .1, String(of(30))); assert.ok(Math.abs(of(60) - .6) < .13, String(of(60)));
  assert.equal(amount(1, 1), 1); assert.equal(amount(.2, .5), 0);
});

test('it asks once in half an hour, and takes the heights from the lowest place nearby', async () => {
  const asked = [], src = placeSky({ lat: 37.33, lon: -121.66, x: 0, y: 0, get: async (u) => { const q = new URL(u).searchParams; asked.push(q); return { ok: true, json: async () => (q.get('latitude').includes(',') ? west : column(FOG)) }; } });
  const a = await src.index(); assert.equal(await src.index(), a); assert.equal(asked.length, 2); assert.equal(asked[1].get('latitude'), String(gridPoints(37.33, -121.66)[11][0])); assert.equal(asked[1].get('longitude'), String(gridPoints(37.33, -121.66)[11][1]));
  await assert.rejects(placeSky({ lat: 0, lon: 0, x: 0, y: 0, get: async () => ({ ok: false, status: 429 }) }).index(), /429/);
});

test('the sun stands where it stands there; without a place it is San Francisco\'s', () => {
  const ms = Date.UTC(2026, 5, 21, 12); assert.deepEqual(ephemeris(ms), ephemeris(ms, { lat: 37.7749, lon: -122.4194 }));
  assert.ok(ephemeris(ms, { lat: 0, lon: 0 }).sun.alt > 60 && ephemeris(ms).sun.alt < 0);
});
