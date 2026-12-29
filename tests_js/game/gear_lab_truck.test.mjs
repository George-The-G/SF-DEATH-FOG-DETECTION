/** The 3D truck of the gear test bench (tools/gear-lab/truck.mjs): it is a truck of the right size, it turns as a perfect axis does when nothing gives, forces and energy agree, left mirrors right, and the bushing model fits in through its interface. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { truckOf, pointsOf, sweep, limits, standIn, fromStack, rotation } from '../../tools/gear-lab/truck.mjs';
import { TRUCKS } from '../../tools/gear-lab/trucks.mjs';
import { stackOf } from '../../tools/gear-lab/bushing.mjs';
import { mountTruck } from '../../site/v3/game/skater/hardware.js';

const D = Math.PI / 180, MM = 1e-3, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('unloaded, each truck is as tall and as long as the live game mounts it', () => {
  for (const [k, s] of Object.entries(TRUCKS)) {
    const t = truckOf(s), at = [0, 1, 2].map((i) => t.K[i] + t.X[i] * t.axle[0] + t.Y[i] * t.axle[1] + t.Z[i] * t.axle[2]), m = mountTruck({ angleDeg: s.angle, riser: (s.riser ?? 0) * 3.175 * MM, rake: s.rake * MM, axleOffset: s.offset * MM, kpToBp: s.kpb * MM, bpToPa: s.bpa * MM, innerBoltToKp: s.kpo * MM }, { diameter: 0.072 });
    near(at[2], m.rideHeight, 1e-9, `${k} height`); near(at[0], m.dxAxle, 1e-9, `${k} length`);
  }
});

test('when nothing gives, tan(steer) = sin(lean) tan(angle), whatever the rake', () => {
  for (const rake of [0, 12]) { const t = truckOf({ ...TRUCKS.caliber44, bias: 0, rake, pivot: 'ball', guide: 'ball', nut: 0, bs: { duro: 78 }, rs: { duro: 78 } }); for (const q of sweep(t, { load: 1, leans: [5, 12, 20].map((v) => v * D) })) near(q.steer, q.ideal, 0.01 * q.ideal, `rake ${rake}, lean ${q.lean / D}`); }
});

test('the torque that holds a lean is what the springs store plus what the rider is lifted', () => {
  for (const k of ['caliber44', 'zm20']) {
    const t = truckOf(TRUCKS[k]), N = 490, h = 0.05 * D, soles = 0.011;
    for (const lean of [4, 11, 19]) { const [a, m, b] = sweep(t, { load: N, leans: [lean * D - h, lean * D, lean * D + h] }), W = (q) => q.stored + N * (q.height + soles * Math.cos(q.lean)); near(m.hold, (W(b) - W(a)) / (2 * h), 0.01, `${k} at ${lean} degrees`); assert.ok(m.off < 1e-2); }
  }
});

test('the nut is in eighths of a turn, as on the tuning page', () => {
  const high = (nut) => truckOf({ ...TRUCKS.caliber44, nut }).high; near(high(0) - high(8), 25.4e-3 / 24, 1e-12, 'one turn');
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

test('trucks on bearings do not hang on how hard the bearings are, and nothing jams', () => {
  const at = (ballStiff) => sweep(truckOf({ ...TRUCKS.zm55, ballStiff }), { leans: [10 * D] })[0], a = at(1.5e8), b = at(1.5e9);
  near(a.steer / D, b.steer / D, 0.02, 'steer'); assert.ok(a.cup < 490, `pivot carries ${a.cup} N`);
});

test('an offset core puts the wheel further out, and the rider feels a flush mount and a micro drop', () => {
  const out = (set) => truckOf(TRUCKS.caliber44, { set, wheelWidth: 52, coreW: 30 }).wheel.out / MM; near(out(1), 26, 1e-9, 'offset'); near(out(0), 15, 1e-9, 'center'); near(out(-1), 4, 1e-9, 'inset');
  const at = (around) => sweep(truckOf(TRUCKS.caliber44, around), { leans: [10 * D] })[0], a = at({}), f = at({ flush: 8 }), m = at({ micro: 8 }), lift = 490 * 8 * MM * Math.sin(10 * D);
  near(a.height - f.height, 8 * MM * Math.cos(10 * D), 1e-6, 'lower'); near(f.hold - a.hold, lift, 1e-3, 'flush holds better'); near(m.hold - a.hold, lift, 1e-3, 'so does a drop'); near(m.height, a.height, 1e-9, 'a drop leaves the truck alone'); assert.ok(f.bite < a.bite);
});

test('bushings set off the pivot line leave the unloaded truck where it was', () => {
  const place = (bias) => { const t = truckOf({ ...TRUCKS.caliber44, bias }); return [0, 1, 2].map((i) => t.K[i] + t.X[i] * t.axle[0] + t.Z[i] * t.axle[2]); }; place(3).forEach((v, i) => near(v, place(0)[i], 1e-12, 'axle'));
});

test('a truck has the shape of a real one: pivot outside and close under the deck, then the kingpin, the axle inside and lowest', () => {
  for (const [k, s] of Object.entries(TRUCKS)) {
    const t = truckOf(s), p = pointsOf(t), up = (s.riser ?? 0) * 3.175; assert.ok(p.pivotTip[0] > p.bushings[0] && p.axle[1] > p.pivotTip[1] && p.pivotTip[1] > 5 + up, k); if (s.angle > 40) assert.ok(t.axle[0] < 0 && t.nose.mouth > 0 && p.axle[1] > p.bushings[1], k); // along the pivot line; a long rake may bring the axle back out
  }
  // measured by two different people, Riot the parts and Nelson the whole truck: the pivot comes to lie in the plate all the same
  for (const k of ['caliber44', 'paris50', 'bear50', 'atlas48']) { const [out, up] = pointsOf(truckOf(TRUCKS[k])).pivotTip; assert.ok(up > 6 && up < 14 && out > 55 && out < 72, `${k} ${out} ${up}`); }
});

test('a new truck turns as its geometry says: on cup and seated bushings as on bearings, with load and side force; play is a setting', () => {
  for (const k of ['caliber44', 'paris50', 'bear50', 'atlas48', 'aera46']) {
    const of = (more) => { const t = truckOf({ ...TRUCKS[k], ...more }), bushings = fromStack(stackOf(t.spec).force); return (load, side, lean = 10) => { const q = sweep(t, { load, side, leans: [lean * D], bushings })[0]; assert.ok(q.off < 0.01, `${k} rests`); return q; }; };
    const cup = of({}), ball = of({ pivot: 'ball', guide: 'ball' }), loose = of({ play: 0.3 }), old = of({ hold: 0 });
    for (const [load, side] of [[490, 0], [245, 0], [490, 196], [490, -196]]) { const a = cup(load, side), b = ball(load, side); near(a.steer / b.steer, 1, 0.07, `${k} at ${load} N and ${side} N sideways, cup against bearings`); near(a.hold, b.hold, 1.5, `${k}: what holds the lean, Nm`); near(a.roll / b.roll, 1, 0.06, `${k}: the bushings' torque is all there, holding the hanger sideways takes none of it over`); }
    near(cup(490, 196, 0).steer / D, 0, 0.2, `${k} level: 0.4 of the load sideways hardly steers it`);
    assert.ok(old(490, 196, 0).steer / D < 2 * cup(490, 196, 0).steer / D - 0.3, `${k}: held by the bushings' own shear alone, as before 2026-12-29, the same side force steers it far out of the turn`);
    assert.ok(loose(490, 0).steer < cup(490, 0).steer && loose(490, 196, 0).steer < cup(490, 196, 0).steer - 0.2 * D, `${k}: with play it turns less and gives more`);
    assert.ok(old(490, 0).steer <= loose(490, 0).steer + 1e-6, `${k}: play never gives more than no hold at all`);
  }
});

test('with the real bushings every truck comes to rest, left mirrors right, and a firmer hold turns nearer to the perfect axis', () => {
  for (const k in TRUCKS) {
    const t = truckOf(TRUCKS[k]), at = (firm, lean) => { const q = sweep(t, { leans: [lean * D], side: lean * 10, bushings: fromStack(stackOf(t.spec).force, firm) })[0]; assert.ok(q.off < 0.01, `${k} rests, off by ${q.off}`); return q; };
    const r = at(0, 10), l = at(0, -10), firm = at(1e6, 10); near(r.steer / D, -l.steer / D, 1e-3, `${k} mirrored`); assert.ok(r.steer > 0 && r.steer < firm.steer + 0.02 * D && firm.steer < firm.ideal, `${k}: ${r.steer / D}, firmer ${firm.steer / D}, perfect ${firm.ideal / D}`);
  }
});
