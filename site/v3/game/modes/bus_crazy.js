/* Crazy bus: a Crazy Taxi shift. Groups of skaters wait around the hill you pick; stop by one, take them where they ask before the
   clock runs out, and drift and shave past cars on the way for tips. Every pickup and drop-off buys time. */
import { atan2, angDiff, clamp, cos, sin, wrap } from '../core/dmath.js';
import { TICK_HZ, DT, STATE, STREAM, EV, BTN } from '../core/const.js';
import { createPlayer, fillStatus, gotOut, hashFields } from './util.js';
import { MODE, ranksOf } from '../sim/points.js';
import { away } from '../core/units.js';

export const meta = { id: 'bus_crazy', name: 'Crazy bus', blurb: 'Grab waiting skaters and race them there. Drifts and near misses earn tips, every fare buys time.', kind: 'bus', needsRoute: true, order: 30 };

const COUNT_IN = 3 * TICK_HZ, GHOST = 4 * TICK_HZ, // cars cannot hit you in the count-in and first seconds
  START_TIME = 60 * TICK_HZ, TIME_CAP = 120 * TICK_HZ, DROP_TIME = 8 * TICK_HZ, // shift clock: what you start with, most you can hold, bonus per drop-off
  GROUPS = 3, SIZE_MAX = 6, AREA = 450,        // groups waiting at once, riders in the largest, metres round the hill's route
  PICK_MIN = 70, PICK_MAX = 420, DROP_MIN = 160, DROP_MAX = 650,
  ZONE = 11, STOP_SPEED = 3, ZONE_H = 4,       // stop within this many metres, this slow (m/s), on the same level
  MAX_GRADE = 0.16, MIN_LEN = 24,              // streets a 12 m bus can pull up on
  { rider: RIDER_PTS, metre: METRE_PTS, earlyPerS: EARLY_PTS, crashCut: CRASH_CUT } = MODE.bus_crazy, // fare: per rider, per metre, per second early; share of the tip lost per crash
  NOTE = 2 * TICK_HZ, LINGER = 3 * TICK_HZ, STUCK = 2.5 * TICK_HZ; // on the gas this long without getting 2 m: put the bus back on the street
const PUNCH = 2.2, PUNCH_TOP = 17, HILL = 7, TURN = 0.4; // arcade help on top of the bus's own physics: extra pull (m/s2) fading out by PUNCH_TOP, per unit of uphill pitch, and turn rate (rad/s)
const RANKS = ranksOf('bus_crazy');
const FIRST_DROP = 150;                        // the first fare goes this far on down the route, so the loop is learnt going straight
const thinner = (fares) => Math.max(0.6, 1 - 0.06 * fares); // each drop-off buys less time, so a good shift still ends
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']; // clockwise from dead ahead

/// Places a bus can stop: the middle of each gentle, drivable street within AREA of the route. The same on every device.
export function stopSites(graph, route) {
  const out = [];
  for (let e = 0; e < graph.nEdges; e++) {
    if (graph.edgeFlags && graph.edgeFlags[e] & 7) continue; // bridge, tunnel or closed to cars
    const a = graph.polyOff[e], b = graph.polyOff[e + 1] - 1, len = graph.edgeLen[e];
    if (len < MIN_LEN || Math.abs(graph.py[b] - graph.py[a]) > MAX_GRADE * len) continue;
    let i = a; while (i < b - 1 && graph.ps[i + 1] < len / 2) i++;
    const L = graph.ps[i + 1] - graph.ps[i]; if (!(L > 0)) continue;
    const t = clamp((len / 2 - graph.ps[i]) / L, 0, 1), tx = (graph.px[i + 1] - graph.px[i]) / L, tz = (graph.pz[i + 1] - graph.pz[i]) / L;
    const x = graph.px[i] + (graph.px[i + 1] - graph.px[i]) * t, z = graph.pz[i] + (graph.pz[i + 1] - graph.pz[i]) * t;
    let near = false; for (let k = 0; k < route.px.length && !near; k += 8) { const dx = route.px[k] - x, dz = route.pz[k] - z; near = dx * dx + dz * dz < AREA * AREA; }
    if (near) out.push({ x, y: graph.py[i] + (graph.py[i + 1] - graph.py[i]) * t, z, tx, tz, halfW: graph.edgeHalfW[e] });
  }
  return out;
}
const dist = (ax, az, bx, bz) => Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
/// An arrow for where (x, z) is, seen from a body pointing along yaw.
export function arrowTo(s, x, z) {
  const k = Math.round(angDiff(atan2(z - s.z, x - s.x), s.yaw) / 0.7853981633974483); // eighths of a turn, + = to the right
  return ARROWS[(k + 8) % 8];
}

/// The arcade cab is not a real bus: it pulls harder, climbs the steepest streets and turns tighter. Applied to the body after its own step.
export function cabAssist(s, input) {
  if (s.state === STATE.AIR || s.air > 0) return;
  const thr = clamp(input.thr, 0, 127) / 127, along = s.vx * cos(s.h) + s.vz * sin(s.h);
  const push = thr * (PUNCH * Math.max(0, 1 - along / PUNCH_TOP) + HILL * Math.max(0, s.pitch)) * DT;
  if (push > 0) { s.vx += cos(s.h) * push; s.vz += sin(s.h) * push; }
  if (s.state === STATE.SLIDE) return; // a drift turns by itself
  const turn = clamp(input.steer, -127, 127) / 127 * TURN * clamp(along / 4, -1, 1) * DT;
  if (turn !== 0) { const c = cos(turn), n = sin(turn), vx = s.vx; s.h = wrap(s.h + turn); s.yaw = wrap(s.yaw + turn); s.vx = vx * c - s.vz * n; s.vz = vx * n + s.vz * c; }
}

/// A long bus can jam itself between buildings: after a while on the gas going nowhere, it wants putting back. jam = { t, x, z }, kept by the mode.
export function wedged(jam, s, input) {
  if ((input.thr < 40 && input.thr > -40) || dist(s.x, s.z, jam.x, jam.z) > 2) { jam.t = 0; jam.x = s.x; jam.z = s.z; return false; }
  if (++jam.t < STUCK) return false;
  jam.t = 0; return true;
}

export function create(ctx) {
  let crashes = 0, carrying = null; // carrying = { size, dest, dist, got, tip }
  const p = createPlayer({ ...ctx, emit: (type, a, b) => { // crashes cost the riders' tip
    if (carrying && (type === EV.CAR_HIT || (type === EV.WALL_HIT && a > 4))) { crashes++; carrying.tip = Math.max(0, carrying.tip - CRASH_CUT); }
    ctx.emit(type, a, b);
  } }, 'bus');
  const { route, session } = ctx, sites = stopSites(ctx.graph, route), status = {}, inp = { steer: 0, thr: 0, btn: 0 };
  const markers = { n: 0, x: [], z: [], h: [], state: [] }; // drawn like drift gates: cyan posts for pickups, pink for the drop-off
  let t = -COUNT_IN, limit = START_TIME, draws = 0, fares = 0, riders = 0, fareTotal = 0, noteT = 0, note = '', leaving = null;
  let groups = []; // waiting: { site, size }
  const jam = { t: 0, x: 0, z: 0 };
  if (sites.length < 2) throw new Error('bus_crazy: no streets to stop on near this route');

  /* a random site between lo and hi metres from (x, z) that no group is using; the closest fit if there is none */
  function pickSite(r, x, z, lo, hi) {
    const fit = []; let near = -1, miss = Infinity;
    for (let i = 0; i < sites.length; i++) {
      const d = dist(x, z, sites[i].x, sites[i].z); if (d < ZONE * 3 || groups.some((g) => dist(sites[g.site].x, sites[g.site].z, sites[i].x, sites[i].z) < ZONE * 4)) continue;
      if (d >= lo && d <= hi) fit.push(i); else { const m = d < lo ? lo - d : d - hi; if (m < miss) { miss = m; near = i; } }
    }
    return fit.length ? r.pick(fit) : near >= 0 ? near : r.int(sites.length);
  }
  /* a stop just down the route from `from` metres along it: the first riders wait there and want to go on down, so a shift starts straight ahead */
  function downTheHill(from) {
    const a = {};
    for (let d = from; d < from + 180 && d < route.length; d += 10) {
      route.at(d, a);
      for (let i = 0; i < sites.length; i++) if (dist(a.x, a.z, sites[i].x, sites[i].z) < ZONE * 2) return i;
    }
    return -1;
  }
  function addGroups() {
    const s = p.body.s;
    while (groups.length < GROUPS) {
      const r = ctx.rng(session.seed, STREAM.MODE, draws++), ahead = draws === 1 ? downTheHill(PICK_MIN) : -1;
      groups.push({ site: ahead >= 0 ? ahead : pickSite(r, s.x, s.z, PICK_MIN, PICK_MAX), size: 1 + r.int(SIZE_MAX) });
    }
  }
  /* the people on the sidewalks, and the posts */
  function people(list, i, size) {
    const st = sites[i], off = st.halfW + 1.3, h = atan2(st.tx, -st.tz); // standing right of the street, facing it
    for (let k = 0; k < size; k++) {
      const along = (k - (size - 1) / 2) * 1.1, x = st.x - st.tz * off + st.tx * along, z = st.z + st.tx * off + st.tz * along;
      const y = ctx.world.surface(x, z, st.tx, st.tz, {}, st.y).y;
      list.push({ id: 2000000 + i * 8 + k, x, y, z, h: h + 3.141592653589793, yaw: h + 3.141592653589793, speed: 0, vx: 0, vz: 0, air: 0, state: STATE.STOPPED, slide: 0, kick: 0, tuck: 0, crouch: 0 });
    }
  }
  function mark(i, st) { const q = sites[i], n = markers.n++; markers.x[n] = q.x; markers.z[n] = q.z; markers.h[n] = atan2(q.tz, q.tx); markers.state[n] = st; }
  function refresh() {
    m.actors.length = 0; markers.n = 0; markers.state.length = 0;
    if (carrying) { people(m.actors, carrying.dest, 2); mark(carrying.dest, 1); } else for (const g of groups) { people(m.actors, g.site, g.size); mark(g.site, 0); } // two friends wait at the drop-off
    if (leaving) people(m.actors, leaving.site, leaving.size);
  }
  /* put the nearest waiting group first: its posts are the bright ones */
  function nearestFirst() {
    const s = p.body.s; let best = 0, bd = Infinity;
    for (let k = 0; k < groups.length; k++) { const q = sites[groups[k].site], d = dist(s.x, s.z, q.x, q.z); if (d < bd) { bd = d; best = k; } }
    if (best) { const g = groups[best]; groups[best] = groups[0]; groups[0] = g; return true; }
    return false;
  }
  const inZone = (s, i) => dist(s.x, s.z, sites[i].x, sites[i].z) < ZONE && Math.abs(s.y - sites[i].y) < ZONE_H;
  const addTime = (ticks) => { limit = Math.min(limit + ticks, t + TIME_CAP); };
  const say = (text) => { note = text; noteT = NOTE; };

  function fareStep() {
    const s = p.body.s, slow = s.speed < STOP_SPEED && s.state !== STATE.AIR;
    if (carrying) {
      if (!slow || !inZone(s, carrying.dest)) return false;
      const c = carrying, early = Math.max(0, c.dist * 1.4 / 9 - (t - c.got) / TICK_HZ);
      const pts = Math.round(c.size * RIDER_PTS + c.dist * METRE_PTS + early * EARLY_PTS * c.tip);
      p.score.bank(); p.score.add(pts); fares++; riders += c.size; fareTotal += pts; p.body.addBoost(0.35); const extra = Math.max(2 * TICK_HZ, DROP_TIME - (fares - 1) * TICK_HZ); addTime(extra);
      leaving = { site: c.dest, size: c.size, ticks: LINGER }; carrying = null; addGroups(); nearestFirst();
      ctx.emit(EV.DROPOFF, c.size, pts); say(`Dropped off! +${pts} · +${extra / TICK_HZ} s`); return true;
    }
    if (!slow) return false;
    for (let k = 0; k < groups.length; k++) {
      const g = groups[k]; if (!inZone(s, g.site)) continue;
      const from = sites[g.site]; groups.splice(k, 1);
      const r = ctx.rng(session.seed, STREAM.MODE, draws++), on = fares === 0 ? downTheHill(route.project(from.x, from.z).s + FIRST_DROP) : -1,
        dest = on >= 0 && on !== g.site ? on : pickSite(r, from.x, from.z, DROP_MIN, DROP_MAX), d = dist(from.x, from.z, sites[dest].x, sites[dest].z);
      carrying = { size: g.size, dest, dist: d, got: t, tip: 1 }; leaving = null;
      const bonus = Math.round((d / 8 + 8) * thinner(fares)) * TICK_HZ; addTime(bonus);
      ctx.emit(EV.PICKUP, g.size, 0); say(`${g.size} aboard! +${bonus / TICK_HZ} s`); return true;
    }
    return false;
  }

  const m = {
    body: p.body, score: p.score, gates: markers, actors: [], done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); addGroups(); nearestFirst(); refresh(); fill(); },
    step(tick, input) {
      if (noteT > 0) noteT--;
      if (m.done) { inp.steer = 0; inp.btn = 0; inp.thr = p.body.s.along > 0.6 ? -127 : 0; p.step(tick, inp); fill(); return; } // brake, without backing up
      if (t < 0) { p.step(tick, { steer: 0, thr: 0, btn: 0 }, true); t++; if (t === 0) p.emit(EV.START); fill(); return; }
      t++; inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn | (wedged(jam, p.body.s, input) ? BTN.RESPAWN : 0);
      p.step(tick, inp, t < GHOST); cabAssist(p.body.s, inp);
      let changed = fareStep();
      if (leaving && --leaving.ticks <= 0) { leaving = null; changed = true; }
      if (!carrying && t % 30 === 0 && nearestFirst()) changed = true;
      if (changed) refresh();
      if (t >= limit) finish();
      fill();
    },
    /// Out of the bus before the end: what was earned so far is the result. False when it has hardly begun or is over. Called by the page between ticks.
    leave() { if (m.done || t <= 0) return false; finish(); gotOut(m.result); fill(); return true; },
    save: () => ({ ...p.save(), own: [t, limit, draws, fares, riders, fareTotal, noteT, crashes, m.done ? 1 : 0, jam.t, jam.x, jam.z], note, groups: groups.map((g) => ({ ...g })), carrying: carrying && { ...carrying }, leaving: leaving && { ...leaving }, result: m.result }),
    load(o) {
      p.load(o); [t, limit, draws, fares, riders, fareTotal, noteT, crashes] = o.own; m.done = o.own[8] === 1; [jam.t, jam.x, jam.z] = o.own.slice(9); note = o.note;
      groups = o.groups.map((g) => ({ ...g })); carrying = o.carrying && { ...o.carrying }; leaving = o.leaving && { ...o.leaving }; m.result = o.result; refresh(); fill();
    },
    hash() {
      let h = hashFields(p.hash(), t, limit, draws, fares, riders, fareTotal, noteT, crashes, m.done ? 1 : 0, jam.t, jam.x, jam.z);
      for (const g of groups) h = hashFields(h, g.site, g.size);
      if (carrying) h = hashFields(h, carrying.size, carrying.dest, carrying.dist, carrying.got, carrying.tip);
      return leaving ? hashFields(h, leaving.site, leaving.size, leaving.ticks) : h;
    },
  };
  function finish() {
    m.done = true; p.score.bank(); const score = p.score.total, ms = Math.round(t * 1000 / TICK_HZ);
    m.result = { title: 'Shift over', timeMs: 0, score, bestCombo: p.stats.best, rank: RANKS.find((r) => score >= r[0])[1], ranks: RANKS,
      rows: [['Drop-offs', fares], ['Riders', riders], ['Fares', fareTotal], ['Tips from driving', score - fareTotal], ['Drifts', p.stats.drifts], ['Crashes with riders', crashes], ['Shift length', `${Math.round(ms / 1000)} s`]] };
    ctx.emit(EV.FINISH, score, ms);
  }
  function fill() {
    const s = p.body.s;
    fillStatus(status, p);
    status.timeMs = Math.round(Math.max(0, t) * 1000 / TICK_HZ); status.limitMs = Math.round(limit * 1000 / TICK_HZ);
    if (t < 0) { status.goal = String(Math.ceil(-t / TICK_HZ)); return; }
    const i = carrying ? carrying.dest : groups[0].site, q = sites[i], d = dist(s.x, s.z, q.x, q.z);
    status.goal = noteT > 0 ? note : d < ZONE ? 'Stop here!' : `${arrowTo(s, q.x, q.z)} ${carrying ? `Drop off ${carrying.size}` : `Pick up ${groups[0].size}`} · ${away(d, 0)}`;
  }
  return m;
}
