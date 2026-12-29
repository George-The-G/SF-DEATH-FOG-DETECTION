// The RaceBox import, on a made-up ride: no recording is needed or kept here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, utm, descents, importFiles, line } from '../../tools/calibration/racebox.mjs';

const HEAD = 'Record,Time,Latitude,Longitude,Altitude (m),Speed (m/s),GForceX (g),GForceY (g),GForceZ (g),Lap,Heading,GyroX (deg/s),GyroY (deg/s),GyroZ (deg/s)';
/** 80 s down a winding road at 10 m/s, with one slide: the board turns 50 degrees left and back while he brakes. `up`: which gyro axis points up, and its sign. */
function ride({ up = [2, 1], kmh = false, gapAt = -1, climb = false } = {}) {
  const rows = [], t0 = Date.parse('2026-01-01T12:00:00Z'); let x = 0, y = 0, slipWas = 0, dirWas = 0;
  for (let i = 0; i < 2000; i++) {
    const t = i * 0.04, k = Math.max(0, Math.min(1, (t - 40) / 0.4, (41.4 - t) / 0.4)), slip = 50 * k;
    const v = t < 40 ? 10 : t < 41.4 ? 10 - 4 * (t - 40) : 4.4 + Math.min(5.6, t - 41.4), dir = 0.5 * Math.sin(t / 4);
    const w = [0.3, -0.2, 0.1]; w[up[0]] += up[1] * (((dir - dirWas) * 57.29578) + slip - slipWas) / 0.04; slipWas = slip; dirWas = dir;
    x += v * 0.04 * Math.cos(dir); y += v * 0.04 * Math.sin(dir);
    if (i === gapAt) continue;
    rows.push([i + 1, new Date(t0 + i * 40).toISOString(), 37.2 + y / 110985, -122 + x / 88800, 500 + (climb ? 1 : -1) * i * 0.03, v * (kmh ? 3.6 : 1), 0, 0, 1, 1, 0, ...w].join(','));
  }
  return ['Format,RaceBox CSV', 'Track,Made up', '', kmh ? HEAD.replace('m/s', 'km/h') : HEAD, ...rows].join('\n');
}
const slide = (r) => r.samples.filter((p) => p.t > 40.5 && p.t < 40.9).map((p) => p.slipDeg);

test('reads columns by name, in either speed unit', () => {
  const a = parseCsv(ride()), b = parseCsv(ride({ kmh: true }));
  assert.equal(a.track, 'Made up'); assert.equal(a.t.length, 2000);
  assert.ok(Math.abs(a.v[100] - b.v[100]) < 1e-9);
  assert.throws(() => parseCsv('a,b\n1,2'), /RaceBox/);
});

test('UTM agrees with a known point', () => { // the meridian of zone 10 on the 38th parallel
  const [e, n] = utm(38, -123, 10);
  assert.ok(Math.abs(e - 500000) < 0.01); assert.ok(Math.abs(n - 4205815.0) < 5, String(n));
});

test('finds the slide angle however the box is mounted, and across a missing sample', () => {
  for (const o of [{}, { up: [2, -1] }, { up: [0, 1] }, { gapAt: 700 }]) {
    const [r] = importFiles([{ name: 'x.csv', text: ride(o) }], []).get('new-made-up').runs, a = slide(r);
    assert.ok(r.gyro.used); assert.ok(a.every((q) => Math.abs(q - 50) < 6), `${JSON.stringify(o)}: ${a}`);
    const rest = r.samples.filter((p) => p.t > 5 && p.t < 35 || p.t > 46).map((p) => Math.abs(p.slipDeg)); assert.ok(Math.max(...rest) < 6);
  }
});

test('a way up is not a run', () => assert.equal(descents(parseCsv(ride({ climb: true }))).length, 0));

test('runs on the same unknown road share one makeshift road that goes downhill', () => {
  const m = importFiles([{ name: 'a.csv', text: ride() }, { name: 'b.csv', text: ride({ gapAt: 500 }) }], []); assert.equal(m.size, 1);
  const { road, runs, makeshift } = m.get('new-made-up'), ys = road.line.poly.map((p) => p[1]); assert.ok(makeshift); assert.equal(runs.length, 2);
  assert.ok(ys[0] - ys[ys.length - 1] > 50); assert.ok(runs[0].alignment.medianLatErrM < 0.5);
});

test('side of the road is + to the right', () => { const l = line([[0, 0, 0], [10, 0, 0]]); assert.ok(l.near(5, 2).lat > 0); assert.equal(l.near(5, 2).s, 5); });
