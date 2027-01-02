// Pushing him from all sides at a moment (site/v3/animations/chaos.js), and the knocks of the real world (knocks.js): for trials, nothing of it is in the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCompare } from '../../site/v3/animations/compare.js';
import { probe, meet, likely, LIKELY, carried, again, NAMES, PROBE } from '../../site/v3/animations/chaos.js';
import { KNOCKS, OFTEN, createKnocks } from '../../site/v3/animations/knocks.js';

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
test('weights: every side keeps some, the other side of the road is its mirror, and they change only the sum', () => {
  assert.ok(LIKELY.length === NAMES.length && LIKELY.every((v) => v >= 0.01)); assert.ok(Math.abs(LIKELY.reduce((a, b) => a + b) - 1) < 0.01);
  const other = likely(-1); NAMES.forEach((n, k) => assert.equal(other[NAMES.indexOf(n.replace(/left|right/, (t) => (t === 'left' ? 'right' : 'left')))], LIKELY[k], n));
  const q = go(slide(), 54), asks = () => q.asked, a = probe(q.body, asks, 54), b = probe(q.body, asks, 54, LIKELY); assert.deepEqual(a.each, b.each); assert.notEqual(a.chaos, b.chaos);
});
test('meeting the real causes leaves him and the road as they were', () => {
  let K; const C = slide({ wrap: (w) => (K = createKnocks(w)).world }), q = go(C, 60), was = q.body.hash(), list = Object.keys(OFTEN).map((k) => [k, { hard: 0.6, way: 1, turn: 1 }, OFTEN[k]]), a = meet(q.body, () => q.asked, 60, K, list);
  assert.equal(q.body.hash(), was); assert.deepEqual(a, meet(q.body, () => q.asked, 60, K, list)); assert.ok(a.each.every((v) => v > 0), a.each.join());
});
test('every push has the strength of the moment it comes, whatever he did in the try before', () => {
  const q = go(slide(), 54), asks = () => q.asked, b = q.body, was = b.save(), heavy = [...b.sim.bio.heavy], a = probe(b, asks, 54); assert.deepEqual([...b.sim.bio.heavy], heavy);
  b.load(was); b.sim.bio.heavy[0] *= 2; again(b, was, heavy); assert.deepEqual(probe(b, asks, 54), a); // as left by a try that ended in another pose
  const s = b.sim.bio.s, lat = s.thetaLatV, got = [], { load, step } = b; let first = true; // how fast he tips as each try begins: the one without a push, then push by push
  b.load = (x) => { load.call(b, x); first = true; }; b.step = (...z) => { if (first) got.push(b.sim.bio.s.thetaLatV - lat); first = false; return step.apply(b, z); };
  probe(b, asks, 54); Object.assign(b, { load, step });
  for (let k = 0; k < PROBE.ways; k++) assert.ok(Math.abs(got[k + 1] - PROBE.push * s.hCom * Math.sin(2 * Math.PI * k / PROBE.ways) / heavy[0]) < 1e-9, `push ${k}: ${got[k + 1]}`);
});
