/* Traffic: no two cars touch, nothing locks up, every device agrees, and people in junctions are given way to. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTraffic, LEN, WIDTH, PARKED, LANE, BOX } from '../../site/v3/game/traffic/cars.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { NET, KIND, RULES } from '../../site/v3/game/core/const.js';
import * as grid from '../../site/v3/game/stubs/world.js';
import * as city from '../../site/v3/game/world/index.js';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const town = await grid.loadWorld(), sf = await city.loadWorld({ base, read }), sfWorld = city.createWorld(sf);
const small = (o = {}) => createTraffic({ graph: town.graph, world: grid.createWorld(town), session: makeSession({ seed: 5, density: 1, ...o }) });
const big = (o = {}) => createTraffic({ graph: sf.graph, world: sfWorld, routes: sf.routes, session: makeSession({ seed: 7, density: 3, ...o }) });
const run = (t, n, each) => { for (let k = 0; k < n; k++) { t.step([]); if (each) each(k); } };

/// Pairs of cars whose bodies touch, within one level.
function touching(t) {
  const { C, kind } = t.debug, { x, y, z, h, st } = C, cell = new Map(), out = [];
  const hit = (i, j) => {
    if (Math.abs(y[i] - y[j]) > 3) return false; const dx = x[j] - x[i], dz = z[j] - z[i];
    const half = (k, a, b) => LEN[kind[k]] / 2 * Math.abs(a * Math.cos(h[k]) + b * Math.sin(h[k])) + WIDTH[kind[k]] / 2 * Math.abs(b * Math.cos(h[k]) - a * Math.sin(h[k]));
    for (const k of [i, j]) for (const [a, b] of [[Math.cos(h[k]), Math.sin(h[k])], [-Math.sin(h[k]), Math.cos(h[k])]]) if (Math.abs(dx * a + dz * b) >= half(i, a, b) + half(j, a, b)) return false;
    return true;
  };
  for (let i = 0; i < t.n; i++) {
    if (st[i] === PARKED) continue; const a = Math.floor(x[i] / 14), b = Math.floor(z[i] / 14);
    for (let u = a - 1; u <= a + 1; u++) for (let w = b - 1; w <= b + 1; w++) for (const j of cell.get(u * 100003 + w) || []) if (hit(i, j)) out.push([i, j]);
    const k = a * 100003 + b; if (!cell.has(k)) cell.set(k, []); cell.get(k).push(i);
  }
  return out;
}

test('1,800 cars in the real city: none touch, none jump, none stand for two minutes', () => {
  const MIN = Number(process.env.TRAFFIC_MINUTES || 6), t = big(), { C } = t.debug, still = new Int32Array(t.n), was = Int32Array.from(C.st); let most = 0, ms = 0; assert.ok(t.n >= 1800);
  for (let k = 0; k < MIN * 600; k++) {
    const a = performance.now(); t.step([]); ms += performance.now() - a;
    for (let i = 0; i < t.n; i++) {
      const go = C.st[i] === LANE || C.st[i] === BOX; still[i] = go && C.v[i] < 0.1 ? still[i] + 1 : 0; most = Math.max(most, still[i]);
      assert.ok(Math.hypot(C.x[i] - C.x0[i], C.z[i] - C.z0[i]) < 2.6, `car ${i} jumped at ${k}`);
      if (was[i] !== PARKED && C.st[i] === PARKED) { const e = t.homes.road[C.home[i]] >> 1, n = sfWorld.nearestRoad(C.x[i], C.z[i], 60); assert.ok(n, `car ${i} vanished away from edge ${e}`); assert.ok(Math.hypot(n.x - C.x[i], n.z - C.z[i]) > sf.graph.edgeHalfW[n.edge], `car ${i} vanished on the street`); }
      was[i] = C.st[i];
    }
    if (k % 5 === 0) assert.deepEqual(touching(t), [], `cars touch at step ${k}`);
  }
  assert.ok(most < 1200, `a car stood for ${most / 10} s`); assert.ok(ms / (MIN * 600) < 4, `${(ms / (MIN * 600)).toFixed(2)} ms a step`);
  let n = 0; for (let i = 0; i < t.n; i++) if (C.v[i] > 1) n++; assert.ok(n > 700, `${n} moving`);
});
test('two devices agree, and a late joiner picks up from a snapshot', () => {
  const a = big({ density: 1 }), b = big({ density: 1 }), ev = { seq: 1, tick: 0, from: 3, type: NET.BLOCK_ON, payload: { node: sf.graph.edgeB[sf.routes[0].edges[2][0]], player: 3, edge: 0 } };
  run(a, 500); a.near(0, 0, 1e6, []); a.net.curve(a.net.laneOff[a.lines[0].loop[0]], a.net.laneOff[a.lines[0].loop[1]]); run(b, 500); assert.equal(a.hash(), b.hash());
  a.step([ev]); b.step([ev]); run(a, 100); run(b, 100);
  const c = big({ density: 1 }); c.load(Float64Array.from(JSON.parse(JSON.stringify(Array.from(a.save()))))); assert.equal(c.hash(), a.hash());
  for (let k = 0; k < 1500; k++) { a.step([]); b.step([]); c.step([]); if (k % 50 === 0) { assert.equal(b.hash(), a.hash(), `twin at ${k}`); assert.equal(c.hash(), a.hash(), `joiner at ${k}`); } }
  assert.notEqual(a.hash(), big({ density: 1, seed: 8 }).hash()); assert.throws(() => big({ density: 2 }).load(a.save()));
});
test('density: none leaves only the buses, and the town has no buses', () => { assert.equal(big({ density: 0 }).n, big({ density: 0 }).buses); assert.equal(small().n, 300); assert.equal(small({ density: 0 }).n, 0); });

const NODE = 4 * 9 + 4, say = (type, player = 0, node = NODE) => ({ seq: 1, tick: 0, from: player, type, payload: { node, player } });
/// Cars inside a junction's box, by id.
const inside = (t, node = NODE) => (t.junctions.peek(t.net.boxOf[node]) || []).map((o) => o.car).filter((i) => t.debug.C.st[i] === BOX);
test('blocking: every arm holds, cars creep after 12 s, a Waymo never does', () => {
  let held = 0, crept = 0, waymos = 0;
  for (let seed = 1; seed < 9; seed++) {
    const t = small({ seed }), { C, kind } = t.debug; run(t, 300); t.step([say(NET.BLOCK_ON)]); let before = new Set(inside(t));
    run(t, 1500, (k) => { const now = inside(t); for (const i of now) if (!before.has(i)) { if (k > 30) { assert.notEqual(kind[i], KIND.WAYMO, 'a Waymo drove at a person'); assert.ok(k >= 119, `entered after ${k} steps`); assert.ok(C.v[i] < 2.5, `at ${C.v[i]}`); crept++; } } before = new Set(now); const h = t.heldAt(NODE); held = Math.max(held, h.cars + h.waymos); waymos = Math.max(waymos, h.waymos); });
    t.step([say(NET.VACATE)]); run(t, 900); assert.equal(t.heldAt(NODE).cars + t.heldAt(NODE).waymos, 0); assert.deepEqual(touching(t), []);
  }
  assert.ok(held > 0 && crept > 0 && waymos > 0, `${held} held, ${crept} crept, ${waymos} Waymos`);
});
test('a skater passing through makes cars brake only as hard as the road allows', () => {
  const t = small({ seed: 3 }), { C } = t.debug; run(t, 300); let hardest = 0;
  for (let k = 0; k < 1200; k++) { t.step(k % 60 === 0 ? [say(NET.OCCUPY, 1, NODE + (k / 60) % 3)] : k % 60 === 15 ? [say(NET.VACATE, 1, NODE + ((k - 15) / 60) % 3)] : []); for (let i = 0; i < t.n; i++) hardest = Math.min(hardest, C.acc[i]); if (k % 5 === 0) assert.deepEqual(touching(t), []); }
  assert.ok(hardest > -11, `${hardest} m/s2`);
});
test('people: one junction each, late messages ignored, bad ones harmless', () => {
  const t = small(), J = t.junctions, lv = (n) => J.level[t.net.boxOf[n]];
  t.step([say(NET.OCCUPY, 1, 5), say(NET.OCCUPY, 1, 6), say(NET.VACATE, 1, 5)]); assert.deepEqual([lv(5), lv(6)], [0, 1]);
  t.step([say(NET.BLOCK_ON, 1, 6), say(NET.OCCUPY, 2, 6)]); assert.equal(lv(6), 2); t.step([say(NET.BLOCK_OFF, 1, 6)]); assert.equal(lv(6), 1); t.step([say(NET.VACATE, 1, 6)]); assert.equal(lv(6), 1); t.occupy(1e6, 7); t.step([say(NET.VACATE, 2, 6)]); assert.deepEqual([lv(6), lv(7)], [0, 1]); t.vacate(1e6, 7); assert.equal(lv(7), 0);
  t.step([say(NET.OCCUPY, 1, -4), say(NET.OCCUPY, 1, 1e9), say(NET.OCCUPY, 'x', 3), { seq: 1, tick: 0, type: NET.OCCUPY, payload: { node: 3, player: 1 } }, { seq: 1, tick: 0, from: 0, type: 'BLOCK_ON' }, { type: 'NOPE' }]); assert.equal(J.people().length, 0);
});
test('a driver who loses patience goes round a blocker, never through them', () => {
  let crept = 0; const nx = town.graph.nodeX[NODE], nz = town.graph.nodeZ[NODE];
  for (const [ox, oz] of [[0, 0], [2.5, 1.5]]) for (let seed = 1; seed < 7; seed++) {
    const t = small({ seed, density: 2 }), { C, kind } = t.debug, x = nx + ox, z = nz + oz; run(t, 300); const e = say(NET.BLOCK_ON); e.payload = { node: NODE, x, z }; t.step([e]);
    run(t, 1200, () => { for (const i of inside(t)) if (C.creep[i]) { crept++; const dx = x - C.x[i], dz = z - C.z[i], c = Math.cos(C.h[i]), s = Math.sin(C.h[i]); assert.ok(Math.abs(dx * c + dz * s) > LEN[kind[i]] / 2 + 0.4 || Math.abs(dz * c - dx * s) > WIDTH[kind[i]] / 2 + 0.4, `car ${i} touches them, seed ${seed}`); } });
    const u = small({ seed, density: 2 }); u.load(t.save()); assert.deepEqual(u.junctions.people(), t.junctions.people()); assert.equal(u.hash(), t.hash());
  }
  assert.ok(crept > 0); const t = small(); t.step([{ ...say(NET.BLOCK_ON), payload: { node: NODE, x: 1e9, z: 'q' } }]); assert.deepEqual([t.junctions.people()[0].x, t.junctions.people()[0].z], [nx, nz]);
});
test('a player cannot move someone else by naming them', () => {
  const t = small(), J = t.junctions, lv = (n) => J.level[t.net.boxOf[n]]; t.occupy(1e6, 7); t.step([say(NET.BLOCK_ON, 1, 6)]);
  t.step([1, 1e6].flatMap((player) => [NET.VACATE, NET.BLOCK_OFF].map((type) => ({ seq: 1, tick: 0, from: 2, type, payload: { player } })))); assert.deepEqual([lv(6), lv(7)], [2, 1]);
  t.step([{ seq: 1, tick: 0, from: 2, type: NET.OCCUPY, payload: { node: 5, player: 1 } }]); assert.deepEqual([lv(5), lv(6)], [1, 2]);
});
test('buses serve every stop of every hill run', () => {
  const t = big({ density: 0 }); assert.equal(t.lines.length, sf.routes.filter((r) => !r.of).length, 'one line for a road, none for a run between its checkpoints'); const seen = new Set(), o = {};
  run(t, 9000, () => { for (let b = 0; b < t.buses; b++) { t.bus(b, o); if (o.open) { const q = t.lines[o.line].stops[o.stop]; assert.ok(Math.hypot(o.x - q.x, o.z - q.z) < 14, 'doors open away from the stop'); seen.add(o.line + '/' + o.stop); } } });
  assert.equal(seen.size, t.lines.reduce((a, l) => a + l.stops.length, 0));
  for (const l of t.lines) { const low = l.stops.find((q) => q.end === 'low'), top = l.stops.find((q) => q.end === 'top'); assert.ok(top.y > low.y + 10, `${l.id}: ${low.y} to ${top.y}`); }
});
test('cars feel the wetness of the hour, counted from the start of the wetness file', () => {
  const asked = [], w = { ...grid.createWorld(town), wet: { startMin: 1080 }, wetAt: (e, s, m) => { asked.push(m); return m < 300 ? 8 : 90; } };
  RULES.weather = true; let t; try { t = createTraffic({ graph: town.graph, world: w, session: makeSession({ seed: 5, density: 1, todStartMin: 1290 }) }); run(t, 300); } finally { RULES.weather = false; }
  assert.ok(asked.length > 200); assert.ok(asked.every((m) => m >= 210 && m < 211), `asked for minute ${asked[0]}`); assert.equal(Math.max(...t.debug.C.wet), 8);
});
test('view: moves smoothly between steps and near leaves out parked cars', () => {
  const t = small(), a = {}, b = {}, ids = []; run(t, 200); t.near(400, 400, 1e5, ids); assert.ok(ids.length > 100 && ids.length < 300); for (const i of ids) { assert.equal(t.view(i, 1, a).parked, false); t.view(i, 0.5, b); assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1.5 && Number.isFinite(b.y)); }
  assert.deepEqual(ids, [...ids].sort((p, q) => p - q));
});

test('a curve made anew after the memory for curves was full is the same curve', () => {
  const { net } = small(), pick = (c) => ({ ...c, hit: 0 }), a = net.curve(0, 1), was = structuredClone(pick(a)); let made = 1;
  for (let i = 0; i < net.nLanes && made < 7000; i++) for (let j = 0; j < net.nLanes && made < 7000; j++, made++) net.curve(i, j);
  const b = net.curve(0, 1); assert.ok(made > 3000); assert.notEqual(b, a, 'the online server has no room for all of them'); assert.deepEqual(structuredClone(pick(b)), was); assert.equal(net.crosses(b, net.curve(2, 3), false), net.crosses(a, net.curve(2, 3), false));
});
