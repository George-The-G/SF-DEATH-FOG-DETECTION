/* Scripted riders. They see only what a player sees (the body's state and the street ahead) and answer with the same input a player gives:
   { steer, thr, btn }. No DOM and no Node, so the feel lab and the browser playtest run the same riders. */
export const BTN = { JUMP: 1, TRICK: 2, SLIDE: 4, BOOST: 8, GRAB: 16, RESPAWN: 32, HORN: 64, HOLD: 128 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Route as a line to follow, from [{x, z}, ...]. */
export function createPath(points) {
  const P = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 0.01), at = [0];
  for (let i = 1; i < P.length; i++) at.push(at[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  const length = at[at.length - 1];
  const pos = (s) => {
    s = clamp(s, 0, length); let i = 1; while (i < P.length - 1 && at[i] < s) i++;
    const f = (s - at[i - 1]) / (at[i] - at[i - 1]), a = P[i - 1], b = P[i];
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, h: Math.atan2(b.z - a.z, b.x - a.x) };
  };
  /* progress along the line, searched only near the last answer so a route that crosses itself does not jump */
  const project = (x, z, from) => {
    let best = 1e18, bs = from;
    for (let i = 1; i < P.length; i++) {
      if (at[i] < from - 25 || at[i - 1] > from + 60) continue;
      const a = P[i - 1], L = at[i] - at[i - 1], tx = (P[i].x - a.x) / L, tz = (P[i].z - a.z) / L, t = clamp((x - a.x) * tx + (z - a.z) * tz, 0, L);
      const d = Math.hypot(x - a.x - t * tx, z - a.z - t * tz); if (d < best) { best = d; bs = at[i - 1] + t; }
    }
    return { s: bs, d: best };
  };
  return { points: P, length, pos, project };
}

/** Points of a route given as ordered edges of the road graph: [edge, ...] or [{ edge, dir }, ...]. */
export function routePoints(graph, edges) {
  const out = [], G = graph;
  const ids = edges.map((e) => (typeof e === 'number' ? e : e.edge));
  ids.forEach((e, i) => {
    let fwd = true;
    if (typeof edges[i] === 'object' && edges[i].dir !== undefined) fwd = edges[i].dir > 0;
    else if (i + 1 < ids.length) { const n = ids[i + 1]; fwd = G.edgeB[e] === G.edgeA[n] || G.edgeB[e] === G.edgeB[n]; }
    else if (i) { const p = ids[i - 1]; fwd = G.edgeA[e] === G.edgeA[p] || G.edgeA[e] === G.edgeB[p]; }
    const a = G.polyOff[e], b = G.polyOff[e + 1];
    for (let k = 0; k < b - a; k++) { const j = fwd ? a + k : b - 1 - k; out.push({ x: G.px[j], z: G.pz[j] }); }
  });
  return out;
}

/** What each rider is for: docs/game/PLAYTEST.md. delay = reaction in ticks, shake = steering error 0..1, digital = full-lock keys only. */
export const RIDERS = {
  grip: { slide: false, delay: 0, shake: 0 },
  drifter: { slide: true, delay: 0, shake: 0 },
  gater: { slide: true, gates: true, delay: 0, shake: 0 }, // the drifter, also lining up drift gates (modes/gates.js)
  casualgater: { slide: true, gates: true, delay: 12, shake: 0.25, digital: true },
  casual: { slide: true, delay: 12, shake: 0.25, digital: true },
  circler: { circle: true, delay: 0, shake: 0 },  // drifts round and round at the top: should earn little
  wiggler: { wiggle: true, delay: 0, shake: 0 },  // flicks left and right down a straight street: should not out-score good corners
  masher: { mash: true, delay: 0, shake: 0 },
  idle: { idle: true, delay: 0, shake: 0 },
};

/** gates = mode.gates, { n, s, x, z, side, state }: only riders marked `gates` look at them.
    cars(s) = cars near the rider as [{ x, z, h, speed }], or null for a rider who does not see traffic. */
export function createRider(name, path, seed = 1, gates = null, cars = null, side = 0) { // side = metres right of the route line to ride when nothing else decides
  const R = RIDERS[name]; if (!R) throw new Error('no rider called ' + name);
  let q = (seed * 2654435761) >>> 0 || 1;
  const rnd = () => { q ^= q << 13; q >>>= 0; q ^= q >>> 17; q ^= q << 5; q >>>= 0; return q / 4294967296; };
  const queue = []; let prog = 0, sliding = false, shake = 0, mash = { steer: 0, thr: 127, btn: 0 }, n = 0, stuck = 0, last = 0, slid = 0, exit = -1, dir0 = 0, lane = null;

  /* Pick a line across the street: the one nearest `wish` (metres right of the route line) with no car on it for the next 2.4 s. If every line
     has a car, take the one that stays clear longest and brake. Cars are judged by where they are heading, as a person would. */
  function pickLine(s, v, wish) {
    const here = path.pos(prog), off = (s.z - here.z) * Math.cos(here.h) - (s.x - here.x) * Math.sin(here.h), list = cars(s); let best = 1e18, line = wish, clear = 9;
    if (!list.length) { lane = null; return { line: wish, brake: false }; }
    for (const o of new Set([wish, -3.6, -2.7, -1.8, -0.9, 0, 0.9, 1.8, 2.7, 3.6])) {
      let hit = 9;
      for (let t = 0.1; t < 2.5 && hit === 9; t += 0.15) {
        const p = path.pos(prog + v * t), at = off + Math.sign(o - off) * Math.min(Math.abs(o - off), 3.5 * t), co = Math.cos(p.h), si = Math.sin(p.h);
        for (const c of list) {
          const cx = c.x + Math.cos(c.h) * c.speed * t - p.x, cz = c.z + Math.sin(c.h) * c.speed * t - p.z;
          if (Math.abs(cx * co + cz * si) < 3.8 && Math.abs(cz * co - cx * si - at) < 1.9) { hit = t; break; }
        }
      }
      const cost = (hit < 9 ? 20 + 10 * (2.5 - hit) : 0) + Math.abs(o - wish) * 0.5 + Math.abs(o - (lane ?? off)) * 0.4;
      if (cost < best) { best = cost; line = o; clear = hit; }
    }
    lane = line; return { line, brake: clear < 1.8 };
  }

  function decide(s) {
    if (R.idle) return { steer: 0, thr: 0, btn: 0 };
    if (R.circle && s.speed > 4) return { steer: 127, thr: 127, btn: BTN.SLIDE };
    if (R.mash) {
      if (n % 14 === 0) mash = { steer: Math.round((rnd() * 2 - 1) * 127), thr: rnd() < 0.8 ? 127 : -127, btn: [1, 2, 4, 8, 16].reduce((m, b) => m | (rnd() < 0.35 ? b : 0), 0) };
      if (rnd() > 0.5) return mash; // half the time it at least tries to follow the street
    }
    const v = s.speed, now = v > 1 ? Math.atan2(s.vz, s.vx) : s.h;
    const rate = n > 1 ? wrap(now - last) : 0, dir = now + clamp(rate * R.delay * 0.8, -0.6, 0.6); last = now; // people steer for where they will be, a little short
    const aim = path.pos(prog + 5 + v * 0.55);
    let g = -1; if (R.gates && gates) { g = gates.state.indexOf(0); if (g >= 0 && gates.s[g] - prog > 45) g = -1; }
    if (g >= 0) { // hold the gate's line until through it
      const c = path.pos(gates.s[g]), off = (gates.z[g] - c.z) * Math.cos(c.h) - (gates.x[g] - c.x) * Math.sin(c.h);
      if (gates.s[g] - prog < 5 + v * 0.55) { aim.x = gates.x[g] + Math.cos(c.h) * 3; aim.z = gates.z[g] + Math.sin(c.h) * 3; } else { aim.x -= Math.sin(aim.h) * off; aim.z += Math.cos(aim.h) * off; }
    }
    let see = null;
    if (cars && prog < path.length - 5) {
      let wish = side; if (g >= 0) { const c = path.pos(gates.s[g]); wish = (gates.z[g] - c.z) * Math.cos(c.h) - (gates.x[g] - c.x) * Math.sin(c.h); }
      see = pickLine(s, v, wish);
      if (see.line !== wish || (g < 0 && side)) { const q = path.pos(prog + 4 + v * 0.45); aim.x = q.x - Math.sin(q.h) * see.line; aim.z = q.z + Math.cos(q.h) * see.line; g = -1; }
    }
    const err = wrap(Math.atan2(aim.z - s.z, aim.x - s.x) - dir);
    const near = path.pos(prog + 2).h, turn = wrap(path.pos(prog + 6 + v * 0.9).h - near), soon = Math.abs(turn) > 0.6;
    let steer = clamp(err * 2.2, -1, 1), thr = 1, btn = 0;
    if (R.wiggle && !soon) {
      const side = Math.floor(n / 45) % 2 ? 1 : -1; if (n % 45 < 36 && Math.abs(err) < 0.7) return { steer: side * 100, thr: 127, btn: BTN.SLIDE };
    }
    if (R.slide) {
      if (!sliding && v > 5 && Math.abs(err) > (R.digital ? 0.4 : 0.3)) sliding = true;
      else if (sliding && (Math.abs(err) < 0.12 || v < 3)) sliding = false;
      if (g >= 0 && exit < 0 && v > 4 && gates.s[g] - prog < 3 + v * 0.3) { exit = gates.s[g] + 1.5; dir0 = -gates.side[g]; slid = 0; } // nose toward the far side, where the next gate is
      if (exit >= 0) {
        slid++; btn |= BTN.SLIDE; if (slid < 4 + R.delay / 4 && !sliding) steer = dir0 * 0.4;
        if ((prog > exit && slid > 28) || slid > 120) exit = -1;
      }
      if (sliding) btn |= BTN.SLIDE;
      if (soon && v > 13) thr = -0.6;
    } else if (soon && v > 6.5) thr = -1;
    if (see && see.brake) { thr = -1; exit = -1; btn &= ~BTN.SLIDE; }
    if (R.shake) { shake += (rnd() * 2 - 1) * 0.12; shake *= 0.97; steer = clamp(steer + clamp(shake, -R.shake, R.shake), -1, 1); }
    if (R.digital) steer = Math.abs(steer) < 0.25 ? 0 : Math.sign(steer);
    stuck = v < 0.5 ? stuck + 1 : 0;
    if (stuck > 240) { btn |= BTN.RESPAWN; stuck = 0; }
    return { steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn: R.mash ? btn | (mash.btn & 31) : btn };
  }
  return {
    get progress() { return prog; },
    get done() { return prog > path.length - 4; },
    next(s) {
      n++; prog = Math.max(prog, path.project(s.x, s.z, prog).s);
      queue.push(decide(s)); return queue.length > R.delay ? queue.shift() : { steer: 0, thr: 127, btn: 0 };
    },
  };
}

/** The same rider on the new skater (site/v3/game/skater/), who pushes with GRAB and not by leaning forward, as pushes() in ui/input.js does it for keys. pops: a flick up and a flip every few seconds, for tests that want him in the air. tuck: down low whenever he rolls, instead of standing up: the fastest way down. */
export function onNewSkater(rider, { pops = false, tuck = false } = {}) {
  let beat = 0, n = 0;
  return { get progress() { return rider.progress; }, get done() { return rider.done; }, next(s) {
    const i = { ...rider.next(s) }, k = pops ? n++ % 420 : 0;
    if (k > 380 && s.speed > 5 && !(i.btn & BTN.SLIDE)) return k < 400 ? { ...i, thr: 100, btn: BTN.JUMP } : { steer: 0, thr: k === 410 ? 0 : 110, btn: k === 410 ? BTN.TRICK : 0 };
    if (i.thr < 127 || i.btn & (BTN.SLIDE | BTN.RESPAWN) || (s.speed > 6 && beat % 60 === 0)) { beat = 0; return i; }
    if (beat++ % 60 < 18) { i.btn |= BTN.GRAB; i.thr = 76; } else i.thr = tuck && s.speed > 5 ? 110 : 0; return i;
  } };
}
