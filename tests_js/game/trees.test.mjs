import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createTrees, guessKind, KINDS } from '../../site/v3/game/render/trees.js';
import * as kinds from '../../site/v3/city/tree_kinds.js';
import { TREES, TREES_BYTES } from '../../site/v3/city/laser_files.js';

const THREE = process.env.THREE_PATH ? await import(pathToFileURL(process.env.THREE_PATH)) : null;

/** 6,000 trees on 2 x 2 km, on flat ground. */
function wood(three = 6000) {
  let s = 7; const rnd = () => ((s = Math.imul(s, 48271) & 0x7fffffff) / 0x7fffffff), T = { x: [], z: [], h: [], r: [] };
  for (let i = 0; i < three; i++) { T.x.push(rnd() * 2000); T.z.push(rnd() * 2000); T.h.push(2 + rnd() ** 3 * 40); T.r.push(1 + rnd() * 5); }
  return { list: T, spot: (i) => (i % 9 ? [T.x[i], 10, T.z[i], T.h[i], T.r[i]] : null), kind: (i) => (i % 3 ? undefined : i % KINDS.length), crowd: () => 20 };
}

test('the list of kinds belongs to the trees file, and names only kinds there are', () => {
  const raw = gunzipSync(readFileSync(new URL(`../../site/v3/${kinds.KINDS}`, import.meta.url)));
  assert.equal(raw.length, kinds.KINDS_BYTES); assert.equal(kinds.KINDS_FOR, TREES, 'the trees file is new: run spikes/pointcloud/tree_kinds.py again'); assert.ok(TREES_BYTES > raw.length * 5);
  assert.ok(raw.every((k) => k === 255 || k < KINDS.length)); assert.ok(raw.filter((k) => k < 255).length > 50000);
});

test('a guess is a kind, and the same one every time', () => {
  for (let i = 0; i < 3000; i++) { const a = [i * 7.5, -i * 3, 1 + i % 50, 1 + i % 9, i % 90], k = guessKind(...a); assert.ok(k >= 0 && k < KINDS.length); assert.equal(k, guessKind(...a)); }
});

test('riding along, no tree appears at a size one can see, and none is missing', { skip: !THREE && 'THREE_PATH not set' }, () => {
  const parent = new THREE.Group(), trees = wood(); let t = 100; const G = createTrees({ THREE, parent, world: { trees }, quality: 'low', now: () => t }), eye = { x: 200, y: 20, z: 1000 };
  for (let i = 0; i < 4000 && G.update(eye, 5); i++) t += .1;
  for (const c of G.group.children) if (c.name === 'trees') { const a = c.geometry.attributes.aMore.array; for (let k = 0; k < c.geometry.instanceCount; k++) assert.ok(t - a[k * 4 + 3] >= .9, 'no more pictures are asked for, and a tree is still growing'); }
  const reach = (h) => 1000 * Math.min(2.3, Math.max(.3, h / 12)), drawn = () => { const m = new Map(); for (const c of G.group.children) if (c.name === 'trees' && c.visible) { const { aTree, aMore } = c.geometry.attributes; for (let k = 0; k < c.geometry.instanceCount; k++) { const [x, y, z, h] = aTree.array.subarray(k * 4, k * 4 + 4), far = Math.hypot(x - eye.x, y - eye.y, z - eye.z) / reach(h), u = Math.min(1, Math.max(0, (far - .62) / .38)); m.set(`${x} ${z}`, (1 - u * u * (3 - 2 * u)) * Math.min(1, (t - aMore.array[k * 4 + 3]) / .9)); } } return m; };
  let before = drawn(), most = 0; assert.ok(before.size > 1500);
  for (let i = 0; i < 300; i++) { // 4 m a step
    eye.x += 4; t += .25; for (let k = 0; k < 12; k++) G.update(eye, 5); const after = drawn();
    for (const [k, g] of after) most = Math.max(most, Math.abs(g - (before.get(k) || 0))); for (const [k, g] of before) if (!after.has(k)) most = Math.max(most, g); before = after;
  }
  assert.ok(most < .06, `a tree changed its size by ${most.toFixed(3)} within 4 m`);
  const seen = new Set(before.keys()); for (let i = 0; i < trees.list.x.length; i++) if (trees.spot(i) && Math.hypot(trees.list.x[i] - eye.x, 10 * 1.5 - eye.y, trees.list.z[i] - eye.z) < .9 * reach(trees.list.h[i])) assert.ok(seen.has(`${Math.fround(trees.list.x[i])} ${Math.fround(trees.list.z[i])}`), `tree ${i} is missing`);
  G.dispose(); assert.equal(parent.children.length, 0);
});

test('from high up the trees have sunk away before the street detail goes', { skip: !THREE && 'THREE_PATH not set' }, () => {
  const G = createTrees({ THREE, parent: new THREE.Group(), world: { trees: wood(500) }, quality: 'low' }); G.update({ x: 1000, y: 2200, z: 1000 }, 1460);
  assert.equal(G.group.children.at(-1).material.isMeshLambertMaterial, true); assert.equal(G.stats().close, 0); G.dispose();
});

test('a page that stays open for hours keeps its trees', { skip: !THREE && 'THREE_PATH not set' }, (ctx) => {
  let ms = 9.99e6; ctx.mock.method(performance, 'now', () => (ms += .01)); // the default clock, past 10,000 s
  const parent = new THREE.Group(), G = createTrees({ THREE, parent, world: { trees: wood(800) }, quality: 'low' }), eye = { x: 1000, y: 20, z: 1000 }; for (let i = 0; i < 400; i++) { ms += 16; G.update(eye, 5); }
  ms += 60000; G.update(eye, 5); const now = performance.now() / 1000; let n = 0;
  for (const c of G.group.children) if (c.name === 'trees') for (let k = 0; k < c.geometry.instanceCount; k++, n++) assert.ok(now - c.geometry.attributes.aMore.array[k * 4 + 3] > .9);
  assert.ok(n > 100); G.dispose();
});
