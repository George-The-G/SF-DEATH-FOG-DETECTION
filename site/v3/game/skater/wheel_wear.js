/* A workshop board's wheels as they wear down: how many mm are gone, from which edge, the flat spots, and what kind of wheel is left. Pure arithmetic, deterministic, no DOM.
     sectionOf(wheels)            the wheel cut through its axle: how far its urethane reaches to either side at each height over the axle
     profileOf(section, in, out)  what is left with so much gone at the inner and the outer edge: radius, contact width, how round and how undercut the edges are, how deep the urethane is over the core
     wearWheel(...)               one step of the ride: scrapes urethane off where the load presses, stops a wheel that slides square to its path, and burns a flat into it
   Why a worn wheel rides otherwise: nothing here says "worn wheels grip less". hardware.js (wornWheel) makes a wheel of the measures that are left and rides that. George, 2026-12-31: "Some wheels get very lippy when you finish the round lip and the curve down into the core becomes similar to a small diameter sharp lipped wheel". So:
     round lips       wear away first, and while they do the contact gets wider: up to the whole width of the wheel
     past the lips    the running surface cuts the side wall. Its edge is sharp, and the wall runs back under it to the core: a thin lip. From there the contact gets narrower again, on an ever smaller wheel
     thin urethane    gives less and warms faster (warm_wheels.js), and wears faster for it. Its lips have too little left under them to bend and bite. From about 6 mm down it can no longer sink round the stones of the road: it holds less with every mm, slides like ice and lets go at a smaller angle, more suddenly
     the core         hard plastic: it hardly holds at all, and hardly wears
     coning           a leaning truck presses one edge harder, so that edge goes first, until the cone it makes carries less there
   Its surface. New it is smooth. Slides sand it, as coarse as the road is: a fine road leaves it nearly smooth, broken pavement and dirt leave it pitted. The newest wear covers what was there. For the eye only: what it does to grip nobody measured.
   Flat spots. A wheel stops turning when the road's pull round its axle is too weak to roll it: near 90 degrees. All the wear then goes into one place. Once it has a flat, it has to climb over the flat's edge to roll, so it catches on it at a smaller angle than a round one stops at, and lets go again later: a flat asks for more of the same. It thumps with every turn, tips the axle, and goes only as the rest of the wheel is slid down to it.
   One flat a wheel is kept: a round one that stops anywhere starts one there, one with a flat stops on it.
   [ASSUMED] all of WEAR: nobody measured how fast. At `pace` 1 it is meant to be true to life: a few hundred big slides from new to the core. */
import { PI, sin, pow, clamp } from '../core/dmath.js';

const MM = 0.001;
export const WEAR = {
  pace: 3,             // the round wheel wears this many times as fast as in life [George to choose]
  rate: 0.25e-9,       // m3 of usual urethane (80A) lost for each joule rubbed off on good pavement: between abrasion tests of urethane on sandpaper (0.1 to 0.2 mm3) and sets that are gone after a few hundred slides (0.5)
  soft: 0.022,         // more of it per point softer than 80A
  heat: 0.012,         // more per degree C that the surface is warmer than the air
  rough: 1.5,          // more on bad pavement, times its short bumps
  core: 0.12,          // the plastic wears this much as fast
  spare: 3 * MM,       // of the core that can be skated away before the bearing seat
  cone: 2 * MM,        // that much more gone at one edge takes all the extra load off it
  bite: 1.5 * MM,      // urethane thinner than this lets the core be felt
  thin: 6 * MM,        // urethane thinner than this can no longer sink round the stones of the road (George, 2026-12-31: close to the core "less controllable and a bit more icy")
  ice: 0.75,           // that much of the way to the bare core's grip it gets by that alone
  sand: 0.12 * MM,     // so much has to go before the surface looks like the road that wore it
  patch: 22 * MM,      // length of the contact under a round wheel
};
export const FLAT = {
  pace: 1,             // a flat is burnt this many times as fast as in life
  stop: 0.03,          // of its load: the pull it takes to keep a round, sliding wheel turning
  still: 0.02,         // J, the spin a round one can have and still be stopped
  spin: 0.62,          // of mass times radius squared: how heavy a wheel is to turn
  lets: 1.15,          // times the pull that stops it sets it rolling again
  lost: 0.5,           // of the energy of each thump that is gone
  most: 6 * MM,
};
/** What the plastic core holds on pavement. */
export const CORE = { muPeak: 0.40, muSlideBase: 0.30, alphaPeakRad: 0.075, loadExp: 0.05, hystDrop: 0.24, thermalSoft: 0.08, crr: 0.0012, spread: [0.25, 0.5, 0.25] };

// @sec: the cut
/** How the side runs from lip to core: 1 straight, so thin right behind the lip; more, a full shoulder that turns in late [ASSUMED from pictures of such wheels]. */
const WALL = { square: 1.5, thin_square: 1.15, beveled: 1.9, round: 2.3 };
/** From the board page's wheel (mm) to its cut (m), sides counted from the middle of the wheel. core: where its core reaches to on the inner and the outer side. */
export function sectionOf(w) {
  const wide = Math.max(w.width, w.patch), R = w.dia / 2, rc = Math.min(w.coreDia / 2, R - 5), cw = Math.min(w.coreW, wide - 2), off = -(w.core / 100) * Math.max(0, (wide - cw) / 2 - 1);
  return { R: R * MM, rc: rc * MM, half: wide / 2 * MM, side: Math.max(0.5, (wide - w.patch) / 2) * MM, lip: Math.min(Math.max(0.6, w.lipR), (R - rc) * 0.6) * MM, round: w.lipR * MM, core: [Math.min(wide / 2, cw / 2 - off + 0.5) * MM, Math.min(wide / 2, cw / 2 + off + 0.5) * MM], wall: WALL[w.lip] ?? 1.9 };
}
/** How far the wheel reaches (m) from its middle to one side (0 inner, 1 outer) at radius r. */
export function reachAt(S, side, r) {
  const at = S.R - S.lip, c = S.core[side]; if (r <= S.rc) return c;
  if (r > at) { const u = Math.min(1, (r - at) / S.lip); return S.half - S.side * (1 - Math.sqrt(Math.max(0, 1 - u * u))); }
  return c + (S.half - c) * (1 - pow(clamp(1 - (r - S.rc) / (at - S.rc), 0, 1), S.wall));
}
/** Most that can go at an edge, m. */
export const deepest = (S) => S.R - S.rc + WEAR.spare;
/** What is left with `din` and `dout` m gone at the inner and outer edge.
    radius: in the middle of the contact. wide: the contact. lipR: how round its edges still are (mm). thin: 0 a square edge, 1 one as undercut as a thin race lip. ring: urethane left over the core. icy: 0 to 1, how much of that is too thin to grip as urethane does. core: 0 to 1, how much of the contact is plastic or as good as. */
export function profileOf(S, din, dout) {
  const d = [din, dout], r = d.map((v) => S.R - v), ring = r.map((v) => Math.max(0, v - S.rc)), reach = r.map((v, i) => reachAt(S, i, v)), left = d.map((v) => clamp(1 - v / S.lip, 0, 1));
  const under = r.map((v, i) => (left[i] > 0 ? 0 : clamp((reach[i] - reachAt(S, i, v - 1 * MM)) / MM / 0.7, 0, 1))), less = (over) => ring.map((v) => { const u = clamp(1 - v / over, 0, 1); return u * u * (3 - 2 * u); }), felt = less(WEAR.bite), icy = less(WEAR.thin), bends = clamp((ring[0] + ring[1]) / 2 / WEAR.thin, 0, 1);
  return { radius: (r[0] + r[1]) / 2, wide: reach[0] + reach[1], lipR: S.round / MM * (left[0] + left[1]) / 2, thin: (under[0] + under[1]) / 2 * bends, icy: (icy[0] + icy[1]) / 2, ring: (ring[0] + ring[1]) / 2, core: (felt[0] + felt[1]) / 2, reach, gone: (din + dout) / 2, cone: dout - din };
}
/** The same in words for a page: what kind of wheel it has become. */
export const kindOf = (S, p) => (p.core > 0.95 ? 'cored' : p.core > 0.02 ? 'core' : p.ring < 5 * MM ? 'thin' : p.gone < 0.2 * MM ? 'new' : p.gone < S.lip ? 'lips' : 'sharp');

// @sec: what a ride keeps, wheel by wheel
/** Six numbers a wheel: m gone at the inner and the outer edge, how deep the flat is (m), how far past it the wheel stands (rad), 1 while it does not turn, and how coarse its surface is, 0 smooth to 1 pitted. */
export const EACH = 6, IN = 0, OUT = 1, DEPTH = 2, TURN = 3, STOPPED = 4, COARSE = 5;
/** How coarse a road sands a wheel, by its short bumps (`fine` in world/pave.js) [ASSUMED]. */
export const gritOf = (fine) => clamp(0.22 + 1.1 * fine, 0, 1);
/** Half the angle a flat of depth f takes up on a wheel of radius r. */
const halfFlat = (f, r) => Math.sqrt(2 * f / r);
/** m that the axle is lower than on a round wheel, on average while the wheel turns from a to a + da (rad past the middle of its flat). */
export function lowered(f, r, a, da) {
  if (!(f > 0)) return 0; const h = halfFlat(f, r), whole = (x) => { const n = Math.floor((x + PI) / (2 * PI)), y = clamp(x - n * 2 * PI, -h, h); return n * (4 / 3) * h + y - y * y * y / (3 * h * h); }; // the area under 1 - (x/h)^2, once each time round
  return Math.abs(da) < 1e-6 ? f * Math.max(0, 1 - clamp(a, -h, h) * clamp(a, -h, h) / (h * h)) * (Math.abs(a) < h ? 1 : 0) : f * (whole(a + da) - whole(a)) / da;
}
/** How much harder a wheel with a flat of depth f rolls, of its load. */
export const dragOf = (f, r) => FLAT.lost * f / (2 * PI * r);
/** One step of h seconds for one wheel. w: its six numbers begin at used[o]. S, p: its cut and what is left of it. rub: W rubbed off on the road. outer: 0 to 2, how much of the load is at the outer edge, 1 is even.
    slides: past its limit. mu: what it holds there. roll, v: m/s along the way it rolls and in all. n: N. mass: kg. warm: C. Gives back the m3 it left on the road. */
export function wearWheel(used, o, S, p, { rub, outer, slides, mu, roll, v, n, mass, warm, duro, fine, h }) {
  const r = Math.max(S.rc, p.radius), f = used[o + DEPTH], plastic = p.core, share = v > 0.1 ? Math.abs(roll) / v : 1, energy = 0.5 * FLAT.spin * mass * roll * roll;
  /* does it turn? */
  const edge = f > 0 ? halfFlat(f, r) : 0, hold = FLAT.stop + edge, pull = mu * share;
  if (used[o + STOPPED]) { if (!slides || v < 0.4 || pull > hold * FLAT.lets) used[o + STOPPED] = 0; }
  else if (slides && v > 0.8 && pull < hold && energy < FLAT.still + n * f) {
    const a = used[o + TURN]; if (Math.abs(a) < edge + 0.1 || pull < FLAT.stop) { used[o + STOPPED] = 1; used[o + TURN] = 0; } // one with a flat rolls on until it lies on it, and one that hardly rolls is dragged round to it
  }
  const still = used[o + STOPPED] === 1;
  /* what comes off */
  const lost = WEAR.rate * Math.max(0.3, 1 + WEAR.soft * (80 - duro)) * (1 + WEAR.heat * Math.max(0, warm)) * (1 + WEAR.rough * fine) * (1 - plastic * (1 - WEAR.core)) * rub * h, most = deepest(S);
  if (still) {
    const long = Math.max(WEAR.patch, 2 * edge * r), room = Math.min(FLAT.most, Math.max(0, most - Math.max(used[o + IN], used[o + OUT])));
    used[o + DEPTH] = Math.min(room, f + FLAT.pace * lost / (p.wide * long));
  } else {
    const d = WEAR.pace * lost / (2 * PI * r * p.wide), q = clamp(outer - p.cone / WEAR.cone, 0, 2), a = used[o + IN], b = used[o + OUT]; used[o + IN] = Math.min(most, a + d * (2 - q)); used[o + OUT] = Math.min(most, b + d * q);
    if (f > 0) used[o + DEPTH] = Math.max(0, f - (used[o + IN] - a + used[o + OUT] - b) / 2); // its floor stays where it is while the rest comes down to it
    let t = used[o + TURN] + roll / r * h; t -= 2 * PI * Math.floor((t + PI) / (2 * PI)); used[o + TURN] = t;
  }
  const off = lost * (still ? 1 : WEAR.pace) / (2 * PI * r * p.wide), k = off / (off + WEAR.sand); used[o + COARSE] += (gritOf(fine) - used[o + COARSE]) * k; // what came off, spread over the whole wheel
  return lost;
}

/** Points of the cut for drawing, mm: [radius, how far out], from the inner side of the core over the running surface to the outer side. n: steps a side. */
export function outline(S, din = 0, dout = 0, n = 14) {
  const side = (i, d) => { const top = Math.max(S.rc - WEAR.spare, S.R - d), lip = S.R - S.lip, at = []; for (let k = 0; k <= n; k++) at.push(S.rc + (Math.min(lip, top) - S.rc) * k / n); if (top > lip) for (let k = 1; k <= n; k++) at.push(lip + (top - lip) * sin(PI / 2 * k / n)); if (top < S.rc) at.length = 0, at.push(top); return at.map((r) => [r / MM, (i ? 1 : -1) * reachAt(S, i, r) / MM]); };
  const inner = side(0, din); return Object.assign([...inner, ...side(1, dout).reverse()], { half: inner.length }); // half: where the outer side begins; a cone has more points on one side than on the other
}
