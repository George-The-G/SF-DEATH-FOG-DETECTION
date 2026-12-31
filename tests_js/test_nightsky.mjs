/* The night sky (site/v3/nightsky.js): its file, the planets, and how the towns' light and the hour decide what one sees. */
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { comesUp, createFigures, planets, readSky, seeing, strength, toward, townGlow } from '../site/v3/nightsky.js'; import { ephemeris } from '../site/v3/sky.js';
const raw = readFileSync(new URL('../site/v3/nightsky.bin', import.meta.url)), sky = readSky(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), RAD = 180 / Math.PI;
const off = (a, b) => 2 * Math.asin(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2) * RAD;
const KNOWN = [['Venus', [-0.6107, -0.74796, -0.26002], -4.6], ['Jupiter', [-0.82997, 0.50514, 0.23659], -2.4], ['Mars', [-0.93449, 0.29994, 0.19173], -0.12], ['Saturn', [0.98955, 0.14335, 0.01538], 0.72], ['Mercury', [0.14244, -0.89622, -0.42012], -1.3]];

test('the file holds the brightest star first, where Sirius is, and lengths of one', () => {
  assert.ok(off(sky.pos.subarray(0, 3), toward(101.287, -16.716)) < 0.02); assert.ok(Math.abs(sky.mag[0] + 1.45) < 0.05); assert.ok(sky.mag.at(-1) > 6.5);
  for (let i = 0; i < sky.pos.length; i += 3) assert.ok(Math.abs(Math.hypot(sky.pos[i], sky.pos[i + 1], sky.pos[i + 2]) - 1) < 1e-5);
  assert.equal(sky.milky.data.length, sky.milky.w * sky.milky.h);
});
test('the planets stand where a full ephemeris (astronomy-engine 2.1.19) has them', () => {
  const at = Date.parse('2026-12-31T04:00Z'), all = Object.fromEntries(planets(at).map((p) => [p.name, p])); for (const [name, dir, mag] of KNOWN) { assert.ok(off(all[name].dir, dir) < 0.15, name); assert.ok(Math.abs(all[name].mag - mag) < 0.5, name); }
});
test('the pole star stands over the north as high as the place lies north', () => {
  const e = ephemeris(Date.parse('2026-12-31T06:00Z'), { lat: 37.33, lon: -121.65 }), s = toward(37.95, 89.264), m = e.eq2w, up = m[3] * s[0] + m[4] * s[1] + m[5] * s[2], south = m[6] * s[0] + m[7] * s[1] + m[8] * s[2];
  assert.ok(Math.abs(Math.asin(up) * RAD - 37.33) < 0.8); assert.ok(south < -0.7);
});
test('fewer stars in the city than on a mountain, by day and beside a full moon', () => {
  const limit = (lat, lon) => townGlow(sky.towns, { lat, lon }).limit, sf = limit(37.7749, -122.4194), hamilton = limit(37.33263, -121.65541), desert = limit(36.5, -117);
  assert.ok(sf < 4.2 && hamilton > 5.6 && desert > 6.5, [sf, hamilton, desert].join()); assert.ok(seeing(hamilton, 30, -20, 0) < -4.6); assert.ok(seeing(hamilton, -40, 60, 1) < seeing(hamilton, -40, -10, 1) - 1);
});
test('stars far from the pole stand where astronomy-engine has them (height and compass direction, degrees)', () => {
  const at = { Sirius: [101.2872, -16.7161], Aldebaran: [68.9802, 16.5093], Arcturus: [213.9153, 19.1824] };
  for (const [name, t, lat, lon, alt, az] of [
  ['Sirius', '2026-12-31T06:00Z', 37.33, -121.65, 27.377, 143.411],
  ['Aldebaran', '2026-12-31T06:00Z', 37.33, -121.65, 69.202, 176.394],
  ['Arcturus', '2026-12-31T06:00Z', 37.33, -121.65, -25.25, 35.547],
  ['Sirius', '2027-05-20T07:00Z', 34.06, -118.6, -36.006, 273.519],
  ['Aldebaran', '2027-05-20T07:00Z', 34.06, -118.6, -33.95, 330.459],
  ['Arcturus', '2027-05-20T07:00Z', 34.06, -118.6, 72.61, 212.856]]) {
    const s = toward(...at[name]), m = ephemeris(Date.parse(t), { lat, lon }).eq2w, w = [0, 3, 6].map((r) => m[r] * s[0] + m[r + 1] * s[1] + m[r + 2] * s[2]), a = alt / RAD, z = az / RAD;
    assert.ok(off(w, [Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)]) < 0.1, `${name} ${t}`);
  }
});
test('the figures are off as it comes, until one stands still for longer with the sky in view; the choice is kept', () => {
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }, f = createFigures(storage);
  assert.equal(f.on, false); assert.deepEqual(strength(false, 0), { line: 0, name: 0 }); assert.ok(strength(true, 0).line > 0);
  assert.ok(!comesUp(false, 5000, 0)); assert.ok(comesUp(false, 9000, 0)); assert.ok(!comesUp(false, 9000, -0.9)); assert.ok(comesUp(true, 1000, 0));
  f.set(true); assert.equal(createFigures(storage).on, true); f.set(false); assert.equal(createFigures(storage).on, false);
  const blocked = createFigures({ getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } }); blocked.set(true); assert.equal(blocked.on, true);
});
