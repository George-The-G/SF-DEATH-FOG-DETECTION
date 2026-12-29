/* What the rider does with his body when the player asks for a slide (sim2 only).
   A small network, trained by practising made-up slides (spikes/controller/), looks at the board and the body and adjusts the thumb's plain
   intent: lean, weight, twist, height and a shove on one foot. The body's limits stay in biomech.js. It works mirrored for the
   other side. Deterministic: only + - * / and comparisons. */
import { clamp } from '../core/dmath.js';
import { WEIGHTS } from './slide_weights.js';

export const IN = 28, HID = 16, OUT = 8, SIZE = (IN + 1) * HID + (HID + 1) * OUT;
const squash = (x) => x / (1 + (x < 0 ? -x : x));

/** The slide the player asks for: side 0 none, 1 right, -1 left; since in ticks; last the side it was mirrored to;
    kick how hard the thumb swiped (0..1) and left how many ticks of that kick his legs still have.
    round: he brings the board all the way round, to this side, and rides on with the other end in front; 0 he doesn't. more: and then once more, a full circle. led: his shoulders bring it round (`turn`): 1 on into the 180, 2 swinging back, 3 too far round to turn back. */
export const freshWish = () => ({ side: 0, since: 60, last: 1, kick: 0, left: 0, round: 0, end: 0, more: 0, led: 0, from: 0, over: false, aim: 0 });
export const KICK = 6; // ticks one kick lasts at speed, a tenth of a second [ASSUMED]. Short enough that it matters what the wheels carry at that moment: leaning into a turn, or light as he swings over from the other side, he needs up to half as much
// The slower he rolls the longer he has to push until the wheels let go: from SLOW[1] m/s down, SLOW[2] ticks at SLOW[0]. The same from a deep crouch, his middle LOW[1] to LOW[0] m
// above the board: with no room left to drop he can't jab, he shoves [ASSUMED]
const SLOW = [4, 10, 14], LOW = [0.5, 0.62],
  pace = (v, h) => 1 / (1 + (SLOW[2] / KICK - 1) * clamp(Math.max((SLOW[1] - v) / (SLOW[1] - SLOW[0]), (LOW[1] - h) / (LOW[1] - LOW[0])), 0, 1));
// On the way across his rail follows his lean instead of leading it, so the board carves out from under him; the faster he is moving, the more he
// lets it lead again (share of a full lean per rad/s), or he throws himself past his balance [ASSUMED, the best of ten tried]
const CROSS = 0.42;
// Bringing the board all the way round: ticks he keeps at it at most, the slide it can start from (rad), his lean while it comes round, how far his
// shoulders lead, and how straight the board has to be again before he just rides on (rad) [ASSUMED]
const ROUND = { ticks: 90, from: 0.35, lean: 0.5, twist: 1, done: 0.2 };
// Carrying a slide on into a 180: how fast his shoulders must still go round (rad/s), how far round he means the board to be and how far it is (rad). Turned back,
// it swings back like a pendulum until it is within `back` rad of square on the far side; further round the wheels take it on whatever he does [ASSUMED]
const OVER = { on: 0.8, at: 1.5, slide: 1, back: 1.3 };
// Past square, in his hands again: below this slip (rad) the wheels may grip and he rides on backwards in a carve; so much lean for each rad he means to be off straight; and pulled back past `kick` rad he throws the board out again [ASSUMED]
const SWITCH = { grip: 0.2, lean: 1 / 0.6, kick: 0.5, hard: 0.6 };
const BACK = 0.3; // rad, how far the board has come back from one slide when he swings over for the next [ASSUMED]
const LOOSE = [0.16, 0.12]; // rad, slide from which he has a say in how he stands over it, and over how much more he gets all of it [ASSUMED]
const ACROSS = 0.6; // rad: with the board this far across he leans as far back into the hill as the braking asks, or further. Standing up early threw him downhill as he went from one wide slide into the next
const HEAVY = [0.55, 0.2]; // share of his weight: with the road pushing back this much more than he weighs, as in a landing, he doesn't start to kick; and how much lighter until he kicks fully [ASSUMED, the best of three]
const READY = [0, 0.1]; // rad, lean into the slide from which he starts to kick, and how much further until he kicks fully [ASSUMED]
/** A quick swipe starts it, holding the lean keeps it, coming back to the middle ends it. */
export function readWish(w, intent, speed) {
  if (w.round) { w.since++; if (w.since > (w.led ? 2 : 1) * ROUND.ticks || speed < 2) endWish(w); return w; }
  if (w.over) { w.since = Math.min(w.since + 1, 600); if (intent.turn === undefined || speed < 2) endWish(w); return w; } // past square he goes on until the thumb lets go
  const lean = intent.leanTarget || 0, a = Math.abs(lean);
  w.since = Math.min(w.since + 1, 600);
  if (!w.side && intent.kickUrgency > 0.3 && a > 0.3 && speed > 4) { w.side = lean > 0 ? 1 : -1; w.since = 0; w.kick = 0; w.left = KICK; }
  if (w.side && w.since < 8) w.kick = Math.max(w.kick, intent.kickUrgency);
  if (w.side && (lean * w.side < 0.2 || speed < 2)) endWish(w);
  return w;
}
/** He is to straighten out. */
export function endWish(w) { if (w.side) { w.side = 0; w.since = 0; w.kick = 0; w.left = 0; w.round = w.more = w.led = w.from = 0; w.over = false; } }
/** Out of a slide he is to bring the board the rest of the way round: a slide into switch, or back out of it. */
export function goRound(w, side, slide, fakie, whole = false) {
  if (w.round === side) { if (whole && !w.more) w.more = 1; } else if (!w.round && (w.side === side || slide * side > ROUND.from)) { w.side = w.round = w.last = side; w.since = 0; w.end = fakie ? 1 : -1; w.more = whole ? 1 : 0; }
}

const x = new Float64Array(IN), h = new Float64Array(HID), y = new Float64Array(OUT); // scratch, filled anew on every call
/** The intent for the body: `intent` from the thumb, the wish `w`, body `r` (sim.bio.s), board `b` (sim.s). `p` other weights, for training.
    The thumb sets how he stands, how far he leans and how hard he kicks; he only brings his body across first and keeps his balance, and the
    board does what comes of it. */
export function sense(intent, w, r, b, p = WEIGHTS) {
  let lean = intent.leanTarget || 0;
  if (w.side) w.last = w.side; else if (Math.abs(b.slide) > 0.25) w.last = b.slide > 0 ? 1 : -1; else if (Math.abs(lean) > 0.1) w.last = lean > 0 ? 1 : -1;
  // In a plain carve the thumb goes straight to the body.
  if (!w.side && Math.abs(b.slide) <= 0.2 && !(w.since < 60 && Math.abs(r.balanceErr) > 0.3)) return intent;
  const turn = intent.turn || 0;
  // His shoulders still going with the slide as the board comes square, he goes on round into a 180 at that pace. Turning them back before it is square catches it.
  if (w.side && !w.round && !w.left && turn * w.side > OVER.on && r.hold * w.side > OVER.at && b.slide * w.side > OVER.slide) { goRound(w, w.side, b.slide, b.fakie); w.led = 1; }
  const end = b.fakie ? 1 : -1;
  if (w.side && !w.from) w.from = end;
  if (w.led && w.round) {
    const past = end !== w.end, against = turn * w.round < -OVER.on;
    if (against && !past) { w.round = 0; w.since = 60; } // caught before square
    else if (against) { w.round = -w.round; w.side = w.last = w.round; w.end = end; w.since = 0; } // turned back just past it
    else if (past && Math.abs(b.slide) < OVER.back) { // past square the angle is in his hands again, from the other side
      w.round = 0; w.side = w.last = b.slide > 0 ? 1 : -1; w.since = 60; w.over = end !== w.from; r.hold = b.slide; r.holding = 1;
    }
  }
  if (!w.round) w.led = 0;
  if (w.round) { // half of the way with the end that led, the other half with the other one in front
    const past = (b.fakie ? 1 : -1) !== w.end, way = w.round, lean = ROUND.lean * (past ? -0.5 : clamp(1.4 - way * b.slide, 0, 1)), go = w.left > 0 && !past ? clamp((way * r.thetaLat - READY[0]) / READY[1], 0, 1) : 0; // drawn quickly it comes before he has slid: his body crosses first then too
    if (past && way * b.slide > -ROUND.done) { if (w.more) { w.more = 0; w.since = 0; w.end = b.fakie ? 1 : -1; } else { endWish(w); w.last = -way; } }
    w.left = Math.max(0, w.left - go * pace(b.speed, r.hCom));
    return { ...intent, looks: 1, wish: way, round: way, more: w.more, turnTo: past ? (w.more ? way * 1.5 : way * 0.01) : way * 2.6, leanTarget: lean * way, twistTarget: ROUND.twist * way, kickUrgency: go * w.kick, slideTarget: 0, led: w.led };
  }
  if (w.over) { // sliding or rolling on backwards: how far he means to be off straight says how he leans, always to the same side of his body
    const slip = b.slide * w.side; if (r.holding) w.aim = Math.max(0, r.hold * w.side); else w.aim = clamp(w.aim + turn * w.side / 60, 0, 1.5);
    lean = w.side * clamp(w.aim * SWITCH.lean, 0, 1); intent = { ...intent, leanTarget: lean };
    if (slip < SWITCH.grip && !w.left) { if (w.aim < SWITCH.kick) return { ...intent, kickUrgency: 0, twistTarget: 0, looks: 1, wish: 0, turn: undefined }; w.kick = SWITCH.hard; w.left = KICK; w.since = 0; }
  }
  // From one slide straight into the next: first he lets the old one go, as if the thumb had come back to the middle, then he swings over.
  const first = w.side && w.left === KICK && w.side * b.slide < -BACK, d = first ? -w.side : w.last, rate = b.r - b.latA / Math.max(3, b.speed);
  if (first) lean = 0;
  x[0] = 2 * w.kick * w.left / KICK; x[1] = d * b.slide; x[2] = d * rate * 0.4; x[3] = b.speed / 12 - 1; x[4] = d * lean; x[5] = intent.heightTarget * 2 - 1;
  x[6] = r.hCom * 3 - 2; x[7] = d * r.thetaLat * 1.5; x[8] = d * r.thetaLatV * 0.5; x[9] = d * r.psiUpper; x[10] = d * r.wUpper * 0.3; x[11] = d * r.psiPelvis * 2;
  x[12] = r.xCom * 5; x[13] = r.xComV * 2; x[14] = r.xCop * 4; x[15] = r.gloveLoad / 150; x[16] = (b.uFL + b.uFR + b.uRL + b.uRR) / 4 - 1;
  x[17] = d * b.latA * 0.12; x[18] = b.lonA * 0.15; x[19] = w.side && !first ? 1 : 0; x[20] = 1 / (1 + w.since / 12); x[21] = b.fakie ? -1 : 1;
  x[22] = d * r.balanceErr * 2; x[23] = d * r.latDes * 0.1;
  x[24] = r.lonErr * 2; x[25] = r.thetaLon * 1.5; x[26] = r.kickPulse; x[27] = r.unweight;
  let k = 0;
  for (let j = 0; j < HID; j++) { let s = p[k++]; for (let i = 0; i < IN; i++) s += p[k++] * clamp(x[i], -3, 3); h[j] = squash(s); }
  for (let j = 0; j < OUT; j++) { let s = p[k++]; for (let i = 0; i < HID; i++) s += p[k++] * h[i]; y[j] = squash(s); }
  // Kicking while he still leans the old way, the road shoves his feet out from under him. So his body comes across first, then he kicks as
  // hard as the thumb swiped, once. Whether he slides is not his to decide: trained with a say in it, he learned never to slide.
  const go = w.side && w.left > 0 && !first ? clamp((d * r.thetaLat - READY[0]) / READY[1], 0, 1) * (w.left === KICK ? clamp((r.unweight + HEAVY[0]) / HEAVY[1], 0, 1) : 1) : 0, crossing = w.side && w.left === KICK;
  // Until the board slides it is all the thumb's: leaning more, or into the hill early, breaks any board loose. Coming out of a slide he still needs his balance.
  const mine = w.side && !first ? clamp((Math.abs(b.slide) - LOOSE[0]) / LOOSE[1], 0, 1) : 1;
  w.left = Math.max(0, w.left - go * pace(b.speed, r.hCom));
  return { // small corrections around the pose the thumb asks for
    ...intent, looks: 1, wish: crossing && !go ? 0 : w.side, leanTarget: clamp(lean + 0.35 * mine * d * y[0], -1, 1), foreAftTarget: clamp((intent.foreAftTarget || 0) + 0.4 * mine * y[1], -1, 1),
    twistTarget: clamp(0.5 * mine * d * y[2] - w.side * 0.85 * go * w.kick, -1, 1), kickUrgency: go * w.kick, heightTarget: clamp(intent.heightTarget + 0.12 * mine * y[4], 0, 1),
    press: mine * y[5], leanBack: Math.abs(b.slide) > ACROSS ? Math.min(0, mine * y[7]) : mine * y[7], slideTarget: 0, ...(crossing && !first ? { lead: clamp(CROSS * Math.max(0, d * r.thetaLatV), 0, 0.5) } : null),
  };
}
