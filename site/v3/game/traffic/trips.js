/* Where cars go: home bases, the way between them, and the shuttle bus loops beside the hill runs. No DOM, no three.js. */
import { atan2, hypot } from '../core/dmath.js';
import { TURN } from './network.js';

const EDGE_ROOM = 13;        // home bases keep this far from the stop lines
const TIGHT = 2.95;          // on two-way streets narrower than twice this, a car leaving a driveway swings into the oncoming lane
const NEAR_RUN = 600;        // a home base this close to a hill run belongs to its neighbourhood
const TURN_COST = [0, 2, 5]; // seconds, by TURN
const ARM_COST = [0, 4, 9, 9];

export function createTrips(net, runs) {
  const routes = runs.filter((r) => !r.of); // whole roads: a run from or to a checkpoint on one has no buses of its own
  const { graph: g, nRoads, roadLen, roadS0, roadV, roadArm, main, moveOff, moveTo, moveKind, lanesOf } = net;

  // @sec: home bases a car can really use
  const road = [], at = [], side = [], kind = [], X = [], Z = [], P = {};
  for (let e = 0; e < g.nEdges; e++) for (let i = g.homeOff[e]; i < g.homeOff[e + 1]; i++) {
    const sd = g.homeSide[i]; let r = sd > 0 ? 2 * e : 2 * e + 1; if (!lanesOf(r)) r ^= 1; if (!main[r] || (g.edgeHalfW[e] < TIGHT && lanesOf(r ^ 1))) continue;
    const s = (r & 1 ? g.edgeLen[e] - g.homeS[i] : g.homeS[i]) - roadS0[r]; if (s < EDGE_ROOM || s > roadLen[r] - EDGE_ROOM) continue;
    net.lanePose(r, 0, s, P); road.push(r); at.push(s); side.push(r & 1 ? -sd : sd); kind.push(g.homeKind[i]); X.push(P.x); Z.push(P.z);
  }
  const all = [[], []]; for (let i = 0; i < road.length; i++) all[kind[i] ? 1 : 0].push(i);

  // @sec: neighbourhoods of the hill runs, where most cars live, because that is where people play
  const poly = (r) => r.edges.map(([e]) => { net.along(e, g.edgeLen[e] / 2, 0, P); return [P.x, P.z]; }), zones = [];
  for (const r of routes) { const p = poly(r), z = zones.find((q) => q.pts.some((a) => hypot(a[0] - p[0][0], a[1] - p[0][1]) < 2500)); if (z) z.pts.push(...p); else zones.push({ pts: p, homes: [[], []] }); }
  for (const z of zones) for (let i = 0; i < road.length; i++) if (z.pts.some((a) => (a[0] - X[i]) * (a[0] - X[i]) + (a[1] - Z[i]) * (a[1] - Z[i]) < NEAR_RUN * NEAR_RUN)) z.homes[kind[i] ? 1 : 0].push(i);
  const pools = zones.map((z) => z.homes).filter((h) => h[0].length > 20);
  const poolOf = (zone) => (zone >= 0 ? pools[zone] : all);
  const draw = (pool, r, com) => { const l = com && pool[1].length ? pool[1] : pool[0].length ? pool[0] : pool[1]; return l.length ? l[r.int(l.length)] : -1; };
  /// Somewhere to go from home base h: homes mostly to shops, shops mostly to homes, 400 to 3000 m away.
  function destination(zone, h, r) {
    const com = r.f() < (kind[h] ? 0.15 : 0.6); let best = -1, bd = 1e9;
    for (let k = 0; k < 14; k++) { const q = draw(poolOf(zone), r, com && k < 8), d = hypot(X[q] - X[h], Z[q] - Z[h]); if (road[q] === road[h]) continue; if (d >= 400 && d <= 3000) return q; const off = Math.abs(d - 1500); if (off < bd) { bd = off; best = q; } }
    return best;
  }

  // @sec: quickest way (A star over roads). Ties break by road id, so every device finds the same one.
  const G = new Float64Array(nRoads), from = new Int32Array(nRoads), stamp = new Uint32Array(nRoads), done = new Uint32Array(nRoads); let run = 0;
  const hk = [], hv = [];
  const less = (a, b) => hk[a] < hk[b] || (hk[a] === hk[b] && hv[a] < hv[b]), swap = (a, b) => { let t = hk[a]; hk[a] = hk[b]; hk[b] = t; t = hv[a]; hv[a] = hv[b]; hv[b] = t; };
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; } };
  const pop = () => { const v = hv[0], k = hk.pop(), w = hv.pop(); if (hk.length) { hk[0] = k; hv[0] = w; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hk.length) break; if (c + 1 < hk.length && less(c + 1, c)) c++; if (!less(c, i)) break; swap(c, i); i = c; } } return v; };
  /// Roads from `a` to `b`, both included, or null. ok(road) may rule roads out.
  function path(a, b, ok = null, busy = null, limit = 5000) {
    run++; hk.length = hv.length = 0; const head = b & 1 ? g.edgeB[b >> 1] : g.edgeA[b >> 1], tx = g.nodeX[head], tz = g.nodeZ[head];
    const est = (r) => { const n = r & 1 ? g.edgeA[r >> 1] : g.edgeB[r >> 1]; return hypot(g.nodeX[n] - tx, g.nodeZ[n] - tz) / 13; };
    G[a] = 0; from[a] = -1; stamp[a] = run; push(est(a), a);
    while (hk.length && limit-- > 0) {
      const r = pop(); if (done[r] === run) continue; done[r] = run;
      if (r === b) { const out = []; for (let q = b; q >= 0; q = from[q]) out.push(q); return out.reverse(); }
      for (let i = moveOff[r]; i < moveOff[r + 1]; i++) {
        const q = moveTo[i]; if (!main[q] || done[q] === run || (ok && !ok(q))) continue;
        const c = G[r] + TURN_COST[moveKind[i]] + ARM_COST[roadArm[r]] + roadLen[q] / roadV[q] + (roadLen[q] < 25 ? 12 : 1.5) + (busy ? busy(q) : 0);
        if (stamp[q] !== run || c < G[q]) { stamp[q] = run; G[q] = c; from[q] = r; push(c + est(q), q); }
      }
    }
    return null;
  }
  const turnOf = (r, q) => { for (let i = moveOff[r]; i < moveOff[r + 1]; i++) if (moveTo[i] === q) return moveKind[i]; return TURN.STRAIGHT; };

  // @sec: bus loops: up the hill from the end of a run to its start, and back round
  const lines = [], fits = (r) => roadLen[r] >= 17 && net.laneLat(r, 0) === net.laneLat(r, 0) && 2 * g.edgeHalfW[r >> 1] / (lanesOf(r) + lanesOf(r ^ 1)) >= 3;
  const roomy = (r) => main[r] && fits(r) && roadLen[r] >= 34;
  /// Roads beside a run that a bus can stop on, looking inwards from one end.
  const stopRoads = (list) => { const o = []; for (const [e, d] of list) for (const r of [d > 0 ? 2 * e + 1 : 2 * e, d > 0 ? 2 * e : 2 * e + 1]) if (roomy(r)) o.push(r); return o.slice(0, 5); };
  function loopFor(run) {
    for (const low of stopRoads([...run.edges].reverse())) for (const top of stopRoads(run.edges)) {
      if (low >> 1 === top >> 1) continue; const up = path(low, top, fits), down = up && path(top, low, fits); if (!down) continue;
      const loop = [...up, ...down.slice(1, -1)]; if (new Set(loop).size === loop.length) return { up, loop };
    }
    return null;
  }
  /// Where the run itself begins, a little above the bus stop: { x, z, h }.
  const startOf = ({ poly: q }, stops) => (q && q.length > 1 ? { x: q[0][0], z: q[0][2], h: atan2(q[1][2] - q[0][2], q[1][0] - q[0][0]) } : stops.find((s) => s.end === 'top'));
  routes.forEach((run, n) => {
    const found = loopFor(run); if (!found) return; const { up, loop } = found, stops = [];
    let gone = 1e9; loop.forEach((r, i) => { const end = i === 0 || i === up.length - 1; if (end || (gone > 320 && roomy(r) && !(i < up.length && i > up.length - 3) && i < loop.length - 2)) { const s = Math.min(roadLen[r] - 9, roadLen[r] * 0.5 + 8), k = lanesOf(r) - 1; net.lanePose(r, k, s, P, g.edgeHalfW[r >> 1] + 1.2); stops.push({ line: lines.length, i, road: r, s, x: P.x, y: P.y, z: P.z, h: P.h, end: i === 0 ? 'low' : end ? 'top' : '' }); gone = 0; } gone += roadLen[r]; });
    lines.push({ id: run.id ?? String(n), route: n, start: startOf(run, stops), loop, stops, len: loop.reduce((a, r) => a + roadLen[r] + 18, 0) });
  });

  net.setWide(lines.flatMap((l) => l.loop.map((r, i) => r * nRoads + l.loop[(i + 1) % l.loop.length])));

  return { homes: { road, at, side, kind, x: X, z: Z, n: road.length }, zones: pools.length, poolOf, draw, destination, path, turnOf, lines };
}
