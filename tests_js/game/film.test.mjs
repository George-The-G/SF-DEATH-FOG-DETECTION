/* Film car: a follow driver gets shots and a rank, standing still gets none, touching the skater spoils the take, and replays agree. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as city from '../../site/v3/game/world/index.js';
import * as film from '../../site/v3/game/modes/film.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { angDiff, atan2 } from '../../site/v3/game/core/dmath.js';
import { TICK_HZ, BTN } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), routes = sf.routes.map(makeRoute);

function make(routeId, density = 0, { todStartMin = 960, npcRoutes = true } = {}) {
  const world = city.createWorld(sf), session = makeSession({ seed: 7, density, todStartMin });
  const traffic = createTraffic({ graph: sf.graph, world, routes: sf.routes, session });
  const npc = createNpc({ graph: sf.graph, world, traffic, routes: npcRoutes ? sf.routes : null, session });
  return createGame({ parts: { world, graph: sf.graph, session, net: createLoopback(), traffic, npc, createBody, createScore }, mode: film, route: routes.find((r) => r.id === routeId) });
}
/* a simple chase driver: aim at the skater, hold about 9 m back */
function chase(g) {
  const b = g.mode.body.s, q = g.mode.lens.target, dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz);
  const steer = Math.max(-127, Math.min(127, Math.round(angDiff(atan2(dz, dx), b.h) * 200)));
  const want = q.speed + (d - 9) * 0.8, thr = b.speed < want ? 127 : b.speed > want + 2 ? -127 : 0;
  return { steer, thr, btn: 0 };
}
const run = (g, drive, max = 130 * TICK_HZ) => { for (let i = 0; i < max && !g.mode.done; i++) g.step(drive(g, i)); return g.mode.result; };

for (const id of routes.map((r) => r.id)) test(`follow driver films on ${id}`, () => {
  const g = make(id), r = run(g, chase);
  assert.ok(r, 'the shoot ends');
  const pct = parseInt(r.rows[0][1], 10);
  console.log(id, r.score, r.rank, JSON.stringify(r.rows));
  assert.ok(pct > 15, `in the shot ${pct}%`); assert.ok(r.score > 5000);
});
test('finds talent late at night, and when the skaters do not follow the chosen run line', () => {
  for (const r of [routes[0], routes[3]]) {
    const out = run(make(r.id, 0, { todStartMin: 1290, npcRoutes: false }), chase);
    console.log('late', r.id, out.score, JSON.stringify(out.rows));
    assert.ok(parseInt(out.rows[0][1], 10) > 15 && out.score > 5000, JSON.stringify(out.rows));
  }
});
test('a parked car scores next to nothing', () => {
  const g = make(routes[0].id), r = run(g, () => ({ steer: 0, thr: 0, btn: 0 }));
  const busy = run(make(routes[0].id), chase);
  assert.ok(r.score < busy.score / 3, `${r.score} vs ${busy.score}`);
});
test('driving into the skater counts and spoils the take', () => {
  const g = make(routes[0].id), r = run(g, (g2) => { const i = chase(g2); i.thr = 127; return i; });
  assert.ok(r.rows[3][1] > 0, JSON.stringify(r.rows));
});
test('respawn puts the car back behind the skater', () => {
  const g = make(routes[0].id);
  for (let i = 0; i < 10 * TICK_HZ; i++) g.step({ steer: 0, thr: -127, btn: 0 });
  g.step({ steer: 0, thr: 0, btn: BTN.RESPAWN });
  const b = g.mode.body.s, q = g.mode.lens.target;
  assert.ok(Math.hypot(q.x - b.x, q.z - b.z) < 20);
});
test('two runs agree, and a saved game carries on the same, with traffic on', () => {
  const a = make(routes[0].id, 2), b = make(routes[0].id, 2);
  for (let i = 0; i < 20 * TICK_HZ; i++) { a.step(chase(a)); b.step(chase(b)); }
  assert.equal(a.hash(), b.hash());
  const c = make(routes[0].id, 2); c.load(JSON.parse(JSON.stringify(a.save())));
  for (let i = 0; i < 20 * TICK_HZ; i++) { a.step(chase(a)); c.step(chase(c)); }
  assert.equal(a.hash(), c.hash());
});

test('getting out keeps the open take, and says how much of the time so far was in the shot', () => {
  const g = make('potrero'); for (let k = 0; k < 25 * TICK_HZ; k++) g.step(chase(g)); const had = g.mode.score.total; assert.equal(g.mode.leave(), true); assert.ok(g.mode.result.score >= had && g.mode.result.score > 0);
  const share = parseInt(g.mode.result.rows[0][1], 10); assert.ok(share > 5 && share <= 100, `${share}%`);
});
