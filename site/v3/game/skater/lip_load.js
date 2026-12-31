/* Where the load of a wheel sits across its width while a corner leans on it: the lip that leads is pressed hard and the other one lifts off.
     const L = lipStrips(sectionOf(wheels))                        once for a set of wheels
     lipLoad(L, gone, E, load, q, out, share)                      each time it is asked, about 2 microseconds; fills share[STRIPS]
   The gear bench solves this in 3D, minutes for one push (tools/gear-lab/wheel3d.mjs). Here each strip across the wheel is a spring on the core, softer where no core is under it, and the side force tips the whole row
   until the load's middle has moved as far as in the solves. LIP is fitted to thirteen of its solved wheels and to fourteen with cores of other sizes and places (tools/gear-lab/tables/core_strips.json): a strip is off by 2 % of the wheel's load on average, the leading third of the wheel by up to 10 % (tests_js/game/lip_load.test.mjs).
   Worn ones follow from the same springs with less urethane. They were not fitted, and solving eight wheels, six of them worn, (tools/gear-lab/tables/worn_strips.json) puts their leading third within 8 % of what this gives.
   What it is for: how the lips wear, and how much each of them carries. The ride's grip does not read it: in the bench moving load to a lip changes grip by a percent.
   No DOM, no allocation while riding, deterministic. */
import { clamp } from '../core/dmath.js';
import { reachAt } from './wheel_wear.js';

const MM = 0.001;
/** Widths of the strips as parts of the whole wheel, from the inner edge (the board's side) to the outer one: finer at the edges, where the load of a leading lip changes within a few mm. */
export const WIDTHS = [0.04, 0.05, 0.07, 0.09, 0.11, 0.14, 0.14, 0.11, 0.09, 0.07, 0.05, 0.04];
export const STRIPS = WIDTHS.length;
/** hard: a strip's push for its sink (mm^1.5) on `deep` mm of urethane, in units of its stiffness. hang: how fast a lip with no core under it goes soft; the one that leads is backed by the urethane pushed under it and stays firm.
    lever: how far the load's middle moves toward the lip that leads, for a side force as large as the load, as a part of the urethane's depth. The road pushes at the running surface and the core holds at the other end, so a wheel on a small core
    leans on its lip more than one on a big core, and a worn one less than a new one. */
export const LIP = { hard: 0.324, deep: 18, hang: 8.69, lever: 0.422 };
/** Stiffness of urethane (MPa) by its hardness, Gent's relation, as in tools/gear-lab/urethane.mjs. */
export const stiffOf = (duroA) => { const s = clamp(duroA, 40, 98); return 0.0981 * (56 + 7.62336 * s) / (0.137505 * (254 - 2.54 * s)); };

/** A new wheel cut into strips. S: its cut (sectionOf in wheel_wear.js). y: mm from the wheel's middle, + inner side; w: mm wide; drop: mm the new outline stands back there; ring: mm of urethane under it when new; over: mm it lies out past the core;
    wall: mm that can go until the side wall is reached and the strip is no more. */
export function lipStrips(S) {
  const whole = 2 * S.half / MM, flat = (S.half - S.side) / MM, r = S.lip / MM, deep = (S.R - S.rc) / MM, L = { y: [], w: [], drop: [], ring: [], over: [], wall: [] }; let at = whole / 2;
  for (const part of WIDTHS) {
    const w = part * whole, y = at - w / 2, side = y > 0 ? 0 : 1, a = Math.abs(y), u = clamp((a - flat) / (S.side / MM), 0, 1), drop = r * (1 - Math.sqrt(1 - u * u)), core = S.core[side] / MM - 0.5; at -= w;
    let lo = drop, hi = deep; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (reachAt(S, side, S.R - m * MM) / MM >= a) lo = m; else hi = m; }
    L.y.push(y); L.w.push(w); L.drop.push(drop); L.ring.push(deep - drop); L.over.push(Math.max(0, a - core)); L.wall.push(lo >= deep - 1e-4 ? 1e9 : lo);
  }
  return L;
}

const k = new Float64Array(STRIPS), low = new Float64Array(STRIPS), sums = new Float64Array(5);
/* load, its moment and their slopes with the row sunk by d (mm) and tipped by t */
function press(L, d, t) {
  let F = 0, M = 0, a = 0, b = 0, c = 0;
  for (let i = 0; i < STRIPS; i++) { const y = L.y[i], h = d - low[i] + t * y; if (h > 0 && k[i] > 0) { const s = k[i] * Math.sqrt(h), f = s * h; F += f; M += f * y; a += s; b += s * y; c += s * y * y; } }
  sums[0] = F; sums[1] = M; sums[2] = 1.5 * a; sums[3] = 1.5 * b; sums[4] = 1.5 * c;
}
/** gone: m worn off each strip, straight down from the new wheel's outline (null: a new wheel). E: MPa (stiffOf). load: N. q: side force over load, + where the road pushes the running surface toward the board, as on the outside wheels of a turn.
    out: m the truck leaning over moves the load outward besides (`arm` of spreadLoad in board_sim.js, + toward the outer edge). Fills share: what part of the load each strip carries, 1 in all, 0 where nothing touches. */
export function lipLoad(L, gone, E, load, q, out, share) {
  const F = Math.max(1, load) / E, lean = clamp(q, -1.2, 1.2); let top = 1e9, all = 0, inner = -1e9, outer = 1e9, deep = 0;
  for (let i = 0; i < STRIPS; i++) {
    const g = gone ? gone[i] / MM : 0, off = L.drop[i] + g, t = Math.max(0.3, L.ring[i] - g), hang = L.over[i] / t; low[i] = off;
    k[i] = off > L.wall[i] ? 0 : L.w[i] * LIP.hard * LIP.deep / t / (1 + LIP.hang * Math.max(0, 1 + (L.y[i] > 0 ? lean : -lean)) * hang * hang);
    if (k[i] > 0) { if (off < top) top = off; if (t > deep) deep = t; all += k[i]; }
  }
  if (!(all > 0)) { for (let i = 0; i < STRIPS; i++) share[i] = L.w[i] / (L.y[0] * 2 + L.w[0]); return share; }
  for (let i = 0; i < STRIPS; i++) if (k[i] > 0 && low[i] < top + 3) { inner = Math.max(inner, L.y[i]); outer = Math.min(outer, L.y[i]); }
  // straight down first: where its middle is with nothing leaning on it
  let d = top + 6, t = 0; for (let n = 0; n < 12; n++) { press(L, d, 0); const e = sums[0] - F; if (Math.abs(e) < 1e-4 * F) break; d = Math.max(top + 1e-3, d - e / sums[2]); }
  const M = clamp(sums[1] / sums[0] - LIP.lever * deep * lean - out / MM, outer * 0.95 + inner * 0.05, inner * 0.95 + outer * 0.05) * F;
  // then tipped until it is where the side force has moved it
  for (let n = 0; n < 24; n++) {
    press(L, d, t); const e = F - sums[0], m = M - sums[1]; if (Math.abs(e) < 1e-3 * F && Math.abs(m) < 0.02 * F) break;
    const a = sums[2] + 1e-9, b = sums[3], c = sums[4] + 1e-6, det = Math.max(1e-9, a * c - b * b), dd = (c * e - b * m) / det, dt = (a * m - b * e) / det, most = Math.max(Math.abs(dd) / 1.5, Math.abs(dt) / 0.06, 1); d += dd / most; t += dt / most;
  }
  const sum = sums[0] || 1; for (let i = 0; i < STRIPS; i++) { const h = d - low[i] + t * L.y[i]; share[i] = h > 0 && k[i] > 0 ? k[i] * h * Math.sqrt(h) / sum : 0; }
  let s = 0; for (let i = 0; i < STRIPS; i++) s += share[i]; for (let i = 0; i < STRIPS; i++) share[i] /= s || 1; return share;
}
