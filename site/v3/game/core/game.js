/* One running game: the fixed order of a tick, shared by the browser, the tests and the server's replay check. No DOM, no three.js, no clock. */
import { SLOW_EVERY } from './const.js';
import { hashInt, HASH0 } from './hash.js';
import { rng } from './rng.js';
import { minuteAt } from './clock.js';
import { cleanInput } from './inputlog.js';

/// parts = { world, graph, session, net, traffic, npc, createBody, createScore }, mode = a modes/*.js module, route = a makeRoute() result or null.
export function createGame({ parts, mode, route = null }) {
  const { world, graph, session, net, traffic, npc } = parts;
  const events = [], due = [], inp = { steer: 0, thr: 0, btn: 0 };
  const emit = (type, a = 0, b = 0) => { events.push({ type, a, b, tick: g.tick }); };
  const off = net.onOrdered((e) => { due.push(e); });
  const g = {
    tick: 0, parts, route, events, modeId: mode.meta.id,
    mode: null,
    get minute() { return minuteAt(session, g.tick); },
    /// Run one tick with this input. Local events collect in g.events until takeEvents().
    step(input) {
      inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn; cleanInput(inp);
      world.minute = g.minute; // for world.surface().wet
      net.step(g.tick);
      if (g.tick % SLOW_EVERY === 0) { traffic.step(due); npc.step(due); due.length = 0; }
      g.mode.step(g.tick, inp);
      g.tick++;
    },
    /// Local events since the last call. The caller gets its own array.
    takeEvents() { return events.splice(0, events.length); },
    hash() { return hashInt(hashInt(hashInt(hashInt(HASH0, g.tick), traffic.hash()), npc.hash()), g.mode.hash()); },
    dispose() { if (off) off(); },
  };
  g.mode = mode.create({ world, graph, session, net, traffic, npc, route, rng, emit, createBody: parts.createBody, createScore: parts.createScore });
  g.mode.start();
  return g;
}
