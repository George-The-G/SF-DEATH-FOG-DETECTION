/* The skater every skating mode uses: the warning horn, and a full save of a ride with traffic, blocking and NPCs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { EV } from '../../site/v3/game/core/const.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import * as sim from '../../site/v3/game/stubs/sim.js';
import * as grid from '../../site/v3/game/stubs/world.js';
import * as city from '../../site/v3/game/world/index.js';
import * as run from '../../site/v3/game/modes/run.js';
import * as free from '../../site/v3/game/modes/freeskate.js';

const base = new URL('../../site/v3/', import.meta.url).href, IDLE = { steer: 0, thr: 0, btn: 0 };
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), town = await grid.loadWorld();
/// The real city with everything on, or the test grid with one made-up car.
function game(mode, fake) {
  const from = fake ? town : sf, world = (fake ? grid : city).createWorld(from), session = makeSession({ seed: 3, density: 2 }), graph = from.graph, routes = fake ? grid.gridRoutes : sf.routes;
  const traffic = fake || createTraffic({ graph, session, world, routes }), npc = fake ? sim.createNpc({}) : createNpc({ graph, session, world, traffic, routes });
  return createGame({ parts: { world, graph, session, net: createLoopback(), traffic, npc, createBody, createScore }, mode, route: makeRoute(routes[0]) });
}
/// One car at a fixed offset ahead of the skater, facing back at them or away.
function oneCar({ ahead, side = 0, back = true, speed = 12 }) {
  const T = sim.createTraffic({}); let g = null;
  T.near = (x, z, r, out) => { out.length = 0; if (g) out.push(7); return out; };
  T.view = (id, a, out) => { const s = g.mode.body.s, c = Math.cos(s.h), n = Math.sin(s.h); return Object.assign(out, { x: s.x + c * ahead - n * side, z: s.z + n * ahead + c * side, h: s.h + (back ? Math.PI : 0), speed, kind: 0 }); };
  g = game(free, T); return g;
}
const horns = (g, n) => { let c = 0; for (let i = 0; i < n; i++) { g.step(IDLE); for (const e of g.takeEvents()) if (e.type === EV.HORN) { assert.equal(e.a, 7); c++; } } return c; };

test('a car about to hit the skater honks, and not over and over', () => {
  const g = oneCar({ ahead: 18 }); assert.equal(horns(g, 299), 0, 'cars pass through at first');
  const n = horns(g, 480); assert.ok(n >= 1 && n <= 3, `${n} horns in 8 s`);
});
test('no horn from a car in the next lane, driving away, far off or standing', () => {
  for (const o of [{ ahead: 18, side: 3.5 }, { ahead: 18, back: false }, { ahead: 38 }, { ahead: 10, speed: 0 }]) { const g = oneCar(o); assert.equal(horns(g, 700), 0, JSON.stringify(o)); }
});
test('save and load in the middle of a ride with traffic, blocking and NPCs carries on the same', () => {
  for (const mode of [run, free]) {
    const inputs = (t) => ({ steer: Math.round(60 * Math.sin(t / 50)), thr: t % 900 < 500 ? 127 : -127, btn: 0 }), a = game(mode);
    for (let t = 0; t < 1500; t++) a.step(inputs(t));
    const o = JSON.parse(JSON.stringify(a.save())), b = game(mode); b.load(o); assert.equal(b.hash(), a.hash());
    for (let t = 1500; t < 2400; t++) { a.step(inputs(t)); b.step(inputs(t)); if (t % 60 === 0) assert.equal(b.hash(), a.hash(), `${mode.meta.id} tick ${t}`); }
  }
});
