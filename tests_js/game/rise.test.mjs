/* San Francisco builds itself up in view (site/v3/city/rise.js) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRise } from '../../site/v3/city/rise.js';

const page = (on) => {
  const css = new Set(), log = []; let t = 0; const queue = [];
  const root = { classList: { add: (c) => css.add(c), remove: (c) => css.delete(c), replace: (a, b) => { css.delete(a); css.add(b); } }, ownerDocument: { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } } };
  const up = createRise({ on, fog: (k) => log.push(k), draw: () => {}, uncover: () => css.add('uncovered'), root, next: (f) => queue.push(f), now: () => t });
  const frames = async (n) => { for (let i = 0; i < n; i++) { t += 50; for (const f of queue.splice(0)) f(); await null; await null; } };
  return { up, css, log, frames };
};

test('the cover goes after a drawn picture, the menus come once there is a time to show', async () => {
  const { up, css, frames } = page(true); const shown = up.show();
  assert.ok(css.has('df-rise') && !css.has('uncovered')); await frames(3); await shown;
  assert.ok(css.has('uncovered') && up.open);
  up.done(); assert.ok(!css.has('df-rise') && !up.open);
});

test('called twice, it shows once and does not hide the menus again', async () => {
  const { up, css, frames } = page(true); up.show(); await frames(3); up.done(); css.clear(); await up.show();
  assert.equal(css.size, 0);
});

test('fog thickens from nothing and respects what the way down to the street asks for', async () => {
  const { up, log, frames } = page(true); up.fog(); assert.equal(log[0], 0); await frames(10);
  assert.ok(log.every((k, i) => !i || k >= log[i - 1]) && log.at(-1) < 1);
  up.mix(.5); assert.ok(log.at(-1) < .5); await frames(40); assert.equal(log.at(-1), .5);
  up.mix(1); assert.equal(log.at(-1), 1);
});

test('switched off, everything stands at once', async () => {
  const { up, css, log } = page(false); const seen = [];
  await up.show(); up.streets((k) => seen.push(k)); up.houses((k) => seen.push(k)); up.fog(); up.mix(1); up.done();
  assert.deepEqual([seen, log, css.size, up.open], [[1, 1], [1], 0, false]);
});

test('a tab in the background draws nothing, and the page loads on all the same', { timeout: 2000 }, async () => {
  const root = { classList: { add() {}, remove() {}, replace() {} }, ownerDocument: { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } } }; let open = false;
  await createRise({ on: true, fog() {}, draw() {}, uncover: () => { open = true; }, root, next: () => {}, wait: 20 }).show();
  assert.ok(open);
});

test('fog on its way is not drawn before it is set to the hour', async () => {
  const { up, log, frames } = page(true); up.veil(); up.mix(1); assert.equal(log.at(-1), 0); up.fog(); await frames(40); assert.equal(log.at(-1), 1);
});
