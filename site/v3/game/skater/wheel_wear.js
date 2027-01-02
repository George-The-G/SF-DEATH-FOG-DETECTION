/* A workshop board's wheels as they wear down: how many mm are gone, from which edge, the flat spots, and what kind of wheel is left. Pure arithmetic, deterministic, no DOM.
     A wheel's wear is kept in twelve strips across it, finer at the edges (lip_load.js), so each part of a lip goes by the load it carried.
     sectionOf(wheels)            the wheel cut through its axle: how far its urethane reaches to either side at each height over the axle
     profileOf(section, in, out, strips)  what is left: radius, contact width, how round and how undercut the edges are, how deep the urethane is over the core
     wearWheel(...)               one step of the ride: scrapes urethane off where the load presses, stops a wheel that slides square to its path, and burns a flat into it
   Why a worn wheel rides otherwise: nothing here says "worn wheels grip less". hardware.js (wornWheel) makes a wheel of the measures that are left and rides that. George, 2026-12-31: "Some wheels get very lippy when you finish the round lip and the curve down into the core becomes similar to a small diameter sharp lipped wheel". So:
     round lips       wear away first, and while they do the contact gets wider: up to the whole width of the wheel
     past the lips    the running surface cuts the side wall. Its edge is sharp, and the wall runs back under it to the core: a thin lip. From there the contact gets narrower again, on an ever smaller wheel
     thin urethane    gives less and warms faster (warm_wheels.js), and wears faster for it. Its lips have too little left under them to bend and bite. From about 6 mm down it can no longer sink round the stones of the road: it holds less with every mm, slides like ice and lets go at a smaller angle, more suddenly
     the core         hard plastic: it hardly holds at all, and hardly wears
     leading lips     a sliding wheel leans on the lip that leads: in a hard slide a third to a half of the load sits on it and the few mm beside it, and the other lip is off the road (lip_load.js). So lips go long before the middle does, by which way he slides and how his trucks lean, and a wheel that was slid one way only becomes a cone. What a worn part no longer carries, its neighbor does, which is why wheels don't wear into any shape
   Its surface. New it is smooth. Slides sand it, as coarse as the road is: a fine road leaves it nearly smooth, broken pavement and dirt leave it pitted. The newest wear covers what was there. For the eye only: what it does to grip nobody measured.
   Flat spots. A wheel stops turning when the road's pull round its axle is too weak to roll it: near 90 degrees. All the wear then goes into one place. Once it has a flat, it has to climb over the flat's edge to roll, so it catches on it at a smaller angle than a round one stops at, and lets go again later: a flat asks for more of the same. It thumps with every turn, tips the axle, and goes only as the rest of the wheel is slid down to it.
   Several flats a wheel: one that stops near a flat settles on it and makes it deeper; one that stops elsewhere, held dead square, starts another one there, up to FLATS. What they do to the ride: wheel_round.js.
   [ASSUMED] all of WEAR: nobody measured how fast. At `pace` 1 it is meant to be true to life: a few hundred big slides from new to the core. */
import { PI, sin, pow, clamp } from '../core/dmath.js';
import { STRIPS, LIP, lipStrips, lipLoad, stiffOf } from './lip_load.js';

const MM = 0.001;
export const WEAR = {
  pace: 1,             // the round wheel wears this many times as fast as in life. Was 3 until George, 2027-01-02: "wheels wear out too soon"
  rate: 0.25e-9,       // m3 of usual urethane (80A) lost for each joule rubbed off on good pavement: between abrasion tests of urethane on sandpaper (0.1 to 0.2 mm3) and sets that are gone after a few hundred slides (0.5)
  soft: 0.022,         // more of it per point softer than 80A
  heat: 0.012,         // more per degree C that the surface is warmer than the air
  rough: 1.5,          // more on bad pavement, times its short bumps
  core: 0.12,          // the plastic wears this much as fast
  spare: 3 * MM,       // of the core that can be skated away before the bearing seat
  sinks: 0.6 * MM,     // how far a new wheel goes in under him: what stands back less than that from the part that stands out most still touches the road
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
  apart: 0.1,          // rad from a flat's edge from which it still settles on it
  most: 6 * MM,
};
/** Three changes from the review of the urethane (docs/game/URETHANE.md), for workshop boards. `scrub` and `holds` are on since George chose the wheels that match the physics (2027-01-02, online number 23). All at 0 is the ride before that, bit for bit; the playground's Compare tab shows it beside this one.
    scrub: a wheel that grips only smears with the back of its contact, so a joule rubbed off there takes little urethane and draws no line. Share of it, 0 to 1
    fresh: what sliding does to the surface is rolled out of the contact within one turn of the wheel, not after so many tenths of a second. 0 or 1. Off: riding switch he was thrown off two to three times as often with it, and the recorded slides don't ask for it. Try it again once his body has practised on these wheels
    holds: past its limit a wheel holds on as the gear bench solves it (HOLDS), instead of letting go within a few degrees at any speed. 0 or 1 */
export const THANE = { scrub: 1, fresh: 0, holds: 1 };
/** Where a wheel has lost half of what it loses between its limit and sliding: `at` times its limit's slip angle under `load` N at `v` m/s; sooner the faster, to the power `slows`, later with load, to the power 1/3.
    across: past 45 degrees the sliding grip falls by this share for each radian further. All read off the bench's wheel (tools/gear-lab) at 3 to 25 m/s, 120 to 400 N and 73A to 88A; the recorded slides agree with the shape (tools/physics-bench/slope.mjs). How high the whole curve lies rests on a wheel's rebound, which for them is a guess. */
export const HOLDS = { at: 4.15, load: 233, v: 10, slows: 0.56, across: 0.33 };
/** That angle for a wheel under n N at v m/s, in times its limit's slip angle. */
export const holdsTo = (n, v) => Math.max(1.3, HOLDS.at * pow(n / HOLDS.load, 1 / 3) * pow(HOLDS.v / Math.max(3, v), HOLDS.slows));
/** How much of the contact slides at `util` times the slip angle of the limit, against a full slide [fitted to the gear bench's usual wheel, 5 to 15 m/s: 0.05 at 0.6, 0.12 at 0.95, 0.5 at 2.3, all of it from 5.8 on]. */
export const slidShare = (util) => { const q = util * util; return Math.min(1, 1.25 * q / (q + 8.4)); };
/** What the plastic core holds on pavement. */
export const CORE = { muPeak: 0.40, muSlideBase: 0.30, alphaPeakRad: 0.075, loadExp: 0.05, hystDrop: 0.24, thermalSoft: 0.08, crr: 0.0012, spread: [0.25, 0.5, 0.25] };

// @sec: the cut
/** How the side runs from lip to core: 1 straight, so thin right behind the lip; more, a full shoulder that turns in late [ASSUMED from pictures of such wheels]. */
export const WALL = { square: 1.5, thin_square: 1.15, beveled: 1.9, round: 2.3 };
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
/** The strips of a cut, worked out once. */
export const stripsOf = (S) => (S.strips ||= lipStrips(S));
/** m gone off each strip of a wheel: what was worn straight across before there were strips, `din` at the inner and `dout` at the outer edge from its full height, and what went since, strip by strip (`strips`, m, from `at`). Fills `gone`. */
export function goneOf(S, din, dout, strips, at, gone) {
  const L = stripsOf(S), half = S.half / MM, most = deepest(S); for (let i = 0; i < STRIPS; i++) { const u = 0.5 - 0.5 * L.y[i] / half; gone[i] = Math.max(0, Math.min(most - L.drop[i] * MM, Math.max(0, din + (dout - din) * u - L.drop[i] * MM) + (strips ? strips[at + i] : 0))); } return gone;
}
const goneA = new Float64Array(STRIPS), NEW = new WeakMap();
/* how firm each strip still stands and how far back, mm: a lip with little urethane left and no core under it folds, and one worn past the side wall is gone */
const firm = new Float64Array(STRIPS), back = new Float64Array(STRIPS), NEEDS = new WeakMap();
function standing(L, gone) { let top = 1e9; for (let i = 0; i < STRIPS; i++) { const off = L.drop[i] + gone[i] / MM, hang = L.over[i] / Math.max(0.3, L.ring[i] - gone[i] / MM); back[i] = off; firm[i] = off > L.wall[i] ? 0 : L.w[i] / (1 + LIP.hang * hang * hang); if (firm[i] > 0 && off < top) top = off; } return top; }
/* mm it sinks in until it carries what a new wheel does: a cone or a ridge goes in deeper than a flat wheel */
const carried = (d) => { let sum = 0; for (let i = 0; i < STRIPS; i++) { const h = d - back[i]; if (h > 0) sum += firm[i] * h * Math.sqrt(h); } return sum; };
/* the contact of a wheel whose strips stand back by drop + gone: from where to where (mm, inner side +), how far back that is (mm), and what is left of a rounding at either edge, as the radius it would have (mm) */
function contactOf(S, gone) {
  const L = stripsOf(S), n = STRIPS, half = S.half / MM; let F = NEEDS.get(L); if (!F) NEEDS.set(L, F = (standing(L, new Float64Array(n)), carried(WEAR.sinks / MM)));
  const top = standing(L, gone); let lo = 0, sinks = 25; for (let k = 0; k < 24; k++) { const m = (lo + sinks) / 2; if (carried(top + m) < F) lo = m; else sinks = m; }
  const on = (i) => firm[i] > 0 && back[i] - top < sinks; let mean = 0, sum = 0, first = -1, last = -1; for (let i = 0; i < n; i++) if (on(i)) { mean += firm[i] * (back[i] - top); sum += firm[i]; if (first < 0) first = i; last = i; }
  const end = (i, step) => { const sign = step < 0 ? 1 : -1, next = i + step; let y = half; if (next >= 0 && next < n) y = firm[next] > 0 ? sign * (L.y[i] + (L.y[next] - L.y[i]) * clamp((sinks - back[i] + top) / Math.max(1e-6, back[next] - back[i]), 0, 1)) : sign * L.y[i] + L.w[i] / 2; return Math.min(y, reachAt(S, step < 0 ? 0 : 1, S.R - back[i] * MM) / MM); };
  /* a circle that has fallen by D at x from its end, seen from the strips beside it: a cone is no rounding */
  const round = (i) => { const s = i ? -1 : 1, D = Math.max(0, back[i] - Math.min(back[i + s], back[i + 2 * s], back[i + 3 * s])), x = L.w[i] / 2; return D < 1e-6 || !(firm[i] > 0) ? 0 : D + Math.sqrt(2 * D * x) + x * Math.min(1, 5 * D / x); };
  return { a: end(first, -1), b: end(last, 1), back: top + mean / sum, top, sinks, touches: Array.from({ length: n }, (_, i) => (on(i) ? firm[i] : 0)), round: [round(0), round(n - 1)] };
}
/** What is left of a wheel worn as goneOf tells it.
    radius: in the middle of the contact. wide: the contact. lipR: how round its edges still are (mm). thin: 0 a square edge, 1 one as undercut as a thin race lip. ring: urethane left over the core. icy: 0 to 1, how much of that is too thin to grip as urethane does. core: 0 to 1, how much of the contact is plastic or as good as. */
export function profileOf(S, din, dout, strips = null, at = 0) {
  const L = stripsOf(S), gone = goneOf(S, din, dout, strips, at, goneA); let was = NEW.get(S); if (!was) NEW.set(S, was = contactOf(S, new Float64Array(STRIPS)));
  const c = contactOf(S, gone), lip = S.lip > 0 ? clamp(1 - c.top * MM / S.lip, 0, 1) : 0, /* what the cut has not reached yet of the rounding it was made with; or rounded off by the slides since */ edge = [0, 1].map((k) => (was.round[k] > 0.3 ? Math.max(lip, Math.min(1, c.round[k] / was.round[k])) : Math.min(1, c.round[k] / 9))), left = (edge[0] + edge[1]) / 2, square = was.round[0] <= 0.3;
  const lipR = square ? Math.max(S.round / MM * lip, 9 * left) : S.round / MM * left, more = square ? 0 : left; // how much of what a new wheel's rounding takes from its contact it still takes
  const radius = S.R - (c.back - was.back * more) * MM, wide = (c.a + c.b - (was.a + was.b) * more) * MM + 2 * (S.half - S.side) * more, inner = Math.max(S.rc - WEAR.spare, S.R - c.back * MM);
  const under = [0, 1].map((k) => { const v = Math.max(S.rc, inner); return clamp((reachAt(S, k, v) - reachAt(S, k, v - 1 * MM)) / MM / 0.7, 0, 1) * (1 - edge[k]) * (S.R - v > S.lip * 0.98 || square ? 1 : 0); });
  let ring = 0, icy = 0, felt = 0, sum = 0; const less = (v, over) => { const u = clamp(1 - v / over, 0, 1); return u * u * (3 - 2 * u); };
  for (let i = 0; i < STRIPS; i++) { const w = c.touches[i], v = Math.max(0, S.R - S.rc - (L.drop[i] * MM + gone[i])); if (!w) continue; sum += w; ring += w * v; icy += w * less(v, WEAR.thin); felt += w * less(v, WEAR.bite); }
  ring = Math.max(0, Math.min(S.R - S.rc, radius - S.rc)); const bends = clamp(ring / WEAR.thin, 0, 1), half = STRIPS / 2; let a = 0, b = 0; for (let i = 0; i < half; i++) { a += gone[i] * L.w[i]; b += gone[STRIPS - 1 - i] * L.w[i]; }
  return { radius, wide: Math.max(4 * MM, wide), lipR, thin: (under[0] + under[1]) / 2 * bends, icy: icy / sum, ring, core: felt / sum, reach: [c.a * MM, c.b * MM], gone: S.R - radius, cone: (b - a) / (S.half), round: left };
}
/** The same in words for a page: what kind of wheel it has become. */
export const kindOf = (S, p) => (p.core > 0.95 ? 'cored' : p.core > 0.02 ? 'core' : p.ring < 5 * MM ? 'thin' : p.gone < 0.2 * MM ? 'new' : p.lipR > Math.max(1, 0.2 * S.round / MM) ? 'lips' : 'sharp');

// @sec: what a ride keeps, wheel by wheel
/** What a wheel keeps: m gone at the inner and the outer edge from before wear was kept by strips, or as it was given; how deep the flat is (m), how far the wheel has turned (rad: the place on it that is on the road), 1 while it does not turn, how coarse its surface is, 0 smooth to 1 pitted; from STRIP on the m gone off each strip since; from MORE on the place of the first flat, and depth and place of the others. */
export const IN = 0, OUT = 1, DEPTH = 2, TURN = 3, STOPPED = 4, COARSE = 5, STRIP = 6, MORE = 18, FLATS = 5, EACH = MORE + 1 + 2 * (FLATS - 1); // STRIP + STRIPS is MORE
/** How coarse a road sands a wheel, by its short bumps (`fine` in world/pave.js) [ASSUMED]. */
export const gritOf = (fine) => clamp(0.22 + 1.1 * fine, 0, 1);
/** Where a wheel keeps the depth and the place of its flat k. */
export const deepOf = (k) => (k ? MORE + 2 * k - 1 : DEPTH), placeOf = (k) => (k ? MORE + 2 * k : MORE);
const turned = (a) => a - 2 * PI * Math.floor((a + PI) / (2 * PI));
/** The flats of the wheel whose numbers begin at used[o]: [[deep m, place rad], ...], the deepest first. */
export function flatsOf(used, o) { const L = []; for (let k = 0; k < FLATS; k++) if (used[o + deepOf(k)] > 0) L.push([used[o + deepOf(k)], used[o + placeOf(k)]]); return L.sort((a, b) => b[0] - a[0]); }
/** Half the angle a flat of depth f takes up on a wheel of radius r. */
const halfFlat = (f, r) => Math.sqrt(2 * f / r);
/** m that the axle is lower than on a round wheel, on average while the wheel turns from a to a + da (rad). */
export function lowered(flats, r, a, da) {
  let low = 0, deep = 0; for (const [f, place] of flats) {
    const h = halfFlat(f, r), x = turned(a - place), whole = (x) => { const n = Math.floor((x + PI) / (2 * PI)), y = clamp(x - n * 2 * PI, -h, h); return n * (4 / 3) * h + y - y * y * y / (3 * h * h); }; // the area under 1 - (x/h)^2, once each time round
    low += Math.abs(da) < 1e-6 ? f * Math.max(0, 1 - x * x / (h * h)) : f * (whole(x + da) - whole(x)) / da; deep = Math.max(deep, f);
  }
  return Math.min(low, deep);
}
/** One step of h seconds for one wheel. w: its numbers begin at used[o]. S, p: its cut and what is left of it. rub: W rubbed off on the road. share: what part of the load each strip carries (lipLoad).
    slides: past its limit. mu: what it holds there. roll, v: m/s along the way it rolls and in all. n: N. mass: kg. warm: C. Gives back the m3 it left on the road. */
export function wearWheel(used, o, S, p, { rub, share, slides, mu, roll, v, n, mass, warm, duro, fine, h }) {
  const r = Math.max(S.rc, p.radius), plastic = p.core, rolls = v > 0.1 ? Math.abs(roll) / v : 1, energy = 0.5 * FLAT.spin * mass * roll * roll;
  /* does it turn? */
  const a = used[o + TURN]; let on = -1, gap = 1e9; for (let k = 0; k < FLATS; k++) { const f = used[o + deepOf(k)], d = f > 0 ? Math.abs(turned(a - used[o + placeOf(k)])) - halfFlat(f, r) : 1e9; if (d < gap) { gap = d; on = k; } } if (gap > FLAT.apart) on = -1; // the flat it lies on, or is about to
  const f = on < 0 ? 0 : used[o + deepOf(on)], hold = FLAT.stop + (f > 0 ? halfFlat(f, r) : 0), pull = mu * rolls;
  if (used[o + STOPPED]) { if (!slides || v < 0.4 || pull > hold * FLAT.lets) used[o + STOPPED] = 0; }
  else if (slides && v > 0.8 && pull < hold && energy < FLAT.still + n * f) {
    if (on < 0) { let k = 0; while (k < FLATS && used[o + deepOf(k)] > 0) k++; if (k < FLATS) { on = k; used[o + deepOf(k)] = 1e-7; used[o + placeOf(k)] = a; } } // a new one; with no room for another it is dragged on
    if (on >= 0) { used[o + STOPPED] = 1; used[o + TURN] = used[o + placeOf(on)]; }
  }
  const still = used[o + STOPPED] === 1;
  /* what comes off */
  const lost = WEAR.rate * Math.max(0.3, 1 + WEAR.soft * (80 - duro)) * (1 + WEAR.heat * Math.max(0, warm)) * (1 + WEAR.rough * fine) * (1 - plastic * (1 - WEAR.core)) * rub * h, most = deepest(S);
  if (S.fresh) return lost; // wheels that don't wear: they leave their lines and stay as they are
  if (still) {
    const f = used[o + deepOf(on)], long = Math.max(WEAR.patch, 2 * halfFlat(f, r) * r), room = Math.min(FLAT.most, Math.max(0, p.ring + WEAR.spare));
    used[o + deepOf(on)] = Math.min(room, f + FLAT.pace * lost / (p.wide * long));
  } else {
    const L = stripsOf(S), all = WEAR.pace * lost / (2 * PI * r); for (let i = 0; i < STRIPS; i++) if (share[i] > 0) { const at = o + STRIP + i, u = 0.5 - 0.5 * L.y[i] * MM / S.half, base = Math.max(0, used[o + IN] + (used[o + OUT] - used[o + IN]) * u - L.drop[i] * MM); used[at] = Math.min(Math.max(used[at], most - L.drop[i] * MM - base), used[at] + all * share[i] / (L.w[i] * MM)); }
    for (let k = 0; k < FLATS; k++) { const q = o + deepOf(k); if (used[q] > 0) used[q] = Math.max(0, used[q] - all / p.wide); } // their floors stay where they are while the rest comes down to them
    used[o + TURN] = turned(a + roll / r * h);
  }
  const off = lost * (still ? 1 : WEAR.pace) / (2 * PI * r * p.wide), k = off / (off + WEAR.sand); used[o + COARSE] += (gritOf(fine) - used[o + COARSE]) * k; // what came off, spread over the whole wheel
  return lost;
}

/** The cut for drawing, mm: [radius, how far out] from the inner side of the core over the running surface to the outer side, in three parts: { inner, road, outer }, road being what slides have worn or can. n: steps a side. */
export function cutOf(S, din = 0, dout = 0, strips = null, at = 0, n = 14) {
  const L = stripsOf(S), gone = Array.from({ length: STRIPS }, (_, i) => (strips ? strips[at + i] : 0)), half = S.half / MM, least = (S.rc - WEAR.spare) / MM;
  const goneAt = (y) => { let i = 0; while (i < STRIPS - 2 && y < L.y[i + 1]) i++; return (gone[i] + (gone[i + 1] - gone[i]) * clamp((L.y[i] - y) / (L.y[i] - L.y[i + 1]), 0, 1)) / MM; };
  const high = (y) => { const u = clamp((Math.abs(y) - (S.half - S.side) / MM) / (S.side / MM), 0, 1); return Math.max(least, Math.min(S.R - S.lip * (1 - Math.sqrt(1 - u * u)), S.R - din - (dout - din) * (0.5 - 0.5 * y / half)) / MM - goneAt(y)); };
  const end = (side) => { const sign = side ? -1 : 1; if (high(sign * half) >= (S.R - S.lip) / MM - 1e-6) return half; let lo = 0, hi = half; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (reachAt(S, side, high(sign * m) * MM) / MM >= m) lo = m; else hi = m; } return lo; };
  const a = end(0), b = end(1), m = 4 * n, road = Array.from({ length: m + 1 }, (_, i) => { const y = (a - b) / 2 + (a + b) / 2 * (sin(PI / 2 * clamp(1 - 2 * i / m, -1, 1))); return [high(y), -y]; }); // finer at the edges
  const wall = (side) => { const top = side ? road[m][0] : road[0][0], to = Math.min(top, (S.R - S.lip) / MM), rc = S.rc / MM; return top <= rc ? [] : Array.from({ length: n + 1 }, (_, k) => { const r = rc + (to - rc) * k / n; return [r, (side ? 1 : -1) * reachAt(S, side, r * MM) / MM]; }); };
  return { inner: wall(0), road, outer: wall(1).reverse() };
}
/** The same in one line. */
export const outline = (...a) => { const c = cutOf(...a); return [...c.inner, ...c.road, ...c.outer]; };
/** Fills `share` for a wheel of this cut worn as its numbers at used[o] say. load: N, q: the side force over it, + toward the board, out: m the leaning truck moves the load outward. */
export const loadOn = (S, used, o, duro, load, q, out, share) => lipLoad(stripsOf(S), goneOf(S, used[o + IN], used[o + OUT], used, o + STRIP, goneA), stiffOf(duro), load, q, out, share);
