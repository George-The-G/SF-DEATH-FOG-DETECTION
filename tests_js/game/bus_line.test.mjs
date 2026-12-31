/* Bus line: the real stops on the real streets, the timetable scoring, and every device agreeing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as mode from '../../site/v3/game/modes/bus_line.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createTraffic, createNpc } from '../../site/v3/game/stubs/sim.js';
import * as city from '../../site/v3/game/world/index.js';
import { EV } from '../../site/v3/game/core/const.js';
import { driver } from './bus_driver.mjs';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), routes = sf.routes.map(makeRoute);
function newGame(id = 'potrero', seed = 5) {
  const world = city.createWorld(sf), route = routes.find((r) => r.id.includes(id));
  const session = makeSession({ seed, density: 0, worldId: sf.worldId }), traffic = createTraffic({ graph: sf.graph, session, world }), npc = createNpc({});
  return createGame({ parts: { world, graph: sf.graph, session, net: createLoopback(), traffic, npc, createBody, createScore }, mode, route });
}
const idle = { steer: 0, thr: 0, btn: 0 };
const step = (g, n, ev = []) => { for (let k = 0; k < n; k++) { g.step(idle); ev.push(...g.takeEvents()); } return ev; };
const park = (g, k) => { const s = g.mode.stops[k]; g.mode.body.place(s.x, s.z, Math.atan2(s.tz, s.tx), 0); };

test('ten stops on streets for each line, in timetable order', () => {
  for (const r of routes) {
    if (r.of) continue; const l = mode.lineFor(city.createWorld(sf), r); assert.equal(l.stops.length, 10, r.id); assert.equal(l.line, r.id === 'potrero' ? '19' : '66');
    for (let i = 1; i < 10; i++) assert.ok(l.stops[i].t > l.stops[i - 1].t);
  }
});

test('stopping on time pays, late pays less, a finished line gives a result', () => {
  const g = newGame(), m = g.mode, ev = step(g, 400);
  assert.equal(ev.filter((e) => e.type === EV.PICKUP).length, 1, 'riders board at the first stop'); assert.match(m.status.goal, /Hold|Go|boarding|Doors/);
  for (let k = 1; k < 10; k++) { const had = m.score.total; park(g, k); step(g, 300, ev); assert.ok(m.done || m.score.total > had - 200, `stop ${k}`); }
  assert.ok(m.done); assert.equal(m.result.rows[0][1], '9 of 9'); assert.equal(m.result.rows[1][1], 0); assert.ok(m.score.total > 4000, `${m.score.total}`);
  const late = newGame(); step(late, 400); step(late, 60 * 200); park(late, 1); step(late, 2); assert.match(late.mode.status.goal, /late/);
});

test('passing a stop counts it missed', () => {
  const g = newGame(); step(g, 400); park(g, 2); step(g, 2); assert.match(g.mode.status.goal, /Missed/); step(g, 400); assert.equal(g.mode.status.progress >= 0.2, true);
});

test('a stop pays once, however often the bus creeps out and back', () => {
  const g = newGame(), m = g.mode; step(g, 400); park(g, 1); const ev = step(g, 2), total = m.score.total, s = m.stops[1];
  assert.ok(total > 0);
  for (let k = 0; k < 20; k++) { m.body.place(s.x + 20, s.z, 0, 0); step(g, 3, ev); park(g, 1); step(g, 3, ev); }
  assert.equal(m.score.total, total); assert.equal(ev.filter((e) => e.type === EV.DROPOFF || e.type === EV.PICKUP).length <= 2, true);
});

test('pulling up to a stop close behind the next one does not miss it', () => {
  for (const id of ['potrero', 'ggh-orange']) for (let k = 1; k < 9; k++) {
    const g = newGame(id), m = g.mode, a = m.stops[k], b = m.stops[k + 1], d = Math.hypot(b.x - a.x, b.z - a.z); step(g, 400);
    for (let j = 1; j < k; j++) { park(g, j); step(g, 300); m.body.place(m.stops[j].x + (m.stops[j + 1].x - m.stops[j].x) / 2, m.stops[j].z + (m.stops[j + 1].z - m.stops[j].z) / 2, 0, 0); step(g, 2); }
    m.body.place(a.x + (b.x - a.x) * 12 / d, a.z + (b.z - a.z) * 12 / d, Math.atan2(a.tz, a.tx), 0); step(g, 2); // 12 m past its centre, still in the zone
    assert.doesNotMatch(m.status.goal, /Missed/, `${id} stop ${k}`);
  }
});

test('a parked or runaway bus still reaches the finish panel', () => {
  for (const thr of [0, 127]) {
    const g = newGame(), due = g.mode.stops[9].t; let k = 0;
    while (!g.mode.done && k < 60 * (due + 90)) { g.step({ steer: 0, thr, btn: 0 }); g.takeEvents(); k++; }
    assert.ok(g.mode.done, `thr ${thr}`); assert.equal(g.mode.result.rank, 'D');
  }
});

test('two devices agree, and a saved trip carries on the same', () => {
  const run = (g, ins, n) => { const d = driver(sf.graph); for (let k = 0; k < n; k++) { const i = d(g); ins.push({ ...i }); g.step(i); } };
  const a = newGame(), ins = []; run(a, ins, 2400);
  const b = newGame(); for (const i of ins) b.step(i); assert.equal(b.hash(), a.hash());
  const c = newGame(); for (let k = 0; k < 1300; k++) c.step(ins[k]);
  const d = newGame(); d.load(JSON.parse(JSON.stringify(c.save()))); for (let k = 1300; k < ins.length; k++) d.step(ins[k]); assert.equal(d.hash(), a.hash());
});

test('a scripted driver reaches stops on both lines', () => {
  for (const id of ['potrero', 'ggh-orange']) {
    const g = newGame(id), d = driver(sf.graph); let t = 0, ev = []; while (!g.mode.done && t++ < 60 * 360) { g.step(d(g)); ev.push(...g.takeEvents()); }
    const n = (e) => ev.filter((x) => x.type === e).length; console.log(id, 'boardings', n(EV.PICKUP), 'progress', g.mode.status.progress, 'score', g.mode.score.total, 'respawns', n(EV.RESPAWN), g.mode.done ? 'finished' : 'not finished');
    assert.ok(g.mode.status.progress >= 0.2, id);
  }
});

test('getting out half way keeps the points of the stops made', () => {
  const g = newGame(), m = g.mode; assert.equal(m.leave(), false); step(g, 400); for (const k of [1, 2]) { park(g, k); step(g, 300); } const had = m.score.total; assert.ok(had > 0); assert.equal(m.leave(), true);
  assert.equal(m.result.score, had); assert.ok(m.result.unchecked && m.result.rank);
});
