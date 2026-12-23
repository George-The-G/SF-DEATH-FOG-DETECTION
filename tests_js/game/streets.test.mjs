/* The streets as the map draws them (city/streets.js): one surface, the one the skater rides on. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadStreets, createRoadSurface } from '../../site/v3/game/world/roads.js';
import { streetArrays, runStreets } from '../../site/v3/city/streets.js';

const base = new URL('../../site/v3/', import.meta.url), EX = 1.5;
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const { graph: g, routes } = await loadStreets({ base, read }), A = streetArrays(g, routes, EX), road = createRoadSurface(g);

test('loadStreets reads the files once', async () => { assert.equal((await loadStreets({ base, read })).graph, g); });

test('every street is drawn, end to end, at the height it is ridden on', () => {
  const nV = A.pos.length / 3, used = new Uint8Array(nV); for (const b of A.blocks) for (const i of b) { assert.ok(i < nV); used[i] = 1; }
  assert.ok(used.every((v) => v) && A.pos.every(Number.isFinite));
  let v = 0, far = 0, n = 0;
  for (let e = 0; e < g.nEdges; e++) {
    if (g.edgeFlags[e] & 2) continue;
    const a = g.polyOff[e], b = g.polyOff[e + 1] - 1; assert.ok(Math.abs(A.pos[v * 3] - g.px[a]) < 1e-3 && Math.abs(A.pos[v * 3 + 2] - g.pz[a]) < 1e-3);
    let p = a;
    for (;; v += 2) { // both kerbs of each kept point
      while (Math.abs(g.px[p] - A.pos[v * 3]) + Math.abs(g.pz[p] - A.pos[v * 3 + 2]) > 1e-3) { p++; assert.ok(p <= b, `street ${e}`); }
      const y = (A.pos[v * 3 + 1] + A.pos[v * 3 + 4]) / 2 / EX, r = road.at(g.px[p], g.pz[p], 0, 0, g.py[p]); n++; if (Math.abs(r.y - y) > 0.3) far++;
      if (p === b) { v += 2; break; }
    }
  }
  assert.ok(n > 80000 && far / n < 0.002, `${far} of ${n} points off the ridden surface`);
});

test('the wetness of a street comes from its own columns', () => {
  for (let i = 0; i < A.col.length; i += 3) assert.ok(A.col[i] < g.nWet && A.col[i + 1] < g.nWet && A.col[i + 2] >= 0 && A.col[i + 2] <= 1);
});

test('a street with several runs has one line strip that carries them all', () => {
  const { mask, list } = runStreets(g, routes); assert.equal(new Set(list.map((q) => q.e)).size, list.length); assert.equal(list.length, mask.size);
  routes.forEach((r, i) => r.edges.forEach(([e]) => assert.ok(mask.get(e) >> i & 1)));
  assert.ok([...mask.values()].some((m) => m & (m - 1)), 'some streets are shared');
  const at = new Map(), dir = new Map(); // shared streets are ridden the same way by all their runs, so the lines keep their side
  for (const r of routes) for (const [e, d] of r.edges) { if (dir.has(e)) assert.equal(dir.get(e), d); dir.set(e, d); }
  for (let k = 0; k < A.line.run.length; k += 4) at.set(A.line.run[k + 1], (at.get(A.line.run[k + 1]) || 0) + 1);
  assert.deepEqual([...at.keys()].sort((a, b) => a - b), [...new Set(mask.values())].sort((a, b) => a - b));
});

test('the wetness figures of a run read every column of the run in ribbons.bin, both sides, as they always have', async () => {
  const b = await read(new URL('data/ribbons.bin', base)), dv = new DataView(b), S = dv.getUint32(4, true), pad = (n) => Math.ceil(n / 4) * 4, mask = 24 + S * 24 + pad(S * 2), cls = mask + pad(S * 2) + pad(S);
  routes.forEach((r, i) => {
    const want = []; for (let k = 0; k < S; k++) if (dv.getUint16(mask + k * 2, true) >> i & 1 && !dv.getUint8(cls + k)) want.push(k);
    assert.deepEqual(r.wetCols.flat().sort((p, q) => p - q), want, r.id); assert.ok(want.length > 200);
  });
});
