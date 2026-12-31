/* Crazy bus: a whole shift on the real city with a scripted driver, fares, the clock, and every device agreeing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as mode from '../../site/v3/game/modes/bus_crazy.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/stubs/sim.js';
import * as city from '../../site/v3/game/world/index.js';
import { EV } from '../../site/v3/game/core/const.js';
import { driver } from './bus_driver.mjs';
import { setUnits } from '../../site/v3/game/core/units.js';
setUnits('metric'); // the words expected here are in metres; units.test.mjs has both

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), routes = sf.routes.map(makeRoute);
function newGame(routeId = 'potrero', seed = 5, density = 1) {
  const world = city.createWorld(sf), route = routes.find((r) => r.id.includes(routeId)) || routes[0];
  const session = makeSession({ seed, density, worldId: sf.worldId }), traffic = createTraffic({ graph: sf.graph, world, routes: sf.routes, session });
  const npc = createNpc({ graph: sf.graph, world, traffic, routes: sf.routes, session });
  return createGame({ parts: { world, graph: sf.graph, session, net: createLoopback(), traffic, npc, createBody, createScore }, mode, route });
}
function run(g, max = 60 * 600, log = null) {
  const drive = driver(sf.graph), ev = []; let t = 0;
  while (!g.mode.done && t++ < max) { const i = drive(g); if (log) log.push({ ...i }); g.step(i); ev.push(...g.takeEvents()); }
  return { ev, t };
}

test('every route has streets to stop on, well apart from each other', () => {
  for (const r of routes) assert.ok(mode.stopSites(sf.graph, r).length > 40, r.id);
});

test('stop by riders, take them there: fare paid, time bought, posts follow', () => {
  const g = newGame('potrero', 5, 0), m = g.mode, idle = { steer: 0, thr: 0, btn: 0 }, step = (n) => { const ev = []; for (let k = 0; k < n; k++) { g.step(idle); ev.push(...g.takeEvents()); } return ev; };
  step(200); const people = m.actors.length; assert.ok(people >= 3); assert.equal(m.gates.n, 3); assert.match(m.status.goal, /Pick up \d · \d+ m/);
  const park = () => m.body.place(m.gates.x[0], m.gates.z[0], m.gates.h[0], 0);
  const before = m.status.limitMs; park(); let ev = step(2); assert.ok(ev.some((e) => e.type === EV.PICKUP), 'picked up'); assert.ok(m.status.limitMs > before); assert.equal(m.gates.n, 1); assert.equal(m.actors.length, 2); assert.equal(m.gates.state[0], 1);
  step(150); assert.match(m.status.goal, /Drop off/);
  const had = m.score.total; park(); ev = step(2); const d = ev.find((e) => e.type === EV.DROPOFF); assert.ok(d, 'dropped off'); assert.equal(m.score.total - had, d.b); assert.equal(m.gates.n, 3);
  step(60 * 150); assert.ok(m.done); assert.equal(m.result.rows[0][1], 1);
});

test('a scripted driver gets fares on the real streets', () => { // a clumsy driver: this shows the streets can be driven, not how hard it is
  const out = []; let pick = 0, drop = 0;
  for (const r of routes) {
    const g = newGame(r.id), { ev, t } = run(g), n = (e) => ev.filter((x) => x.type === e).length;
    out.push(`${r.id}: ${n(EV.PICKUP)} pickups, ${n(EV.DROPOFF)} drop-offs, score ${g.mode.result && g.mode.result.score}, ${Math.round(t / 60)} s, ${n(EV.RESPAWN)} respawns`);
    assert.ok(g.mode.done, `${r.id}: the shift ends`); pick += n(EV.PICKUP); drop += n(EV.DROPOFF);
  }
  console.log(out.join('\n'));
  assert.ok(pick >= 4 && drop >= 1, out.join('; '));
});

test('two devices agree, and a saved shift carries on the same', () => {
  const a = newGame(), ins = []; run(a, 2400, ins);
  const b = newGame(); for (const i of ins) b.step(i); assert.equal(b.hash(), a.hash());
  const c = newGame(); for (let k = 0; k < 1300; k++) c.step(ins[k]);
  const d = newGame(); d.load(JSON.parse(JSON.stringify(c.save()))); assert.equal(d.hash(), c.hash());
  for (let k = 1300; k < ins.length; k++) d.step(ins[k]); assert.equal(d.hash(), a.hash());
});

test('idling runs the clock out and the finished bus stays put', () => {
  const g = newGame('potrero', 9, 0); for (let k = 0; k < 64 * 60; k++) g.step({ steer: 0, thr: 0, btn: 0 });
  assert.ok(g.mode.done); assert.equal(g.mode.result.title, 'Shift over'); assert.equal(g.mode.status.limitMs, 60000);
  for (let k = 0; k < 600; k++) g.step({ steer: 0, thr: 0, btn: 0 }); assert.ok(g.mode.body.s.speed < 0.6);
});
