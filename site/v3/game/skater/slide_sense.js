/* What the rider does with his body when the player asks for a slide (sim2 only).
   A small network, trained by practising made-up slides (spikes/controller/), looks at the board and the body and adjusts the thumb's plain
   intent: lean, weight, twist, kick, height and a shove on one foot. The body's limits stay in biomech.js. It works mirrored for the
   other side. Deterministic: only + - * / and comparisons. */
import { clamp } from '../core/dmath.js';
import { WEIGHTS } from './slide_weights.js';

export const IN = 24, HID = 16, OUT = 7, SIZE = (IN + 1) * HID + (HID + 1) * OUT;
const squash = (x) => x / (1 + (x < 0 ? -x : x));

/** The slide the player asks for: side 0 none, 1 right, -1 left; angle in rad; since in ticks; last the side it was mirrored to. */
export const freshWish = () => ({ side: 0, angle: 0, since: 60, last: 1 });
/** A quick swipe starts it, holding the lean keeps it, coming back to the middle ends it. */
export function readWish(w, intent, speed) {
  const lean = intent.leanTarget || 0, a = Math.abs(lean);
  w.since = Math.min(w.since + 1, 600);
  if (!w.side && intent.kickUrgency > 0.3 && a > 0.3 && speed > 4) { w.side = lean > 0 ? 1 : -1; w.since = 0; }
  if (w.side && (lean * w.side < 0.2 || speed < 2)) endWish(w);
  w.angle = w.side ? 0.45 + 0.65 * clamp((a - 0.3) / 0.7, 0, 1) : 0; // 26 to 63 degrees, by how far he leans [ASSUMED]
  return w;
}
/** He is to straighten out. */
export function endWish(w) { if (w.side) { w.side = 0; w.angle = 0; w.since = 0; } }

const x = new Float64Array(IN), h = new Float64Array(HID), y = new Float64Array(OUT); // scratch, filled anew on every call
/** The intent for the body: `intent` from the thumb, the wish `w`, body `r` (sim.bio.s), board `b` (sim.s). `p` other weights, for training. */
export function sense(intent, w, r, b, p = WEIGHTS) {
  const lean = intent.leanTarget || 0;
  if (w.side) w.last = w.side; else if (Math.abs(b.slide) > 0.25) w.last = b.slide > 0 ? 1 : -1; else if (Math.abs(lean) > 0.1) w.last = lean > 0 ? 1 : -1;
  // In a plain carve the thumb goes straight to the body.
  if (!w.side && Math.abs(b.slide) <= 0.2 && !(w.since < 60 && Math.abs(r.balanceErr) > 0.3)) return intent;
  const d = w.last, rate = b.r - b.latA / Math.max(3, b.speed);
  x[0] = 2 * (w.angle - d * b.slide); x[1] = d * b.slide; x[2] = d * rate * 0.4; x[3] = b.speed / 12 - 1; x[4] = d * lean; x[5] = intent.heightTarget * 2 - 1;
  x[6] = r.hCom * 3 - 2; x[7] = d * r.thetaLat * 1.5; x[8] = d * r.thetaLatV * 0.5; x[9] = d * r.psiUpper; x[10] = d * r.wUpper * 0.3; x[11] = d * r.psiPelvis * 2;
  x[12] = r.xCom * 5; x[13] = r.xComV * 2; x[14] = r.xCop * 4; x[15] = r.gloveLoad / 150; x[16] = (b.uFL + b.uFR + b.uRL + b.uRR) / 4 - 1;
  x[17] = d * b.latA * 0.12; x[18] = b.lonA * 0.15; x[19] = w.side ? 1 : 0; x[20] = 1 / (1 + w.since / 12); x[21] = b.fakie ? -1 : 1;
  x[22] = d * r.balanceErr * 2; x[23] = d * r.latDes * 0.1;
  let k = 0;
  for (let j = 0; j < HID; j++) { let s = p[k++]; for (let i = 0; i < IN; i++) s += p[k++] * clamp(x[i], -3, 3); h[j] = squash(s); }
  for (let j = 0; j < OUT; j++) { let s = p[k++]; for (let i = 0; i < HID; i++) s += p[k++] * h[i]; y[j] = squash(s); }
  return {
    ...intent, wish: w.side, leanTarget: clamp(lean + d * y[0], -1, 1), foreAftTarget: clamp((intent.foreAftTarget || 0) + 0.6 * y[1], -1, 1),
    twistTarget: clamp((intent.twistTarget || 0) + d * y[2], -1, 1), kickUrgency: clamp((intent.kickUrgency || 0) + y[3], 0, 1),
    heightTarget: clamp(intent.heightTarget + 0.35 * y[4], 0, 1), press: y[5], slideTarget: d * clamp(w.angle + 0.6 * y[6], -1.2, 1.4) || 0.001,
  };
}
