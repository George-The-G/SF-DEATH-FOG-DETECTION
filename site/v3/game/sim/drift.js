/* Drift model shared by the skater and the car. No DOM, no three.js, deterministic (docs/game/CONTRACTS.md section 3).

   s.h is the direction of travel and s.slide the angle between it and where the board or car points (+ = nose to the right).
   Hold SLIDE and steer to start. The side is locked until release:
     steer into it    more angle, tighter arc
     let go           about 30 degrees, medium arc
     countersteer     about 20 degrees: half way runs straight, all the way eases you back across the street, so a street drift can be placed
     pull back        speed check: turn almost broadside and scrub hard
   Tyre force acts across the board, so the part that turns you goes with sin(2 * angle) and the part that slows you grows with the cube of
   sin(angle): a shallow drift is nearly free, a broadside one is a brake. Angle held at speed builds charge; letting go turns charge into a
   burst. The skater's board is swung by the weight of the rider (swing.js); a car's follows a plain spring. Letting go also swings your travel a little toward the nose, so you leave a corner pointing out of it. */
import { cos, sin, clamp } from '../core/dmath.js';
import { DT, BTN } from '../core/const.js';
import { approach } from './body.js';
import { throwBoard, swingBoard, settleBoard, sitDown, sitAsk, hungAngle, creepOn, stick, SWING as BODY } from './swing.js';
import { T, TRICKS, GOOD_DRIFT, speedPoints, slidePoints } from './tricks.js';
import { DRIFT as PAY } from './points.js';

export const DRIFT = {
  vMin: 3, vEnd: 1.6,                         // speed to start, speed where it dies (m/s)
  mid: 0.55, into: 0.35, counter: 0.2, check: 1.3, // angle with the stick centred, what full steer in adds, full counter removes, and the speed check (rad)
  spring: 130, damp: 19,                      // how the angle follows (1/s2, 1/s)
  turn: 17, turnWet: 14,                      // peak sideways pull (m/s2)
  scrub: 4.6, scrubCheck: 9, wetScrub: 0.8,   // braking at 90 degrees: drifting, speed check; share left when soaked
  downReach: 0.12, downTurn: 0.15, downScrub: 0.35, // a hand on the street: this much wider with the stick right over (rad), this share more pull into the turn, and this share less braking, because the hand carries weight the wheels would
  rise: 0.2, drop: 0.4, dropScrub: 1.2,       // changing height in a slide: how much wider the board washes out on the way up, how much it is straightened when the weight lands (rad), and how much harder it brakes then
  recover: 0.17, swing: 0.35,                 // share of the angle lost per tick after release, and how much of that goes into your travel
  levels: [0.7, 1.6, 2.8], bursts: [0, 30, 54, 84], burstAcc: 6.5, // charge seconds for each level, ticks of burst, m/s2
  link: 30,                                   // ticks after a drift in which one to the other side counts as a switchback
  slipFor: 2.4, slipMost: 0.7, slipOut: 0.9, slipIn: 1.8, slipDrag: 1, // a carve past the grip: angle for each share of force too much, the widest (rad), how fast it slips out and grips again (rad/s), braking
  minTicks: 25,                               // shorter drifts pay nothing
};

const CORNER_TURN = 1.2; // rad a drift has to turn, across a crossing, to count as a corner
const CHECK_LOW = 0.85, CHECK = 1.05, CHECK_TICKS = 80; // a board swung this wide (rad) and brought back within this many ticks is a heelside or toeside check
const SWING = 0.5; // rad each way before two drifts count as a switchback, so wiggling on the spot does not

/** Fields this model keeps on s. */
export const driftState = () => ({
  slide: 0, slideV: 0, slideDir: 1, holdT: 0, driftPts: 0, driftTurn: 0, driftNode: 0, chain: false, linkT: 0,
  charge: 0, chargeLvl: 0, burst: 0,
  // the last crossings that paid a corner drift (node + 1, newest first), so circling a few of them does not pay again; a respawn keeps them
  paid0: 0, paid1: 0, paid2: 0, paid3: 0, paid4: 0, paid5: 0, paid6: 0, paid7: 0,
});
const PAID = ['paid0', 'paid1', 'paid2', 'paid3', 'paid4', 'paid5', 'paid6', 'paid7'];
const isPaid = (s, id) => { for (let i = 0; i < PAID.length; i++) if (s[PAID[i]] === id) return true; return false; };
function pay(s, id) { for (let i = PAID.length - 1; i > 0; i--) s[PAID[i]] = s[PAID[i - 1]]; s.paid0 = id; }

export function clearDrift(s) {
  s.slide = s.slideV = 0; s.holdT = 0; s.driftPts = s.driftTurn = 0; s.driftNode = 0; s.chain = false; s.linkT = 0; s.charge = 0; s.chargeLvl = 0; s.burst = 0;
}

/** Does this tick start a drift? Needs a side: from the stick, or the last lean when pulling back for a speed check. */
export function wantsDrift(input, steer, thr, along, lean, D = DRIFT) {
  if (!(input.btn & BTN.SLIDE) || along < D.vMin) return 0;
  if (Math.abs(steer) > 0.15) return steer < 0 ? -1 : 1;
  return thr < -0.3 ? (lean < 0 ? -1 : 1) : 0;
}

export function startDrift(s, dir, edging = false) { // edging: a carve that slips out by itself, with nothing thrown
  s.chain = s.linkT > 0 && dir !== s.slideDir && Math.abs(s.driftTurn) > SWING;
  if (!(edging && s.linkT > 0 && dir === s.slideDir)) s.driftTurn = s.linkT = 0; // a carve that still slips after a drift is its tail: the next one the other way is a switchback all the same
  s.slideDir = dir; s.holdT = 0; s.driftPts = 0; s.driftNode = 0; s.charge = 0; s.chargeLvl = 0;
  if (s.sh !== undefined) { s.sit = clamp(s.low / 0.6, 0, 1); s.sitV = s.wasted = s.press = 0; s.style = s.sit > 0.6 ? 1 : 0; }
  if (edging) { s.turned = 0; s.peak = s.thrown = 0; s.letGo = s.hung = s.late = s.spun = s.more = false; s.spinDir = dir; } else if (s.sh !== undefined) throwBoard(s, dir);
}

/** One tick of a held drift. Returns { turn (rad/s), scrub (m/s2) }; the caller moves the body. */
const res = { turn: 0, scrub: 0 };
export function holdDrift(s, steer, thr, along, wet, D = DRIFT) {
  const into = steer * s.slideDir, check = thr < -0.3 && !s.hung, down = s.sit > 1 && s.turned === 0 ? s.sit - 1 : 0, shift = s.sh === undefined || s.hung ? 0 : D.rise * (s.light || 0) - D.drop * s.press; // coming up lets the board wash out wider, landing hard makes it bite
  const want = s.slideDir * (shift * (s.holdT > 20 ? 1 : 0) + (s.hung ? hungAngle(s, into) : check ? D.check : D.mid + (into > 0 ? into * (D.into + D.downReach * down) : into * D.counter)));
  if (s.sh !== undefined) swingBoard(s, s.letGo ? 0 : want + s.slideDir * creepOn(s, into, along), steer, into > 0.5);
  else { s.slideV += ((want - s.slide) * D.spring - s.slideV * D.damp) * DT; s.slide = clamp(s.slide + s.slideV * DT, -1.45, 1.45); }
  const a = Math.abs(s.slide), sn = sin(a), side = s.slide < 0 ? -1 : 1;
  const pull = (D.turn + (D.turnWet - D.turn) * wet) * (s.onRoad ? 1 : 0.6) * 2 * sn * cos(a) * (into > 0 ? 0.45 + 0.55 * into : 0.45 + 0.85 * into) * (1 + D.downTurn * down);
  const most = s.sh === undefined ? 2.6 : 2.6 * clamp(along / 9, 0.3, 1); // a slow board scrubs to a stop rather than whipping round
  res.turn = side * clamp(pull / Math.max(along, 3), -most, most); // past broadside it pulls the other way
  res.scrub = (check ? D.scrubCheck : D.scrub * (thr > 0 || s.sh !== undefined ? 0.8 : 1)) * sn * sn * sn * (1 + (D.wetScrub - 1) * wet) * (1 - BODY.lightScrub * (s.light || 0)) * (1 + D.dropScrub * (s.press || 0)) * (1 - D.downScrub * down) * stick(s);
  s.holdT++; if (s.sh !== undefined && !s.letGo) { sitDown(s, sitAsk(thr)); }
  s.driftTurn += res.turn * DT; if (s.node >= 0 && !isPaid(s, s.node + 1)) s.driftNode = s.node + 1;
  if (a > 0.2 && !s.letGo) {
    s.driftPts += Math.min(a, 1) * along * along * PAY.rate; // speed squared: a slow wiggle is worth little
    if (!check) s.charge = Math.min(1, s.charge + Math.min(1, along / 9) * Math.min(1.2, a * 1.35) * (1 + 0.25 * wet) * DT / D.levels[2]);
    s.chargeLvl = s.charge >= 1 ? 3 : s.charge * D.levels[2] >= D.levels[1] ? 2 : s.charge * D.levels[2] >= D.levels[0] ? 1 : 0;
  }
  return res;
}

/** One tick of a carve pushed past what the wheels hold: the tail slips out gradually, as far as the force is too much, and comes back as you ease off.
    The wheels keep pulling round nearly as hard as before, so a carve runs into a slide and back without a jump. Returns the braking (m/s2). */
export function edgeDrift(s, load, along, turn, D = DRIFT) {
  const want = clamp((load - 1) * D.slipFor, 0, D.slipMost) * s.slideDir, was = s.slide;
  s.slide = approach(s.slide, want, (Math.abs(want) > Math.abs(was) ? D.slipOut : D.slipIn) * DT); s.slideV = (s.slide - was) / DT;
  const a = Math.abs(s.slide), sn = sin(a); s.peak = Math.max(s.peak, a); s.holdT++; if (s.linkT > 0) s.linkT--; sitDown(s, clamp(s.low / 0.6, 0, 1));
  s.driftTurn += turn * DT; if (s.node >= 0 && !isPaid(s, s.node + 1)) s.driftNode = s.node + 1;
  if (a > 0.2) { s.driftPts += a * along * along * PAY.rate; s.charge = Math.min(1, s.charge + Math.min(1, along / 9) * a * 1.35 * DT / D.levels[2]); s.chargeLvl = s.charge >= 1 ? 3 : s.charge * D.levels[2] >= D.levels[1] ? 2 : s.charge * D.levels[2] >= D.levels[0] ? 1 : 0; }
  return (D.slipDrag * sn + D.scrub * sn * sn * sn) * stick(s);
}

/** Push of the release burst at speed `along`: strong when slow, fading out by 30 m/s so bursts cannot stack up without end. */
export const burstPush = (along, D = DRIFT) => D.burstAcc * clamp(1.3 - along / 23, 0, 1);

/** Drift angle easing out after release. Returns the turn (rad) to add to the direction of travel this tick. */
export function recoverDrift(s, along, D = DRIFT) {
  if (s.linkT > 0) s.linkT--;
  if (s.sh !== undefined) return settleBoard(s) * D.swing * Math.min(1, 10 / Math.max(along, 1));
  s.slideV = 0;
  if (s.slide === 0) return 0;
  const d = s.slide * D.recover; s.slide = approach(s.slide - d, 0, 0.004);
  return d * D.swing * Math.min(1, 10 / Math.max(along, 1)); // fast, the same swing would throw you across the street
}

/** Is this slide on the toes? Goofy faces the left of the way they ride, regular the right, and riding fakie turns that round. */
export const toeside = (s) => (s.slideDir > 0) !== !!s.fakie !== s.stance > 0;
const CHECKS = [[T.HEEL_CHECK, T.HEEL_SQUAT, T.HEEL_GLOVE], [T.TOE_CHECK, T.TOE_SQUAT, T.TOE_GLOVE]]; // by slideStyle()

/** End a drift and pay for it. `released`: let go on purpose, which fires the burst; a stall or a jump does not. */
export function endDrift(s, released, trick, D = DRIFT) {
  const turns = Math.abs(s.turned || 0), check = !turns && s.peak >= (s.style ? CHECK_LOW : CHECK) && s.holdT <= CHECK_TICKS;
  if (turns === 1 && s.late) trick(T.CHECK_270, slidePoints(TRICKS[T.CHECK_270].pts, s.speed));
  else if (turns) trick(turns === 1 ? T.SLIDE_180 : T.SLIDE_360, slidePoints(TRICKS[turns === 1 ? T.SLIDE_180 : T.SLIDE_360].pts, s.speed));
  else if (check && s.sh !== undefined && s.holdT > 8) { const id = CHECKS[toeside(s) ? 1 : 0][s.style]; trick(id, slidePoints(TRICKS[id].pts, s.speed)); }
  if (s.holdT >= D.minTicks) {
    const id = s.holdT >= 240 ? T.MONSTER : s.holdT >= 120 ? T.LONG_DRIFT : T.DRIFT;
    trick(id, Math.round(s.driftPts));
    if (s.driftNode && Math.abs(s.driftTurn) > CORNER_TURN) { trick(T.CORNER, speedPoints(TRICKS[T.CORNER].pts, s.speed)); pay(s, s.driftNode); }
    if (s.chain && Math.abs(s.driftTurn) > SWING && s.driftPts >= GOOD_DRIFT) trick(T.SWITCHBACK, speedPoints(TRICKS[T.SWITCHBACK].pts, s.speed));
    s.linkT = D.link;
  }
  if (released) s.burst = Math.max(s.burst, D.bursts[s.chargeLvl]);
  s.holdT = 0; s.driftPts = 0; s.charge = 0; s.chargeLvl = 0; s.chain = false;
}
