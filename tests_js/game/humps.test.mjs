/* Speed humps (game/world/humps.js): the file, the shape, the street on them, and what a skater, a car and the drawing make of it. Made-up humps on a shipped flat street. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { HUMP, CUSHION, TABLE, GAP, along, across, createHumps, parseHumps, pieces } from '../../site/v3/game/world/humps.js';
import { buildHump } from '../../site/v3/game/render/humps.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createBody as liveBody } from '../../site/v3/game/skater/player.js';
import { STATE } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base, read }), plain = createWorld(data), g = data.graph, P = {};
const file = (list) => { const v = new DataView(new ArrayBuffer(8 + list.length * 12)); v.setUint32(0, 0x55484653, true); v.setUint32(4, list.length, true); list.forEach((q, i) => { const p = 8 + i * 12; v.setInt32(p, Math.round(q.x * 100), true); v.setInt32(p + 4, Math.round(q.z * 100), true); v.setUint8(p + 8, q.kind); v.setUint8(p + 9, q.parts); v.setUint8(p + 10, q.len * 10); v.setUint8(p + 11, Math.round(q.h * 500)); }); return v.buffer; };
let e = 0; for (; e < g.nEdges; e++) if (!(g.edgeFlags[e] & 3) && g.edgeLen[e] > 180 && g.edgeHalfW[e] > 4.5 && g.edgeHalfW[e] < 7 && Math.abs(g.py[g.polyOff[e + 1] - 1] - g.py[g.polyOff[e]]) / g.edgeLen[e] < 0.004) break;
const L = g.edgeLen[e], spot = (s, lat = 0) => { plain.road.along(e, s, lat, P); return { x: P.x, z: P.z, h: Math.atan2(P.tz, P.tx) }; };
const list = [{ ...spot(L * 0.25), kind: HUMP, parts: 1, len: 4.3, h: 0.08 }, { ...spot(L * 0.5), kind: CUSHION, parts: 3, len: 4.3, h: 0.076 }, { ...spot(L * 0.75), kind: TABLE, parts: 1, len: 6.6, h: 0.076 }, { ...spot(3), kind: HUMP, parts: 1, len: 4.3, h: 0.08 }];
const world = createWorld(data), humps = createHumps(world, parseHumps(file(list))), [hump, cushion, table] = humps.list;

test('the file comes back as written, a broken one is refused, and one in a junction is left out', () => {
  const l = parseHumps(file(list)); assert.equal(l.length, 4); assert.ok(Math.abs(l[1].x - list[1].x) < 0.006 && Math.abs(l[1].h - 0.076) < 1e-9 && l[1].parts === 3 && l[2].len === 6.6);
  assert.throws(() => parseHumps(new ArrayBuffer(16)), /bad/); assert.throws(() => parseHumps(file(list).slice(0, -1)), /short/); assert.equal(humps.list.length, 3);
});

test('the slope is that of the height, everywhere on every kind, and nothing jumps', () => {
  const o = [0, 0], p = [0, 0], d = 1e-4; for (const q of humps.list) for (const [f, half] of [[along, q.len / 2 + 0.2], [across, q.hw + 0.2]]) for (let a = -half; a < half; a += 0.013) { f(q, a, o); f(q, a + d, p); assert.ok(Math.abs((p[0] - o[0]) / d - (o[1] + p[1]) / 2) < 0.02, `${q.kind} ${a}`); assert.ok(o[0] >= 0 && o[0] <= 1); }
  assert.equal(along(hump, 0, o)[0], 1); assert.equal(across(hump, 0, o)[0], 1);
});

test('the street rises on a hump, only there, and its normal fits; a cushion has gaps a wheel goes through', () => {
  const at = (w, s, lat) => { const q = spot(s, lat); return w.surface(q.x, q.z, Math.cos(q.h), Math.sin(q.h), {}); }, up = (s, lat) => at(world, s, lat).y - at(plain, s, lat).y;
  assert.ok(Math.abs(up(hump.s, 0) - 0.08) < 1e-6 && Math.abs(up(hump.s, 3) - 0.08) < 1e-6); assert.equal(up(hump.s + 3, 0), 0); assert.equal(up(hump.s, hump.hw + 1), 0); assert.ok(up(hump.s, hump.hw - 0.1) < 0.03);
  const cut = pieces(cushion, cushion.hw); assert.equal(cut.length, 3); const gap = cut[0][1] + GAP / 2; assert.equal(up(cushion.s, gap), 0); assert.ok(up(cushion.s, 0) > 0.07 && up(cushion.s, gap - 1.5) > 0.07); assert.ok(up(table.s + 1.4, 0) > 0.075);
  for (const s of [hump.s - 1.2, hump.s + 0.7]) { const u = at(world, s, 0), d = 0.02, a = at(world, s - d, 0), b = at(world, s + d, 0); assert.ok(Math.abs(u.grade - (b.y - a.y) / (2 * d)) < 0.01); assert.ok(u.onRoad && u.edge === e); }
  assert.ok(Math.abs(humps.over(cushion.x, cushion.z) - 0.076) < 1e-6);
});

/// Straight over the first hump. -> what happened, and the same without it.
function ride(make, w, speed, lat = 1.5) { const b = make(w, 'skater'), q = spot(hump.s - 6 - speed * 0.3, lat); b.place(q.x, q.z, q.h, speed); let fell = false, air = 0, low = 1; const n = Math.round(60 * (12 + speed) / speed); for (let t = 0; t < n; t++) { b.step({ steer: 0, thr: 0, btn: 0 }, { emit() {} }); if (b.s.state === STATE.BAIL) fail(); air = Math.max(air, b.s.air); } function fail() { fell = true; } return { fell, air, low, v: b.s.speed, past: (b.s.x - hump.x) * Math.cos(q.h) + (b.s.z - hump.z) * Math.sin(q.h) }; }
test('nobody falls from rolling straight over one, slow or fast; it costs hardly any speed', () => {
  for (const make of [createBody, liveBody]) for (const v of [2, 4, 7, 11, 15, 20]) { const a = ride(make, world, v), b = ride(make, plain, v); assert.ok(!a.fell, `${make === createBody ? 'sim2' : 'live'} fell at ${v}`); assert.ok(a.past > 2, `${v}: stopped`); assert.ok(b.v - a.v < 0.6, `${v}: ${b.v} ${a.v}`); }
});

test('a car goes over it, and the drawing lies where it is ridden', () => {
  const b = createBody(world, 'car'), q = spot(hump.s - 12, 1.5); b.place(q.x, q.z, q.h, 10); let top = 0; for (let t = 0; t < 120; t++) { b.step({ steer: 0, thr: 0, btn: 0 }, { emit() {} }); top = Math.max(top, b.s.y - plain.surface(b.s.x, b.s.z, 0, 0, {}).y); } assert.ok(top > 0.07);
  for (const h of humps.list) { const pos = [], idx = []; buildHump({ pos, idx, vert: (x, y, z) => pos.push(x, y, z) / 3 - 1 }, h, g, world.road, [[1, 1, 0, 0], [5, 5]]); assert.ok(idx.length / 3 < 560, `${idx.length / 3} triangles`); const V = []; for (let i = 0; i < pos.length; i += 3) V.push(pos.slice(i, i + 3)); assert.ok(idx.every((i) => i < V.length)); const ex = V[0][1] / world.road.at(V[0][0], V[0][2], h.tx, h.tz, h.y).y; for (const [x, y, z] of V) assert.ok(Math.abs(y / ex - world.surface(x, z, h.tx, h.tz, {}, h.y).y) < 0.012, `${h.kind}`); }
});

test('a level with humps.json has them for rider, checker and server alike, under a name of its own', async () => {
  const dir = 'game/tracks/jamison-creek/', { readyLevel } = await import('../../site/v3/game/world/level.js'), bare = await loadWorld({ base, dataDir: dir, buildings: null, read }), at = bare.routes[0].poly[bare.routes[0].poly.length >> 1];
  const mm = [[Math.round(at[0] * 100), Math.round(at[2] * 100), HUMP, 1, 43, 80, 0]], enc = (o) => new TextEncoder().encode(JSON.stringify(o)).buffer;
  const withThem = async (u) => { const s = String(u); if (s.endsWith('/humps.json')) return enc({ v: 1, id: 'abc', humps: mm }); const b = await read(u); return s.endsWith(`${dir}roads.json`) ? enc({ ...JSON.parse(new TextDecoder().decode(b)), humps: 'humps.json' }) : b; };
  const data = await loadWorld({ base, dataDir: dir, buildings: null, read: withThem, keep: false }), [a, b] = [data, bare].map((d) => readyLevel({ createWorld }, d).world); // drawn is off, as on the server
  assert.equal(a.humps.list.length, 1); assert.ok(!b.humps); const q = a.humps.list[0]; assert.ok(Math.abs(a.surface(q.x, q.z, 0, 0, {}, q.y).y - b.surface(q.x, q.z, 0, 0, {}, q.y).y - 0.08) < 1e-6);
  assert.match(data.worldId, /-humps\.abc/); assert.ok(!/humps/.test(bare.worldId));
});
