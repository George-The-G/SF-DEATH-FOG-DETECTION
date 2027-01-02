/* A hand that pulls on the board it holds (PULL in biomech.js). Off in the game. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PULL } from '../../site/v3/game/skater/biomech.js';
import { LOAD } from '../../site/v3/game/skater/board_sim.js';
import { GRABS } from '../../site/v3/game/render/pose.js';
import { createCompare } from '../../site/v3/animations/compare.js';

const ON = { 'biomech.PULL.on': 1 }, ride = (c, n, see) => { const C = createCompare(); C.load({ id: 'x', name: '', ride: 'slide', lb: 180, shape: 'none', ...c }); C.still = true; C.reset(); for (let i = 0; i < n; i++) { C.step(1 / 60 + 1e-7); see?.(C, i); } return C; };
const where = (q) => { const s = q.body.s; return [s.x, s.z, q.body.sim.s.slide, q.body.sim.bio.s.psiUpper]; };

test('it is off in the game, and on it changes nothing for a rider who holds no board', () => {
  assert.equal(PULL.on, 0); const free = ride({ sides: [{ name: 'A' }, { name: 'B', tune: ON }] }, 200).riders.map(where); assert.deepEqual(free[0], free[1]);
  const held = ride({ sides: [{ name: 'A', grab: 1 }, { name: 'B', grab: 1, tune: ON }, { name: 'C', grab: 1 }] }, 200).riders.map(where); assert.deepEqual(held[0], held[2]); assert.notDeepEqual(held[0], held[1]); assert.equal(PULL.on, 0);
});
test('his hand pulls where it is drawn', () => { assert.deepEqual(Object.keys(PULL.at), Object.keys(GRABS)); for (const k in GRABS) { const g = GRABS[k]; assert.deepEqual(PULL.at[k], [g.hand, g.at[0], g.at[2]], g.name); } });
test('every grab, both edges: he pulls no harder than an arm can, lets go at the end, and turns the board against his chest', () => {
  for (const way of [1, -1]) for (const grab of [0, 1, 2, 3, 4]) {
    const most = [0, 0], chest = [0, 0]; let pulled = 0;
    const C = ride({ way, grab, sides: [{ name: 'A' }, { name: 'B', tune: ON }] }, 200, (C) => C.riders.forEach((q, k) => { const b = q.body.sim.bio, t = b.told; for (const v of [t.hand, t.pull, t.turn, t.legs]) assert.ok(Number.isFinite(v)); most[k] = Math.max(most[k], t.hand); chest[k] = Math.max(chest[k], Math.abs(b.s.psiUpper)); if (t.hand > 20) pulled++; if (k && t.hand) assert.ok(t.legs < 1.001, `legs ${t.legs}`); }));
    const strong = Math.hypot(PULL.up, PULL.side) * 1.1; assert.equal(most[0], 0); assert.ok(most[1] > 60 && most[1] < strong, `${way} ${grab}: ${most[1]} N`); assert.ok(pulled > 15, `${pulled} ticks`); assert.equal(C.riders[1].body.sim.bio.told.hand, 0);
    if (way > 0 && (grab === 1 || grab === 2)) assert.ok(chest[1] > chest[0] + 0.03, `${way} ${grab}: his chest winds ${chest}`); // by the nose and the tail he has the long lever
  }
});
test('the arm that holds the board stays with it, the other one is free', () => {
  const C = ride({ way: 1, grab: 1, sides: [{ name: 'B', tune: ON }] }, 100), a = C.riders[0].body.sim.bio.s; assert.ok(Math.abs(a.el0 - PULL.arm[0]) < 0.4, `${a.el0}`); // the nose grab is the leading hand's, arm 0
});
test('a save in the middle of a pull goes on the same way', () => {
  const C = ride({ way: 1, grab: 2, sides: [{ name: 'B', tune: ON }] }, 80), b = C.riders[0].body, was = b.save(), heavy = [...b.sim.bio.heavy], i = C.riders[0].asked, go = () => { for (let k = 0; k < 20; k++) b.step(i, {}, () => {}); return [b.s.x, b.s.z, b.sim.s.slide]; };
  PULL.on = 1; try { const one = go(); b.load(was); Object.assign(b.sim.bio.heavy, heavy); assert.ok(b.sim.bio.told.hand > 0); assert.deepEqual(go(), one); } finally { PULL.on = 0; }
});
test('what an end pulled up holds him with is load that left those wheels, and no turning of the board gets lost', () => {
  PULL.on = 1; try {
    let seen = 0; for (const mph of [20, 28, 36]) for (const grab of [1, 2]) for (const way of [1, -1]) {
      const C = createCompare(); C.load({ id: 'x', name: '', ride: 'slide', lb: 180, shape: 'none', mph, up: 40, way, grab, sides: [{ name: 'A', tune: ON }] }); C.still = true; C.reset(); const b = C.riders[0].body, { bio, hw } = b.sim, step = bio.step; let w; bio.step = (...a) => (w = step.apply(bio, a));
      for (let i = 0; i < 200; i++) { C.step(1 / 60 + 1e-7); const x = (hw.lr + w.xCop + w.lift) / hw.wheelbaseAxle; assert.ok(!w.lift || (x > LOAD[0] - 1e-9 && x < LOAD[1] + 1e-9), `${x}`); if (w.lift) { seen++; assert.ok((grab === 1) === (w.lift * (b.sim.s.fakie ? -1 : 1) < 0), 'the load leaves the end he pulls up'); } }
    }
    assert.ok(seen > 5, `${seen} ticks`);
  } finally { PULL.on = 0; }
});
