import test from 'node:test';
import assert from 'node:assert/strict';
import { SLIDES, SAME, measure, report, again } from '../../spikes/active_rider/attempts.js';

const set = { ...SAME, weigh: true, touchy: false, grade: 0.08 };
const held = (dir, n = 90) => { const t = []; for (let i = 0; i < n; i++) t.push([i * 16.7, i < 10 ? 0 : i < 60 ? dir * 127 : 0, 0, 0]); return t; };
const ride = (slide, inputs) => { const r = again({ slide: slide.id, x0: slide.road ? 4 : 12, set: { ...set, grade: slide.grade, road: slide.road }, ticks: JSON.stringify(inputs), points: '[]' }); return r; };

test('an attempt ridden again gives the same ride to the last digit', () => {
  for (const s of SLIDES) { const a = ride(s, held(1)), b = ride(s, held(1)); assert.deepEqual(a.rows, b.rows, s.id); assert.deepEqual(a.measured, b.measured, s.id); }
});
test('every slide gives a readable report, also when nothing was done', () => {
  for (const s of SLIDES) for (const t of [held(0), held(1), held(-1)]) for (const [name, value] of report(s, ride(s, t).measured)) { assert.ok(name); assert.doesNotMatch(String(value), /NaN|undefined|Infinity/, `${s.id}: ${name}`); }
});
test('left and right are told apart by nothing but the side: both reach a slide', () => {
  for (const d of [1, -1]) assert.ok(ride(SLIDES[0], held(d)).measured.slid);
});
