/* What a wheel's hardness, rebound, contact width and size do to its grip, taken from the gear bench (tools/gear-lab) in place of the rules in hardware.js.
   The bench works a wheel out offline, far too slowly for a ride; bench_wheels_table.js holds its answers for 540 wheels and this file reads between them.
   Only how a wheel DIFFERS from the usual wheel is taken, never the bench's own level: the usual wheel rides exactly as the rules say, and another wheel's
   limit, stiffness near straight and sliding grip are the usual wheel's times the bench's ratio. Lips stay the rules': the bench cannot show them. So do rolling
   resistance (the bench's is a guess three times the rules', and speeds are fitted to recorded runs with the rules'), how a slide fades with speed, load and warmth.
   No wheel leaves the range the rules allow (WHEEL_RANGE in hardware.js): ratios on top of wide contact and sharp lips would otherwise reach a grip of 1.9.
   No DOM, deterministic (only + - * /, rounding and core/dmath.js). The online server rides the same file. Guide: tools/gear-lab/README.md, "Beside the live game". */
import { pow, clamp } from '../core/dmath.js';
import TABLE from './bench_wheels_table.js';

/** How much of the bench's difference the game takes: 0 none (the rules alone), 1 all of it, between them in proportion.
    One number for every wheel, board and rider. Tools may set it to measure another share; the game never changes it. */
export const BENCH = { share: 0.5 };
/** The usual wheel, which rides the same at every share: the single kick's own, 78A of 70 % rebound, 44 mm of contact on 72 mm (duro in A, rebound 0 to 1, patch and dia in mm).
    The double kick's wheel is within 2 % of it. Why this one: the bench makes lively urethane grip less and dead urethane more, so the kick boards (68 and 70 %) and the race boards (84 and 90 %)
    move against each other whichever wheel is held. The skater's short flicks are tuned on the kick boards and sit at the edge of sliding there: with a 78A wheel of 75 % held, their wheels gripped
    3 to 4 % more and a 60 px flick on the double kick slid 10 times of 24, not 18 (tests_js/game/slide_thumb.test.mjs). So the kick boards keep their grip and the race boards' wheels carry the change. */
export const USUAL = { duro: 78, rebound: 0.7, patch: 44, dia: 72 };

const AX = TABLE.axes, N = AX.length, lo = new Array(N), fr = new Array(N), STRIDE = (() => { const s = new Array(N); let n = 1; for (let k = N - 1; k >= 0; k--) { s[k] = n; n *= AX[k].length; } return s; })();
/** The table's `name` at [duro, rebound, patch, dia], straight between the grid's points; outside the grid the edge holds. */
function at(name, v) {
  const data = TABLE[name];
  for (let k = 0; k < N; k++) { const a = AX[k]; let i = 0; while (i < a.length - 2 && v[k] > a[i + 1]) i++; lo[k] = i; fr[k] = clamp((v[k] - a[i]) / (a[i + 1] - a[i]), 0, 1); }
  let sum = 0;
  for (let c = 0; c < 1 << N; c++) { let w = 1, idx = 0; for (let k = 0; k < N; k++) { const up = (c >> k) & 1; w *= up ? fr[k] : 1 - fr[k]; idx += (lo[k] + up) * STRIDE[k]; } if (w) sum += w * data[idx]; }
  return sum;
}
const where = (w) => [w.duro, w.rebound, w.patch, w.dia];

/** How the bench's wheel w = { duro, rebound, patch, dia } differs from the usual one: { peak, stiff, slide }, each a ratio. */
export function benchRatios(w) {
  const a = where(w), b = where(USUAL);
  return { peak: at('peak', a) / at('peak', b), stiff: at('stiff', a) / at('stiff', b), slide: at('slide', a) / at('slide', b) };
}

/** The `urethane` numbers for the game's wheel { diameter, contactPatch (m), duroA, rebound, lipProfile }: its limit, the slip angle there and its sliding grip.
    byRule: the rules, wheelByRule of hardware.js. range: what the rules allow a wheel, WHEEL_RANGE of hardware.js; without it nothing is held back (for tools).
    Each number is the rules' own times (the bench's over the rules') to the power share: the rules' at 0, the bench's at 1, and at any share exactly the rules' where the two agree,
    as they do for the usual wheel. The bench's is the rules' number for the usual wheel with this wheel's lips, times the bench's ratio.
    The stiffness near straight is not handed over: the rules work it out from the limit and its slip angle, so the curve keeps its shape. The bench's stiffness comes in through that angle
    (the limit over the stiffness; the bench's own angles are read off whole degrees). Sliding grip never passes the limit.
    The bench's sliding ratio is for 10 m/s and goes onto the grip at walking pace; the rules' fade with speed then works on top, so at 10 m/s hardness counts a little more than in the bench (guide). */
export function benchUrethane(wheel, byRule, share = BENCH.share, range = null) {
  const now = byRule({ ...wheel, urethane: null }), base = byRule({ diameter: USUAL.dia / 1000, contactPatch: USUAL.patch / 1000, duroA: USUAL.duro, rebound: USUAL.rebound, lipProfile: wheel.lipProfile, lipR: wheel.lipR, flex: wheel.flex, section: wheel.section });
  const mm = (m) => Math.round(m * 1e6) / 1e3; // to the thousandth of a mm: a 72 mm wheel written 0.07200000000000001 m is the usual wheel, to the last bit
  const r = benchRatios({ duro: now.duroA, rebound: now.rebound, patch: mm(now.patch), dia: mm(now.diameter) });
  const mix = (k, bench) => { const v = now[k] * pow(bench / now[k], share); return range ? clamp(v, range[k][0], range[k][1]) : v; };
  const muPeak = mix('muPeak', base.muPeak * r.peak);
  return { muPeak, alphaPeakRad: mix('alphaPeakRad', base.alphaPeakRad * r.peak / r.stiff), muSlideBase: clamp(mix('muSlideBase', base.muSlideBase * r.slide), 0, muPeak) };
}
