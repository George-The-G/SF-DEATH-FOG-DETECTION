/* A computer rider with one thumb. He looks down the road, knows how fast each corner can be taken his way (`style`), and when he comes in too
   fast he imagines a few strokes, picks the one that fits best, and plays it. In a slide he keeps imagining when to let go. Everything he does
   goes through the game's own thumb and body swipes: he can do nothing a player can't. */
import { createSim2 } from '../skater/sim2.js';
import { createThumb } from '../ui/thumb.js';
import { endWish, freshWish, readWish, sense } from '../skater/slide_sense.js';
import { WEIGHTS } from '../skater/slide_weights.js';
import { cornersOf, lookAt, smoothest } from './road_ahead.js';

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const G = 9.81, DT = 1 / 60, MS = 1000 / 60, X = 196, Y = 640, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (x) => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));

/** How he rides. Speeds in m/s, forces in g, places in m. spikes/rider/habits.mjs measures most of these from recordings. */
export const STYLE = {
  corner: 0.7,         // the most side force he takes a corner with, on the line he rides
  top: 18.5,           // never faster than this
  brake: 0.33,         // how hard he plans to slow down on the way to a corner
  room: 1.2,           // how far from the middle his line goes, to make the corners wider
  slow: 0.8,           // how much he minds being slower than he could be, against 1.6 for too fast
  bother: 0.8,         // how much better a slide has to look than rolling on
  into: 0.96,           // share of slides with the nose turned into the corner
  peak: [56, 14],      // deg, usual peak angle and its spread
  reach: [0.92, 0.1], swipeMs: [96, 25], height: [36, 50], held: [0.9, 0.25], creep: [-0.1, 0.2], // his strokes, as in thumb_strokes.mjs
  // the pre-carve: before the kick he swings the other way, then carves into the corner. How far out the thumb goes (1 is a full lean), and for how long, s
  swing: [0.75, 0.15], swingFor: [0.5, 0.2], carve: [0.7, 0.15], carveFor: [0.95, 0.2],
  kickAt: 0.55, minCarve: 12, // the side force (g) he wants before he kicks, and how much he minds having less
  swingAt: 0.5, minSwing: 12, // the same for the swing the other way
  hurry: 12,           // how much he minds a kick without a pre-carve, unless he comes out of another slide
  quit: 6,             // how much better rolling on has to look before he gives up a slide he is setting up
  rest: 0.9, restFor: 5, // how much he sits up while rolling (0 never), and how long he stays that way, s
  alarm: 8,            // how bad things have to look before the fast rider thinks from scratch
  lost: 4,             // m from the middle where a plan counts as off the road, as bad as a fall
  mix: 0,              // how much he goes on following the road while he sets a slide up (0.5 and 1 rode no better)
  look: 0.75, least: 1, // how far ahead he steers for, s, and how much too fast (m/s) he has to be before he thinks of sliding
  after: 0.6,          // how much he minds still being too fast where his look ahead ends
  ahead: 3.2, see: 4,  // s: how far he looks for a corner that is too fast, and how far he imagines a plan
  edge: 2.6, fear: 80, // m from the middle where he gets worried, and how much
};

/** Speed he wants at every metre: corners by `corner`, slowing down before them by `brake`. */
export function wanted(curve, style) {
  const v = curve.map((q) => { const c = Math.abs(q); return Math.min(style.top, Math.sqrt(style.corner * G / Math.max(c, 1e-4))); });
  for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * style.brake * G));
  return v;
}

const known = new WeakMap(); // the way down a road is worked out once
function plansOf(course, style) {
  const key = [style.room, style.middle, style.corner, style.top, style.brake].join(), had = known.get(course); if (had?.key === key) return had;
  const road = lookAt(course), way = smoothest(road, style.room, style.middle || 0), o = { key, road, corners: cornersOf(road), line: way.lat, vRef: wanted(way.curve, style) }; known.set(course, o); return o;
}

export function createRider(course, { style = STYLE, seed = 1, sim: opts = {}, env = { windX: 0, windZ: 0, rhoAir: 1.17, airC: 18 }, imagine = 28, instinct = null, checks = 0, tell = null } = {}) {
  const { road, corners, line, vRef } = plansOf(course, style), rand = rng(seed), gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  const make = () => createSim2(course, opts), sim = make(), mind = make(), buf = sim.save(), row = (s) => clamp(Math.round(s), 0, road.length - 1);
  const newThumb = () => { const th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); th.size(393, 760, 560, 1); return th; };
  const me = { sim, thumb: newThumb(), wish: freshWish(), k: 0, x: X, y: Y, plan: null, s: 0, lat: 0, trail: [], fell: 0, lost: 0, force: 0, slid: -999 };
  me.thumb.down(1, X, Y, 0);
  let nextThought = 0, nextCare = 0, whim = seed, far = 1; // whim and far (how far ahead he steers for): what differs when he tries a corner again

  /* how far he sits up while rolling, 0 a full tuck to 1 upright: some seconds this, some seconds that, more when slow. Fitted to what holds a
     recorded rider back while he rolls. The same at the same moment of a ride, so that he can imagine it too */
  function sitUp(t, speed) {
    if (!style.rest) return 0;
    const n = Math.floor(t / style.restFor), mood = (i) => { const h = Math.sin(i * 12.9898 + whim * 78.233) * 43758.5453; return h - Math.floor(h); }, u = mood(n) + (mood(n + 1) - mood(n)) * ease((t - n * style.restFor) / 1.2 - style.restFor / 1.2 + 1);
    const fast = clamp((speed - 12.5) / 2.5, 0, 1); return style.rest * clamp(1.5 * u * (1 - fast) + 1.2 * (u - 0.3) * fast, 0, 1);
  }
  /* where the thumb goes this tick: his plain riding, or the stroke he is in. Out of a stroke it goes to the middle until the wheels grip:
     steering on would hold the slide */
  function aim(c) {
    const b = c.sim.s, p = c.plan, t = c.k * DT, look = clamp(b.speed * style.look * far, 5, 14), i = row(c.s + look), q = road[i], to = line[i], tx = q.x - Math.sin(q.h) * to - b.x, tz = q.z + Math.cos(q.h) * to - b.z;
    const going = Math.atan2(b.vz, b.vx), err = wrap(Math.atan2(tz, tx) - going), d = Math.hypot(tx, tz), g = 2 * b.speed ** 2 * Math.sin(err) / Math.max(4, d) / G;
    const a = c.wish.side || Math.abs(b.slide) > 0.2 ? 0 : clamp(g / 1.05 - 0.06 * (b.r || 0), -0.9, 0.9), m = Math.abs(a) < 0.02 ? 0 : Math.sign(a) * (0.07 + 0.93 * Math.abs(a) ** (1 / 1.35)) * 100;
    const over = b.speed - vRef[row(c.s + b.speed * 0.4)], low = over > 1 ? -clamp((over - 1) * 25, 0, 50) : Math.min(over > -0.8 ? 20 : 68, 68 - 118 * sitUp(t, b.speed)); // tall when too fast, otherwise as deep in the tuck as he feels like
    const mid = c.thumb.view.deck ? c.thumb.view.deck.ox : X; // a slide can move the middle of the ball, and the player sees where it is
    let x = mid + m, y = Y - low;
    if (p) {
      const u = t - p.t0, go = ease((u - p.lead) / (p.ms / 1000)), end = ease((u - p.lead - p.held) / 0.15), start = X + p.side * 100 * p.setUp, out = clamp(start + p.side * 100 * (p.reach + p.creep * clamp(u - p.lead, 0, 1)), 8, 385);
      const wide = X - p.side * 100 * p.swing; // the swing the other way, the carve, then the kick out of it
      x = p.x0 + (wide - p.x0) * ease(u / 0.3); x += (start - x) * ease((u - (p.lead - p.carveFor)) / 0.35); x = clamp(x + style.mix * m * ease(u / 0.3), X - 115, X + 115); x += (out - x) * go; x += (mid + m - x) * end;
      const h = Y + p.height; y = p.y0 + (h - p.y0) * ease(u / Math.max(0.12, p.lead)); y += (Y - low - y) * end;
      if (u > p.lead + p.held + 0.15) c.plan = null;
      return [x, y];
    }
    return [c.x + clamp(x - c.x, -5, 5), c.y + clamp(y - c.y, -9, 9)]; // slowly enough never to be a swipe
  }
  function tick(c) {
    const [x, y] = aim(c); c.k++; const now = c.k * MS, b = c.sim.s;
    c.x = x; c.y = y; c.trail.push([now, x, y, Math.abs(b.slide) > 0.22]); if (c.trail.length > 420) c.trail.shift();
    c.thumb.feel(false, Math.abs(b.slide) > 0.22); c.thumb.move(1, x, y, now); c.thumb.read(now);
    const intent = c.thumb.intent(now, b.speed); readWish(c.wish, intent, b.speed); if (!c.plan && Math.abs(x - (c.thumb.view.deck ? c.thumb.view.deck.ox : X)) < 20) endWish(c.wish);
    if (b.speed < 5 && Math.abs(b.slide) < 0.3) intent.push = 0.8;
    c.sim.stepIntent(sense(intent, c.wish, c.sim.bio.s, b, WEIGHTS), env);
    const r = c.sim.bio.s, at = near(c, b); c.s = at.s; c.lat = at.lat;
    c.lost = b.speed > 2.8 && Math.max(Math.abs(r.tipLat), Math.abs(r.tipLon)) > 1 ? c.lost + 1 : 0; if (c.lost > 12) c.fell++;
    return c;
  }
  /* place along the road from the metre before, so a hairpin's other leg is never taken for this one */
  function near(c, b) {
    let best = 1e9, at = row(c.s); for (let i = row(c.s - 4); i <= row(c.s + 8); i++) { const d = (road[i].x - b.x) ** 2 + (road[i].z - b.z) ** 2; if (d < best) { best = d; at = i; } }
    const q = road[at], dx = b.x - q.x, dz = b.z - q.z; return { s: clamp(at + dx * Math.cos(q.h) + dz * Math.sin(q.h), 0, road.length - 1), lat: -dx * Math.sin(q.h) + dz * Math.cos(q.h) };
  }
  /* a thumb that has done all this */
  function retrace(tr) {
    const th = newThumb(); th.down(1, tr[0] ? tr[0][1] : X, Y, tr[0] ? tr[0][0] - MS : 0); th.cancel(); th.down(1, X, Y, (tr[0] ? tr[0][0] : MS) - MS);
    for (const [t, x, y, loose] of tr) { th.feel(false, loose); th.move(1, x, y, t); th.read(t); }
    return th;
  }
  /* how good the next seconds would be with this plan; lower is better */
  function think(plan, seconds, beat = Infinity) { // beat: give up once it can't be better than this
    mind.load(sim.save(buf)); const th = retrace(me.trail);
    const c = { sim: mind, thumb: th, wish: { ...me.wish }, k: me.k, x: me.x, y: me.y, plan: plan && { ...plan }, s: me.s, lat: me.lat, trail: [], fell: 0, lost: 0 };
    let cost = 0, peak = 0, was = me.force, force = null, away = 0; const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      const dir = Math.atan2(mind.s.vz, mind.s.vx); tick(c); was += 0.15 * (wrap(Math.atan2(mind.s.vz, mind.s.vx) - dir) * 60 * mind.s.speed / G - was); // side force, + to the right
      if (plan && force === null) { away = Math.max(away, -was * plan.side); if (-mind.s.slide * plan.side > 0.2) cost += 30; } // the swing itself must not break him loose
      if (plan && force === null && c.k * DT - plan.t0 >= plan.lead) force = was * plan.side;
      const b = mind.s, v = b.speed - vRef[row(c.s)], off = Math.abs(c.lat - line[row(c.s)]); peak = Math.max(peak, Math.abs(b.slide) * 57.3);
      cost += (v > 0 ? 1.6 : style.slow) * v * v + 0.25 * off * off + (Math.abs(c.lat) > style.edge ? style.fear * (Math.abs(c.lat) - style.edge) : 0);
      if (c.fell || Math.abs(c.lat) > style.lost) { cost += 60 * (n - i); c.fell ||= 1; break; }
      if (cost > beat * n) return { cost: Infinity, peak, v: 0 };
    }
    cost /= n; if (!c.fell) cost += style.after * Math.max(0, mind.s.speed - vRef[row(c.s)]) ** 2; // still too fast at the end of what he imagines
    if (plan) cost += 0.6 * ((peak - style.peak[0]) / style.peak[1]) ** 2; if (Math.abs(mind.s.slide) > 0.3) cost += 3;
    if (plan && force !== null) cost += style.minCarve * Math.max(0, style.kickAt - force); // no kick out of nothing
    if (plan?.quick) cost += me.k - me.slid < 150 ? 1 : style.hurry; else if (plan) cost += style.minSwing * Math.max(0, style.swingAt - Math.max(away, plan.away || 0)); // nor without the pre-carve
    return { cost, peak, v: mind.s.speed, away };
  }
  const draw = ([m, d], lo, hi) => clamp(m + d * gauss(), lo, hi);
  const stroke = (side, lead) => ({ side, t0: me.k * DT, x0: me.x, y0: me.y, lead, reach: draw(style.reach, 0.55, 1.1), ms: draw(style.swipeMs, 60, 190), height: draw(style.height, -70, 100), held: draw(style.held, 0.25, 1.9), swing: draw(style.swing, 0.2, 1), setUp: draw(style.carve, 0.3, 1), swingFor: draw(style.swingFor, 0.3, 1), carveFor: draw(style.carveFor, 0.45, 1.2), creep: draw(style.creep, -0.4, 0.3) });
  /* a stroke out of nothing, his usual kind: for the corner he is in without a set-up, or for the next one with one */
  function invent(here, next, early) {
    const quick = !!here && rand() < 0.5, c = quick ? here : next, p = stroke((c ? c.side : 1) * (rand() < style.into ? 1 : -1), quick ? 0.15 + 0.55 * rand() : early + 0.75 * rand());
    if (quick) Object.assign(p, { quick, swing: -p.setUp }); else p.lead = Math.max(p.lead, p.carveFor + p.swingFor); return p;
  }
  const stats = { thoughts: 0, slides: [] };

  /* the instinct with a quick look at what would come of it: `checks` strokes near the one it suggests, against rolling on */
  function glance() {
    const b = sim.s, t = me.k * DT, p = me.plan; if (t < nextThought) return;
    if (p) {
      const u = t - p.t0 - p.lead; if (u > p.held) return; let best = { cost: Infinity }; const see = u < -0.1 ? 2.8 : 1.6, tries = [p];
      if (u < -0.1) { nextThought = t + 0.25; tries.push({ ...p, lead: t - p.t0 + 0.08 }, null); } else { if (u < 0.2) return; nextThought = t + 0.15; const h = clamp(u + instinct.hold(view(p.side), u), u, 2); tries.push({ ...p, held: u + 0.02 }, { ...p, held: h }); if (p.held < 1.9) tries.push({ ...p, held: p.held + 0.25 }); }
      for (const q of tries) { const r = think(q, see, best.cost - (q ? 0 : style.quit)); stats.thoughts++; if (r.cost < best.cost - (q ? 0 : style.quit)) best = { ...r, q }; }
      if (best.q) me.plan = best.q; else if (best.q === null) { me.plan = null; stats.slides.pop(); } return;
    }
    if (b.speed < 8 || Math.abs(b.slide) > 0.25) return; nextThought = t + 0.1; if (tooFast() < style.least) return;
    const side = sideAhead(), q = instinct.start(view(side), -1); if (!q && t < nextCare) return; nextThought = t + 0.2; nextCare = t + 0.3;
    const S = style.see, plain = think(null, S), one = q && { ...q, side: q.side * side, t0: t, x0: me.x, y0: me.y }; let best = { cost: plain.cost - style.bother }; stats.thoughts++;
    for (let i = 0; q && i < checks; i++) {
      const z = i ? 1 : 0, o = best.p || one, c = { ...o, lead: Math.max(0.12, o.lead + 0.12 * z * gauss()), held: clamp(o.held + 0.2 * z * gauss(), 0.25, 1.9), reach: clamp(o.reach + 0.07 * z * gauss(), 0.55, 1.1), setUp: clamp(o.setUp + 0.12 * z * gauss(), 0.2, 1.1), swing: clamp(o.swing + 0.15 * z * gauss(), -1, 1) };
      if (!c.quick) c.lead = Math.max(c.lead, c.carveFor + c.swingFor); const r = think(c, S, best.cost); stats.thoughts++; if (r.cost < best.cost) best = { ...r, p: c };
    }
    if (best.cost > style.alarm) { // his instinct has no good answer: think of strokes from scratch
      const near = corners.find((c) => c.s1 > me.s + 3 && c.s0 < me.s + 5), next = corners.find((c) => c.s1 > me.s + b.speed * 1.2);
      for (let i = 0; i < 12; i++) { const c = invent(near, next, 1.2), k = think(c, S, best.cost); stats.thoughts++; if (k.cost < best.cost) best = { ...k, p: c }; }
    }
    if (best.p) { me.plan = best.p; stats.slides.push({ s: me.s, v: b.speed * 3.6, side: best.p.side, plan: best.p }); }
  }
  /* without thinking: what he learned to do from watching himself think (instinct.mjs) */
  function react() {
    const b = sim.s, t = me.k * DT, p = me.plan; if (t < nextThought) return;
    if (p) { const u = t - p.t0 - p.lead; if (u < 0.2 || u > p.held) return; nextThought = t + 0.1; p.held = Math.min(2, u + instinct.hold(view(p.side), u)); return; }
    if (b.speed < 8 || Math.abs(b.slide) > 0.25) return; nextThought = t + 0.05; const over = tooFast(); if (over < 1) return;
    const side = sideAhead(), q = instinct.start(view(side)); if (!q) return;
    me.plan = { ...q, side: q.side * side, t0: t, x0: me.x, y0: me.y }; stats.slides.push({ s: me.s, v: b.speed * 3.6, side: me.plan.side, plan: me.plan });
  }
  const tooFast = () => { let over = 0; for (let d = 0; d < sim.s.speed * style.ahead; d += 2) over = Math.max(over, sim.s.speed - vRef[row(me.s + d)]); return over; };
  /* the corner he has to slow down for: the hardest braking it asks for, from here to 3.2 s and at least 25 m ahead */
  function ahead() {
    const v = sim.s.speed, end = me.s + Math.max(25, v * style.ahead); let best = null, most = -1e9;
    for (const c of corners) { if (c.s1 < me.s + 3 || c.s0 > end) continue; const d = Math.max(2, c.apex - me.s), a = (v * v - vRef[c.apex] ** 2) / 2 / d; if (a > most) { most = a; best = c; } }
    return best && { c: best, most };
  }
  const sideAhead = () => ahead()?.c.side || 1;
  /* what he goes by, mirrored so that `side` is always to the right */
  function view(side) {
    const b = sim.s, y = sim.bio.s, n = ahead(), c = n?.c, f = [b.speed / 10 - 1.4, me.lat * side / 2, me.force * side, y.thetaLat * side * 2, b.slide * side, Math.min(5, (me.k - me.slid) * DT) / 2.5 - 1, y.hCom * 3 - 2, (me.x - X) * side / 100,
      c ? clamp((c.s0 - me.s) / 40, -1, 2) : 2, c ? clamp((c.apex - me.s) / 40, -1, 2) : 2, c ? c.curve * 15 : 0, c ? c.turn : 0, c ? c.side * side : 0, c ? clamp((b.speed - vRef[c.apex]) / 4, -2, 2) : -2, c ? clamp(n.most / 4, -1, 2) : -1, c ? clamp((c.apex - me.s) / Math.max(4, b.speed) / 1.5 - 1, -1, 2) : 2];
    for (const d of [4, 9, 15, 22, 30, 39, 49, 60]) { const i = row(me.s + d); f.push(clamp((b.speed - vRef[i]) / 4, -2, 2), road[i].curve * side * 15); }
    for (const d of [0, 12, 28, 45]) f.push((line[row(me.s + d)]) * side / 2);
    return f;
  }

  function decide() {
    const b = sim.s, t = me.k * DT; if (t < nextThought) return;
    if (me.plan) { // in a slide: hold on longer, or let go sooner?
      const p = me.plan, u = t - p.t0 - p.lead;
      if (u < -0.1) { // still setting it up: a little sooner, later, harder or shorter?
        nextThought = t + 0.12; let best = { cost: Infinity };
        for (const d of [{}, { lead: -0.1 }, { lead: 0.1 }, { setUp: -0.15 }, { setUp: 0.15 }, { reach: -0.06 }, { reach: 0.06 }, { held: -0.2 }, { held: 0.2 }]) { const q = { ...p }; for (const k in d) q[k] += d[k]; if (q.setUp > 1.1 || q.held < 0.25 || t - p.t0 - q.lead > -0.05) continue; const r = think(q, 3.4, best.cost); stats.thoughts++; if (r.cost < best.cost) best = { ...r, q }; }
        const now = { ...p, lead: t - p.t0 + 0.08 }, r = think(now, 3.4, best.cost); stats.thoughts++; if (r.cost < best.cost) best = { ...r, q: now }; // or kick at once
        const plain = think(null, 3.4, best.cost - style.quit); if (plain.cost < best.cost - style.quit) { me.plan = null; stats.slides.pop(); stats.dropped = (stats.dropped || 0) + 1; return; } // or give it up
        if (best.q) me.plan = best.q; return;
      }
      if (u < 0.2 || u > p.held) return; nextThought = t + 0.12; let best = { cost: Infinity };
      for (const held of [u + 0.02, p.held - 0.2, p.held - 0.08, p.held, p.held + 0.1, p.held + 0.3]) { if (held < u) continue; const q = { ...p, held: Math.min(held, 2) }, r = think(q, 2.2, best.cost); stats.thoughts++; if (r.cost < best.cost) best = { ...r, q }; }
      if (best.q) { me.plan = best.q; tell?.('hold', view(p.side), [u, best.q.held - u]); } return;
    }
    if (b.speed < 8 || Math.abs(b.slide) > 0.25) return;
    const over = tooFast();
    nextThought = t + 0.15; if (over < 1) return;
    const S = style.see, early = 1.2, next = corners.find((c) => c.s1 > me.s + b.speed * early), plain = think(null, S); let best = { cost: plain.cost - style.bother }; stats.thoughts++;
    const here = corners.find((c) => c.s1 > me.s + 3 && c.s0 < me.s + 5); // already in a corner, carving: the kick needs no set-up of its own
    for (let i = 0; i < imagine; i++) {
      let p; if (!(best.p && i > imagine * 0.6)) p = invent(here, next, early); else { const o = best.p, [lo, hi] = o.quick ? [0.15, 0.7] : [early, early + 0.75]; p = { ...o, held: clamp(o.held + 0.15 * gauss(), 0.25, 1.9), swing: clamp(o.swing + 0.12 * gauss(), -1, 1), reach: clamp(o.reach + 0.06 * gauss(), 0.55, 1.1), lead: clamp(o.lead + 0.08 * gauss(), lo, hi), height: o.height + 20 * gauss() }; }
      if (!p.quick) p.lead = Math.max(p.lead, p.carveFor + p.swingFor); const r = think(p, S, best.cost); stats.thoughts++; if (r.cost < best.cost) best = { ...r, p };
    }
    if (best.p && best.p.lead < (best.p.quick ? 0.4 : best.p.carveFor + best.p.swingFor + 0.2)) { me.plan = best.p; stats.slides.push({ s: me.s, v: b.speed * 3.6, side: best.p.side, plan: best.p }); }
    if (tell) tell('start', view(sideAhead()), me.plan ? { ...me.plan, side: me.plan.side * sideAhead() } : null);
  }
  return {
    sim, me, road, corners, vRef, line, stats,
    start(s, speed) { const i = row(s), q = road[i]; sim.place(q.x - Math.sin(q.h) * line[i], q.z + Math.cos(q.h) * line[i], q.h, speed, 0.72); me.s = s; me.lat = line[i]; },
    /** Where he is now, and going back there, to ride on differently the `again`th time. */
    save() { return { body: sim.save(), me: { ...me, wish: { ...me.wish }, plan: me.plan && { ...me.plan }, trail: [...me.trail] }, nextThought, nextCare, slides: stats.slides.length }; },
    load(o, again = 0) { whim = seed + again * 0.37; far = 1 + 0.12 * Math.sin(again * 2.4); sim.load(o.body); Object.assign(me, o.me, { sim, wish: { ...o.me.wish }, plan: o.me.plan && { ...o.me.plan }, trail: [...o.me.trail], thumb: retrace(o.me.trail) }); nextThought = o.nextThought; nextCare = o.nextCare; stats.slides.length = o.slides; },
    step() {
      if (instinct && checks) glance(); else if (instinct) react(); else decide();
      const dir = Math.atan2(sim.s.vz, sim.s.vx); tick(me); if (Math.abs(sim.s.slide) > 0.25) me.slid = me.k; me.force += 0.15 * (wrap(Math.atan2(sim.s.vz, sim.s.vx) - dir) * 60 * sim.s.speed / G - me.force);
      if (me.plan) { const p = me.plan; p.away = Math.max(p.away || 0, -me.force * p.side); stats.slides.at(-1).plan = p; } return me;
    },
  };
}
