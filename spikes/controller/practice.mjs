/* The practice ground: one slide, or up to four linked side to side, asked for by a made-up thumb, ridden in sim2, and scored the way George
   describes a good slide (docs/game/SKATING.md): a small knock on the way must settle, not spiral; if he goes, into the hill and never
   downhill; and a kick that is too weak or a road that holds more than he expects must not leave him where the board isn't.
   Same seed, same ride. */
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { LEGS, ZERO_INTENT, CHEST } from '../../site/v3/game/skater/biomech.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { specOf, freshBuild } from '../../site/v3/game/skater/workshop.js';
import './body.mjs';
import { createWish, createPolicy } from './policy.mjs';
import { createGround, cutCorners, makeCorner } from './corners.mjs';

const CALM = +(process.env.CALM ?? 1); // what a jerk of his chest costs, for each rad/s it changes in a tick
const EFFORT = +(process.env.EFFORT ?? 0.08); // what it costs each tick to be fully braced in legs, waist and arms together: tense only when it pays
const DEG = 180 / Math.PI, BOARDS = [PRESETS.ryan_zm1, PRESETS.freeride, PRESETS.ryan_zm1, PRESETS.adrien_ap1, PRESETS.cruiser, // the last ones only for the mix 'whole': boards of his own, as the workshop builds them, with a light and a heavy rider too
  ...[['none', 180], ['single', 180], ['double', 180], ['none', 130], ['double', 230]].map(([shape, lb]) => specOf(freshBuild(shape), lb))];
const SPLIT = BOARDS.map((b) => Math.abs(b.front.angleDeg - b.rear.angleDeg) > 5);
const sims = BOARDS.map((hardware) => { const road = { g: 0.08, y(x) { return -this.g * x; }, slope() { return -this.g; } }; return { road, ground: createGround(), sim: createSim2(road, { hardware }) }; });
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** How he stands in a slide: one fixed form each while he learns. Height as the thumb asks for it. */
export const FORMS = { standup: 0.7, squat: 0.36, glove: 0.08, upright: 0.95 };
const KNOCKS = ['push', 'turn', 'grip', 'dip'], WATCH = 78; // ticks he is watched after a knock

/** One made-up thumb: set up the other way, swipe, hold, let go. `linked`: how many more swipes from side to side before he lets go. */
export function makeSlide(seed) {
  const r = rng(seed * 7919 + 13), pick = (a, b) => a + (b - a) * r(), side = () => (r() < 0.5 ? 1 : -1);
  const form = Object.keys(FORMS)[Math.floor(r() * 4)], q = { board: Math.floor(r() * 5), form, v: pick(8, 19), grade: pick(0.03, 0.12), side: side(), lean: pick(0.35, 1), late: FORMS[form], swipe: pick(3, 12), hold: pick(20, 150), setUp: pick(0, 0.4), skill: Math.sqrt(pick(0.02, 1)), strength: pick(0.7, 1.3), // everyone from a beginner to the best, the good ones more often
     kick: pick(0.45, 1), away: pick(3, 12), switched: r() < 0.25 };
  if (SPLIT[q.board]) q.switched = false; // George, 2026-12-28: nobody rides switch on split trucks for more than a few seconds, so he need not learn it
  q.height = r() < 0.2 ? 0.06 : q.late; // some start from a deep tuck
  // each entry: ticks of the swipe over, ticks held, how far he leans, how hard he swipes
  q.linked = r() < 0.5 ? [] : Array.from({ length: 1 + Math.floor(r() * 3) }, () => [pick(4, 12), pick(18, 90), pick(0.45, 1), pick(0.45, 1)]);
  if (q.linked.length) q.v = pick(9, 21);
  q.weak = r() < 0.35 ? pick(0.3, 0.8) : 1;    // his legs give only this much of the kick he meant
  q.grip = r() < 0.35 ? pick(0.85, 1.25) : 1;  // the road holds this much of what he is used to
  // the knock: when (share of the ride after the swipe began), what, how hard, which way
  q.knock = { at: pick(0, 1), what: KNOCKS[Math.floor(r() * 4)], hard: pick(0.5, 1), a: side(), b: side() };
  // Real riders slide out of a carve: a swing the other way, then carving into the slide's side for most of a second, and only then the board comes round
  // (George, 2026-12-28; 51 recorded slides agree). ticks out the other way, ticks carving in, and how far he leans into that carve
  q.carve = r() < 0.45 ? { out: pick(15, 45), into: pick(25, 60), lean: Math.min(q.lean, pick(0.25, 0.6)) } : null;
  q.damp = pick(0.6, 2); // his style: every one of them has to hold a slide
  q.rough = r() < 0.6 ? pick(0.05, 0.45) : 0; q.waves = [pick(1.5, 3), pick(3, 7), pick(0, 6), pick(0, 6)]; q.crack = pick(25, 60); // bad road: how hard it shakes, share of his weight; m from bump to bump, twice; m from one crack to the next
  // where his feet stand: each up to 7 cm off its usual place, on its own (George, 2026-12-29: "Wait for the next body training" to let foot places count). Last, so that the rest of a slide is what it was
  if (r() < 0.6) { const front = pick(-0.07, 0.07), back = pick(-0.07, 0.07); q.feet = { half: LEGS.at + (front + back) / 2, mid: (front - back) / 2 }; }
  return q;
}
/** What a bad road does to him after `at` m, share of his weight. */
export function shaken(q, at) {
  if (!q.rough) return 0; const [a, b, c, d] = q.waves, k = (at + c) % q.crack;
  return q.rough * (0.6 * Math.sin(6.283 * at / a + c) + 0.6 * Math.sin(6.283 * at / b + d) + (k < 0.6 ? 2 : k < 1.4 ? -1.2 : 0));
}
/** The same made-up thumb, now in a corner: `kind` 'made' (nobody built it), 'practice' (cut from our roads) or 'exam' (from the two roads kept back).
    He slides to the inside of the bend, and no faster than a rider would come into it. */
export function makeCornerSlide(seed, kind = 'made') {
  const q = makeSlide(seed), r = rng(seed * 6271 + 101); let c;
  if (kind === 'made') c = makeCorner(r, q.linked.length > 0); else { const all = cutCorners()[kind]; c = all[Math.floor(r() * all.length)]; if (r() < 0.5) c = { ...c, way: -c.way, k: c.k.map((x) => -x), c: c.c.map((x) => -x) }; }
  const tight = Math.max(...c.k.slice(0, 40).map(Math.abs), 1e-3); q.side = c.way; q.v = Math.min(q.v, Math.max(7, Math.sqrt((6 + 6 * r()) / tight))); q.ground = c; // 6 to 12 m/s2 to the side: more than wheels hold, which is why he slides
  return q;
}
/** A pendulum (George, 2026-12-29): out of a slide his shoulders take the board on past square, or all the way until he rides backwards, it stays there a while, and they bring it home. One slide in six is one. */
export function makeSwing(seed) {
  const q = makeSlide(seed), r = rng(seed * 4793 + 57), pick = (a, b) => a + (b - a) * r(), round = r() < 0.6;
  q.linked = []; q.carve = null; q.weak = 1; q.switched = false; q.kick = pick(0.7, 1); q.lean = pick(0.6, 1); q.v = pick(10, 19); q.height = q.late;
  q.swing = { from: pick(18, 32), on: round ? pick(60, 80) : pick(30, 40), stay: pick(5, 50), home: 110, turn: pick(4, 5), round }; return q;
}
/** For the whole body (George, 2027-01-02): the slides of 'corners', and on top of it half of them on a board of his own, two in five in switch, but not on the ready-made boards with split trucks, a third with a hand on the board all through the slides (PULL in biomech.js), some as fast as
    a race (50 mph), and knocks as they really come: mostly from behind or twisting the board (LIKELY in animations/chaos.js). */
export function makeWhole(seed) {
  const q = seed % 6 === 5 ? makeSwing(seed) : seed % 2 ? makeSlide(seed) : makeCornerSlide(seed, seed % 4 ? 'made' : 'practice'), r = rng(seed * 3571 + 29), pick = (a, b) => a + (b - a) * r();
  if (r() < 0.5) { q.board = 5 + Math.floor(r() * 5); q.feet = null; } if (!q.swing) q.switched = (q.board > 4 || !SPLIT[q.board]) && r() < 0.4;
  if (!q.ground && r() < 0.3) { q.v = pick(16, 22.5); q.kick = pick(0.7, 1); }
  if (r() < 0.33) { q.grab = 10 + Math.floor(r() * 5); q.late = Math.min(q.late, 0.36); q.height = Math.min(q.height, 0.36); }
  const k = r(), to = LIKELY_TO.find((t) => k < t[0]); q.knock.what = to[1]; if (to[2] !== undefined) q.knock.from = to[2]; q.whole = true; return q;
}
const LIKELY_TO = [[0.4, 'turn'], [0.62, 'push', 0], [0.78, 'push'], [0.9, 'grip'], [2, 'dip']]; // share of all below this, what, and for a push from where: 0 from behind, none from anywhere
/** What he practises on: `mix` 'straight', as until 2026-12-29, 'corners', where half the slides are in one, made up and real alike, or 'whole'. */
export const practiceSlide = (seed, mix) => mix === 'whole' || mix === 'thumb' ? makeWhole(seed) : (seed % 6 === 5 ? makeSwing(seed) : mix !== 'corners' || seed % 2 ? makeSlide(seed) : makeCornerSlide(seed, seed % 4 ? 'made' : 'practice'));
const mix = (a, b, k) => a + (b - a) * (k < 0 ? 0 : k > 1 ? 1 : k), clampUp = (x) => (x > 1 ? 1 : x);

/** How badly he is off balance, in rad: into the turn or the hill counts a third of being thrown out of it or downhill. */
export function danger(body, side) {
  const out = -side * body.balanceErr, down = body.lonErr;
  const a = Math.max(0, (out > 0 ? out : -0.35 * out) - 0.15), b = Math.max(0, (down > 0 ? down : -0.35 * down) - 0.15);
  return a + b + 2 * (a * a + b * b);
}
/** Power left (George, 2027-01-02: least chaos and most power in reserve): from half of what he can still catch on it costs, near all of it a lot. */
export const reserve = (b) => { const tip = Math.max(Math.abs(b.tipLat), Math.abs(b.tipLon)); return Math.max(0, Math.min(tip, 1.5) - 0.5) + 2 * Math.max(0, Math.min(tip, 1.5) - 0.9); };
function give(sim, k) { // a small stone, a gust, a crack: nothing a rider would fall from
  const b = sim.bio.s, h = k.hard;
  if (k.what === 'push' && k.from === 0) b.thetaLonV += 1.2 * h; else if (k.what === 'push') { b.thetaLatV += 0.9 * h * k.a; b.thetaLonV += 0.9 * h * k.b; } else if (k.what === 'turn') sim.s.r += 1.0 * h * k.a; else if (k.what === 'dip') b.hComV -= 0.9 * h;
}

/** Rides a pendulum: past square or backwards where he should be, home at the end, and in balance all along. */
function swing(q, weights, see, bal) {
  const { road, sim } = sims[q.board], act = weights ? createPolicy(weights) : null, wish = createWish(), S = q.swing, T0 = 18, A = T0 + S.from, B = A + S.on, C = B + S.stay, END = Math.round(C + S.home);
  road.g = q.grade; road.at = undefined; sim.bio.cfg.skill = q.skill; sim.bio.cfg.strength = q.strength; sim.bio.cfg.damp = q.damp; sim.place(0, 0, 0, q.v); sim.hw.feet = q.feet || null;
  let cost = 0, lost = 0, fell = 0, home = 0, out = 0, prev = null, last = 0; const low = Math.min(1, Math.max(0, (0.4 - q.late) / 0.34));
  for (let t = 0; t < END; t++) {
    const L = t < T0 ? 0 : q.lean * Math.min(1, (t - T0 + 1) / 5), k = t >= T0 && t < T0 + 6 ? q.kick : 0, turn = t < A ? 0 : t < B ? S.turn : t < C ? 0 : -S.turn;
    const plain = { ...ZERO_INTENT, leanTarget: L * q.side, heightTarget: q.late, foreAftTarget: 0.18 + 0.28 * (0.64 - q.late) / 0.6, kickUrgency: k, twistTarget: -q.side * k * 0.85, gloveIntent: low * (0.4 + 0.6 * L), turn: turn * q.side };
    const w = wish.read(plain, sim.s.speed), u = act ? act(plain, w, sim.bio.s, sim.s) : plain; sim.stepIntent(u, { grip: q.grip });
    const s = sim.s, b = sim.bio.s, ang = ((s.fakie ? Math.PI * q.side : 0) + s.slide) * q.side * DEG, moving = s.speed > 4;
    lost = moving && Math.max(Math.abs(b.tipLat), Math.abs(b.tipLon)) > 1 ? lost + 1 : 0; if (lost > 12) { cost += 3; fell = 1; }
    if (moving && t >= T0) cost += bal * Math.max(0, Math.max(Math.abs(b.tipLat), Math.abs(b.tipLon)) - 0.7);
    if (t > B + 10 && t < C) { out = ang; const short = (S.round ? 135 : 105) - ang; cost += 2.5 * clampUp(Math.max(0, short) / 30); if (!S.round) cost += 0.5 * clampUp(Math.max(0, ang - 130) / 30) + 0.3 * Math.min(3, Math.abs(ang - last) * 0.5); }
    if (t > C + 65) cost += 3.5 * clampUp(Math.max(0, ang - 35) / 60); if (t === END - 1) home = ang < 45 ? 1 : 0; last = ang;
    if (prev) cost += 0.25 * (Math.abs(u.leanTarget - prev.leanTarget) + Math.abs(u.twistTarget - prev.twistTarget) + Math.abs((u.press || 0) - (prev.press || 0)) + Math.abs((u.leanBack || 0) - (prev.leanBack || 0))); prev = u; see?.(t, s, b, u, 0);
  }
  return { cost: cost / (END / 100) / 10, fell: fell > 0, home, out };
}

/** Rides it. weights null = plain reflexes. Returns the cost to bring down and what happened. */
export function ride(q, weights, see, { bal = 3, knock = true } = {}) {
  if (q.swing) return swing(q, weights, see, bal);
  const { road, sim, ground } = sims[q.board], act = typeof weights === 'function' ? weights(sim) : weights ? createPolicy(weights) : null, wish = createWish();
  road.g = q.grade; ground.start(q.ground); road.at = q.ground ? ground.at : undefined; sim.bio.cfg.skill = q.skill; sim.bio.cfg.strength = q.strength; sim.bio.cfg.damp = q.damp; sim.place(0, 0, 0, q.v); sim.hw.feet = q.feet || null; if (q.switched) { sim.s.psi = Math.PI; sim.s.fakie = true; }
  const C = q.carve, T0 = 18 + (C ? Math.round(C.out + C.into) : 0), T1 = T0 + Math.round(q.swipe), slides = [{ from: T0, held: T1, to: T1 + Math.round(q.hold), side: q.side, lean: q.lean, kick: q.kick }];
  for (const [swipe, hold, lean, kick] of q.linked || []) { const p = slides[slides.length - 1], held = p.to + Math.round(swipe); slides.push({ from: p.to, held, to: held + Math.round(hold), side: -p.side, lean, kick }); }
  const T2 = slides[slides.length - 1].to, END = T2 + 100, TK = Math.round(mix(T0 + 2, T2 + 10, q.knock.at)), path = [];
  let cost = 0, peak = 0, good = 0, asked = 0, back = END - T2, prev = null, tip = 0, down = 0, light = 0, slid = 0, watts = 0, n = 0, hit = null, snap = null; const tilts = [0, 0]; let lost = 0, fell = 0, fellTo = 0, chestW = 0, gone = 0;
  function tick(t, main) {
    while (n + 1 < slides.length && t >= slides[n + 1].from) n++;
    const now = slides[n], was = n ? -slides[n - 1].lean : C ? C.lean : -q.setUp; let L = 0, k = 0; // L: lean towards the side of this slide
    if (t < T0) L = C && t > 18 + C.out ? mix(-q.setUp, C.lean, (t - 18 - C.out) / 15) : -q.setUp * Math.min(1, t / 9); else if (t < now.held) { L = mix(was, now.lean, (t - now.from + 1) / (now.held - now.from)); k = Math.abs(L) > 0.22 ? now.kick * clampUp((Math.abs(L) - 0.22) / 0.45) : 0; } else if (t < T2) L = now.lean; else L = now.lean * (1 - Math.min(1, (t - T2) / q.away));
    const h = mix(q.height, q.late, (t - T1) / 40), low = Math.min(1, Math.max(0, (0.4 - h) / 0.34));
    const plain = { ...ZERO_INTENT, leanTarget: L * now.side, heightTarget: h, foreAftTarget: 0.18 + 0.28 * (0.64 - h) / 0.6, kickUrgency: k, twistTarget: -now.side * k * 0.85, gloveIntent: q.grab ? 0 : low * (0.4 + 0.6 * Math.abs(L)), ...(q.grab && t > T0 - 15 && t < T2 ? { grab: q.grab, grabbed: Math.min(1, (t - T0 + 15) / 15) } : null) };
    const w = wish.read(plain, sim.s.speed), u = act ? act(plain, w, sim.bio.s, sim.s) : plain, slip = !main && hit.what === 'grip' && t < TK + 14 ? 1 + 0.35 * hit.hard * hit.a : 1;
    sim.stepIntent(q.weak < 1 ? { ...u, kickUrgency: u.kickUrgency * q.weak } : u, { grip: q.grip * slip }); if (q.ground) ground.move(sim.s.x, sim.s.z, sim.s.vx, sim.s.vz);
    if (q.rough) sim.s.bears *= Math.max(0.1, 1 + shaken(q, gone += sim.s.speed / 60));
    const s = sim.s, b = sim.bio.s, a = now.side * s.slide * DEG, abs = Math.abs(a), moving = s.speed > 4, // slower than that he can always step off
       want = w.side ? 26 + 37 * clampUp(Math.max(0, Math.abs(plain.leanTarget) - 0.3) / 0.7) : 0, risk = moving && t >= T0 ? danger(b, now.side) : 0;
    // Falls are off in the game, so he hangs at the end of his lean and rides on. Here it counts as the fall it would be.
    lost = moving && Math.max(Math.abs(b.tipLat), Math.abs(b.tipLon)) > 1 ? lost + 1 : 0;
    const spare = q.whole && moving && t >= T0 ? reserve(b) : 0; if (!main) return bal * risk + spare + (lost > 12 ? 3 : 0);
    if (lost > 12) { cost += 3; if (!fell) { fell = t; fellTo = b.tipLon > 1 || -now.side * b.tipLat > 1 ? 1 : -1; } }
    see?.(t, s, b, u, want); if (t > T0) peak = Math.max(peak, abs);
    if (t >= now.held && t < now.to) {
      const ready = n ? 44 : 30, soon = Math.min(1, (t - now.held) / (ready + 4)), e = Math.min(60, Math.abs(a - want)), settled = t > now.held + ready;
      // he gets where the thumb puts him, and the board keeps still under him, at whatever angle
      cost += 1.2 * soon * Math.min(2, Math.abs(s.r - s.latA / Math.max(3, s.speed))) + 0.8 * soon * Math.abs(u.leanTarget - plain.leanTarget) + 0.8 * soon * Math.abs(u.heightTarget - h);
      cost += 1.2 * soon * Math.abs(b.holdErr); // as far round as he leans for (slideWant in biomech.js)
      if (now.lean >= 0.55 && now.kick * q.weak >= 0.55) cost += 5 * soon * clampUp(Math.max(0, 32 - a) / 16); // a hard swipe and a held lean are meant as a slide; a weak one is the thumb's own doing
      if (settled) { asked++; if (e < 15) good++; }
    }
    if (t >= T2) { cost += 1.5 * Math.min(1, (t - T2) / 42) * (Math.min(90, abs) / 30); if (abs > 12) back = END - T2; else if (back === END - T2 && t > T2) back = t - T2; }
    if (abs > 90) cost += 1.5;
    if (abs > 20) { slid++; if (Math.min(s.nFL, s.nFR, s.nRL, s.nRR) < 10) { light++; cost += 0.4; } }
    watts += b.powerW; cost += b.powerW / 20000 + spare + bal * risk + (abs > 20 && w.side ? 0.15 * u.kickUrgency : 0); // effort only breaks ties
    if (prev) cost += 0.25 * (Math.abs(u.leanTarget - prev.leanTarget) + Math.abs(u.twistTarget - prev.twistTarget) + Math.abs((u.press || 0) - (prev.press || 0)) + Math.abs((u.leanBack || 0) - (prev.leanBack || 0)) + Math.abs(u.kickUrgency - prev.kickUrgency));
    { const d = s.tilt - tilts[0]; cost += 12 * Math.abs(d - tilts[1]); tilts[0] = s.tilt; tilts[1] = d; } // and the deck doesn't tremble under his feet
    if (CHEST.on) { const w = b.wUpper; if (t > T0) cost += CALM * Math.abs(w - chestW); chestW = w; } // a relaxed body: his chest isn't thrown about to save him
    if (u.tense) { const [l, c, a] = u.tense, up = (t) => (t > 0 ? t * t : 0.15 * t * t), was = prev && prev.tense || u.tense; cost += EFFORT * (0.5 * up(l) + 0.3 * up(c) + 0.2 * up(a)) + 0.1 * (Math.abs(l - was[0]) + Math.abs(c - was[1]) + Math.abs(a - was[2])); }
    prev = u; if (moving) { tip = Math.max(tip, Math.abs(b.balanceErr) * DEG); if (t > T0) down = Math.max(down, b.lonErr * DEG, -now.side * b.balanceErr * DEG); }
    return 0;
  }
  const mark = () => { const s = sim.s, b = sim.bio.s; return [s.slide, b.thetaLat, b.thetaLon, s.h, s.r * 0.25]; };
  const last = Math.min(END, TK + WATCH);
  for (let t = 0; t < END; t++) { if (knock && t === TK) snap = { sim: sim.save(), heavy: [...sim.bio.heavy], gone, w: { ...wish.w }, n, ground: { ...ground.s } }; tick(t, true); if (knock && t >= TK && t < last) path.push(mark()); }
  const end = Math.abs(sim.s.slide) * DEG, astray = q.ground ? Math.abs(Math.atan2(sim.s.vz * Math.cos(ground.s.dir) - sim.s.vx * Math.sin(ground.s.dir), sim.s.vx * Math.cos(ground.s.dir) + sim.s.vz * Math.sin(ground.s.dir))) * DEG : 0; // how far he ends up off the way the road goes
  // The same ride again from the knock on: how far is it from the ride without? Small and shrinking is stable.
  let far = 0, count = 0, late = 0, lateN = 0;
  if (knock) {
    sim.load(snap.sim); Object.assign(sim.bio.heavy, snap.heavy); Object.assign(wish.w, snap.w); Object.assign(ground.s, snap.ground); n = snap.n; gone = snap.gone; lost = 0; hit = q.knock; give(sim, hit);
    for (let t = TK; t < last; t++) {
      cost += 0.6 * tick(t, false); const at = path[t - TK], me = mark(); let d = 0; for (let i = 0; i < 5; i++) d += (me[i] - at[i]) ** 2; d = Math.min(1.2, Math.sqrt(d));
      if (t > TK + 24) { far += d; count++; } if (t >= TK + 54) { late += d; lateN++; }
    }
    far /= Math.max(1, count); late /= Math.max(1, lateN); cost += 110 * far + 60 * late;
  }
  return { astray, cost: cost / (END / 100) / 10, peak, good: asked ? good / asked : 1, back, stuck: end > 18, over: peak > 95, light, slid, tip, down, fell: fell > 0, fellOut: fellTo > 0, far, late, watts: watts / END };
}

/** The same numbers over many slides nobody practised on. */
export function judge(weights, from = 5e6, n = 600, only = null, opts = {}) {
  const o = { cost: 0, good: 0, never: 0, stuck: 0, over: 0, light: 0, slid: 0, watts: 0, tip: 0, down: 0, spiral: 0, fell: 0, out: 0 }, back = [], late = [];
  for (let i = 0, k = 0; i < n; k++) { const q = makeSlide(from + k); if (only && !only(q)) continue; i++; const r = ride(q, weights, null, opts); o.cost += r.cost / n; o.good += r.good / n; o.watts += r.watts / n; if (r.slid < 8) o.never++; if (r.stuck) o.stuck++; if (r.over) o.over++; o.light += r.light; if (r.tip > 45) o.tip++; if (r.down > 30) o.down++; if (r.late > 0.5) o.spiral++; if (r.fell) o.fell++; if (r.fellOut) o.out++; late.push(r.late); o.slid += r.slid; back.push(r.back); }
  const pc = (x) => +(100 * x / n).toFixed(1); back.sort((a, b) => a - b); late.sort((a, b) => a - b);
  return { cost: +o.cost.toFixed(3), 'would have fallen %': pc(o.fell), 'of that out or downhill %': pc(o.out), 'spirals after a knock %': pc(o.spiral), 'left of a knock, typical / worst tenth': `${late[n >> 1].toFixed(3)} / ${late[Math.floor(n * 0.9)].toFixed(2)}`, 'thrown out or downhill > 30 deg %': pc(o.down), 'within 15 deg %': +(100 * o.good).toFixed(0), 'never slid %': pc(o.never), 'still sideways %': pc(o.stuck), 'past 95 deg %': pc(o.over), 'straight again s': +(back[n >> 1] / 60).toFixed(2), 'light wheel %': +(100 * o.light / Math.max(1, o.slid)).toFixed(1), 'far off balance %': pc(o.tip), watts: Math.round(o.watts) };
}
