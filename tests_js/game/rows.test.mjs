// Lines of choices: none ends with a single leftover (ui/rows.js), and a choice on the board page keeps his place (open/bench.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { linesOf, leftover, columns, keepRows } from '../../site/v3/game/ui/rows.js';
import { createGarage } from '../../site/v3/game/open/garage.js';
import { createBench } from '../../site/v3/game/open/bench.js';

test('lines are counted from where things stand, also when some are a little higher', () => {
  assert.deepEqual(linesOf([20, 22, 18, 60, 61]), [3, 2]); assert.deepEqual(linesOf([]), []);
  assert.ok(leftover([4, 1])); for (const l of [[5], [3, 2], [1, 1, 1], [1, 2]]) assert.ok(!leftover(l), String(l));
});
test('no number of cards leaves one alone', () => {
  for (let c = 2; c <= 6; c++) for (let n = 2; n <= 40; n++) { const k = columns(n, c); assert.ok(k <= c); if (k) assert.ok(n <= k || n % k !== 1, `${n} in ${k}`); else assert.ok(n >= 3 && n % 2 === 1, `${n} in two and a line of three`); }
  assert.equal(columns(7, 2), 0); assert.equal(columns(7, 4), 4); assert.equal(columns(9, 4), 3); assert.equal(columns(5, 1), 1);
});
test('without a page to watch it does nothing', () => { keepRows({})(); });

test('only another page or part starts at the top; every other choice keeps his place', () => {
  const kept = new Map(), garage = createGarage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }), calls = [];
  const bench = createBench({ garage, redraw: (...a) => calls.push(a) }), press = (d, v) => { calls.length = 0; bench.click({ dataset: { do: d, v } }); return calls.at(-1)?.[1] || ''; };
  press('new'); assert.equal(press('shape', 'single'), 'top'); assert.equal(press('part', 'wheels'), 'top');
  const html = bench.html(), shown = [...html.matchAll(/data-do="core"[^>]*data-v="([^"]+)"|data-v="([^"]+)"[^>]*data-do="core"/g)].map((m) => m[1] || m[2]); assert.ok(shown.length >= 5, 'the cores are on the page');
  for (const v of shown) assert.equal(press('core', v), '', `core ${v}`);
  assert.equal(press('shelf'), '');
});
