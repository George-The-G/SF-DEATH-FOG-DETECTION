import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoardSim, ZERO_WRENCH, G, urethaneMu, spreadLoad } from '../../site/v3/game/skater/board_sim.js';
import { PRESETS, mountBoard, applySliders } from '../../site/v3/game/skater/hardware.js';

const flatHill = (grade = -0.08, bank = 0) => ({
  y: (x, z) => 200 + grade * x + bank * z,
  at: (x, z) => ({ y: 200 + grade * x + bank * z, gx: grade, gz: bank, lift: 0 }),
  slope: () => grade,
  halfW: 500,
});

test('board_sim is bit-exact deterministic across save/load mid-run', () => {
  const run = (cut) => {
    let sim = createBoardSim(flatHill(-0.09), PRESETS.ryan_zm1);
    sim.place(0, 0, 0, 12);
    for (let t = 0; t < 240; t++) {
      if (t === cut) {
        const snap = sim.save();
        sim = createBoardSim(flatHill(-0.09), PRESETS.ryan_zm1);
        sim.load(snap);
      }
      sim.step({
        ...ZERO_WRENCH,
        footRollTorque: t < 120 ? 65 : -45,
        footYawTorque: t >= 50 && t < 80 ? 55 : 0,
        xCop: 0.08,
      });
    }
    return sim.hash();
  };
  assert.equal(run(-1), run(-1));
  assert.equal(run(-1), run(100));
});

test('carving emerges purely from 4-wheel lateral forces and deck roll with realistic speed-dependent Ackermann roll', () => {
  // 1. High-speed race carve (13 m/s on Ryan's 55/20 ZM-1): small ~0.5..2.0 deg deck roll yields ~0.5..0.85g (matching Metcalf Rd telemetry!)
  const fast = createBoardSim(flatHill(-0.06), PRESETS.ryan_zm1);
  fast.place(0, 0, 0, 13);
  for (let t = 0; t < 90; t++) {
    fast.step({ ...ZERO_WRENCH, footRollTorque: 28, xCop: 0.06 });
  }
  const telF = fast.telemetry();
  assert.ok(telF.tiltDeg > 0.45 && telF.tiltDeg < 2.5, `expected speed-authentic race deck roll, got ${telF.tiltDeg.toFixed(2)} deg`);
  assert.ok(telF.latG > 0.45 && telF.latG < 0.95, `expected carving latG, got ${telF.latG.toFixed(2)} g`);
  assert.ok(Math.abs(telF.slipDeg) < 6, `clean carve should stay low slip, got ${telF.slipDeg.toFixed(2)} deg`);
  assert.ok(fast.s.h > 0.35, `heading should turn right, got ${fast.s.h.toFixed(3)}`);
  // Right turn -> lateral tire shear transfers net vertical load onto OUTER (left) wheels!
  assert.ok(fast.s.nFL > fast.s.nFR && fast.s.nRL > fast.s.nRR, 'outer wheels should carry higher load in high-G carve');

  // 2. Slower tight carve (6.5 m/s on cruiser 50/50): deeper deck roll (> 2.2 deg; 2.5 before its axles stood where real ones do, which turns tighter for the same lean) at same lateral G
  const slow = createBoardSim(flatHill(-0.05), PRESETS.cruiser);
  slow.place(0, 0, 0, 6.5);
  for (let t = 0; t < 90; t++) {
    slow.step({ ...ZERO_WRENCH, footRollTorque: 26, xCop: 0.05 });
  }
  const telS = slow.telemetry();
  assert.ok(telS.tiltDeg > telF.tiltDeg * 2.5 && telS.tiltDeg > 2.2, `slower carve should lean much deeper (${telS.tiltDeg.toFixed(2)} vs ${telF.tiltDeg.toFixed(2)} deg)`);
  assert.ok(telS.latG > 0.35 && Math.abs(telS.slipDeg) < 6, `slow carve latG=${telS.latG.toFixed(2)}, slip=${telS.slipDeg.toFixed(2)}`);
});

test('board_sim hardware & physics modules obey CONTRACTS determinism rules (no native trig/exp/random)', async () => {
  const { readFileSync } = await import('node:fs');
  const banned = /Math\.(sin|cos|tan|asin|acos|atan|atan2|exp|log|pow|hypot|random)\b|\*\*|performance\.now|Date\.now/;
  for (const rel of ['site/v3/game/skater/hardware.js', 'site/v3/game/skater/board_sim.js']) {
    const src = readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
    // Strip block and line comments before checking code
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!banned.test(code), `${rel} contains banned non-deterministic call`);
  }
});

test('continuous carve-to-slide transition without any SLIDE button preserves active deck tilt during slide', () => {
  const sim = createBoardSim(flatHill(-0.10), applySliders(PRESETS.ryan_zm1, { slick: 0.45 }));
  sim.place(0, 0, 0, 15.5);
  let peakSlip = 0, tiltAtPeak = 0, minLonG = 0;
  for (let t = 0; t < 120; t++) {
    // Hard roll + front weight + waist kick breaks traction naturally!
    const kick = t >= 15 && t < 38 ? 72 : 0;
    sim.step({ ...ZERO_WRENCH, footRollTorque: 85, footYawTorque: kick, xCop: 0.12, legForceN: (t >= 15 && t < 28 ? 0.68 : 1.0) * 75 * G });
    const tel = sim.telemetry();
    if (Math.abs(tel.slipDeg) > Math.abs(peakSlip)) {
      peakSlip = tel.slipDeg;
      tiltAtPeak = tel.tiltDeg;
    }
    minLonG = Math.min(minLonG, tel.lonG);
  }
  assert.ok(Math.abs(peakSlip) > 22, `expected real drift slip > 22 deg, got ${peakSlip.toFixed(1)}`);
  assert.ok(Math.abs(tiltAtPeak) > 3.5, `real board must hold active deck tilt during slide, got ${tiltAtPeak.toFixed(1)} deg`);
  assert.ok(minLonG < -0.25, `slide must scrub speed (lonG < -0.25g), got ${minLonG.toFixed(2)}g`);
});

test('glove puck offload reduces wheel normal load and adds puck friction', () => {
  const simDry = createBoardSim(flatHill(-0.10), PRESETS.ryan_zm1);
  const simGlove = createBoardSim(flatHill(-0.10), PRESETS.ryan_zm1);
  simDry.place(0, 0, 0, 14); simGlove.place(0, 0, 0, 14);
  for (let t = 0; t < 40; t++) {
    simDry.step({ ...ZERO_WRENCH, legForceN: 75 * G, gloveLoadN: 0 });
    simGlove.step({ ...ZERO_WRENCH, legForceN: 58 * G, gloveLoadN: 17 * G, gloveX: 0.15, gloveY: 0.55 });
  }
  const sumN = (s) => s.nFL + s.nFR + s.nRL + s.nRR;
  assert.ok(sumN(simGlove.s) < sumN(simDry.s) - 100, 'glove must unload wheels');
  assert.ok(simGlove.s.speed < simDry.s.speed, 'glove friction must slow board');
});

test('banked vs off-camber corner changes path naturally via gravity and normal load', () => {
  const banked = createBoardSim(flatHill(-0.08, -0.18), PRESETS.ryan_zm1); // right side lower -> banks into right turn!
  const offCamber = createBoardSim(flatHill(-0.08, +0.12), PRESETS.ryan_zm1);
  banked.place(0, 0, 0, 13); offCamber.place(0, 0, 0, 13);
  for (let t = 0; t < 90; t++) {
    banked.step({ ...ZERO_WRENCH, footRollTorque: 50, xCop: 0.06 });
    offCamber.step({ ...ZERO_WRENCH, footRollTorque: 50, xCop: 0.06 });
  }
  assert.ok(banked.s.h > offCamber.s.h + 0.08, `banked h=${banked.s.h.toFixed(3)} should turn tighter than off-camber ${offCamber.s.h.toFixed(3)}`);
});

test('in a dip or over a crest the wheels carry his legs and the board, and nothing twice', () => {
  for (const lift of [-6, 0, 8]) { // m/s2 the road adds as it curves up, or takes away as it falls off
    const hill = flatHill(-0.05), sim = createBoardSim({ ...hill, at: (x, z) => ({ ...hill.at(x, z), lift }) }, PRESETS.ryan_zm1), legs = 75 * G * (1 + lift / G); // his legs already push against what the road adds
    sim.place(0, 0, 0, 12); for (let t = 0; t < 5; t++) sim.step({ ...ZERO_WRENCH, legForceN: legs });
    const s = sim.s, wheels = s.nFL + s.nFR + s.nRL + s.nRR, board = mountBoard(PRESETS.ryan_zm1).mass * G * s.bears;
    assert.ok(Math.abs(wheels - legs - board) < 0.03 * wheels, `lift ${lift}: wheels ${wheels.toFixed(0)} N, legs ${legs.toFixed(0)} N, board ${board.toFixed(0)} N`);
  }
});

test('urethane load sensitivity lowers mu per Newton on overloaded outer wheels', () => {
  const hw = mountBoard(PRESETS.ryan_zm1);
  const muLight = Math.abs(urethaneMu(hw.wheel, 0.12, 12, 120, hw.refWheelLoad));
  const muHeavy = Math.abs(urethaneMu(hw.wheel, 0.12, 12, 340, hw.refWheelLoad));
  assert.ok(muLight > muHeavy * 1.05, `load sensitivity: muLight=${muLight.toFixed(3)} > muHeavy=${muHeavy.toFixed(3)}`);
});

test('spreadLoad shares an axle load over both wheels without losing any or pulling on the road', () => {
  const hw = mountBoard(PRESETS.ryan_zm1), out = [0, 0, 0, 0, 0, 0];
  for (const moment of [-200, -60, -15, 0, 15, 60, 200]) {
    spreadLoad(hw.wheel, hw.front.trackWidth, 450, moment, hw.refWheelLoad, out);
    assert.ok(Math.abs(out[0] + out[1] - 450) < 1, `load kept at ${moment} Nm, got ${(out[0] + out[1]).toFixed(1)}`);
    assert.ok(out[0] >= 0 && out[1] >= 0, `no wheel pulls on the road at ${moment} Nm`);
  }
  spreadLoad(hw.wheel, hw.front.trackWidth, 450, 0, hw.refWheelLoad, out);
  assert.ok(Math.abs(out[0] - out[1]) < 1, 'even without a moment');
});

test('livelier urethane slides with less friction and fades less with heat', () => {
  const at = (rebound) => { const spec = structuredClone(PRESETS.ryan_zm1); spec.wheels.rebound = rebound; delete spec.wheels.urethane; return mountBoard(spec).wheel; };
  const dead = at(0.6), lively = at(0.9);
  assert.ok(lively.muSlideBase < dead.muSlideBase);
  assert.ok(lively.thermalSoft < dead.thermalSoft);
  assert.ok(lively.crr < dead.crr);
});
