/* San Francisco's roads as they are now: a top or a bottom that George moved after the city was built (game/data/ends.js, written by tools/tracks/city.py) laid over the built ones. Nothing else of the city changes.
   A level needs none of this: its own routes.json is changed. No DOM, no three.js, deterministic. */
import { ENDS } from '../data/ends.js';

/** Are these the streets that the moved roads lie on? The older city has others, and keeps its roads as they were built. */
const fits = (graph, E) => graph.nEdges === E.edges;

/** The columns of the weather file along a road, by each 20 m of it, from those of its streets. */
function wetColumns(graph, { edges, s0, s1 }) {
  const out = []; let far = 0;
  edges.forEach(([e, d], k) => {
    const L = graph.edgeLen[e], from = k ? (d > 0 ? 0 : L) : s0, to = k < edges.length - 1 ? (d > 0 ? L : 0) : s1, o = graph.wetOff[e], n = graph.wetOff[e + 1] - o;
    for (let i = 0; i < n; i++) { const s = (from + to) / 2, at = n > 1 ? L * i / (n - 1) : s, m = (at - from) * d; if (m < 0 || (to - at) * d < 0) continue; const b = Math.floor((far + m) / 20), c = graph.wetCol[o + i]; (out[b] ||= []).includes(c) || out[b].push(c); }
    far += Math.abs(to - from);
  });
  return Array.from(out, (c) => c || []);
}

/** The game's roads (routes.json) and its runs (data/runs.js), with the moved ends. A run on a road that these streets do not have like this is left out. */
export function withEnds(graph, routes, runs, E = ENDS) {
  if (!fits(graph, E)) return { routes, runs: runs.filter((r) => !E.roads[r.of]?.edges) };
  return { routes: routes.map((r) => { const q = E.roads[r.id]; if (!q) return r; const { st, streets, ...own } = q; return { ...r, ...own, ...(own.edges ? { wetCols: wetColumns(graph, own) } : {}) }; }), runs };
}

/** The same for the list of the weather app (data/routes.json). city: the id of the city on the page. */
export function listWithEnds(doc, city, E = ENDS) {
  if (city !== E.city) return doc;
  return { ...doc, routes: doc.routes.map((r) => {
    const q = E.roads[r.id]; if (!q) return r; const poly = q.poly || r.poly, end = (k, p) => ({ ...r[k], ...(q[k] ? { label: q[k] } : {}), p }); let far = 0; const step = (a, b) => { const dx = b[0] - a[0], dz = b[2] - a[2]; return Math.sqrt(dx * dx + dz * dz); };
    return { ...r, name: q.name || r.name, poly, start: end('start', poly[0]), end: end('end', poly[poly.length - 1]), ...(q.poly ? { s: poly.map((p, i) => (far += i ? step(poly[i - 1], p) : 0)), st: q.st, streets: q.streets, length_m: q.length, drop_m: q.drop_m, climb_m: q.climb_m } : {}) };
  }) };
}

/** What goes into the name of the world, so that only players on the same roads meet; null while none was moved. */
export const endsId = (E = ENDS) => (Object.keys(E.roads).length ? E.roads : null);
