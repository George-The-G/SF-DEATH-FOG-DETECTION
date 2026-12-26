/* Trick table and trick picking. No DOM, no three.js, deterministic (docs/game/CONTRACTS.md section 3).
   Renderers read rollTurns / yawTurns / pitchTurns to spin the board while s.trick is a flip: turns done = s.flip (0..1) * turns. */

import { BTN } from '../core/const.js';

/** Trick ids are stable: they go into events, replays and the score's save data. Only add, never renumber. */
export const T = {
  NONE: 0, KICKFLIP: 1, HEELFLIP: 2, SHUVIT: 3, TREFLIP: 4, IMPOSSIBLE: 5,
  INDY: 10, MELON: 11, NOSE: 12, TAIL: 13, STALE: 14,
  S180: 20, S360: 21, S540: 22, S720: 23,
  DRIFT: 30, MANUAL: 31, BIG_AIR: 32, NEAR_MISS: 33, OLLIE: 34, SWITCHBACK: 35, LONG_DRIFT: 36, MONSTER: 37, CORNER: 38, CAR_AIR: 41, HEEL_CHECK: 42, TOE_CHECK: 43, SLIDE_180: 44, SLIDE_360: 45,
  HEEL_SQUAT: 46, TOE_SQUAT: 47, HEEL_GLOVE: 48, TOE_GLOVE: 49, PENDULUM: 50, CHECK_270: 51,
};
export const TRICK_MAX = 64;
export const GOOD_DRIFT = 350; // points that make a drift a good one: about 0.9 s at 12 m/s, or 3 s at 6 m/s

const flip = (name, pts, ticks, rollTurns, yawTurns, pitchTurns) => ({ name, kind: 'flip', pts, ticks, rollTurns, yawTurns, pitchTurns });
const plain = (name, kind, pts) => ({ name, kind, pts, ticks: 0, rollTurns: 0, yawTurns: 0, pitchTurns: 0 });

/** Indexed by trick id. pts = base points; held tricks (grab, manual) also earn by time, see heldPoints. */
export const TRICKS = new Array(TRICK_MAX).fill(null);
TRICKS[T.KICKFLIP] = flip('Kickflip', 100, 24, 1, 0, 0);
TRICKS[T.HEELFLIP] = flip('Heelflip', 100, 24, -1, 0, 0);
TRICKS[T.SHUVIT] = flip('Pop shove-it', 80, 21, 0, 0.5, 0);
TRICKS[T.TREFLIP] = flip('360 flip', 200, 34, 1, 1, 0);
TRICKS[T.IMPOSSIBLE] = flip('Impossible', 180, 31, 0, 0, 1);
TRICKS[T.INDY] = plain('Indy', 'grab', 60);
TRICKS[T.MELON] = plain('Melon', 'grab', 60);
TRICKS[T.NOSE] = plain('Nosegrab', 'grab', 70);
TRICKS[T.TAIL] = plain('Tailgrab', 'grab', 70);
TRICKS[T.STALE] = plain('Stalefish', 'grab', 80);
TRICKS[T.S180] = plain('180', 'spin', 60);
TRICKS[T.S360] = plain('360', 'spin', 160);
TRICKS[T.S540] = plain('540', 'spin', 320);
TRICKS[T.S720] = plain('720', 'spin', 500);
TRICKS[T.DRIFT] = plain('Drift', 'drift', 0);           // drifts earn by angle x speed x time, see drift.js
TRICKS[T.LONG_DRIFT] = plain('Long drift', 'drift', 0);
TRICKS[T.MONSTER] = plain('Monster drift', 'drift', 0);
TRICKS[T.CORNER] = plain('Corner drift', 'drift', 400); // one drift that carried you round a crossing
TRICKS[T.SWITCHBACK] = plain('Switchback', 'drift', 150); // straight into a drift to the other side
TRICKS[T.HEEL_CHECK] = plain('Stand-up heelside', 'drift', 100);  // chest down the hill
TRICKS[T.TOE_CHECK] = plain('Stand-up toeside', 'drift', 100);   // back down the hill
TRICKS[T.HEEL_SQUAT] = plain('Squat heelside', 'drift', 90);
TRICKS[T.TOE_SQUAT] = plain('Squat toeside', 'drift', 90);
TRICKS[T.HEEL_GLOVE] = plain('Glove-down heelside', 'drift', 80);
TRICKS[T.TOE_GLOVE] = plain('Glove-down toeside', 'drift', 80);
TRICKS[T.PENDULUM] = plain('Pendulum', 'drift', 150);   // a held slide thrown back to the other side
TRICKS[T.CHECK_270] = plain('270 check', 'drift', 280);  // a 360 caught late and held, then back to switch
TRICKS[T.SLIDE_180] = plain('180 slide', 'drift', 150);
TRICKS[T.SLIDE_360] = plain('360 slide', 'drift', 350);
TRICKS[T.MANUAL] = plain('Manual', 'manual', 50);
TRICKS[T.BIG_AIR] = plain('Hill launch', 'air', 150);
TRICKS[T.NEAR_MISS] = plain('Near miss', 'risk', 100);
TRICKS[T.OLLIE] = plain('Ollie', 'air', 20);
TRICKS[T.CAR_AIR] = plain('Airborne', 'air', 150);

/** Flip chosen by the stick when TRICK is pressed: centre kickflip, left heelflip, right shove-it, forward 360 flip, back impossible. */
export function pickFlip(steer, thr) {
  const side = Math.abs(steer), fwd = Math.abs(thr);
  if (side < 50 && fwd < 50) return T.KICKFLIP;
  if (side >= fwd) return steer < 0 ? T.HEELFLIP : T.SHUVIT;
  return thr > 0 ? T.TREFLIP : T.IMPOSSIBLE;
}

/** Grab chosen by the stick when GRAB is pressed: centre or right indy, left melon, forward nosegrab, back tailgrab. */
export function pickGrab(steer, thr) {
  const side = Math.abs(steer), fwd = Math.abs(thr);
  if (fwd >= 50 && fwd > side) return thr > 0 ? T.NOSE : T.TAIL;
  return steer < -50 ? T.MELON : T.INDY;
}

/** Trick id for a landed spin of `halves` half turns (sign ignored), 0 for none. */
export function spinTrick(halves) {
  const n = Math.abs(halves);
  return n < 1 ? 0 : n === 1 ? T.S180 : n === 2 ? T.S360 : n === 3 ? T.S540 : T.S720;
}

/** Integer points for a trick held for `ticks` at `speed` m/s. Faster is worth more, up to 2x at 30 m/s. Too short earns 0. */
export function heldPoints(id, ticks, speed) {
  if (ticks < 12) return 0;
  return speedPoints(TRICKS[id].pts + Math.min(ticks, 300) * 2, speed);
}

/** Integer points scaled by speed. */
export function speedPoints(pts, speed) {
  return Math.round(pts * (1 + Math.min(Math.max(speed, 0), 30) / 30));
}
/** Checks, spins and pendulums are worth the speed they are thrown at, squared: next to nothing at walking pace, full at 11 m/s. */
export const slidePoints = (pts, speed) => Math.round(pts * Math.min(2, Math.max(0.05, speed * speed / 120)));
/** The new skater's grabs in a slide, by where the other thumb is moved to on the screen: 0 nowhere, 1 up, 2 down, 3 right, 4 left. The same on both edges and for both stances, so that a grab is always in the same place. */
export const GRAB_AT = [T.MELON, T.NOSE, T.TAIL, T.STALE, T.INDY];
/** Can he do it on this edge? On his toes the arm does not reach round for a stalefish. */
export const canGrab = (id, heels) => heels || id !== T.STALE;
/** The grab these buttons ask for, 0 none. One he can't do here is the one for a thumb that rests. */
export const grabOf = (btn, heels) => { if (!(btn & BTN.HOLD)) return 0; const id = GRAB_AT[Math.min(4, (btn & 3) | (btn & BTN.BOOST ? 4 : 0))]; return canGrab(id, heels) ? id : GRAB_AT[0]; };
/** Is a slider (skater/slide.js) on his heels? stance: 1 goofy, -1 regular. */
export const onHeels = (s, stance = 1) => (Math.abs(s.push) > 0.03 ? s.push : s.dir * (s.fakie ? -1 : 1)) * stance > 0;
