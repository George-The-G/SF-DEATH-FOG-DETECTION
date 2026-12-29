/* Traffic of a level outside the city: cars that come up the hill one is going down, as many every five minutes as the player chose at the top (open/hilltop.js).
   Same interface as traffic/cars.js, whose junctions it keeps, so modes, rivals, crowd and pictures do not know the difference: n, near, view, take, step, save, load, hash.
   They come in on the road beyond the end of the run and leave on the road beyond its start, one lane, nobody overtakes. Fair to somebody coming down fast: they keep to the
   outside of their own lane, slow down for a bend as far as they can see round it, and sound the horn before one that hides them (unseen). No DOM, no three.js. */
import { wrap, clamp, lerp, atan2, cos, sin, log } from '../core/dmath.js';
import { hashInt, hashNum } from '../core/hash.js';
import { rng } from '../core/rng.js';
import { KIND, STREAM, NET, SLOW_DT as DT } from '../core/const.js';
import { createTraffic, LEN } from './cars.js';

export const MOST = 100, EVERY = 300;        // the slider's end, cars in so many seconds on average
const STEP = 2, BEYOND = 320;                // metres between points of the way; how far beyond both ends of the run it goes on
const LANE = 0.58, EDGE = 1.18;              // where they drive: this share of the way from the middle to the edge, and never nearer to the edge (m)
const TOP = 14.5, SIDEWAYS = 2.7, SLOWEST = 2.6; // m/s on an open stretch at most, m/s2 in a bend, m/s in the tightest one
const VERGE = 5, SEES = 140;                 // one sees along the road and this far (m) beside the line of sight, no more: banks and trees stand there; and how far at most
const HEADWAY = 1.15, REST = 2, PICK = 1.7, BRAKE = 5.5; // s and m kept to the car ahead, m/s2
const VAN = 0.16, QUEUE = 8;                 // share of vans; cars waiting to come in at most
export const SIGHT = 260;                    // m from the player within which a new setting takes no car away and puts none
const WARN = 3.6, SOON = 0.7;                // s before they meet that a hidden car sounds its horn, and too late to

/** The way up as points STEP apart: { n, x, y, z, h, v (m/s they drive there), sees (m), edge, es (metres along that edge) }. run = { edges: [[edge, dir]], s0, s1 } as in routes.json, listed downhill. */
export function wayUp(graph, world, run) {
  const g = graph, P = {}, legs = run.edges.map(([e, d]) => [e, d, d > 0 ? 0 : g.edgeLen[e], d > 0 ? g.edgeLen[e] : 0]); // downhill: edge, way, from, to
  const used = new Set(legs.map((l) => l[0]));
  /* on along the straightest road from the end of a leg; up: they drive away from there, else towards it */
  const on = ([e, d], up) => {
    const node = d > 0 ? g.edgeB[e] : g.edgeA[e]; world.along(e, d > 0 ? g.edgeLen[e] : 0, 0, P); const hx = P.tx * d, hz = P.tz * d; let best = null, bw = -Infinity;
    for (let k = g.nodeOff[node]; k < g.nodeOff[node + 1]; k++) {
      const f = g.nodeEdge[k]; if (used.has(f)) continue; const q = g.edgeA[f] === node ? 1 : -1; if (!((q > 0) === up ? g.edgeLanesF[f] : g.edgeLanesB[f])) continue;
      world.along(f, q > 0 ? 0 : g.edgeLen[f], 0, P); const w = hx * P.tx * q + hz * P.tz * q; if (w > bw) { bw = w; best = [f, q, q > 0 ? 0 : g.edgeLen[f], q > 0 ? g.edgeLen[f] : 0]; }
    }
    if (best) used.add(best[0]); return best;
  };
  const first = legs[0], last = legs[legs.length - 1]; let below = Math.abs(last[3] - run.s1), above = Math.abs(first[2] - run.s0);
  for (let l = last; below < BEYOND && (l = on(l, false));) { legs.push(l); below += g.edgeLen[l[0]]; }
  for (let l = [first[0], -first[1]]; above < BEYOND && (l = on(l, true));) { legs.unshift([l[0], -l[1], l[3], l[2]]); above += g.edgeLen[l[0]]; }
  const cut = (leg, end, by) => { if (by > 0) leg[end] += (leg[end] > leg[5 - end] ? -1 : 1) * Math.min(by, Math.max(0, g.edgeLen[leg[0]] - 1)); }; // no further than needed
  cut(legs[legs.length - 1], 3, below - BEYOND); cut(legs[0], 2, above - BEYOND);
  // up the hill, on their side of the road
  let X = [], Z = [], Y = [], E = [], S = [];
  for (let k = legs.length - 1; k >= 0; k--) {
    const [e, d, a, b] = legs[k], L = Math.abs(b - a), m = Math.max(1, Math.round(L / STEP)), hw = g.edgeHalfW[e], lat = Math.min(hw * LANE, hw - EDGE);
    for (let i = 0; i < m; i++) { const s = b + (a - b) * i / m; world.along(e, s, -d * lat, P); X.push(P.x); Y.push(P.y); Z.push(P.z); E.push(e); S.push(s); }
  }
  for (let pass = 0; pass < 3; pass++) for (const A of [X, Z]) { let was = A[0]; for (let i = 1; i < A.length - 1; i++) { const now = A[i]; A[i] = (was + 2 * now + A[i + 1]) / 4; was = now; } } // round the corners off
  // the same way again, in even steps of what is really driven
  const x = [], y = [], z = [], edge = [], es = []; let left = 0;
  for (let i = 0; i < X.length - 1; i++) {
    const dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], L = Math.sqrt(dx * dx + dz * dz); let at = left;
    for (; at < L; at += STEP) { const u = at / L; x.push(X[i] + dx * u); z.push(Z[i] + dz * u); y.push(Y[i] + (Y[i + 1] - Y[i]) * u); edge.push(E[i]); es.push(E[i] === E[i + 1] ? S[i] + (S[i + 1] - S[i]) * u : S[i]); }
    left = at - L;
  }
  const n = x.length, h = new Float64Array(n), v = new Float64Array(n), sees = new Float64Array(n), q = {};
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); h[i] = atan2(z[b] - z[a], x[b] - x[a]); q.y = world.surface(x[i], z[i], 0, 0, P, y[i]).y; if (Math.abs(q.y - y[i]) < 3) y[i] = q.y; }
  const way = { n, x, y, z, h, v, sees, edge, es };
  for (let i = 0; i < n; i++) {
    let j = i + 2; while (j < n - 1 && (j - i) * STEP < SEES && inSight(way, i, j + 2)) j += 2; sees[i] = j >= n - 2 ? SEES : (j - i) * STEP;
    const turn = Math.abs(wrap(h[Math.min(n - 1, i + 2)] - h[Math.max(0, i - 2)])) / (4 * STEP);
    v[i] = clamp(Math.min(g.edgeSpeed[edge[i]] * 0.92, TOP, Math.sqrt(SIDEWAYS / Math.max(turn, 1e-3)), Math.sqrt(3 * sees[i])), SLOWEST, TOP); // able to stop in half of what they see
  }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * 1.6 * STEP));
  return way;
}
/** Is point j of the way in plain sight from point i? The road between them must stay near the line of sight. */
export function inSight(way, i, j) {
  if (i > j) { const t = i; i = j; j = t; } j = Math.min(j, way.n - 1); const { x, z } = way, dx = x[j] - x[i], dz = z[j] - z[i], L = Math.sqrt(dx * dx + dz * dz) || 1;
  for (let k = i + 1; k < j; k++) if (Math.abs((x[k] - x[i]) * dz - (z[k] - z[i]) * dx) > VERGE * L) return false; return true;
}

/** run: see wayUp. closed: the road is closed to traffic (level.toml), so no car ever comes. per5: cars every five minutes to begin with. The rest as for createTraffic. */
export function createClimb({ graph, session, world, run, per5 = 0, closed = false }) {
  const base = createTraffic({ graph, session: { ...session, density: 0 }, world }), way = wayUp(graph, world, run), end = (way.n - 1) * STEP, seed = session.seed;
  const due = new Float64Array(way.n); for (let i = 1; i < way.n; i++) due[i] = due[i - 1] + STEP / (0.76 * way.v[i]); // seconds from the bottom to each point, as measured: slower than they would like
  const n = Math.min(1200, Math.ceil(due[way.n - 1] * MOST / EVERY * 1.7) + 30), F = () => new Float64Array(n), p = F(), v = F(), acc = F(), keen = F(), x = F(), y = F(), z = F(), h = F(), x0 = F(), y0 = F(), z0 = F(), h0 = F(), on = new Uint8Array(n), kind = new Uint8Array(n);
  const span = new Map(); for (let i = 0; i < way.n; i++) { const q = span.get(way.edge[i]); if (q) q[1] = i; else span.set(way.edge[i], [i, i]); }
  let row = [], steps = 0, born = 0, rate = 0, floor = 0, gap = 0, waiting = 0, blocked = []; // row: the cars on the way, the highest first; gap: steps until another one comes

  const want = () => (closed ? 0 : Math.max(rate, floor)), draw = () => rng(seed, STREAM.TRIPS, 0x30000000 + (born++ & 0xfffffff)), wait = (r) => -log(1 - r.f()) * EVERY / want();
  function pose(i) { const a = clamp(p[i] / STEP, 0, way.n - 1.001), k = Math.floor(a), u = a - k; x[i] = lerp(way.x[k], way.x[k + 1], u); y[i] = lerp(way.y[k], way.y[k + 1], u); z[i] = lerp(way.z[k], way.z[k + 1], u); h[i] = wrap(way.h[k] + wrap(way.h[k + 1] - way.h[k]) * u); }
  const settle = (i) => { x0[i] = x[i]; y0[i] = y[i]; z0[i] = z[i]; h0[i] = h[i]; };
  /** Somebody new at metre s, or -1 when there is no room for them in the lists. */
  function add(r, s) {
    let i = 0; while (i < n && on[i]) i++; if (i === n) return -1;
    on[i] = 1; p[i] = s; kind[i] = r.f() < VAN ? KIND.VAN : KIND.CAR; keen[i] = 0.86 + 0.14 * r.f(); v[i] = way.v[Math.floor(s / STEP)] * keen[i]; acc[i] = 0; pose(i); settle(i); return i;
  }
  const near2 = (px, pz, at) => (Array.isArray(at) ? at.some((q) => near2(px, pz, q)) : !!at && (px - at.x) * (px - at.x) + (pz - at.z) * (pz - at.z) < SIGHT * SIGHT);
  /** The road as it would be had cars come like this all along, except where the player can see it. at = { x, z }, several of them, or null. */
  function refill(at) {
    const stay = row.filter((i) => near2(x[i], z[i], at)); for (const i of row) on[i] = 0; for (const i of stay) on[i] = 1; row = stay.slice(); gap = waiting = 0; if (!want()) return;
    const r = draw(); let t = 0, was = -9, k = 0, low = -9;
    for (;;) {
      t += wait(r); const u = Math.max(t, was + HEADWAY); if (u >= due[way.n - 1]) break; was = u; while (due[k + 1] < u) k++; let s = (k + (u - due[k]) / (due[k + 1] - due[k])) * STEP; if (s < low + 8) { s = low + 8; k = Math.floor(s / STEP); if (k >= way.n - 1) break; was = due[k]; } low = s; const a = Math.min(way.n - 1, Math.round(s / STEP)); // room for the car before it, also where they crawl
      if (near2(way.x[a], way.z[a], at) || stay.some((i) => Math.abs(p[i] - s) < 12)) continue; const i = add(r, s); if (i < 0) break; row.push(i);
    }
    row.sort((a, b) => p[b] - p[a]); gap = wait(r) / DT;
  }
  function arrive() {
    if (!want()) return; if (--gap <= 0) { const r = draw(); gap += wait(r) / DT; waiting = Math.min(QUEUE, waiting + 1); }
    const last = row[row.length - 1]; if (!waiting || (last !== undefined && p[last] < 9 + HEADWAY * v[last])) return;
    const i = add(draw(), 0); if (i >= 0) { row.push(i); waiting--; }
  }
  /** Cars knocked off the road that lie across this lane (world/parking.js). */
  function wrecks() {
    blocked.length = 0; if (!world.parking) return;
    world.parking.wrecks((wx, wz, wy, wh, l2, w2) => {
      const k = place(wx, wz); if (k < 0 || Math.abs(way.y[k] - wy) > 3) return; const c = cos(way.h[k]), s = sin(way.h[k]), t = Math.abs(sin(wh - way.h[k])), long = l2 * (1 - t) + w2 * t, wide = w2 * (1 - t) + l2 * t;
      if (Math.abs((wz - way.z[k]) * c - (wx - way.x[k]) * s) < wide + 1.1) blocked.push(k * STEP - long, k * STEP + long);
    });
  }
  /** The point of the way beside (px, pz), or -1. */
  function place(px, pz) {
    const q = world.nearestRoad(px, pz, 25), s = q && span.get(q.edge); if (!s) return -1; let [a, b] = s; const up = way.es[b] >= way.es[a];
    while (b - a > 1) { const m = (a + b) >> 1; if ((way.es[m] <= q.s) === up) a = m; else b = m; } return a;
  }
  function drive(i, lead) {
    const v0 = way.v[Math.min(way.n - 1, Math.floor(p[i] / STEP))] * keen[i], half = LEN[kind[i]] / 2, f = v[i] / v0; let a = f > 1 ? -Math.min(3, (f - 1) * 12) : PICK * (1 - f * f * f * f), cap = 60;
    const mind = (room, u) => { const g = Math.max(0.1, room), s = REST + Math.max(0, v[i] * HEADWAY * 0.8 + v[i] * (v[i] - u) / (2 * Math.sqrt(PICK * 2.4))); a = Math.min(a, PICK * (1 - (s / g) * (s / g))); cap = Math.min(cap, u + Math.max(0, room - 0.5) / DT * 0.5); };
    if (lead >= 0) mind(p[lead] - p[i] - half - LEN[kind[lead]] / 2, v[lead]);
    for (let k = 0; k < blocked.length; k += 2) if (blocked[k + 1] > p[i]) mind(blocked[k] - p[i] - half, 0);
    const u = clamp(v[i] + clamp(a, -BRAKE, PICK) * DT, 0, cap); acc[i] = (u - v[i]) / DT; v[i] = u < 0.02 && a <= 0 ? 0 : u; p[i] += v[i] * DT;
  }
  const api = {
    ...base, n, session, way,
    step(ev = []) {
      for (const e of ev) if (e.type === NET.CARS) { const was = want(); rate = clamp(e.payload.cars, 0, MOST); floor = clamp(e.payload.floor, 0, MOST); if (want() !== was) refill(e.payload.at.map(([x, z]) => ({ x, z }))); } // online the relay says how many, to everybody for the same moment
      base.step(ev); wrecks(); arrive(); let lead = -1;
      for (const i of row) { settle(i); drive(i, lead); pose(i); lead = i; }
      while (row.length && p[row[0]] >= end) on[row.shift()] = 0;
      steps++;
    },
    view(i, alpha, out) {
      out.id = i; out.x = lerp(x0[i], x[i], alpha); out.y = lerp(y0[i], y[i], alpha); out.z = lerp(z0[i], z[i], alpha); out.h = wrap(h0[i] + wrap(h[i] - h0[i]) * alpha);
      out.speed = on[i] ? v[i] : 0; out.kind = kind[i]; out.braking = !!on[i] && (acc[i] < -0.8 || v[i] < 0.2); out.held = out.honk = false; out.signal = 0; out.parked = !on[i]; return out;
    },
    near(cx, cz, r, out) { out.length = 0; for (let i = 0; i < n; i++) if (on[i] && (x[i] - cx) * (x[i] - cx) + (z[i] - cz) * (z[i] - cz) <= r * r) out.push(i); return out; },
    /// As in cars.js: car i knocked off the road, or null. It does not come back.
    take(i) { if (!on[i]) return null; on[i] = 0; row.splice(row.indexOf(i), 1); return { id: i, kind: kind[i], x: x[i], y: y[i], z: z[i], h: h[i], speed: v[i] }; },

    // @sec: how many
    /// The setting: cars every five minutes, 0 to MOST. at = the player: no car comes or goes where they can see it.
    closed, get per5() { return closed ? 0 : rate; }, set(cars, at = null) { const was = want(); rate = clamp(Math.round(cars) || 0, 0, MOST); if (want() !== was) refill(at); },
    /// At least so many while something needs cars to be there, whatever the setting is; 0 ends that.
    floor(cars, at = null) { const was = want(); floor = clamp(Math.round(cars) || 0, 0, MOST); if (want() !== was) refill(at); },
    /// The car that whoever goes down like this meets soon and cannot see yet, or -1: it sounds its horn (modes/util.js).
    unseen(px, pz, vx, vz) {
      const speed = Math.sqrt(vx * vx + vz * vz); if (speed < 5 || !row.length) return -1; const k = place(px, pz); if (k < 0 || cos(way.h[k]) * vx + sin(way.h[k]) * vz > -0.5 * speed) return -1;
      for (const i of row) { const m = k * STEP - p[i]; if (m <= 0) continue; const t = m / (speed + v[i]); return t < WARN && t > SOON && !inSight(way, Math.floor(p[i] / STEP), k) ? i : -1; } return -1; // the first one below
    },

    save() { const b = base.save(), o = [steps, born, rate, floor, gap, waiting, row.length]; for (const i of row) o.push(i, kind[i], p[i], v[i], acc[i], keen[i], x0[i], y0[i], z0[i], h0[i]); return Float64Array.from([...o, ...b]); },
    load(o) {
      let a = 7; [steps, born, rate, floor, gap, waiting] = o; on.fill(0); row = [];
      for (let k = 0; k < o[6]; k++) { const i = o[a]; [, kind[i], p[i], v[i], acc[i], keen[i], x0[i], y0[i], z0[i], h0[i]] = o.slice(a, a += 10); on[i] = 1; pose(i); row.push(i); }
      base.load(Float64Array.from(o.slice(a)));
    },
    hash() { let a = hashInt(hashInt(hashInt(base.hash(), steps), born), rate * 128 + floor); for (const q of [gap, waiting]) a = hashNum(a, q); for (const i of row) { a = hashInt(a, i); a = hashNum(hashNum(a, p[i]), v[i]); } return a; },
    debug: { ...base.debug, p, v, due, get row() { return row; } },
  };
  api.set(per5); return api;
}
