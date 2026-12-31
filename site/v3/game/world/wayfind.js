/* Finding the way to a place in the open world, by the gravity rule: roll down, and take a bus up. Climbing a street on foot counts for much more
   than its length, so a hill above you is reached from the nearest bus stop unless the climb is tiny. No DOM, no three.js. Read by the page only: no simulation uses it. */
const CLIMB = 80;                      // each metre pushed uphill counts as this many metres of street
const AGAINST = 1.3;                   // and a one-way street the wrong way as this many times its length
const RIDE = 250, ACROSS = 1500;       // what a bus counts as (m): up its own hill, and to a hill in another part of town
const KEEP = 6, SOON = 60;             // stay on the way while this near its kerb (m), looking this far along it: where streets lie almost on top of each other the nearest one flips
const BACK = 25;                       // but look for a better way after rolling this far back along it (m)
const WRONG = 12, SHUT = 30;            // at the wheel: a one-way street the wrong way, and a street closed to cars, count as so many times their length
const NOCAR = 4;                       // graph.edgeFlags bit: no cars there
const FLAT = 1.5;                      // rises smaller than this in one leg are not worth telling (m)

const far = (dx, dz) => Math.sqrt(dx * dx + dz * dz);

/** buses = [{ line, zone, stops: [{ x, z }], top: { x, z } }]: line can be boarded at any of stops, and gets off at top. Any stop leads to any top, a far one by changing buses.
    car: at the wheel, where climbing costs nothing and one-way streets are kept to.
    Returns { aim(q), clear(), from(x, z), get goal() }. */
export function createWayfinder({ world, buses = [], car = false }) {
  const g = world.graph, N = g.nNodes, cost = new Float64Array(N), via = new Int32Array(N), last = new Int16Array(N); // via = edge to take next, last = index in ends when that edge has the end of this leg on it, or -1
  /* the cost of an edge from distance a to distance b along it, either way round */
  function span(e, a, b) {
    const p1 = g.polyOff[e + 1] - 1, lo = Math.min(a, b), hi = Math.max(a, b); let up = 0, y0 = 0, first = true;
    const y = (p, s) => { const L = g.ps[p + 1] - g.ps[p]; return g.py[p] + (L > 0 ? (s - g.ps[p]) / L : 0) * (g.py[p + 1] - g.py[p]); };
    for (let p = g.polyOff[e]; p < p1; p++) {
      if (g.ps[p + 1] < lo || g.ps[p] > hi) continue;
      if (first) { y0 = y(p, Math.max(lo, g.ps[p])); first = false; }
      const y1 = y(p, Math.min(hi, g.ps[p + 1])), d = b >= a ? y1 - y0 : y0 - y1; if (d > 0) up += d; y0 = y1;
    }
    if (car) return { len: hi - lo, up, cost: (hi - lo) * (b < a && g.edgeLanesB[e] === 0 ? WRONG : 1) * (g.edgeFlags[e] & NOCAR ? SHUT : 1) };
    return { len: hi - lo, up, cost: (hi - lo) * (b < a && g.edgeLanesB[e] === 0 ? AGAINST : 1) + up * CLIMB };
  }
  const nodeNear = (q) => { const r = world.nearestRoad(q.x, q.z, 200); return r ? (r.s < g.edgeLen[r.edge] / 2 ? g.edgeA[r.edge] : g.edgeB[r.edge]) : -1; };
  /* where a leg can end: 0 is the goal, the others are bus stops. cost = what is left from there, line = the bus to take, both set by aim() */
  const ends = [null], tops = buses.map((b) => nodeNear(b.top));
  buses.forEach((b) => { for (const q of b.stops) { const r = world.nearestRoad(q.x, q.z, 200); if (r) ends.push({ edge: r.edge, s: r.s, zone: b.zone, cost: Infinity, line: -1 }); } });
  const cost2 = new Float32Array(g.nEdges * 2); for (let e = 0; e < g.nEdges; e++) { cost2[e * 2] = span(e, 0, g.edgeLen[e]).cost; cost2[e * 2 + 1] = span(e, g.edgeLen[e], 0).cost; } // A to B, B to A
  let goal = null, kept = null; // kept: the legs last returned, from the player on

  /* a binary heap of [cost, node] */
  const heap = []; const push = (c, n) => { let i = heap.push([c, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };

  const set = (n, c, e, k) => { if (c < cost[n]) { cost[n] = c; via[n] = e; last[n] = k; push(c, n); } };
  const relax = (k) => { const { edge, s, cost: c } = ends[k]; set(g.edgeA[edge], c + span(edge, 0, s).cost, edge, k); set(g.edgeB[edge], c + span(edge, g.edgeLen[edge], s).cost, edge, k); };
  function settle() {
    while (heap.length) {
      const [c, n] = pop(); if (c > cost[n]) continue;
      for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k], toB = g.edgeB[e] === n; set(toB ? g.edgeA[e] : g.edgeB[e], c + cost2[e * 2 + (toB ? 0 : 1)], e, -1); }
      buses.forEach((b, i) => { if (tops[i] === n) for (let k = 1; k < ends.length; k++) { const t = c + (ends[k].zone === b.zone ? RIDE : ACROSS); if (t < ends[k].cost) { ends[k].cost = t; ends[k].line = b.line; relax(k); } } });
    }
  }
  /// Set the place to go to: { x, z, ... }. False when no street is near it. Works out the way from every street at once, so from() is quick and leaving the way costs nothing.
  function aim(q) {
    const r = world.nearestRoad(q.x, q.z, 200); if (!r) return false;
    goal = q; kept = null; cost.fill(Infinity); via.fill(-1); last.fill(-1); heap.length = 0;
    ends[0] = { edge: r.edge, s: r.s, zone: '', cost: 0, line: -1 }; for (let k = 1; k < ends.length; k++) { ends[k].cost = Infinity; ends[k].line = -1; } relax(0); settle();
    return true;
  }

  /// Set a whole run (core/routes.js) as the place to go to: from any street, the way that brings you to its finish soonest, joining it wherever that is best. For back(), on a finder of its own: aim() does not work after it.  Drops the buses.
  function aimRun(route) {
    goal = kept = null; cost.fill(Infinity); via.fill(-1); last.fill(-1); heap.length = 0; ends.length = 1; const q = {};
    for (let d = 0; d < route.length; d += 20) { route.at(d, q); const r = world.nearestRoad(q.x, q.z, 15); if (r) ends.push({ edge: r.edge, s: r.s, zone: '', cost: route.length - d, line: -1, x: q.x, z: q.z }); }
    ends.shift(); ends.forEach((_, k) => relax(k)); settle(); return ends.length > 0;
  }
  /// After aimRun: the way from here to the run, { points: [[x, z]...], end: { x, z }, climb }, or null. around: what turning back from the heading (hx, hz) counts as (m).
  function back(x, z, hx, hz, around) {
    const r = world.nearestRoad(x, z, 400), o = {}; if (!r) return null; world.road.along(r.edge, r.s, 0, o);
    const f = o.tx * hx + o.tz * hz, way = plan(r, f > 0.3 ? around : 0, f < -0.3 ? around : 0); if (!way) return null;
    const points = []; let climb = 0;
    for (const [e, s0, s1] of way.legs) { const q = span(e, s0, s1), dir = s1 >= s0 ? 1 : -1, n = Math.max(1, Math.ceil(q.len / 5)); climb += q.up; for (let i = 0; i < n; i++) { world.road.along(e, s0 + (s1 - s0) * i / n, dir * Math.min(2, g.edgeHalfW[e] * 0.4), o); points.push([o.x, o.z]); } }
    return { points, end: way.end, climb };
  }

  /* the cheapest way from a point on a street: { legs: [[edge, from, to]...], end }. toA, toB: added to the cost of setting off that way */
  function plan(r, toA = 0, toB = 0) {
    const e0 = r.edge, L = g.edgeLen[e0], a = span(e0, r.s, 0).cost + cost[g.edgeA[e0]] + toA, b = span(e0, r.s, L).cost + cost[g.edgeB[e0]] + toB;
    let best = Math.min(a, b), k = -1; ends.forEach((t, i) => { if (t.edge === e0) { const c = span(e0, r.s, t.s).cost + t.cost + (t.s < r.s ? toA : toB); if (c <= best) { best = c; k = i; } } }); // the end may be on this very street
    if (best === Infinity) return null; if (k >= 0) return { legs: [[e0, r.s, ends[k].s]], end: ends[k] };
    const legs = [[e0, r.s, a < b ? 0 : L]];
    for (let n = a < b ? g.edgeA[e0] : g.edgeB[e0]; ;) {
      const e = via[n], fromA = g.edgeA[e] === n, l = g.edgeLen[e]; k = last[n]; legs.push([e, fromA ? 0 : l, k >= 0 ? ends[k].s : fromA ? l : 0]);
      if (k >= 0) return { legs, end: ends[k] }; n = fromA ? g.edgeB[e] : g.edgeA[e];
    }
  }
  /* the way last returned, shortened to where the player is now, or null when they have left it. On the pavement of a later street of the way counts as
     having got that far: at a sharp fork the way goes out to the corner and back over nearly the same ground, and nobody rides out to the tip */
  function keep(x, z) {
    if (!kept) return null; let best = -1, at = 0, off = Infinity, run = 0;
    for (let i = 0; i < kept.legs.length && run < SOON; i++) {
      let near = Infinity, here = 0; const [e, s0, s1] = kept.legs[i], lo = i ? Math.min(s0, s1) : 0, hi = i ? Math.max(s0, s1) : g.edgeLen[e];
      for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) {
        const dx = g.px[p + 1] - g.px[p], dz = g.pz[p + 1] - g.pz[p], u = Math.min(1, Math.max(0, ((x - g.px[p]) * dx + (z - g.pz[p]) * dz) / (dx * dx + dz * dz || 1e-9))), s = g.ps[p] + u * (g.ps[p + 1] - g.ps[p]);
        if (s < lo - 0.01 || s > hi + 0.01) continue;
        const d = far(g.px[p] + u * dx - x, g.pz[p] + u * dz - z) - g.edgeHalfW[e]; if (d < near) { near = d; here = s; }
      }
      if (near < off || near < 0) { off = near; best = i; at = here; }
      run += Math.abs(s1 - s0);
    }
    if (off > KEEP) return null;
    const legs = kept.legs.slice(best); legs[0] = [legs[0][0], at, legs[0][2]]; return { legs, end: kept.end, low: kept.low };
  }

  /** The way from here to the goal, or to the bus that leads there: { points: [[x, y, z, tx, tz]...], head, dist, climb, down, line }, or null when there is none.
      points: every `step` metres of the first `ahead` metres, and the end when it is that near. head: the one to steer for. line: the bus to take at the end of this leg, -1 when the leg ends at the goal. */
  function from(x, z, ahead = 110, step = 9) {
    if (!goal) return null; let way = keep(x, z);
    if (!way) { const r = world.nearestRoad(x, z, 400); way = r && plan(r); }
    kept = way; if (!way) return null;
    const { legs, end } = way, points = [], o = {}; let dist = 0, climb = 0, next = step;
    for (const [e, s0, s1] of legs) {
      const q = span(e, s0, s1), dir = s1 >= s0 ? 1 : -1; climb += q.up;
      while (next <= dist + q.len && next <= ahead) { world.road.along(e, s0 + dir * (next - dist), dir * Math.min(2, g.edgeHalfW[e] * 0.4), o); points.push([o.x, o.y, o.z, o.tx * dir, o.tz * dir]); next += step; } // on the right-hand side
      dist += q.len;
    }
    if (dist > way.low + BACK) { kept = null; return from(x, z, ahead, step); }
    way.low = Math.min(way.low ?? dist, dist); // the nearest the player has been on this way
    const [e, f, s] = legs[legs.length - 1], dir = s >= f ? 1 : -1; world.road.along(e, s, 0, o); const y1 = o.y; if (dist <= ahead) points.push([o.x, o.y, o.z, o.tx * dir, o.tz * dir]);
    world.road.along(legs[0][0], legs[0][1], 0, o);
    const head = points.find((p, i) => (i > 0 || points.length === 1) && far(p[0] - x, p[2] - z) > step / 2) || points[points.length - 1] || null; // round a hairpin the way comes back past the player
    return { points, head, dist, climb: climb < FLAT ? 0 : climb, down: o.y - y1, line: end.line };
  }
  return { aim, from, aimRun, back, clear() { goal = kept = null; }, get goal() { return goal; } };
}

/// The buses of createActivities()'s list in the shape createWayfinder() takes. lines = traffic.lines.
export const busesOf = (list, lines) => list.filter((a) => a.kind === 'ride').map((a) => ({ line: a.line, zone: a.route.zone, stops: [{ x: a.x, z: a.z }, ...a.near], top: lines[a.line].start }));
