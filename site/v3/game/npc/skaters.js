/* NPC skaters and their half of the bus loop, stepped at 10 Hz and identical on every device (CONTRACTS.md sections 3, 7 and 10).
   A skater appears on the sidewalk beside a hill run, pushes off, drifts down it, waits at the bus stop at the bottom, boards the
   shuttle and is gone when it reaches the top. They ride a smoothed line down the run instead of running the player's physics:
   cheap enough for a phone, and they cannot get lost or stuck. A fixed pool of slots is reused. No DOM, no three.js. */
import { wrap, clamp, lerp, atan2, cos, sin } from '../core/dmath.js';
import { hashArray, hashInt, HASH0 } from '../core/hash.js';
import { rng } from '../core/rng.js';
import { minuteAt, wetMinute } from '../core/clock.js';
import { STATE, STREAM, SLOW_DT as DT, SLOW_EVERY, RULES } from '../core/const.js';

export const NPC = { FREE: 0, OUT: 1, SKATE: 2, ARRIVE: 3, WAIT: 4, BOARD: 5, RIDE: 6, HOME: 7 }; // OUT = just out of the door, HOME = the stop is full, so in at one
export const WHO = 1e6;            // traffic.occupy id and view id of slot 0
const PER_LINE = 8, QUEUE = 8, SHORT = 6, SLOTS = 48; // skating per run at the busiest hour, most allowed at its stop (SHORT: waiting at one place, with crowds), and pool slots per run (riders hold one too)
export const SAME_KERB = 30;                 // several runs' buses call at one place: low stops this near (m) share one queue
/* where the people waiting stand, [m back along the street from the stop, m farther from the road]: three loose pairs, not a line */
const HUDDLE = [[0, 0], [0.9, 0.35], [2.2, -0.05], [3, 0.5], [4.4, 0.1], [5.1, 0.65]];
const STEP = 2, SMOOTH = 3;        // metres between points of a run's line, and points averaged each side to round its corners
const SPAWN_GAP = 40, ARRIVE_M = 14, OUT_STEPS = 15, BOARD_STEPS = 12, GIVE_UP = 6000, AWAY = 1e9;
/* share of the busiest hour by game time: [minute, share] */
const TOD = [[0, 0.3], [120, 0.1], [300, 0.15], [420, 0.45], [540, 0.5], [720, 0.7], [960, 1], [1140, 0.9], [1260, 0.65], [1380, 0.4], [1440, 0.3]];
export function todShare(minute) {
  for (let i = 1; i < TOD.length; i++) if (minute <= TOD[i][0]) { const [a, u] = TOD[i - 1], [b, v] = TOD[i]; return lerp(u, v, (minute - a) / (b - a)); }
  return TOD[0][1];
}
export const wetShare = (wet) => 1 - 0.8 * clamp(wet / 100, 0, 1); // soaked streets keep four in five at home

// Math state per slot, all saved and hashed
const F = ['d', 'v', 'lat', 'want', 'x', 'y', 'z', 'h', 'slide', 'x0', 'y0', 'z0', 'h0', 'slide0', 'top'];
const I = ['st', 'line', 'timer', 'drift', 'side', 'held', 'junc', 'node', 'burst', 'lvl', 'next', 'slow', 'place', 'trips'];

// @sec: the line down a run
/** Pieces [edge, from, to] of a run from its route, or of the bus loop's way down when there is no route. */
function pieces(graph, line, route) {
  if (route) return route.edges.map(([e, dir], k) => [e, k === 0 ? route.s0 : dir > 0 ? 0 : graph.edgeLen[e], k === route.edges.length - 1 ? route.s1 : dir > 0 ? graph.edgeLen[e] : 0]);
  const top = line.stops.find((s) => s.end === 'top');
  return [...line.loop.slice(top.i), line.loop[0]].map((r) => [r >> 1, r & 1 ? graph.edgeLen[r >> 1] : 0, r & 1 ? 0 : graph.edgeLen[r >> 1]]);
}
function makePath(graph, world, list) {
  const rx = [], ry = [], rz = [], re = [], q = {};
  for (const [e, a, b] of list) {
    const n = Math.max(1, Math.ceil(Math.abs(b - a) / STEP));
    for (let i = 0; i <= n; i++) { world.along(e, a + (b - a) * i / n, 0, q); const m = rx.length; if (m && (q.x - rx[m - 1]) * (q.x - rx[m - 1]) + (q.z - rz[m - 1]) * (q.z - rz[m - 1]) < 0.25) continue; rx.push(q.x); ry.push(q.y); rz.push(q.z); re.push(e); }
  }
  const n = rx.length, s = new Float64Array(n), h = new Float64Array(n), w = new Float64Array(n), f = new Float64Array(n);
  const blur = (a) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) { const k = Math.min(SMOOTH, i, n - 1 - i); let t = 0; for (let j = i - k; j <= i + k; j++) t += a[j]; o[i] = t / (2 * k + 1); } return o; };
  const x = blur(blur(rx)), y = blur(ry), z = blur(blur(rz));
  for (let i = 0; i < n; i++) { w[i] = graph.edgeHalfW[re[i]]; f[i] = (graph.edgeFree || graph.edgeHalfW)[re[i]]; if (i) s[i] = s[i - 1] + Math.sqrt((x[i] - x[i - 1]) * (x[i] - x[i - 1]) + (z[i] - z[i - 1]) * (z[i] - z[i - 1])); }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3); h[i] = atan2(z[b] - z[a], x[b] - x[a]); } // the way it faces turns gently, so a skater off to one side does not hop at corners
  const tight = new Float64Array(n); for (let i = 0; i < n; i++) tight[i] = clamp(1 - Math.abs(wrap(h[Math.min(n - 1, i + 3)] - h[Math.max(0, i - 3)])), 0.2, 1);
  const k = blur(tight); // how much of their offset a skater keeps: in a hard bend they cut in toward the middle
  // the junctions passed, in order: where the line enters and leaves each
  const juncs = [];
  for (let i = 0; i < n; i++) for (const node of [graph.edgeA[re[i]], graph.edgeB[re[i]]]) {
    const dx = x[i] - graph.nodeX[node], dz = z[i] - graph.nodeZ[node], r = graph.nodeR[node] + 1;
    if (graph.nodeOff[node + 1] - graph.nodeOff[node] < 3 || dx * dx + dz * dz > r * r) continue;
    let seen = null; for (let j = juncs.length - 1; j >= 0 && j >= juncs.length - 4; j--) if (juncs[j].node === node && s[i] - juncs[j].out < 20) { seen = juncs[j]; break; } // close junctions overlap: one entry each
    if (seen) seen.out = s[i]; else juncs.push({ node, in: s[i], out: s[i] });
  }
  return { n, x, y, z, s, h, w, f, k, e: re, juncs, len: s[n - 1] };
}
/** Point at distance d, lat metres to the right. */
function sample(P, d, lat, out) {
  let lo = 0, hi = P.n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (P.s[m] <= d) lo = m; else hi = m - 1; }
  const L = P.s[lo + 1] - P.s[lo] || 1, t = clamp((d - P.s[lo]) / L, 0, 1), tx = (P.x[lo + 1] - P.x[lo]) / L, tz = (P.z[lo + 1] - P.z[lo]) / L;
  out.h = wrap(P.h[lo] + wrap(P.h[lo + 1] - P.h[lo]) * t);
  lat *= lerp(P.k[lo], P.k[lo + 1], t);
  out.x = lerp(P.x[lo], P.x[lo + 1], t) - tz * lat; out.z = lerp(P.z[lo], P.z[lo + 1], t) + tx * lat; out.y = lerp(P.y[lo], P.y[lo + 1], t);
  out.tx = tx; out.tz = tz; out.grade = (P.y[lo + 1] - P.y[lo]) / L; out.halfW = P.w[lo]; out.free = P.f[lo]; out.edge = P.e[lo]; return out;
}

// @sec: createNpc
/** createNpc({ graph, session, world, traffic, routes }): routes = loadWorld().routes; without it they follow the bus's way down. */
export function createNpc({ graph, session, world, traffic, routes = null, crowds = false }) { // crowds: one short queue per place, stood as a huddle (beta, not online)
  const lines = (traffic && traffic.lines) || [], seed = session.seed;
  const runs = lines.map((line) => {
    const path = makePath(graph, world, pieces(graph, line, routes && routes.find((r) => r.id === line.id))), low = line.stops.findIndex((s) => s.end === 'low'), top = line.stops.findIndex((s) => s.end === 'top'), stop = line.stops[low];
    let at = 0, best = Infinity; for (let i = 0; i < path.n; i++) { const dx = path.x[i] - stop.x, dz = path.z[i] - stop.z, q = dx * dx + dz * dz; if (q < best) { best = q; at = path.s[i]; } } // where the run passes the stop
    return { path, low, top, stop, at };
  });
  runs.forEach((run, l) => { run.kerb = runs.findIndex((o) => (o.stop.x - run.stop.x) * (o.stop.x - run.stop.x) + (o.stop.z - run.stop.z) * (o.stop.z - run.stop.z) < SAME_KERB * SAME_KERB); if (run.kerb < 0) run.kerb = l; });
  const kerbOf = (l) => (crowds ? runs[l].kerb : l); // whose queue a run's riders stand in
  const n = runs.length * SLOTS;
  const C = {}; for (const k of F) C[k] = new Float64Array(n); for (const k of I) C[k] = new Int32Array(n);
  const { d, v, lat, want, x, y, z, h, slide, x0, y0, z0, h0, slide0, top, st, line, timer, drift, side, held, junc, node, burst, lvl, next, slow, place, trips } = C;
  const gap = new Int32Array(runs.length); // steps until each run may send out another skater
  const P = {}, Q = {}, car = {}, bus = {}, ids = [];
  let steps = 0;
  node.fill(-1);
  for (let i = 0; i < n; i++) line[i] = Math.floor(i / SLOTS);

  const count = (l, from, to) => { let c = 0; for (let i = l * SLOTS; i < (l + 1) * SLOTS; i++) if (st[i] >= from && st[i] <= to) c++; return c; };
  /** How many skaters this run wants rolling right now: the hour, then the weather on its streets. */
  function target(l) {
    const { path } = runs[l], tick = steps * SLOW_EVERY, minute = wetMinute(world, session, tick); let wet = 0; // wetAt counts from the start of its file
    if (RULES.weather && world.wetAt) for (let k = 0; k < 4; k++) { const i = Math.floor((k + 0.5) * path.n / 4); wet += world.wetAt(path.e[i], graph.edgeLen[path.e[i]] / 2, minute) / 4; }
    return Math.round(PER_LINE * todShare(minuteAt(session, tick)) * wetShare(wet));
  }
  const leave = (i) => { if (held[i] >= 0) { traffic.vacate(WHO + i, held[i]); held[i] = -1; } };
  function free(i) { leave(i); st[i] = NPC.FREE; slide[i] = slide0[i] = v[i] = 0; node[i] = -1; drift[i] = burst[i] = lvl[i] = 0; }

  /** Start a skater in slot i at distance at down the run: rolling (the opening crowd) or stepping out of a door. */
  function spawn(i, at, rolling) {
    const run = runs[line[i]], r = rng(seed, STREAM.NPC, i * 4096 + (trips[i]++ & 4095));
    d[i] = at; top[i] = 9 + r.f() * 5; next[i] = 20 + r.int(40); side[i] = r.int(2) ? 1 : -1; drift[i] = burst[i] = lvl[i] = slow[i] = 0; held[i] = -1;
    sample(run.path, at, 0, P); want[i] = P.free * (0.2 + 0.45 * r.f());
    lat[i] = rolling ? want[i] : P.halfW + 1.2; v[i] = rolling ? 5 + r.f() * 5 : 0; st[i] = rolling ? NPC.SKATE : NPC.OUT; timer[i] = rolling ? 0 : OUT_STEPS;
    junc[i] = 0; while (junc[i] < run.path.juncs.length && run.path.juncs[junc[i]].out < at) junc[i]++;
    sample(run.path, at, lat[i], P); x[i] = x0[i] = P.x; y[i] = y0[i] = P.y; z[i] = z0[i] = P.z; h[i] = h0[i] = P.h; slide[i] = slide0[i] = 0; node[i] = -1;
  }

  // @sec: skating
  /** Slow behind a moving car, go round a standing one. Returns the speed to hold. */
  function traffics(i, hw) {
    let cap = 60; if (slow[i] > 50) return cap; // held up too long: push through
    traffic.near(x[i], z[i], 16, ids);
    const tx = P.tx, tz = P.tz; // P = this skater's place on the line, from skate()
    for (let k = 0; k < ids.length; k++) {
      traffic.view(ids[k], 1, car); const dx = car.x - x[i], dz = car.z - z[i], ahead = dx * tx + dz * tz, right = dz * tx - dx * tz;
      if (ahead < 0 || ahead > 14 || Math.abs(right) > 2 || Math.abs(car.y - y[i]) > 3) continue;
      const same = car.speed > 1 && tx * cos(car.h) + tz * sin(car.h) > 0.5;
      if (same) { if (ahead < 4 + v[i] * 0.8) cap = Math.min(cap, car.speed); }
      else want[i] = clamp(lat[i] + (right > 0 ? -2.4 : 2.4), -hw + 0.6, hw - 0.6);
    }
    return cap;
  }
  function skate(i) {
    const run = runs[line[i]], path = run.path;
    sample(path, d[i], lat[i], P); sample(path, Math.min(path.len, d[i] + 8 + v[i]), 0, Q);
    const bend = wrap(Q.h - P.h), corner = Math.abs(bend) > 0.45, hw = P.free;
    let cap = corner ? Math.min(top[i], 7.5) : top[i];
    const block = traffics(i, hw); if (block < cap) cap = block;

    // drifting: into every corner, to check speed on a steep street, and now and then for the fun of it
    if (next[i] > 0) next[i]--;
    if (!drift[i] && v[i] > 4.5 && (corner || v[i] > cap + 0.4 || (next[i] === 0 && P.grade < -0.03))) {
      drift[i] = corner ? 8 : 10 + (steps + i * 7) % 12; side[i] = corner ? (bend > 0 ? 1 : -1) : -side[i]; lvl[i] = 0; timer[i] = 0;
    }
    if (drift[i]) {
      timer[i]++; lvl[i] = timer[i] > 16 ? 3 : timer[i] > 10 ? 2 : timer[i] > 5 ? 1 : 0;
      if (--drift[i] === 0 || v[i] < 3) { if (corner && v[i] >= 3) drift[i] = 1; else { drift[i] = 0; burst[i] = lvl[i] > 1 ? 6 : 0; lvl[i] = 0; next[i] = 25 + (steps + i * 13) % 35; } }
    }
    const amp = corner ? 0.95 : 0.6 + 0.04 * (i % 8);
    slide[i] += clamp((drift[i] ? side[i] * amp : 0) - slide[i], -0.35, 0.35);

    let a = -9.8 * P.grade - 0.15 - 0.0035 * v[i] * v[i];
    if (v[i] < 6) a += 2.8 * (1 - v[i] / 8); // push
    if (burst[i] > 0) { burst[i]--; a += 1.2; }
    if (v[i] > cap) a = Math.min(a, drift[i] ? -3.5 : -2);
    v[i] = clamp(v[i] + a * DT, block < 0.5 ? 0 : 1.5, 18);
    slow[i] = v[i] < 1.6 ? slow[i] + 1 : slow[i] > 50 ? slow[i] + 1 : 0; if (slow[i] > 90) slow[i] = 0;
    d[i] += v[i] * DT;
    lat[i] += clamp(want[i] - lat[i], -2.2 * DT, 2.2 * DT);
    if (Math.abs(want[i] - lat[i]) < 0.05) want[i] = clamp(Math.abs(want[i]), 0.6, hw * 0.65); // back to the right-hand side once past

    // say we are in the junction about a second early, so cars can stop (CONTRACTS section 7)
    const js = path.juncs; while (junc[i] < js.length && d[i] > js[junc[i]].out) junc[i]++;
    const j = js[junc[i]]; node[i] = j && d[i] >= j.in ? j.node : -1;
    if (j && d[i] + v[i] * 1.2 + 3 >= j.in) { if (held[i] !== j.node) { leave(i); traffic.occupy(WHO + i, j.node); held[i] = j.node; } } else leave(i);

    pose(i, path);
    if (d[i] >= run.at - ARRIVE_M) { const k = spotFor(i); st[i] = crowds && k >= SHORT ? NPC.HOME : NPC.ARRIVE; leave(i); node[i] = -1; place[i] = k; if (crowds) drift[i] = 0; }
  }
  function pose(i, path) { sample(path, d[i], lat[i], P); x[i] = P.x; y[i] = P.y; z[i] = P.z; h[i] = P.h; }

  // @sec: at the stop
  /** First free place in the queue along the sidewalk, which every run stopping there shares. */
  function spotFor(i) {
    const kerb = kerbOf(line[i]);
    for (let k = 0; ; k++) { let taken = false; for (let j = 0; j < n; j++) if (j !== i && (st[j] === NPC.ARRIVE || st[j] === NPC.WAIT) && place[j] === k && kerbOf(line[j]) === kerb) { taken = true; break; } if (!taken) return k; }
  }
  /** Where place k of the huddle at this kerb is. */
  const at = {};
  function spot(k, q) {
    const s = q.stop, street = s.h - 1.5708, [back, deep] = HUDDLE[k % HUDDLE.length]; at.street = street;
    at.x = s.x - q.dirX * back - cos(street) * deep; at.z = s.z - q.dirZ * back - sin(street) * deep; return at;
  }
  /** They face the road, turned toward whoever they came to stand beside. */
  function heading(i) {
    const q = runs[runs[line[i]].kerb], k = place[i], a = spot(k, q), x1 = a.x, z1 = a.z, street = a.street, b = spot(k ^ 1, q);
    return wrap(street + clamp(wrap(atan2(b.z - z1, b.x - x1) - street), -0.5, 0.5) + ((i * 7) % 5 - 2) * 0.08);
  }
  /** Is the other half of their pair there to talk to? */
  function paired(i) { for (let j = 0; j < n; j++) if (st[j] === NPC.WAIT && place[j] === (place[i] ^ 1) && runs[line[j]].kerb === runs[line[i]].kerb) return true; return false; }
  /** Roll or walk toward a point. True once there. */
  function toward(i, tx, ty, tz, speed) {
    const dx = tx - x[i], dz = tz - z[i], m = Math.sqrt(dx * dx + dz * dz), go = speed * DT;
    if (m <= go) { x[i] = tx; y[i] = ty; z[i] = tz; return true; }
    const k = go / m; x[i] += dx * k; y[i] += (ty - y[i]) * k; z[i] += dz * k; h[i] = atan2(dz, dx); return false;
  }
  function arrive(i) {
    const q = runs[kerbOf(line[i])], s = q.stop, p = crowds ? spot(place[i], q) : null, back = place[i] * 0.9, tx = p ? p.x : s.x - q.dirX * back, tz = p ? p.z : s.z - q.dirZ * back; // with crowds: one huddle of people, whichever run they came down
    const m = Math.sqrt((tx - x[i]) * (tx - x[i]) + (tz - z[i]) * (tz - z[i]));
    v[i] = Math.max(2, Math.min(v[i], 2 + m * 0.6));
    slide[i] += clamp((v[i] > 4 ? side[i] * 1.2 : 0) - slide[i], -0.35, 0.35); drift[i] = v[i] > 4 ? 1 : 0; lvl[i] = 0; // a last slide to stop
    if (toward(i, tx, s.y, tz, v[i])) { st[i] = NPC.WAIT; v[i] = 0; slide[i] = 0; drift[i] = 0; timer[i] = 0; h[i] = crowds ? heading(i) : wrap(s.h + 1.57); }
  }
  /** No room at the stop: off the board, over to the sidewalk and indoors, the way they came out. */
  function home(i) {
    const path = runs[line[i]].path; sample(path, d[i], 0, P); sample(path, d[i], P.halfW + 1.2, Q);
    v[i] = Math.max(1.4, v[i] - 5 * DT); slide[i] += clamp(-slide[i], -0.35, 0.35);
    if (toward(i, Q.x, Q.y, Q.z, v[i]) || ++timer[i] > GIVE_UP) free(i);
  }
  /** The bus of this run standing with its doors open at stop k, or -1. */
  function busAt(l, k) { for (let b = 0; b < traffic.buses; b++) { traffic.bus(b, bus); if (bus.line === l && bus.stop === k && bus.open) return b; } return -1; }
  function wait(i) {
    const b = busAt(line[i], runs[line[i]].low);
    if (b >= 0) { st[i] = NPC.BOARD; timer[i] = BOARD_STEPS; place[i] = b; } else if (++timer[i] > GIVE_UP) free(i);
  }
  function board(i) {
    traffic.bus(place[i], bus);
    const there = toward(i, x[i] + (bus.x - x[i]) * 0.5, bus.y, z[i] + (bus.z - z[i]) * 0.5, 2.5);
    if (--timer[i] <= 0 || there) { st[i] = NPC.RIDE; timer[i] = 0; v[i] = 0; }
  }
  function ride(i) {
    const b = place[i]; traffic.bus(b, bus); x[i] = bus.x; y[i] = bus.y; z[i] = bus.z; h[i] = bus.h;
    if ((bus.open && bus.stop === runs[line[i]].top) || ++timer[i] > GIVE_UP) free(i);
  }

  for (const run of runs) { sample(run.path, run.at, 0, Q); run.dirX = Q.tx; run.dirZ = Q.tz; }

  // the opening crowd, spread down every run
  for (let l = 0; l < runs.length; l++) {
    const crowd = target(l), end = runs[l].at - ARRIVE_M - 20, r = rng(seed, STREAM.NPC, 0x40000000 + l);
    for (let k = 0; k < crowd; k++) spawn(l * SLOTS + k, Math.max(0, end * (k + 0.2 + 0.6 * r.f()) / crowd), true);
    gap[l] = SPAWN_GAP + r.int(SPAWN_GAP);
  }

  /** Send out one skater on run l if it is short of them. */
  function topUp(l) {
    if (gap[l] > 0) { gap[l]--; return; }
    gap[l] = SPAWN_GAP;
    if (count(l, NPC.OUT, NPC.SKATE) >= target(l) || (!crowds && count(l, NPC.ARRIVE, NPC.WAIT) >= QUEUE)) return; // with crowds a full stop does not thin the run out: who finds it full goes home
    for (let i = l * SLOTS; i < (l + 1) * SLOTS; i++) if (st[i] === NPC.FREE) {
      const r = rng(seed, STREAM.NPC, 0x20000000 + i * 4096 + (trips[i] & 4095)), end = runs[l].at - ARRIVE_M;
      spawn(i, r.f() * end * 0.7, false); gap[l] = SPAWN_GAP + r.int(SPAWN_GAP); return;
    }
  }

  const visible = (i) => st[i] !== NPC.FREE && st[i] !== NPC.RIDE;
  return {
    n,
    /// One 10 Hz step, after traffic.step.
    step() {
      for (let i = 0; i < n; i++) {
        x0[i] = x[i]; y0[i] = y[i]; z0[i] = z[i]; h0[i] = h[i]; slide0[i] = slide[i];
        switch (st[i]) {
          case NPC.OUT: if (--timer[i] <= 0) { st[i] = NPC.SKATE; v[i] = 1.5; } break;
          case NPC.SKATE: skate(i); break;
          case NPC.ARRIVE: arrive(i); break;
          case NPC.WAIT: wait(i); break;
          case NPC.BOARD: board(i); break;
          case NPC.RIDE: ride(i); break;
          case NPC.HOME: home(i); break;
          default: break;
        }
      }
      for (let l = 0; l < runs.length; l++) topUp(l);
      steps++;
    },
    /// Skater i between its last two steps, shaped like a body.s. A slot with nobody to draw is hidden and far off the map.
    view(i, alpha, out) {
      const s = st[i], seen = visible(i);
      out.id = WHO + i; out.hidden = !seen; out.x = seen ? lerp(x0[i], x[i], alpha) : AWAY; out.y = lerp(y0[i], y[i], alpha); out.z = seen ? lerp(z0[i], z[i], alpha) : AWAY; if (seen && world && world.humps) out.y += world.humps.over(out.x, out.z, out.y);
      out.h = wrap(h0[i] + wrap(h[i] - h0[i]) * alpha); out.slide = lerp(slide0[i], slide[i], alpha); out.yaw = wrap(out.h + out.slide);
      out.speed = v[i]; out.vx = (x[i] - x0[i]) / DT; out.vz = (z[i] - z0[i]) / DT; out.air = 0; out.kind = undefined;
      out.state = s === NPC.OUT || s === NPC.WAIT ? STATE.STOPPED : drift[i] ? STATE.SLIDE : STATE.RIDE;
      const rolling = s === NPC.SKATE;
      out.kick = rolling && !drift[i] && v[i] < 6 ? ((steps + i * 3) % 7) / 7 : 0; out.stroke = rolling && !drift[i] && v[i] < 6 ? ((steps + 6 + i * 3) % 7 + alpha) / 7 : 0; out.tuck = rolling && !drift[i] && v[i] > 10 ? 1 : 0; out.crouch = 0;
      out.lean = drift[i] ? clamp(-slide[i] * 0.3, -0.3, 0.3) : 0; out.pitch = 0; out.chargeLvl = lvl[i]; out.burst = burst[i]; out.gesture = 0; out.trick = 0; out.grab = 0; out.bal = 0; out.wobble = 0;
      if (s === NPC.BOARD) out.speed = Math.sqrt(out.vx * out.vx + out.vz * out.vz); // drawing only, like move: 'wait' standing on foot, 'walk' (docs/game/ANIMATION.md)
      out.move = s === NPC.WAIT || (s === NPC.OUT && timer[i] > 8) ? 'wait' : s === NPC.BOARD || ((s === NPC.ARRIVE || s === NPC.HOME) && v[i] < 3.2) ? 'walk' : undefined;
      out.act = crowds && s === NPC.WAIT && paired(i) ? 1 : 0; // drawing only: 1 talking
      out.riding = s === NPC.BOARD || s === NPC.RIDE; out.node = node[i]; out.edge = rolling ? sample(runs[line[i]].path, d[i], lat[i], Q).edge : -1; out.onRoad = rolling; out.npc = s;
      return out;
    },
    /// Skaters on foot within r metres, lowest first: indices for view().
    near(cx, cz, r, out) { out.length = 0; const r2 = r * r; for (let i = 0; i < n; i++) { if (!visible(i)) continue; const dx = x[i] - cx, dz = z[i] - cz; if (dx * dx + dz * dz <= r2) out.push(i); } return out; },
    save() { const o = [steps, n, ...gap]; for (const k of F) for (let i = 0; i < n; i++) o.push(C[k][i]); for (const k of I) for (let i = 0; i < n; i++) o.push(C[k][i]); if (crowds) o.push(1); // the mark of a city with crowds; without them a save is as it always was
      return Float64Array.from(o); },
    load(o) {
      let a = 0; steps = o[a++]; if (o[a++] !== n) throw new Error('npc snapshot is for another map');
      for (let l = 0; l < gap.length; l++) gap[l] = o[a++]; for (const k of F) for (let i = 0; i < n; i++) C[k][i] = o[a++]; for (const k of I) for (let i = 0; i < n; i++) C[k][i] = o[a++];
      crowds = o.length > a; // carry on as the city that was saved
    },
    hash() { let a = hashInt(hashInt(HASH0, steps), n); a = hashArray(a, gap); for (const k of F) a = hashArray(a, C[k]); for (const k of I) a = hashArray(a, C[k]); return a; },
    /// For tests and the pack mode.
    debug: { C, runs, target, get steps() { return steps; } },
  };
}
