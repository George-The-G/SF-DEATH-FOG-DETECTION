/* Parked cars: where they stand, that one cannot go through them, and that a bus on the boost can. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as city from '../../site/v3/game/world/index.js';
import * as busMode from '../../site/v3/game/modes/bus_crazy.js';
import { createParking } from '../../site/v3/game/world/parking.js';
import { dressEdge } from '../../site/v3/game/render/dress.js';
import { createBody as oldBody } from '../../site/v3/game/sim/rider.js';
import { createBody as newBody } from '../../site/v3/game/skater/player.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { createTraffic, LANE, PARKED } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/stubs/sim.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { BTN, EV } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), g = sf.graph, make = () => { const w = city.createWorld(sf); createParking(w); return w; };
const world = make(), K = world.parking, idle = { steer: 0, thr: 0, btn: 0 }, env = { tick: 0, wetMinute: 0, cars: null };
const some = []; for (let e = 0; e < g.nEdges; e += 9) for (const c of K.on(e)) some.push(c);
/** Cars at the kerb with a clear way to them from the street: [car, x, z, heading to it] from d metres off its street side. */
function fromStreet(d, n) {
  const out = [], hit = {}, sf1 = {};
  for (let k = 0; k < some.length && out.length < n; k += 7) { const c = some[k], q = world.nearestRoad(c.x, c.z, 30); if (!q || Math.abs(c.fy) > 0.08) continue; const dx = q.x - c.x, dz = q.z - c.z, l = Math.hypot(dx, dz); if (l < 3) continue; const x = c.x + dx / l * d, z = c.z + dz / l * d; if (Math.abs(Math.cos(c.h) * dz / l - Math.sin(c.h) * dx / l) < 0.95) continue; world.surface(x, z, 0, 0, sf1); if (sf1.onRoad && !world.meet(x, z, 1.6, hit).hits) out.push([c, x, z, Math.atan2(-dz, -dx)]); }
  return out;
}

test('fewer than before, some streets full and others nearly empty, a few in driveways, none in a road or a house', () => {
  const plain = city.createWorld(sf), sides = [], sfc = {}, hit = {}; let before = 0, now = 0, across = 0;
  for (let e = 0; e < g.nEdges; e += 9) { before += dressEdge(plain, e).cars.length; const n = K.on(e).length; now += n; if (g.edgeLen[e] > 60 && !(g.edgeFlags[e] & 3)) sides.push(n / g.edgeLen[e]); }
  assert.ok(now < before * 0.8 && now > before * 0.5, `${now} of ${before}`); sides.sort((a, b) => a - b); assert.ok(sides[Math.floor(sides.length * 0.9)] > 4 * sides[Math.floor(sides.length * 0.1)]);
  for (const c of some) { const q = world.nearestRoad(c.x, c.z, 40); if (q && Math.abs(Math.cos(c.h) * q.tx + Math.sin(c.h) * q.tz) < 0.5) across++; world.surface(c.x, c.z, 0, 0, sfc); assert.ok(!sfc.onRoad || Math.abs(sfc.y - c.y) > 2); assert.equal(world.collide(c.x, c.z, 0.9, hit).hits, 0); }
  assert.ok(across > some.length * 0.02 && across < some.length * 0.2, `${across} of ${some.length} in driveways`);
});

test('the same cars whichever street is asked first', () => {
  const b = make().parking, list = []; for (let e = 4000; e < 4400; e++) list.push(e); const A = list.map((e) => JSON.stringify(K.on(e))), B = [...list].reverse().map((e) => JSON.stringify(b.on(e))).reverse(); assert.deepEqual(A, B);
});

test('without world.parking everything is as it was', () => {
  const w = city.createWorld(sf); assert.equal(w.parking, undefined); assert.equal(w.meet, undefined); let n = 0; for (let e = 4000; e < 4100; e++) n += dressEdge(w, e).cars.length; assert.ok(n > 100); assert.equal(dressEdge(world, 4200).cars.length, 0);
});

for (const [name, body] of [['new skater', newBody], ['old skater', oldBody]]) test(`${name}: a parked car stops him, slowly he stays up, fast he falls, and he gets away again`, () => {
  const spots = fromStreet(4.2, 40), near = {}; assert.ok(spots.length >= 30); let fell = 0, away = 0;
  for (const [c, x, z, h] of spots) {
    const b = body(world, 'skater'); b.place(x, z, h, 8); let bails = 0; for (let t = 0; t < 240; t++) { env.tick = t; b.step(idle, env, (type) => { if (type === EV.BAIL) bails++; }); K.closest(b.s.x, b.s.z, 0.3, b.s.y, near); assert.ok(near.gap > -0.05, 'inside a car'); } if (bails) fell++;
    const s = body(world, 'skater'); s.place(x, z, h, 2); let slow = 0; for (let t = 0; t < 200; t++) { env.tick = t; s.step(idle, env, (type) => { if (type === EV.BAIL) slow++; }); } assert.equal(slow, 0);
    const from = [s.s.x, s.s.z]; for (let t = 0; t < 900; t++) { env.tick = t; const to = Math.atan2(z - s.s.z, x - s.s.x), d = Math.atan2(Math.sin(to - s.s.h), Math.cos(to - s.s.h)); s.step({ steer: Math.max(-127, Math.min(127, Math.round(d * 120))), thr: t % 70 < 18 ? 80 : 0, btn: t % 70 < 18 && s.s.speed < 4 ? 16 : 0 }, env, () => {}); if (Math.hypot(s.s.x - from[0], s.s.z - from[1]) > 2) { away++; break; } }
  }
  assert.ok(fell > spots.length * 0.8, `${fell} of ${spots.length} fell`); assert.ok(away > spots.length * 0.9, `${away} of ${spots.length} got away`);
});

/* a crazy bus on the real city */
function busGame(w = make(), density = 2) {
  const routes = sf.routes.map(makeRoute), session = makeSession({ seed: 5, density, worldId: sf.worldId }), traffic = createTraffic({ graph: g, world: w, routes: sf.routes, session }), npc = createNpc({ graph: g, world: w, traffic, routes: sf.routes, session });
  return createGame({ parts: { world: w, graph: g, session, net: createLoopback(), traffic, npc, createBody: oldBody, createScore }, mode: busMode, route: routes.find((r) => r.id === 'potrero') });
}
/** Put the bus at x, z heading h with speed v and keep the pedal (and the boost) down for some ticks. */
function charge(G, x, z, h, v, boost, ticks) { const s = G.mode.body.s; G.mode.body.place(x, z, h, v); s.boost = 1; const ev = []; for (let t = 0; t < ticks; t++) { if (boost) s.boost = 1; G.step({ steer: 0, thr: 127, btn: boost ? BTN.BOOST : 0 }); ev.push(...G.takeEvents()); } return ev; }

test('the bus: fast and on the boost it goes through parked cars, without the boost they stop it', () => {
  const G = busGame(make(), 0), W = G.parts.world, P = W.parking; for (let k = 0; k < 400; k++) G.step(idle); let through = 0, held = 0, n = 0;
  for (const [c0, x, z, h] of fromStreet(9.5, 14)) {
    const c = P.on(Math.floor(c0.key / 128))[c0.key % 128]; if (!c || c.gone) continue; n++;
    const run = (boost) => { P.clear(); charge(G, x, z, h, 14, boost, 22); const v = Math.hypot(G.mode.body.s.vx, G.mode.body.s.vz), q = P.loose.find((k) => k.key === c.key); return [v, q ? Math.hypot(q.x - c.x, q.z - c.z) : 0]; };
    const [v1, d1] = run(true), [v0, d0] = run(false); if (v1 > 10 && d1 > 2) through++; if (v0 < 9 && d0 < d1) held++; 
  }
  assert.ok(n >= 8); assert.ok(through >= n * 0.7, `${through} of ${n} went through`); assert.ok(held >= n * 0.7, `${held} of ${n} were stopped`);
});

test('along a full row of parked cars the bus on the boost keeps going', () => {
  const G = busGame(make(), 0), P = G.parts.world.parking, s = G.mode.body.s, p = {}; for (let k = 0; k < 400; k++) G.step(idle); let rows = 0, kept = 0;
  for (let e = 0; e < g.nEdges && rows < 6; e += 3) {
    if (g.edgeFlags[e] & 3 || g.edgeLen[e] < 110 || Math.abs(g.py[g.polyOff[e]] - g.py[g.polyOff[e + 1] - 1]) > g.edgeLen[e] * 0.03 || P.on(e).filter((c) => { const q = world.nearestRoad(c.x, c.z, 20); return q && (c.x - q.x) * -q.tz + (c.z - q.z) * q.tx > 0; }).length < g.edgeLen[e] / 9) continue;
    P.clear(); world.along(e, 12, g.edgeHalfW[e] - 0.2, p); rows++; charge(G, p.x, p.z, Math.atan2(p.tz, p.tx), 15, true, 240); if (Math.hypot(s.x - p.x, s.z - p.z) > 36 && P.loose.length >= 4) kept++;
  }
  assert.ok(rows >= 3, `${rows} rows`); assert.ok(kept >= rows * 0.6, `${kept} of ${rows}`);
});

test('the bus on the boost knocks a moving car off its lane; traffic goes on and waits behind the wreck', () => {
  const G = busGame(make(), 2), T = G.parts.traffic, C = T.debug.C, P = G.parts.world.parking; for (let k = 0; k < 400; k++) G.step(idle); let taken = 0;
  for (let i = 0; i < T.n - T.buses && taken < 6; i++) { if (C.st[i] !== LANE || C.v[i] < 2) continue; const h = C.h[i], x = C.x[i] - Math.cos(h) * 12, z = C.z[i] - Math.sin(h) * 12; charge(G, x, z, h, 18, true, 50); if (C.st[i] === PARKED && P.loose.some((q) => q.id === i)) taken++; }
  assert.ok(taken >= 4, `${taken}`); const saved = JSON.parse(JSON.stringify(G.save()));
  for (let t = 0; t < 3600; t++) G.step(idle); const end = G.hash(); const B = busGame(make(), 2); B.load(saved); for (let t = 0; t < 3600; t++) B.step(idle); assert.equal(B.hash(), end); // the same on another device, from the middle
  let bad = 0; for (let i = 0; i < T.n; i++) if (C.st[i] === LANE) for (const q of P.loose) if (!q.awake && Math.hypot(q.x - C.x[i], q.z - C.z[i]) < 1.5) bad++; assert.equal(bad, 0, 'cars stand in a wreck');
});

test('wrecks come to rest, are cleared once nobody is near, and the street is as it was', () => {
  const w = make(), P = w.parking, c = some.find((q) => Math.abs(q.fy) < 0.05), at = { x: c.x, z: c.z }, me = P.on(Math.floor(c.key / 128))[c.key % 128]; P.hit(me, { x: c.x - 3, z: c.z, vx: 15, vz: 0 }, -1, 0, 15, true, 0); assert.ok(me.gone); assert.equal(P.loose.length >= 1, true);
  for (let t = 0; t < 900; t++) P.step(at); assert.ok(P.loose.every((q) => !q.awake)); const moved = Math.hypot(P.loose[0].x - c.x, P.loose[0].z - c.z); assert.ok(moved > 1 && moved < 60, `${moved}`);
  for (let t = 0; t < 12; t++) P.step({ x: c.x + 500, z: c.z }); assert.equal(P.loose.length, 0); assert.ok(!me.gone);
});
