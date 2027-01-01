/* Trucks one can buy, as parts for an own board (open/parts.js). No DOM, deterministic.
     REAL_TRUCKS = [[id, name, part]], the part in the workshop's fields (workshop.js), mm and degrees
   [MEASURED] on real parts by Riot and the riders who measured for it, in inches (rake and hanger in mm): https://riot-mfg.com/riot-truck-database/ , read 2027-01-01. Hanger: kp kingpin to pivot, len and dia of the pivot, off axle offset, rake, gap between the bushings, seat and how deep it is. Baseplate: to from kingpin to the mouth of the pivot cavity along the pivot line (Riot's kpToBp, no height), cav the cavity's width.
   [MAKER] angle: Riot's list has none, so it is that of a plate the truck is sold with. Where there are several (Caliber II and III 44 and 50, Paris 43 and 50, Aera 46 and 50, Skoa 42 and 47, LiteRey 35 to 50), one is taken; the angle slider gives the others at the same height.
   Ride height `up` and bolts to axle `out` (mm): Riot doesn't measure them. [MEASURED] by Nelson Longboards on the whole truck or its forerunner, as in tools/gear-lab/trucks.mjs, and the LiteRey's height by Stoked. All others [GUESS]: the pivot's tip where it is in the measured ones, TIP below the deck and from the bolts. A rear truck that is sold with a front one of another angle stands as high as that one, which takes its riser in; so it goes on without one (putReady in open/parts.js).
   [GUESS] the Paris's seat depth (Riot has a chamfer and 0), the ZM-1's pivot cup (it runs on bearings) and the hardness of every cup: left out, so as usual. Which of Riot's three Rogue V3 baseplates belongs to which Rogue hanger: taken in the order of the list, under 1 mm apart.
   Not in the game: how far the bushings sit off the pivot line (Riot's bias). Under 1.6 mm on all but the Kahalani, 3 mm, which should turn a little less for its lean than it does here (tools/gear-lab/TRUCK.md).
   Left out: Magun 1, because nobody says its angle, and the angle decides how it turns. */
import { sin, cos, PI, clamp } from '../core/dmath.js';

const IN = 25.4, TIP = { down: 10, out: 63 }, r2 = (v) => Math.round(v * 100) / 100;
/* [angle, hanger, rake, kp, len, off, gap, seat, deep, to, cav] of one truck, and its place where it was measured: { up, out } or { like: the front truck it is as high as } */
const ROWS = [
  ['aera-rf1', 'Aera RF-1', [46, 176, 1.3, 1.425, 0.64, 0.625, 0.12, 'cb', 0.085, 1.6, 0.8]],
  ['atlas', 'Atlas Ultralight', [48, 179.5, 2.5, 1.145, 0.638, 0.83, 0.195, 'cb', 0.095, 1.346, 0.818], { up: 63.5, out: 19.8 }],
  ['bear-852', 'Bear Grizzly 852', [52, 180, 3.7, 1.428, 0.52, 0.784, 0.17, 'cb', 0.1325, 1.476, 0.75], { up: 65.4, out: 19.8 }],
  ['bear-g6-f', 'Bear Gen 6 130 front', [50, 130.5, 3.76, 1.409, 0.535, 0.841, 0.148, 'chamfer', 0.1, 1.463, 0.68], { up: 65.4, out: 19.8 }],
  ['bear-g6-r', 'Bear Gen 6 130 back', [30, 130.5, 3.76, 1.409, 0.535, 0.841, 0.148, 'chamfer', 0.1, 1.463, 0.68], { like: 'bear-g6-f' }],
  ['caliber-2', 'Caliber II', [44, 168, 0, 1.52, 0.53, 0.712, 0.195, 'cb', 0.0625, 1.562, 0.7], { up: 60.1, out: 11.9 }],
  ['caliber-3', 'Caliber III raked', [44, 156, 4.9, 1.513, 0.55, 0.655, 0.195, 'cb', 0.06, 1.576, 0.7]],
  ['caliber-3-flat', 'Caliber III rakeless', [44, 156, -0.8, 1.55, 0.53, 0.691, 0.195, 'cb', 0.06, 1.555, 0.7]],
  ['gullwing', 'Gullwing Reverse', [47, 165, 2.5, 1.572, 0.525, 0.831, 0.13, 'cb', 0.09, 1.638, 0.708]],
  ['kahalani', 'Kahalani Cast', [50, 157.3, 0, 1.419, 0.59, 0.696, 0.163, 'chamfer', 0.155, 1.63, 0.703]],
  ['paris-v3', 'Paris V3', [50, 165, 3.4, 1.557, 0.535, 0.719, 0.15, 'chamfer', 1 / IN, 1.6, 0.7], { up: 65.3, out: 24.6 }],
  ['literey', 'Rey LiteRey', [50, 179, -0.1, 1.5, 0.43, 0.709, 0.145, 'cb', 0.09, 1.51, 0.695], { up: 62 }],
  ['rogue-v3-f', 'Rogue V3 front', [50, 145, 4, 1.3, 0.575, 0.696, 0.39, 'flat', 0, 1.361, 0.69]],
  ['rogue-v3-r', 'Rogue V3 back', [40, 145, 4, 1.3, 0.575, 0.696, 0.39, 'flat', 0, 1.361, 0.69], { like: 'rogue-v3-f' }],
  ['rogue-slalom-f', 'Rogue Slalom front', [50, 106, 9, 1.274, 0.582, 0.859, 0.382, 'flat', 0, 1.37, 0.69]],
  ['rogue-slalom-r', 'Rogue Slalom back', [20, 108.5, 7.2, 1.345, 0.582, -0.08, 0.378, 'flat', 0, 1.39, 0.69], { like: 'rogue-slalom-f' }],
  ['zm1-f', 'Rogue ZM-1 front', [55, 98.6, 12, 0.913, 0.41, 0.577, 0.404, 'flat', 0, 0.986, null]],
  ['zm1-r', 'Rogue ZM-1 back', [23, 98.5, 0.471, 0.913, 0.42, -0.075, 0.406, 'flat', 0, 0.992, null], { like: 'zm1-f' }],
  ['skoa', 'Skoa Vapor', [47, 178, 1.7, 1.604, 0.53, 0.365, 0.135, 'cb', 0.095, 1.82, 0.807]],
];
const high = {};
function part(id, [angle, hanger, rake, kp, len, offIn, gap, seat, deep, to, cav], at = {}) {
  const a = (angle * PI) / 180, S = sin(a), C = cos(a), off = offIn * IN, tip = (kp + len) * IN, up = (high[id] = at.up ?? high[at.like] ?? TIP.down + tip * S + off * S + rake * C), out = at.out ?? TIP.out - tip * C - off * C + rake * S;
  /* only where the kingpin's middle sits is known, and `kpb`, `bpa` and `kpo` together say that. So `kpb` is free: under 35 the game takes a truck for one on bearings (ballOf in workshop.js), which only the ZM-1 is */
  const kpb = cav ? clamp(to * IN, 35, 44) : to * IN;
  return { angle, hanger, rake, offset: r2(off), kpb: r2(kpb), bpa: r2(up - kpb * C - off * S - rake * C), kpo: r2(out - kpb * S + off * C - rake * S), gap: r2(gap * IN), seat, seatDepth: r2(deep * IN), piv: r2(tip), cupDepth: r2((kp + len - to) * IN), cupDia: cav ? r2(cav * IN) : 17.8, cupDuro: 90 };
}
export const REAL_TRUCKS = ROWS.map(([id, name, row, at]) => [id, name, part(id, row, at)]);
