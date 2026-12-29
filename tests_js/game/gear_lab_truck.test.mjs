/** The 3D truck of the gear test bench (tools/gear-lab/truck.mjs): it is a truck of the right size, it turns as a perfect axis does when nothing gives, forces and energy agree, left mirrors right, and the bushing model fits in through its interface. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { truckOf, sweep, limits, standIn, fromStack, rotation } from '../../tools/gear-lab/truck.mjs';
import { TRUCKS } from '../../tools/gear-lab/trucks.mjs';
import { mountTruck } from '../../site/v3/game/skater/hardware.js';

const D = Math.PI / 180, MM = 1e-3, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('unloaded, each truck is as tall and as long as the live game mounts it', () => {
  for (const [k, s] of Object.entries(TRUCKS)) {
    const t = truckOf(s), at = [0, 1, 2].map((i) => t.K[i] + t.X[i] * t.axle[0] + t.Y[i] * t.axle[1] + t.Z[i] * t.axle[2]), m = mountTruck({ angleDeg: s.angle, rake: s.rake * MM, axleOffset: s.offset * MM, kpToBp: s.kpb * MM, bpToPa: s.bpa * MM, innerBoltToKp: s.kpo * MM }, { diameter: 0.072 });
    near(at[2], m.rideHeight, 1e-9, `${k} height`); near(at[0], m.dxAxle, 1e-9, `${k} length`);
  }
});

test('when nothing gives, tan(steer) = sin(lean) tan(angle), whatever the rake', () => {
  for (const rake of [0, 12]) { const t = truckOf({ ...TRUCKS.caliber44, rake, pivot: 'ball', guide: 'ball', nut: 0, bs: { duro: 78 }, rs: { duro: 78 } }); for (const q of sweep(t, { load: 1, leans: [5, 12, 20].map((v) => v * D) })) near(q.steer, q.ideal, 0.01 * q.ideal, `rake ${rake}, lean ${q.lean / D}`); }
});

test('the torque that holds a lean is what the springs store plus what the rider is lifted', () => {
  for (const k of ['caliber44', 'zm20']) {
    const t = truckOf(TRUCKS[k]), N = 490, h = 0.05 * D, soles = 0.011;
    for (const lean of [4, 11, 19]) { const [a, m, b] = sweep(t, { load: N, leans: [lean * D - h, lean * D, lean * D + h] }), W = (q) => q.stored + N * (q.height + soles * Math.cos(q.lean)); near(m.hold, (W(b) - W(a)) / (2 * h), 0.01, `${k} at ${lean} degrees`); assert.ok(m.off < 1e-2); }
  }
});

test('left mirrors right, with the side force too', () => {
  const t = truckOf(TRUCKS.paris50), [r] = sweep(t, { leans: [12 * D], side: 200 }), [l] = sweep(t, { leans: [-12 * D], side: -200 });
  near(r.steer, -l.steer, 1e-6, 'steer'); near(r.height, l.height, 1e-7, 'height'); near(r.hold, -l.hold, 1e-3, 'hold'); near(r.bite, l.bite, 1e-6, 'bite');
});

test('a wheel on the deck and the kingpin in its hole are found', () => {
  const l = limits(truckOf(TRUCKS.caliber44)); assert.ok(l.bite > 8 && l.bite < 30, `bite ${l.bite}`); assert.ok(limits(truckOf({ ...TRUCKS.caliber44, riser: 3 })).bite > l.bite);
  const thick = limits(truckOf({ ...TRUCKS.zm55, gap: 2, seat: 'cb', seatDepth: 8, bs: { duro: 78, high: 14 }, rs: { duro: 78, high: 14, washer: 'large_cup', cupH: 5 } })); assert.ok(thick.rim < 40, 'deep seats meet a tall cup');
});

test('a bushing model given as pose in, force and moment out, does the same as one built in', () => {
  const t = truckOf(TRUCKS.caliber44), own = standIn(t), outside = fromStack((p) => { const d = p.slice(0, 3), w = own(d, rotation(p.slice(3))), F = w.F; return [...F, w.M[0] - (d[1] * F[2] - d[2] * F[1]), w.M[1] - (d[2] * F[0] - d[0] * F[2]), w.M[2] - (d[0] * F[1] - d[1] * F[0])]; }), at = { leans: [10 * D], side: 100 };
  near(sweep(t, { ...at, bushings: outside })[0].steer, sweep(t, at)[0].steer, 1e-9, 'steer');
});
