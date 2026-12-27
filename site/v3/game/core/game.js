/* One running game: the fixed order of a tick, shared by the browser, the tests and the server's replay check. No DOM, no three.js, no clock. */
import { SLOW_EVERY } from './const.js';
import { hashInt, HASH0 } from './hash.js';
import { rng } from './rng.js';
import { minuteAt, wetMinute } from './clock.js';
import { cleanInput } from './inputlog.js';
import { lineUp } from '../modes/together.js';

/// parts = { world, graph, session, net, traffic, npc, createBody, createScore, crowd?, createPlayerBody? }: createPlayerBody makes the player's own body where it is another one than the pack's; crowd (npc/crowd.js) is this device's own, so it is saved but not in hash(). mode = a modes/*.js module, route = a makeRoute() result or null. match = { k, n }: friend k of n who start together, which also moves them beside each other.
export function createGame({ parts, mode, route = null, match = null }) {
  const { world, graph, session, net, traffic, npc, crowd = null } = parts;
  const events = [], due = [], inp = { steer: 0, thr: 0, btn: 0 };
  const emit = (type, a = 0, b = 0) => { events.push({ type, a, b, tick: g.tick }); };
  const off = net.onOrdered((e) => { due.push(e); });
  const g = {
    tick: 0, parts, route, events, modeId: mode.meta.id,
    mode: null,
    get minute() { return minuteAt(session, g.tick); },
    /// Run one tick with this input. Local events collect in g.events until takeEvents().
    step(input) {
      inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn; inp.intent = input.intent || null; cleanInput(inp);
      world.minute = wetMinute(world, session, g.tick); // for world.surface().wet
      net.step(g.tick);
      if (g.tick % SLOW_EVERY === 0) { traffic.step(due); npc.step(due); due.length = 0; if (crowd) crowd.step(g.mode.body.s); }
      g.mode.step(g.tick, inp); if (world.parking) world.parking.step(g.mode.body.s); // cars that were knocked about
      g.tick++;
    },
    /// Local events since the last call. The caller gets its own array.
    takeEvents() { return events.splice(0, events.length); },
    hash() { const h = hashInt(hashInt(hashInt(hashInt(HASH0, g.tick), traffic.hash()), npc.hash()), g.mode.hash()), p = world.parking ? hashInt(h, world.parking.hash()) : h; return world.real ? hashInt(p, 1) : p; },
    /// Everything needed to carry on from here on another device with the same session, as plain JSON.
    save: () => ({ tick: g.tick, due: due.map((e) => ({ ...e })), net: net.save ? net.save() : null, traffic: Array.from(traffic.save()), npc: Array.from(npc.save()), mode: g.mode.save(), ...(crowd ? { crowd: crowd.save() } : {}), ...(world.parking ? { parked: world.parking.save() } : {}), ...(world.real ? { real: 1 } : {}) }),
    load(o) {
      world.real = !!o.real; // before the bodies: they ride by it
      g.tick = o.tick; world.minute = wetMinute(world, session, g.tick); due.length = 0; for (const e of o.due) due.push({ ...e }); if (o.net && net.load) net.load(o.net);
      traffic.load(Float64Array.from(o.traffic)); npc.load(Float64Array.from(o.npc)); if (crowd) crowd.load(o.crowd || null); if (world.parking && o.parked) world.parking.load(o.parked); g.mode.load(o.mode); events.length = 0;
    },
    dispose() { if (off) off(); },
  };
  world.minute = wetMinute(world, session, 0); if (world.parking) { world.parking.fixed = !!net.online; if (net.online) world.parking.clear(); }
  g.mode = mode.create({ world, graph, session, net, traffic, npc, crowd, route, match, rng, emit, createBody: parts.createBody, createPlayerBody: parts.createPlayerBody, createScore: parts.createScore });
  g.mode.start(); if (traffic.floor && !net.online) traffic.floor(mode.meta.cars || 0, g.mode.body.s); if (crowd) crowd.floor(mode.meta.crowd || ''); if (match) { const b = g.mode.body, q = lineUp(world, b.s, b.kind || 'skater', match); b.place(q.x, q.z, b.s.h, 0); }
  return g;
}
