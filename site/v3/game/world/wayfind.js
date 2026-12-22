/* Finding the way to a place in the open world, by the gravity rule: roll down, and take a bus up. Climbing a street on foot counts for much more
   than its length, so a hill above you is reached from the nearest bus stop unless the climb is tiny. No DOM, no three.js. Read by the page only: no simulation uses it. */
const CLIMB = 80;                      // each metre pushed uphill counts as this many metres of street
const AGAINST = 1.3;                   // and a one-way street the wrong way as this many times its length
const RIDE = 250, ACROSS = 1500;       // what a bus counts as (m): up its own hill, and to a hill in another part of town
const FLAT = 1.5;                      // rises smaller than this in one leg are not worth telling (m)

/** buses = [{ line, zone, stops: [{ x, z }], top: { x, z } }]: line can be boarded at any of stops, and gets off at top. Any stop leads to any top, a far one by changing buses.
    Returns { aim(q), clear(), from(x, z), get goal() }. */
export function createWayfinder({ world, buses = [] }) {
  const g = world.graph, N = g.nNodes, cost = new Float64Array(N), via = new Int32Array(N), bus = new Int16Array(N); // via = edge to take next, bus = index in buses to take next, or -1
  /* the cost of an edge from distance a to distance b along it, either way round */
  function span(e, a, b) {
    const p1 = g.polyOff[e + 1] - 1, lo = Math.min(a, b), hi = Math.max(a, b); let up = 0, y0 = 0, first = true;
    const y = (p, s) => { const L = g.ps[p + 1] - g.ps[p]; return g.py[p] + (L > 0 ? (s - g.ps[p]) / L : 0) * (g.py[p + 1] - g.py[p]); };
    for (let p = g.polyOff[e]; p < p1; p++) {
      if (g.ps[p + 1] < lo || g.ps[p] > hi) continue;
      if (first) { y0 = y(p, Math.max(lo, g.ps[p])); first = false; }
      const y1 = y(p, Math.min(hi, g.ps[p + 1])), d = b >= a ? y1 - y0 : y0 - y1; if (d > 0) up += d; y0 = y1;
    }
    return { len: hi - lo, up, cost: (hi - lo) * (b < a && g.edgeLanesB[e] === 0 ? AGAINST : 1) + up * CLIMB };
  }
  const nodeNear = (q) => { const r = world.nearestRoad(q.x, q.z, 200); return r ? (r.s < g.edgeLen[r.edge] / 2 ? g.edgeA[r.edge] : g.edgeB[r.edge]) : -1; };
  const links = buses.map((b) => ({ ...b, top: nodeNear(b.top), at: b.stops.map(nodeNear) }));
  const cost2 = new Float32Array(g.nEdges * 2); for (let e = 0; e < g.nEdges; e++) { cost2[e * 2] = span(e, 0, g.edgeLen[e]).cost; cost2[e * 2 + 1] = span(e, g.edgeLen[e], 0).cost; } // A to B, B to A
  let goal = null, end = null;

  /* a binary heap of [cost, node] */
  const heap = []; const push = (c, n) => { let i = heap.push([c, n]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++; if (heap[i][0] <= heap[k][0]) break; [heap[k], heap[i]] = [heap[i], heap[k]]; i = k; } } return top; };

  /// Set the place to go to: { x, z, ... }. False when no street is near it. Works out the way from every street at once, so from() is quick and leaving the way costs nothing.
  function aim(q) {
    const r = world.nearestRoad(q.x, q.z, 200); if (!r) return false;
    goal = q; end = r; cost.fill(Infinity); via.fill(-1); bus.fill(-1); heap.length = 0;
    const L = g.edgeLen[r.edge], set = (n, c, e, b) => { if (c < cost[n]) { cost[n] = c; via[n] = e; bus[n] = b; push(c, n); } };
    set(g.edgeA[r.edge], span(r.edge, 0, r.s).cost, r.edge, -1); set(g.edgeB[r.edge], span(r.edge, L, r.s).cost, r.edge, -1);
    while (heap.length) {
      const [c, n] = pop(); if (c > cost[n]) continue;
      for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k], toB = g.edgeB[e] === n; set(toB ? g.edgeA[e] : g.edgeB[e], c + cost2[e * 2 + (toB ? 0 : 1)], e, -1); }
      links.forEach((b, i) => { if (b.top === n) links.forEach((o) => o.at.forEach((s) => { if (s >= 0) set(s, c + (o.zone === b.zone ? RIDE : ACROSS), -1, i); })); });
    }
    return true;
  }

  /** The way from here to the goal, or to the bus that leads there: { points: [[x, y, z, tx, tz]...], dist, climb, down, line, there }, or null when there is none.
      points: every `step` metres of the first `ahead` metres. line: the bus to take at the end of this leg, -1 when the leg ends at the goal. */
  function from(x, z, ahead = 110, step = 9) {
    if (!goal) return null; const r = world.nearestRoad(x, z, 400); if (!r) return null;
    const legs = [], L = g.edgeLen[r.edge], a = span(r.edge, r.s, 0).cost + cost[g.edgeA[r.edge]], b = span(r.edge, r.s, L).cost + cost[g.edgeB[r.edge]], straight = r.edge === end.edge ? span(r.edge, r.s, end.s).cost : Infinity;
    let line = -1;
    if (straight <= a && straight <= b) legs.push([r.edge, r.s, end.s]);
    else {
      if (Math.min(a, b) === Infinity) return null;
      let n = a < b ? g.edgeA[r.edge] : g.edgeB[r.edge]; legs.push([r.edge, r.s, a < b ? 0 : L]);
      for (let k = 0; k < N; k++) {
        if (bus[n] >= 0) { line = links[bus[n]].line; break; }
        const e = via[n], fromA = g.edgeA[e] === n, l = g.edgeLen[e], last = e === end.edge && Math.abs(cost[n] - span(e, fromA ? 0 : l, end.s).cost) < 0.01;
        legs.push([e, fromA ? 0 : l, last ? end.s : fromA ? l : 0]); if (last) break; n = fromA ? g.edgeB[e] : g.edgeA[e];
      }
    }
    let dist = 0, climb = 0, next = step; const points = [], o = {};
    for (const [e, s0, s1] of legs) {
      const q = span(e, s0, s1), dir = s1 >= s0 ? 1 : -1; climb += q.up;
      while (next <= dist + q.len && next <= ahead) { world.road.along(e, s0 + dir * (next - dist), dir * Math.min(2, g.edgeHalfW[e] * 0.4), o); points.push([o.x, o.y, o.z, o.tx * dir, o.tz * dir]); next += step; } // on the right-hand side
      dist += q.len;
    }
    const [e, , s] = legs[legs.length - 1]; world.road.along(e, s, 0, o); const y1 = o.y;
    return { points, dist, climb: climb < FLAT ? 0 : climb, down: r.y - y1, line };
  }
  return { aim, from, clear() { goal = end = null; }, get goal() { return goal; } };
}

/// The buses of createActivities()'s list in the shape createWayfinder() takes. lines = traffic.lines.
export const busesOf = (list, lines) => list.filter((a) => a.kind === 'ride').map((a) => ({ line: a.line, zone: a.route.zone, stops: [{ x: a.x, z: a.z }, ...a.near], top: lines[a.line].start }));
