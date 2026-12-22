/* Drift gates: pairs of lights down a route, left and right in turn. Slide between a pair to score it once; score them in a row for a rising chain. */
import { angDiff, atan2 } from '../core/dmath.js';
import { STATE, EV } from '../core/const.js';
import { hashFields } from './util.js';

export const GATE = Object.freeze({ PENDING: 0, HIT: 1, MISSED: 2 });
export const GATE_HALF = 2;           // half the gap between the two lights, m
const EVERY = 65, FIRST = 70, LAST = 45, BEND = 22; // spacing, distance from start and finish, and how far a gate keeps from a turn (m)
const POINTS = 400, CHAIN_MAX = 10, GRACE = 15;     // points x chain; ticks after a slide ends that still count

/// Gates for a route, the same on every device: { n, s, x, z, h, side, state }.
export function layGates(route, world) {
  const g = { n: 0, s: [], x: [], z: [], h: [], side: [], state: [] }, a = {}, b = {}, c = {}, sf = {}; let side = 1, d = FIRST;
  while (d < route.length - LAST) {
    route.at(d - BEND, a); route.at(d, c); route.at(d + BEND, b);
    const h = atan2(c.tz, c.tx);
    if (Math.abs(angDiff(atan2(a.tz, a.tx), h)) > 0.35 || Math.abs(angDiff(atan2(b.tz, b.tx), h)) > 0.35) { d += 5; continue; } // a turn is a drift already
    world.surface(c.x, c.z, c.tx, c.tz, sf);
    const off = side * Math.max(0, Math.min(2.4, (sf.halfW || 4) - GATE_HALF - 0.4));
    g.s.push(d); g.x.push(c.x - c.tz * off); g.z.push(c.z + c.tx * off); g.h.push(h); g.side.push(side); g.state.push(GATE.PENDING); g.n++;
    side = -side; d += EVERY;
  }
  return g;
}

export function createGates(route, world, score, emit) {
  const g = layGates(route, world); let next = 0, chain = 0, best = 0, hits = 0, since = 1e6;
  return {
    gates: g, get next() { return next; }, get chain() { return chain; }, get best() { return best; }, get hits() { return hits; },
    /// Once per tick after the body: progress is the distance along the route, near whether the rider is by the route line.
    step(b, progress) {
      since = b.state === STATE.SLIDE ? 0 : b.state === STATE.BAIL ? 1e6 : since + 1;
      while (next < g.n && progress >= g.s[next]) {
        const i = next++, a = route.at(g.s[i], {}), dx = b.x - g.x[i], dz = b.z - g.z[i], lat = dz * a.tx - dx * a.tz, along = dx * a.tx + dz * a.tz;
        if (Math.abs(lat) <= GATE_HALF && Math.abs(along) <= 3 && since <= GRACE) {
          g.state[i] = GATE.HIT; hits++; chain = Math.min(CHAIN_MAX, chain + 1); if (chain > best) best = chain;
          const pts = POINTS * chain; score.add(pts); emit(EV.GATE, pts, chain);
        } else { g.state[i] = GATE.MISSED; if (chain > 1) emit(EV.GATE_MISS, chain); chain = 0; }
      }
    },
    save: () => [next, chain, best, hits, since, ...g.state],
    load(o) { [next, chain, best, hits, since] = o; for (let i = 0; i < g.n; i++) g.state[i] = o[5 + i]; },
    hash: (h) => hashFields(h, next, chain, best, hits, since, ...g.state),
  };
}
