/* The measured roads (tools/tracks/pavement.py), checked on the levels as shipped, with the numbers of the road playground (site/v3/play/road.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadStreets } from '../../site/v3/game/world/roads.js';
import { profile, sums, differences } from '../../site/v3/play/road.js';

const base = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const road = async (id) => profile(await loadStreets({ base, dataDir: `game/tracks/${id}/`, read }));

test('HWY 35 runs downhill all the way, and every bend leans into the turn', async () => {
  const P = await road('hwy35-skyline-r4w'), s = sums(P);
  assert.equal(s.up, 0); assert.ok(s.steepest < 0, `steepest climb ${s.steepest}`);
  assert.ok(s.bends > 800, `${s.bends} m of bends found`); assert.equal(s.wrong, 0);
  assert.ok(P.every((p) => p.slope > -9 && Math.abs(p.bank) < 16)); // the laser survey: at most 7.5 % down, 15 % camber
});

test('Metcalf Road keeps the few flat bends it has and no steep wrong ones', async () => {
  const s = sums(await road('san-jose-r4w'));
  assert.ok(s.wrong < .15 * s.bends && s.worst > -6, JSON.stringify(s));
});

test('the playground names the places where two roads differ, and none for the same road', async () => {
  const P = await road('hwy35-skyline-r4w'), Q = P.map((p, i) => (i > 200 && i < 215 ? { ...p, slope: 5, bank: p.bank - 9 } : p));
  const d = differences(Q, P); assert.equal(d.length, 1); assert.ok(d[0].up && Math.abs(d[0].p.s - P[207].s) < 40); assert.equal(differences(P, P).length, 0);
});

/* Rebuilt from the laser survey on 2026-12-28. most: the share of the bends that may lean away by over 2 %, a little above what the survey itself shows (Tuna Canyon is built that way: 23 %). */
for (const [id, most, up] of [['mt-hamilton', .03, 1.5], ['jamison-creek', .05, 0], ['old-san-marcos', .03, 2.5], ['tuna-canyon', .28, .5]]) test(`${id}: slope and camber are those of the laser survey`, async () => {
  const P = await road(id), s = sums(P);
  assert.ok(s.bends > 2000, `${s.bends} m of bends found`); assert.ok(s.wrong <= most * s.bends, `${s.wrong} of ${s.bends} m lean away`);
  assert.ok(s.steepest <= up, `steepest climb ${s.steepest}`); assert.ok(P.some((p) => Math.abs(p.bank) > 7), 'the camber is not cut off at 5.5 % any more');
});
