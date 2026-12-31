/* San Francisco builds itself up in view (site/v3/city/rise.js) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRise, inSteps, stillMoment } from '../../site/v3/city/rise.js';
import { groundGeometry } from '../../site/v3/city/ground.js';
import { loadLaserGround } from '../../site/v3/city/laser.js';
import { readFile } from 'node:fs/promises';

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
  const { up, log, frames } = page(true); up.veil(); up.mix(1); assert.equal(log.at(-1), 0); up.fog(); await frames(60); assert.equal(log.at(-1), 1);
});

test('heavy work waits until nobody drags and nothing flies, but not forever, and not when somebody wants to skate', async () => {
  let t = 0, busy = true, quiet = false, hurry = false; const tick = []; const run = async (ms) => { for (let i = 0; i < ms / 100; i++) { t += 100; for (const f of tick.splice(0)) f(); await null; await null; } };
  const still = stillMoment({ busy: () => busy, hands: { for: () => quiet }, hurried: () => hurry, now: () => t, wait: (f) => tick.push(f) }); let went = 0;
  still().then(() => { went = 1; }); await run(1000); assert.equal(went, 0); busy = false; await run(300); assert.equal(went, 0, 'a finger is down'); quiet = true; await run(200); assert.equal(went, 1);
  quiet = false; still(2000).then(() => { went = 2; }); await run(1500); assert.equal(went, 1); await run(700); assert.equal(went, 2, 'it goes on in the end');
  still().then(() => { went = 3; }); await run(300); assert.equal(went, 2); hurry = true; await run(200); assert.equal(went, 3);
});

test('work in small steps leaves room for pictures and does all of it', async () => {
  let t = 0, pauses = 0, done = 0; function* work() { for (let i = 0; i < 20; i++) { t += 3; done++; yield; } }
  await inSteps(work(), 7, () => t, async () => { pauses++; }); assert.equal(done, 20); assert.ok(pauses >= 6 && pauses <= 7, String(pauses));
});

test('the coarse ground does not dip into the sea along its edge', () => {
  class BufferAttribute { constructor(a, n) { this.array = a; this.itemSize = n; } }
  class BufferGeometry { constructor() { this.attributes = {}; } setAttribute(k, v) { this.attributes[k] = v; } setIndex(i) { this.index = i; } computeVertexNormals() {} }
  const nx = 61, terrain = { nx, nz: nx, cell: 10 }, W = 600, at = (x, z) => (x < 0 || x > W || z > 0 || z < -W ? 0 : 90);
  const { geometry } = groundGeometry({ BufferAttribute, BufferGeometry }, { terrain, at }, 1.5), p = geometry.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) assert.ok(p[i + 1] > 130, `${p[i]} ${p[i + 2]}: ${p[i + 1]}`);
});

test('finer ground that never answers is left out after its time, counted from when it is asked for', { timeout: 20000 }, async () => {
  const dir = new URL('../../site/v3/', import.meta.url), asked = []; let go; const before = new Promise((ok) => { go = ok; });
  const read = async (path) => { asked.push(path); if (/lasercity\/near/.test(path)) return new Promise(() => {}); const b = await readFile(new URL(path, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  let first = null; const all = loadLaserGround(read, 'whole', { first: (f) => { first = f; }, before, limit: 60 });
  await new Promise((ok) => setTimeout(ok, 1500)); assert.ok(first, 'the ground itself is in'); assert.ok(!asked.some((p) => /near/.test(p)), 'not asked for yet');
  go(); const files = await all; assert.ok(files.plain && !files.has('near')); assert.ok(asked.some((p) => /near/.test(p)));
});
