/* The app's weather on the street: wind, cloud and rain of the shown moment, and when the map's own fog volume is drawn. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { airAt, airHaze, sightKm, createStreetAir, CLEAR, THICK } from '../../site/v3/city/weather.js';
import { lightFor } from '../../site/v3/game/render/sky.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const W = { wind_ms: [4, 4, 0], wind_dir: [270, 0, 0], cloud_low_pct: [0, 100, 50], precip_mm: [0, 2, 0] };

test('wind blows away from the direction it comes from, and everything moves smoothly between frames', () => {
  let a = airAt(W, 0); near(a.wx, 4); near(a.wz, 0); // a west wind blows east
  a = airAt(W, 1); near(a.wx, 0); near(a.wz, 4); near(a.cloud, 1); near(a.rain, 2); // a north wind blows south, +z
  a = airAt(W, 0.5); near(a.cloud, 0.5); near(a.rain, 1); near(a.wx, 2);
  a = airAt(W, 9); near(a.cloud, 0.5); // past the end: the last frame
  for (const none of [null, {}]) { a = airAt(none, 3); assert.deepEqual([a.cloud, a.rain, Math.abs(a.wx), Math.abs(a.wz)], [0, 0, 0, 0]); }
});

test('the fog volume is drawn only with fog around, and the plain haze steps back for it', () => {
  let t = 0, fog = () => CLEAR, volume = true;
  const air = createStreetAir({ host: { weather: () => W, frame: () => 0, fogVolume: () => volume }, fogAt: (x, z) => fog(x, z), now: () => t });
  const run = (s) => { for (let i = 0; i < s * 10; i++) { t += 100; air.update(0, 0); } return air.state; };
  assert.equal(run(3).bank, 0);
  fog = (x) => (x > 2000 ? THICK : CLEAR); assert.equal(run(3).bank, 1); near(air.state.fog, CLEAR); // a bank 2.5 km off
  fog = () => THICK; run(3); assert.ok(air.state.fog > CLEAR && air.state.fog < 0.4);
  volume = false; run(3); near(air.state.fog, THICK); // cannot draw it: all of the fog is haze
  fog = () => null; near(run(3).fog, CLEAR);
});

test('low cloud softens the sun', () => {
  assert.ok(lightFor(40, 0.1, 1).keyColor[0] < lightFor(40, 0.1).keyColor[0] * 0.4);
});

test('how far one sees follows the humidity, the rain and a measured visibility', () => {
  assert.ok(sightKm(0.5) > 50 && sightKm(0.9) < 30 && sightKm(1) > 3 && sightKm(1) < 7);
  assert.ok(sightKm(0.8, 2) < sightKm(0.8)); assert.equal(sightKm(0.5, 0, 16), sightKm(0.5)); assert.equal(sightKm(0.5, 0, 2), 2); // stations stop counting at 10 or 16 km
  assert.ok(airHaze(20) > airHaze(60) && airHaze(60, 1) > airHaze(60) && airHaze(203) === 1);
  const a = airAt({ wind_ms: [1, 1], temp_c: [12, 12], dewpoint_c: [2, 11.8] }, 0); assert.ok(a.sight > 40); assert.ok(airAt({ wind_ms: [1, 1], temp_c: [12, 12], dewpoint_c: [2, 11.8] }, 1).sight < 10);
  assert.equal(airAt({}, 0).sight, 60);
});
