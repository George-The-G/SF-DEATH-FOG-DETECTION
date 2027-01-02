/* One running city for a single player: traffic, shuttle buses and NPC skaters. It carries on from one mode to the next in the open world, and
   is kept moving while you look at it from above in the weather app. It offers the same start() and pump() as net/online.js, so the game does not know the difference.
   No DOM, no three.js. */
import { SLOW_EVERY, TICK_HZ, NET } from '../core/const.js';
import { makeSession } from '../core/session.js';
import { createGame } from '../core/game.js';
import { createCityClock } from './sync.js';
import { createLoopback } from './loopback.js';
import { createCrowd } from '../npc/crowd.js';

export const WARM_TICKS = 90 * TICK_HZ; // every car starts indoors: run this much first, so the streets are busy at first sight
const NPC_ID = 1e6;                     // the city's own skaters are people from here on (modes/block.js), and stay
const MAX_STEP = 0.25;                  // seconds of city moved in one frame at most: after a hidden tab the city does not race to catch up

/** F = { createTraffic, createNpc, createBody, createScore }, data = loadWorld(), world = createWorld(data). minute = the time of day shown in the app.
    crowd = how many skaters to keep around the player, or around what the map looks at (npc/crowd.js CROWD).
    crowds = mixed group sizes, the parade and short queues at stops (beta). run = in a level, the road that cars and skaters keep to (runOf() in world/level.js). */
export function createCitySession({ F, data, world, minute = 1290, density = 2, seed = 1, weatherId, epochMs, crowd = 0, crowds = false, run = data.run }) {
  const session = makeSession({ seed: seed >>> 0, worldId: data.worldId, weatherId, epochMs, todStartMin: Math.min(1439, Math.max(0, Math.floor(minute))), density });
  const net = createLoopback(), send = net.send, listen = net.onOrdered; let offs = []; // offs: what the mode now playing listens to
  const traffic = F.createTraffic({ graph: data.graph, session, world, routes: data.routes, run });
  const npc = F.createNpc({ graph: data.graph, session, world, traffic, routes: data.routes, crowds });
  const parts = { world, graph: data.graph, session, net, traffic, npc, createBody: F.createBody, createPlayerBody: F.createPlayerBody, createScore: F.createScore };
  if (crowd) parts.crowd = createCrowd({ graph: data.graph, session, world, traffic, size: crowd, crowds, run });
  const clock = createCityClock(parts, (tick, fn) => { const off = listen(fn); net.step(tick); off(); });
  /* junctions the player or their crew told traffic they are standing in: given back when they leave, or a Waymo would wait there for ever */
  const claims = new Map();
  net.send = (type, payload = {}) => {
    const who = payload.player ?? net.player;
    if (type === NET.VACATE) claims.delete(who); else if (type === NET.OCCUPY || type === NET.BLOCK_ON || type === NET.BLOCK_OFF) claims.set(who, { ...payload });
    send(type, payload);
  };
  net.onOrdered = (fn) => { const off = listen(fn); offs.push(off); return off; };
  let game = null, extra = 0;

  /// Take the city back from the game that was moving it.
  function leave() {
    if (!game) return;
    clock.leave(game); game.dispose(); for (const off of offs) off(); offs = []; game = null; extra = 0;
    for (const p of claims.values()) send(NET.VACATE, p); claims.clear();
    for (const q of traffic.junctions?.people?.() || []) if (q.who < NPC_ID) send(NET.VACATE, { node: q.node, player: q.who }); // one who went back in time (core/rewind.js) can stand in a junction that no message told of
  }
  return {
    session, parts, clock, net, leave,
    get tick() { return game ? game.tick : clock.tick; },
    get playing() { return !!game; },
    /// How far between two traffic steps we are, 0..1, for traffic.view and npc.view.
    get alpha() { return Math.min(1, (((clock.tick + SLOW_EVERY - 1) % SLOW_EVERY) + extra) / SLOW_EVERY); },
    /// Move the city by real seconds while nobody is playing in it. at = { x, z }: what is being looked at, where the crowd gathers.
    advance(sec, at = null) {
      if (game) return;
      const t = Math.min(MAX_STEP, Math.max(0, sec)) * TICK_HZ + extra, n = Math.floor(t + 1e-6); extra = Math.max(0, t - n);
      if (!n) return; const steps = Math.ceil((clock.tick + n) / SLOW_EVERY) - Math.ceil(clock.tick / SLOW_EVERY); clock.run(clock.tick + n);
      if (parts.crowd && at) for (let k = 0; k < steps; k++) parts.crowd.step(at);
    },
    /// A game in the running city, in place of any before it.
    start({ mode, route }) {
      leave(); const g = createGame({ parts, mode, route }); clock.enter(g); game = g; return g;
    },
    pump() { return 1; }, // alone in the city: time runs at its normal rate, and stands still while paused
  };
}
