/* The rider's body as a weight that swings on top of the board. No DOM, no three.js, deterministic.

   Two turning weights: the shoulders (s.sh, angle from the way you travel) and the board (s.slide). The stick pulls the shoulders round
   through a soft spring, so they lag, build speed and overshoot. How fast they are turning when the wheels break loose is what throws the board:
     stick held to a side, then SLIDE     no swing left in the shoulders: a drift
     stick one way, flicked to the other  the board is thrown out to broadside. Keep SLIDE held and the legs catch it there: a check, or a deep drift
     stick snapped over from the middle   a smaller throw, still enough to go round
     either, SLIDE let go early           nothing holds it: the legs whip it on round, a 180, or a 360 if you keep the stick over
   The legs can only push so hard, so a hard throw carries on past where you point it. */
import { PI, clamp } from '../core/dmath.js';
import { DT } from '../core/const.js';

export const SWING = {
  reach: 1, spring: 60, damp: 8,      // shoulders while rolling: how far the stick winds them (rad), 1/s2, 1/s
  coil: 7, flick: 6, lag: 0.12, give: 0.95, air: 0.6, max: 10.5,      // rad/s from each radian wound the other way, rad/s from snapping the stick right over at once and how soon that is forgotten (per tick), share handed to the board on the street and in a pop, top throw (rad/s)
  hold: 130, holdDamp: 19, legs: 80, tire: 60,  // drift angle: 1/s2, 1/s, hardest push of the legs (rad/s2), and how fast they get it back after a throw (1/s)
  from: 4.5, fade: 27, loose: 22, free: 5, still: 45, whip: 6.4, early: 26,     // throws above `from` rad/s weaken the legs by `fade` per rad/s, down to `loose`;
                                      // `free` once you let go of SLIDE and ride the swing out, `still` when there is no swing left.
                                      // let go within `early` ticks of a throw, stick still over, and the board turns at least at `whip` rad/s
  keep: 0.98, late: 14,               // a wind-up fades this much per tick, and a slide begun this many ticks before the flick still counts
  over: 1.75,                         // past this the board goes on round and is caught the other way (rad)
  round: 7,                           // a rider who keeps pulling after letting go holds the board at about this speed (rad/s)
  drag: 0.9, grab: 26, grabDamp: 10,  // drag on a spinning board (1/s), and the catch at the end of a half turn
  arm: 34, armT: 26, arms: 4.6,       // pulling round after the pop: rad/s2, for this many ticks, up to this speed (rad/s)
  spot: 9, spotMax: 24,               // how strongly a spinning rider corrects toward a clean half turn (1/s, rad/s2)
  light: 0.45, lightScrub: 0.6,        // rising out of a crouch takes the weight off the wheels: this much harder a throw, and this much less braking and pull at first
  wind: 0.12, wound: 0.15, spin: 6.4, spinMore: 2.6, spinLight: 0.15, snapped: 2.6, // how fast holding the stick to a side winds you up (per tick); wound this far and snapped (rad/s) the other way, the board goes round by itself: rad/s, more for a deeper wind-up, more when unweighted
  settle: 20,                         // ticks after a slide before winding up counts again, so drifts can be linked side to side
  more: 6.7, pull: 0.4,              // passing broadside this fast it goes on to a 360; easing the stick back to here stops it
  edge: 0.7, slip: 0.12, slipOn: 1.6, slipBack: 1.6, // stick kept further over than `edge` in a slide: the board creeps on round (rad/s) and runs away (1/s); eased back, it returns (rad/s)
  catchFrom: 1.5, stop: 0.05, trim: 0.5, // a spin faster than this (rad/s) can be caught; how far ahead (s) the shoulders pick the angle it stops at; what the whole stick trims there (rad)
  back: 7, backSnap: 1.1,             // throwing a held slide back the other way: rad/s, and how sudden the stick must be, so that easing it across only trims
  brace: 0.5, braceRate: 0.09,        // holding a slide, the shoulders stand still this much closer to the way you travel than the board, and settle there this fast (per tick)
  lead: 0.07,                         // how far ahead of the board the shoulders turn, in seconds of swing
};

/** Fields this model keeps on s. turned: half turns made since the slide began, signed. peak: widest angle. */
export const swingState = () => ({ sh: 0, shV: 0, st: 0, snap: 0, brace: 0, spinDir: 1, coil: 0, wind: 0, since: 99, spun: false, more: false, creep: 0, spent: 0, hung: false, hungAt: 0, hungBy: 0, late: false, pulled: false, legs: SWING.legs, thrown: 0, wound: 0, pow: 0, turned: 0, peak: 0, letGo: false });

/** Rolling: the stick winds the shoulders. s.pow remembers the best swing of the last moments, signed, so the button need not be on the exact tick. */
export function windUp(s, steer) {
  s.shV += ((steer * SWING.reach - s.sh) * SWING.spring - s.shV * SWING.damp) * DT;
  s.sh += s.shV * DT; s.pow *= SWING.keep; s.snap *= SWING.keep;
  noteSwing(s, steer); if (steer !== 0) { const dir = steer < 0 ? -1 : 1, p = swingNow(s, dir); if (p > s.pow * dir) s.pow = p * dir; }
  s.st += (steer - s.st) * SWING.lag; // where the stick has been
  s.creep = 0; if (s.since < SWING.settle) s.since++; else s.coil += (steer - s.coil) * SWING.wind;
  s.wind *= SWING.keep; if (Math.abs(s.coil) > Math.abs(s.wind)) s.wind = s.coil; // how far, and for how long, you have wound back
}

/** Remember the best snap of the stick. Also called on the tick the wheels break loose, for a swipe that turns the stick and starts the slide at once. */
export function noteSwing(s, steer) {
  if (steer === 0) return; const dir = steer < 0 ? -1 : 1, snap = clamp(s.shV * dir + Math.min(1, (steer - s.st) * dir) * SWING.flick, 0, SWING.max);
  if (snap > s.snap * dir) s.snap = snap * dir; // for slides only: a pop needs a real wind-up
}

const swingNow = (s, dir) => clamp(s.shV * dir + Math.max(0, -s.sh * dir) * SWING.coil, 0, SWING.max);
/** Turning speed stored in the shoulders toward `dir`, rad/s: what they carry now and what is wound up the other way. */
export const stored = (s, dir) => Math.max(swingNow(s, dir), s.pow * dir);

/** The wheels break loose toward dir: hand the swing to the board. */
export function throwBoard(s, dir) {
  const lift = 1 + SWING.light * (s.light || 0), back = -s.wind * dir;
  let v = Math.min(SWING.max, Math.max(stored(s, dir), s.snap * dir) * lift); s.spun = back >= SWING.wound && s.snap * dir >= SWING.snapped;
  if (s.spun) v = Math.max(v, SWING.spin + SWING.spinMore * (back - SWING.wound)) * (1 + SWING.spinLight * (s.light || 0));
  s.wound = s.sh; s.pow = s.snap = 0;
  s.thrown = v; s.legs = Math.max(SWING.loose, SWING.legs - Math.max(0, v - SWING.from) * SWING.fade);
  s.wind = s.coil = s.since = 0; if (s.spun) s.legs = SWING.free; // wound back and unloaded: nothing holds it until the rider pulls back
  s.more = false; s.creep = 0; s.slideV += dir * v * SWING.give; s.turned = 0; s.peak = 0; s.letGo = false; s.pulled = false; s.brace = 0; s.spinDir = dir; s.hung = s.late = false;
}

/** SLIDE was a touch early and the stick has only now come across: use the wind-up for the other side. True when it did. */
export function lateFlick(s, steer) {
  if (s.holdT > SWING.late || steer * s.slideDir > -0.3 || s.wound * s.slideDir < 0.3 || s.thrown > SWING.from) return false;
  s.slideDir = -s.slideDir; s.sh = s.wound; s.shV = 2.5 * s.slideDir; s.slideV = 0; s.pow = s.snap = 0; throwBoard(s, s.slideDir); s.wound = 0; return true;
}

/** Is the board still being carried round, so that letting go of SLIDE should ride it out? */
export const inSwing = (s) => (s.slideV * s.slide > 0 && s.thrown > SWING.from && Math.abs(s.slideV) > 2) || Math.abs(s.slide) > 1.25 || s.turned !== 0 || early(s);
/* thrown a moment ago and the stick still over: they want it to go round, not to hold it there */
const early = (s) => s.pulled && s.thrown > SWING.from && s.holdT < SWING.early;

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
/** Leftover turning. The wheels have no grip to stop it, so a slide held right over keeps coming round, slowly and then all at once, unless the rider eases back. */
export function creepOn(s, into, along) {
  if (s.spun || s.hung || s.letGo || s.turned !== 0) return 0;
  const over = clamp((into - SWING.edge) / (1 - SWING.edge), 0, 1) * clamp((along - 4) / 3, 0, 1);
  s.creep = over > 0 ? s.creep + (over * SWING.slip + s.creep * SWING.slipOn) * DT : Math.max(0, s.creep - SWING.slipBack * DT); return s.creep;
}
/** The angle a caught board is asked to keep, trimmed by the stick. */
export const hungAngle = (s, into) => clamp(s.hungAt + (into - s.hungBy) * SWING.trim, 0.2, 1.5);

/** Held, and the stick snapped right over against the last throw: 1 or -1, the way the board now swings back, or 0. Call once a tick in a slide. */
export function swungBack(s, steer) {
  const snap = steer - s.st; s.st += snap * SWING.lag; const dir = steer < 0 ? -1 : 1;
  return s.letGo || s.holdT < 8 || Math.abs(steer) < 0.95 || snap * dir < SWING.backSnap * (s.hung ? 0.5 : 1) || dir === s.spinDir || (!s.hung && (s.spun || s.turned !== 0)) ? 0 : dir;
}
/** A board caught past broadside swings back the way it came. */
export function throwBack(s, dir) { s.hung = s.late = false; s.spinDir = s.slideDir = dir; s.slideV = dir * SWING.back; s.thrown = SWING.back; s.spun = s.more = true; s.legs = SWING.free; }

/** How a slide is ridden, from the rider's height averaged over it (s.low): 0 stand-up, 1 squat, hands free or on the board, 2 glove-down, a hand on the street. */
export const slideStyle = (low) => (low > 0.88 ? 2 : low > 0.4 ? 1 : 0);

export function letGo(s) {
  s.letGo = true; if (early(s)) { s.slideV = s.slideDir * Math.max(s.slideV * s.slideDir, SWING.whip); s.legs = SWING.free; return; }
  s.legs = s.slideV * s.slide > 0 && Math.abs(s.slideV) > 2 ? SWING.free : SWING.still; }

/** One tick of the board under a sliding rider. want: the angle the rider asks for; keep: the stick is still pulling round. Returns true when it went past broadside. */
export function swingBoard(s, want, keep) {
  const dir = s.slideDir, spinning = s.turned !== 0 && !s.hung; if (!s.letGo) s.pulled = keep;
  if (spinning && s.more) s.slideV -= dir * SWING.free * DT; // thrown hard enough for a whole turn
  else if ((spinning || s.letGo) && keep && s.letGo && s.slideV * dir > 2.5) s.slideV -= (s.slideV - SWING.round * dir) * SWING.drag * DT;                                    // still going round
  else if (spinning && !(keep && s.letGo)) s.slideV += clamp(-s.slide * 60 - s.slideV * SWING.grabDamp, -SWING.grab * 2, SWING.grab * 2) * DT; // catch it
  else s.slideV += clamp((want - s.slide) * SWING.hold - s.slideV * SWING.holdDamp, -s.legs, s.legs) * DT;
  s.slide += s.slideV * DT; if (!s.letGo) { if (!s.spun) s.legs = Math.min(SWING.legs, s.legs + SWING.tire * DT); } else if (s.slideV * s.slide <= 0) s.legs = SWING.still;
  // a spin is led by the shoulders, with the board coming round after them; a held angle is braced by shoulders that stand still
  s.brace += ((s.letGo || spinning || Math.abs(s.slideV) > 2.5 ? 0 : 1) - s.brace) * SWING.braceRate;
  s.sh = s.slide * (1 - SWING.brace * s.brace) + clamp(s.slideV * SWING.lead, -0.6, 0.6) * (1 - s.brace); s.shV = s.slideV * (1 - s.brace);
  s.peak = Math.max(s.peak, Math.abs(s.slide));
  if (Math.abs(s.slide) < SWING.over || s.slideV * s.slide <= 0) return false;
  const side = s.slide < 0 ? -1 : 1; s.slide -= side * PI; s.sh -= side * PI; s.turned += side; s.fakie = !s.fakie; if (s.turned === 0) { s.spun = false; s.legs = SWING.loose; } // back where it started: held again
  s.more = !s.letGo && s.turned === side && Math.abs(s.slideV) > SWING.more; // decided as it passes broadside the first time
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
