// Pushing him from all sides at a moment (site/v3/animations/chaos.js), and the knocks of the real world (knocks.js): for trials, nothing of it is in the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCompare } from '../../site/v3/animations/compare.js';
import { probe, carried, NAMES, PROBE } from '../../site/v3/animations/chaos.js';
import { KNOCKS, createKnocks } from '../../site/v3/animations/knocks.js';

const slide = (more = {}) => { const C = createCompare({}); Object.assign(C, more); C.load({ id: 'x', name: '', ride: 'slide', lb: 180, shape: 'none', sides: [{ name: 'he' }] }); C.still = true; C.reset(); return C; };
const go = (C, n, f) => { for (let i = 0; i < n; i++) { f?.(i); C.step(1 / 60 + 1e-7); } return C.riders[0]; };

test('a probe leaves him as he was, names every push, and is the same each time', () => {
  const C = slide(), q = go(C, 60), was = q.body.hash(), asks = () => q.asked, a = probe(q.body, asks, 60), b = probe(q.body, asks, 60);
  assert.equal(q.body.hash(), was); assert.deepEqual(a, b); assert.equal(a.each.length, NAMES.length); assert.equal(NAMES.length, PROBE.ways + 2); assert.ok(a.chaos > 0 && a.worst >= a.chaos);
});
test('the board coming round is a wilder moment than rolling straight', () => {
  const at = (n) => { const q = go(slide(), n); return probe(q.body, () => q.asked, n).chaos; }; assert.ok(at(54) > 3 * at(8), `${at(8).toFixed(2)} then ${at(54).toFixed(2)}`);
});
test('a plan changes only how he carries himself, and nothing where it is empty', () => {
  const a = { steer: 5, intent: { leanTarget: 0.4, heightTarget: 0.5, twistTarget: 0 } };
  assert.equal(carried(a, [[0, 0]], 3, 1), a); const b = carried(a, [[0.3, 0.5]], 3, -1); assert.equal(b.intent.leanTarget, 0.4); assert.equal(b.intent.heightTarget, 0.8); assert.equal(b.intent.twistTarget, -0.5);
});
test('every knock of the real world does something to him, and no number breaks', () => {
  const plain = go(slide(), 110).body.sim.s.slide;
  for (const kind of Object.keys(KNOCKS).filter((k) => k !== 'thumb')) { let K; const C = slide({ wrap: (w) => (K = createKnocks(w)).world }), q = go(C, 110, (i) => { if (i === 70) K.begin(kind, C.riders[0].body, { hard: 1, way: 1, turn: 1.5 }); K.tick(C.riders[0].body, 1 / 60); }), s = q.body.sim.s.slide; assert.ok(Number.isFinite(s) && s !== plain, kind); }
  const K = createKnocks({ surface() {} }); K.begin('thumb', { sim: { s: { speed: 9 } } }, { hard: 1 }); assert.ok(Math.abs(K.thumb(1 / 60)[0]) > 20);
});
