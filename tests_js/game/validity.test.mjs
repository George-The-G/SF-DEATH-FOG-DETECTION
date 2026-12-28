import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTrackCourse } from '../../tools/calibration/loss.mjs';
import { addForces, labelPhases, canScore, dragWindows, stretches } from '../../tools/calibration/validity.mjs';

// A straight road falling 6 %, 2 km long.
const road = { arc: [0, 2000], poly: [[0, 120, 0], [2000, 0, 0]] };

/** 25 Hz samples from a function of time giving the acceleration along the road (m/s^2). */
function ride(acc, dur, v0) {
  const out = [];
  let v = v0, s = 10;
  for (let t = 0; t <= dur; t += 0.04) {
    out.push({ t, s, x: s, z: 0, h: 0, speed: v, latG: 0, slipDeg: 0, bankDeg: 0 });
    s += v * 0.04;
    v += acc(t, v) * 0.04;
  }
  return labelPhases(addForces(road, out));
}
const at = (run, t) => run[Math.round(t / 0.04)];

test('forward g leaves gravity out: rolling freely down a hill reads zero', () => {
  const run = ride(() => 9.81 * 0.06, 6, 5);
  assert.ok(Math.abs(at(run, 3).foreG) < 0.002, `got ${at(run, 3).foreG}`);
});

test('a braking slide is labelled, and slip and tilt are not judged in it', () => {
  const run = ride((t) => (t > 12 && t < 13.5 ? -5 : 0), 20, 14);
  assert.equal(at(run, 12.7).phase, 'brake');
  assert.equal(at(run, 11.4).phase, 'prep');
  assert.equal(at(run, 14).phase, 'after');
  assert.equal(at(run, 17).phase, 'ride');
  assert.equal(stretches(run, 'brake').length, 1);
  assert.ok(!canScore('brake', 'slip') && canScore('brake', 'foreG') && !canScore('push', 'speed'));
});

test('thrust is a push only when setting off; the same jolt while rolling is a foot shuffle', () => {
  const jolt = (t0) => (t) => (t > t0 && t < t0 + 0.5 ? 4 : 0);
  assert.equal(at(ride(jolt(3), 20, 4), 3.25).phase, 'push');
  assert.equal(at(ride(jolt(14), 20, 9), 14.25).phase, 'shuffle');
});

test('drag windows recover a known drag area', () => {
  const mass = 94.5, cda = 0.3, rhoAir = 1.2, crr = 0.0022;
  const samples = ride((t, v) => 9.81 * (0.06 - crr) - (0.5 * rhoAir * cda * v * v) / mass, 30, 14);
  const wins = dragWindows(road, { id: 'x', samples }, { env: { windX: 0, windZ: 0, rhoAir }, mass, crr });
  assert.ok(wins.length >= 4);
  for (const w of wins) assert.ok(Math.abs(w.cda - cda) < 0.02, `got ${w.cda}`);
});

test('smoothing the road takes out its joints and keeps its height', () => {
  const flat = loadTrackCourse('san-jose-r4w', { smooth: 0 }), smooth = loadTrackCourse('san-jose-r4w');
  const kicks = (course) => {
    let worst = 0, before = null;
    for (let s = 200; s < 400; s += 0.25) {
      const i = flat.arc.findIndex((a) => a > s) - 1, f = (s - flat.arc[i]) / (flat.arc[i + 1] - flat.arc[i]);
      const [x, z] = [0, 2].map((k) => flat.poly[i][k] + f * (flat.poly[i + 1][k] - flat.poly[i][k]));
      const q = course.at(x, z), slope = Math.hypot(q.gx, q.gz);
      assert.ok(Math.abs(q.y - flat.at(x, z).y) < 0.05, `height kept at ${s} m`);
      if (before !== null) worst = Math.max(worst, Math.abs(slope - before));
      before = slope;
    }
    return worst;
  };
  assert.ok(kicks(smooth) < 0.5 * kicks(flat), `${kicks(smooth)} v ${kicks(flat)}`);
});
