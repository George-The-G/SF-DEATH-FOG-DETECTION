/* Skaters on every other street: a small crowd that is kept around one place, the player or what the map looks at, so you meet some wherever you are.
   Gravity first, as everywhere (docs/game/DESIGN.md): alone or in small groups they hang out at a corner up the hill, drop in, roll down street by street, and at the
   bottom step off, pick up the board and walk to the bus stop, or sit down on the kerb where no bus is near. Those who fall far behind are taken out and new ones
   appear ahead, out of sight. They keep clear of cars; cars, junctions and the skaters of the runs (skaters.js) never know about them, so nothing that is scored or
   checked between devices depends on the crowd. It is saved with a ride, so filming one of them plays back the same. Stepped at 10 Hz. No DOM, no three.js. */
import { wrap, clamp, lerp, atan2, cos, sin } from '../core/dmath.js';
import { rng } from '../core/rng.js';
import { minuteAt } from '../core/clock.js';
import { STATE, STREAM, SLOW_DT as DT, SLOW_EVERY } from '../core/const.js';
import { NPC, todShare, SAME_KERB } from './skaters.js';

export const CROWD = Object.freeze({ low: 24, med: 32, high: 40 }); // how many at the busiest hour, by quality; phones are 'low'
/* How many come along together, the whole table: [share of the groups that arrive, fewest, most]. What is left over, one in a few hundred, is the parade. */
export const GROUPS = Object.freeze([[0.2, 1, 1], [0.7, 2, 5], [0.094, 8, 11]]);
export const PARADE = Object.freeze({ least: 20, most: 30, rest: 6000 }); // its own places in the crowd, so the streets stay as full; rest: steps (100 ms) from one to the next, at least
const BIG = 0x40000000, HOLD = 150;         // the group bit that marks the parade; steps the rest of it waits to set off unseen
export function groupSize(r) { let u = r.f(); for (const [share, a, b] of GROUPS) { if (u < share) return a + r.int(b - a + 1); u -= share; } return PARADE.least + r.int(PARADE.most - PARADE.least + 1); }
export const LOOKS = 6e6;                    // view ids start here, a new one for every skater: clear of players, NPCs and what the street draws
export const ON = Object.freeze({ FREE: 0, ROLL: 1, OFF: 2, WALK: 3, WAIT: 4, HANG: 5, UP: 6, BOARD: 7 }); // OFF: stepping off, UP: stepping on
export const SKILL = Object.freeze({ NEW: 0, CRUISE: 1, SLIDE: 2, FAST: 3 });

const KEEP = 270, BEHIND = 130, FAR = 210;   // taken out beyond this (m), sooner behind a moving player; new ones appear up to FAR away
const AHEAD = 135, ASIDE = 70, BACK = 45, FIRST = 22; // and no nearer than this in front of the player, to the sides, behind, and when there was nothing to see yet
const SPARED = 60;                           // nobody this near is taken out when the crowd is made smaller (m)
const JUMP = 80;                             // the place moved this far in one step: everybody is new
const STEEP = 0.09, FALL = 0.4, RISE = 1.2;  // the steepest street a beginner takes, the least drop worth a street, the most climb in one (m)
const TO_STOP = 240, STEP_T = 9, QUEUE = 7, SHORT = 3; // walk to a bus stop this near (m); steps spent getting off or on; most on their way to one stop or waiting there (SHORT: to one place's stops, with crowds)
const HANGING = 0.35;                        // no new ones come to hang out when this share does
const RESTED = 250, REST_SEEN = 65;          // steps after which somebody resting at the bottom may go, and only this far from the player (m)
const KERB = 2.4;                            // where they walk and stand, this far onto the sidewalk: between the parked cars and the houses (m)
const CORNER = 1.4;                          // no cars are parked this near a junction (render/dress.js), so here they cross to and from the street (m)
const BAY = 18, ASHORE = 14;                 // nor this near a bus stop; and from here they walk straight to their place in the queue
const DOOR = 6.1, SIDE = 2, LIFT = 0.35, FLOOR = 0.35; // the bus's front door from its middle as drawn (render/scale.js), and its floor
const OLLIE_T = 6, MARK = 8;                 // steps in the air; group members' spacing (m)

/* skill: top speed (m/s), pushes up to, odds of a slide, sit range of slides, height (s.low) while rolling */
const KINDS = [
  { top: [4.5, 1.5], push: 3.6, slide: 0, sit: 0, low: -0.45 },
  { top: [6.5, 2], push: 5, slide: 0.35, sit: 0, low: -0.1 },
  { top: [8, 3], push: 5.8, slide: 1, sit: 2, low: 0.12 },
  { top: [11.5, 4], push: 6.5, slide: 0.7, sit: 3, low: 0.35 },
];
const TOPS = [0xb8432f, 0x2f5d8c, 0x3f7d4e, 0xd8a13a, 0x6b4c8a, 0x20242c, 0xc9c4b8, 0x8a3b5c, 0x4aa3a0, 0xd9683c, 0x55606e, 0xe5dcc3, 0x1f3d36, 0x9b8b6a];
const PANTS = [0x23262e, 0x3a4a66, 0x6a5a45, 0x4b5a3c, 0x8a8172, 0x15171c, 0x5b3b34], HATS = [0x1d2b52, 0x20242c, 0x9b2f2a, 0xd8cfb8, 0x3c5a40, 0xd8a13a];
const SKINS = [0xe2a77a, 0xc98a5e, 0x9a6642, 0x6d4630, 0xf0c39c, 0x54362a], DECKS = [0xefe6cf, 0xd98b3a, 0x2f8f9d, 0xc23b4e, 0x23262e, 0x8dbb52, 0xb79bff];

const F = ['x', 'y', 'z', 'h', 'slide', 'x0', 'y0', 'z0', 'h0', 'slide0', 'v', 's', 'lat', 'want', 'top', 'turn', 'tx', 'tz', 'pace', 'rise', 'phase', 'sit'];
const I = ['st', 'e', 'dir', 'group', 'mate', 'skill', 'timer', 'drift', 'side', 'next', 'air', 'trick', 'look', 'stop', 'act', 'slow', 'kick', 'id'];

/* How full a level is, as the player chose at the top (open/hilltop.js). share: of the crowd kept around the player; most: the largest group. 'event' is what every level had before there was a choice, 'none' is an empty road. A saved ride keeps the place in this list: new ones go last. */
export const FULL = Object.freeze({ light: { share: 0.17, most: 5 }, medium: { share: 0.4, most: 11 }, large: { share: 0.7, most: 11 }, event: { share: 1, most: 30 }, none: { share: 0, most: 0 } });

/// The bus stops at the bottom of the runs. n: toward the street.
const stopsOf = (world, traffic) => ((traffic && traffic.lines) || []).map((l, line) => {
  const k = l.stops.findIndex((q) => q.end === 'low'), q = l.stops[k], r = q && world.nearestRoad(q.x, q.z, 60); if (!r) return null;
  const m = Math.sqrt((r.x - q.x) * (r.x - q.x) + (r.z - q.z) * (r.z - q.z)) || 1; return { line, k, x: q.x, y: q.y, z: q.z, nx: (r.x - q.x) / m, nz: (r.z - q.z) / m };
}).filter(Boolean);
/// world.bays: where nobody parks, because a bus stops there (world/parking.js, render/dress.js). The same in every session on a map. Whoever checks a run needs it too, or there would be cars where the player had none.
export const baysOf = (world, traffic, stops = stopsOf(world, traffic)) => stops.map((q) => ({ x: q.x, z: q.z, r: BAY }));

/** createCrowd({ graph, session, world, traffic, size }). step({ x, z, vx, vz, h }) every slow tick; without h there is no front, after traffic. */
export function createCrowd({ graph: g, session, world, traffic, size = CROWD.med, crowds = false, run = null }) { // run: a level's own road, { edges: [[edge, dir], ...], s1 } downhill as in routes.json: they ride it to its end, over its small rises too; crowds: mixed group sizes, the parade, short huddles at stops (beta)
  let spare = crowds ? PARADE.most : 0, n = size ? size + spare : 0, steps = 0, born = 0, px = NaN, pz = NaN, C = {};
  const ways = new Map(run ? run.edges : []), lastEdge = run ? run.edges[run.edges.length - 1][0] : -1, spareRoad = !run ? 0 : ways.get(lastEdge) > 0 ? g.edgeLen[lastEdge] - run.s1 : run.s1, FULLS = Object.keys(FULL); let full = 'event', least = '';
  const level = () => FULL[least && FULL[least].share > FULL[full].share ? least : full]; // as chosen, or what an event needs if that is more
  const pend = new Float64Array(8); // the parade still setting off: how many to come, the next one's place in it, edge, way, s, group, steps to wait; and steps until another may come
  const make = () => { C = {}; for (const k of F) C[k] = new Float64Array(n); for (const k of I) C[k] = new Int32Array(n); }; make();
  const P = {}, W = {}, car = {}, bus = {}, cars = [];

  // @sec: streets they use
  const E = g.nEdges, climbF = new Float32Array(E), climbB = new Float32Array(E); // metres climbed on the way, A to B and B to A
  for (let e = 0; e < E; e++) for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) { const d = g.py[p + 1] - g.py[p]; if (d > 0) climbF[e] += d; else climbB[e] -= d; }
  const quiet = (e) => g.edgeClass[e] <= 2 && g.edgeLanesF[e] + g.edgeLanesB[e] <= 2 && !(g.edgeFlags[e] & 2) && g.edgeLen[e] > 6;
  const yA = (e) => g.py[g.polyOff[e]], yB = (e) => g.py[g.polyOff[e + 1] - 1];
  const toEnd = (e, dir, s) => (dir > 0 ? g.edgeLen[e] - s : s) - (e === lastEdge ? spareRoad : 0); // metres to the end of the street, or of the run on it
  const drop = (e, dir) => (yA(e) - yB(e)) * dir, climb = (e, dir) => (dir > 0 ? climbF[e] : climbB[e]);
  const twoWay = (e) => g.edgeLanesF[e] > 0 && g.edgeLanesB[e] > 0;
  /** May a skater of this skill roll down edge e this way? */
  const down = (e, dir, skill) => ways.has(e) ? ways.get(e) === dir : !run && quiet(e) && (dir > 0 || twoWay(e)) && drop(e, dir) > FALL && climb(e, dir) < RISE && (skill > SKILL.NEW || drop(e, dir) / g.edgeLen[e] < STEEP);
  /** The line they hold: between the two lanes of a plain street, which cars leave free, or by the right-hand kerb. */
  const openHalf = (e) => (g.edgeFree || g.edgeHalfW)[e]; // beside the parked cars
  const lineOf = (e, k) => (twoWay(e) ? 0.45 : Math.max(0.4, openHalf(e) - 1)) + (k % 2 ? -0.35 : 0.15);
  /** Point on edge e at s, lat metres to the right of someone going dir. */
  function spot(e, dir, s, lat, out) { world.along(e, s, lat * dir, out); if (dir < 0) { out.tx = -out.tx; out.tz = -out.tz; out.grade = -out.grade; } return out; }
  /** The street a group takes at a corner: everyone of a group chooses alike. 0 = none goes down, else (edge + 1) * dir. */
  function choose(from, dir, group, skill) {
    const node = dir > 0 ? g.edgeB[from] : g.edgeA[from], r = rng(session.seed, STREAM.NPC, 0x60000000 + (Math.imul(group, 7919) ^ node)); let sum = 0, best = 0;
    if (run) { for (let k = g.nodeOff[node]; k < g.nodeOff[node + 1]; k++) { const e = g.nodeEdge[k], d = g.edgeA[e] === node ? 1 : -1; if (e !== from && ways.get(e) === d) return (e + 1) * d; } return 0; }
    spot(from, dir, dir > 0 ? g.edgeLen[from] : 0, 0, P); const hx = P.tx, hz = P.tz;
    for (let k = g.nodeOff[node]; k < g.nodeOff[node + 1]; k++) {
      const e = g.nodeEdge[k]; if (e === from) continue; const d = g.edgeA[e] === node ? 1 : -1; if (!down(e, d, skill)) continue;
      spot(e, d, d > 0 ? 0 : g.edgeLen[e], 0, P); const on = hx * P.tx + hz * P.tz; if (on < -0.35) continue;
      const w = 0.1 + 4 * drop(e, d) / g.edgeLen[e] + (on > 0.8 ? 0.35 : 0); sum += w; if (r.f() * sum < w) best = (e + 1) * d;
    }
    return best;
  }

  // @sec: coming and going
  const stops = stopsOf(world, traffic);
  const kerbs = () => stops.forEach((q, k) => { q.kerb = crowds ? stops.findIndex((o) => (o.x - q.x) * (o.x - q.x) + (o.z - q.z) * (o.z - q.z) < SAME_KERB * SAME_KERB) : k; }); kerbs(); // with crowds, runs that stop at one place share its queue
  world.bays = baysOf(world, traffic, stops);
  const free = (i) => { C.st[i] = ON.FREE; C.v[i] = 0; };
  const d2 = (i, x, z) => (C.x[i] - x) * (C.x[i] - x) + (C.z[i] - z) * (C.z[i] - z);
  const settle = (i) => { for (const k of ['x', 'y', 'z', 'h', 'slide']) C[k + '0'][i] = C[k][i]; };
  /** Somebody new in slot i, on edge e at s going dir. */
  function add(i, r, st, e, dir, s, lat, group, mate, skill) {
    for (const k of F) C[k][i] = 0; for (const k of I) C[k][i] = 0;
    const T = KINDS[skill]; C.st[i] = st; C.e[i] = e; C.dir[i] = dir; C.s[i] = s; C.lat[i] = C.want[i] = lat; C.group[i] = group; C.mate[i] = mate; C.skill[i] = skill; C.stop[i] = -1;
    C.top[i] = T.top[0] + r.f() * T.top[1]; C.pace[i] = 1.1 + r.f() * 0.5; C.phase[i] = r.f() * 6; C.next[i] = 15 + r.int(60); C.look[i] = r.int(0x7fffffff); C.side[i] = r.int(2) ? 1 : -1;
    spot(e, dir, s, lat, P); C.x[i] = P.x; C.y[i] = P.y; C.z[i] = P.z; C.h[i] = atan2(P.tz, P.tx); C.id[i] = born++ & 0xfffff; C.v[i] = st === ON.ROLL ? C.top[i] * (0.5 + 0.4 * r.f()) : 0; settle(i);
  }
  const free1 = () => { for (let i = 0; i < n; i++) if (C.st[i] === ON.FREE) return i; return -1; };
  const count = () => { let c = 0; for (let i = 0; i < n; i++) if (C.st[i] && !(C.group[i] & BIG)) c++; return c; }; // without the parade
  const usual = () => Math.round(Math.max(0, n - spare) * level().share);
  /** New at this point, would the player not see it happen? Far enough ahead, to the sides or behind. first: nothing was in sight yet. */
  function unseen(at, x, z, first) {
    const dx = x - at.x, dz = z - at.z, d = Math.sqrt(dx * dx + dz * dz), v = Math.sqrt(at.vx * at.vx + at.vz * at.vz), looks = at.h === at.h;
    const on = v > 1 ? (dx * at.vx + dz * at.vz) / (d * v || 1) : looks ? (dx * cos(at.h) + dz * sin(at.h)) / (d || 1) : 1; return d >= (first ? FIRST : on > 0.4 ? AHEAD : on > -0.6 ? ASIDE : BACK);
  }
  const parading = () => { if (pend[0] > 0) return true; for (let i = 0; i < n; i++) if (C.st[i] && C.group[i] & BIG) return true; return false; };
  /** Look for a street around the place and put one or a few skaters on it. first: nothing was in sight, so they may already be near. */
  function arrive(at, first, room) {
    const r = rng(session.seed, STREAM.NPC, 0x50000000 + (born++ & 0xffffff)), v = Math.sqrt(at.vx * at.vx + at.vz * at.vz), y0 = world.surface(at.x, at.z, 0, 0, P).y;
    let e = -1, dir = 1, s = 0, best = -Infinity; const skill = r.pick([0, 1, 1, 2, 2, 2, 3]);
    const aim = r.f(), looks = at.h === at.h; // mostly on the street the player is on: ahead, or up the hill behind to come past; otherwise anywhere around
    for (let k = 0; k < 5; k++) {
      const a = !looks || aim > 0.75 ? r.f() * 6.283 : at.h + (aim < 0.5 ? 0 : 3.1416) + (r.f() - 0.5) * 0.5, m0 = first ? FIRST : BACK, u = r.f(), m = m0 + (first ? u * u : u) * (FAR - m0), q = world.nearestRoad(at.x + cos(a) * m, at.z + sin(a) * m, 40); if (!q) continue;
      const way = down(q.edge, 1, skill) ? 1 : down(q.edge, -1, skill) ? -1 : 0; if (!way || (q.edge === lastEdge && toEnd(lastEdge, way, q.s) < 60)) continue;
      const dx = q.x - at.x, dz = q.z - at.z, d = Math.sqrt(dx * dx + dz * dz), on = v > 1 ? (dx * at.vx + dz * at.vz) / (d * v || 1) : looks ? (dx * cos(at.h) + dz * sin(at.h)) / (d || 1) : 1; if (d > FAR || !unseen(at, q.x, q.z, first)) continue;
      let crowded = 0; for (let i = 0; i < n; i++) if (C.st[i] && d2(i, q.x, q.z) < 900) crowded++;
      const t = spot(q.edge, way, q.s, 0, P), to = -(dx * t.tx + dz * t.tz) / (d || 1), up = clamp((t.y - y0) / 12, -1, 1); // best: up the hill and coming this way, or ahead of someone on the move
      const score = r.f() + (v > 3 ? on * 1.2 : to * 0.7 + up * 0.7) - crowded; if (score > best) { best = score; e = q.edge; dir = way; s = q.s; }
    }
    if (e < 0) return;
    let idle = 0; for (let i = 0; i < n; i++) if (C.st[i] === ON.HANG) idle++;
    let many = crowds ? groupSize(r) : 0; const parade = many >= PARADE.least && level().most >= PARADE.most && !first && pend[7] <= 0 && !parading(); if ((many >= PARADE.least && !parade) || many > level().most) many = 2 + r.int(4);
    const kind = !crowds ? (idle < n * HANGING ? r.f() : 0.27 + 0.73 * r.f()) : idle < usual() * HANGING && many < 4 ? r.f() : 1, group = (born++ & 0xffffff) | (parade ? BIG : 0), L = g.edgeLen[e], hw = g.edgeHalfW[e], top = dir > 0 ? Math.min(L * 0.5, g.nodeR[g.edgeA[e]] + CORNER) : Math.max(L * 0.5, L - g.nodeR[g.edgeB[e]] - CORNER); // top: by the upper corner of the street
    spot(e, dir, top, 0, P); const away = Math.sqrt((P.x - at.x) * (P.x - at.x) + (P.z - at.z) * (P.z - at.z)), hang = kind < 0.27 && away < FAR && away > (first ? FIRST : AHEAD); if (!crowds) many = Math.min(room, hang ? 1 + r.int(3) : kind < 0.62 ? 2 + r.int(3) : 1); if (hang) s = top;
    if (parade) { spot(e, dir, top, 0, P); if (!unseen(at, P.x, P.z, false) || (v > 3 && (P.x - at.x) * at.vx + (P.z - at.z) * at.vz < 0)) return; // nor behind somebody riding away, who would never see it
      pend.set([many, 0, e, dir, top, group, 0, PARADE.rest]); return; } // they set off one behind another, from the top of the street
    for (let k = 0; k < many; k++) {
      const i = free1(); if (i < 0) return; const sk = k ? clamp(skill + r.int(3) - 1, skill ? 1 : 0, 3) : skill;
      if (!hang) { const u = MARK * (0.6 + 0.5 * r.f()), at1 = s - dir * k * (crowds ? Math.min(u, 30 / many) : u), aside = crowds && (at1 < 0 || at1 > L) ? (k % 4 < 2 ? 0.7 : -0.7) : 0; add(i, r, ON.ROLL, e, dir, clamp(at1, 0, L), lineOf(e, k) + aside, group, k, sk); C.top[i] = k ? C.top[i] * 0.4 + C.top[free0(group)] * 0.6 : C.top[i]; continue; }
      add(i, r, ON.HANG, e, dir, clamp(s + dir * (k === 2 ? 0.6 : k * 1.25), 0, L), hw + KERB - (k === 2 ? 1.1 : 0), group, k, sk);
      C.act[i] = r.f() < 0.3 && k < 2 ? 2 : 1; C.timer[i] = 80 + r.int(500) + k * 12; if (C.act[i] === 2) { spot(e, dir, C.s[i], hw + 0.35, P); C.x[i] = P.x; C.y[i] = P.y; C.z[i] = P.z; }
      C.h[i] = C.act[i] === 2 ? wrap(atan2(P.tz, P.tx) - 1.57) : wrap(C.h[i] + [0.2, 3.0, 1.6][k]); shy(i); settle(i); // sitting: feet to the street; standing: facing each other
    }
  }
  /** The next of the parade, once the one before has made room. */
  function follow(at) {
    if (pend[7] > 0) pend[7]--; if (!(pend[0] > 0) || pend[6]-- > 0) return; const i = free1(); if (i < 0) return;
    const k = pend[1], r = rng(session.seed, STREAM.NPC, 0x51000000 + (born & 0xffffff)), e = pend[2];
    spot(e, pend[3], pend[4], 0, P); if (!unseen(at, P.x, P.z, false)) { if (pend[6] < -HOLD) pend[0] = 0; return; } // not in front of the player: they wait, then call it off
    add(i, r, ON.ROLL, e, pend[3], pend[4], lineOf(e, k), pend[5], k, SKILL.CRUISE); C.v[i] = 3.5; C.top[i] = k ? 7.5 : 5.5; // the front one takes it easy, the rest can catch up
    pend[0]--; pend[1]++; pend[6] = 5 + r.int(4);
  }
  /** Who is in front of them in their group, or -1. */
  function ahead(i) { let best = -1; for (let j = 0; j < n; j++) if (C.st[j] === ON.ROLL && C.group[j] === C.group[i] && C.mate[j] < C.mate[i] && (best < 0 || C.mate[j] > C.mate[best])) best = j; return best; }
  const free0 = (group) => { for (let i = 0; i < n; i++) if (C.st[i] && C.group[i] === group && C.mate[i] === 0) return i; return 0; };

  // @sec: rolling
  /** What is in the way: the speed to hold, and a wider or narrower line. Cars that will cross in the next two seconds count from any side. */
  function clear(i, tx, tz) {
    const { x, z, v } = C; let cap = 60; traffic.near(x[i], z[i], 24, cars); const vx = tx * v[i], vz = tz * v[i], busy = cars.length > 0;
    for (let k = 0; k < cars.length; k++) {
      traffic.view(cars[k], 1, car); if (Math.abs(car.y - C.y[i]) > 3) continue;
      const cx = cos(car.h), cz = sin(car.h), dx = car.x - x[i], dz = car.z - z[i], ahead = dx * tx + dz * tz, right = dz * tx - dx * tz, same = cx * tx + cz * tz;
      const long = car.kind === 2 ? 6.2 : 2.5; if (Math.abs(same) > 0.8) { if (ahead > -long && ahead < long + 3 + v[i] * 1.2 && Math.abs(right) < 1.75) { if (same > 0 && car.speed > 1) cap = Math.min(cap, car.speed * 0.9); else C.want[i] = C.lat[i] + (right > 0 ? -1 : 1) * (2.1 - Math.abs(right)); if (ahead > long && ahead < long + 2.5 && Math.abs(right) < 1.4) cap = 0; } continue; }
      const wx = cx * car.speed - vx, wz = cz * car.speed - vz, w2 = wx * wx + wz * wz, t = w2 > 0.01 ? clamp(-(dx * wx + dz * wz) / w2, 0, 2.2) : 0, mx = dx + wx * t, mz = dz + wz * t;
      if (ahead > -1 && Math.sqrt(mx * mx + mz * mz) < long + 1.2) cap = Math.min(cap, Math.max(0, (ahead - long - 1.5) * 0.7)); // let it pass
    }
    for (let j = 0; j < n; j++) { // and other skaters just ahead
      if (j === i || C.st[j] !== ON.ROLL) continue; const dx = x[j] - x[i], dz = z[j] - z[i], ahead = dx * tx + dz * tz, right = dz * tx - dx * tz; if (ahead < 0 || ahead > 6 || Math.abs(right) > 0.9) continue;
      if (v[i] > v[j]) { if (ahead < 3) cap = Math.min(cap, Math.max(1.5, v[j] * 0.92)); C.want[i] += (right > 0 ? -1 : 1) * 0.12; }
    }
    return { cap, busy };
  }
  /** Move the point they steer for along the street until it is `m` metres ahead of them. False at the end of the way. */
  function lead(i, m, turnAt) {
    for (let k = 0; k < 40; k++) {
      spot(C.e[i], C.dir[i], C.s[i], C.lat[i], P); const dx = P.x - C.x[i], dz = P.z - C.z[i]; if (dx * dx + dz * dz >= m * m) return true;
      C.s[i] += C.dir[i] * 0.5; const L = g.edgeLen[C.e[i]]; if (C.s[i] > 0 && C.s[i] < L) continue;
      const to = turnAt(i); if (!to) { C.s[i] = clamp(C.s[i], 0, L); return false; }
      C.e[i] = Math.abs(to) - 1; C.dir[i] = to > 0 ? 1 : -1; C.s[i] = C.dir[i] > 0 ? 0 : g.edgeLen[C.e[i]];
    }
    return true;
  }
  const nextDown = (i) => choose(C.e[i], C.dir[i], C.group[i], C.skill[i]);
  function ground(i) { C.y[i] = world.surface(C.x[i], C.z[i], cos(C.h[i]), sin(C.h[i]), P, C.y[i]).y; }
  function roll(i) {
    const T = KINDS[C.skill[i]], { v, want, lat } = C, e = C.e[i], L = g.edgeLen[e], hw = openHalf(e), left = Math.max(0, toEnd(e, C.dir[i], C.s[i]));
    const last = left < 26 && !nextDown(i), tx = cos(C.h[i]), tz = sin(C.h[i]); spot(e, C.dir[i], C.s[i], 0, P); const grade = P.grade;
    const ends = last && left < 4 + v[i] * v[i] / 5; want[i] = ends ? hw - 0.7 : lineOf(e, C.mate[i]);
    const { cap: held, busy } = clear(i, tx, tz);
    if (!busy && !ends) { C.phase[i] += DT * (0.9 + v[i] * 0.07); want[i] += sin(C.phase[i]) * Math.min(hw * 0.42, C.skill[i] ? 1.7 : 0.6); } // an empty street is there to be carved
    want[i] = clamp(want[i], -hw + 0.8, hw - 0.6); lat[i] += clamp(want[i] - lat[i], -2.4 * DT, 2.4 * DT);
    const more = lead(i, 2.6 + v[i] * 0.42, nextDown); spot(C.e[i], C.dir[i], C.s[i], lat[i], P);
    const off = wrap(atan2(P.z - C.z[i], P.x - C.x[i]) - C.h[i]), corner = Math.abs(off) > 0.38;
    // with friends: the ones behind keep up, the first one waits a little
    let top = C.top[i]; if (C.mate[i] && !crowds) { const f = free0(C.group[i]); if (C.st[f] === ON.ROLL && C.group[f] === C.group[i]) { const gap = (C.x[f] - C.x[i]) * tx + (C.z[f] - C.z[i]) * tz; top = clamp(v[f] + (gap - MARK * C.mate[i] * 0.8) * 0.25, 2.5, C.top[i] + 2.5); } }
    if (C.mate[i] && crowds) { const f = ahead(i); if (f >= 0) { const dx = C.x[f] - C.x[i], dz = C.z[f] - C.z[i], gap = Math.sqrt(dx * dx + dz * dz) * (dx * tx + dz * tz < -1 ? -1 : 1); top = clamp(v[f] + (gap - (C.group[i] & BIG ? 3.2 : MARK * 0.8)) * 0.4, 2, C.top[i] + 2.5); } }
    let cap = Math.min(top, held); if (corner) cap = Math.min(cap, 6.2); if (ends) cap = Math.min(cap, Math.max(0, Math.sqrt(Math.max(0, left - 2) * 4)));

    if (C.next[i] > 0) C.next[i]--;
    if (C.air[i]) C.air[i]--; else if (!C.drift[i] && v[i] > 4.5 && T.slide && (((v[i] > cap + 0.8 || corner) && C.skill[i] > 1) || C.next[i] === 0)) {
      const r = rng(session.seed, STREAM.NPC, 0x70000000 + ((C.id[i] * 512 + steps) & 0xfffffff));
      if (C.skill[i] > 1 && !corner && !ends && held > 50 && v[i] < 9 && r.f() < 0.3 && !(C.group[i] & BIG)) { C.air[i] = OLLIE_T; C.trick[i] = r.f() < 0.6 ? 0 : 1 + r.int(3); C.next[i] = 40 + r.int(90); }
      else if (corner || v[i] > cap + 0.8 || (grade < -0.03 && r.f() < T.slide)) { C.drift[i] = corner ? 7 : 9 + r.int(14); C.side[i] = corner ? (off > 0 ? 1 : -1) : r.int(2) ? 1 : -1; C.sit[i] = T.sit ? r.int(T.sit) : 0; }
      else C.next[i] = 30 + r.int(60);
    }
    if (C.drift[i] && (--C.drift[i] === 0 || v[i] < 2.6)) { C.drift[i] = 0; C.next[i] = 25 + (C.look[i] + steps) % 70; }
    C.slide[i] += clamp((C.drift[i] ? C.side[i] * (0.75 + 0.05 * (C.look[i] % 9)) : 0) - C.slide[i], -0.32, 0.32);

    let a = C.air[i] ? 0 : -9.8 * grade - 0.2 - 0.004 * v[i] * v[i]; const pushing = v[i] < T.push && v[i] < cap - 0.3 && !C.drift[i] && !C.air[i];
    C.kick[i] = pushing || C.kick[i] % 9 ? C.kick[i] + 1 : 0; if (pushing) a += 2.4 * (1 - v[i] / (T.push + 1.5)) + Math.max(0, 9.8 * grade);
    if (v[i] > cap) a = Math.min(a, held < 2 ? -6.5 : C.drift[i] ? -3.6 : -2.2);
    v[i] = clamp(v[i] + a * DT, 0, 17); if (v[i] < 1 && cap > 2) v[i] = 1;
    const w = clamp(off * 2.6, -2.4, 2.4) * Math.min(1, v[i] / 2.5); C.turn[i] = w; C.h[i] = wrap(C.h[i] + w * DT); const go = v[i] * DT * (Math.abs(off) > 1.2 ? 0.6 : 1);
    C.x[i] += cos(C.h[i]) * go; C.z[i] += sin(C.h[i]) * go; ground(i);
    C.slow[i] = v[i] < 1.2 ? C.slow[i] + 1 : 0;
    if ((ends && v[i] < 1.3) || (!more && left < 2) || C.slow[i] > 120) { C.st[i] = ON.OFF; C.timer[i] = STEP_T; C.drift[i] = C.air[i] = 0; C.v[i] = 0; C.kick[i] = 0; }
  }

  // @sec: on foot
  /** Not through a house: they are held off the wall, and keep nearer to the street from there on. Whoever makes no way for 4 s goes on regardless. */
  function shy(i) {
    world.collide(C.x[i], C.z[i], 0.25, W, C.y[i]); if (!W.hits) { C.slow[i] = Math.max(0, C.slow[i] - 1); return; }
    if (C.slow[i] < 40) { C.x[i] = W.x; C.z[i] = W.z; const side = g.edgeHalfW[C.e[i]]; if (C.lat[i] > side + 0.5) C.lat[i] -= 0.1; else if (C.lat[i] < -side - 0.5) C.lat[i] += 0.1; C.slow[i] += 2; }
  }
  /** Walk toward a point; true once there. */
  function step(i, x, z, pace) {
    const dx = x - C.x[i], dz = z - C.z[i], m = Math.sqrt(dx * dx + dz * dz); if (m < 0.15) { C.v[i] = 0; return true; }
    C.v[i] = Math.min(pace, C.v[i] + 0.35, m / DT); C.h[i] = wrap(C.h[i] + clamp(wrap(atan2(dz, dx) - C.h[i]), -0.5, 0.5)); C.x[i] += dx / m * C.v[i] * DT; C.z[i] += dz / m * C.v[i] * DT; shy(i); ground(i); return false;
  }
  const going = (i, stop) => { let k = 0; for (let j = 0; j < n; j++) if (j !== i && C.stop[j] >= 0 && stops[C.stop[j]].kerb === stops[stop].kerb && C.st[j] >= ON.WALK) k++; return k; };
  /** Off the board and what now: the bus if one stops near here, or a rest on the kerb. */
  function off(i) {
    let best = -1, bd = TO_STOP * TO_STOP; stops.forEach((q, k) => { const d = d2(i, q.x, q.z); if (d < bd && q.y - C.y[i] < 8 && going(i, k) < (crowds ? SHORT : QUEUE)) { bd = d; best = k; } });
    const same = free0(C.group[i]); if (C.mate[i] && C.group[same] === C.group[i] && C.stop[same] >= 0) best = !crowds || going(i, C.stop[same]) < SHORT ? C.stop[same] : -1; // friends stay together (with crowds, where there is room)
    C.stop[i] = best; C.st[i] = ON.WALK; C.timer[i] = C.slow[i] = 0; C.lat[i] = g.edgeHalfW[C.e[i]] + KERB; // to the sidewalk, and along it
    if (best < 0) { const e = C.e[i], end = CORNER + (crowds ? (C.mate[i] * 0.85 + (C.look[i] % 5) * 0.12) % Math.max(4, g.edgeLen[e] - 2 * (CORNER + g.nodeR[g.edgeA[e]])) : (C.mate[i] % 4) * 1.2), s = C.dir[i] > 0 ? g.edgeLen[e] - g.nodeR[g.edgeB[e]] - end : g.nodeR[g.edgeA[e]] + end; C.s[i] = Math.abs(s - C.s[i]) < (crowds ? 30 : 12) ? clamp(s, 0, g.edgeLen[e]) : C.s[i]; spot(e, C.dir[i], C.s[i], g.edgeHalfW[C.e[i]] + (C.look[i] % 3 ? KERB : 0.35), P); C.tx[i] = P.x; C.tz[i] = P.z; }
    else { const q = stops[best], k = going(i, best); // behind those of the run, who queue at the kerb
      const back = !crowds ? 1.6 + (k % 2) * 0.9 : k === 2 ? 2.6 : 1.7 + k * 0.2, along = !crowds ? (k >> 1) * 1.1 - 1 : [-0.9, 0.1, 1.9][k % 3]; C.tx[i] = q.x - q.nx * back + q.nz * along; C.tz[i] = q.z - q.nz * back - q.nx * along; }
  }
  /** On foot the way is whichever street leads nearer to the stop. */
  function nextWalk(i) {
    const node = C.dir[i] > 0 ? g.edgeB[C.e[i]] : g.edgeA[C.e[i]], now = (g.nodeX[node] - C.tx[i]) * (g.nodeX[node] - C.tx[i]) + (g.nodeZ[node] - C.tz[i]) * (g.nodeZ[node] - C.tz[i]); let best = 0, bd = now;
    for (let k = g.nodeOff[node]; k < g.nodeOff[node + 1]; k++) { const e = g.nodeEdge[k], d = g.edgeA[e] === node ? 1 : -1, o = d > 0 ? g.edgeB[e] : g.edgeA[e], m = (g.nodeX[o] - C.tx[i]) * (g.nodeX[o] - C.tx[i]) + (g.nodeZ[o] - C.tz[i]) * (g.nodeZ[o] - C.tz[i]); if (m < bd && !(g.edgeFlags[e] & 2)) { bd = m; best = (e + 1) * d; } }
    if (best) C.lat[i] = g.edgeHalfW[Math.abs(best) - 1] + KERB; return best;
  }
  function walk(i) {
    const far = d2(i, C.tx[i], C.tz[i]), near = C.stop[i] < 0 || far < ASHORE * ASHORE; C.timer[i]++;
    if (!near && C.timer[i] < 4000) {
      if (C.timer[i] === 1) { // set off toward the end of the street that is nearer to the stop
        const e = C.e[i], q = (v) => (g.nodeX[v] - C.tx[i]) * (g.nodeX[v] - C.tx[i]) + (g.nodeZ[v] - C.tz[i]) * (g.nodeZ[v] - C.tz[i]), to = q(g.edgeB[e]) < q(g.edgeA[e]) ? 1 : -1; if (to !== C.dir[i]) { C.dir[i] = to; C.lat[i] = -C.lat[i]; }
      }
      const on = lead(i, 1.6, nextWalk); spot(C.e[i], C.dir[i], C.s[i], C.lat[i], P); step(i, P.x, P.z, C.pace[i]); if (on) return;
      C.stop[i] = -1; C.tx[i] = C.x[i]; C.tz[i] = C.z[i]; return; // no way on: rest here
    }
    if (!step(i, C.tx[i], C.tz[i], C.pace[i])) return;
    C.v[i] = 0; C.timer[i] = 0; if (C.stop[i] >= 0) { const q = stops[C.stop[i]]; C.st[i] = ON.WAIT; if (!crowds) { C.tx[i] = atan2(q.nz, q.nx) + ((C.look[i] % 7) - 3) * 0.2; return; } const street = atan2(q.nz, q.nx), p = partner(i); C.tx[i] = wrap(street + (p < 0 ? ((C.look[i] % 7) - 3) * 0.12 : clamp(wrap(atan2(C.z[p] - C.z[i], C.x[p] - C.x[i]) - street), -0.5, 0.5))); if (p >= 0) C.tx[p] = wrap(street + clamp(wrap(atan2(C.z[i] - C.z[p], C.x[i] - C.x[p]) - street), -0.5, 0.5)); return; }
    C.st[i] = ON.HANG; C.timer[i] = -1; C.act[i] = C.look[i] % 3 ? 1 : 2; spot(C.e[i], C.dir[i], C.s[i], 0, P); C.tx[i] = atan2(P.z - C.z[i], P.x - C.x[i]) + (C.act[i] === 1 ? ((C.look[i] % 5) - 2) * 0.5 : 0);
  }
  /** Somebody waiting close enough to talk to, or -1. */
  function partner(i) { for (let j = 0; j < n; j++) if (j !== i && C.st[j] === ON.WAIT && d2(j, C.x[i], C.z[i]) < 2.6) return j; return -1; }
  const face = (i, h) => { C.h[i] = wrap(C.h[i] + clamp(wrap(h - C.h[i]), -0.3, 0.3)); };
  /** The front door of the bus on this line that stands open at its low stop, on the side they wait, or false. */
  function door(i, out) {
    const q = stops[C.stop[i]]; if (!q) return false;
    for (let b = 0; b < traffic.buses; b++) { traffic.bus(b, bus); if (bus.line !== q.line || bus.stop !== q.k || !bus.open) continue; const c = cos(bus.h), s = sin(bus.h); out.x = bus.x + c * DOOR - s * SIDE; out.z = bus.z + s * DOOR + c * SIDE; out.ix = s; out.iz = -c; return true; }
    return false;
  }
  const D = {};
  function board(i) {
    if (!door(i, D)) { C.rise[i] = 0; C.st[i] = ON.WALK; C.timer[i] = 1; const q = stops[C.stop[i]]; C.tx[i] = q.x - q.nx * 2; C.tz[i] = q.z - q.nz * 2; return; } // it left without them
    if (C.act[i]) { C.rise[i] = FLOOR; if (step(i, D.x + D.ix * 0.7, D.z + D.iz * 0.7, 1.1)) free(i); return; }
    if (step(i, D.x, D.z, 2.4)) C.act[i] = 1; else if (d2(i, D.x, D.z) < LIFT * LIFT) C.act[i] = 1;
  }

  function one(i, at) {
    const { st, timer } = C;
    switch (st[i]) {
      case ON.ROLL: roll(i); break;
      case ON.OFF: C.slide[i] *= 0.6; if (--timer[i] <= 0) off(i); break;
      case ON.WALK: walk(i); break;
      case ON.WAIT: face(i, C.tx[i]); if (door(i, D)) { st[i] = ON.BOARD; C.act[i] = 0; } break;
      case ON.BOARD: board(i); break;
      case ON.HANG:
        if (timer[i] < 0) { timer[i]--; face(i, C.tx[i]); break; } // done for today
        if (--timer[i] <= 0) { C.lat[i] = lineOf(C.e[i], C.mate[i]); st[i] = ON.UP; timer[i] = 0; C.act[i] = 0; }
        else if (C.mate[i] === 0 && d2(i, at.x, at.z) < 45 * 45 && timer[i] > 90) for (let j = 0; j < n; j++) if (C.group[j] === C.group[i] && st[j] === ON.HANG) timer[j] = 30 + C.mate[j] * 14; // you are here: they soon drop in, one after the other
        break;
      case ON.UP: { // off the sidewalk with the board, then on it
        if (timer[i]) { if (--timer[i] === 0) { st[i] = ON.ROLL; C.v[i] = 1.2; } break; }
        spot(C.e[i], C.dir[i], C.s[i], openHalf(C.e[i]) - 0.8, P); const h = atan2(P.tz, P.tx); if (step(i, P.x, P.z, C.pace[i])) { face(i, h); if (Math.abs(wrap(h - C.h[i])) < 0.05) { timer[i] = STEP_T; C.lat[i] = openHalf(C.e[i]) - 0.8; } } break;
      }
      default: break;
    }
  }

  const seen = (i) => C.st[i] !== ON.FREE;
  /** After another size was asked for; was = the share before. Of too many the farthest go, none that are close by, but 'none' is nobody at once. soon: an empty road fills at once, near by too, as when one has just come there. */
  function resize(was, soon = false) {
    const { share } = level(); if (!share) { pend[0] = 0; for (let i = 0; i < n; i++) free(i); return; }
    if (!was) { if (soon) px = pz = NaN; return; }
    let over = count() - usual(); if (over <= 0 || !(px === px)) return; pend[0] = 0;
    const all = []; for (let i = 0; i < n; i++) if (C.st[i]) all.push(i); all.sort((a, b) => d2(b, px, pz) - d2(a, px, pz) || a - b);
    for (const i of all) { if (over <= 0 || d2(i, px, pz) < SPARED * SPARED) break; free(i); over--; }
  }
  const api = {
    get n() { return n; },
    /// How full it is, a name in FULL, as the player chose. More come out of sight, as always.
    get full() { return full; },
    set(v) { const was = level().share; full = FULL[v] ? v : 'event'; resize(was); },
    /// At least this full while an event needs somebody (meta.crowd, core/game.js); '' ends it. The player's choice stays.
    floor(v) { const was = level().share; least = FULL[v] ? v : ''; if (level().share !== was) resize(was, true); },
    /// One 10 Hz step, after traffic.step. at = the place to keep people around, { x, z, vx, vz }.
    step(at) {
      if (!n || !(at.x === at.x)) return; const vx = at.vx || 0, vz = at.vz || 0, here = { x: at.x, z: at.z, vx, vz, h: at.h ?? NaN }, v = Math.sqrt(vx * vx + vz * vz);
      const first = !(Math.abs(at.x - px) < JUMP && Math.abs(at.z - pz) < JUMP); px = at.x; pz = at.z;
      if (first) { pend[0] = 0; for (let i = 0; i < n; i++) if (d2(i, px, pz) > FAR * FAR) free(i); }
      let resting = 0; for (let i = 0; i < n; i++) if (C.timer[i] < 0) resting++;
      for (let i = 0; i < n; i++) {
        if (!seen(i)) continue; settle(i); one(i, here); const m = d2(i, px, pz), behind = v > 3 && (C.x[i] - px) * vx + (C.z[i] - pz) * vz < 0;
        if (m > KEEP * KEEP || (behind && m > BEHIND * BEHIND) || (C.timer[i] < (resting > usual() * HANGING ? -50 : -RESTED) && m > REST_SEEN * REST_SEEN)) free(i);
      }
      const goal = Math.round(usual() * (0.7 + 0.3 * todShare(minuteAt(session, steps * SLOW_EVERY)))); steps++; follow(here);
      if (first) for (let k = 0; k < n * 8 && count() < goal; k++) arrive(here, true, goal - count()); else if (steps % 4 === 0 && count() < goal) arrive(here, false, goal - count()); // with crowds a group comes whole, even over the number
    },
    /// Skater i between its last two steps, shaped like a body.s, plus how they look and, on foot, `move`: 'walk' or 'wait' (docs/game/ANIMATION.md).
    view(i, alpha, out) {
      const st = C.st[i], on = st === ON.ROLL, look = C.look[i], T = KINDS[C.skill[i]], drift = C.drift[i] > 0, foot = st > ON.ROLL, still = st === ON.WAIT || st === ON.HANG;
      out.id = LOOKS + C.id[i]; out.hidden = !st; out.x = st ? lerp(C.x0[i], C.x[i], alpha) : 1e9; out.y = lerp(C.y0[i], C.y[i], alpha); out.z = st ? lerp(C.z0[i], C.z[i], alpha) : 1e9;
      out.h = wrap(C.h0[i] + wrap(C.h[i] - C.h0[i]) * alpha); out.slide = lerp(C.slide0[i], C.slide[i], alpha); out.yaw = wrap(out.h + out.slide); out.kind = undefined;
      out.speed = C.v[i]; out.vx = (C.x[i] - C.x0[i]) / DT; out.vz = (C.z[i] - C.z0[i]) / DT;
      const u = C.air[i] && on ? clamp((OLLIE_T - C.air[i] + alpha) / OLLIE_T, 0, 1) : 0; out.air = 2 * u * (1 - u); out.vAir = u ? 2 * (1 - 2 * u) / (OLLIE_T * DT) : 0; out.popped = u > 0; out.trick = u ? C.trick[i] : 0; out.flip = u ? clamp((u - 0.15) / 0.65, 0, 1) : 0;
      out.state = on ? (u ? STATE.AIR : drift ? STATE.SLIDE : STATE.RIDE) : C.v[i] > 0.1 ? STATE.RIDE : STATE.STOPPED;
      out.kick = on && C.kick[i] ? ((C.kick[i] - 1) % 9 + alpha) / 9 : 0; out.kickF = 0.25 + 0.2 * C.skill[i];
      const fast = on && !drift && !u && C.v[i] > 9; out.tuck = fast && C.skill[i] === SKILL.FAST ? 1 : 0; out.low = on ? (out.tuck ? 0.9 : fast ? 0.35 : T.low) : 0; out.sit = drift ? C.sit[i] : 0; out.crouch = 0;
      out.lean = on ? drift ? clamp(-C.slide[i] * 0.3, -0.3, 0.3) : clamp(C.turn[i] * C.v[i] / 9.8, -0.45, 0.45) : 0; out.pitch = 0; out.chargeLvl = 0; out.burst = 0; out.gesture = 0; out.grab = 0; out.bal = 0; out.wobble = 0;
      out.riding = st === ON.BOARD && C.act[i] === 1; out.node = -1; out.edge = on ? C.e[i] : -1; out.onRoad = on; out.npc = on ? NPC.SKATE : still ? NPC.WAIT : NPC.OUT;
      out.move = !foot || (st === ON.UP && C.timer[i] > 0) ? undefined : still || st === ON.OFF ? 'wait' : 'walk'; out.act = st === ON.HANG ? C.act[i] : crowds && st === ON.WAIT && partner(i) >= 0 ? 1 : 0; out.rise = C.rise[i];
      out.stance = look % 9 < 5 ? -1 : 1; out.color = TOPS[(look >> 4) % TOPS.length]; out.pants = PANTS[(look >> 8) % PANTS.length]; out.hat = HATS[(look >> 11) % HATS.length]; out.skin = SKINS[(look >> 14) % SKINS.length]; out.deck = DECKS[(look >> 17) % DECKS.length]; out.tall = 0.93 + ((look >> 20) % 15) * 0.01;
      return out;
    },
    /// Skaters within r metres, lowest first: indices for view().
    near(x, z, r, out) { out.length = 0; for (let i = 0; i < n; i++) if (seen(i) && d2(i, x, z) <= r * r) out.push(i); return out; },
    save() { const o = [n, steps, born, px === px ? px : null, pz === pz ? pz : null]; for (const k of F) o.push(...C[k]); for (const k of I) o.push(...C[k]); if (crowds) o.push(...pend); if (crowds || run) o.push(FULLS.indexOf(full) + 8 * (FULLS.indexOf(least) + 1)); return o; },
    /// null: nobody, and nobody comes. That is how a ride saved before there was a crowd plays back. One saved without crowds is
    /// shorter, and carries on without them.
    load(o) { n = o ? o[0] : 0; make(); pend.fill(0); if (!o) return; crowds = o.length >= 5 + n * (F.length + I.length) + pend.length; spare = crowds ? PARADE.most : 0; kerbs(); steps = o[1]; born = o[2]; px = o[3] ?? NaN; pz = o[4] ?? NaN; let a = 5; for (const k of F) for (let i = 0; i < n; i++) C[k][i] = o[a++]; for (const k of I) for (let i = 0; i < n; i++) C[k][i] = o[a++]; if (crowds) for (let i = 0; i < pend.length; i++) pend[i] = o[a++] || 0; const size = o[a] ?? FULLS.indexOf('event'); full = FULLS[size % 8] || 'event'; least = FULLS[Math.floor(size / 8) - 1] || ''; },
    /// For tests.
    debug: { get C() { return C; }, stops },
  };
  return api;
}

/// The skaters of the runs and the crowd as one list, for whoever meets them all.
export function together(npc, crowd) {
  const MORE = 8192, more = [];
  return { get n() { return npc.n + crowd.n; }, near(x, z, r, out) { npc.near(x, z, r, out); crowd.near(x, z, r, more); for (let k = 0; k < more.length; k++) out.push(MORE + more[k]); return out; }, view: (i, a, out) => (i < MORE ? npc.view(i, a, out) : crowd.view(i - MORE, a, out)) };
}
