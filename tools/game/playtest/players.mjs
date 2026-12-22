/* One player per mode, for the browser playtest and hills.mjs. A player reads what the screen shows (its own body, cars, the marked spot) and
   answers with ordinary input. No DOM and no Node. */
import { BTN, createPath, createRider, wrap } from './bots.mjs';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), IDLE = { steer: 0, thr: 0, btn: 0 };

/** Shortest way along the streets from a body to a point, as [{x, z}, ...], avoiding a U-turn at the start. Keeps to one-way streets unless wild. */
export function streetWay(graph, world, s, to, { uTurn = 60, wild = false } = {}) {
  const a = world.nearestRoad(s.x, s.z, 80), b = world.nearestRoad(to.x, to.z, 80); if (!a || !b) return [{ x: s.x, z: s.z }, to];
  const G = graph, cost = new Float64Array(G.nNodes).fill(Infinity), via = new Int32Array(G.nNodes).fill(-1), done = new Uint8Array(G.nNodes), heap = [];
  const push = (n, c) => { heap.push([c, n]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
  const piece = (e, s0, s1) => { const o = [], fwd = s1 >= s0; for (let k = G.polyOff[e]; k < G.polyOff[e + 1]; k++) if (G.ps[k] > Math.min(s0, s1) && G.ps[k] < Math.max(s0, s1)) o.push({ x: G.px[k], z: G.pz[k] }); return fwd ? o : o.reverse(); };
  const open = (e, fwd) => wild ? !(G.edgeFlags[e] & 4) : (fwd ? G.edgeLanesF[e] : G.edgeLanesB[e]) > 0 && !(G.edgeFlags[e] & 4);
  // which way along the first street is ahead
  const k0 = G.polyOff[a.edge], ahead = (fwd) => { let k = k0; while (k < G.polyOff[a.edge + 1] - 2 && G.ps[k + 1] < a.s) k++; const h = Math.atan2(G.pz[k + 1] - G.pz[k], G.px[k + 1] - G.px[k]) + (fwd ? 0 : Math.PI); return Math.cos(h - s.h) > 0; };
  if (a.edge === b.edge && (ahead(true) === b.s > a.s || Math.abs(b.s - a.s) < 3)) return [{ x: a.x, z: a.z }, ...piece(a.edge, a.s, b.s), { x: b.x, z: b.z }];
  const start = (n, d, fwd) => { const c = d + (ahead(fwd) ? 0 : uTurn) + (open(a.edge, fwd) ? 0 : 150); if (c < cost[n]) { cost[n] = c; via[n] = -2; push(n, c); } };
  start(G.edgeB[a.edge], G.edgeLen[a.edge] - a.s, true); start(G.edgeA[a.edge], a.s, false);
  let end = -1, best = Infinity;
  while (heap.length) {
    const [c, n] = pop(); if (done[n]) continue; if (c >= best) break; done[n] = 1;
    for (const [m, d] of [[G.edgeA[b.edge], b.s], [G.edgeB[b.edge], G.edgeLen[b.edge] - b.s]]) if (n === m && c + d < best) { best = c + d; end = n; }
    for (let j = G.nodeOff[n]; j < G.nodeOff[n + 1]; j++) { const e = G.nodeEdge[j], fwd = G.edgeA[e] === n, m = fwd ? G.edgeB[e] : G.edgeA[e]; if (!open(e, fwd)) continue; const d = c + G.edgeLen[e] * (G.edgeClass[e] === 0 ? 1.1 : 1); if (d < cost[m]) { cost[m] = d; via[m] = e; push(m, d); } }
  }
  if (end < 0) return [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
  const edges = []; let n = end; while (via[n] >= 0) { const e = via[n], fwd = G.edgeB[e] === n; edges.push([e, fwd]); n = fwd ? G.edgeA[e] : G.edgeB[e]; } edges.reverse();
  const out = [{ x: a.x, z: a.z }, ...piece(a.edge, a.s, n === G.edgeB[a.edge] ? G.edgeLen[a.edge] + 1 : -1)];
  for (const [e, fwd] of edges) out.push(...piece(e, fwd ? -1 : G.edgeLen[e] + 1, fwd ? G.edgeLen[e] + 1 : -1));
  out.push(...piece(b.edge, end === G.edgeA[b.edge] ? -1 : G.edgeLen[b.edge] + 1, b.s), { x: b.x, z: b.z });
  return out;
}

/** Drives to the marked spot and waits there: buses. top = speed it is happy at (m/s); wild = goes against one-ways, drifts, and passes slow cars instead of queueing. */
export function createDriver({ graph, world, cars, target, top = 13, wild = false }) {
  let path = null, goal = null, prog = 0, stuck = 0, back = 0, plan = 0, line = 1.7;
  return {
    done: false, get progress() { return prog; },
    next(s) {
      const to = target(); if (!to) return { steer: 0, thr: s.speed > 0.5 ? -127 : 0, btn: 0 };
      plan--; const moved = !goal || Math.hypot(to.x - goal.x, to.z - goal.z) > 3;
      if (moved || (path && path.project(s.x, s.z, prog).d > 16 && plan <= 0)) { goal = { x: to.x, z: to.z }; const w = streetWay(graph, world, s, goal, { wild }); path = createPath(w.length > 1 && Math.hypot(w[0].x - w.at(-1).x, w[0].z - w.at(-1).z) > 0.1 ? w : [w[0], { x: w[0].x + Math.cos(s.h), z: w[0].z + Math.sin(s.h) }]); prog = 0; plan = 90; }
      const straight = Math.hypot(to.x - s.x, to.z - s.z), v = s.vx * Math.cos(s.h) + s.vz * Math.sin(s.h);
      prog = Math.max(prog, path.project(s.x, s.z, prog).s); const left = Math.max(path.length - prog, 0);
      if (back > 0) { back--; const p = path.pos(prog + 8); return { steer: Math.sign(wrap(Math.atan2(p.z - s.z, p.x - s.x) - s.h)) * -127, thr: -127, btn: 0 }; } // three-point turn
      const p = path.pos(prog + 6 + Math.max(0, v) * 0.7), err = wrap(Math.atan2(p.z + Math.cos(p.h) * line - s.z, p.x - Math.sin(p.h) * line - s.x) - s.h);
      let want = top; for (const d of [6, 14, 24, 36]) { const turn = Math.abs(wrap(path.pos(prog + d).h - path.pos(prog + 1).h)); if (turn > 0.5) want = Math.min(want, Math.sqrt(30 + 5 * d)); }
      want = Math.min(want, Math.sqrt(5 * Math.max(0, Math.min(left, 400) - 2))); if (straight < 6) want = 0;
      const near = cars(s);
      if (wild) { // the side of the street with the most room in the next couple of seconds
        const here = path.project(s.x, s.z, prog), cost = (l) => { let k = Math.abs(l - 1.7) * 2 + Math.abs(l - line); for (const c of near) { const q = path.project(c.x, c.z, prog), h = path.pos(q.s).h, along = c.speed * Math.cos(c.h - h), lat = (c.z - path.pos(q.s).z) * Math.cos(h) - (c.x - path.pos(q.s).x) * Math.sin(h), gap = q.s - here.s; if (gap > -4 && gap < 14 + Math.max(0, v - along) * 2 && Math.abs(lat - l) < 2.8) k += 30 - gap * 0.4; } return k; };
        let best = Infinity, pick = line; for (const l of [1.7, -1.7, 4, -4]) { const c = cost(l); if (c < best) { best = c; pick = l; } } line = pick;
      }
      for (const c of near) { const dx = c.x - s.x, dz = c.z - s.z, al = dx * Math.cos(s.h) + dz * Math.sin(s.h), la = dz * Math.cos(s.h) - dx * Math.sin(s.h); if (al > 0 && al < 12 + v * 1.4 && Math.abs(la) < (wild ? 1.9 : 2.6)) want = Math.min(want, Math.max(0, c.speed * Math.cos(c.h - s.h)) + Math.max(0, al - 12) * 0.5); }
      if (Math.abs(err) > 1.9 && v < 3 && want > 0) { back = 80; }
      stuck = want > 2 && Math.abs(v) < 0.6 ? stuck + 1 : 0; if (stuck > 240) { stuck = 0; back = 100; }
      const thr = want === 0 ? (v > 0.3 ? -1 : 0) : clamp((want - v) * 0.5, -1, 1);
      return { steer: Math.round(clamp(err * 1.8, -1, 1) * 127), thr: Math.round(thr * 127), btn: wild && Math.abs(err) > 0.5 && v > 8 ? BTN.SLIDE : 0 };
    },
  };
}

/** Films a moving skater: behind them at gap metres, along the streets when they are far. target() = { x, z, h, speed }. */
export function createChaser({ graph, world, cars, target, gap = 9 }) {
  const far = createDriver({ graph, world, cars, target: () => { const t = target(); return t && { x: t.x + Math.cos(t.h) * 12, z: t.z + Math.sin(t.h) * 12 }; }, top: 19, wild: true }); let blocked = 0;
  return {
    done: false, progress: 0,
    next(s) {
      const t = target(); if (!t) return { steer: 0, thr: s.speed > 0.5 ? -127 : 0, btn: 0 };
      const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz), err = wrap(Math.atan2(dz, dx) - s.h); blocked = s.speed < 1 && d > 14 ? blocked + 1 : 0;
      if (d > 32 || Math.abs(err) > 1.2 || blocked > 90) return far.next(s);
      let want = Math.max(0, t.speed + (d - gap) * 0.6);
      for (const c of cars(s)) { const al = (c.x - s.x) * Math.cos(s.h) + (c.z - s.z) * Math.sin(s.h), la = (c.z - s.z) * Math.cos(s.h) - (c.x - s.x) * Math.sin(s.h); if (al > 0 && al < 6 + s.speed && Math.abs(la) < 2) want = Math.min(want, c.speed * Math.max(0, Math.cos(c.h - s.h))); }
      return { steer: Math.round(clamp(err * 2, -1, 1) * 127), thr: Math.round(clamp((want - s.speed) * 0.5, -1, 1) * 127), btn: 0 };
    },
  };
}

/** Rides to the n-th wide junction on the route, stops in the middle of it, and waits there. */
function createBlocker({ graph, route, path, cars, nth }) {
  const rider = createRider('grip', path, 1, null, cars), arms = (n) => graph.nodeOff[n + 1] - graph.nodeOff[n], spots = [];
  for (let n = 0; n < graph.nNodes; n++) { if (arms(n) < 4 || Math.abs(graph.nodeX[n] - route.start.x) > 3000 || Math.abs(graph.nodeZ[n] - route.start.z) > 3000) continue; const pr = route.project(graph.nodeX[n], graph.nodeZ[n]); if (pr.d < 4 && pr.s > 60) spots.push(pr.s); }
  spots.sort((a, b) => a - b); const at = spots[Math.min(nth, spots.length - 1)] ?? 120; let stop = false;
  return { done: false, get progress() { return rider.progress; }, next(s) { const i = rider.next(s), left = at - rider.progress; if (left < Math.max(1.5, s.speed * s.speed / 9)) stop = true; return stop ? { steer: 0, thr: s.speed > 0.05 ? -127 : 0, btn: 0 } : i; } };
}

/** A new player's hands: a quarter second late, and never quite straight. */
function newcomer(bot, seed) {
  const late = []; let n = 0, t = seed * 97;
  return { get done() { return bot.done; }, get progress() { return bot.progress; }, next(s) { if (t++ % 40 === 0) n = Math.sin(t * 12.9898 + seed) * 45; late.push(bot.next(s)); const i = late.length > 15 ? late.shift() : IDLE; return { ...i, steer: Math.round(clamp(i.steer + (i.thr ? n : 0), -127, 127)) }; } };
}

/** The player for the mode a game is running. rider = one of RIDERS; at the wheel, casual is a new player and any other a good one. */
export function playerFor({ modeId, mode, route, graph, world, traffic, seed = 1, rider = 'gater', blind = false }) {
  const ids = [], view = (i) => { const o = {}; traffic.view(i, 1, o); return o; }, near = traffic && traffic.n && !blind ? (b) => { traffic.near(b.x, b.z, 45, ids); return ids.map(view); } : null, cars = near || (() => []);
  const path = createPath(route.px.map((x, i) => ({ x, z: route.pz[i] })));
  const mark = () => { const g = mode.gates; return g && g.n ? { x: g.x[0], z: g.z[0], h: g.h[0] } : null; };
  const hands = (bot) => (rider === 'casual' ? newcomer(bot, seed) : bot);
  if (modeId === 'bus_line') return hands(createDriver({ graph, world, cars, target: mark, top: 12 }));
  if (modeId === 'bus_crazy') return hands(createDriver({ graph, world, cars, target: mark, top: 17, wild: true }));
  if (modeId === 'film') return hands(createChaser({ graph, world, cars, target: () => (mode.gates.n ? mode.lens.target : null) }));
  if (modeId === 'freeskate') return createBlocker({ graph, route, path, cars, nth: seed });
  const bot = createRider(rider, path, seed, mode.gates, near, modeId === 'group' ? 1.3 : 0);
  if (modeId !== 'group') return bot;
  return { get done() { return bot.done; }, get progress() { return bot.progress; }, next(s) { // hold the pocket: 7 m behind the leader
    const i = bot.next(s), gap = mode.pack.riders[0].s - 7 - bot.progress; if (gap < -2 && i.thr > 0) return { ...i, thr: gap < -5 ? -100 : 0 }; if (gap > 5) return { ...i, btn: i.btn | BTN.BOOST }; return i;
  } };
}

/** The asked modes that a page's menu does not offer. */
export const missingModes = (asked, offered) => asked.filter((m) => !offered.includes(m));
