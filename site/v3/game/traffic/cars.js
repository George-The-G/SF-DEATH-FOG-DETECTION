/* City traffic: cars, Waymos, vans and shuttle buses, stepped at 10 Hz and identical on every device (CONTRACTS.md sections 3 and 7).
   Each car follows the one ahead in its lane, waits at the line until the box ahead is clear and it has room beyond, and drives from
   home base to home base. A car only enters a box if it fits on the far side, so boxes always clear and streets cannot lock up. */
import { wrap, clamp, lerp, sin, cos } from '../core/dmath.js';
import { hashInt, hashNum, hashArray, HASH0 } from '../core/hash.js';
import { rng } from '../core/rng.js';
import { minuteAt, wetMinute } from '../core/clock.js';
import { DENSITY, KIND, STREAM, SLOW_DT as DT, SLOW_EVERY, RULES } from '../core/const.js';
import { createNetwork, TURN } from './network.js';
import { createTrips } from './trips.js';
import { createJunctions, LIGHT, FREE, BLOCKED } from './junctions.js';

export const LEN = [4.5, 4.7, 12.2, 5.3], WIDTH = [1.85, 1.95, 2.6, 2.0]; // by kind, as drawn in render/models.js
export const PARKED = 0, PULL_OUT = 1, LANE = 2, BOX = 3, PULL_IN = 4;
const ROOM = LEN.map((l) => Math.round((l + 2) * 10)); // street taken when queued, in tenths of a metre so sums stay exact
const PICKUP = [1.9, 1.7, 1.1, 1.6];                    // m/s2
const WAYMO_SHARE = 0.24, VAN_SHARE = 0.1, LOCAL = 0.78; // LOCAL = share of cars that live near the hill runs
const PATIENCE = 120;       // steps a driver waits for a person in the junction before creeping through. Waymos wait for ever.
const FAIR = 80;            // steps at the line after which crossing traffic must let a car go
const SCARCE = 350;         // steps at the line after which a car gets the next space in a full street
const TIRED = 600;         // steps at a signal after which a car treats it as a stop sign, so a full street beyond cannot hold it for ever
const CREEP = 1.5, DRIVE_V = 2.6, MOUTH = 4.5; // creeping speed, speed in a driveway, street needed behind a car pulling out
const BUSES_PER_LINE = 2, BUS_DWELL = 80;
const F = ['s', 'v', 'acc', 'p', 'x', 'y', 'z', 'h', 'x0', 'y0', 'z0', 'h0'], I = ['st', 'lane', 'nl', 'oa', 'ob', 'ri', 'home', 'timer', 'hold', 'wait', 'want', 'claim', 'creep', 'trips', 'wet'];

export function createTraffic({ graph, session, world = null, routes = null }) {
  const net = createNetwork(graph), { laneOff, laneRoad, roadLen, roadV, roadArm, inBox, lanesOf } = net, seed = session.seed;
  const trips = createTrips(net, routes || []), { homes, lines, turnOf } = trips, J = createJunctions(net, seed);
  const nCars = homes.n ? DENSITY[session.density] : 0, n = nCars + lines.length * BUSES_PER_LINE;

  const C = {}; for (const k of F) C[k] = new Float64Array(n); for (const k of I) C[k] = new Int32Array(n);
  const { s, v, acc, p, x, y, z, h, x0, y0, z0, h0, st, lane, nl, oa, ob, ri, home, timer, hold, wait, want, claim, creep, trips: count, wet } = C;
  const path = Array.from({ length: n }, () => []), drive = new Array(n).fill(null); // drive = driveway curve, rebuilt on load
  const kind = new Uint8Array(n), hl = new Float64Array(n), room = new Int32Array(n), zone = new Int32Array(n), keen = new Float64Array(n), line = new Int32Array(n).fill(-1);
  const first = new Int32Array(net.nLanes).fill(-1), last = new Int32Array(net.nLanes).fill(-1), used = new Int32Array(net.nLanes), due = new Int32Array(net.nLanes); // front and back car, tenths of a metre taken, and promised to cars in the box
  const ahead = new Int32Array(n).fill(-1), behind = new Int32Array(n).fill(-1), fair = new Int32Array(graph.nNodes).fill(-1), owed = new Int32Array(net.nLanes).fill(-1); // owed = the car a full lane keeps its next space for; fair = the car a box owes a turn
  let steps = 0;

  for (let i = 0; i < n; i++) {
    const r = rng(seed, STREAM.LOOKS, i), a = r.f(); kind[i] = i >= nCars ? KIND.BUS : a < WAYMO_SHARE ? KIND.WAYMO : a < WAYMO_SHARE + VAN_SHARE ? KIND.VAN : KIND.CAR;
    hl[i] = LEN[kind[i]] / 2; room[i] = ROOM[kind[i]]; keen[i] = kind[i] === KIND.CAR ? 0.92 + 0.22 * r.f() : 0.95; zone[i] = trips.zones && r.f() < LOCAL ? i % trips.zones : -1;
    st[i] = PARKED; for (const k of ['lane', 'nl', 'oa', 'ob', 'want', 'claim', 'home']) C[k][i] = -1; if (i >= nCars) line[i] = Math.floor((i - nCars) / BUSES_PER_LINE);
  }

  // @sec: lane lists
  function insert(i, l, before) { // before = the car directly ahead, or -1
    const b = before >= 0 ? behind[before] : first[l]; ahead[i] = before; behind[i] = b;
    if (before >= 0) behind[before] = i; else first[l] = i; if (b >= 0) ahead[b] = i; else last[l] = i; used[l] += room[i];
  }
  function remove(i, l) { const a = ahead[i], b = behind[i]; if (a >= 0) behind[a] = b; else first[l] = b; if (b >= 0) ahead[b] = a; else last[l] = a; ahead[i] = behind[i] = -1; used[l] -= room[i]; }
  const roadAt = (i, k) => { const q = path[i]; return line[i] >= 0 ? q[k % q.length] : q[k]; }; // buses go round for ever
  const final = (i, k) => line[i] < 0 && k === path[i].length - 1;
  const kerb = (hm) => { const r = homes.road[hm]; return laneOff[r] + (homes.side[hm] > 0 ? lanesOf(r) - 1 : 0); };

  // @sec: trips
  const dwell = (r, minute) => Math.round((120 + r.int(500)) * (minute < 300 ? 3.2 : minute < 390 ? 1.8 : minute > 1320 ? 1.8 : minute > 1200 ? 1.2 : 1)); // fewer cars out at night
  /// Seconds lost to the queue on a road, so drivers avoid jams.
  const busy = (q) => { const o = laneOff[q], m = lanesOf(q); let u = 0; for (let l = o; l < o + m; l++) u += used[l] + due[l]; return 60 * Math.max(0, u / (m * 10 * roadLen[q]) - 0.25); };
  /// Stuck behind a full street: look for another way from here.
  function detour(i) { const q = path[i], k = ri[i], no = q[k + 1], w = trips.path(q[k], q[q.length - 1], (r) => r !== no, busy, 6000); if (w && w.length > 1) { path[i] = w; ri[i] = 0; unclaim(i); } }
  const unclaim = (i) => { if (claim[i] >= 0) { owed[claim[i]] = -1; claim[i] = -1; } };
  /// Pick where to go next and the way there. False if there is none.
  function plan(i) {
    const r = rng(seed, STREAM.TRIPS, i * 4096 + (count[i]++ & 4095)); if (home[i] < 0) home[i] = trips.draw(trips.poolOf(zone[i]), r, r.f() < 0.3);
    const to = trips.destination(zone[i], home[i], r); if (to < 0) return false;
    const q = trips.path(homes.road[home[i]], homes.road[to], null, busy); if (!q || q.length < 2) return false;
    path[i] = q; ri[i] = 0; return to;
  }
  const dest = new Int32Array(n).fill(-1); // home base at the end of the trip
  function startOut(i) {
    const hm = home[i], l = kerb(hm), at = homes.at[hm]; if (used[l] + due[l] + room[i] > net.lineAt(l) * 10 || (due[l] > 0 && at < 45)) return;
    let a = -1; for (let j = last[l]; j >= 0 && s[j] > at; j = ahead[j]) a = j; const b = a >= 0 ? behind[a] : first[l];
    if (a >= 0 && s[a] - hl[a] - (st[a] === PULL_OUT ? MOUTH : 0) < at + hl[i] + 2) return;
    if (b >= 0 && s[b] + hl[b] + (st[b] === PULL_IN ? MOUTH : 0) > at - hl[i] - MOUTH - 2 - v[b] - v[b] * v[b] / 4) return;
    insert(i, l, a); st[i] = PULL_OUT; lane[i] = l; s[i] = at; v[i] = 0; p[i] = 0; nl[i] = -1; drive[i] = net.driveway(laneRoad[l], l - laneOff[laneRoad[l]], at, homes.side[hm], true); soak(i);
    net.curveAt(drive[i], 0, T); x[i] = T.x; y[i] = T.y; z[i] = T.z; h[i] = T.h;
  }
  const soak = (i) => { const r = laneRoad[lane[i]]; wet[i] = RULES.weather && world && world.wetAt ? Math.round(world.wetAt(r >> 1, graph.edgeLen[r >> 1] / 2, wetMinute(world, session, steps * SLOW_EVERY))) : 0; };

  // @sec: getting into a box
  const T = {}, near = { gap: 0 };
  /// Lane to take on the next road: the kerb lane for the last stop, else by the turn after, then the emptiest.
  function pickLane(i) {
    const k = ri[i] + 1, q = roadAt(i, k), m = lanesOf(q), o = laneOff[q]; let a = 0, b = m - 1;
    if (final(i, k)) return kerb(dest[i]); if (line[i] >= 0) return o + b;
    if (m > 1) { const t = turnOf(q, roadAt(i, k + 1)); if (t === TURN.RIGHT) a = b; else if (t === TURN.LEFT) b = a; }
    if (claim[i] >= o + a && claim[i] <= o + b) return claim[i];
    let best = o + a; for (let l = o + a + 1; l <= o + b; l++) if (used[l] + due[l] < used[best] + due[best]) best = l;
    return best;
  }
  function release(i, box, l) { J.remove(box, i); due[l] -= room[i]; }
  /// Try to get the box ahead for car i, d metres before its line.
  function request(i, d) {
    const r = laneRoad[lane[i]], box = inBox[r], arm = roadArm[r], atLine = d < 3 && v[i] < 0.8, person = J.level[box] !== FREE; let why = 0;
    if (atLine) wait[i]++; if (person && atLine) hold[i]++; else if (!person) hold[i] = 0;
    const slow = person && kind[i] !== KIND.WAYMO && hold[i] >= PATIENCE;
    if (person && !slow) why = 1;
    else if (arm === 1 && wait[i] < 8) why = 1;
    else if (arm >= 2 && wait[i] < TIRED) { const c = J.light(box, arm, steps); if (c === LIGHT.RED || (c === LIGHT.YELLOW && wait[i] < 20 && v[i] * v[i] < 6 * d)) why = 1; }
    if (!why) {
      const l = pickLane(i), c = net.curve(lane[i], l), wide = kind[i] === KIND.BUS;
      if (slow && J.touches(box, c, hl[i], WIDTH[kind[i]] / 2)) { why = 1; if (line[i] < 0 && wait[i] % 150 === 149 && !final(i, ri[i] + 1)) detour(i); } // no way round them: keep waiting
      else if (used[l] + due[l] + room[i] > net.lineAt(l) * 10) { why = 1; if (wait[i] > SCARCE && claim[i] < 0 && owed[l] < 0) { owed[l] = i; claim[i] = l; } if (line[i] < 0 && wait[i] % 150 === 149 && !final(i, ri[i] + 1)) detour(i); }
      else if (owed[l] >= 0 && owed[l] !== i) why = 1;
      else {
        const list = J.in(box); let clash = false; for (const o of list) if (o.a !== lane[i] && net.crosses(c, o.c, wide || o.wide)) { clash = true; break; }
        const f = fair[box]; if (!clash && f >= 0 && f !== i && lane[f] !== lane[i] && net.crosses(c, net.curve(lane[f], want[f]), wide || kind[f] === KIND.BUS)) clash = true;
        if (!clash) { if (f === i) fair[box] = -1; want[i] = -1; unclaim(i); nl[i] = l; due[l] += room[i]; list.push({ car: i, a: lane[i], c, wide }); creep[i] = slow ? 1 : 0; return; }
        if (f < 0 && wait[i] > FAIR) { fair[box] = i; want[i] = l; }
        return;
      }
    }
    if (fair[box] === i) { fair[box] = -1; want[i] = -1; } // held up by something else, so nobody owes it a turn
  }

  // @sec: driving
  let A = 0 /* braking asked for by what is ahead */, cap = 0, Vi = 0, B = 0, Bmax = 0, head = 0, pick = 0;
  /// Something to keep clear of: gap metres ahead, moving at u. rest = distance to keep when stopped.
  function mind(gap, u, rest) {
    const g = Math.max(0.05, gap), want = rest + Math.max(0, Vi * head + Vi * (Vi - u) / (2 * Math.sqrt(pick * B))), a = -pick * (want / g) * (want / g); if (a < A) A = a;
    const safe = Math.max(0, gap - 0.4), m = Math.min(safe / DT, -Bmax * DT + Math.sqrt(Bmax * Bmax * DT * DT + u * u + 2 * Bmax * safe)); if (m < cap) cap = m;
  }
  const lineStop = (d) => mind(d + 1.4, 0, 2); // comes to rest a little before the line
  function move(i) {
    const inLane = st[i] === LANE, l = lane[i], r = laneRoad[l], e = r >> 1, L = roadLen[r], k = kind[i];
    const grade = (graph.nodeY[r & 1 ? graph.edgeA[e] : graph.edgeB[e]] - graph.nodeY[r & 1 ? graph.edgeB[e] : graph.edgeA[e]]) / graph.edgeLen[e], mu = 0.75 - 0.003 * wet[i];
    const q = inLane ? Math.min(1, used[l] / (L * 10)) : 0; // how full the street is: closer and slower when busy
    Vi = v[i]; Bmax = Math.max(2.5, 9.8 * (mu + clamp(grade, -0.3, 0.3))); B = 2.4 * mu / 0.75; head = 1.5 - 0.6 * q + 0.004 * wet[i]; pick = PICKUP[k]; cap = 60; A = 0;
    let v0 = roadV[r] * keen[i] * (1 - 0.2 * q) * (1 - 0.0015 * wet[i]);
    const lead = inLane ? ahead[i] : -1, end = net.lineAt(l) - hl[i] - s[i]; let base = 0, c = null;
    if (inLane) {
      if (lead >= 0) mind(s[lead] - s[i] - hl[lead] - hl[i] - (st[lead] === PULL_OUT ? MOUTH : 0), v[lead], 2);
      if (final(i, ri[i])) { const d = homes.at[dest[i]] - s[i]; mind(d + 1.6, 0, 2); if (d < 1.6 && Vi < 0.6 && (lead < 0 || s[lead] - hl[lead] - s[i] > hl[i] + MOUTH)) { st[i] = PULL_IN; p[i] = 0; v[i] = acc[i] = 0; drive[i] = net.driveway(r, l - laneOff[r], s[i], homes.side[dest[i]], false); return; } }
      else {
        const box = inBox[r];
        if (line[i] >= 0) busStop(i);
        if (nl[i] >= 0 && J.level[box] !== FREE && !creep[i] && end > Vi * Vi / (2 * Bmax) + Vi * DT + 0.6) { release(i, box, nl[i]); nl[i] = -1; } // someone stepped in and there is still room to stop
        if (nl[i] < 0 && end < Vi * Vi / 4 + 2.5 * Vi + 6 && (lead < 0 || nl[lead] >= 0)) request(i, end);
        if (nl[i] < 0) lineStop(end); else { c = net.curve(l, nl[i]); base = L - s[i]; const vc = creep[i] ? CREEP : c.v, m = Math.sqrt(vc * vc + 2 * B * Math.max(0, base)); if (m < v0) v0 = m; }
      }
    } else { c = net.curve(l, nl[i]); base = -s[i]; v0 = Math.min(creep[i] ? CREEP : c.v, Math.max(v0, 4)); }
    if (!inLane || (lead < 0 && !final(i, ri[i]))) { const list = J.peek(inBox[r]); if (list) for (const o of list) { const j = o.car; if (j === i || o.a !== l) continue; const inBoxNow = st[j] === BOX && lane[j] === l; if (!inBoxNow && lane[j] === l) continue; const d = (inLane ? L - s[i] : -s[i]) + (inBoxNow ? s[j] : o.c.len + s[j]); if (d > 0) mind(d - hl[j] - hl[i], v[j], 2); } } // cars that went in from my lane
    if (c) { // the last car beyond the box, and the next line
      const b = nl[i], out = laneRoad[b];
      const to = base + c.len, j = last[b]; if (j >= 0) mind(to + s[j] - hl[j] - hl[i] - (st[j] === PULL_OUT ? MOUTH : 0), v[j], 2);
      lineStop(to + (final(i, ri[i] + 1) ? homes.at[dest[i]] : net.lineAt(b) - hl[i]));
    }
    if (blocked.size) { if (inLane) mindWrecks(l, -s[i], i); if (c) mindWrecks(nl[i], base + c.len, i); }
    const f = Vi / v0, free = f > 1 ? -B * Math.min(1, (f - 1) * 4) : pick * (1 - f * f * f * f); A += free; // cruise, less whatever is in the way
    let u = Math.max(0, Vi + clamp(A, -Bmax, pick) * DT); if (u > cap) u = cap; if (u < 0.02 && A <= 0) u = 0;
    acc[i] = (u - Vi) / DT; v[i] = u; s[i] += u * DT;

    if (inLane && nl[i] >= 0 && s[i] >= L) { // front lane to box
      if (oa[i] >= 0) leave(i); s[i] -= L; remove(i, l); st[i] = BOX; wait[i] = hold[i] = 0;
    } else if (!inLane && s[i] >= c.len) {
      s[i] -= c.len; const b = nl[i]; due[b] -= room[i]; oa[i] = l; ob[i] = b; lane[i] = b; nl[i] = -1; st[i] = LANE; creep[i] = 0; insert(i, b, last[b]); ri[i]++; if (line[i] >= 0 && ri[i] >= path[i].length) ri[i] = 0; soak(i);
    } else if (inLane && oa[i] >= 0 && s[i] - hl[i] > 0.6) leave(i);
  }
  const leave = (i) => { J.remove(inBox[laneRoad[oa[i]]], i); oa[i] = ob[i] = -1; };

  // @sec: buses. home = index of the next stop, timer = steps left standing at it.
  function busStop(i) {
    const L = lines[line[i]], q = L.stops[home[i]]; if (q.i !== ri[i]) return;
    const d = q.s - s[i]; mind(d + 1.6, 0, 2); if (d < 1.6 && v[i] < 0.4) { if (timer[i] === 0) timer[i] = BUS_DWELL; else if (--timer[i] === 0) home[i] = (home[i] + 1) % L.stops.length; }
  }

  // @sec: opening positions: most cars are already on their way at tick 0
  function place(i, r, l, at) {
    if (used[l] + room[i] > roadLen[r] * 9) return false;
    let a = -1; for (let j = last[l]; j >= 0 && s[j] > at; j = ahead[j]) a = j; const b = a >= 0 ? behind[a] : first[l];
    if ((a >= 0 && s[a] - hl[a] - 7 < at + hl[i]) || (b >= 0 && s[b] + hl[b] + 7 > at - hl[i])) return false;
    insert(i, l, a); st[i] = LANE; lane[i] = l; s[i] = at; v[i] = 3; soak(i); return true;
  }
  for (let i = nCars; i < n; i++) { // buses first, evenly round their loop
    const L = lines[line[i]], q = ((i - nCars) % BUSES_PER_LINE) / BUSES_PER_LINE; path[i] = L.loop; let k = Math.floor(q * L.loop.length), tries = 0;
    for (; tries < L.loop.length; tries++, k = (k + 1) % L.loop.length) { const r = L.loop[k]; if (place(i, r, laneOff[r + 1] - 1, hl[i] + 1)) break; }
    ri[i] = k; home[i] = Math.max(0, L.stops.findIndex((t) => t.i >= k));
  }
  for (let i = 0; i < nCars; i++) {
    const r = rng(seed, STREAM.TRIPS, 0x40000000 + i), to = plan(i); timer[i] = 10 + r.int(600); if (to === false) continue; dest[i] = to;
    if (r.f() > 0.85) continue; // the rest are at home for a while
    ri[i] = r.int(path[i].length - 1); const q = path[i][ri[i]], l = pickFrom(i, q, r); if (!place(i, q, l, hl[i] + 1 + r.f() * (roadLen[q] - 2 * hl[i] - 8))) ri[i] = 0;
  }
  function pickFrom(i, q, r) { const m = lanesOf(q), t = turnOf(q, path[i][ri[i] + 1]); return laneOff[q] + (m === 1 ? 0 : t === TURN.RIGHT ? m - 1 : t === TURN.LEFT ? 0 : r.int(m)); }

  // @sec: cars knocked off their lane, and what lies in the road (world/parking.js)
  /** Take car i off the road: { id, kind, x, y, z, h, speed }, or null for one that is not on it or is a bus of a line. It is at home from now on and sets out again later. */
  function take(i) {
    if (st[i] === PARKED || line[i] >= 0) return null; const k = st[i], l = lane[i], box = l >= 0 ? inBox[laneRoad[l]] : -1, o = { id: i, kind: kind[i], x: x[i], y: y[i], z: z[i], h: h[i], speed: k === LANE || k === BOX ? v[i] : 0 };
    if (box >= 0 && fair[box] === i) fair[box] = -1; if (nl[i] >= 0) release(i, box, nl[i]); if (oa[i] >= 0) leave(i); if (k !== BOX) remove(i, l); unclaim(i);
    st[i] = PARKED; if (dest[i] >= 0) home[i] = dest[i]; dest[i] = lane[i] = nl[i] = want[i] = -1; drive[i] = null; path[i] = []; ri[i] = 0; v[i] = acc[i] = 0; creep[i] = hold[i] = wait[i] = 0; timer[i] = 900 + i % 300; return o;
  }
  const blocked = new Map(), N = {}; // lane -> [from, to] pairs along it that somebody's wreck takes up
  function wrecks() {
    blocked.clear(); if (!world || !world.parking) return;
    world.parking.wrecks((wx, wz, wy, wh, l2, w2) => {
      const q = world.nearestRoad(wx, wz, 20); if (!q) return; const e = q.edge, turned = Math.abs(cos(wh) * q.tz - sin(wh) * q.tx), long = l2 * (1 - turned) + w2 * turned, wide = w2 * (1 - turned) + l2 * turned;
      for (const r of [2 * e, 2 * e + 1]) for (let l = laneOff[r]; l < laneOff[r + 1]; l++) {
        const at = (r & 1 ? graph.edgeLen[e] - q.s : q.s) - net.roadS0[r]; if (at < -long || at > roadLen[r] + long) continue; net.lanePose(r, l - laneOff[r], at, N);
        if (Math.abs(N.y - wy) < 3 && Math.abs((wx - N.x) * N.tz - (wz - N.z) * N.tx) < wide + 1.15) { const b = blocked.get(l); if (b) b.push(at - long, at + long); else blocked.set(l, [at - long, at + long]); }
      }
    });
  }
  /** Stop behind what lies in lane l. base: metres from the car to the start of that lane, minus how far it is along it. */
  const mindWrecks = (l, base, i) => { const b = blocked.get(l); if (b) for (let k = 0; k < b.length; k += 2) if (base + b[k + 1] > 0) mind(base + b[k] - hl[i], 0, 2); };

  // @sec: poses
  const S = {};
  function pose(i) {
    const k = st[i]; if (k === LANE) { const r = laneRoad[lane[i]]; net.lanePose(r, lane[i] - laneOff[r], s[i], T); }
    else if (k === BOX) { net.curveAt(net.curve(lane[i], nl[i]), s[i], T); if (world && world.surface) { world.surface(T.x, T.z, 0, 0, S, T.y); if (Math.abs(S.y - T.y) < 3) T.y = S.y; } }
    else if (k !== PARKED) net.curveAt(drive[i], p[i], T); else return;
    x[i] = T.x; y[i] = T.y; z[i] = T.z; h[i] = T.h;
  }
  for (let i = 0; i < n; i++) { pose(i); x0[i] = x[i]; y0[i] = y[i]; z0[i] = z[i]; h0[i] = h[i]; }

  for (let i = 0; i < n; i++) if (st[i] === LANE) for (const q of [laneRoad[lane[i]], final(i, ri[i]) ? -1 : roadAt(i, ri[i] + 1)]) if (q >= 0) for (let l = laneOff[q]; l < laneOff[q + 1]; l++) net.lineAt(l); // fill caches now, not in the first step

  const api = {
    n, net, lines, homes, take, junctions: J, session,
    /// One 10 Hz step. ev = ordered junction events due now.
    step(ev = []) {
      for (const e of ev) J.event(e); wrecks();
      for (let i = 0; i < n; i++) {
        x0[i] = x[i]; y0[i] = y[i]; z0[i] = z[i]; h0[i] = h[i]; const k = st[i];
        if (k === LANE || k === BOX) move(i);
        else if (k === PARKED) {
          if (--timer[i] <= 0) { if (dest[i] < 0) { const to = plan(i); if (to === false) { home[i] = -1; timer[i] = 100; continue; } dest[i] = to; } startOut(i); if (st[i] === PARKED) { timer[i] = 5; continue; } x0[i] = x[i]; y0[i] = y[i]; z0[i] = z[i]; h0[i] = h[i]; }
        } else if (k === PULL_OUT) { p[i] += DRIVE_V * DT; if (p[i] >= drive[i].len) { st[i] = LANE; v[i] = DRIVE_V; drive[i] = null; } }
        else { p[i] += DRIVE_V * DT; if (p[i] >= drive[i].len) { if (oa[i] >= 0) leave(i); remove(i, lane[i]); st[i] = PARKED; home[i] = dest[i]; dest[i] = -1; lane[i] = -1; drive[i] = null; path[i] = []; timer[i] = dwell(rng(seed, STREAM.TRIPS, 0x20000000 + i * 64 + (count[i] & 63)), minuteAt(session, steps * SLOW_EVERY)); } }
        pose(i);
      }
      steps++;
    },
    /// Car i between its last two steps. Heights are true metres. parked cars are indoors: near() leaves them out.
    view(i, alpha, out) {
      out.id = i; out.x = lerp(x0[i], x[i], alpha); out.y = lerp(y0[i], y[i], alpha); out.z = lerp(z0[i], z[i], alpha); out.h = wrap(h0[i] + wrap(h[i] - h0[i]) * alpha); if (world && world.humps) out.y += world.humps.over(out.x, out.z, out.y);
      const mv = st[i] === LANE || st[i] === BOX; out.speed = mv ? v[i] : st[i] === PARKED ? 0 : DRIVE_V; out.braking = mv && (acc[i] < -0.8 || v[i] < 0.2); out.kind = kind[i];
      out.held = hold[i] > 0 && v[i] < 0.8 && st[i] === LANE; out.honk = creep[i] === 1 || (out.held && kind[i] !== KIND.WAYMO && hold[i] > 60); out.parked = st[i] === PARKED;
      out.signal = mv && st[i] === LANE && !final(i, ri[i]) && roadLen[laneRoad[lane[i]]] - s[i] < 35 ? [0, 1, -1][turnOf(laneRoad[lane[i]], roadAt(i, ri[i] + 1))] : 0; return out;
    },
    /// Cars within r metres, lowest id first.
    near(cx, cz, r, out) { out.length = 0; const r2 = r * r; for (let i = 0; i < n; i++) { const dx = x[i] - cx, dz = z[i] - cz; if (dx * dx + dz * dz <= r2 && st[i] !== PARKED) out.push(i); } return out; },

    // @sec: junctions, for blocking and for NPC skaters
    /// Someone simulated the same way on every device (an NPC) is in a junction. Players use the ordered events instead.
    occupy: (who, node, blocking = false, x, z) => J.occupy(who, node, blocking, x, z), vacate: (who, node) => J.vacate(who, node),
    /// Cars stopped at the lines of a junction because someone is in it: { cars, waymos }.
    heldAt(node, out = {}) { out.cars = out.waymos = 0; scan(node, (i) => { if (hold[i] > 0 && v[i] < 0.8) { if (kind[i] === KIND.WAYMO) out.waymos++; else out.cars++; } }); return out; },
    /// The nearest car coming to a junction, or null: { id, kind, edge, dist (m to the line), eta (s), x, z }.
    approaching(node, maxDist = 40, maxEta = 4) {
      let best = null; scan(node, (i, d) => { const eta = d / Math.max(0.5, v[i]); if ((d <= maxDist || eta <= maxEta) && (!best || d < best.dist)) best = { id: i, kind: kind[i], edge: laneRoad[lane[i]] >> 1, dist: d, eta, x: x[i], z: z[i] }; }); return best;
    },
    /// 0 green, 1 yellow, 2 red, or -1 without a signal, for an edge arriving at a junction.
    light(node, edge) { const r = graph.edgeB[edge] === node ? 2 * edge : 2 * edge + 1; return roadArm[r] < 2 ? -1 : J.light(net.boxOf[node], roadArm[r], steps); },

    // @sec: buses, for NPC skaters. Stops are lines[l].stops[k]; the stop marked 'low' is at the bottom of the run and 'top' at its start.
    /// Bus b (0 .. buses - 1): its car id, line, next stop, and whether it is standing there with the doors open.
    buses: n - nCars,
    bus(b, out = {}) { const i = nCars + b; out.id = i; out.line = line[i]; out.stop = home[i]; out.open = timer[i] > 0 && line[i] >= 0; out.x = x[i]; out.y = y[i]; out.z = z[i]; out.h = h[i]; return out; },

    save() {
      const o = [steps, n]; for (const k of F) for (let i = 0; i < n; i++) o.push(C[k][i]); for (const k of I) for (let i = 0; i < n; i++) o.push(C[k][i]); for (let i = 0; i < n; i++) o.push(dest[i]);
      for (let i = 0; i < nCars; i++) { const q = path[i].slice(ri[i]); o.push(q.length, ...q); }
      const j = J.save(); o.push(j.length, ...j); return Float64Array.from(o);
    },
    load(o) {
      let a = 0; steps = o[a++]; if (o[a++] !== n) throw new Error('traffic snapshot is for another density');
      for (const k of F) for (let i = 0; i < n; i++) C[k][i] = o[a++]; for (const k of I) for (let i = 0; i < n; i++) C[k][i] = o[a++]; for (let i = 0; i < n; i++) dest[i] = o[a++];
      for (let i = 0; i < nCars; i++) { const m = o[a++]; path[i] = Array.from(o.subarray(a, a + m)); a += m; ri[i] = 0; }
      const m = o[a++]; J.load(Array.from(o.subarray(a, a + m)));
      first.fill(-1); last.fill(-1); used.fill(0); due.fill(0); ahead.fill(-1); behind.fill(-1); fair.fill(-1); owed.fill(-1);
      const on = []; for (let i = 0; i < n; i++) if (st[i] !== PARKED && st[i] !== BOX) on.push(i); on.sort((p1, p2) => lane[p1] - lane[p2] || s[p2] - s[p1]); for (const i of on) insert(i, lane[i], last[lane[i]]);
      for (let i = 0; i < n; i++) {
        drive[i] = null; const wide = kind[i] === KIND.BUS;
        if (oa[i] >= 0) J.in(inBox[laneRoad[oa[i]]]).push({ car: i, a: oa[i], c: net.curve(oa[i], ob[i]), wide });
        if (nl[i] >= 0) { due[nl[i]] += room[i]; J.in(inBox[laneRoad[lane[i]]]).push({ car: i, a: lane[i], c: net.curve(lane[i], nl[i]), wide }); }
        if (claim[i] >= 0) owed[claim[i]] = i; if (want[i] >= 0) fair[inBox[laneRoad[lane[i]]]] = i;
        if (st[i] === PULL_OUT || st[i] === PULL_IN) { const r = laneRoad[lane[i]]; drive[i] = net.driveway(r, lane[i] - laneOff[r], s[i], homes.side[st[i] === PULL_OUT ? home[i] : dest[i]], st[i] === PULL_OUT); }
      }
    },
    hash() {
      let a = hashInt(hashInt(HASH0, steps), n); for (const k of ['s', 'v', 'p', 'x', 'z']) a = hashArray(a, C[k]); for (const k of I) if (k !== 'ri') for (let i = 0; i < n; i++) a = hashInt(a, C[k][i]);
      for (const q of J.save()) a = hashNum(a, typeof q === 'number' ? q : 0); return a;
    },
    /// For tests and tuning.
    debug: { C, kind, path, dest, hl, first, last, ahead, fair, line, get steps() { return steps; } },
  };
  /// Visit the front car of every lane arriving at a junction, with its distance to the line.
  function scan(node, fn) {
    const box = net.boxOf[node]; if (box === undefined) return;
    for (const r of net.arrivals(box)) for (let l = laneOff[r]; l < laneOff[r + 1]; l++) { let i = first[l]; while (i >= 0 && nl[i] >= 0) i = behind[i]; if (i >= 0 && st[i] === LANE) fn(i, Math.max(0, net.lineAt(l) - hl[i] - s[i])); }
  }
  return api;
}
export { BLOCKED };
