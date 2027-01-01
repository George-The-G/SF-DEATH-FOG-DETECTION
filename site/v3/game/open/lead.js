/* The way down a run, worked out from its line and the streets it crosses, so every run (and every way back to one) is marked by the same rules and
   none by hand: the line to ride, and the corners where a rider could go wrong. No DOM, no three.js. Read by the page only: no simulation uses it. */
import { createWayfinder } from '../world/wayfind.js';

const STEP = 2.5, ROUND = 3, SIDE = 2;       // spacing of the line (m), points either side that round it off, and how far right of the middle it runs (m)
const REACH = 12, NEAR_NODE = 9, JOIN = 18;  // a corner is measured this far either side (m); a junction this near the line is on it; closer ones are one corner
const TURN = 45, BEND = 18, STRAIGHTER = 8;  // a corner this sharp is always marked, a slighter one when another street goes straighter on by this much (degrees)
const LOST = 5, LOST_FOR = 0.6;              // off the way when this far past the kerb (m) for this long (s)
const AROUND = 150, CLIMB = 10;              // turning back counts as this much street (m); a way back with more climb than this is not one (m)
const AFTER = 70;                            // the way back goes on this far along the run, so the corner into it is marked too (m)

const DEG = 180 / Math.PI, turnOf = (ax, az, bx, bz) => Math.atan2(ax * bz - az * bx, ax * bx + az * bz) * DEG; // + to the right

/// A way to follow. poly = [[x, z], ...]; side: metres right of it to ride, less on a narrow street.
/// { n, length, x, y, z, tx, tz, s, half, turns: [{ s, angle, name, x, y, z, h }] }: x, z, h of a turn are where a sign stands and the way a rider looks at it; y in true metres.
export function layWay(world, poly, side = SIDE, named = true) {
  const g = world.graph, sf = {}, raw = []; let carry = 0;
  for (let i = 0; i + 1 < poly.length; i++) {
    const [x0, z0] = poly[i], dx = poly[i + 1][0] - x0, dz = poly[i + 1][1] - z0, L = Math.hypot(dx, dz); if (L < 0.01) continue;
    for (; carry < L; carry += STEP) raw.push([x0 + dx * carry / L, z0 + dz * carry / L, dx / L, dz / L]); carry -= L;
  }
  const n = raw.length, X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), T = new Float64Array(n), U = new Float64Array(n), S = new Float64Array(n), W = new Float64Array(n);
  const lane = raw.map(([x, z, tx, tz]) => { world.surface(x, z, tx, tz, sf); const o = side ? Math.min(side, (sf.halfW || 4) * 0.4) : 0; return [x - tz * o, z + tx * o]; });
  let hint;
  for (let i = 0; i < n; i++) {
    let x = 0, z = 0, w = 0; const r = Math.min(ROUND, i, n - 1 - i); for (let k = -r; k <= r; k++) { const q = ROUND + 1 - Math.abs(k); x += lane[i + k][0] * q; z += lane[i + k][1] * q; w += q; }
    x /= w; z /= w; const [cx, cz, tx, tz] = raw[i];
    for (let k = 0; k < 3; k++) { world.surface(x, z, tx, tz, sf, hint); if (sf.onRoad) break; x = (x + cx) / 2; z = (z + cz) / 2; } // never over the kerb
    X[i] = x; Z[i] = z; Y[i] = hint = sf.y; W[i] = sf.halfW || 4;
  }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], L = Math.hypot(dx, dz) || 1; T[i] = dx / L; U[i] = dz / L; if (i) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); }
  const way = { n, length: n ? S[n - 1] : 0, x: X, y: Y, z: Z, tx: T, tz: U, s: S, half: W, turns: [] };

  /* the junctions on the way, in order, and at each the choice a rider has there */
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of raw) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const met = [];
  for (let k = 0; k < g.nNodes; k++) {
    const nx = g.nodeX[k], nz = g.nodeZ[k]; if (g.nodeOff[k + 1] - g.nodeOff[k] < 3 || nx < x0 - NEAR_NODE || nx > x1 + NEAR_NODE || nz < z0 - NEAR_NODE || nz > z1 + NEAR_NODE) continue;
    let was = -1e9; // a way may pass the same junction twice
    for (let i = 0; i < n; i++) if (S[i] > was + 4 * REACH && Math.hypot(raw[i][0] - nx, raw[i][1] - nz) < NEAR_NODE) {
      let b = i; while (b + 1 < n && Math.hypot(raw[b + 1][0] - nx, raw[b + 1][1] - nz) < Math.hypot(raw[b][0] - nx, raw[b][1] - nz)) b++;
      met.push({ i: b, k, s: S[b] }); was = S[b];
    }
  }
  met.sort((a, b) => a.s - b.s);
  const dirAt = (s) => { const i = at(way, s); return [T[i], U[i]]; };
  for (let i = 0; i < met.length;) {
    let j = i; while (j + 1 < met.length && met[j + 1].s - met[j].s < JOIN) j++;
    const a = met[i], b = met[j], [ix, iz] = dirAt(a.s - REACH), [ox, oz] = dirAt(b.s + REACH), angle = turnOf(ix, iz, ox, oz), big = Math.abs(angle); let wrong = null;
    if (big >= BEND) for (let m = i; m <= j; m++) for (let q = g.nodeOff[met[m].k]; q < g.nodeOff[met[m].k + 1]; q++) { // the street a rider would take without thinking: the one straightest on
      const e = g.nodeEdge[q], fromA = g.edgeA[e] === met[m].k, p = fromA ? g.polyOff[e] : g.polyOff[e + 1] - 1, d = fromA ? 1 : -1; let r = p; const end = fromA ? g.polyOff[e + 1] - 1 : g.polyOff[e];
      while (r !== end && Math.abs(g.ps[r] - g.ps[p]) < REACH) r += d; const ax = g.px[r] - g.px[p], az = g.pz[r] - g.pz[p], L = Math.hypot(ax, az); if (L < JOIN / 2) continue;
      const off = Math.abs(turnOf(ix, iz, ax, az)); if (Math.abs(turnOf(ox, oz, ax, az)) > 15 && off < 60 && (!wrong || off < wrong.off)) wrong = { off, x: ax / L, z: az / L, node: met[m].k };
    }
    i = j + 1; if (a.s < 4 || b.s > way.length - 4 || !(big >= TURN || (wrong && wrong.off + STRAIGHTER < big))) continue;
    const node = wrong ? wrong.node : b.k, wx = wrong ? wrong.x : ix, wz = wrong ? wrong.z : iz, out = Math.max(g.nodeR[node], W[at(way, b.s + REACH)]) + 2.5, x = g.nodeX[node] + wx * out, z = g.nodeZ[node] + wz * out;
    const l = at(way, b.s + 25), road = world.nearestRoad(X[l], Z[l], 30);
    way.turns.push({ s: (a.s + b.s) / 2, angle, name: named && road ? g.streets[g.edgeStreet[road.edge]] || '' : '', x, y: world.surface(x, z, wx, wz, sf, g.nodeY[node]).y, z, h: Math.atan2(iz, ix) });
  }
  return way;
}

/// The point of a way nearest to distance s along it.
export function at(way, s) { let lo = 0, hi = way.n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (way.s[m] < s) lo = m + 1; else hi = m; } return lo; }

/* the point of a way nearest to (x, z) between two distances along it */
function nearest(way, x, z, from, to) {
  let best = -1, d2 = Infinity; for (let i = at(way, from); i < way.n && way.s[i] <= to; i++) { const q = (way.x[i] - x) ** 2 + (way.z[i] - z) ** 2; if (q < d2) { d2 = q; best = i; } }
  return best < 0 ? null : { i: best, d: Math.sqrt(d2) };
}

/** Keeps a rider on a run. const lead = createLead({ world }); lead.set(route) or lead.set(null); every frame: const c = lead.look(s, dt).
    c = { way, s, on, back, turn, dist, then, around, stuck }, or null with no run. way: the line to draw and s where the rider is along it. back: this is the way back to the
    run after a wrong turn. turn: the next corner, dist metres off, then: the one right after it. lost: seconds off the run. around: riding against the way. stuck: no way back without a real climb. */
export function createLead({ world, named = true }) {
  let route = null, run = null, finder = null, detour = null, s = 0, on = false, off = 0, aimed = false, wait = 0; const c = {};
  const kerb = (way, i) => way.half[i] * 1.4 + LOST;
  function follow(way, x, z, from) {
    let q = nearest(way, x, z, from - 30, from + 60); if (!q || q.d > kerb(way, q.i)) q = nearest(way, x, z, 0, Infinity);
    return q && q.d <= kerb(way, q.i) ? q : null;
  }
  /* from a wrong street: downhill to the run again, further on if need be */
  function wayBack(b) {
    if (!finder) finder = createWayfinder({ world }); if (!aimed) aimed = finder.aimRun(route); if (!aimed) return null;
    const v = Math.hypot(b.vx || 0, b.vz || 0), h = v > 1 ? Math.atan2(b.vz, b.vx) : b.h, w = finder.back(b.x, b.z, Math.cos(h), Math.sin(h), AROUND); if (!w || w.climb > CLIMB) return null;
    const poly = w.points, q = nearest(run, w.end.x, w.end.z, 0, Infinity); for (let i = q.i + 2; i < run.n && run.s[i] < run.s[q.i] + AFTER; i += 2) poly.push([run.x[i], run.z[i]]);
    return poly.length > 2 ? layWay(world, poly, 0, named) : null;
  }
  return {
    set(r) { if (r === route) return; route = r; run = r ? layWay(world, r.px.map((x, i) => [x, r.pz[i]]), undefined, named) : null; detour = null; aimed = false; s = off = wait = 0; on = true; },
    get route() { return route; }, get run() { return run; },
    look(b, dt) {
      if (!run || run.n < 8) return null; wait -= dt;
      let q = follow(run, b.x, b.z, s), way = run;
      if (q) { on = true; off = 0; detour = null; s = run.s[q.i]; } else { off += dt; if (on && off > LOST_FOR) { on = false; wait = 0; } }
      if (!on) {
        q = detour ? follow(detour.way, b.x, b.z, detour.s) : null; if (q) { detour.s = detour.way.s[q.i]; detour.off = 0; } else if (detour) detour.off += dt;
        if ((!detour || detour.off > LOST_FOR) && wait <= 0) { wait = 1; const w = wayBack(b); detour = w ? { way: w, s: 0, off: 0 } : null; q = detour ? { i: 0 } : null; } // at most one search a second
        if (detour) way = detour.way;
      }
      const here = way === run ? s : detour.s, i = at(way, here), v = Math.hypot(b.vx || 0, b.vz || 0), k = way.turns.findIndex((t) => t.s > here - 4), t = k < 0 ? null : way.turns[k], u = t && way.turns[k + 1];
      c.way = !on && !detour ? null : way; c.s = here; c.on = on; c.back = !on; c.lost = off; c.stuck = !on && !detour; c.turn = c.stuck ? null : t; c.dist = t ? Math.max(0, t.s - here) : 0; c.then = t && u && u.s - t.s < 60 ? u : null;
      c.around = !c.stuck && v > 1.5 && b.vx * way.tx[i] + b.vz * way.tz[i] < -0.5 * v; return c;
    },
  };
}
