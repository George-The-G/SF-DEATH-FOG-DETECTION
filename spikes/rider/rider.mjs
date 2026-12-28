/* A computer rider with one thumb. He looks down the road, knows how fast each corner can be taken his way (`style`), and when he comes in too
   fast he imagines a few strokes, picks the one that fits best, and plays it. In a slide he keeps imagining when to let go. Everything he does
   goes through the game's own thumb and body swipes: he can do nothing a player can't. */
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { endWish, freshWish, readWish, sense } from '../../site/v3/game/skater/slide_sense.js';
import { WEIGHTS } from '../../site/v3/game/skater/slide_weights_body.js';
import { rng } from '../controller/practice.mjs';
import { cornersOf, lookAt } from './road_ahead.mjs';

const G = 9.81, DT = 1 / 60, MS = 1000 / 60, X = 196, Y = 640, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));

/** How he rides. Speeds in m/s, forces in g, places in m. habits.mjs measures most of these from recordings. */
export const STYLE = {
  corner: 0.95,        // the most v2/R he takes a corner's tightest point with
  top: 18.5,           // never faster than this
  brake: 0.45,         // how hard he plans to slow down on the way to a corner
  inside: 0.8, outside: 1.5, after: 0.3, // his line: that far outside before a corner, that far inside at the apex and after it
  into: 0.96,           // share of slides with the nose turned into the corner
  peak: [56, 14],      // deg, usual peak angle and its spread
  reach: [0.92, 0.1], swipeMs: [96, 25], height: [36, 50], held: [0.9, 0.25], setUp: [-0.04, 0.25], creep: [-0.1, 0.2], // his strokes, as in thumb_strokes.mjs
};

/** Speed he wants at every metre: corners by `corner`, slowing down before them by `brake`. */
export function wanted(road, style) {
  const v = road.map((_, i) => { let c = 0; for (let k = -4; k <= 4; k++) c = Math.max(c, Math.abs(road[clamp(i + k, 0, road.length - 1)].curve)); return Math.min(style.top, Math.sqrt(style.corner * G / Math.max(c, 1e-4))); });
  for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * style.brake * G));
  return v;
}

/** Sideways place at every metre (+ right), from outside to inside to outside through each corner. */
export function lineOf(road, corners, style, middle = 0) {
  const sum = new Float64Array(road.length), w = new Float64Array(road.length);
  for (const c of corners) {
    const put = (s, lat, wide) => { for (let i = Math.max(0, Math.round(s - 2 * wide)); i <= Math.min(road.length - 1, s + 2 * wide); i++) { const k = Math.exp(-0.5 * ((i - s) / wide) ** 2); sum[i] += k * lat; w[i] += k; } };
    put(c.apex, c.side * style.inside, Math.max(6, (c.s1 - c.s0) / 3)); put(c.s0 - 14, -c.side * style.outside, 8); put(c.s1 + 14, c.side * style.after, 8);
  }
  return sum.map((a, i) => middle + a / (w[i] + 0.35));
}

export function createRider(course, { style = STYLE, seed = 1, sim: opts = {}, env = { windX: 0, windZ: 0, rhoAir: 1.17, airC: 18 }, imagine = 20 } = {}) {
  const road = lookAt(course), corners = cornersOf(road), vRef = wanted(road, style), line = lineOf(road, corners, style, style.middle || 0), rand = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const make = () => createSim2(course, opts), sim = make(), mind = make(), buf = sim.save(), row = (s) => clamp(Math.round(s), 0, road.length - 1);
  const newThumb = () => { const th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); th.size(393, 760, 560, 1); return th; };
  const me = { sim, thumb: newThumb(), wish: freshWish(), k: 0, x: X, y: Y, plan: null, s: 0, lat: 0, trail: [], fell: 0, lost: 0 };
  me.thumb.down(1, X, Y, 0);
  let nextThought = 0;

  /* where the thumb goes this tick: his plain riding, or the stroke he is in */
  function aim(c) {
    const b = c.sim.s, p = c.plan, t = c.k * DT, look = clamp(b.speed * 0.75, 5, 14), i = row(c.s + look), q = road[i], to = line[i], tx = q.x - Math.sin(q.h) * to - b.x, tz = q.z + Math.cos(q.h) * to - b.z;
    const way = Math.atan2(b.vz, b.vx), err = wrap(Math.atan2(tz, tx) - way), d = Math.hypot(tx, tz), g = 2 * b.speed ** 2 * Math.sin(err) / Math.max(4, d) / G;
    const a = clamp(g / 1.05 - 0.06 * (b.r || 0), -0.9, 0.9), m = Math.abs(a) < 0.02 ? 0 : Math.sign(a) * (0.07 + 0.93 * Math.abs(a) ** (1 / 1.35)) * 100;
    const over = b.speed - vRef[row(c.s + b.speed * 0.4)], low = over > 1 ? -clamp((over - 1) * 25, 0, 50) : over > -0.8 ? 20 : 68; // tall when too fast, a full tuck when not
    let x = X + m, y = Y - low;
    if (p) {
      const u = t - p.t0, go = ease((u - p.lead) / (p.ms / 1000)), end = ease((u - p.lead - p.held) / 0.15), out = X + p.side * 100 * (p.reach + p.creep * clamp(u - p.lead, 0, 1)), start = X + p.side * 100 * p.setUp;
      x = p.x0 + (start - p.x0) * ease(u / Math.max(0.12, p.lead)); x += (out - x) * go; x += (X + m - x) * end;
      const h = Y + p.height; y = p.y0 + (h - p.y0) * ease(u / Math.max(0.12, p.lead)); y += (Y - low - y) * end;
      if (u > p.lead + p.held + 0.15) c.plan = null;
      return [x, y];
    }
    return [c.x + clamp(x - c.x, -5, 5), c.y + clamp(y - c.y, -9, 9)]; // slowly enough never to be a swipe
  }
  function tick(c) {
    const [x, y] = aim(c); c.k++; const now = c.k * MS, b = c.sim.s;
    c.x = x; c.y = y; c.trail.push([now, x, y]); if (c.trail.length > 70) c.trail.shift();
    c.thumb.feel(false, Math.abs(b.slide) > 0.22); c.thumb.move(1, x, y, now); c.thumb.read(now);
    const intent = c.thumb.intent(now, b.speed); readWish(c.wish, intent, b.speed); if (!c.plan && Math.abs(x - X) < 20) endWish(c.wish);
    if (b.speed < 5 && c === me) intent.push = 0.8;
    c.sim.stepIntent(sense(intent, c.wish, c.sim.bio.s, b, WEIGHTS, 'body'), env);
    const r = c.sim.bio.s, at = near(c, b); c.s = at.s; c.lat = at.lat;
    c.lost = b.speed > 2.8 && Math.max(Math.abs(r.tipLat), Math.abs(r.tipLon)) > 1 ? c.lost + 1 : 0; if (c.lost > 12) c.fell++;
    return c;
  }
  /* place along the road from the metre before, so a hairpin's other leg is never taken for this one */
  function near(c, b) {
    let best = 1e9, at = row(c.s); for (let i = row(c.s - 4); i <= row(c.s + 8); i++) { const d = (road[i].x - b.x) ** 2 + (road[i].z - b.z) ** 2; if (d < best) { best = d; at = i; } }
    const q = road[at], dx = b.x - q.x, dz = b.z - q.z; return { s: clamp(at + dx * Math.cos(q.h) + dz * Math.sin(q.h), 0, road.length - 1), lat: -dx * Math.sin(q.h) + dz * Math.cos(q.h) };
  }
  /* how good the next seconds would be with this plan; lower is better */
  function think(plan, seconds) {
    mind.load(sim.save(buf)); const th = newThumb(), tr = me.trail; th.down(1, tr[0] ? tr[0][1] : X, Y, tr[0] ? tr[0][0] - MS : 0); th.cancel(); th.down(1, X, Y, (tr[0] ? tr[0][0] : MS) - MS);
    for (const [t, x, y] of tr) { th.feel(false, false); th.move(1, x, y, t); th.read(t); }
    const c = { sim: mind, thumb: th, wish: { ...me.wish }, k: me.k, x: me.x, y: me.y, plan: plan && { ...plan }, s: me.s, lat: me.lat, trail: [], fell: 0, lost: 0 };
    let cost = 0, peak = 0; const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      tick(c); const b = mind.s, v = b.speed - vRef[row(c.s)], off = Math.abs(c.lat - line[row(c.s)]); peak = Math.max(peak, Math.abs(b.slide) * 57.3);
      cost += (v > 0 ? 1.6 * v * v : 0.12 * v * v) + 0.25 * off * off + (Math.abs(c.lat) > 2.8 ? 8 * (Math.abs(c.lat) - 2.8) : 0);
      if (c.fell) { cost += 60 * (n - i); break; }
    }
    cost /= n; if (plan) cost += 0.6 * ((peak - style.peak[0]) / style.peak[1]) ** 2; if (Math.abs(mind.s.slide) > 0.3) cost += 3;
    return { cost, peak, v: mind.s.speed };
  }
  const draw = ([m, d], lo, hi) => clamp(m + d * gauss(), lo, hi);
  const stroke = (side, lead) => ({ side, t0: me.k * DT, x0: me.x, y0: me.y, lead, reach: draw(style.reach, 0.55, 1.1), ms: draw(style.swipeMs, 60, 190), height: draw(style.height, -70, 100), held: draw(style.held, 0.25, 1.9), setUp: draw(style.setUp, -0.6, 0.3), creep: draw(style.creep, -0.4, 0.3) });
  const stats = { thoughts: 0, slides: [] };

  function decide() {
    const b = sim.s, t = me.k * DT; if (t < nextThought) return;
    if (me.plan) { // in a slide: hold on longer, or let go sooner?
      const p = me.plan, u = t - p.t0 - p.lead; if (u < 0.2 || u > p.held) return; nextThought = t + 0.12; let best = { cost: Infinity };
      for (const held of [u + 0.02, p.held - 0.2, p.held - 0.08, p.held, p.held + 0.1, p.held + 0.3]) { if (held < u) continue; const q = { ...p, held: Math.min(held, 2) }, r = think(q, 2.2); stats.thoughts++; if (r.cost < best.cost) best = { ...r, q }; }
      if (best.q) me.plan = best.q; return;
    }
    if (b.speed < 8 || Math.abs(b.slide) > 0.25) return;
    let over = 0; for (let d = 0; d < b.speed * 1.6; d += 2) over = Math.max(over, b.speed - vRef[row(me.s + d)]);
    nextThought = t + 0.12; if (over < 1) return;
    const next = corners.find((c) => c.s1 > me.s + 3), S = 3.2, plain = think(null, S); let best = { cost: plain.cost - 0.4 }; stats.thoughts++;
    for (let i = 0; i < imagine; i++) {
      const side = (next ? next.side : 1) * (rand() < style.into ? 1 : -1), r0 = best.p && i > imagine * 0.6 ? { ...best.p, held: clamp(best.p.held + 0.15 * gauss(), 0.25, 1.9), reach: clamp(best.p.reach + 0.06 * gauss(), 0.55, 1.1), lead: clamp(best.p.lead + 0.08 * gauss(), 0.15, 0.9), height: best.p.height + 20 * gauss() } : stroke(side, 0.15 + 0.75 * rand());
      const r = think(r0, S); stats.thoughts++; if (r.cost < best.cost) best = { ...r, p: r0 };
    }
    if (best.p && best.p.lead < 0.4) { me.plan = best.p; stats.slides.push({ s: me.s, v: b.speed * 3.6, side: best.p.side }); }
  }
  return {
    sim, me, road, corners, vRef, line, stats,
    start(s, speed) { const i = row(s), q = road[i]; sim.place(q.x - Math.sin(q.h) * line[i], q.z + Math.cos(q.h) * line[i], q.h, speed, 0.72); me.s = s; me.lat = line[i]; },
    step() { decide(); return tick(me); },
  };
}
