import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { ZERO_INTENT, computeCdA } from '../../site/v3/game/skater/biomech.js';
import { PRESETS, applySliders } from '../../site/v3/game/skater/hardware.js';

const hill = (grade = -0.09, bank = 0) => ({
  y: (x, z) => 200 + grade * x + bank * z,
  at: (x, z) => ({ y: 200 + grade * x + bank * z, gx: grade, gz: bank, lift: 0 }),
  slope: () => grade,
  halfW: 500,
});

test('sim2 + biomech is bit-exact deterministic across mid-run save/load', () => {
  const run = (cut) => {
    let sim = createSim2(hill(-0.10), { hardware: PRESETS.ryan_zm1 });
    sim.place(0, 0, 0, 14);
    for (let t = 0; t < 240; t++) {
      if (t === cut) {
        const snap = sim.save();
        sim = createSim2(hill(-0.10), { hardware: PRESETS.ryan_zm1 });
        sim.load(snap);
      }
      sim.stepIntent({
        ...ZERO_INTENT,
        leanTarget: t < 110 ? 0.72 : -0.65,
        heightTarget: t < 60 ? 0.12 : 0.65,
        twistTarget: t >= 70 && t < 105 ? -0.75 : 0.1,
        kickUrgency: t >= 70 && t < 95 ? 0.85 : 0,
        gloveIntent: t < 60 ? 0.9 : 0,
      });
    }
    return sim.hash();
  };
  assert.equal(run(-1), run(-1));
  assert.equal(run(-1), run(115));
});

test('sim2 high-speed race carving stays rock-solid on Ryan ZM-1 at 55 km/h with realistic deck tilt', () => {
  const sim = createSim2(hill(-0.08), { hardware: PRESETS.ryan_zm1 });
  sim.place(0, 0, 0, 15.3); // 55 km/h
  let maxLatG = 0, maxTilt = 0, maxSlip = 0;
  for (let t = 0; t < 120; t++) {
    sim.stepIntent({ ...ZERO_INTENT, leanTarget: 0.60, heightTarget: 0.18, foreAftTarget: 0.35 });
    const tel = sim.telemetry();
    maxLatG = Math.max(maxLatG, tel.latG);
    maxTilt = Math.max(maxTilt, Math.abs(tel.tiltDeg));
    maxSlip = Math.max(maxSlip, Math.abs(tel.slipDeg));
  }
  const tel = sim.telemetry();
  assert.ok(maxLatG > 0.50 && maxLatG < 1.15, `expected 0.5..1.15g race carve, got ${maxLatG.toFixed(2)}g`);
  assert.ok(maxTilt > 0.4 && maxTilt < 3.5, `expected small authentic 55/20 race deck roll at 55 km/h, got ${maxTilt.toFixed(2)} deg`);
  assert.ok(maxSlip < 7.0, `clean race carve should not spin out, got maxSlip=${maxSlip.toFixed(2)} deg`);
  assert.ok(tel.thetaLatDeg > 20 && tel.thetaLatDeg < 45, `rider body should lean into carve (got ${tel.thetaLatDeg.toFixed(1)} deg)`);
});

test('tuck vs upright airbrake creates large physical terminal-speed & deceleration difference', () => {
  const tuck = createSim2(hill(-0.09), { hardware: PRESETS.ryan_zm1 });
  const brake = createSim2(hill(-0.09), { hardware: PRESETS.ryan_zm1 });
  tuck.place(0, 0, 0, 15.0);
  brake.place(0, 0, 0, 15.0);
  for (let t = 0; t < 300; t++) {
    tuck.stepIntent({ ...ZERO_INTENT, heightTarget: 0.02, foreAftTarget: 0.45 });
    brake.stepIntent({ ...ZERO_INTENT, heightTarget: 1.0, foreAftTarget: -0.1 });
  }
  const tTel = tuck.telemetry(), bTel = brake.telemetry();
  assert.ok(tTel.cda < 0.27, `tuck CdA should be < 0.27 m^2, got ${tTel.cda.toFixed(3)}`);
  assert.ok(bTel.cda > 0.70, `airbrake CdA should be > 0.70 m^2, got ${bTel.cda.toFixed(3)}`);
  assert.ok(tTel.speedMs > bTel.speedMs + 3.0, `tuck (${tTel.speedKmh.toFixed(1)} km/h) must outrun airbrake (${bTel.speedKmh.toFixed(1)} km/h)`);
});

test('waist snap + unweight initiates continuous slide & hooks back up cleanly without SLIDE switch', () => {
  const sim = createSim2(hill(-0.10), { hardware: applySliders(PRESETS.ryan_zm1, { slick: 0.35 }) });
  sim.place(0, 0, 0, 15.0);
  let peakSlip = 0, minLonG = 0, minLegN = 9999;
  for (let t = 0; t < 240; t++) {
    const kicking = t >= 20 && t < 65;
    const holding = t >= 65 && t < 120;
    sim.stepIntent({
      ...ZERO_INTENT,
      leanTarget: kicking || holding ? 0.96 : 0.05,
      heightTarget: kicking ? 0.35 : holding ? 0.42 : 0.65,
      foreAftTarget: kicking ? 0.55 : 0.15,
      twistTarget: kicking ? -0.95 : holding ? -0.35 : 0,
      kickUrgency: kicking ? 0.95 : 0,
    });
    const tel = sim.telemetry();
    peakSlip = Math.max(peakSlip, Math.abs(tel.slipDeg));
    minLonG = Math.min(minLonG, tel.lonG);
    minLegN = Math.min(minLegN, tel.legForceN);
  }
  const endTel = sim.telemetry();
  assert.ok(minLegN < 680, `kick dip should physically unweight board (minLegN=${minLegN.toFixed(0)} N)`);
  assert.ok(minLegN >= 0, 'leg force must stay strictly unilateral (>= 0)');
  assert.ok(peakSlip > 18, `expected real drift slip > 18 deg, got ${peakSlip.toFixed(1)} deg`);
  assert.ok(minLonG < -0.25, `slide should scrub speed (minLonG=${minLonG.toFixed(2)}g)`);
  assert.ok(Math.abs(endTel.slipDeg) < 8, `board should hook up cleanly after release, got ${endTel.slipDeg.toFixed(1)} deg`);
});

test('glove-down low cornering supports deep lean and offloads wheels naturally', () => {
  const sim = createSim2(hill(-0.10), { hardware: PRESETS.ryan_zm1 });
  sim.place(0, 0, 0, 14.5);
  let maxGlove = 0;
  for (let t = 0; t < 120; t++) {
    sim.stepIntent({ ...ZERO_INTENT, leanTarget: 0.98, heightTarget: 0.05, gloveIntent: 1.0, kickUrgency: t < 35 ? 0.6 : 0 });
    maxGlove = Math.max(maxGlove, sim.telemetry().gloveLoad);
  }
  assert.ok(maxGlove > 60, `expected real slide glove load > 60 N, got ${maxGlove.toFixed(1)} N`);
  const frame = sim.show();
  assert.ok(Math.abs(frame.hand) > 0.25, `show().hand should report planted glove, got ${frame.hand.toFixed(2)}`);
  assert.ok(frame.rawSlide === true && frame.bio && frame.bio.wheelLoads.length === 4);
});

test('switch (fakie=true) carving turns in the exact travel direction commanded by leanTarget', () => {
  const sim = createSim2(hill(-0.08), { hardware: PRESETS.freeride });
  sim.place(0, 0, 0, 12);
  // Flip board 180 deg into switch stance while traveling along +x
  sim.s.psi = Math.PI;
  sim.s.fakie = true;
  for (let t = 0; t < 90; t++) {
    sim.stepIntent({ ...ZERO_INTENT, leanTarget: 0.65, heightTarget: 0.55 });
  }
  const tel = sim.telemetry();
  assert.ok(sim.s.h > 0.25, `switch right lean must turn right (+h), got ${sim.s.h.toFixed(3)}`);
  assert.ok(tel.latG > 0.35, `switch right lean must produce +latG, got ${tel.latG.toFixed(2)}g`);
  assert.ok(Math.abs(tel.slipDeg) < 8, `switch carve should stay clean, got ${tel.slipDeg.toFixed(1)} deg`);
});

test('biomech.js and sim2.js obey CONTRACTS determinism rules (no native trig/exp/random)', () => {
  const banned = /Math\.(sin|cos|tan|asin|acos|atan|atan2|exp|log|pow|hypot|random)\b|\*\*|performance\.now|Date\.now/;
  for (const rel of ['site/v3/game/skater/biomech.js', 'site/v3/game/skater/sim2.js']) {
    const src = readFileSync(new URL('../../' + rel, import.meta.url), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!banned.test(code), `${rel} contains banned non-deterministic call`);
  }
});
