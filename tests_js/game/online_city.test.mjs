/* The measured San Francisco online: the phone, the server and whoever checks a run make the same city (site/v3/city/made.js).   node --test tests_js/game/online_city.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadParts } from '../../site/v3/game/wire.js';
import { loadWorld } from '../../site/v3/game/world/index.js';
import { loadGround } from '../../site/v3/city/ground.js';
import { filesOf, loadLaser, loadLaserGround } from '../../site/v3/city/laser.js';
import { makeCity, partsOf, PARTS, riddenFiles } from '../../site/v3/city/made.js';
import { DEFAULT, HOSTED, placeOf, withOthers } from '../../site/v3/city/cities.js';
import { loadedWhole, mayReload } from '../../site/v3/game/net/switch.js';
import { cityUrl } from '../../site/v3/game/net/server.js';
import { createCityClock, cityHash } from '../../site/v3/game/net/sync.js';
import { createEventQueue } from '../../site/v3/game/core/events.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { createCrowd } from '../../site/v3/game/npc/crowd.js';
import { makeParts } from '../../server/relay/city.mjs';
import { loadCity } from '../../server/relay/world.mjs';
import { createBody as createRealBody } from '../../site/v3/game/skater/player2.js';
import { startRelay } from '../../server/relay/relay.mjs';

const site = new URL('../../site/v3/', import.meta.url), read = async (p) => { const b = readFileSync(new URL(p, site)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const NAME = DEFAULT.beta, F = await loadParts({ stub: ['city', 'roads', 'sky', 'fx', 'entities', 'trafficView', 'camera', 'input', 'menu', 'hud', 'audio'] });
/* as app.js and city/join.js do it */
async function onPhone(open = read) {
  const land = await loadLaserGround(open, NAME), get = async (p) => land.get(p) || read(p), ground = await loadGround(get, land.get('near')), laser = await loadLaser(read, NAME), files = new Map(ground.files);
  const data = await loadWorld({ base: '', keep: false, buildings: null, read: async (p) => files.get(p) || get(p) }); data.terrain = ground.terrain; return { F, data, ...await makeCity({ F, data, measured: true, fine: land.fine, plain: land.plain, laser, parking: true }) };
}
const phone = await onPhone(), checker = await loadCity({ city: NAME }), relay = await loadCity({ city: NAME, walls: false }), old = await loadCity({ walls: false });
let seed = 7; const rnd = () => (seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0, (seed >>> 0) / 4294967296);
const g = phone.data.graph, spot = () => { const p = Math.floor(rnd() * g.px.length); return [g.px[p] + 60 * (rnd() - 0.5), g.pz[p] + 60 * (rnd() - 0.5), 0.3 + 1.7 * rnd()]; };

test('phone, server and checker give the city the same name, the old city another, and all can be had at once', () => {
  assert.ok(phone.whole); assert.equal(checker.data.worldId, phone.data.worldId); assert.equal(relay.data.worldId, phone.data.worldId); assert.match(phone.data.worldId, /-land\.[0-9a-f]{10}\.[0-9a-f]{10}-laser-\w+-[0-9a-f]{10}\.[0-9a-f]{10}.*-cars$/);
  assert.notEqual(old.data.worldId, phone.data.worldId); assert.match(old.data.worldId, /^[^-]+-[0-9a-f]+$/, 'only its checkpoints are named'); assert.notEqual(old.data.graph, relay.data.graph);
});

test('walls made near a rider push exactly as all of them do, also over the edge of a piece and inside a house', () => {
  const edge = (v, v0) => Math.round((v - v0 + 6) / 256) * 256 + v0 - 6; let hits = 0, deep = 0; const a = {}, b = {}, at = []; for (let i = 0; i < 60000; i++) at.push(spot());
  for (let k = 0; k < 40; k++) for (const e of [-0.4, 0, 1e-9, 0.4]) { const [x, z] = spot(); at.push([edge(x, checker.data.walls.x0) + e, z, 1], [x, edge(z, checker.data.walls.z0) + e, 1]); }
  at.push([NaN, 0, 1], [-1e6, 1e6, 1]); at.sort((p, q) => Math.floor(p[0] / 512) - Math.floor(q[0] / 512) || p[1] - q[1]); // in order, so that a piece is not made anew for every point
  for (const [x, z, r] of at) { const y = rnd() < 0.5 ? phone.world.surface(x, z).y : undefined; phone.world.collide(x, z, r, a, y); checker.world.collide(x, z, r, b, y); assert.deepEqual(b, a); assert.equal(checker.world.roofAt(x, z), phone.world.roofAt(x, z)); if (a.hits) hits++; if (a.hits > 1) deep++; }
  assert.ok(hits > 3000 && deep > 200, `${hits} hits, ${deep} of several walls`);
});

test('the finer ground, which the checker lays only near a rider, is the same to the last digit; without it the city has another name and is not whole', async () => {
  let fine = 0; const a = {}, b = {}; for (let i = 0; i < 40000; i++) { const [x, z] = spot(); assert.ok(Object.is(checker.data.terrain.at(x, z), phone.data.terrain.at(x, z))); phone.world.surface(x, z, 0, 0, a); checker.world.surface(x, z, 0, 0, b); assert.deepEqual(b, a); if (phone.data.terrain.near?.parts(x, z) > 1) fine++; }
  assert.ok(fine > 10000, `${fine} on finer ground`); assert.ok(!relay.data.terrain.near);
  const warn = console.warn; console.warn = () => {}; const { NEAR } = await filesOf(read, NAME), bare = await onPhone(async (p) => { if (p === NEAR) throw new Error('404'); return read(p); }); console.warn = warn;
  assert.equal(bare.whole, false); assert.match(bare.data.worldId, /-land-plain-laser-/); assert.ok(!bare.data.terrain.near);
});

test('sidewalks, driveways and stairways are the same for phone and checker, whatever each looked at first', () => {
  const W = phone.world, at = []; for (let k = 0; k < W.stairs.count; k += 6) for (const f of W.stairs.lay(k)) for (let i = 0; i < f.n; i += 4) at.push([f.x[i], f.z[i], f.y[i]]); const steps = at.length; for (let e = 0; e < g.nEdges; e += 3) for (const o of [-1, 1]) { const p = {}; W.road.along(e, g.edgeLen[e] * rnd(), o * (g.edgeHalfW[e] + 3 * rnd()), p); at.push([p.x, p.z, p.y]); }
  at.sort((p, q) => q[0] - p[0]); let up = 0, stairs = 0; for (const [x, z, y] of at) { const a = W.surface(x, z, 0, 0, {}, y), b = checker.world.surface(x, z, 0, 0, {}, y); assert.deepEqual(b, a); if (a.lift > 0.05) up++; if (a.steps) stairs++; assert.deepEqual(checker.world.collide(x, z, 0.35, {}, y), W.collide(x, z, 0.35, {}, y)); }
  assert.ok(steps > 1000 && stairs > 400 && up > 1000, `${steps} ${stairs} ${up}`); assert.ok(!relay.world.walks && !relay.world.stairs); assert.match(phone.data.worldId, /-walks\.[0-9a-f]{10}-stairs\.[0-9a-f]{10}-humps\.[0-9a-f]{10}-rails\.[0-9a-f]{10}.*-cars$/);
});

test('speed humps lift phone and checker alike; the server only names them', () => {
  const W = phone.world, q = {}; let up = 0; for (const h of W.humps.list) for (let i = 0; i < 12; i++) { W.road.along(h.e, g.edgeLen[h.e] * rnd(), g.edgeHalfW[h.e] * 2 * (rnd() - 0.5), q); if (i > 3) { q.x = h.x + 4 * (rnd() - 0.5); q.z = h.z + 4 * (rnd() - 0.5); }
    const a = W.surface(q.x, q.z, 0, 0, { bump: 0 }), b = checker.world.surface(q.x, q.z, 0, 0, { bump: 0 }); assert.deepEqual(b, a); if (W.humps.over(q.x, q.z, a.y) > 0.03) up++; }
  assert.ok(W.humps.list.length > 1000 && up > 3000, `${W.humps.list.length} ${up}`); assert.ok(!relay.world.humps);
});

test('narrow wheels are held in a rail\'s groove alike for phone and checker; the server has no rails', () => {
  assert.ok(!relay.world.rails); const T = phone.world.rails.tracks; let held = 0; for (let k = 0; k < T.length; k += 5) {
    const t = T[k], i = Math.floor(t.p.length / 2), [a, b] = [t.p[i - 1], t.p[i]], h = Math.atan2(b[1] - a[1], b[0] - a[0]), o = (t.kind ? 1.067 : 1.435) / 2 + 0.07, two = [phone, checker].map((c) => { const w = createRealBody(c.world, 'skater'); w.s.slick = 1; w.place(a[0] - Math.sin(h) * o, a[1] + Math.cos(h) * o, h, 7); let n = 0; for (let q = 0; q < 200; q++) { w.step({ steer: q > 60 ? 40 : 0, thr: 0, btn: q === 100 ? 1 : 0 }, null); if (w.s.rail > 0) n++; } return [...w.save(), n]; });
    assert.deepEqual(two[1], two[0]); if (two[0].at(-1)) held++; } assert.ok(held > 3, `${held} of ${T.length}`);
});

test('the same parked cars for phone and checker, with bus stops kept free', () => {
  const session = makeSession({ seed: 5, density: 1, worldId: phone.data.worldId }), none = { player: 1, send() {}, onOrdered: () => () => {} }, a = makeParts(phone, session, none), b = makeParts(checker, session, none), free = JSON.stringify(b.world.bays); assert.ok(b.world.bays.length > 3);
  createCrowd({ graph: a.graph, session, world: a.world, traffic: a.traffic, size: 10 }); assert.equal(JSON.stringify(a.world.bays), free); // what the skaters around a player make of it
  const at = b.world.bays.flatMap((q) => [...Array(60)].map(() => [q.x + 50 * (rnd() - 0.5), q.z + 50 * (rnd() - 0.5), 0.5])); for (let i = 0; i < 3000; i++) at.push(spot()); at.sort((p, q) => p[0] - q[0]);
  let cars = 0; const p = {}, q = {}, w = {}; for (const [x, z, r] of at) { phone.world.meet(x, z, r, p); checker.world.meet(x, z, r, q); assert.deepEqual(q, p); phone.world.collide(x, z, r, w); if (w.hits !== p.hits) cars++; } assert.ok(cars > 50, `${cars} touched a car`);
});

test('traffic and skaters go the same way on a server without walls', () => {
  assert.deepEqual(checker.world.endZones, phone.world.endZones, 'the cars at the checkpoints'); assert.deepEqual(relay.data.graph.edgeFree, phone.data.graph.edgeFree, 'and the width beside parked cars');
  const session = makeSession({ seed: 9, density: 1, worldId: phone.data.worldId }), run = (c) => { const parts = makeParts(c, session, { player: -1, send() {}, onOrdered: () => () => {} }), q = createEventQueue(), clock = createCityClock(parts, (t, fn) => q.drain(t, fn)), out = []; for (let k = 1; k <= 6; k++) { clock.run(k * 600); out.push(cityHash(parts).join()); } return out; };
  assert.deepEqual(run(relay), run(phone));
});

test('a part of the city: its version is in the name, and without it the city is not whole', async () => {
  const raw = new Uint8Array([1, 2, 3]).buffer, F1 = { X: 'lasercity/x.00aa11bb22.bin', X_BYTES: 3 }, parts = [{ key: 'X', id: 'x', read: (b) => b.byteLength, put() {} }, { key: 'Y', id: 'y' }]; let asked = 0;
  const good = await partsOf(F1, async () => { if (!asked++) throw new Error('once'); return raw; }, { parts }); assert.deepEqual([good.whole, good.list.length, good.list[0].version, good.list[0].what], [true, 1, '00aa11bb22', 3]);
  const warn = console.warn; console.warn = () => {}; const bad = await partsOf(F1, async () => { throw new Error('404'); }, { parts }); console.warn = warn; assert.deepEqual(bad, { whole: false, list: [] });
  const named = await partsOf(F1, () => assert.fail('read'), { parts, ridden: false }); assert.deepEqual([named.whole, named.list[0].version], [true, '00aa11bb22']); assert.equal((await partsOf(F1, async () => raw, { parts: [{ ...parts[0], traffic: true }], ridden: false })).list[0].what, 3);
  const make = (l, files = { FILE: 'lasercity/city.0a.bin', GROUND: 'lasercity/ground.0b.bin' }) => { const data = { worldId: 'a', graph: {} }; return makeCity({ F: { createWorld: () => ({}) }, data, measured: true, laser: { name: 'n', files, walls: () => null, passages: null, parts: async () => l } }).then(() => data.worldId); };
  assert.equal(await make(good), 'a-land-laser-n-0a.0b-x.00aa11bb22'); assert.equal(await make(bad), 'a-land-laser-n-0a.0b');
  assert.equal(await make(bad, { FILE: 'lasercity/city.0c.bin', GROUND: 'lasercity/ground.0b.bin', TREES: 'lasercity/trees.0d.bin' }), 'a-land-laser-n-0c.0b'); // other houses, or another ground: another city
  const files = await filesOf(read, NAME); assert.ok(riddenFiles(files).includes(files.FILE) && riddenFiles(files).includes(files.GROUND) && !riddenFiles(files).includes(files.TREES)); assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length);
});

test('a city that did not load whole is loaded again by itself only once', () => {
  const kept = new Map(), tab = () => ({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }), blocked = () => { throw new Error('blocked'); };
  assert.deepEqual([mayReload(tab), mayReload(tab)], [true, false]); loadedWhole(tab); assert.equal(mayReload(tab), true); assert.equal(mayReload(blocked), false); loadedWhole(blocked);
  assert.equal(mayReload(() => ({ getItem: () => null, setItem() {} })), false); // a browser that forgets
});

test('where one meets others: on beta in its own city, on the normal page in the old one', () => {
  const home = DEFAULT.beta; assert.equal(placeOf(home, true, true), home); assert.equal(placeOf('today', true, true), null); assert.equal(placeOf('some-idea', true, true), null);
  assert.equal(placeOf(DEFAULT.live, false, false), null); assert.equal(placeOf('today', false, false), ''); assert.equal(placeOf(home, true, false), null);
  assert.equal(withOthers('?beta=1&city=today&feat=-parking,x', true, true), '?beta=1&feat=x'); assert.equal(withOthers('?beta=1&feat=-lasercity', true, true), '?beta=1');
  assert.equal(cityUrl('ws://a/relay', 'x'), 'ws://a/relay?city=x'); assert.equal(cityUrl('ws://a/relay', ''), 'ws://a/relay'); assert.equal(cityUrl('', 'x'), '');
});

test('two players in the measured city meet, one in the old city does not see them, and an unknown city is refused', { timeout: 60000 }, async () => {
  const { join } = await import('../../site/v3/game/net/online.js'), server = await startRelay({ port: 0, check: false, density: 0, log: () => {} }), url = `ws://127.0.0.1:${server.port}/relay`, base = { F, weatherId: relay.weatherId };
  const enter = (c, u, name) => join({ ...base, url: u, data: c.data, world: c.world, name });
  const a = await enter(phone, cityUrl(url, NAME), 'A'), b = await enter(checker, cityUrl(url, NAME), 'B'), c = await enter(old, url, 'C');
  try { await new Promise((r) => setTimeout(r, 200)); assert.deepEqual([a.net.names.size, b.net.names.size, c.net.names.size], [1, 1, 0]); await assert.rejects(enter(phone, url, 'D')); await assert.rejects(join({ ...base, url: cityUrl(url, 'nowhere'), data: phone.data, world: phone.world, name: 'E', timeoutMs: 1500 })); } finally { for (const o of [a, b, c]) o.leave(); await server.close(); }
});
