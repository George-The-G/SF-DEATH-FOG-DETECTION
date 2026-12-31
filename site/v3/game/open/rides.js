/* The rides of the gear test: the same made-up rides for every board, in the game's own body (skater/player2.js), steered the way the game's thumb steers it. Nothing here comes from recordings.
     measure(setup) -> { name: value or [one value per ride] }   lists are compared ride by ride, so luck that hits both boards alike cancels out
   A setup is { build, lb, gear }: the workshop's board, the rider's weight, and his choices on the skater page (open/gear.js). No DOM, same input gives the same numbers. */
import { createBody } from '../skater/player2.js';
import { rideOf, wearOf, gearOf } from './gear.js';
import { newThumb } from '../ui/hand.js';
import { BTN } from '../core/const.js';
import { createPave } from '../world/pave.js';

const DEG = 180 / Math.PI, MPH = 2.23694, turnBy = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** An endless straight street, `grade` m down for each m along it. kind: 'bad' or 'dirt', the game's own rough surfaces (world/pave.js). */
const hill = (grade, kind) => { const w = level(grade); if (kind) createPave(w, { v: 1, streets: { 0: [[0, 1e5, kind]] } }); return w; };
const level = (grade) => ({ minute: 0,
  surface(x, z, dx, dz, o) { const ny = 1 / Math.sqrt(1 + grade * grade); return Object.assign(o, { y: -x * grade, nx: grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0, s: x + 5e4 }); },
  collide(x, z, r, o) { return Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }); }, nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) });

/** The skater on his board as app.js sets him up, rolling at v m/s. at: [x, z], where on the street he starts. */
export function mount(setup, grade, v, kind, at = [0, 0]) {
  const b = createBody(hill(grade, kind)), g = gearOf(setup.gear || {}), s = b.s;
  Object.assign(s, { ...rideOf(g), stance: setup.gear?.stance === 'regular' ? -1 : 1, slick: 0.4 }); s.kit = wearOf(g).kit;
  b.setPreset(setup.preset || null, setup.build ? { build: setup.build, lb: setup.lb, ...(setup.fresh && { fresh: true }) } : null); if (setup.gear && 'wheels' in setup.gear) s.slick = setup.gear.wheels; b.place(at[0], at[1], 0, v); return b;
}
const keys = (b, steer, thr = 0, btn = 0) => b.step({ steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn }, {}, () => {});
const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length;

/** Tucked down a long hill: the speed he settles at, and how soon he is at 30 mph. */
function top(setup) {
  const b = mount(setup, 0.08, 4); let k = 0; while (b.s.speed * MPH < 30 && k++ < 3000) keys(b, 0, 1);
  const c = mount(setup, 0.08, 21); for (let i = 0; i < 3000; i++) keys(c, 0, 1); return { topMph: c.s.speed * MPH, to30s: k / 60 };
}
/** Rolling out upright on a flat road, without pushing: metres from 5 m/s down to 3.5. */
function coast(setup) { const b = mount(setup, 0, 5); let k = 0; while (b.s.speed > 3.5 && k++ < 6000) keys(b, 0); return { rollOutM: b.s.x }; }
/** Pushing hard on the flat, one push after the other: after four seconds, and the most he gets to in half a minute. And an ollie at 5 m/s. */
function legs(setup) {
  const b = mount(setup, 0, 1); let pushMph = 0, most = 0; for (let k = 0; k < 1800; k++) { keys(b, 0, 0.79, k % 45 < 6 ? BTN.GRAB : 0); most = Math.max(most, b.s.speed * MPH); if (k === 239) pushMph = b.s.speed * MPH; }
  const c = mount(setup, 0, 5); let up = 0; for (let k = 0; k < 150; k++) { keys(c, 0, k < 50 ? 0.8 : k === 50 ? 1 : 0, k >= 20 && k < 50 ? BTN.JUMP : 0); up = Math.max(up, c.s.air); } return { pushMph, pushTopMph: most, ollieCm: up * 100 };
}
/** One lean held: how tight it goes, how far the deck leans, how far behind the lean the turn comes (InMs) and how long it goes on after letting go (UprightMs), both as the area of what is missing or left over, so that no single tick decides. He rolls into it at `v` on a 2 % hill and the turn slows him: by the time the radius is read, 2 to 3 s in, 4, 8 and 14 m/s have become about 3.3, 7 and 12. SpeedMs is the speed it is read at (not a measure a rider is asked about, so not in MEASURES). */
function carve(name, v, lean) {
  return (setup) => {
    const r = [], tilt = [], soon = [], over = [], off = [], slip = [], at = [];
    for (const side of [name === 'mid' ? -1 : 1]) {
      const b = mount(setup, 0.02, v), bs = b.sim.s, log = []; let h = b.s.h;
      for (let k = 0; k < 300; k++) { keys(b, k < 180 ? lean * side : 0); const now = b.sim.s.h; log.push([turnBy(now, h) * 60 * side, bs.tilt * side * DEG, bs.speed, Math.abs(bs.slide) * DEG]); h = now; }
      const held = log.slice(120, 180), rate = mean(held.map((q) => q[0])), sp = mean(held.map((q) => q[2]));
      r.push(rate > 1e-3 ? sp / rate : 999); at.push(sp); tilt.push(mean(held.map((q) => q[1]))); soon.push(log.slice(0, 180).reduce((n, q) => n + Math.max(-1, 1 - q[0] / rate), 0) / 60 * 1000); slip.push(Math.max(...log.slice(0, 180).map((q) => q[3])));
      const after = log.slice(180); off.push(after.reduce((n, q) => n + Math.abs(q[0] / rate), 0) / 60 * 1000); over.push(100 * Math.max(0, ...after.map((q) => -q[0])) / Math.max(1e-6, rate));
    }
    return { [`${name}RadiusM`]: r, [`${name}LeanDeg`]: tilt, [`${name}InMs`]: soon, [`${name}UprightMs`]: off, [`${name}OverPct`]: over, [`${name}CreepDeg`]: slip, [`${name}SpeedMs`]: at };
  };
}
/** The hardest turn the wheels hold: full lean at 9 to 17 m/s. gripG: the most sideways g before the board slips past 12.6 degrees. */
function grip(setup) {
  const gs = [], slid = [];
  for (const [v, side] of [[9, 1], [11, -1], [13, 1], [15, -1], [17, 1]]) { const b = mount(setup, 0.04, v), bs = b.sim.s; let best = 0, let_ = 0; for (let k = 0; k < 150; k++) { keys(b, side * Math.min(1, k / 30)); if (Math.abs(bs.slide) > 0.22) { let_ = 1; break; } if (k > 20) best = Math.max(best, Math.abs(bs.latA) / 9.81); } gs.push(best); slid.push(100 * let_); }
  return { gripG: gs, carveSlidPct: slid };
}
/** Slides by thumb: swipe, hold out there, let go. 20 of them: five speeds, a short and a long swipe, standing and with a hand down, to either side in turn (both sides came out alike). */
export const SWIPES = [9, 11.5, 14, 16.5, 19].flatMap((v, i) => [70, 105].flatMap((px, j) => [0, 60].map((up, k) => ({ v, side: (i + j + k) % 2 ? -1 : 1, px, up }))));
export function slide(setup, q, b = mount(setup, 0.06, q.v)) { // b: a board that is rolling already
  const bs = b.sim.s, th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0);
  let on = -1, peak = 0, sum = 0, n = 0, v0 = 0, v1 = 0, t0 = 0, t1 = 0, back = NaN, lost = 0;
  const from = 400, held = 1500;
  for (let k = 1; k < 330; k++) {
    const t = k * 1000 / 60, f = Math.min(1, Math.max(0, (t - from) / 90)), out = t < held ? f : f * Math.max(0, 1 - (t - held) / 200), set = -0.25 * Math.min(1, t / 200) * (1 - f);
    th.feel(b.s.air > 0, b.s.on); th.move(1, 195 + q.side * (q.px * out + 78 * set), 690 - q.up * f, t); const i = th.read(t);
    b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, bs.speed) }, {}, () => {});
    const a = q.side * bs.slide * DEG, abs = Math.abs(a); if (t < from) continue;
    if (on < 0 && abs > 12.6) { on = t - from; v0 = bs.speed; t0 = t; } if (t < held + 200) peak = Math.max(peak, abs);
    if (on >= 0 && t > from + 350 && t < held) { sum += abs; n++; } if (t < held && on >= 0) { v1 = bs.speed; t1 = t; }
    if (t > held && abs < 8 && Number.isNaN(back)) back = t - held; lost = Math.max(lost, Math.abs(b.sim.bio.s.balanceErr) * DEG);
  }
  const ok = on >= 0 && n > 20; return { slid: ok ? 100 : 0, startMs: ok ? on : NaN, peakDeg: ok ? peak : NaN, holdDeg: ok ? sum / n : NaN, slowG: ok ? (v0 - v1) / ((t1 - t0) / 1000) / 9.81 : NaN, backMs: ok ? (Number.isNaN(back) ? 3900 : back) : NaN, lostPct: lost > 45 ? 100 : 0 };
}
function slides(setup) { const all = SWIPES.map((q) => slide(setup, q)), o = {}; for (const k in all[0]) o[k] = all.map((q) => q[k]); return o; }
/** Six slides one after the other on the same wheels, each begun at 14 m/s, 5.5 s apart: how much less the last two slow him than the first two. Warm wheels hold less, and new ones lose their skin. */
function again(setup) {
  const b = mount(setup, 0.06, 14), bs = b.sim.s, g = [0, 1, 2, 3, 4, 5].map((i) => { const f = 14 / Math.max(1, bs.speed); bs.vx *= f; bs.vz *= f; bs.speed = 14; return slide(setup, { side: i % 2 ? -1 : 1, px: 95, up: 0 }, b).slowG; });
  return { fadePct: 100 * (1 - (g[4] + g[5]) / (g[0] + g[1])) };
}
/** A tiny nudge at speed, standing still on the board, the speed held as a hill does. What is left of the swing after three seconds, as a share of the first quarter second: over 100 % it grows. wobbleMph: from which speed it grows, tried upward from 30 in steps of 10 and then halved twice; 100 when it doesn't below that. */
function nudged(setup, mph) {
  const b = mount(setup, 0, mph / MPH), bs = b.sim.s; for (let k = 0; k < 40; k++) keys(b, 0, 0.5);
  bs.phiFV += 0.6; bs.phiRV += 0.6; bs.r += 0.15; let early = 0, late = 0; const v = bs.speed; for (let k = 0; k < 240; k++) { keys(b, 0, 0.5); const q = v / Math.max(0.1, bs.speed); bs.vx *= q; bs.vz *= q; /* a swing brakes: rolling free it would slow below the speed it starts at and look calm */ const r = Math.abs(bs.r); if (k < 15) early = Math.max(early, r); if (k >= 180) late = Math.max(late, r); } return 100 * late / early;
}
function wobble(setup) {
  let hi = 30; while (hi < 100 && nudged(setup, hi) <= 100) hi += 10; if (hi < 100) for (let lo = hi - 10, i = 0; i < 2; i++) { const m = (lo + hi) / 2; if (nudged(setup, m) > 100) hi = m; else lo = m; } return { wobble45Pct: nudged(setup, 45), wobbleMph: hi };
}

/** Straight over bad pavement without steering: how much the board turns to and fro under him (rms). At three speeds, since each board has one it shakes most at, and from four places each, since no two metres of it are alike. */
const ROUGH = [8, 10, 12].flatMap((v, i) => [0, 1, 2, 3].map((k) => [v, [17.3 * (4 * i + k), 0.7 * k]]));
function shimmy(setup) {
  return { shimmyDeg: ROUGH.map(([v, at]) => { const b = mount(setup, 0.02, v, 'bad', at), bs = b.sim.s; let sum = 0, n = 0; for (let k = 0; k < 420; k++) { keys(b, 0); if (k >= 60) { sum += (bs.r * DEG) ** 2; n++; } } return Math.sqrt(sum / n); }) };
}
/** Half a minute down a dirt road, from 13 mph: how fast he has become. */
function dirt(setup) { const b = mount(setup, 0.07, 6, 'dirt'); for (let k = 0; k < 1800; k++) keys(b, 0, 0.5); return { dirtMph: b.s.speed * MPH }; }

/** Carving down a gentle hill, held at 12 and 18 mph: how far his hips come up as one carve ends and the next begins, over the road. */
function pop(setup) {
  const up = [12, 18].map((mph) => { const v = mph / MPH, b = mount(setup, 0.05, v), bs = b.sim.s, all = []; for (let k = 0; k < 520; k++) { const f = v / Math.max(1, bs.speed); bs.vx *= f; bs.vz *= f; bs.speed = v; keys(b, (Math.floor(k / 65) % 2 ? -1 : 1) * (mph < 15 ? 0.7 : 0.5)); if (k >= 130) all.push(b.sim.bio.s.hCom - b.sim.bio.flex.z); } return (Math.max(...all) - Math.min(...all)) * 100; });
  return { popCm: up };
}

const RIDES = [top, coast, legs, carve('slow', 4, 0.5), carve('mid', 8, 0.5), carve('fast', 14, 0.5), grip, slides, again, pop, wobble, shimmy, dirt];
/** Everything about one setup. */
export const measure = (setup) => Object.assign({}, ...RIDES.map((f) => f(setup)));

/** What the Board tab tells of a board while it is being changed: how far a held lean tips the deck, how hard a slide slows him and from which speed it wobbles. The same rides as above, so the two never disagree. -> { lean: deg, slow: g, wobble: mph, 100 when it doesn't below that } */
export function quick(setup) {
  const all = SWIPES.map((q) => slide(setup, q).slowG).filter((g) => !Number.isNaN(g));
  return { lean: mean(carve('slow', 4, 0.5)(setup).slowLeanDeg), slow: all.length ? mean(all) : 0, wobble: wobble(setup).wobbleMph };
}

/** What is measured: [key, words, unit, the least difference a rider would notice]. The last number is our own judgement [ASSUMED]. */
export const MEASURES = [
  ['topMph', 'Top speed in a tuck, 8 % hill', 'mph', 0.5], ['to30s', 'To 30 mph on that hill', 's', 0.4], ['rollOutM', 'Rolls out on the flat', 'm', 4], ['pushMph', 'After 4 s of pushing', 'mph', 0.5], ['pushTopMph', 'Fastest by pushing', 'mph', 1], ['ollieCm', 'Ollie height', 'cm', 2],
  ['slowRadiusM', 'Turn begun at 9 mph, half lean', 'm', 0.3], ['slowLeanDeg', 'Deck lean there', 'deg', 0.7], ['slowInMs', 'Time into that turn', 'ms', 40], ['slowUprightMs', 'Upright again after it', 'ms', 80],
  ['midRadiusM', 'Turn begun at 18 mph, half lean', 'm', 1], ['midLeanDeg', 'Deck lean there', 'deg', 0.7], ['midInMs', 'Time into that turn', 'ms', 40], ['midUprightMs', 'Upright again after it', 'ms', 80], ['midOverPct', 'Swings past the middle after it', '%', 8],
  ['fastRadiusM', 'Turn begun at 31 mph, half lean', 'm', 3], ['fastLeanDeg', 'Deck lean there', 'deg', 0.7], ['fastInMs', 'Time into that turn', 'ms', 40], ['fastUprightMs', 'Upright again after it', 'ms', 80],
  ['popCm', 'Comes up out of quick carves', 'cm', 0.7],
  ['gripG', 'Hardest turn at full lean', 'g', 0.04], ['carveSlidPct', 'Full lean turns that break into a slide', '%', 15],
  ['slid', 'Swipes that become a slide', '%', 8], ['startMs', 'Swipe to slide', 'ms', 25], ['peakDeg', 'Widest slide angle', 'deg', 4], ['holdDeg', 'Slide angle held', 'deg', 3], ['slowG', 'Slows him in a slide', 'g', 0.03], ['backMs', 'Straight again after letting go', 'ms', 60], ['lostPct', 'Slides far off balance', '%', 10], ['fadePct', 'Sixth slide in a row weaker than the first', '%', 5],
  ['shimmyDeg', 'Shimmy on bad pavement, about 22 mph', 'deg/s', 0.6], ['dirtMph', 'After 30 s down a dirt road, 7 % hill', 'mph', 0.5],
  ['wobble45Pct', 'Wobble left after 3 s at 45 mph', '%', 10], ['wobbleMph', 'Wobbles by itself from', 'mph', 5],
].map(([key, name, unit, feel]) => ({ key, name, unit, feel }));
