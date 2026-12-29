/* Drift gates: pairs of lights down a route, left and right in turn. Slide between a pair to score it once; score them in a row for a rising chain.
   On a two-way street the gates stay on your own side; every fourth is a gold one in the oncoming lane, which pays double and can be skipped without breaking the chain.
   A gate also fills some boost, fires a burst when you let go, and keeps the trick combo open (sim/score.js), so linking gate to gate links the drifts. */
import { angDiff, atan2 } from '../core/dmath.js';
import { STATE, EV } from '../core/const.js';
import { hashFields } from './util.js';
import { freeHalf } from '../world/parking.js';
import { GATES } from '../sim/points.js';

export const GATE = Object.freeze({ PENDING: 0, HIT: 1, MISSED: 2 });
export const GATE_HALF = 2;           // half the gap between the two lights, m
const EVERY = 65, FIRST = 70, LAST = 45, BEND = 22; // spacing, distance from start and finish, and how far a gate keeps from a turn (m)
const { points: POINTS, chainMost: CHAIN_MAX, gold: GOLD } = GATES, GRACE = 15;     // points x chain; ticks after a slide ends that still count
const GOLD_EVERY = 4;                  // which gates on a two-way street stand in the oncoming lane, and what they multiply
const BOOST = 0.1, KICK = 30;                     // boost meter for a gate, and ticks of release burst, so going for gates does not cost the run

const paved = (world, x, z, c, sf) => { world.surface(x, z, c.tx, c.tz, sf); return sf.onRoad && sf.halfW - Math.abs(sf.lat) > 0.2; };

/// Gates for a route, the same on every device: { n, s, x, z, h, side, gold, state }. side alternates: +1 toward the right, -1 toward the left.
export function layGates(route, world) {
  const g = { n: 0, s: [], x: [], z: [], h: [], side: [], gold: [], state: [] }, a = {}, b = {}, c = {}, sf = {}, { edgeLanesF: lf, edgeLanesB: lb } = world.graph || {}; let side = 1, d = FIRST;
  while (d < route.length - LAST) {
    route.at(d - BEND, a); route.at(d, c); route.at(d + BEND, b);
    const h = atan2(c.tz, c.tx);
    if (Math.abs(angDiff(atan2(a.tz, a.tx), h)) > 0.35 || Math.abs(angDiff(atan2(b.tz, b.tx), h)) > 0.35) { d += 5; continue; } // a turn is a drift already
    world.surface(c.x, c.z, c.tx, c.tz, sf);
    const room = Math.max(0, freeHalf(world, sf) - GATE_HALF - 0.4), twoWay = !!lb && sf.edge >= 0 && lb[sf.edge] > 0 && lf[sf.edge] > 0, gold = twoWay && side < 0 && g.n % GOLD_EVERY === GOLD_EVERY - 1;
    const off = !twoWay || gold ? side * Math.min(2.4, room) : Math.min(side > 0 ? 3.1 : GATE_HALF, room); // your own side: by the kerb, then by the centre line
    const x = c.x - c.tz * off, z = c.z + c.tx * off; // both lights stand on the street, or the gate moves on down the hill
    if (!paved(world, x - c.tz * GATE_HALF, z + c.tx * GATE_HALF, c, sf) || !paved(world, x + c.tz * GATE_HALF, z - c.tx * GATE_HALF, c, sf)) { d += 5; continue; }
    g.s.push(d); g.x.push(x); g.z.push(z); g.h.push(h); g.side.push(side); g.gold.push(gold); g.state.push(GATE.PENDING); g.n++;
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
          const pts = POINTS * chain * (g.gold[i] ? GOLD : 1); score.add(pts); emit(EV.GATE, pts, chain);
          b.boost = Math.min(1, b.boost + BOOST); b.burst = Math.max(b.burst, KICK);
        } else { g.state[i] = GATE.MISSED; if (g.gold[i]) continue; if (chain > 1) emit(EV.GATE_MISS, chain); chain = 0; }
      }
    },
    save: () => [next, chain, best, hits, since, ...g.state],
    load(o) { [next, chain, best, hits, since] = o; for (let i = 0; i < g.n; i++) g.state[i] = o[5 + i]; },
    hash: (h) => hashFields(h, next, chain, best, hits, since, ...g.state),
  };
}
