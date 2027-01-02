/** The one navigation of all menus with a controller (ui/padnav.js): where a step leads, and what a slider does. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepTo, aimOf, slideTo, endOf } from '../../site/v3/ui/padnav.js';

const b = (n, x0, y0, w, h, zone = 'a') => ({ n, x0, y0, x1: x0 + w, y1: y0 + h, zone });
const walk = (list, from, ...ways) => { let i = list.findIndex((q) => q.n === from); for (const w of ways) i = stepTo(list, i, w); return i < 0 ? null : list[i].n; };

test('a step goes to what stands next that way, and nowhere at the end', () => {
  const list = [b('one', 0, 0, 100, 40), b('two', 110, 0, 100, 40), b('wide', 0, 50, 210, 40), b('back', 0, 100, 210, 40)];
  assert.equal(walk(list, 'one', 'right'), 'two'); assert.equal(walk(list, 'two', 'down'), 'wide'); assert.equal(walk(list, 'wide', 'down'), 'back'); assert.equal(walk(list, 'back', 'down'), null); assert.equal(walk(list, 'one', 'left'), null);
});
test('down through a wide button and up again comes back to the column one was in', () => {
  const list = [b('left', 0, 0, 100, 40), b('right', 110, 0, 100, 40), b('wide', 0, 50, 210, 40)], aim = aimOf(list[1]);
  assert.equal(list[stepTo(list, 2, 'up', aim)].n, 'right');
});
test('the own section comes before a nearer button of another one, and other sections can still be reached', () => {
  const list = [b('a1', 0, 0, 100, 40), b('a2', 0, 200, 100, 40), b('b1', 0, 60, 100, 40, 'b')];
  assert.equal(walk(list, 'a1', 'down'), 'a2'); assert.equal(walk(list, 'a2', 'up'), 'a1'); assert.equal(walk(list, 'b1', 'down'), 'a2');
});
test('a list that scrolls goes on below its edge before the button that stands over its end', () => {
  const row = (n, y) => ({ ...b(n, 0, y, 200, 40, n), roll: 'list' }), list = [row('one', 0), row('two', 300), b('done', 0, 100, 200, 40, 'foot')];
  assert.equal(walk(list, 'one', 'down'), 'two'); assert.equal(walk(list, 'two', 'down'), null); assert.equal(walk([...list.slice(0, 1), list[2]], 'one', 'down'), 'done');
});
test('two loose buttons, each a section of its own, do not jump over the sliders between them', () => {
  const list = [b('set', 0, 0, 370, 48, 'set'), b('hard', 50, 78, 260, 44, 'range1'), b('nut', 50, 156, 260, 44, 'range2'), b('next', 0, 230, 370, 48, 'next')];
  assert.equal(walk(list, 'set', 'down'), 'hard'); assert.equal(walk(list, 'set', 'down', 'down', 'down'), 'next'); assert.equal(walk(list, 'next', 'up'), 'nut');
});
test('to a side only what is level counts within a section, and far off slants are left alone', () => {
  const list = [b('one', 0, 0, 100, 40), b('low', 110, 60, 100, 40), b('far', 300, 700, 100, 40, 'b')];
  assert.equal(walk(list, 'one', 'right'), null);
});
test('past the last thing it goes on at the other end, never to itself or its neighbour', () => {
  const list = [b('turn', 0, 700, 100, 80), b('lean', 110, 700, 100, 80), b('deck', 1000, 0, 70, 70), b('save', 1000, 300, 70, 40)];
  assert.equal(list[endOf(list, 0, 'down')].n, 'deck'); assert.equal(list[endOf(list, 2, 'up')].n, 'turn');
});
test('a slider moves in its own steps, held at least a fortieth of its way, and stops at the ends', () => {
  assert.equal(slideTo({ min: '0', max: '10', step: '1', value: '3' }, 1), 4); assert.equal(slideTo({ min: '0', max: '400', step: '1', value: '0' }, 1), 10); assert.equal(slideTo({ min: '0', max: '400', step: '1', value: '0' }, 1, false), 1); assert.equal(slideTo({ min: '0', max: '1', step: '0.1', value: '1' }, 1), 1); assert.equal(slideTo({ min: '', max: '', step: 'any', value: '0' }, -1), 0);
});
