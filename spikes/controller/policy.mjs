/* Trial: a small learned controller between what the player asks for and what the rider's body does (sim2).
   It sees the rider and the board, and adds to the plain intent of the thumb. The body's own limits stay in biomech.js.
   Everything is mirrored to the side of the slide, so one set of weights serves both sides. No native Math functions. */
export const IN = 24, HID = 16, OUT = 7, SIZE = (IN + 1) * HID + (HID + 1) * OUT;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const squash = (x) => x / (1 + (x < 0 ? -x : x));

/** The slide the player asks for: a quick swipe starts it, holding the lean keeps it, coming back to the middle ends it. */
export function createWish() {
  const w = { side: 0, angle: 0, since: 0 };
  return {
    w, reset() { w.side = w.angle = w.since = 0; },
    read(intent, speed) {
      const lean = intent.leanTarget || 0, a = Math.abs(lean); w.since++;
      if (!w.side && intent.kickUrgency > 0.3 && a > 0.3 && speed > 4) { w.side = lean > 0 ? 1 : -1; w.since = 0; }
      if (w.side && (lean * w.side < 0.2 || speed < 2)) { w.side = 0; w.since = 0; }
      const to = w.side ? 0.45 + 0.65 * clamp((a - 0.3) / 0.7, 0, 1) : 0; // 26 to 63 degrees, by how far the thumb leans
      w.angle = to; return w;
    },
  };
}

export function createPolicy(p) {
  const x = new Float64Array(IN), h = new Float64Array(HID), y = new Float64Array(OUT); let last = 1;
  /** intent (thumb), wish, bio state, board state -> intent for the body */
  return function act(intent, wish, r, b) {
    const lean = intent.leanTarget || 0;
    if (wish.side) last = wish.side; else if (Math.abs(b.slide) > 0.25) last = b.slide > 0 ? 1 : -1; else if (Math.abs(lean) > 0.1) last = lean > 0 ? 1 : -1;
    const d = last, f = b.fakie ? -1 : 1, sp = Math.max(3, b.speed), rate = b.r - b.latA / sp, err = wish.angle - d * b.slide;
    x[0] = 2 * err; x[1] = d * b.slide; x[2] = d * rate * 0.4; x[3] = b.speed / 12 - 1; x[4] = d * lean; x[5] = intent.heightTarget * 2 - 1;
    x[6] = r.hCom * 3 - 2; x[7] = d * r.thetaLat * 1.5; x[8] = d * r.thetaLatV * 0.5; x[9] = d * r.psiUpper; x[10] = d * r.wUpper * 0.3; x[11] = d * r.psiPelvis * 2;
    x[12] = r.xCom * 5; x[13] = r.xComV * 2; x[14] = r.xCop * 4; x[15] = r.gloveLoad / 150; x[16] = (b.uFL + b.uFR + b.uRL + b.uRR) / 4 - 1;
    x[17] = d * b.latA * 0.12; x[18] = b.lonA * 0.15; x[19] = wish.side ? 1 : 0; x[20] = 1 / (1 + wish.since / 12); x[21] = f; x[22] = d * r.balanceErr * 2; x[23] = d * r.latDes * 0.1;
    let k = 0;
    for (let j = 0; j < HID; j++) { let s = p[k++]; for (let i = 0; i < IN; i++) s += p[k++] * clamp(x[i], -3, 3); h[j] = squash(s); }
    for (let j = 0; j < OUT; j++) { let s = p[k++]; for (let i = 0; i < HID; i++) s += p[k++] * h[i]; y[j] = squash(s); }
    const on = wish.side || Math.abs(b.slide) > 0.2 || (wish.since < 60 && Math.abs(r.balanceErr) > 0.3); // in a plain carve the thumb goes straight to the body, as today
    if (!on) return intent;
    return { ...intent, leanTarget: clamp(lean + d * y[0], -1, 1), foreAftTarget: clamp(intent.foreAftTarget + 0.6 * y[1], -1, 1), twistTarget: clamp(intent.twistTarget + d * y[2], -1, 1),
      kickUrgency: clamp(intent.kickUrgency + y[3], 0, 1), heightTarget: clamp(intent.heightTarget + 0.35 * y[4], 0, 1), press: y[5],
      slideTarget: d * clamp(wish.angle + 0.6 * y[6], -1.2, 1.4) || 0.001 };
  };
}
