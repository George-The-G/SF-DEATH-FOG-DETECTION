/* The practice ground: one slide, or up to four linked side to side, asked for by a made-up thumb, ridden in sim2, and scored.
   Same seed, same ride. */
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { ZERO_INTENT } from '../../site/v3/game/skater/biomech.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { createWish, createPolicy } from './policy.mjs';

const DEG = 180 / Math.PI, BOARDS = [PRESETS.ryan_zm1, PRESETS.freeride, PRESETS.ryan_zm1, PRESETS.adrien_ap1, PRESETS.cruiser];
const sims = BOARDS.map((hardware) => { const road = { g: 0.08, y(x) { return -this.g * x; }, slope() { return -this.g; } }; return { road, sim: createSim2(road, { hardware }) }; });
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** One made-up thumb: set up the other way, swipe, hold, let go. `linked`: how many more swipes from side to side before he lets go. */
export function makeSlide(seed) {
  const r = rng(seed * 7919 + 13), pick = (a, b) => a + (b - a) * r();
  const q = { board: Math.floor(r() * 5), v: pick(8, 19), grade: pick(0.03, 0.12), side: r() < 0.5 ? 1 : -1, lean: pick(0.35, 1), height: pick(0.05, 0.9), late: pick(0.05, 0.9), swipe: pick(3, 12), hold: pick(20, 150), setUp: pick(0, 0.4), skill: pick(0.4, 1), kick: pick(0.45, 1), away: pick(3, 12), switched: r() < 0.25 };
  // each entry: ticks of the swipe over, ticks held, how far he leans, how hard he swipes
  q.linked = r() < 0.5 ? [] : Array.from({ length: 1 + Math.floor(r() * 3) }, () => [pick(4, 12), pick(18, 90), pick(0.45, 1), pick(0.45, 1)]);
  if (q.linked.length) q.v = pick(9, 21);
  if (r() < 0.25) q.height = pick(0.04, 0.15); // from a deep tuck
  return q;
}
const mix = (a, b, k) => a + (b - a) * (k < 0 ? 0 : k > 1 ? 1 : k);

/** Rides it. weights null = today's reflexes. Returns the cost to bring down and what happened. */
export function ride(q, weights, see, bal = 3) {
  const { road, sim } = sims[q.board], act = typeof weights === 'function' ? weights() : weights ? createPolicy(weights) : null, wish = createWish();
  road.g = q.grade; sim.bio.cfg.skill = q.skill; sim.place(0, 0, 0, q.v); if (q.switched) { sim.s.psi = Math.PI; sim.s.fakie = true; }
  const T0 = 18, T1 = T0 + Math.round(q.swipe), slides = [{ from: T0, held: T1, to: T1 + Math.round(q.hold), side: q.side, lean: q.lean, kick: q.kick }];
  for (const [swipe, hold, lean, kick] of q.linked || []) { const p = slides[slides.length - 1], held = p.to + Math.round(swipe); slides.push({ from: p.to, held, to: held + Math.round(hold), side: -p.side, lean, kick }); }
  const T2 = slides[slides.length - 1].to, END = T2 + 100;
  let cost = 0, peak = 0, good = 0, asked = 0, back = END - T2, prev = null, tip = 0, light = 0, slid = 0, watts = 0, n = 0;
  for (let t = 0; t < END; t++) {
    if (n + 1 < slides.length && t >= slides[n + 1].from) n++;
    const now = slides[n], was = n ? -slides[n - 1].lean : -q.setUp; let L = 0, k = 0; // L: lean towards the side of this slide
    if (t < T0) L = -q.setUp * Math.min(1, t / 9); else if (t < now.held) { L = mix(was, now.lean, (t - now.from + 1) / (now.held - now.from)); k = Math.abs(L) > 0.22 ? now.kick * clampUp((Math.abs(L) - 0.22) / 0.45) : 0; } else if (t < T2) L = now.lean; else L = now.lean * (1 - Math.min(1, (t - T2) / q.away));
    const h = mix(q.height, q.late, (t - T1) / 40), low = Math.min(1, Math.max(0, (0.4 - h) / 0.34));
    const plain = { ...ZERO_INTENT, leanTarget: L * now.side, heightTarget: h, foreAftTarget: 0.18 + 0.28 * (0.64 - h) / 0.6, kickUrgency: k, twistTarget: -now.side * k * 0.85, gloveIntent: low * (0.4 + 0.6 * Math.abs(L)) };
    const w = wish.read(plain, sim.s.speed), u = act ? act(plain, w, sim.bio.s, sim.s) : plain;
    sim.stepIntent(u);
    const s = sim.s, a = now.side * s.slide * DEG, want = w.side ? w.angle * DEG : 0; see?.(t, s, sim.bio.s, u, want);
    const abs = Math.abs(a); if (t > T0) peak = Math.max(peak, abs);
    if (t >= now.held && t < now.to) { const ready = n ? 44 : 30, soon = Math.min(1, (t - now.held) / (ready + 4)), e = Math.min(60, Math.abs(a - want)); cost += 2.4 * soon * (e / 30) ** 1.5; if (t > now.held + ready) { asked++; if (e < 15) good++; } }
    if (t >= T2) { const soon = Math.min(1, (t - T2) / 42); cost += 1.5 * soon * (Math.min(90, abs) / 30); if (abs > 12) back = END - T2; else if (back === END - T2 && t > T2) back = t - T2; }
    if (abs > 90) cost += 1.5;
    if (abs > 20) { slid++; if (Math.min(s.nFL, s.nFR, s.nRL, s.nRR) < 10) { light++; cost += 0.4; } }
    watts += sim.bio.s.powerW; cost += sim.bio.s.powerW / 6000 + bal * (sim.s.speed > 2.8 ? Math.max(0, Math.abs(sim.bio.s.balanceErr) - 0.45) : 0) + (abs > 20 && w.side ? 0.15 * u.kickUrgency : 0);
    if (prev) cost += 0.25 * (Math.abs(u.leanTarget - prev.leanTarget) + Math.abs(u.twistTarget - prev.twistTarget) + Math.abs((u.press || 0) - (prev.press || 0)) + Math.abs(u.kickUrgency - prev.kickUrgency));
    prev = u; if (sim.s.speed > 2.8) tip = Math.max(tip, Math.abs(sim.bio.s.balanceErr) * DEG);
  }
  const end = Math.abs(sim.s.slide) * DEG;
  return { cost: cost / (END / 100) / 10, peak, good: asked ? good / asked : 1, back, stuck: end > 18, over: peak > 95, light, slid, tip, watts: watts / END };
}
const clampUp = (x) => (x > 1 ? 1 : x);

/** The same numbers over many slides nobody practised on. */
export function judge(weights, from = 5e6, n = 600, only = null) {
  const o = { cost: 0, good: 0, never: 0, stuck: 0, over: 0, light: 0, slid: 0, watts: 0, tip: 0 }, back = [];
  for (let i = 0, k = 0; i < n; k++) { const q = makeSlide(from + k); if (only && !only(q)) continue; i++; const r = ride(q, weights); o.cost += r.cost / n; o.good += r.good / n; o.watts += r.watts / n; if (r.slid < 8) o.never++; if (r.stuck) o.stuck++; if (r.over) o.over++; o.light += r.light; if (r.tip > 45) o.tip++; o.slid += r.slid; back.push(r.back); }
  back.sort((a, b) => a - b);
  return { cost: +o.cost.toFixed(3), 'within 15 deg %': +(100 * o.good).toFixed(0), 'never slid %': +(100 * o.never / n).toFixed(1), 'still sideways %': +(100 * o.stuck / n).toFixed(1), 'past 95 deg %': +(100 * o.over / n).toFixed(1), 'straight again s': +(back[n >> 1] / 60).toFixed(2), 'light wheel %': +(100 * o.light / Math.max(1, o.slid)).toFixed(1), 'far off balance %': +(100 * o.tip / n).toFixed(0), watts: Math.round(o.watts) };
}

/** The hand-made alternative, to be fair to today's reflexes: tell them the angle, and kick again when the board didn't break loose. */
export const byHand = () => { let k = 0; return (i, w, r, b) => { if (!w.side) { k = 0; return i; } const loose = Math.abs(b.slide) > 0.3; k = loose ? 0 : k > 24 ? 0 : k + 1; return { ...i, slideTarget: w.side * w.angle, twistTarget: 0, kickUrgency: loose || k > 13 ? 0 : 0.8 }; }; };
