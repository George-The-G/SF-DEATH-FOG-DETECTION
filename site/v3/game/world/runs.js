/* The runs of a level: every place where one may drop in, with every end below it, cut out of the one road that is built. tools/tracks/levels.py works them
   out from the level's level.toml and writes them into routes.json as `runs`, each { id, name, of, from, to, a, b, length, .. }: of = the id of the road, a and b = metres down it.
   Here they become routes like any other. The page and the relay do it alike. No DOM, no three.js, deterministic (CONTRACTS.md sections 3 and 4). */
import { hashStr, HASH0 } from '../core/hash.js';
import { placeName } from '../core/units.js';

const EPS = 0.01;

/** The part of a route from a to b metres down it: { poly, edges, s0, s1 } as in routes.json. */
export function cutRoute(graph, route, a, b) {
  const poly = [], P = route.poly; let s = 0;
  const mix = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t);
  for (let i = 0; i < P.length - 1; i++) {
    const dx = P[i + 1][0] - P[i][0], dz = P[i + 1][2] - P[i][2], L = Math.sqrt(dx * dx + dz * dz), e = s + L; if (L <= 0) continue;
    if (e > a && s < b) { if (!poly.length) poly.push(mix(P[i], P[i + 1], Math.max(0, a - s) / L)); poly.push(e > b ? mix(P[i], P[i + 1], (b - s) / L) : P[i + 1]); }
    s = e;
  }
  const n = route.edges.length, edges = []; let at = 0, s0 = route.s0, s1 = route.s1;
  route.edges.forEach(([e, d], k) => {
    const from = k ? (d > 0 ? 0 : graph.edgeLen[e]) : route.s0, to = k < n - 1 ? (d > 0 ? graph.edgeLen[e] : 0) : route.s1, L = Math.abs(to - from), end = at + L;
    if (end > a + EPS && at < b - EPS) { if (!edges.length) s0 = from + d * Math.max(0, a - at); s1 = from + d * Math.min(L, b - at); edges.push([e, d]); }
    at = end;
  });
  return { poly, edges, s0, s1 };
}

/** All runs of routes.json as routes. */
export const cutRuns = (graph, { routes, runs }) => runs.map((r) => ({ ...routes.find((q) => q.id === r.of), ...r, ...cutRoute(graph, routes.find((q) => q.id === r.of), r.a, r.b) }));
/** San Francisco's runs (game/data/runs.js) on these roads of it: the measured streets and the older ones differ by some metres, so a run that ends at the bottom ends where this road does. */
export const fitRuns = (routes, runs) => runs.filter((r) => routes.some((q) => q.id === r.of)).map((r) => { if (r.to.id !== 'bottom') return r; const b = routes.find((q) => q.id === r.of).length; return { ...r, b, length: b - r.a }; });
/** What tells two versions of a level apart that differ in their runs only: other ends have other parked cars. Goes at the end of worldId. */
export const runsId = (runs) => `-${(hashStr(HASH0, JSON.stringify(runs)) >>> 0).toString(16)}`;

/** What a player may choose on the road of the run that is on. routes as the game has them (core/routes.js).
    -> { starts, ends }: [{ id, name, run }] from the top down, run = the route to take for that choice: the one that keeps the other half of the pair, or else the longest there is; from, to: the ids that are on. */
export function choices(routes, on) {
  const road = on.of || on.id, all = routes.filter((r) => r.id === road || r.of === road), pick = (k, other, own) => {
    const out = [];
    for (const r of all) {
      const end = r[k], has = out.find((q) => q.id === (end ? end.id : own)), keeps = idOf(r, other) === idOf(on, other); if (!has) { out.push({ id: end ? end.id : own, name: end ? end.name : '', run: r, keeps }); continue; }
      if (end) has.name = end.name; if (keeps > has.keeps || (keeps === has.keeps && r.length > has.run.length)) { has.run = r; has.keeps = keeps; }
    }
    const at = (q) => (k === 'from' ? q.run.a || 0 : q.run.b || Infinity);
    return out.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0)).map(({ id, name, run }) => ({ id, name: placeName(name) || (k === 'from' ? 'Top' : 'Bottom'), run }));
  };
  return { starts: pick('from', 'to', 'top'), ends: pick('to', 'from', 'bottom'), from: idOf(on, 'from'), to: idOf(on, 'to') };
}
/* the road itself carries no names for its ends; the runs that share them do */
const idOf = (r, k) => (r[k] ? r[k].id : k === 'from' ? 'top' : 'bottom');
