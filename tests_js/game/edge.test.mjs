/* What edges a level's road (world/edge.js): curbs, marker posts and turnouts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { readyLevel } from '../../site/v3/game/world/level.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createEdge, clearTurnouts, CURB_LAT, POST_OUT } from '../../site/v3/game/world/edge.js';

const BASE = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base: BASE, dataDir: 'game/tracks/tuna-canyon/', buildings: null, read }), g = data.graph;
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

/// m from a place to the outline of a parked car.
const toCar = (c, x, z) => { const u = (x - c.x) * Math.cos(c.h) + (z - c.z) * Math.sin(c.h), v = (z - c.z) * Math.cos(c.h) - (x - c.x) * Math.sin(c.h); return Math.hypot(Math.max(0, Math.abs(u) - c.halfL), Math.max(0, Math.abs(v) - c.halfW)); };

test('a curb stops before a parked car and goes on behind it', () => {
  const [e, side, a, b] = data.edge.curbs.toSorted((p, q) => q[3] - q[2] - p[3] + p[2])[0], w = createWorld(data), P = {}; w.along(e, (a + b) / 2, side * (g.edgeHalfW[e] + 1.2), P);
  const car = { x: P.x, z: P.z, h: Math.atan2(P.tz, P.tx), halfL: 2.2, halfW: 0.9 }, whole = make({ ...data.edge, curbs: [[e, side, a, b, 15]] }).w.edge.curbs; assert.equal(whole.length, 1);
  w.endZones = [{ cars: [car] }]; createEdge(w, { ...data.edge, curbs: [[e, side, a, b, 15]] }); assert.equal(w.edge.curbs.length, 2);
  for (const l of w.edge.curbs) { assert.ok(l.length > 1); for (const p of l) assert.ok(toCar(car, p.x, p.z) >= 1.5); }
  w.along(e, (a + b) / 2, side * (g.edgeHalfW[e] + CURB_LAT + 0.02), P); assert.equal(w.meet(P.x, P.z, 0.35, {}, P.y, 0).hits, 0, 'nor does it stop anybody there');
});

for (const { id } of JSON.parse(await readFile(new URL('../../site/v3/game/tracks/catalog.json', import.meta.url), 'utf8')).tracks.filter((t) => existsSync(new URL(`../../site/v3/game/tracks/${t.id}/edge.json`, import.meta.url)))) test(`${id}: no post or curb stands in or against a parked car`, async () => {
  const d = await loadWorld({ base: BASE, dataDir: `game/tracks/${id}/`, buildings: null, read }); d.routes = d.routes.map(makeRoute); const { world: w } = readyLevel({ createWorld }, d), cars = w.endZones.flatMap((q) => q.cars);
  assert.ok(cars.length && w.edge.posts.length); for (const p of [...w.edge.posts, ...w.edge.curbs.flat()]) for (const c of cars) assert.ok(toCar(c, p.x, p.z) >= 1.5, `${p.x}, ${p.z}`);
});

test('a minor street with curbs along much of it, or with a sidewalk, is one of a town: no marker posts; a mountain road keeps them', async () => {
  const E = await import('../../site/v3/game/world/edge.js'), at = (e, s, lat, o) => Object.assign(o, { x: s, y: 0, z: lat, tx: 1, tz: 0 }), surface = (x, z, a, b, o) => ({ y: 0 });
  const make = (cls, to, walk = 0) => { const world = { walks: { fullAt: (e, side) => (side > 0 ? walk : 0) }, graph: { edgeClass: [cls], edgeLen: [100], edgeHalfW: [4] }, along: at, surface, collide() {} }; E.createEdge(world, { v: 1, curbs: [[0, 1, 0, to, 15]], posts: [[0, -1, 50]], turnouts: [] }); return [world.edge.town(0), world.edge.posts.length]; };
  assert.deepEqual([make(0, 80), make(0, 30), make(1, 80), make(0, 0, 1.5), make(1, 0, 1.5)], [[true, 0], [false, 1], [false, 1], [true, 0], [false, 1]]);
});
