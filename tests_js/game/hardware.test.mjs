import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, mountBoard, bushingTorque, truckSteer, applySliders, duroModulus } from '../../site/v3/game/skater/hardware.js';

test('mounted axle-to-axle wheelbase differs accurately from inner-bolt wheelbase', () => {
  const ryan = mountBoard(PRESETS.ryan_zm1);
  // Inner bolt WB is 19.69" (~0.500 m); mounted ZM-1 55F/20R axles add front + rear overhang (~0.539 m = 21.2", as on trucks measured whole, tools/gear-lab/TRUCK.md)
  assert.ok(ryan.wheelbaseInner > 0.495 && ryan.wheelbaseInner < 0.505, `inner WB ${ryan.wheelbaseInner}`);
  assert.ok(ryan.wheelbaseAxle > ryan.wheelbaseInner + 0.03, `axle WB ${ryan.wheelbaseAxle} should exceed inner WB`);
  assert.ok(ryan.wheelbaseAxle < 0.56, `axle WB ${ryan.wheelbaseAxle} reasonable for 20" DH setup`);
  // Front 55 deg carries ~79% of total steering curvature vs 20 deg rear
  assert.ok(ryan.frontSteerShare > 0.75 && ryan.frontSteerShare < 0.85, `front share ${ryan.frontSteerShare}`);
  // Rear track width (110mm hanger + 65mm patch) > front track width (100mm hanger + 65mm patch)
  assert.ok(ryan.rear.trackWidth > ryan.front.trackWidth + 0.008);
  // Front +12mm rake creates larger casterArm lever than rakeless 55 deg
  const noRake = mountBoard({ ...PRESETS.ryan_zm1, front: { ...PRESETS.ryan_zm1.front, rake: 0 } });
  assert.ok(ryan.front.casterArm > noRake.front.casterArm + 0.011);
  // Adrien Paynel 21.75" WB > Ryan 19.69" WB
  const adrien = mountBoard(PRESETS.adrien_ap1);
  assert.ok(adrien.wheelbaseAxle > ryan.wheelbaseAxle + 0.04);
});

test('the ready-made boards are real ones: trucks and holes as measured', () => {
  const more = (k) => { const h = mountBoard(PRESETS[k]); return (h.wheelbaseAxle - h.wheelbaseInner) / 0.0254; }; // Nelson measured 0.9 in on a Caliber II, 1.9 on a Paris V2; tools/gear-lab/trucks.mjs
  assert.ok(more('freeride') > 0.8 && more('freeride') < 1.5, `Caliber II: ${more('freeride').toFixed(2)} in`); assert.ok(more('cruiser') > 1.7 && more('cruiser') < 2.1, `Paris V3: ${more('cruiser').toFixed(2)} in`);
  for (const [k, lo, hi] of [['freeride', 22, 25], ['cruiser', 24.5, 26]]) { const w = PRESETS[k].deck.wheelbaseInner / 0.0254; assert.ok(w >= lo && w <= hi, `${k}: holes ${w} in apart`); }
});

test('progressive bushing torque & asymmetric rebound damping behave physically', () => {
  const ryan = mountBoard(PRESETS.ryan_zm1);
  const f = ryan.front.bush, r = ryan.rear.bush;
  // Rear 95a/93a + large cup is significantly stiffer than front 83a/80a small flat
  assert.ok(r.k1 > f.k1 * 1.5, `rear k1=${r.k1} vs front k1=${f.k1}`);
  // Progressive cubic stiffening: torque at 16 deg is more than 2x torque at 8 deg
  const t8 = bushingTorque(f, 8 * Math.PI / 180, 0);
  const t16 = bushingTorque(f, 16 * Math.PI / 180, 0);
  assert.ok(t16 > t8 * 2.25, `progressive: t8=${t8.toFixed(2)}, t16=${t16.toFixed(2)}`);
  // High rebound damps return less than dead rebound
  const dead = mountBoard(applySliders(PRESETS.freeride, { rebound: 0 })).front.bush;
  const lively = mountBoard(applySliders(PRESETS.freeride, { rebound: 1 })).front.bush;
  assert.ok(lively.dampRet < dead.dampRet * 0.65);
  assert.ok(duroModulus(95) > duroModulus(85) && duroModulus(75) < duroModulus(85));
});

test('applySliders maps simple game controls onto physical bushings and urethane', () => {
  const grippy = mountBoard(applySliders(PRESETS.freeride, { slick: 0 }));
  const slidy = mountBoard(applySliders(PRESETS.freeride, { slick: 1 }));
  assert.ok(grippy.wheel.muPeak > slidy.wheel.muPeak + 0.25);
  assert.ok(grippy.wheel.patch > slidy.wheel.patch + 0.02);

  const loose = mountBoard(applySliders(PRESETS.freeride, { trucks: 0 }));
  const tight = mountBoard(applySliders(PRESETS.freeride, { trucks: 1 }));
  assert.ok(tight.front.bush.k1 > loose.front.bush.k1 * 2.0);
});

test('truckSteer follows exact single-pivot tan(delta)=sin(phi)*tan(theta) plus rake dive', () => {
  const ryan = mountBoard(PRESETS.ryan_zm1);
  const s10 = truckSteer(ryan.front, 10 * Math.PI / 180);
  const exact = Math.atan(Math.sin(10 * Math.PI / 180) * Math.tan(55 * Math.PI / 180));
  assert.ok(Math.abs(s10.delta - exact) < 1e-4);
  assert.ok(s10.diveY > 0, 'positive rake dives on lean');
  const sRear = truckSteer(ryan.rear, 10 * Math.PI / 180);
  assert.ok(s10.delta > sRear.delta * 3.2, '55 deg turns >3x sharper than 20 deg');
});
