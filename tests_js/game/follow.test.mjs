/* Filming from your own board: the offer, the answer, the take, and replays that agree. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as city from '../../site/v3/game/world/index.js';
import * as roam from '../../site/v3/game/modes/roam.js';
import { FILM, NOTE } from '../../site/v3/game/modes/follow.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc, NPC } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { TICK_HZ, STATE } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url).href;
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const sf = await city.loadWorld({ base, read }), route = makeRoute(sf.routes.find((r) => r.id === 'potrero'));
const STILL = { steer: 0, thr: 0, btn: 0 };

function make(seed = 7) {
  const world = city.createWorld(sf), session = makeSession({ seed, density: 0, todStartMin: 960 });
  const traffic = createTraffic({ graph: sf.graph, world, routes: sf.routes, session });
  const npc = createNpc({ graph: sf.graph, world, traffic, routes: sf.routes, session });
  return createGame({ parts: { world, graph: sf.graph, session, net: createLoopback(), traffic, npc, createBody, createScore }, mode: roam, route });
}
/* The rider's physics is another test's business: here the player is put where a good follower would be, `back` metres behind the skater. */
function beside(g, who, back = 3) {
  const v = g.parts.npc.view(who, 1, {}); if (v.hidden) return;
  g.mode.body.place(v.x - Math.cos(v.h) * back, v.z - Math.sin(v.h) * back, v.h, v.speed);
}
const rolling = (g) => { const v = {}; for (let i = 0; i < g.parts.npc.n; i++) { g.parts.npc.view(i, 1, v); if (v.npc === NPC.SKATE) return i; } return -1; };
/* stand by a rolling skater until the offer shows, ask, and wait for the answer */
function askOne(g) {
  const who = rolling(g), f = g.mode.film; assert.ok(who >= 0, 'somebody is skating');
  for (let i = 0; i < 4 * TICK_HZ && f.near < 0; i++) { beside(g, who); g.step(STILL); }
  const offered = f.near; assert.ok(offered >= 0, 'offered'); assert.ok(f.ask()); assert.equal(f.state, FILM.ASKED);
  for (let i = 0; i < TICK_HZ && f.state === FILM.ASKED; i++) { beside(g, offered); g.step(STILL); }
  return offered;
}

test('the offer waits about a second, and nothing is offered with nobody near', () => {
  const g = make(), who = rolling(g); g.mode.body.place(0, 0, 0, 0);
  for (let i = 0; i < 2 * TICK_HZ; i++) g.step(STILL);
  assert.equal(g.mode.film.near, -1);
  let at = 0; while (g.mode.film.near < 0 && at < 4 * TICK_HZ) { beside(g, who); g.step(STILL); at++; }
  assert.ok(at >= 45 && at <= 90, `${at} ticks`);
});
test('most say yes, some wave you off, and a wave-off is not asked again', () => {
  let yes = 0, no = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const g = make(seed), who = askOne(g), f = g.mode.film;
    if (f.state === FILM.ON) { yes++; assert.equal(f.note, NOTE.YES); continue; }
    no++; assert.equal(f.note, NOTE.NO);
    for (let i = 0; i < 3 * TICK_HZ; i++) { beside(g, who); g.step(STILL); assert.notEqual(f.near, who); }
  }
  assert.ok(yes > no && no > 0, `${yes} yes, ${no} no`);
});
const willing = () => { for (let seed = 1; ; seed++) { const g = make(seed), who = askOne(g); if (g.mode.film.state === FILM.ON) return { g, who }; } };

test('riding behind them scores, and stopping pays the open take', () => {
  const { g, who } = willing(), f = g.mode.film;
  for (let i = 0; i < 5 * TICK_HZ && f.state === FILM.ON; i++) { beside(g, who); g.step(STILL); }
  assert.equal(f.state, FILM.ON); assert.ok(f.framed); assert.equal(f.gates.n, 1); assert.ok(g.mode.status.pot > 0);
  const before = g.mode.score.total; assert.ok(f.stop()); assert.ok(g.mode.score.total > before + 1000, `${g.mode.score.total}`); assert.equal(f.state, FILM.NONE); assert.equal(f.gates.n, 0);
});
test('one bump costs the take, a second ends it, and so does being left far behind', () => {
  let { g, who } = willing(); beside(g, who, 0); g.step(STILL);
  assert.equal(g.mode.film.state, FILM.ON); assert.equal(g.mode.film.note, NOTE.BUMP);
  for (let i = 0; i < 4 * TICK_HZ; i++) { beside(g, who); g.step(STILL); }
  beside(g, who, 0); g.step(STILL);
  assert.equal(g.mode.film.state, FILM.NONE); assert.equal(g.mode.film.note, NOTE.CLOSE);
  ({ g, who } = willing()); const v = g.parts.npc.view(who, 1, {}); g.mode.body.place(v.x + 400, v.z, 0, 0);
  for (let i = 0; i < 7 * TICK_HZ; i++) g.step(STILL);
  assert.equal(g.mode.film.state, FILM.NONE); assert.ok([NOTE.LOST, NOTE.THEIRS].includes(g.mode.film.note));
});
test('it ends when their run does, and two games agree, also through save and load', () => {
  const a = willing(), b = willing(); assert.equal(a.who, b.who);
  const ride = (x, n) => { for (let i = 0; i < n; i++) { if (x.g.mode.film.state === FILM.ON) beside(x.g, x.who); x.g.step(STILL); } };
  ride(a, 5 * TICK_HZ); ride(b, 5 * TICK_HZ); assert.equal(a.g.hash(), b.g.hash());
  const c = { g: make(a.g.parts.session.seed), who: a.who }; c.g.load(JSON.parse(JSON.stringify(a.g.save())));
  ride(a, 100 * TICK_HZ); ride(c, 100 * TICK_HZ); assert.equal(a.g.hash(), c.g.hash());
  assert.equal(a.g.mode.film.state, FILM.NONE); assert.equal(a.g.mode.film.note, NOTE.THEIRS);
  assert.notEqual(a.g.mode.body.s.state, STATE.BAIL);
});
