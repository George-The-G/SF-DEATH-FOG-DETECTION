/* What a skater is asked and what he does about it, as numbers of one tick, kept beside your own ride (core/reel.js) so that a moment of it can be looked into afterwards: open/slice.js cuts it out, the form check page shows it. Reads the body, never changes it. No DOM, no clock.
   The input is kept whole (MIND and the three numbers of the stick and buttons), so with the state a stretch began from it can be ridden again. */
import { MIND } from './inputlog.js';

export const ASKED = ['steer', 'thr', 'btn', ...MIND.map(([k]) => k)];
/* of his body (skater/biomech.js): where he is and how fast he goes there */
const BODY = ['hCom', 'thetaLat', 'thetaLon', 'balanceErr', 'lonErr', 'tipLat', 'tipLon', 'gloveLoad', 'gloveSide', 'legF0', 'legF1', 'psiUpper', 'psiPelvis', 'hipsAt', 'wUpper', 'wPelvis', 'energy', 'powerW', 'tenseLegs', 'tenseWaist', 'tenseArms', 'swingA', 'swingS'];
/* of his muscles: the share each uses of what it could do at that moment (`told` in skater/biomech.js) */
const WORK = ['legs', 'waist', 'feet', 'arms'];
/* of the board (skater/board_sim.js): how fast it turns, what the road pushes (m/s2), how much each wheel uses of its grip, from 1 on it slides */
const BOARD = ['r', 'latA', 'lonA', 'uFL', 'uFR', 'uRL', 'uRR'];
export const WHY = [...ASKED, 'thumbX', 'thumbY', 'on', 'mass', ...BODY, ...WORK, ...BOARD]; // thumb: px on the screen, nothing when it is up. on: 1 while he rides by this body; in the air, pushing or fallen it says nothing

/// Where his first finger is, for thumbX and thumbY. touch(kind, id, x, y): 0 down, 1 moved, 2 lifted, 3 let go of without a lift (a pause); more fingers are left out. at: [x, y] or null.
export function createFinger() { let first = null; const api = { at: null, touch(kind, id, x, y) { if (kind === 0 && first === null) first = id; if (id !== first) return; if (kind > 1) first = api.at = null; else api.at = [x, y]; } }; return api; }
/// One tick into `to` from place `at` on. input: what he was given; thumb: [x, y] or null. What isn't known is NaN.
export function putWhy(body, input, thumb, to, at) {
  let k = at; const mind = input && input.intent, sim = body.sim, rides = !!(sim && body.s.bio), b = rides ? sim.bio.s : null, w = rides ? sim.bio.told : null, d = rides ? sim.board.s : null, num = (v) => (v === undefined || v === null ? NaN : +v);
  for (let i = 0; i < 3; i++) to[k++] = input ? input[ASKED[i]] : NaN; for (const [name] of MIND) to[k++] = mind ? num(mind[name]) : NaN;
  to[k++] = thumb ? thumb[0] : NaN; to[k++] = thumb ? thumb[1] : NaN; to[k++] = rides ? 1 : 0; to[k++] = rides ? num(sim.bio.cfg.mass) : NaN;
  for (const n of BODY) to[k++] = b ? num(b[n]) : NaN; for (const n of WORK) to[k++] = w ? num(w[n]) : NaN; for (const n of BOARD) to[k++] = d ? num(d[n]) : NaN;
}
