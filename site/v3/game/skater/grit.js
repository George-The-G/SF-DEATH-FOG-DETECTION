/* Short bumps, as one wheel meets them: broken edges, patches and lumps too short for a street's height to hold. No DOM, deterministic, the same everywhere: it depends on the place alone.
   A street says how much of it there is (`fine`, 1 for the sizes below, world/pave.js). Nothing here lifts the rider: it is what goes on between a wheel and the road, and reaches him through his trucks (board_sim.js).
   All sizes are [ASSUMED]: nobody has measured such a road. */
import { PI, sin, cos, pow } from '../core/dmath.js';

/// waves: length (m), the way they run (rad), height (m). lumps: one to a square of `cell` m where there is one (`many`), from `low` to `high` m high, flat on top for up to `flat` m each way, up to `wide` m to each side.
export const GRIT = { waves: [[0.45, 0.4, 0.0007], [0.31, 1.9, 0.0006], [0.23, 2.6, 0.0005], [0.17, 0.9, 0.0004]], lumps: { cell: 0.25, many: 0.6, low: 0.001, high: 0.005, flat: 0.04, wide: 0.06 } };
const W = GRIT.waves.map(([l, a, h], i) => { const k = 2 * PI / l; return [k * cos(a), k * sin(a), h, 1.7 * i]; }), L = GRIT.lumps;

/** The n-th number from 0 to 1 of the lump in square (i, k). */
const dice = (i, k, n) => { let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(k, 0x165667b1) ^ Math.imul(n + 1, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** The lump in square (i, k) for whoever draws it: { x, z, high, flat, wide } in m, or null where there is none. */
export const lumpAt = (i, k) => (dice(i, k, 0) > L.many ? null : { x: (i + dice(i, k, 1)) * L.cell, z: (k + dice(i, k, 2)) * L.cell, high: L.low + (L.high - L.low) * dice(i, k, 4), flat: L.flat * dice(i, k, 5), wide: L.wide * (0.3 + 0.7 * dice(i, k, 3)) });

/** How stiff urethane of this hardness (Shore A) is, Pa: Gent's rule, held in where it runs away. */
export const young = (duro) => { const s = Math.min(95, Math.max(60, duro)); return 98100 * (56 + 7.62336 * s) / (0.137505 * (254 - 2.54 * s)); };
/** How far (m) a load N presses a wheel into something that touches `long` m of its width: a line of contact, about N / (pi/4 E* long). down: how much this wheel gives, times the usual (hardware.js). */
export const sinks = (duro, N, long, down = 1) => down * N / (0.785 * young(duro) / 0.75 * Math.max(0.008, long));

/** Travelled from u to v past the middle of a lump `h` high and flat for t each way, a wheel of radius R stands this much times metres higher in all. It climbs where its round side meets the edge, so a bigger wheel begins sooner and climbs gentler. */
function under(h, t, R, u, v) {
  const far = Math.sqrt(2 * R * h), side = (a, b) => { // from a to b on one side, both 0 or more
    const lo = Math.min(b, t) - Math.min(a, t), x = Math.min(far, Math.max(0, a - t)), y = Math.min(far, Math.max(0, b - t)); return h * lo + h * (y - x) - (y * y * y - x * x * x) / (6 * R);
  };
  return u >= 0 ? side(u, v) : v <= 0 ? side(-v, -u) : side(0, -u) + side(0, v);
}

/** How much higher (m) than the street's own height a wheel stands, on average, while it goes `go` m from (x, z) along (dx, dz). wheel: { radius, patch, duroA, down }; N: what it carries. */
export function gritUnder(x, z, dx, dz, go, wheel, N) {
  const mx = x + dx * go / 2, mz = z + dz * go / 2; let y = 0; for (const [a, b, h, p] of W) y += h * sin(a * mx + b * mz + p);
  const R = wheel.radius, half = wheel.patch / 2, reach = L.flat + L.wide + half + 0.03, ex = x + dx * go, ez = z + dz * go, c = L.cell;
  const i1 = Math.floor((Math.max(x, ex) + reach) / c), k1 = Math.floor((Math.max(z, ez) + reach) / c); let area = 0;
  for (let i = Math.floor((Math.min(x, ex) - reach) / c); i <= i1; i++) for (let k = Math.floor((Math.min(z, ez) - reach) / c); k <= k1; k++) {
    if (dice(i, k, 0) > L.many) continue;
    const px = (i + dice(i, k, 1)) * c - x, pz = (k + dice(i, k, 2)) * c - z, side = Math.abs(pz * dx - px * dz), wide = L.wide * (0.3 + 0.7 * dice(i, k, 3)), on = Math.min(2 * half, 2 * wide, half + wide - side); if (on <= 0) continue;
    const h = L.low + (L.high - L.low) * dice(i, k, 4) - sinks(wheel.duroA, N, on, wheel.down); if (h <= 0) continue;
    const at = px * dx + pz * dz; area += under(h, L.flat * dice(i, k, 5), R, -at, go - at);
  }
  return y + area / Math.max(go, 1e-6);
}

/** What such a road takes from this wheel, times what it takes from the usual one (72 mm, 78A, 52 mm wide, 225 N): every lump throws the wheel up as steeply as its round side meets it, about m v^2 h / R, and soft urethane swallows part of h. */
const USUAL = { radius: 0.036, patch: 0.052, duroA: 78 };
const thrown = (w, N) => { let sum = 0; for (let i = 0; i < 8; i++) for (let k = 0; k < 4; k++) sum += Math.max(0, L.low + (L.high - L.low) * (i + 0.5) / 8 - sinks(w.duroA, N, Math.min(w.patch, 2 * L.wide * (0.3 + 0.7 * (k + 0.5) / 4)), w.down)); return sum / w.radius; };
export const costOf = (wheel, N = 225) => thrown(wheel, N) / thrown(USUAL, 225);
