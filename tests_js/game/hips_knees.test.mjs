// Hips and knees with weight of their own (KNEES in skater/biomech.js). A trial: off in the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARMS } from '../../site/v3/game/skater/arms.js';
import { CHEST, KNEES, ZERO_INTENT } from '../../site/v3/game/skater/biomech.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';

const flat = { y: () => 0, at: () => ({ y: 0, gx: 0, gz: 0, lift: 0 }), slope: () => 0, halfW: 500 };
const on = (f, o = {}) => { const was = [CHEST.on, ARMS.on, { ...KNEES }]; CHEST.on = ARMS.on = KNEES.on = 1; Object.assign(KNEES, o); try { return f(); } finally { [CHEST.on, ARMS.on] = was; Object.assign(KNEES, was[2]); } };
/** Goes straight, then leans to one side; knock(body, tick) may push him. */
function carve(lean, ticks, knock = () => {}, stance = 1) {
  const sim = createSim2(flat, { hardware: PRESETS.ryan_zm1 }), out = []; sim.bio.cfg.stance = stance; sim.place(0, 0, 0, 11);
  for (let i = 0; i < ticks; i++) { knock(sim.bio.s, i); sim.stepIntent({ ...ZERO_INTENT, heightTarget: 0.5, leanTarget: i > 30 ? lean : 0, twistTarget: 0, kickUrgency: 0 }); const b = sim.bio.s; out.push([b.footRollTorqueF, b.footRollTorqueR, b.hipX, b.kneeF, b.kneeR, sim.s.phiF, b.thetaLat]); }
  return out;
}

test('the trial is off, so the game rides as before', () => { assert.equal(KNEES.on, 0); assert.ok(carve(0.5, 90).every((r) => r[2] === 0 && r[3] === 0)); });

test('a steady carve presses the rails as before, and hips and knees come back to their place', () => {
  const plain = on(() => { KNEES.on = 0; return carve(0.4, 400); }).at(-1), knees = on(() => carve(0.4, 400)).at(-1);
  assert.ok(Math.abs(knees[2]) < 0.004 && Math.abs(knees[3]) < 0.01, `hips ${knees[2]} knee ${knees[3]}`);
  assert.ok(Math.abs(knees[6] - plain[6]) < 0.02, `lean ${knees[6]} was ${plain[6]}`);
});

test('hips knocked to one side press both rails that way, and it dies away', () => on(() => {
  const free = carve(0, 200), hit = carve(0, 200, (b, i) => { if (i === 60) b.hipXV += 0.8; }), more = (k, i) => hit[i][k] - free[i][k];
  let f = 0, r = 0; for (let i = 60; i < 70; i++) { f = Math.max(f, more(0, i)); r = Math.max(r, more(1, i)); }
  assert.ok(f > 1.5 && r > 1.5, `front ${f} rear ${r} Nm`); assert.ok(Math.abs(more(2, 199)) < 0.003, `hips still off by ${more(2, 199)}`);
}));

test('a goofy rider is a regular one in the mirror, and the same ride comes out the same', () => on(() => {
  const a = carve(0.6, 200), b = carve(-0.6, 200, undefined, -1), c = carve(0.6, 200); assert.deepEqual(a, c);
  for (const k of [2, 3, 4]) assert.ok(Math.abs(a[45][k] + b[45][k]) < 0.004, `${k}: ${a[45][k]} and ${b[45][k]}`);
}));
