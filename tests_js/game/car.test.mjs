/* Bumper car: crashes throw the car and chain into a pile-up, standing still scores nothing, and replays agree. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as city from '../../site/v3/game/world/index.js';
import * as car from '../../site/v3/game/modes/car.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { angDiff, atan2 } from '../../site/v3/game/core/dmath.js';
import { TICK_HZ } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), routes = sf.routes.map(makeRoute);
function make(density = 3) {
  const world = city.createWorld(sf), session = makeSession({ seed: 7, density, todStartMin: 960 });
  const traffic = createTraffic({ graph: sf.graph, world, routes: sf.routes, session });
  const npc = createNpc({ graph: sf.graph, world, traffic, routes: sf.routes, session });
  return createGame({ parts: { world, graph: sf.graph, session, net: createLoopback(), traffic, npc, createBody, createScore }, mode: car, route: routes[0] });
}
/* up and down the run flat out, swerving into any car close ahead; reverses out when stuck */
function ram(g) {
  const b = g.mode.body.s, r = routes[0], v = {}, m = g.drive || (g.drive = { s: 0, dir: 1, stuck: 0 });
  const here = r.project(b.x, b.z, 0, r.length, {}); m.s = here.s; if (m.s > r.length - 20) m.dir = -1; if (m.s < 20) m.dir = 1;
  let aim = r.at(m.s + m.dir * 15, {}), best = 35;
  for (const id of g.parts.traffic.near(b.x, b.z, 35, [])) { g.parts.traffic.view(id, 0, v); const d = Math.hypot(v.x - b.x, v.z - b.z); if (d < best && d > 3 && Math.abs(angDiff(atan2(v.z - b.z, v.x - b.x), b.h)) < 0.6) { best = d; aim = { x: v.x, z: v.z }; } }
  const a = angDiff(atan2(aim.z - b.z, aim.x - b.x), b.h);
  m.stuck = b.speed < 1 ? m.stuck + 1 : Math.max(0, m.stuck - 1);
  if (m.stuck > 60) { if (m.stuck > 150) m.stuck = 0; return { steer: -90, thr: -127, btn: 0 }; }
  return { steer: Math.max(-127, Math.min(127, Math.round(a * 200))), thr: b.speed > 16 ? 0 : 127, btn: 0 };
}
const run = (g, drive) => { while (!g.mode.done && g.tick < 100 * TICK_HZ) g.step(drive(g)); return g.mode.result; };

test('ramming traffic crashes, flies and scores', () => {
  const g = make(); let air = 0; const r = run(g, (x) => { if (x.mode.body.s.air > 0.5) air++; return ram(x); });
  console.log(r.score, r.rank, JSON.stringify(r.rows), 'air ticks', air);
  assert.ok(r.rows[0][1] >= 3, 'crashes'); assert.ok(air > 60, 'flies'); assert.ok(r.score > 5000);
});
test('a parked car scores nothing', () => { assert.equal(run(make(), () => ({ steer: 0, thr: 0, btn: 0 })).score, 0); });
test('two runs agree, and a saved game carries on the same', () => {
  const a = make(), b = make();
  for (let i = 0; i < 20 * TICK_HZ; i++) { a.step(ram(a)); b.step(ram(b)); }
  assert.equal(a.hash(), b.hash());
  const c = make(); c.load(JSON.parse(JSON.stringify(a.save()))); c.drive = { ...a.drive };
  for (let i = 0; i < 20 * TICK_HZ; i++) { a.step(ram(a)); c.step(ram(c)); }
  assert.equal(a.hash(), c.hash());
});

test('getting out ends the round and keeps the points; not in the count-in, and only once', () => {
  const g = make(); assert.equal(g.mode.leave(), false); while (g.mode.score.total + (g.mode.status.pot || 0) < 300 && g.tick < 40 * TICK_HZ) g.step(ram(g));
  const had = g.mode.score.total + (g.mode.status.pot || 0); assert.ok(had >= 300); assert.equal(g.mode.leave(), true); const r = g.mode.result;
  assert.ok(g.mode.done && r.score >= had, `${r.score} of ${had}`); assert.equal(r.timeMs, 0); assert.equal(r.title, 'Got out'); assert.equal(g.mode.leave(), false);
});

test('jammed on the gas, the car is put back on the street by itself; parked, it is left alone', () => {
  const g = make(0), idle = { steer: 0, thr: 0, btn: 0 }, back = () => g.takeEvents().filter((e) => e.type === 'respawn').length; for (let k = 0; k < 200; k++) g.step(idle); back();
  const { x, z, h } = g.mode.body.s, jam = (thr) => { let n = 0; for (let k = 0; k < 4 * TICK_HZ; k++) { g.mode.body.place(x, z, h, 0); g.step({ steer: 0, thr, btn: 0 }); n += back(); } return n; };
  assert.equal(jam(0), 0); assert.equal(jam(127), 1);
});
