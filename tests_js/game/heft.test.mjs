// How hard he is to tip, by the pose he is in (HEFT in biomech.js). Off by default until George has seen it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEFT, heft, ZERO_INTENT } from '../../site/v3/game/skater/biomech.js';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';

const hill = { y: (x) => 200 - 0.09 * x, at: (x) => ({ y: 200 - 0.09 * x, gx: -0.09, gz: 0, lift: 0 }), slope: () => -0.09, halfW: 500 }, R = Math.PI / 180;
const pose = (h, chest, el, f, b) => ({ hCom: h, psiUpper: chest * R, el0: el * R, f0: f * R, b0: b * R, el1: el * R, f1: f * R, b1: b * R }), of = (s, slide = 0) => [...heft([0, 0], s, slide, -1, 73)];
const withHeft = (on, f) => { const was = { ...HEFT }; Object.assign(HEFT, on); try { return f(); } finally { Object.assign(HEFT, was); } };
const ride = (cut = -1) => { let sim = createSim2(hill, { hardware: PRESETS.ryan_zm1 }); sim.place(0, 0, 0, 12); const seen = [];
  for (let t = 0; t < 200; t++) { if (t === cut) { const was = sim.save(); sim = createSim2(hill, { hardware: PRESETS.ryan_zm1 }); sim.load(was); }
    sim.stepIntent({ ...ZERO_INTENT, leanTarget: t < 90 ? 0.6 : -0.6, heightTarget: t < 50 ? 0.1 : 0.7, twistTarget: t > 60 && t < 95 ? -0.7 : 0, kickUrgency: t > 60 && t < 85 ? 0.8 : 0 }); seen.push({ ...sim.bio.s, heavy: sim.bio.heavy[0] }); }
  return { hash: sim.hash(), seen }; };

test('it is off in the game, and what it works out is not kept in a save: rides saved before still load', () => {
  assert.equal(HEFT.on, 0);
  assert.ok(!Object.keys(createSim2(hill, { hardware: PRESETS.ryan_zm1 }).bio.s).some((k) => /heft|heavy/.test(k)));
});

test('arms held out make him harder to tip toward them, and a tall body harder than a folded one', () => {
  const down = of(pose(0.75, -90, 5, 0, 15)), wide = of(pose(0.75, -90, 85, 0, 10)); // chest to the side: his arms reach out over nose and tail
  assert.ok(wide[1] > down[1] + 1 && wide[1] < down[1] + 4, `over the ends ${down[1].toFixed(1)} to ${wide[1].toFixed(1)} kg m2`);
  const ahead = of(pose(0.75, 0, 85, 0, 10)), hang = of(pose(0.75, 0, 5, 0, 15)); // chest up the road: they reach out to both sides
  assert.ok(ahead[0] > hang[0] + 1, `to the side ${hang[0].toFixed(1)} to ${ahead[0].toFixed(1)} kg m2`);
  assert.ok(of(pose(0.95, -90, 20, 0, 40)).every((v, i) => v > of(pose(0.55, -90, 20, 0, 40))[i] + 2));
});

test('a standing body of 73 kg is about as hard to tip as the body tables add up to: 12 kg m2 about its middle', () => {
  for (const v of of(pose(0.95, -60, 10, 0, 15))) assert.ok(v > 9 && v < 16, v.toFixed(1));
});

test('turned right round with the board, the two sums change places', () => {
  const s = pose(0.7, -40, 30, 20, 40), a = of(s, 0), b = of({ ...s }, Math.PI / 2); // he turns with the board
  const fold = Math.abs(a[0] - b[1]) + Math.abs(a[1] - b[0]); assert.ok(fold < 0.8, `off by ${fold.toFixed(2)}: only the fold of his back differs across`);
});

test('on, the ride is the same each time and after a save in the middle, and no number breaks', () => {
  for (const turns of [0, 1]) withHeft({ on: 1, turns }, () => { const a = ride(), b = ride(100); assert.equal(a.hash, b.hash); assert.ok(a.seen.every((s) => Object.values(s).every((v) => typeof v !== 'number' || Number.isFinite(v)))); assert.ok(a.seen[150].heavy > 20); });
  assert.notEqual(withHeft({ on: 1 }, () => ride().hash), ride().hash);
});

test('on, in a tuck, arms thrown to save him push him back from the start; off, they first push him further over', () => {
  const first = (middle) => withHeft({ on: 1, turns: 0, middle }, () => { const sim = createSim2(hill, { hardware: PRESETS.ryan_zm1 }); sim.place(0, 0, 0, 9); const it = { ...ZERO_INTENT, heightTarget: 0 };
    for (let t = 0; t < 180; t++) sim.stepIntent(it); const before = sim.bio.s.armLat; sim.bio.s.thetaLatV += 2.5; sim.stepIntent(it); sim.stepIntent(it); sim.stepIntent(it); return { h: sim.bio.s.hCom, push: sim.bio.s.armLat - before }; });
  const now = first(1), was = first(0); assert.ok(now.h < 0.62, `he is low: ${now.h.toFixed(2)} m`); assert.ok(now.push < 0 && was.push > 0, `first push ${now.push.toFixed(1)} Nm, was ${was.push.toFixed(1)}`);
});
