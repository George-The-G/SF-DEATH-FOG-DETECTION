/* What the rider does with his body when the player asks for a slide (sim2 only).
   A small network, trained by practising made-up slides (spikes/controller/), looks at the board and the body and adjusts the thumb's plain
   intent: lean, weight, twist, kick, height and a shove on one foot. The body's limits stay in biomech.js. It works mirrored for the
   other side. Deterministic: only + - * / and comparisons. */
import { clamp } from '../core/dmath.js';
import { WEIGHTS } from './slide_weights.js';

export const IN = 28, HID = 16, OUT = 8, SIZE = (IN + 1) * HID + (HID + 1) * OUT;
const FIRST = 25 * HID + (HID + 1) * 7; // weights from before he could feel his lean up and down the hill: 24 in, 7 out
const squash = (x) => x / (1 + (x < 0 ? -x : x));

/** The slide the player asks for: side 0 none, 1 right, -1 left; angle in rad; since in ticks; last the side it was mirrored to;
    kick how hard the thumb swiped (0..1) and left how many ticks of that kick his legs still have.
    round: he brings the board all the way round, to this side, and rides on with the other end in front; 0 he doesn't. more: and then once more, a full circle. */
export const freshWish = () => ({ side: 0, angle: 0, since: 60, last: 1, kick: 0, left: 0, round: 0, end: 0, more: 0 });
export const KICK = 14; // ticks one swipe is worth [ASSUMED]
// On the way across his rail follows his lean instead of leading it, so the board carves out from under him; the faster he is moving, the more he
// lets it lead again (share of a full lean per rad/s), or he throws himself past his balance [ASSUMED, the best of ten tried]
const CROSS = 0.6;
// Bringing the board all the way round: ticks he keeps at it at most, the slide it can start from (rad), his lean while it comes round, how far his
// shoulders lead, and how straight the board has to be again before he just rides on (rad) [ASSUMED]
const ROUND = { ticks: 90, from: 0.35, lean: 0.5, twist: 1, done: 0.6 };
const LOOSE = [0.16, 0.12]; // rad, slide from which he has a say in how he stands over it, and over how much more he gets all of it [ASSUMED]
const READY = [0.05, 0.1]; // rad, lean into the slide from which he starts to kick, and how much further until he kicks fully [ASSUMED]
/** A quick swipe starts it, holding the lean keeps it, coming back to the middle ends it. */
export function readWish(w, intent, speed) {
  if (w.round) { w.since++; if (w.since > ROUND.ticks || speed < 2) endWish(w); return w; }
  const lean = intent.leanTarget || 0, a = Math.abs(lean);
  w.since = Math.min(w.since + 1, 600);
  if (!w.side && intent.kickUrgency > 0.3 && a > 0.3 && speed > 4) { w.side = lean > 0 ? 1 : -1; w.since = 0; w.kick = 0; w.left = KICK; }
  if (w.side && w.since < 8) w.kick = Math.max(w.kick, intent.kickUrgency);
  if (w.side && (lean * w.side < 0.2 || speed < 2)) endWish(w);
  w.angle = w.side ? 0.45 + 0.65 * clamp((a - 0.3) / 0.7, 0, 1) : 0; // 26 to 63 degrees, by how far he leans [ASSUMED]
  return w;
}
/** He is to straighten out. */
export function endWish(w) { if (w.side) { w.side = 0; w.angle = 0; w.since = 0; w.kick = 0; w.left = 0; w.round = w.more = 0; } }
/** Out of a slide he is to bring the board the rest of the way round: a slide into switch, or back out of it. */
export function goRound(w, side, slide, fakie, whole = false) {
  if (w.round === side) { if (whole && !w.more) w.more = 1; } else if (!w.round && (w.side === side || slide * side > ROUND.from)) { w.side = w.round = w.last = side; w.since = 0; w.end = fakie ? 1 : -1; w.more = whole ? 1 : 0; }
}

const x = new Float64Array(IN), h = new Float64Array(HID), y = new Float64Array(OUT); // scratch, filled anew on every call
/** The intent for the body: `intent` from the thumb, the wish `w`, body `r` (sim.bio.s), board `b` (sim.s). `p` other weights, for training.
    thumb 'angle': the thumb asks for an angle and he does what it takes. 'body': the thumb sets how he stands, how far he leans and how hard he
    kicks; he only brings his body across first and keeps his balance, and the board does what comes of it. */
export function sense(intent, w, r, b, p = WEIGHTS, thumb = 'angle') {
  const lean = intent.leanTarget || 0;
  if (w.side) w.last = w.side; else if (Math.abs(b.slide) > 0.25) w.last = b.slide > 0 ? 1 : -1; else if (Math.abs(lean) > 0.1) w.last = lean > 0 ? 1 : -1;
  // In a plain carve the thumb goes straight to the body.
  if (!w.side && Math.abs(b.slide) <= 0.2 && !(w.since < 60 && Math.abs(r.balanceErr) > 0.3)) return intent;
  if (w.round) { // half of the way with the end that led, the other half with the other one in front
    const past = (b.fakie ? 1 : -1) !== w.end, way = w.round, lean = ROUND.lean * (past ? -0.5 : clamp(1.4 - way * b.slide, 0, 1)), kick = w.left > 0 && !past ? w.kick : 0;
    if (past && way * b.slide > -ROUND.done) { if (w.more) { w.more = 0; w.since = 0; w.end = b.fakie ? 1 : -1; } else { endWish(w); w.last = -way; } }
    w.left = Math.max(0, w.left - 1);
    return { ...intent, looks: 1, wish: way, round: way, more: w.more, turnTo: past ? (w.more ? way * 1.5 : way * 0.01) : way * 2.6, leanTarget: lean * way, twistTarget: ROUND.twist * way, kickUrgency: kick, slideTarget: 0 };
  }
  const d = w.last, rate = b.r - b.latA / Math.max(3, b.speed);
  const own = thumb === 'body';
  x[0] = own ? 2 * w.kick * w.left / KICK : 2 * (w.angle - d * b.slide); x[1] = d * b.slide; x[2] = d * rate * 0.4; x[3] = b.speed / 12 - 1; x[4] = d * lean; x[5] = intent.heightTarget * 2 - 1;
  x[6] = r.hCom * 3 - 2; x[7] = d * r.thetaLat * 1.5; x[8] = d * r.thetaLatV * 0.5; x[9] = d * r.psiUpper; x[10] = d * r.wUpper * 0.3; x[11] = d * r.psiPelvis * 2;
  x[12] = r.xCom * 5; x[13] = r.xComV * 2; x[14] = r.xCop * 4; x[15] = r.gloveLoad / 150; x[16] = (b.uFL + b.uFR + b.uRL + b.uRR) / 4 - 1;
  x[17] = d * b.latA * 0.12; x[18] = b.lonA * 0.15; x[19] = w.side ? 1 : 0; x[20] = 1 / (1 + w.since / 12); x[21] = b.fakie ? -1 : 1;
  x[22] = d * r.balanceErr * 2; x[23] = d * r.latDes * 0.1;
  x[24] = r.lonErr * 2; x[25] = r.thetaLon * 1.5; x[26] = r.kickPulse; x[27] = r.unweight;
  const nIn = p.length === FIRST ? 24 : IN, nOut = p.length === FIRST ? 7 : OUT; y[7] = 0;
  let k = 0;
  for (let j = 0; j < HID; j++) { let s = p[k++]; for (let i = 0; i < nIn; i++) s += p[k++] * clamp(x[i], -3, 3); h[j] = squash(s); }
  for (let j = 0; j < nOut; j++) { let s = p[k++]; for (let i = 0; i < HID; i++) s += p[k++] * h[i]; y[j] = squash(s); }
  if (own) {
    // Kicking while he still leans the old way, the road shoves his feet out from under him. So his body comes across first, then he kicks as
    // hard as the thumb swiped, once. Whether he slides is not his to decide: trained with a say in it, he learned never to slide.
    const go = w.side && w.left > 0 ? clamp((d * r.thetaLat - READY[0]) / READY[1], 0, 1) : 0, crossing = w.side && w.left === KICK;
    const mine = w.side ? clamp((Math.abs(b.slide) - LOOSE[0]) / LOOSE[1], 0, 1) : 1; // until the board slides it is all the thumb's: leaning more, or into the hill early, breaks any board loose. Coming out of a slide the other way he still needs his balance
    w.left = Math.max(0, w.left - go);
    return { // small corrections around the pose the thumb asks for
      ...intent, looks: 1, wish: crossing && !go ? 0 : w.side, leanTarget: clamp(lean + 0.35 * mine * d * y[0], -1, 1), foreAftTarget: clamp((intent.foreAftTarget || 0) + 0.4 * mine * y[1], -1, 1),
      twistTarget: clamp(0.5 * mine * d * y[2] - w.side * 0.85 * go * w.kick, -1, 1), kickUrgency: go * w.kick, heightTarget: clamp(intent.heightTarget + 0.12 * mine * y[4], 0, 1),
      press: mine * y[5], leanBack: mine * y[7], slideTarget: 0, ...(crossing ? { lead: clamp(CROSS * Math.max(0, d * r.thetaLatV), 0, 0.7) } : null),
    };
  }
  return {
    ...intent, wish: w.side, leanTarget: clamp(lean + d * y[0], -1, 1), foreAftTarget: clamp((intent.foreAftTarget || 0) + 0.6 * y[1], -1, 1),
    twistTarget: clamp((intent.twistTarget || 0) + d * y[2], -1, 1), kickUrgency: clamp((intent.kickUrgency || 0) + y[3], 0, 1),
    heightTarget: clamp(intent.heightTarget + 0.35 * y[4], 0, 1), press: y[5], leanBack: y[7], slideTarget: d * clamp(w.angle + 0.6 * y[6], -1.2, 1.4) || 0.001,
  };
}
