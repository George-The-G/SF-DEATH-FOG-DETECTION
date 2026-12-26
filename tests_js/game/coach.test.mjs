/* Trying a trick yourself (site/v3/game/ui/coach.js): which stroke each touch was meant to be, when a new try begins, and what is said about it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTries, advice, createChoice } from '../../site/v3/game/ui/coach.js';
import { createStrokes, newThumb } from '../../site/v3/game/ui/hand.js';
import { RIDES, alone } from '../../spikes/active_rider/poses.js';
import { grabOf, T } from '../../site/v3/game/sim/tricks.js';

const W = 440, H = 840, TOP = 602, want = createStrokes(RIDES.tail.strokes, { W, H, top: TOP }).want, [steer, other] = [want.find((q) => q.id === 0), want.find((q) => q.id === 1)];
/* a real try of the tail grab, 26 December: [ms, 0 down 1 move 2 up, finger, x, y], thinned out */
const HIS = [[0, 0, 1, 242, 794], [900, 1, 1, 241, 760], [1400, 1, 1, 228, 640], [1560, 1, 1, 226, 621], [1620, 1, 1, 290, 620], [1680, 1, 1, 342, 616], [1870, 0, 2, 110, 458], [1930, 1, 2, 110, 479], [2030, 1, 2, 111, 530], [2080, 1, 2, 112, 557], [2800, 1, 2, 112, 553], [2860, 2, 1], [2890, 2, 2]];

test('each touch is paired with the stroke it was meant to be, whichever thumb lands first', () => {
  for (const first of [[1, 220, 790], [2, 90, 500]]) { const t = createTries(want), second = first[0] === 1 ? [2, 90, 500] : [1, 220, 790]; t.line.top = TOP; t.touch(0, ...first, 0); t.touch(0, ...second, 300); assert.equal(t.mine.find((m) => m.id === 1).q, steer); assert.equal(t.mine.find((m) => m.id === 2).q, other); }
});
test('a try stays until the next one begins; lifting a thumb for a moment is the same try', () => {
  const t = createTries(want); t.line.top = TOP; t.touch(0, 1, 220, 790, 0); t.touch(2, 1, 0, 0, 200); t.touch(0, 1, 220, 790, 500); assert.equal(t.mine.length, 2); t.touch(2, 1, 0, 0, 700); assert.equal(t.mine.length, 2); t.touch(0, 1, 220, 790, 2500); assert.equal(t.mine.length, 1); t.ok = true; t.clear(); assert.equal(t.mine.length, 0); assert.equal(t.ok, false);
  t.touch(1, 7, 1, 1, 3000); t.touch(2, 7, 0, 0, 3010); assert.equal(t.mine.length, 0, 'a finger it never saw come down'); assert.equal(t.down, 0);
});
test('a good try gets no advice, and a poor one the right one', () => {
  const t = createTries(want); t.line.top = TOP; for (const [ms, k, id, x, y] of HIS) t.touch(k, id, x, y, ms); for (const m of t.mine) assert.equal(advice(m.q, m.pts), '', m.other ? 'other' : 'steer');
  const own = (f) => other.pts.map(([x, y, ms]) => [...f(x - other.pts[0][0], y - other.pts[0][1]), ms]); assert.equal(advice(other, own((x, y) => [x, y])), ''); assert.equal(advice(other, own((x, y) => [x, -y])), 'Another way'); assert.equal(advice(other, own((x, y) => [x, y * 0.3])), 'Go further');
  assert.equal(advice(steer, steer.pts.map(([x, y, ms]) => [x, y, ms * 4])), 'Swipe quicker'); const still = { pts: [[0, 0, 0], [0, 0, 500]] }; assert.equal(advice(still, [[0, 0, 0], [60, 0, 200]]), 'Keep it still'); assert.equal(advice(still, [[0, 0, 0]]), '');
});
test('that try is a tail grab, and the slide alone never hears of it', () => {
  const c = newThumb(); c.travel = 1.68; c.size(W, H, TOP, 1); let i = 0; const got = new Set(); for (let ms = 0; ms < 3000; ms += 1000 / 60) { while (i < HIS.length && HIS[i][0] <= ms) { const [t, k, id, x, y] = HIS[i++]; if (k === 0) c.down(id, x, y, t); else if (k === 1) c.move(id, x, y, t); else c.up(id, t); } c.feel(false, ms > 1640); const r = c.read(ms); got.add(grabOf(r.btn, true)); if (r.btn & 128) assert.equal(alone({ ...r }).btn & ~4, 0); }
  assert.ok(got.has(T.TAIL), [...got].join());
});
test('what the learner wants to see is kept', () => {
  const m = {}, s = { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }, a = createChoice(s); assert.ok(a.hint && a.swipes); assert.equal(a.flip('hint'), false); const b = createChoice(s); assert.equal(b.hint, false); assert.equal(b.swipes, true); s.setItem('deathfog.coach', '{"hint":3'); assert.ok(createChoice(s).hint); assert.ok(createChoice({ getItem() { throw new Error('blocked'); } }).swipes);
});
