/* What stops a rider beside a road (game/world/hard.js): made-up lines and trunks on a flat world, then every shipped level: its runs are free, its guard rails hold, and phone and run checker have the same. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { bump, createHard, packTrunks, trunksOf } from '../../site/v3/game/world/hard.js';
import { SAPLING, TRUNK, modelOf, readStand, trunkOf } from '../../site/v3/game/render/trees.js';
import { createBody as realistic } from '../../site/v3/game/skater/player2.js';
import { createBody as first } from '../../site/v3/game/sim/rider.js';
import { EV } from '../../site/v3/game/core/const.js';
import { loadParts } from '../../site/v3/game/wire.js';
import { railEnd } from '../../site/v3/game/world/guard.js';
import { buildCity } from '../../server/relay/city.mjs';
import { loadCity, levels } from '../../server/relay/world.mjs';

const THREE = process.env.THREE_PATH ? await import(pathToFileURL(process.env.THREE_PATH)) : null;
const ids = await levels(true), at = {}; for (const id of ids) at[id] = await loadCity({ level: id });
const site = new URL('../../site/v3/', import.meta.url);
test('a level that lacks a file which says what is solid has another name, for a session too', async () => {
  const F = await loadParts({ stub: ['city', 'roads', 'sky', 'fx', 'entities', 'trafficView', 'camera', 'input', 'menu', 'hud', 'audio'] });
  for (const gone of ['laser.json', 'meta.json']) for (const walls of [true, false]) { const c = await buildCity({ F, base: site.href, level: 'tuna-canyon', walls, read: async (u) => { if (u.endsWith(`/${gone}`)) throw new Error('404'); const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } }); assert.match(c.data.worldId, /-hard1-bare$/, `${gone}, walls ${walls}`); }
});
test('the end of a guard rail that runs out to the ground is solid too', () => {
  const { world: W, data: { graph: g } } = at['tuna-canyon'], o = {}; let n = 0;
  for (let e = 0; e < g.nEdges; e++) for (const { pts } of W.guard.runs(e)) { const a = pts[0], q = railEnd(W, a, pts[1]); if (!q) continue; const x = (a.x + q.x) / 2, z = (a.z + q.z) / 2; n++; assert.ok(W.hard.push(x - a.ox, z - a.oz, x + a.ox, z + a.oz, 0.25, o, a.y).hits); assert.ok((o.x - x) * a.ox + (o.z - z) * a.oz < 0); }
  assert.ok(n > 3);
});
const flat = (street = () => false) => { const w = { surface: (x, z, hx, hz, o) => { o.onRoad = street(x, z); o.y = 0; return o; }, nearestRoad: () => ({}), collide: (x, z, r, o) => { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; } }; createHard(w); return w; };
const stand = (list) => ({ n: list.length, x: list.map((t) => t[0]), z: list.map((t) => t[1]), kind: list.map((t) => t[2]), h: list.map((t) => t[3]) });

test('a line stops from both sides, at any speed, and one who jumps high enough is over it', () => {
  const w = flat(), o = {}; w.hard.line([[-50, 0, 0], [50, 0, 0]], 0.8, 0.1);
  for (const v of [0.05, 0.4, 0.9, 2.5, 3.9]) for (const k of [-1, 1]) { bump(w, 3, k * (0.36 + v / 2), 3, k * (0.36 - v / 2), 0.25, o, 0, 0); assert.ok(o.z * k >= 0.35 - 1e-9, `${v} m in a tick`); assert.ok(o.hits && o.nz * k > 0.99); }
  assert.equal(bump(w, 3, 1, 3, -1, 0.25, o, 0, 0.9).hits, 0); assert.equal(bump(w, 3, 1, 3, -1, 0.25, o, 5, 0).hits, 0, 'on the road above it'); assert.equal(bump(w, 60, 1, 60, -1, 0.25, o, 0, 0).hits, 0, 'past its end');
  bump(w, 0, 0.5, 2, 0.3, 0.25, o, 0, 0); assert.ok(Math.abs(o.x - 2) < 0.05 && Math.abs(o.z - 0.35) < 1e-6, 'along it he keeps his way');
});

test('trunks are solid, bushes and young trees are not, nor is a tree on the street', () => {
  const oak = TRUNK.indexOf(1.35), bush = TRUNK.indexOf(0), w = flat((x) => x > 100), o = {};
  w.hard.trunks(stand([[0, 0, oak, 10], [20, 0, bush, 5], [40, 0, oak, SAPLING - 0.1], [120, 0, oak, 10], [200, 0, 0, 200]])); assert.equal(w.hard.trees, 3);
  const r = trunkOf(oak, 10); assert.ok(r > 0.1 && r < 0.5); bump(w, 0, 2, 0, 0.1, 0.3, o, 0, 0); assert.ok(Math.abs(o.z - 0.3 - r) < 0.01 && o.nz > 0.99);
  for (const x of [20, 40, 120]) assert.equal(bump(w, x, 2, x, 0, 0.3, o, 0, 0).hits, 0, `at ${x} m`);
  w.hard.trunks(null); assert.equal(bump(w, 0, 2, 0, 0.1, 0.3, o, 0, 0).hits, 0);
});

test('a trunk is as thick as it is drawn', { skip: !THREE && 'THREE_PATH not set' }, () => {
  TRUNK.forEach((wide, kind) => { if (!wide) return; const g = modelOf(THREE, kind, true), p = g.attributes.position.array, l = g.attributes.aLimb.array, s = g.attributes.aShade.array; let most = 0; for (let i = 0; i < p.length / 3; i++) if (s[i * 2 + 1] && p[i * 3 + 1] < 0) most = Math.max(most, Math.hypot(l[i * 3], l[i * 3 + 2])); assert.ok(Math.abs(most - wide) < 0.01, `kind ${kind}: drawn ${most}, solid ${wide}`); });
});

test('the file of trees read small has the same trunks as the one that is drawn', () => {
  const dir = new URL('../../site/v3/game/tracks/', import.meta.url), id = ids.find((i) => at[i].world.hard.trees), { stand: s } = JSON.parse(readFileSync(new URL(`${id}/laser.json`, dir))), raw = readFileSync(new URL(`${id}/${s.file}`, dir)), b = raw[0] === 31 && raw[1] === 139 ? gunzipSync(raw) : raw, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), A = trunksOf(buf), B = packTrunks(readStand(buf));
  assert.ok(A.n > 1000); assert.deepEqual(A, B);
});

for (const id of ids) test(`${id}: nothing hard stands in the way of its runs, and the world has one name everywhere`, async () => {
  const { world, data, routes } = at[id], o = {}, q = {}; assert.match(data.worldId, /-hard1$/); assert.equal((await loadCity({ level: id, walls: false })).data.worldId, data.worldId); assert.ok(world.hard.trees > 0);
  for (const r of routes.values()) for (let s = 0; s <= r.length; s += 1) { r.at(s, q); assert.equal(world.hard.push(q.x, q.z, q.x, q.z, 1.5, o, world.surface(q.x, q.z, 0, 0, {}).y).hits, 0, `run ${r.id} at ${s} m`); }
  for (const z of world.endZones) { const c = z.cars[z.mine]; if (!c) continue; const p = { ...world.nearestRoad(c.x, c.z, 50) }; for (let k = 0; k < 40; k++) { const f = k / 40, g = (k + 1) / 40; assert.equal(world.hard.push(p.x + (c.x - p.x) * f, p.z + (c.z - p.z) * f, p.x + (c.x - p.x) * g, p.z + (c.z - p.z) * g, 0.35, o, c.y).hits, 0, 'the way to his car'); } }
});

test('nobody gets through a guard rail: skaters, a car and a bus, slow or fast, along it or straight at it', () => {
  const { world: W, data: { graph: g } } = at['tuna-canyon'], runs = [], P = {}; for (let e = 0; e < g.nEdges; e++) for (const r of W.guard.runs(e)) if (r.pts.at(-1).s - r.pts[0].s > 60) runs.push([e, r]); assert.ok(runs.length > 3);
  for (const [make, kind, back] of [[realistic, 'skater', 1.5], [first, 'skater', 1.5], [first, 'car', 3.8], [first, 'bus', 7.5]]) for (const [v, deg] of [[3, 60], [15, 15], [30, 90]]) {
    const [e, { pts }] = runs[3], p = pts[pts.length >> 1], b = make(W, kind); W.along(e, p.s, 0, P); const h = Math.atan2(P.tz, P.tx), to = Math.atan2(p.oz, p.ox), side = Math.sign(Math.sin(to - h)); b.place(p.x - p.ox * back, p.z - p.oz * back, h + side * deg * Math.PI / 180, v); let hit = false, fell = false;
    for (let t = 0; t < 90; t++) {
      b.step({ steer: 0, thr: 0, btn: 0 }, { cars: null }, (k) => { if (k === EV.WALL_HIT) hit = true; if (k === EV.BAIL) fell = true; });
      for (let i = 0; i + 1 < pts.length; i++) { const A = pts[i], B = pts[i + 1], dx = B.x - A.x, dz = B.z - A.z, u = ((b.s.x - A.x) * dx + (b.s.z - A.z) * dz) / (dx * dx + dz * dz); if (u < 0 || u > 1) continue; const x = b.s.x - A.x - dx * u, z = b.s.z - A.z - dz * u; if (Math.hypot(x, z) < 3) assert.ok(x * A.ox + z * A.oz <= 0, `${kind} at ${v} m/s, ${deg}°, tick ${t}`); }
    }
    assert.ok(hit || fell, `${kind} at ${v} m/s, ${deg}° meets it`); if (kind === 'skater' && v === 30) assert.ok(fell, 'straight at it he falls');
  }
});
