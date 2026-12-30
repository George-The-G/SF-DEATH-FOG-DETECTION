/* Roam: the open world. Your own skater on any street, with no clock and no finish. Everything else is an activity you come across
   (world/activities.js) and return from to here. The bus is the way back up: board(line) puts you on the next one climbing that hill.
   Nothing here is scored for a best or replayed, so board(), skip() and put() may be called between ticks by the page. */
import { cos, sin } from '../core/dmath.js';
import { SLOW_EVERY, EV } from '../core/const.js';
import { makeRoute } from '../core/routes.js';
import { fillStatus, hashFields } from './util.js';
import { createSkater } from './skater.js';
import { createFollow } from './follow.js';

export const meta = { id: 'roam', name: 'Skate the city', blurb: 'Any street, any hill. Ride up to a light to join in.', kind: 'skater', needsRoute: true, order: 5, density: 1, hidden: true }; // hidden: not a card in the mode menu

const GHOST = 300, IDLE = Object.freeze({ steer: 0, thr: -127, btn: 0 });
export const FOOT = 0, WAITING = 1, ABOARD = 2;

/// A route for start(): stand at (x, z) facing h.
export const spotRoute = (x, z, h, id = '') => makeRoute({ id, name: '', zone: '', color: '', poly: [[x, 0, z], [x + 5 * cos(h), 0, z + 5 * sin(h)]] });

export function create(ctx) {
  const p = createSkater(ctx), film = createFollow(ctx, p), { route, traffic } = ctx, lines = traffic.lines || [], status = {}, bus = {}, v = {};
  let t = 0, ride = FOOT, line = -1, car = -1, ghost = GHOST; // ghost = ticks cars still pass through; car = index of the bus in traffic.bus
  const stopOf = (l, end) => lines[l].stops.findIndex((s) => s.end === end);
  /* the bus of this line that is on its way up and nearest the bottom, or -1 */
  function climbing(l) {
    const low = stopOf(l, 'low'), top = stopOf(l, 'top'); let best = -1, at = top + 1;
    for (let b = 0; b < traffic.buses; b++) { traffic.bus(b, bus); if (bus.line === l && (bus.stop > low || bus.open) && bus.stop < at) { at = bus.stop; best = b; } }
    return best;
  }
  function follow(tick) {
    traffic.bus(car, bus); const { stop, open } = bus; traffic.view(bus.id, (tick % SLOW_EVERY) / SLOW_EVERY, v);
    p.body.place(v.x, v.z, v.h, v.speed); p.body.s.y = v.y; p.body.s.safeT = 0;
    if (stop > stopOf(line, 'top') || (stop === stopOf(line, 'top') && open) || (stop === stopOf(line, 'low') && !open)) arrive(); // there, or gone past it
  }
  function arrive() {
    const l = line, q = lines[l].start; ride = FOOT; line = car = -1; ghost = GHOST;
    p.body.place(q.x, q.z, q.h, 0); p.emit(EV.ARRIVE, l);
  }
  const m = {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    /// Filming another skater from your board (follow.js): the page calls film.ask() and film.stop().
    film, gates: film.gates,
    /// 0 on foot, 1 at the stop, 2 aboard. While aboard the player is not on the street: do not draw them.
    get ride() { return ride; }, get line() { return line; },
    /// Take the bus of traffic.lines[l] up its hill. A bus already climbing takes you at once; with none, wait at the stop.
    board(l) {
      if (!lines[l] || ride !== FOOT) return false;
      film.drop(); p.score.bank(); p.block.clear(); line = l; car = climbing(l); ride = car >= 0 ? ABOARD : WAITING;
      if (ride === WAITING) { const s = lines[l].stops[stopOf(l, 'low')]; p.body.place(s.x, s.z, s.h, 0); }
      p.emit(EV.BOARD, l); return true;
    },
    /// Stand or roll at (x, z) facing h, m/s: practising a trick from the same spot again.
    put(x, z, h, speed = 0) { if (ride !== FOOT) return false; p.body.place(x, z, h, speed); ghost = GHOST; fill(); return true; },
    /// Get off the bus, or stop waiting for it: on your board where it is now. The page puts you on the street with put().
    off() { if (ride === FOOT) return false; const { x, z, h } = p.body.s; ride = FOOT; line = car = -1; ghost = GHOST; p.body.place(x, z, h, 0); fill(); return true; },
    /// Go straight to the top.
    skip() { if (ride === FOOT) return false; arrive(); return true; },
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); fill(); },
    step(tick, input) {
      t++; if (ghost > 0) ghost--;
      if (ride === ABOARD) follow(tick);
      else if (ride === WAITING) { p.body.step(IDLE, p.env, () => {}); car = climbing(line); if (car >= 0) { ride = ABOARD; follow(tick); } }
      else { p.step(tick, input, ghost > 0); film.step(tick); }
      fill();
    },
    save: () => ({ ...p.save(), own: [t, ride, line, car, ghost], film: film.save() }),
    load(o) { p.load(o); [t, ride, line, car, ghost] = o.own; if (o.film) film.load(o.film); fill(); },
    hash: () => film.hash(hashFields(p.hash(), t, ride, line, car, ghost)),
  };
  function fill() {
    fillStatus(status, p); status.riding = ride !== FOOT; if (ride === FOOT) { if (status.goal === 'Your bus is coming') status.goal = ''; p.block.fill(status); film.fill(status); return; }
    status.drift = null; status.wobble = 0; status.goal = ride === WAITING ? 'Your bus is coming' : '';
  }
  return m;
}
