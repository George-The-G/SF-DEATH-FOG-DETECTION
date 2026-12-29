/* What edges a level's road (world/edge.js): curbs, marker posts and turnouts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createEdge, clearTurnouts, CURB_LAT, POST_OUT } from '../../site/v3/game/world/edge.js';

const BASE = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base: BASE, dataDir: 'game/tracks/tuna-canyon/', buildings: null, read }), g = data.graph; data.edge = JSON.parse(await readFile(new URL('../../site/v3/game/tracks/tuna-canyon/edge.json', import.meta.url))); // not named in roads.json while it waits for George
const make = (file = data.edge) => { const w = createWorld(data), id = createEdge(w, file); return { w, id }; };

test('a level without the file keeps its world as it was', () => {
  const { w, id } = make(null); assert.equal(id, ''); assert.equal(w.edge, null); assert.equal(w.meet, undefined);
});

test('Tuna Canyon has curbs, posts and turnouts on its streets, all beside the asphalt', () => {
  const { w, id } = make(); assert.ok(id); const E = data.edge, sf = {};
  assert.ok(E.curbs.length && E.posts.length && E.turnouts.length);
  for (const [e, side, a, b] of E.curbs) { assert.ok(Math.abs(side) === 1 && a >= 0 && b > a && b <= g.edgeLen[e] + 0.5); }
  for (const line of w.edge.curbs) for (const p of line) assert.ok(!w.surface(p.x + -p.tz * p.side * 0.4, p.z + p.tx * p.side * 0.4, 0, 0, sf, p.y).onRoad, 'a curb stands on the road');
  for (const p of w.edge.posts) assert.ok(!w.surface(p.x, p.z, 0, 0, sf, p.y).onRoad, 'a post stands on the road');
});

test('wheels meet a curb, a jump clears it, and the road beside it is free', () => {
  const { w } = make(), [e, side, a, b] = data.edge.curbs.toSorted((p, q) => q[3] - q[2] - p[3] + p[2])[0], s = (a + b) / 2, P = {}, hw = g.edgeHalfW[e], at = (lat) => { w.along(e, s, side * lat, P); return P; };
  at(hw + CURB_LAT + 0.02); let q = w.meet(P.x, P.z, 0.35, {}, P.y, 0); assert.ok(q.hits > 0); assert.ok((q.x - P.x) * -P.tz * side + (q.z - P.z) * P.tx * side < 0, 'pushed back to the road');
  q = w.meet(P.x, P.z, 0.35, {}, P.y, 0.3); assert.equal(q.hits, 0);
  at(hw - 0.5); q = w.meet(P.x, P.z, 0.35, {}, P.y, 0); assert.equal(q.hits, 0);
});

test('a post stops the rider', () => {
  const [e, side, s] = data.edge.posts[0], { w } = make({ v: 1, curbs: [], posts: [[e, side, s]], turnouts: [] }), P = {};
  w.along(e, s, side * (g.edgeHalfW[e] + POST_OUT - 0.2), P); assert.ok(w.meet(P.x, P.z, 0.35, {}, w.edge.posts[0].y, 0).hits > 0);
  w.along(e, s, 0, P); assert.equal(w.meet(P.x, P.z, 0.35, {}, P.y, 0).hits, 0);
});

test('no tree is left in a turnout, and those elsewhere stay', () => {
  const { w } = make(), [e, side, from, wide, step] = data.edge.turnouts[0], P = {}, Q = {};
  w.along(e, from + (wide.length - 1) * step / 2, side * (g.edgeHalfW[e] + 1.5), P); w.along(e, from, -side * (g.edgeHalfW[e] + 60), Q);
  const S = { n: 2, x: new Float32Array([P.x, Q.x]), z: new Float32Array([P.z, Q.z]), rgb: new Uint8Array([1, 2, 3, 4, 5, 6]) }, out = clearTurnouts(S, w);
  assert.equal(out.n, 1); assert.deepEqual([...out.rgb], [4, 5, 6]);
});
