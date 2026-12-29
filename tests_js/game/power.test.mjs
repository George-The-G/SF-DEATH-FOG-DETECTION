/* High-voltage lines of a level (world/power.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadWorld } from '../../site/v3/game/world/index.js';
import { strands, clearLines } from '../../site/v3/game/world/power.js';

const D = { kind: 'frame', hold: [[-4, 0], [0, 0], [4, 0]], peak: 0 };
const file = { v: 2, designs: [D], towers: [[0, 0, 100, 126, 0, 0], [300, 0, 90, 114, 180, 0], [600, 0, 90, 114, 0, 0]], wires: [[0, 0, 1, 2, 10], [0, 2, 1, 0, 10], [1, 2, 2, 0, 10]] };

test('a wire goes from hold to hold and hangs by its sag in the middle', () => {
  const [s, , next] = strands(file), mid = s[Math.floor(s.length / 2)];
  assert.deepEqual(s[0].map(Math.round), [0, 126, -4]); assert.deepEqual(s.at(-1).map(Math.round), [300, 114, -4]); assert.ok(Math.abs(mid[1] - 110) < 1);
  assert.deepEqual(next[0], s.at(-1)); // the next span goes on from the very same point
});

test('an older file, whose wires had ends of their own, is refused', () => { assert.throws(() => strands({ ...file, v: 1 }), /version 1/); });

test('treetops in the wires and trees in a tower go, low ones and those beside stay', () => {
  const S = { n: 5, x: new Float32Array([150, 150, 150, 1, 5]), z: new Float32Array([-4, -4, 30, 1, 0]), h: new Float32Array([18, 6, 18, 9, 1]) }, world = { surface: (x) => ({ y: 100 - x / 30 }) };
  const out = clearLines(S, world, file); assert.deepEqual([...out.h], [6, 18, 1]); assert.equal(clearLines(S, world, null), S);
});

test('false trees, needles about as high as the tower beside them, go; wide or low trees and needles far from it stay', () => {
  const S = { n: 4, x: new Float32Array([0, 0, 0, 0]), z: new Float32Array([-14, -14, -14, -60]), h: new Float32Array([25, 25, 9, 25]), r: new Float32Array([1.5, 4, 0.8, 1.5]) }, out = clearLines(S, { surface: () => ({ y: 0 }) }, { ...file, wires: [] });
  assert.deepEqual([...out.r].map((v) => +v.toFixed(1)), [4, 0.8, 1.5]);
});

test('a damaged file of the power lines, or one of another version, leaves them out and the level opens', async () => {
  const base = new URL('../../site/v3/', import.meta.url).href, load = (text) => loadWorld({ base, dataDir: 'game/tracks/old-san-marcos/', buildings: null, drawn: true, read: async (u) => { if (text !== null && u.endsWith('/power.json')) return new TextEncoder().encode(text); const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } });
  const warn = console.warn; let said = 0; console.warn = () => { said++; };
  try { for (const bad of ['{"v": 2, "tow', '{"v": 3}', 'null', '']) { const d = await load(bad); assert.equal(d.power, null, bad); assert.ok(d.graph && d.overhead); } assert.equal(said, 4); assert.ok((await load(null)).power.towers.length); } finally { console.warn = warn; }
});

test('Old San Marcos: every wire hangs between two towers and over the road there is room', async () => {
  const f = JSON.parse(await readFile(new URL('../../site/v3/game/tracks/old-san-marcos/power.json', import.meta.url))), r = JSON.parse(await readFile(new URL('../../site/v3/game/tracks/old-san-marcos/routes.json', import.meta.url)));
  assert.ok(f.towers.length > 20); for (const [i, , j, , sag] of f.wires) { assert.ok(f.towers[i] && f.towers[j] && i !== j); assert.ok(sag >= 0); }
  for (const t of f.towers) assert.ok(t[3] - t[2] > 8, 'a tower lower than 8 m');
  const P = r.routes.flatMap((q) => q.poly); let over = 0;
  for (const s of strands(f)) for (const [x, y, z] of s) for (const p of P) if (Math.hypot(p[0] - x, p[2] - z) < 8) { over++; assert.ok(y - p[1] > 6, `a wire ${(y - p[1]).toFixed(1)} m over the road`); }
  assert.ok(over > 0, 'no wire crosses the road');
});
