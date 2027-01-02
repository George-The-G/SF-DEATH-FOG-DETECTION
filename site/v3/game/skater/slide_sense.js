/* What the rider does with his body when the player asks for a slide (sim2 only).
   A small network, trained by practising made-up slides (spikes/controller/), looks at the board and the body and adjusts the thumb's plain
   intent: lean, weight, twist, height and a shove on one foot. The body's limits stay in biomech.js. It works mirrored for the
   other side. Deterministic: only + - * / and comparisons. */
import { clamp, PI } from '../core/dmath.js';
import { CHEST } from './biomech.js';
import { WEIGHTS } from './slide_weights.js';

export const IN = 28, HID = 16, OUT = 8, BASE = (IN + 1) * HID + (HID + 1) * OUT, SIZE = BASE + (HID + 1) * 3; // the last three: how tense his legs, waist and arms are (TENSE in biomech.js). Weights without them, BASE long, leave him at his style
const squash = (x) => x / (1 + (x < 0 ? -x : x));

/** The slide the player asks for: side 0 none, 1 right, -1 left; since in ticks; last the side it was mirrored to;
    kick how hard the thumb swiped (0..1) and left how many ticks of that kick his legs still have.
    round: he brings the board all the way round, to this side, and rides on with the other end in front; 0 he doesn't. more: and then once more, a full circle. led: his shoulders bring it round (`turn`).
    far: the board has come past square in his hands and the other end leads: he hangs over the same edge, the same hand down, and that is now the other side of his path. was: the end that led a tick ago. angle: how far round that slide is, for the thumb: 0 as it began, PI with the other end in front (rad), 0 without `turn`. thrown: he kicked for this slide while the board still lay in the last one, the other way.
    braced: 0 to 1, how far he has braced for the wheels to grip; was2: how far across the board lay a tick ago and back: how fast it comes back from there (rad a tick); stay: ticks he still stays down (BRACE). */
export const freshWish = () => ({ side: 0, since: 60, last: 1, kick: 0, left: 0, round: 0, end: 0, more: 0, led: 0, far: 0, was: 0, angle: 0, thrown: 0, braced: 0, was2: 0, back: 0, stay: 0 });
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
// Carrying a slide on past square: how fast his shoulders must still go round (rad/s), how far round he means the board to be and how far it is (rad). When they stop, he holds the board
// where it has swung to `swing` s later, before square or past it (George, 2026-12-29: a pendulum goes to 120, 150 or 180 degrees, slides on there, and comes back to regular) [ASSUMED]
const OVER = { on: 0.8, at: 1.5, slide: 1, swing: 0.12, still: 1, thrown: 0.2 };
/** A full circle has two halves. Between them the sliding wheels push him over to the far side and the board rolls nearly straight, where it grips: he stood there and only came on round if he happened to tip the right way. With `on` he leans on into
    the turn as soon as the board is past square (`lean`, in shares of his lean for a half circle), sets off into the second half `from` rad before the board is straight, and kicks again, with `kick` of a full one. Off until the training that the new body waits for. */
export const AGAIN = { on: 0, from: 0.5, kick: 0.7, lean: 2 };
const BACK = 0.3; // rad, how far the board has come back from one slide when he swings over for the next [ASSUMED]
const LOOSE = [0.16, 0.12]; // rad, slide from which he has a say in how he stands over it, and over how much more he gets all of it [ASSUMED]
/** His trained part has no say until the board slides (LOOSE), so a swipe whose wheels bite first throws him, and he only watches. With `on` he has that share of it from the moment he swings over, for firm swipes only: none at a swipe of `from`, all of it at `full`
    (a full swipe is 1). A weak swipe stays the thumb's alone, or it breaks loose where the player meant to carve. Off until a training that practises with it. */
export const SAY = { on: 0, from: 0.5, full: 0.7 };
const ACROSS = 0.6; // rad: with the board this far across he leans as far back into the hill as the braking asks, or further. Standing up early threw him downhill as he went from one wide slide into the next
const HEAVY = [0.55, 0.2]; // share of his weight: with the road pushing back this much more than he weighs, as in a landing, he doesn't start to kick; and how much lighter until he kicks fully [ASSUMED, the best of three]
const READY = [0, 0.1]; // rad, lean into the slide from which he starts to kick, and how much further until he kicks fully [ASSUMED]
/** Past square he still hangs over the same edge of the board, and that is now the other side of his path: the thumb stays where it is. */
const overEdge = (w, intent) => (w.far ? -1 : 1) * (intent.leanTarget || 0);
/** A quick swipe starts it, holding the lean keeps it, coming back to the middle ends it. */
export function readWish(w, intent, speed) {
  if (w.round) { w.since++; if (w.since > (w.led ? 2 : 1) * ROUND.ticks || speed < 2) endWish(w); return w; }
  const lean = overEdge(w, intent), a = Math.abs(lean);
  w.since = Math.min(w.since + 1, 600);
  if (!w.side && intent.kickUrgency > 0.3 && a > 0.3 && speed > 4) { w.side = lean > 0 ? 1 : -1; w.since = 0; w.kick = 0; w.left = KICK; }
  if (w.side && w.since < 8) w.kick = Math.max(w.kick, intent.kickUrgency);
  if (w.side && (lean * w.side < 0.2 || speed < 2)) endWish(w);
  return w;
}
/** He is to straighten out. */
export function endWish(w) { if (w.side) { w.side = 0; w.since = 0; w.kick = 0; w.left = 0; w.round = w.more = 0; } }
/** Out of a slide he is to bring the board the rest of the way round: a slide into switch, or back out of it; `whole` asks for a full circle in one word, whatever his shoulders then do. */
export function goRound(w, side, slide, fakie, whole = false) {
  if (w.round === side) { if (whole && !w.more) { w.more = 1; w.led = 0; } } else if (!w.round && (w.side === side || slide * side > ROUND.from)) { w.side = w.round = w.last = side; w.since = 0; w.end = fakie ? 1 : -1; w.more = whole ? 1 : 0; }
}

const x = new Float64Array(IN), h = new Float64Array(HID), y = new Float64Array(OUT + 3); // scratch, filled anew on every call
/** What the network makes of it, in y. d: the side it is mirrored to; on: a slide is under way or wanted. */
function think(intent, w, r, b, p, d, lean, rate, on) {
  x[0] = 2 * w.kick * w.left / KICK; x[1] = d * b.slide; x[2] = d * rate * 0.4; x[3] = b.speed / 12 - 1; x[4] = d * lean; x[5] = intent.heightTarget * 2 - 1;
  x[6] = r.hCom * 3 - 2; x[7] = d * r.thetaLat * 1.5; x[8] = d * r.thetaLatV * 0.5; x[9] = d * (CHEST.on ? r.chestSeen : r.psiUpper); x[10] = d * r.wUpper * 0.3; x[11] = d * r.psiPelvis * 2;
  x[12] = r.xCom * 5; x[13] = r.xComV * 2; x[14] = r.xCop * 4; x[15] = r.gloveLoad / 150; x[16] = (b.uFL + b.uFR + b.uRL + b.uRR) / 4 - 1;
  x[17] = d * b.latA * 0.12; x[18] = b.lonA * 0.15; x[19] = on ? 1 : 0; x[20] = 1 / (1 + w.since / 12); x[21] = b.fakie ? -1 : 1;
  x[22] = d * r.balanceErr * 2; x[23] = d * r.latDes * 0.1;
  x[24] = r.lonErr * 2; x[25] = r.thetaLon * 1.5; x[26] = r.kickPulse; x[27] = r.unweight;
  let k = 0; const outs = p.length < SIZE ? OUT : OUT + 3;
  for (let j = 0; j < HID; j++) { let s = p[k++]; for (let i = 0; i < IN; i++) s += p[k++] * clamp(x[i], -3, 3); h[j] = squash(s); }
  for (let j = 0; j < outs; j++) { let s = p[k++]; for (let i = 0; i < HID; i++) s += p[k++] * h[i]; y[j] = squash(s); }
}
/** Bracing before the wheels grip again (George, 2026-12-30, after trying it in the playground). A slide that ends shows it: the board comes back, and how fast says how soon the wheels hold (`from`, rad). When that is less than `ahead` ticks off (reckoned from a pace that still grows, so in truth 8 or 9) he sinks (`sink`, share of
    his height) and tenses his legs and waist, takes the push in his knees, holds it for `hold` ticks and stands up again. Before, he rose with his legs at their loosest and tensed only once the push had come.
    Bracing as soon as the player lets go, with the board still going out, spun him round when he let go riding backwards. Holding it longer spun him round there too. Not with the thumb right up, down with his hand on the road (heightTarget under 0.25, all of it from 0.35): there he has nowhere to sink to, and a second swipe to the same side went wrong more often. Not while the player swings him into the next slide or all the way round. */
export const BRACE = { on: true, from: 0.26, ahead: 28, hold: 2, sink: 0.4, legs: 0.5, waist: 0.2, quick: 0.5, slow: 0.25 };
export function brace(o, w, b) {
  const across = Math.abs(b.slide); w.back += (w.was2 - across - w.back) * 0.5; w.was2 = across;
  const other = w.left || w.round || w.far || w.side && b.slide * w.side < 0.02 || b.speed < 3 || across > 2; // he kicks, goes round, or over into the next one
  if (other) w.stay = 0; else if (across > BRACE.from) { if (w.back > 0.004 && (across - BRACE.from) / w.back < BRACE.ahead) w.stay = BRACE.hold; else if (w.back < 0) w.stay = 0; } else if (w.stay) w.stay--;
  w.braced += ((w.stay ? 1 : 0) - w.braced) * (w.stay ? BRACE.quick : other ? 0.3 : BRACE.slow); if (w.braced < 0.01) { w.braced = 0; return o; }
  const k = w.braced * clamp((b.speed - 3) / 6, 0, 1) * clamp(((o.heightTarget ?? 0.65) - 0.25) / 0.1, 0, 1), t = o.tense || [0, 0, 0];
  return { ...o, heightTarget: clamp((o.heightTarget ?? 0.65) - BRACE.sink * k, 0, 1), tense: [t[0] + (Math.max(t[0], BRACE.legs) - t[0]) * k, t[1] + (Math.max(t[1], BRACE.waist) - t[1]) * k, t[2]] };
}
/** The intent for the body: `intent` from the thumb, the wish `w`, body `r` (sim.bio.s), board `b` (sim.s). `p` other weights, for training.
    The thumb sets how he stands, how far he leans and how hard he kicks; he only brings his body across first and keeps his balance, and the
    board does what comes of it. */
export function sense(intent, w, r, b, p = WEIGHTS) { const o = wants(intent, w, r, b, p); return BRACE.on ? brace(o, w, b) : o; }
function wants(intent, w, r, b, p) {
  // Thrown over from one slide into the next: until the board has come through straight he goes by his lean alone, or he would hold on to the old angle and never swing over.
  if (!w.side || w.far || w.round || b.slide * w.side > -OVER.thrown) w.thrown = 0; else if (w.left === KICK) w.thrown = 1;
  if (w.thrown && intent.turn !== undefined) intent = { ...intent, turn: undefined };
  const rate = b.r - b.latA / Math.max(3, b.speed), turn = intent.turn || 0, end = b.fakie ? 1 : -1;
  if (w.was && w.was !== end && intent.turn !== undefined && w.side && Math.abs(b.slide) > 1) { // the board came through square in his hands: it is still the same slide, seen from the other end
    w.far = w.far ? 0 : 1; if (!w.round) { w.side = w.last = -w.side; r.hold += b.slide < 0 ? -PI : PI; }
  }
  w.was = end;
  if (w.far && Math.abs(intent.leanTarget || 0) < 0.12 && Math.abs(turn) < OVER.on) w.far = 0; // he has stood up: now he rides on the other way round
  const across = Math.abs(b.slide); w.angle = intent.turn === undefined || !w.side && !w.far ? 0 : w.far ? PI - across : across;
  let lean = overEdge(w, intent); if (w.far) intent = { ...intent, leanTarget: lean };
  // Rolling backwards in the turn with his hand down, shoulders turned back break the board loose again.
  if (w.far && !w.round && turn * lean > 0 && Math.abs(turn) > OVER.on && Math.abs(lean) > 0.2 && (!w.side || across < LOOSE[0] + LOOSE[1]) && !w.left) {
    w.side = lean > 0 ? 1 : -1; w.since = 0; w.kick = Math.min(1, Math.abs(turn) / 4); w.left = KICK;
  }
  if (w.angle && (w.far || w.round) && Math.abs(lean) > 0.05) intent = { ...intent, edge: lean > 0 ? 1 : -1 }; // the side his hand is on, once the board goes round past square; until then it is where his weight hangs, which as he swings over is still the old side
  if (w.side) w.last = w.side; else if (Math.abs(b.slide) > 0.25) w.last = b.slide > 0 ? 1 : -1; else if (Math.abs(lean) > 0.1) w.last = lean > 0 ? 1 : -1;
  // In a plain carve the thumb goes straight to the body.
  if (!w.side && Math.abs(b.slide) <= 0.2 && !(w.since < 60 && Math.abs(r.balanceErr) > 0.3)) return intent;
  // His shoulders still going with the slide as the board comes square, he goes on round into a 180 at that pace. Turning them back before it is square catches it. While the board still swings the other way (`still`, rad/s) he waits: throwing his weight across then, he fell.
  if (w.side && !w.round && !w.left && turn * w.side > OVER.on && r.hold * w.side > OVER.at && b.slide * w.side > OVER.slide && rate * w.side > -OVER.still) { goRound(w, w.side, b.slide, b.fakie); w.led = 1; }
  if (w.led && w.round && !(turn * w.round > OVER.on)) { // his shoulders stop: from here on he holds it at this angle, on whichever side of square
    const past = end !== w.end, on = turn * w.round > -OVER.on; if (past) w.side = w.last = -w.round;
    if (past || on) { r.hold = b.slide + (on ? rate * OVER.swing : 0); r.holding = 1; } w.round = 0; w.since = 60; // the board swings on a little before he has it
  }
  if (!w.round) w.led = 0;
  if (w.round) { // half of the way with the end that led, the other half with the other one in front
    const past = (b.fakie ? 1 : -1) !== w.end, way = w.round, lean = ROUND.lean * (past ? (AGAIN.on && w.more ? AGAIN.lean : -0.5) : clamp(1.4 - way * b.slide, 0, 1)), go = w.left > 0 && !past ? clamp((way * r.thetaLat - READY[0]) / READY[1], 0, 1) : 0; // drawn quickly it comes before he has slid: his body crosses first then too
    if (past && way * b.slide > -(w.more && AGAIN.on ? AGAIN.from : ROUND.done)) { if (w.more) { w.more = 0; w.since = 0; w.end = b.fakie ? 1 : -1; if (AGAIN.on) { w.left = KICK; w.kick = Math.max(w.kick, AGAIN.kick); } } else { endWish(w); w.last = -way; } }
    w.left = Math.max(0, w.left - go * pace(b.speed, r.hCom));
    return { ...intent, looks: 1, wish: way, round: way, more: w.more, turnTo: past ? (w.more ? way * 1.5 : way * 0.01) : way * 2.6, leanTarget: lean * way, twistTarget: ROUND.twist * way, kickUrgency: go * w.kick, slideTarget: 0, led: w.led };
  }
  // From one slide straight into the next: first he lets the old one go, as if the thumb had come back to the middle, then he swings over.
  const first = w.side && w.left === KICK && w.side * b.slide < -BACK, d = first ? -w.side : w.last;
  if (first) lean = 0;
  think(intent, w, r, b, p, d, lean, rate, w.side && !first);
  // Kicking while he still leans the old way, the road shoves his feet out from under him. So his body comes across first, then he kicks as
  // hard as the thumb swiped, once. Whether he slides is not his to decide: trained with a say in it, he learned never to slide.
  const go = w.side && w.left > 0 && !first ? clamp((d * r.thetaLat - READY[0]) / READY[1], 0, 1) * (w.left === KICK ? clamp((r.unweight + HEAVY[0]) / HEAVY[1], 0, 1) : 1) : 0, crossing = w.side && w.left === KICK;
  // Until the board slides it is all the thumb's: leaning more, or into the hill early, breaks any board loose. Coming out of a slide he still needs his balance.
  const loose = clamp((Math.abs(b.slide) - LOOSE[0]) / LOOSE[1], 0, 1), mine = !w.side || first ? 1 : SAY.on ? Math.max(loose, SAY.on * clamp((w.kick - SAY.from) / (SAY.full - SAY.from), 0, 1)) : loose;
  w.left = Math.max(0, w.left - go * pace(b.speed, r.hCom));
  return { // small corrections around the pose the thumb asks for
    ...intent, looks: 1, wish: crossing && !go ? 0 : w.side, leanTarget: clamp(lean + 0.35 * mine * d * y[0], -1, 1), foreAftTarget: clamp((intent.foreAftTarget || 0) + 0.4 * mine * y[1], -1, 1),
    twistTarget: clamp(0.5 * mine * d * y[2] - w.side * 0.85 * go * w.kick, -1, 1), kickUrgency: go * w.kick, heightTarget: clamp(intent.heightTarget + 0.12 * mine * y[4], 0, 1),
    press: mine * y[5], leanBack: Math.abs(b.slide) > ACROSS ? Math.min(0, mine * y[7]) : mine * y[7], slideTarget: 0, ...(p.length < SIZE ? null : { tense: [y[OUT], y[OUT + 1], y[OUT + 2]] }), ...(crossing && !first ? { lead: clamp(CROSS * Math.max(0, d * r.thetaLatV), 0, 0.5) } : null),
  };
}
