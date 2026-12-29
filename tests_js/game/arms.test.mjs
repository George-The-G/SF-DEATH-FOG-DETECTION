// His arms with joints of their own (skater/arms.js) and the one pair of shoulders (CHEST in skater/biomech.js, STYLE.joined in render/pose.js). A trial: all of it is off in the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARMS, KEYS, RATES, freshArms, reachOf, stepArms, swapArms } from '../../site/v3/game/skater/arms.js';
import { CHEST } from '../../site/v3/game/skater/biomech.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';

const M = 90, I = 0.8, DT = 1 / 240;
/* turning momentum of chest and arms about the vertical, from where the arm masses are and where they are going */
function momentum(s, w) {
  const at = (q) => [0, 1].flatMap((a) => { const g = [], k = a ? -1 : 1; reachOf(g, q[a * 3], q[a * 3 + 1], q[a * 3 + 2]); return [[k * (0.19 + g[0] * 0.5), g[2] * 0.5, M * 0.027], [k * (0.19 + g[0] + g[3] * 0.168), g[2] + g[5] * 0.168, M * 0.022]]; });
  const q = KEYS.map((k) => s[k]), h = 1e-6, A = at(q), B = at(q.map((x, i) => x + s[RATES[i]] * h)); let L = I * w;
  A.forEach(([x, z, m], i) => { const vx = (B[i][0] - x) / h - w * z, vz = (B[i][1] - z) / h + w * x; L += m * (x * vz - z * vx); }); return L;
}
function withTrial(f) { const was = [CHEST.on, ARMS.on]; CHEST.on = ARMS.on = 1; try { return f(); } finally { [CHEST.on, ARMS.on] = was; } }
const flat = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
/* a standing slide from a swipe; see(body, tick) may knock him */
function ride(see = () => {}, dir = 1) {
  const b = createBody(flat, 'skater'), th = newThumb(); b.setPreset('ryan_zm1'); b.s.stance = th.stance = 1; b.s.skill = 0.7; b.place(0, 0, 0, 13); th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
  for (let k = 1; k < 130; k++) { const t = (k * 1000) / 60; th.move(1, 195 + dir * 115 * Math.min(1, Math.max(0, (t - 600) / 90)), 700, t); th.feel(false, b.s.on); const i = th.read(t); see(b, k); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); }
  return b;
}

test('the trial is off, so beta rides as before', () => assert.deepEqual([CHEST.on, ARMS.on], [0, 0]));

test('without muscles, chest and arms together keep their turning', () => {
  const most = ARMS.most; ARMS.most = [0, 0, 0];
  try { const s = freshArms(); s.el0 = 1.2; s.el1 = 1; s.f0V = 3; s.b1V = 2; let w = 2; const L = momentum(s, w); for (let i = 0; i < 60; i++) { w = stepArms(s, DT, I, w, 0, 0, 0, M, 1, 0.5, [0, 0, 0, 0, 0, 0]); assert.ok(Math.abs(momentum(s, w) - L) < 0.05, `${momentum(s, w)} after ${i}, ${L} at first`); } } finally { ARMS.most = most; }
});

test('an arm thrown one way turns the chest the other way', () => {
  const s = freshArms(); s.el0 = s.el1 = 1.3; let w = 0, turned = 0; const f = s.f0; for (let i = 0; i < 48; i++) { w = stepArms(s, DT, I, w, 0, 0, 0, M, 1, 0.5, [1.3, 1.4, 0.6, 1.3, -0.8, 0.6]); turned += w * DT; }
  assert.ok(s.f0 > f + 0.5, 'the arm went'); assert.ok(turned < -0.1, `chest turned ${turned}`);
});

test('swapping ends twice changes nothing', () => { const s = freshArms(); s.f0 = 1; s.b1V = 2; s.swingOut = 3; const was = { ...s }; swapArms(s); assert.equal(s.f1, 1); swapArms(s); assert.deepEqual(s, was); });

test('a knock on one arm reaches chest and board, and the same ride repeats exactly', () => withTrial(() => {
  for (const dir of [1, -1]) {
    const seen = []; const plain = ride((b) => seen.push([b.sim.bio.s.psiUpper, b.s.h]), dir), again = ride(undefined, dir), hit = []; ride((b, k) => { hit.push([b.sim.bio.s.psiUpper, b.s.h]); if (k === 60) b.sim.bio.s.f1V += 14; }, dir);
    assert.deepEqual(plain.save(), again.save()); const far = (i) => Math.max(...hit.map((q, k) => Math.abs(q[i] - seen[k][i]))) * 180 / Math.PI;
    assert.ok(far(0) > 2, `chest ${far(0)} degrees`); assert.ok(far(1) > 0.1, `board ${far(1)} degrees`); console.log(`# to ${dir}: chest ${far(0).toFixed(1)}, course ${far(1).toFixed(1)} degrees`);
  }
}));
