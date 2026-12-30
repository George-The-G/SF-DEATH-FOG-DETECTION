import test from 'node:test';
import assert from 'node:assert/strict';
import { goals, chainTarget, earned, recordGoals, nextRank, betterRank } from '../../site/v3/game/ui/goals.js';
import { recordBest } from '../../site/v3/game/ui/menu.js';

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const run = (rank, chain, drifts) => ({ rank, stats: { gates: 12, chain, drifts } });

test('next rank names the nearest one above the score', () => {
  const ranks = [[900, 'S'], [500, 'A'], [200, 'B'], [0, 'D']];
  assert.deepEqual(nextRank(ranks, 150), { letter: 'B', need: 50 });
  assert.deepEqual(nextRank(ranks, 500), { letter: 'S', need: 400 });
  assert.equal(nextRank(ranks, 900), null);
  assert.equal(nextRank(undefined, 5), null);
});

test('goals stay earned, mark only new ones, and a failed run earns nothing', () => {
  const s = mem();
  assert.equal(chainTarget(12), 4);
  assert.deepEqual(recordGoals(s, 'r', { ...run('S', 9, 9), failed: true }).map((g) => g.done), [false, false, false]);
  assert.deepEqual(recordGoals(s, 'r', run('B', 3, 2)).map((g) => g.fresh), [true, false, false]);
  const second = recordGoals(s, 'r', run('D', 4, 8));
  assert.deepEqual(second.map((g) => g.done), [true, true, true]);
  assert.deepEqual(second.map((g) => g.fresh), [false, true, true]);
  assert.deepEqual(earned(s, 'r'), [true, true, true]);
  assert.deepEqual(earned(null, 'r'), [false, false, false]);
  assert.equal(goals()[1].met, false);
});

test('the best rank is the highest one finished', () => {
  const s = mem();
  assert.equal(recordBest(s, 'k', { score: 1, rank: 'B' }).rank, 'B');
  assert.equal(recordBest(s, 'k', { score: 9, rank: 'D' }).rank, 'B');
  assert.equal(recordBest(s, 'k', { score: 2, rank: 'S', failed: true }).rank, 'B');
  assert.equal(recordBest(s, 'k', { score: 2, rank: 'A' }).rank, 'A');
  const back = recordBest(s, 'k', { score: 5000, timeMs: 10, rank: 'S', rewinds: 1 }); assert.equal(back.newScore, false); assert.equal(back.rank, 'A'); assert.ok(recordBest(s, 'k', { score: 0 }).score < 5000, 'a run with a rewind is no best');
  assert.equal(betterRank(undefined, undefined), undefined);
});

test('a race finish names the first place that gives a better rank', async () => {
  const { nextPlace } = await import('../../site/v3/game/modes/race.js');
  assert.equal(nextPlace(6), 'Finish 4th for rank C');
  assert.equal(nextPlace(5), 'Finish 4th for rank C');
  assert.equal(nextPlace(2), 'Finish 1st for rank S');
  assert.equal(nextPlace(1), 'You won. Beat your best score.');
});

test('only a skater drift passes the lesson', async () => {
  const { passesLesson } = await import('../../site/v3/game/ui/hud.js');
  assert.equal(passesLesson('skater', 'trick', 30, 200), true);
  assert.equal(passesLesson(undefined, 'trick', 30, 200), true);
  assert.equal(passesLesson('bus', 'trick', 30, 200), false);
  assert.equal(passesLesson('car', 'trick', 30, 200), false);
  assert.equal(passesLesson('skater', 'trick', 30, 50), false);
});
