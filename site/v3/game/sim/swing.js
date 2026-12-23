/* The rider's body as a weight that swings on top of the board. No DOM, no three.js, deterministic.

   Two turning weights: the shoulders (s.sh, angle from the way you travel) and the board (s.slide). The stick pulls the shoulders round
   through a soft spring, so they lag, build speed and overshoot. How fast they are turning when the wheels break loose is what throws the board:
     weight on the wheels                 they grip and the legs hold the angle, however hard the swing: a drift or a check
     risen out of a crouch first          the wheels are light for a moment and the legs have little to push on, so the swing carries the board on round:
                                          a 180 from a good sweep, a 360 from one wound up the other way. Crouch again and the wheels bite: caught
   The only thing that turns the board is the sweep of the shoulders, once, by as much as the stick moves, and moving it back takes that away again.
   From then on friction only slows it: a slide begun with little spin cannot find more. */
import { PI, clamp } from '../core/dmath.js';
import { DT } from '../core/const.js';

export const SWING = {
  reach: 1, spring: 60, damp: 8,      // shoulders while rolling: how far the stick winds them (rad), 1/s2, 1/s
  coil: 7, flick: 5, lag: 0.12, give: 0.95, air: 0.6, max: 10.5,      // rad/s from each radian wound the other way, rad/s from snapping the stick right over at once and how soon that is forgotten (per tick), share handed to the board on the street and in a pop, top throw (rad/s)
  hold: 130, holdDamp: 19, legs: 80,  // drift angle: 1/s2, 1/s, hardest push of the legs (rad/s2)
  from: 4.5, free: 7, still: 45,      // a throw faster than `from` rad/s is more than a drift; drag on a board nothing holds (rad/s2); the legs once let go with no swing left
  enter: 5.6, sweep: 4, unload: 0.95, // most a throw gives a board with weight on it (rad/s); rad/s for each whole stick swept while sliding; how much of the legs' push is lost while the wheels are light
  keep: 0.98, late: 14,               // a wind-up fades this much per tick, and a slide begun this many ticks before the flick still counts
  over: 1.75,                         // past this the board goes on round and is caught the other way (rad)
  grab: 26, grabDamp: 10, roll: 2,    // the catch at the end of a half turn (rad/s2, 1/s): the wheels straighten the board, but never faster than it came past broadside, or than `roll` (rad/s)
  arm: 34, armT: 26, arms: 4.6,       // pulling round after the pop: rad/s2, for this many ticks, up to this speed (rad/s)
  spot: 9, spotMax: 24,               // how strongly a spinning rider corrects toward a clean half turn (1/s, rad/s2)
  light: 0.1, lightScrub: 0.6,        // rising out of a crouch takes the weight off the wheels: this much harder a throw, and this much less braking and pull at first
  more: 8.6, bite: 0.3, pull: 0.4,   // passing broadside this fast it goes on to a 360, unless crouched this low; easing the stick back to here stops it
  edge: 0.92, slipT: 90, slip: 0.4, slipMax: 1, slipFrom: 7, slipBack: 1.6, // stick kept over further than `edge` for slipT ticks, faster than slipFrom m/s: the board creeps on round at a steady `slip` rad/s; eased back, it returns (rad/s)
  catchFrom: 1.5, stop: 0.05, trim: 0.5, // a spin faster than this (rad/s) can be caught; how far ahead (s) the shoulders pick the angle it stops at; what the whole stick trims there (rad)
  back: 7, backSnap: 1.1,             // throwing a held slide back the other way: rad/s, and how sudden the stick must be, so that easing it across only trims
  brace: 0.5, braceRate: 0.09,        // holding a slide, the shoulders stand still this much closer to the way you travel than the board, and settle there this fast (per tick)
  beat: 0.75,                         // a throw well past what planted wheels take overpowers this much of the legs
  ease: 0.4, easeT: 60,               // a calm throw is placed by calm legs: this share of their push at least, growing to all of it over this many ticks
  wait: 8,                            // ticks after the throw in which the wheels coming light still let the rest of it through
  quick: 0.2, calm: 0.35,             // stick travel per tick that is a full-blooded sweep, and the share of the throw a slow one still gives
  sit: 90, sitDamp: 15,               // the body going up or down in a slide: 1/s2, 1/s
  waste: 0.012, wasteWob: 0.05,        // a throw beyond what planted wheels take, for each rad/s: share of speed it drags off, and balance it costs standing up when fast
  lead: 0.07,                         // how far ahead of the board the shoulders turn, in seconds of swing
};

/** Fields this model keeps on s. turned: half turns made since the slide began, signed. peak: widest angle. */
export const swingState = () => ({ sh: 0, shV: 0, st: 0, snap: 0, brace: 0, spinDir: 1, hand: 0, quick: 0, over: 0, pace: 0, spun: false, more: false, creep: 0, spent: 0, hung: false, hungAt: 0, hungBy: 0, late: false, pulled: false, legs: SWING.legs, thrown: 0, wasted: 0, lent: 0, wound: 0, pow: 0, turned: 0, peak: 0, letGo: false });

/** Rolling: the stick winds the shoulders. s.pow remembers the best swing of the last moments, signed, so the button need not be on the exact tick. */
export function windUp(s, steer) {
  s.shV += ((steer * SWING.reach - s.sh) * SWING.spring - s.shV * SWING.damp) * DT;
  s.sh += s.shV * DT; s.pow *= SWING.keep; s.snap *= SWING.keep;
  noteSwing(s, steer); if (steer !== 0) { const dir = steer < 0 ? -1 : 1, p = swingNow(s, dir); if (p > s.pow * dir) s.pow = p * dir; }
  s.st += (steer - s.st) * SWING.lag; s.quick += (Math.abs(steer - s.hand) - s.quick) * 0.5; s.hand = steer; // where the stick has been, and how fast it is going
  s.creep = s.over = 0;
}

/** Remember the best snap of the stick. Also called on the tick the wheels break loose, for a swipe that turns the stick and starts the slide at once. */
export function noteSwing(s, steer) {
  if (steer === 0) return; const dir = steer < 0 ? -1 : 1, q = s.quick + (Math.abs(steer - s.hand) - s.quick) * 0.5, snap = clamp(s.shV * dir + Math.min(1.8, (steer - s.st) * dir) * SWING.flick * heart(q), 0, SWING.max);
  if (snap > s.snap * dir) s.snap = snap * dir; // for slides only: a pop needs a real wind-up
}

/** How whole-hearted a stick moving this fast is: a slow sweep hands on less of its swing than a quick one. */
const heart = (q) => clamp(q / SWING.quick, SWING.calm, 1);
const swingNow = (s, dir) => clamp(s.shV * dir + Math.max(0, -s.sh * dir) * SWING.coil, 0, SWING.max);
/** Turning speed stored in the shoulders toward `dir`, rad/s: what they carry now and what is wound up the other way. */
export const stored = (s, dir) => Math.max(swingNow(s, dir), s.pow * dir);

/** The wheels break loose toward dir: hand the swing to the board. */
export function throwBoard(s, dir) {
  const light = s.light || 0, all = Math.max(stored(s, dir), s.snap * dir) * (1 + SWING.light * light), v = Math.min(SWING.enter + (SWING.max - SWING.enter) * light, all); // planted wheels take the rest
  s.wasted = all - v; s.lent = v; // and that part drags: the throw came before the rise, or after it
  s.wound = s.sh; s.pow = s.snap = 0;
  s.thrown = v; s.legs = SWING.legs; s.spun = s.more = false; s.over = s.pace = 0; s.creep = 0; s.slideV += dir * v * SWING.give; s.turned = 0; s.peak = 0; s.letGo = false; s.pulled = false; s.brace = 0; s.spinDir = dir; s.hung = s.late = false;
}

/** SLIDE was a touch early and the stick has only now come across: use the wind-up for the other side. True when it did. */
export function lateFlick(s, steer) {
  if (s.holdT > SWING.late || steer * s.slideDir > -0.3 || s.wound * s.slideDir < 0.3 || s.thrown > SWING.from) return false;
  s.slideDir = -s.slideDir; s.sh = s.wound; s.shV = 2.5 * s.slideDir; s.slideV = 0; s.pow = s.snap = 0; throwBoard(s, s.slideDir); s.wound = 0; return true;
}

/** How well the wheels stick, from the wheels a skater chose: s.slick 0 grippy to 1 slidy, 0.4 as it always was. Moves what a carve holds, and how fast a slide slows and stops turning. */
export const stick = (s) => (s.slick === undefined ? 1 : 1.2 - 0.5 * s.slick);

/** Is the board still being carried round, so that letting go of SLIDE should ride it out? */
export const inSwing = (s) => s.turned !== 0 || (s.slideV * s.slide > 0 && s.slideV * s.slideV > 2 * SWING.free * (SWING.over - Math.abs(s.slide))); // enough swing to get past broadside on its own

/** SLIDE pressed again while the board is going round: the shoulders stop and the board hangs at the angle it has reached. Past broadside that is
    a slide on the other side: let go there and it comes the rest of the way. s.late: a 360 stopped after three quarters, which falls back to a half. */
export function catchSpin(s, steer) {
  if (Math.abs(s.slideV) < SWING.catchFrom) return false;
  const at = s.slide + s.slideV * SWING.stop, side = at < 0 ? -1 : 1; if (Math.abs(at) < 0.3) return false; // nearly round: let it land
  s.late = Math.abs(s.turned) === 1 && side === s.spinDir && Math.abs(at) > 0.8;
  s.letGo = s.pulled = s.spun = s.more = false; s.creep = 0; s.hung = true; s.slideDir = side; s.hungAt = Math.min(1.5, Math.abs(at)); s.hungBy = steer * side; s.thrown = 0; s.legs = SWING.legs * 1.5; return true;
}
/** Eased back while the board is going round by itself: stop it there. */
export const pulledBack = (s, steer) => !s.letGo && !s.hung && (s.spun || s.turned !== 0) && steer * s.spinDir < SWING.pull && s.holdT > 3;
/** Leftover turning: a fast slide held right over for long keeps coming round, slowly and never faster, unless the rider eases back. */
export function creepOn(s, into, along) {
  if (s.spun || s.hung || s.letGo || s.turned !== 0) return 0;
  const on = into > SWING.edge && along > SWING.slipFrom; s.over = on ? s.over + 1 : 0;
  s.creep = !on ? Math.max(0, s.creep - SWING.slipBack * DT) : s.over > SWING.slipT ? Math.min(SWING.slipMax, s.creep + SWING.slip * DT) : s.creep; return s.creep;
}
/** The angle a caught board is asked to keep, trimmed by the stick. */
export const hungAngle = (s, into) => clamp(s.hungAt + (into - s.hungBy) * SWING.trim, 0.2, 1.5);

/** Held, and the stick snapped right over against the last throw: 1 or -1, the way the board now swings back, or 0. Call once a tick in a slide. */
export function swungBack(s, steer) {
  const snap = steer - s.st; s.st += snap * SWING.lag; const dir = steer < 0 ? -1 : 1;
  return s.letGo || s.holdT < 8 || Math.abs(steer) < 0.95 || snap * dir < SWING.backSnap * (s.hung ? 0.5 : 1) || dir === s.spinDir || (!s.hung && (s.spun || s.turned !== 0)) ? 0 : dir;
}
/** A board caught past broadside swings back the way it came. */
export function throwBack(s, dir) { s.hung = s.late = false; s.spinDir = s.slideDir = dir; s.slideV = dir * SWING.back; s.thrown = SWING.back; s.spun = s.more = true; }

/** Where the rider's weight is in a slide, s.sit: 0 stood up, 1 squatting over the board, 2 leaned in past the balance with a hand on the street. A mass on a spring, so it trails what is asked. */
export const sitAsk = (thr) => (thr < 0.5 ? clamp((thr + 0.22) / 0.72, 0, 1) : 1 + clamp((thr - 0.5) / 0.3, 0, 1));
export function sitDown(s, ask) {
  s.sitV += ((ask - s.sit) * SWING.sit - s.sitV * SWING.sitDamp) * DT; s.sit = clamp(s.sit + s.sitV * DT, 0, 2);
  s.style = s.sit > (s.style > 1 ? 1.4 : 1.6) ? 2 : s.sit > (s.style ? 0.4 : 0.6) ? 1 : 0; // the same in whole numbers, for names and points
}

export function letGo(s) {
  s.letGo = true; s.legs = s.slideV * s.slide > 0 ? SWING.free : SWING.still; }

/** One tick of the board under a sliding rider. want: the angle the rider asks for; steer: the stick, whose movement is the sweep of the shoulders; keep: it is still pulling round. Returns true when it went past broadside. */
export function swingBoard(s, want, steer, keep) {
  const dir = s.slideDir, spinning = s.turned !== 0 && !s.hung; if (!s.letGo) s.pulled = keep;
  if (!s.hung && !s.letGo && !s.more && s.holdT > 0) { s.quick += (Math.abs(steer - s.hand) - s.quick) * 0.5; s.slideV = clamp(s.slideV + (steer - s.hand) * SWING.sweep * heart(s.quick), -SWING.max, SWING.max); } // the shoulders swept on, or back
  s.hand = steer; if (spinning && s.more && s.low > SWING.bite) s.more = false; // crouched into it: the wheels bite and it stops at the half turn
  if (s.wasted > 0 && s.holdT <= SWING.wait) { // the shoulders are still coming round as the body rises
    const more = Math.min(s.wasted, Math.max(0, SWING.enter + (SWING.max - SWING.enter) * (s.light || 0) - s.lent)); s.slideV += dir * more; s.thrown += more; s.lent += more; s.wasted -= more;
  }
  const hold = 1 - SWING.unload * (s.light || 0), calm = Math.min(1, Math.max(SWING.ease, s.thrown / SWING.enter) + s.holdT / SWING.easeT); if (!s.letGo) s.legs = SWING.legs * calm * (1 - SWING.beat * clamp((s.thrown - SWING.enter) / 2, 0, 1)) * (s.hung ? 1.5 : hold * hold);
  if (s.more || (s.letGo && keep && s.slideV * dir > 2.5)) s.slideV -= dir * SWING.free * stick(s) * DT; // nothing holds it: it runs on, always slower
  else if (spinning) {
    const v = s.slideV + clamp(-s.slide * 60 - s.slideV * SWING.grabDamp, -SWING.grab * 2, SWING.grab * 2) * DT; s.slideV = clamp(v, -Math.max(s.pace, Math.abs(s.slideV)), Math.max(s.pace, Math.abs(s.slideV))); // caught
  } else s.slideV += clamp((want - s.slide) * SWING.hold - s.slideV * SWING.holdDamp, -s.legs, s.legs) * DT;
  s.slide += s.slideV * DT; if (s.letGo && s.slideV * s.slide <= 0) s.legs = SWING.still;
  if (!s.hung && !s.letGo && s.slideV * dir > 3 && Math.abs(s.slide) > 1.15) s.spun = true; // going round
  // a spin is led by the shoulders, with the board coming round after them; a held angle is braced by shoulders that stand still
  s.brace += ((s.letGo || spinning || Math.abs(s.slideV) > 2.5 ? 0 : 1) - s.brace) * SWING.braceRate;
  s.sh = s.slide * (1 - SWING.brace * s.brace) + clamp(s.slideV * SWING.lead, -0.6, 0.6) * (1 - s.brace); s.shV = s.slideV * (1 - s.brace);
  s.peak = Math.max(s.peak, Math.abs(s.slide));
  if (Math.abs(s.slide) < SWING.over || s.slideV * s.slide <= 0) return false;
  const side = s.slide < 0 ? -1 : 1; s.slide -= side * PI; s.sh -= side * PI; s.turned += side; s.fakie = !s.fakie; s.pace = Math.max(Math.abs(s.slideV), SWING.roll); if (s.turned === 0) { s.spun = false; s.slideDir = s.slide < 0 ? -1 : 1; } // back where it started: held again, on the side it came in on
  s.more = !s.letGo && s.turned === side && Math.abs(s.slideV) > SWING.more && !(s.low > SWING.bite); // decided as it passes broadside the first time
  return true;
}

/** After a slide: the board swings back under the rider and the wheels grip. Returns how far it came back this tick (rad). */
export function settleBoard(s) {
  if (s.slide === 0 && s.slideV === 0) return 0;
  const was = s.slide;
  s.slideV += clamp(-s.slide * 160 - s.slideV * 25, -90, 90) * DT; s.slide += s.slideV * DT;
  if (Math.abs(s.slide) < 0.004 && Math.abs(s.slideV) < 0.1) s.slide = s.slideV = 0;
  return was - s.slide;
}

/** In the air the wind-up at take-off does most of it. Just after the pop the arms and shoulders can still pull round into a half turn; later the rider only adds a little. Hands off the stick, they spot the landing. left: seconds to touch-down, t: ticks in the air. */
export function spinAir(s, steer, left, t = 99) {
  if (steer !== 0 && left > 0.2) s.spinV = clamp(s.spinV + steer * (t < SWING.armT && s.spinV * steer < SWING.arms ? SWING.arm : 7) * DT, -SWING.max, SWING.max);
  if (steer !== 0 && left > 0.2) { // they see where it will come round, and open or tuck to land on a half turn
    if (t > 10) { const end = s.spin + s.spinV * left, goal = Math.round(end / PI) * PI; s.spinV += clamp((goal - end) / left * SWING.spot, -SWING.spotMax, SWING.spotMax) * DT; }
  } else {
    const goal = Math.round((s.spin + s.spinV * Math.min(left, 0.25) * 0.6) / PI) * PI;
    s.spinV += clamp((goal - s.spin) * 110 - s.spinV * 19, -70, 70) * DT;
  }
  s.spin += s.spinV * DT; s.sh = s.spin + clamp(s.spinV * SWING.lead, -0.6, 0.6); s.shV = s.spinV;
}
