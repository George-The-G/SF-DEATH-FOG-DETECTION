/* Real boards as numbers, for the trucks study (measure_setups.mjs) and the Board choice on the test page. No DOM, deterministic. Lengths in metres.
   front, rear: angle of each truck's pivot in degrees, 0 all lean and no turn, 90 all turn. A deck leant by m turns the axle by tan(o) = sin(m) tan(n)
   (https://www.tapatalk.com/groups/pavedwave/all-single-pivot-trucks-are-constrained-to-turn-th-t4168.html); rake does not change that.
   base: axle to axle. wide: hanger, front and rear. wheel: diameter. stiff: how hard the bushings are, front and rear, ordinary 1. trucks: where the test page's Trucks slider starts, 0 loose to 1 tight. */
import { PI, sin, cos } from '../../site/v3/game/core/dmath.js';
const IN = 0.0254, tan = (deg) => sin((deg * PI) / 180) / cos((deg * PI) / 180);
export const SETUPS = {
  kick: { name: 'Single kick', front: 44, rear: 44, base: 24.5 * IN, wide: [0.165, 0.165], wheel: 0.072, stiff: [1, 1], trucks: 0.4 },
  race: { name: 'Race, split angles', front: 55, rear: 20, base: 20 * IN, wide: [0.125, 0.125], wheel: 0.072, stiff: [0.7, 1.8], trucks: 0.55 },
};
/** What a setup does, per unit of deck lean (rad, small): the steer of each axle, the two together (how sharply it turns) and the share the front one has. */
export function geometry(b) { const f = tan(b.front), r = tan(b.rear); return { f, r, turn: (f + r) / b.base, share: f / (f + r) }; }
