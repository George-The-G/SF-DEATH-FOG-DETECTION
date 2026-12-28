/* The one file of scores (sim/points.js): everything reads it, it reads nothing, and the page that shows it has words for all of it. Getting out of a vehicle keeps what was earned. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { TRICK, MODE, ranksOf } from '../../site/v3/game/sim/points.js';
import { T, TRICKS } from '../../site/v3/game/sim/tricks.js';
import { rows, WORDS } from '../../site/v3/scores.js';
import { gotOut } from '../../site/v3/game/modes/util.js';

const at = (f) => new URL(`../../site/v3/game/${f}`, import.meta.url);

test('every trick has its points from the file, and every number has words on the page', () => {
  assert.deepEqual(Object.keys(TRICK).sort(), Object.keys(T).filter((k) => k !== 'NONE').sort()); for (const k in TRICK) assert.equal(TRICKS[T[k]].pts, TRICK[k], k);
  for (const [id, m] of Object.entries(MODE)) for (const k in m) assert.ok(['name', 'ranks', 'perMetre', 'share'].includes(k) || WORDS[k], `${id}.${k} has no words in scores.js`);
  for (const [id, m] of Object.entries(MODE)) if (m.ranks) { assert.equal(m.ranks.length, 5); for (let i = 1; i < 5; i++) assert.ok(m.ranks[i] < m.ranks[i - 1], `${id}: ranks fall from S to D`); assert.equal(m.ranks[4], 0); assert.deepEqual(ranksOf(id)[0], [m.ranks[0], 'S']); }
  assert.ok(rows().every((t) => t.title && t.rows.length && t.rows.every(([a, b]) => a && b && !/undefined|NaN/.test(b))));
});

test('no mode keeps ranks of its own, and the file itself needs nothing', async () => {
  assert.doesNotMatch(await readFile(at('sim/points.js'), 'utf8'), /^import/m);
  for (const f of await readdir(at('modes/'))) assert.doesNotMatch(await readFile(at(`modes/${f}`), 'utf8'), /\[\[?[\d.]+, 'S'\]/, `${f}: ranks belong in sim/points.js`);
});

test('getting out counts the points, never a time, and is not handed in online', () => {
  const r = { title: 'Written off', timeMs: 5000, score: 300, next: 'x' }; gotOut(r); assert.deepEqual(r, { title: 'Got out', timeMs: 0, score: 300, unchecked: true });
});
