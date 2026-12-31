/* A ride kept so that it can be ridden again tick for tick: the state it began from, every input since, and hashes along the way that tell where a
   replay parts from it. No DOM, no three.js, no clock. tools/game/playtest/ride.mjs plays the file again. */
import { TICK_HZ } from './const.js';
import { hashInt, HASH0 } from './hash.js';
import { createInputLog, cleanInput, joinMinds } from './inputlog.js';

export const RIDE_V = 1, CHECK_EVERY = 5 * TICK_HZ;
const PART = 60 * TICK_HZ, PARTS = 4, LEAST = 5 * TICK_HZ; // a part starts with the whole state (about 2 ms to take); the last four are kept; a shorter ride than LEAST is not worth keeping when the next begins
const TOUCHES = 30000;                                     // raw thumb points kept in a part

/// A number that changes whenever the physics does: a fixed ride on a plain slope, hashed.
export function physicsId(createBody) {
  const world = { minute: 0, surface: (x, z, a, b, o = {}) => Object.assign(o, { y: 1000 - 0.08 * x, nx: 0.08 / Math.sqrt(1.0064), ny: 1 / Math.sqrt(1.0064), nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -0.08, node: -1, wet: 0 }),
    collide: (x, z, r, o = {}) => Object.assign(o, { hit: false }), nearestRoad: () => null, roofAt: () => -1 };
  const b = createBody(world, 'skater'), i = { steer: 0, thr: 0, btn: 0 }; b.place(0, 0, 0, 9);
  for (let t = 0; t < 900; t++) { const k = Math.floor(t / 23); i.steer = ((k * 67) % 255) - 127; i.thr = ((k * 41) % 200) - 90; i.btn = [0, 4, 4, 0, 1, 0, 2, 4, 16][k % 9]; b.step(cleanInput(i), { tick: t, wetMinute: 0, cars: [] }, () => {}); }
  if (createBody.falls) { b.fall(5); for (let t = 0; t < 240; t++) b.step(cleanInput(i), { tick: 900 + t, wetMinute: 0, cars: [] }, () => {}); }
  return hashInt(HASH0, b.hash());
}

export function createRideLog() {
  let game = null, about = null, parts = [], before = [];
  const part = () => ({ start: game.save(), log: createInputLog(), checks: [], touches: [] });
  const ticks = (ps) => ps.reduce((n, p) => n + p.log.ticks, 0);
  const pack = (about, ps, end) => ({ ...about, start: ps[0].start, runs: ps.flatMap((p) => p.log.runs), minds: joinMinds(ps.map((p) => p.log)), ticks: ticks(ps), checks: ps.flatMap((p) => p.checks), end, touches: ps.flatMap((p) => p.touches) });
  return {
    /// A new ride, from this game's state at its next tick. info: { modeId, route, city, steer }, plain JSON; steer: the share of the screen that steered, for reading the touches. The ride before stays, if it was long enough.
    begin(g, info) { this.end(); before = before.slice(-1); game = g; about = { session: { ...g.parts.session }, ...info }; },
    /// Something other than the inputs changed the state (another stance, a bus taken): carry on from here as a new ride.
    /// info: what is different, for the fields begin() was given.
    changed(info) { if (!game) return; const g = game; this.end(null); game = g; if (info) about = { ...about, ...info }; },
    /// Before every tick, with the input it is about to get.
    push(i) {
      if (!game) return; let p = parts[parts.length - 1]; if (!p) parts.push(p = part()); else if (p.log.ticks >= PART) { parts.push(p = part()); if (parts.length > PARTS) parts.shift(); }
      if (game.tick % CHECK_EVERY === 0) p.checks.push(game.tick, game.hash()); p.log.push(i);
    },
    /// A raw touch: kind 0 down, 1 move, 2 up; x and y in px, t in ms. For looking at what the thumb did, not for the replay.
    touch(kind, id, x, y, t) { if (!parts.length) return; const p = parts[parts.length - 1]; if (p.touches.length < TOUCHES * 6) p.touches.push(game.tick, kind, id, Math.round(x), Math.round(y), Math.round(t)); },
    /// The game is about to be thrown away, or (null) has been changed already, so its last state is not known.
    end(last = game && game.hash()) { if (game && ticks(parts) >= LEAST) before = [...before, pack(about, parts, last)].slice(-4); game = null; parts = []; },
    get ticks() { return ticks(parts); },
    /// The file: this ride, in up to four pieces where something was changed on the way, and the one before it. Newest last.
    file(extra = {}) { const now = ticks(parts) ? pack(about, parts, game.hash()) : null; return { ride: RIDE_V, ...extra, rides: now ? [...before, now] : before }; },
  };
}

/// Play a ride from a file on a game that was made for its session, mode and route. each(game, input) runs after every tick.
/// Returns { ok, ticks, apart }: apart is the first tick at which this device was known to differ, or -1.
export function replayRide(game, ride, each = () => {}) {
  game.load(ride.start); const at = new Map(); for (let k = 0; k < ride.checks.length; k += 2) at.set(ride.checks[k], ride.checks[k + 1]);
  let n = 0, apart = -1; const look = () => { const h = at.get(game.tick); if (apart < 0 && h !== undefined && h !== game.hash()) apart = game.tick; };
  createInputLog(ride.runs, ride.minds).replay((i) => { look(); game.step(i); each(game, i); game.events.length = 0; n++; });
  if (apart < 0 && ride.end !== null && game.hash() !== ride.end) apart = game.tick;
  return { ok: apart < 0 && n === ride.ticks, ticks: n, apart };
}
