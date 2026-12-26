/* Markers that stand close together: none may disappear without a trace, on the map or on the street. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { gather } from '../../site/v3/city/cluster.js';
import { stack } from '../../site/v3/game/render/places.js';

const at = (x, y, solo = false) => ({ x, y, solo });

test('pins far apart each stand for themselves', () => {
  const p = [at(50, 300), at(200, 300), at(50, 400)]; assert.equal(gather(p).length, 3); assert.deepEqual(p.map((q) => [q.lead === q, q.size]), [[true, 1], [true, 1], [true, 1]]);
});

test('pins on top of each other are gathered under the most important one, and all are counted', () => {
  const p = [at(100, 300), at(110, 305), at(300, 300), at(90, 290), at(150, 310)], leads = gather(p);
  assert.deepEqual(leads, [p[0], p[2]]); assert.equal(p[0].size, 4); assert.equal(leads.reduce((n, q) => n + q.size, 0), p.length);
  assert.ok(p.every((q) => leads.includes(q.lead)));
});

test('your own skater is never gathered, and never hides a pin', () => {
  const p = [at(100, 300, true), at(105, 300), at(102, 304), at(98, 302)], leads = gather(p);
  assert.equal(p[0].size, 1); assert.equal(leads.length, 2); assert.equal(p[1].size, 3); assert.ok(p[1].y <= p[0].y - 34);
});

test('names on the street are set above each other, also across due west', () => {
  const l = [{ a: Math.PI - 0.01, e: 0, w: 0.1 }, { a: -Math.PI + 0.01, e: 0.005, w: 0.1 }, { a: Math.PI, e: -0.01, w: 0.1 }, { a: 0, e: 0, w: 0.1 }]; stack(l, 0.035);
  assert.equal(l[0].e, 0); assert.equal(l[3].e, 0);
  const e = l.slice(0, 3).map((q) => q.e).sort((a, b) => a - b); assert.ok(e[1] - e[0] > 0.034 && e[2] - e[1] > 0.034, String(e));
});
test('pins at the top edge make room downwards, where they can be seen', () => {
  const p = [0, 1, 2].map(() => ({ x: 100, y: 91, solo: true })); gather(p, 90); assert.deepEqual(p.map((q) => q.y), [91, 125, 159]);
});
