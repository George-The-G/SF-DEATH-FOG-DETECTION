/* The skaters on every other street: there wherever you are, downhill only, clear of cars, up by bus, and no part of what is scored or compared. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as city from '../../site/v3/game/world/index.js';
import * as roam from '../../site/v3/game/modes/roam.js';
import * as run from '../../site/v3/game/modes/run.js';
import { createCrowd, together, ON, LOOKS, PARADE } from '../../site/v3/game/npc/crowd.js';
import { dressEdge } from '../../site/v3/game/render/dress.js';
import { createAbove } from '../../site/v3/city/above.js';
import { createCrowdView, LEAST } from '../../site/v3/game/render/crowd.js';
import { FILM } from '../../site/v3/game/modes/follow.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { createRideLog, replayRide } from '../../site/v3/game/core/ride.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc, NPC } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { createCitySession } from '../../site/v3/game/net/city.js';
import { STATE } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), world = city.createWorld(sf), route = makeRoute(sf.routes.find((r) => r.id === 'potrero')), g = sf.graph;
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function streets(seed = 5, density = 1, size = 28) {
  const session = makeSession({ seed, density, todStartMin: 1000 }), traffic = createTraffic({ graph: g, session, world, routes: sf.routes });
  for (let i = 0; i < 600; i++) traffic.step([]);
  return { session, traffic, crowd: createCrowd({ graph: g, session, world, traffic, size }) };
}
function game(crowd, mode = roam, seed = 7) {
  const w = city.createWorld(sf), session = makeSession({ seed, density: 1, todStartMin: 960 }), traffic = createTraffic({ graph: g, session, world: w, routes: sf.routes }), npc = createNpc({ graph: g, session, world: w, traffic, routes: sf.routes });
  const parts = { world: w, graph: g, session, net: createLoopback(), traffic, npc, createBody, createScore }; if (crowd) parts.crowd = createCrowd({ graph: g, session, world: w, traffic, size: 24 });
  return createGame({ parts, mode, route });
}
const input = (t) => ({ steer: ((t * 7) % 160) - 80, thr: t % 90 < 30 ? 90 : 0, btn: t % 400 > 370 ? 4 : 0 });

test('on streets all over the city: people around, rolling downhill, on the road, never through a car, never jumping', () => {
  const { traffic, crowd } = streets(), v = {}, car = {}, near = [], q = {}; let rolled = 0, inCar = 0, offRoad = 0, seen = 0, places = 0;
  for (const k of [824, 1557, 3023, 5955, 7421, 8887]) {
    const at = { x: g.nodeX[k], z: g.nodeZ[k], vx: 0, vz: 0, h: 1 }, was = new Map(); places++;
    for (let t = 0; t < 700; t++) {
      traffic.step([]); crowd.step(at); if (t === 0) { assert.ok(crowd.near(at.x, at.z, 210, near).length >= 10, `node ${k}: somebody is there at once`); }
      for (let i = 0; i < crowd.n; i++) {
        crowd.view(i, 1, v); if (v.hidden) continue; seen++; assert.ok(Number.isFinite(v.x + v.y + v.z + v.h + v.speed)); assert.ok(far(v, at) < 285);
        const p = was.get(v.id); if (p) assert.ok(far(v, p) < 2, 'moves on foot or on wheels, never jumps'); was.set(v.id, { x: v.x, z: v.z });
        if (v.npc !== NPC.SKATE) continue; rolled++; if (!world.surface(v.x, v.z, 0, 0, q).onRoad) offRoad++;
        traffic.near(v.x, v.z, 8, near); for (const j of near) { traffic.view(j, 1, car); if (Math.abs(car.y - v.y) > 3) continue; const c = Math.cos(car.h), s = Math.sin(car.h), a = (v.x - car.x) * c + (v.z - car.z) * s, b = (v.z - car.z) * c - (v.x - car.x) * s; if (Math.abs(a) < (car.kind === 2 ? 6.1 : 2.3) && Math.abs(b) < 1.1) inCar++; }
      }
    }
  }
  assert.ok(seen / (700 * places) > 15, 'busy'); assert.ok(offRoad < rolled * 0.01, `${offRoad} of ${rolled} off the road`); assert.ok(inCar < rolled * 0.003, `${inCar} of ${rolled} in a car`);
});

test('every ride goes down: nobody ends one higher than they began', () => {
  const { traffic, crowd } = streets(9), at = { x: g.nodeX[7421], z: g.nodeZ[7421], vx: 0, vz: 0, h: 0 }, v = {}, from = new Map(), low = new Map();
  for (let t = 0; t < 1500; t++) { traffic.step([]); crowd.step(at); for (let i = 0; i < crowd.n; i++) { crowd.view(i, 1, v); if (v.npc !== NPC.SKATE || v.hidden) continue; if (!from.has(v.id)) from.set(v.id, v.y); assert.ok(v.y < (low.get(v.id) ?? 1e9) + 1.6, 'no climbing'); low.set(v.id, Math.min(v.y, low.get(v.id) ?? 1e9)); } }
  assert.ok(from.size > 20); let down = 0; for (const [id, y] of from) if (low.get(id) < y - 1) down++; assert.ok(down > from.size * 0.6);
});

test('they are not all alike: alone and together, looks, stances, slides, and people standing about', () => {
  const { traffic, crowd } = streets(3, 0), at = { x: g.nodeX[5955], z: g.nodeZ[5955], vx: 0, vz: 0, h: 0 }, v = {}, colors = new Set(), stances = new Set(), acts = new Set(), states = new Set(), sizes = new Map();
  for (let t = 0; t < 1500; t++) { traffic.step([]); crowd.step(at); for (let i = 0; i < crowd.n; i++) { crowd.view(i, 1, v); if (v.hidden) continue; assert.ok(v.id >= LOOKS); colors.add(v.color); stances.add(v.stance); states.add(v.state); if (v.move === 'wait') acts.add(v.act); const gr = crowd.debug.C.group[i]; sizes.set(gr, Math.max(sizes.get(gr) || 0, crowd.debug.C.mate[i] + 1)); } }
  assert.ok(colors.size > 8); assert.equal(stances.size, 2); assert.ok(acts.has(1) && acts.has(2)); for (const s of [STATE.RIDE, STATE.SLIDE, STATE.AIR, STATE.STOPPED]) assert.ok(states.has(s), `state ${s}`);
  const n = [...sizes.values()]; assert.ok(n.includes(1) && n.some((k) => k >= 3));
});

test('on foot they go round parked cars and houses', () => {
  const { traffic, crowd } = streets(5), v = {}, hit = {}, dressed = new Map(), parked = (e) => { if (!dressed.has(e)) dressed.set(e, dressEdge(world, e).cars); return dressed.get(e); }; let foot = 0, inCar = 0, inWall = 0;
  for (const q of [crowd.debug.stops[0], crowd.debug.stops[2], { x: g.nodeX[5955], z: g.nodeZ[5955] }]) for (let t = 0; t < 1500; t++) {
    traffic.step([]); crowd.step({ x: q.x, z: q.z, vx: 0, vz: 0, h: 0 }); if (t % 5) continue;
    for (let i = 0; i < crowd.n; i++) {
      const e = crowd.debug.C.e[i]; crowd.view(i, 1, v); if (v.hidden || !v.move) continue; foot++; if (world.collide(v.x, v.z, 0.2, hit, v.y).hits) inWall++;
      for (const [x, , z, tx, , tz] of parked(e)) { const l = Math.hypot(tx, tz), a = ((v.x - x) * tx + (v.z - z) * tz) / l, b = ((v.z - z) * tx - (v.x - x) * tz) / l; if (Math.abs(a) < 2.6 && Math.abs(b) < 1.1) inCar++; }
    }
  }
  assert.ok(foot > 1000); assert.ok(inCar < foot * 0.005, `${inCar} of ${foot} in a parked car`); assert.ok(inWall < foot * 0.02, `${inWall} of ${foot} in a house`);
});

test('at the bottom they walk to the stop, wait, and get on through the front door', () => {
  const { traffic, crowd } = streets(5), stop = crowd.debug.stops[0], at = { x: stop.x, z: stop.z, vx: 0, vz: 0, h: 0 }, v = {}, bus = {}, was = new Map(); let waited = 0, aboard = 0, fast = 0;
  for (let t = 0; t < 9000 && aboard < 2; t++) {
    traffic.step([]); crowd.step(at); const now = new Set();
    for (let i = 0; i < crowd.n; i++) {
      crowd.view(i, 1, v); if (v.hidden) continue; now.add(v.id); const st = crowd.debug.C.st[i], on = st === ON.BOARD && v.rise > 0;
      if (st === ON.WAIT) { waited++; assert.equal(v.move, 'wait'); assert.equal(v.act, 0); assert.ok(crowd.debug.stops.some((q) => far(q, v) < 6), 'at the stop'); }
      if (st === ON.WALK && v.speed > 1.7) fast++;
      was.set(v.id, { on, x: v.x, z: v.z });
    }
    for (const [id, p] of was) if (!now.has(id)) { if (p.on) { let d = 99; for (let b = 0; b < traffic.buses; b++) { traffic.bus(b, bus); d = Math.min(d, Math.hypot(bus.x - p.x, bus.z - p.z)); } assert.ok(d < 6.5, `${d} m from the bus`); aboard++; } was.delete(id); }
  }
  assert.ok(waited > 0, 'somebody waited'); assert.ok(aboard >= 2, 'and got on'); assert.equal(fast, 0);
});

test('the crowd stays with somebody who rides through the city, and is there at once after a jump', () => {
  const { traffic, crowd } = streets(6), at = { x: 0, z: 0, vx: 0, vz: 0, h: 0 }, o = {}, near = []; let least = 99;
  for (let d = 0; d < route.length; d += 0.9) { route.at(d, o); Object.assign(at, { x: o.x, z: o.z, vx: o.tx * 9, vz: o.tz * 9, h: Math.atan2(o.tz, o.tx) }); traffic.step([]); crowd.step(at); if (d > 60) least = Math.min(least, crowd.near(at.x, at.z, 210, near).length); }
  assert.ok(least >= 6, `${least} left`);
  Object.assign(at, { x: g.nodeX[1557], z: g.nodeZ[1557], vx: 0, vz: 0 }); crowd.step(at); assert.ok(crowd.near(at.x, at.z, 210, near).length >= 10);
});

test('a run is the same with and without the crowd', () => {
  const a = game(false, run), b = game(true, run); for (let t = 0; t < 1200; t++) { a.step(input(t)); b.step(input(t)); if (t % 100 === 0) assert.equal(a.hash(), b.hash(), `tick ${t}`); } assert.equal(a.hash(), b.hash());
});

test('save and load: the crowd carries on alike, and a ride where one of them was filmed plays back exactly', () => {
  const a = game(true); for (let t = 0; t < 300; t++) a.step(input(t)); const b = game(true); b.load(JSON.parse(JSON.stringify(a.save())));
  for (let t = 300; t < 900; t++) { a.step(input(t)); b.step(input(t)); } assert.equal(JSON.stringify(a.parts.crowd.save()), JSON.stringify(b.parts.crowd.save())); assert.equal(a.hash(), b.hash());

  const c = game(true), who = {}, crowd = c.parts.crowd, all = together(c.parts.npc, crowd), f = c.mode.film; for (let t = 0; t < 60; t++) c.step(input(0));
  let i = -1; for (let k = 0; k < crowd.n; k++) { crowd.view(k, 1, who); if (who.npc === NPC.SKATE && !who.hidden) { i = 8192 + k; break; } } assert.ok(i >= 8192); const beside = () => { all.view(i, 1, who); c.mode.body.place(who.x - Math.cos(who.h) * 3, who.z - Math.sin(who.h) * 3, who.h, who.speed); };
  for (let t = 0; t < 240 && f.near < 8192; t++) { beside(); c.step(input(0)); } assert.ok(f.near >= 8192, 'one of the crowd can be asked'); assert.ok(f.ask()); assert.equal(f.state, FILM.ASKED);
  const log = createRideLog(); log.begin(c, {}); for (let t = 0; t < 600; t++) { const q = input(t); log.push(q); c.step(q); } const ride = JSON.parse(JSON.stringify(log.file().rides.at(-1)));
  const again = replayRide(game(true), ride); assert.deepEqual(again, { ok: true, ticks: 600, apart: -1 });
});

test('a ride saved before there was a crowd still plays back exactly', () => {
  const a = game(false), log = createRideLog(); log.begin(a, {}); for (let t = 0; t < 600; t++) { const q = input(t); log.push(q); a.step(q); } const ride = JSON.parse(JSON.stringify(log.file().rides.at(-1)));
  const b = game(true); assert.ok(replayRide(b, ride).ok); assert.equal(b.parts.crowd.n, 0);
});

test('one crowd carries on from the map to the street, and the map moves it', () => {
  const s = createCitySession({ F: { createTraffic, createNpc, createBody, createScore }, data: sf, world, density: 0, seed: 4, crowd: 24 }), at = { x: route.start.x, z: route.start.z }, near = [];
  for (let k = 0; k < 60; k++) s.advance(1 / 60, at); const c = s.parts.crowd, before = c.near(at.x, at.z, 210, near).length; assert.ok(before >= 10);
  const C = JSON.stringify(c.save()), gm = s.start({ mode: roam, route }); assert.equal(JSON.stringify(c.save()), C, 'nobody is swapped on the way down'); for (let t = 0; t < 60; t++) gm.step(input(0)); assert.ok(c.near(at.x, at.z, 210, near).length >= 8);
});

test('a slow device draws fewer, nearest first, and gets them back when it is smooth again', () => {
  const crowd = { n: 24, near(x, z, r, out) { out.length = 0; for (let i = 0; i < 24; i++) out.push(i); return out; }, view: (i, a, o) => { o.x = 100 - i; o.z = 0; return o; } }; let drawn = [];
  const view = createCrowdView({ entities: { skater: (p) => drawn.push(p.x) } }), go = (sec, dt) => { for (let t = 0; t < sec; t += dt) { drawn = []; view.draw(crowd, { x: 0, z: 0 }, 1, dt); } };
  go(2, 1 / 60); assert.equal(drawn.length, 24); assert.equal(drawn[0], 77); go(30, 1 / 20); assert.equal(drawn.length, LEAST); go(300, 1 / 60); assert.equal(drawn.length, 24);
});

test('seen from above, a car never wears what a skater wore', () => {
  class Any { constructor() { this.uniforms = { uPx: {}, uA: {} }; } setUsage() {} setAttribute() {} setDrawRange() {} }
  const THREE = { BufferGeometry: Any, ShaderMaterial: Any, Points: Any, Vector3: Any, BufferAttribute: class extends Any { constructor(array) { super(); this.array = array; } } };
  const cars = { n: 3, out: 1, view(i, a, o) { o.x = i; o.y = o.z = 0; o.kind = 0; o.parked = i >= this.out; } }, crowd = { n: 3, view(i, a, o) { o.x = 9 + i; o.y = o.z = 0; o.color = 0xb8432f; o.hat = 1; } }, drawn = [];
  const above = createAbove({ THREE, scene: { add() {} }, entities: { begin() {}, end() {}, skater() {}, vehicle: (p) => drawn.push(p) }, city: { alpha: 1, parts: { traffic: cars, npc: { n: 0 }, crowd } }, heightAt: () => 0, covered: { covered: true, air: 0 }, pixelRatio: () => 1 });
  for (const out of [1, 3, 2]) { cars.out = out; above.update({ x: 0, z: 0 }, 300, 0.1); } assert.equal(drawn.length, 6); for (const p of drawn) assert.ok(!('color' in p) && !('hat' in p));
});

test('with crowds, a parade is rare, long, never sets off in front of the player, and plays back from a save', () => {
  const make = () => { const session = makeSession({ seed: 3, density: 2, todStartMin: 990 }), traffic = createTraffic({ graph: g, world, routes: sf.routes, session }); return { traffic, crowd: createCrowd({ graph: g, session, world, traffic, size: 24, crowds: true }) }; };
  const a = make(), { C } = a.crowd.debug, stops = a.crowd.debug.stops, had = new Set(), sizes = new Set(); let most = 0, at, saved = null;
  for (let t = 0; t < 36000; t++) {
    const q = stops[1 + (Math.floor(t / 6000) % 3)]; at = { x: q.x, z: q.z, vx: 0, vz: 0, h: 0 }; a.traffic.step([]); a.crowd.step(at); let now = 0;
    for (let i = 0; i < a.crowd.n; i++) {
      const c = a.crowd.debug.C; if (!c.st[i] || !(c.group[i] & 0x40000000)) continue; now++; if (had.has(c.id[i])) continue; had.add(c.id[i]); sizes.add(c.group[i]);
      const d = Math.hypot(c.x[i] - at.x, c.z[i] - at.z), on = (c.x[i] - at.x) / d; assert.ok(d >= (on > 0.4 ? 130 : on > -0.6 ? 65 : 40), `one appeared ${d.toFixed(0)} m away`);
    }
    most = Math.max(most, now);
    if (now > 10 && !saved) saved = { traffic: a.traffic.save(), crowd: a.crowd.save(), at };
  }
  assert.ok(most > 15 && most <= PARADE.most, `${most} at once`); assert.ok(sizes.size <= 6, `${sizes.size} parades in an hour`);
  const b = make(), c = make(); for (const p of [b, c]) { p.traffic.load(saved.traffic); p.crowd.load(saved.crowd); for (let t = 0; t < 600; t++) { p.traffic.step([]); p.crowd.step(saved.at); } }
  assert.deepEqual(b.crowd.save(), c.crowd.save()); assert.ok(b.crowd.n === 24 + PARADE.most);
});
