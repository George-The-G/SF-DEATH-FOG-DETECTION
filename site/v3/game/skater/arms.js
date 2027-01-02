/* His two arms as weights on joints (sim2; ARMS.on 0 takes them away, for comparing). No DOM, deterministic (only + - * / sqrt and core/dmath.js).
   Each arm has a shoulder that lifts (el) and swings forward (f), and an elbow that bends (b); upper arm and forearm each have their weight. Muscles pull a joint toward the
   pose he wants, no harder than they can. Everything else follows: the chest and both arms are solved together, so an arm that is thrown turns the chest the other way, a chest that
   turns leaves the arms behind, a drop floats them up, and swinging both of them holds up a balance that is going. Nothing in here knows a trick or a slide.
   Frame: 0 out to the shoulder on the side of the leading foot, 1 up along the spine, 2 forward out of the chest. The leading arm comes first. */
import { PI, sin, cos, clamp } from '../core/dmath.js';

export const ARMS = {
  on: 1,
  upper: 0.29, fore: 0.28, shoulder: 0.19, // m, as BONE in render/rig.js
  share: [0.027, 0.022], at: [0.5, 0.6],   // of his weight: upper arm, forearm with the hand; where along the bone (body segment tables)
  most: [55, 45, 40],  // Nm a shoulder can lift and swing with and an elbow can bend with, strength 1 [ASSUMED]
  quick: [10, 6], damp: 0.9, // rad/s he brings an arm to where he wants it, no skill, and how much more with full skill [ASSUMED]
  save: [2.2, 0.7, 0.15, 0.07], // rad an arm swings for each rad he is off his balance, the most, how much of the speed (s) counts, and rad he leaves to his feet [ASSUMED]
  expects: [0.6, 0.35], // share of what his own body does to his arms that his muscles make up for beforehand: no skill, and how much more with full skill [ASSUMED]
  press: 260,          // N he can rest on one hand with, strength 1 [ASSUMED]
  down: 0.62,          // m from his middle up to his shoulders
};
const R = PI / 180, N = 7, H = 1e-4;
const LOW = [0.05, -0.9, 0.12], HIGH = [2.6, 1.9, 2.4]; // how far each joint goes, rad

/** Where the elbow and the hand of an arm are from its shoulder, o: six numbers. As handAt in render/pose.js. */
export function reachOf(o, el, f, b) {
  const se = sin(el), ce = cos(el), u0 = se * cos(f), u1 = -ce, u2 = se * sin(f), e = 0.35 * u1 + u2, w0 = -e * u0, w1 = 0.35 - e * u1, w2 = 1 - e * u2, l = Math.sqrt(w0 * w0 + w1 * w1 + w2 * w2) || 1e-6, c = cos(b), n = sin(b) / l;
  o[0] = u0 * ARMS.upper; o[1] = u1 * ARMS.upper; o[2] = u2 * ARMS.upper;
  o[3] = u0 * c + w0 * n; o[4] = u1 * c + w1 * n; o[5] = u2 * c + w2 * n; // the way the forearm points
  return o;
}

export const KEYS = ['el0', 'f0', 'b0', 'el1', 'f1', 'b1'], RATES = KEYS.map((k) => k + 'V');
export const freshArms = () => Object.fromEntries([...KEYS.map((k, i) => [k, [0.45, 0.2, 0.9][i % 3]]), ...RATES.map((k) => [k, 0]), ['swingOut', 0], ['swingOn', 0], ['armLat', 0], ['armLon', 0]]);

/** The other end of the board leads now: the arm that was behind is the one in front. */
export function swapArms(s) { for (const L of [KEYS, RATES]) for (let i = 0; i < 3; i++) { const a = s[L[i]]; s[L[i]] = s[L[i + 3]]; s[L[i + 3]] = a; } s.swingOut = -s.swingOut; }

const g = new Float64Array(6), P = new Float64Array(12), P1 = new Float64Array(12), JJ = new Float64Array(12 * 3), JK = new Float64Array(12 * 3), A = new Float64Array(N * N), y = new Float64Array(N), want = new Float64Array(6), qq = new Float64Array(6), vv = new Float64Array(6), h0 = new Float64Array(3), aim = new Float64Array(6), pull = new Float64Array(6), acc = new Float64Array(3);
/** Positions of the four weights from the middle of the chest, for joints q. */
function weights(o, q) {
  for (let s = 0; s < 2; s++) {
    reachOf(g, q[s * 3], q[s * 3 + 1], q[s * 3 + 2]); const side = s ? -1 : 1, i = s * 6;
    for (let n = 0; n < 3; n++) { const k = n === 0 ? side : 1; o[i + n] = k * g[n] * ARMS.at[0]; o[i + 3 + n] = k * (g[n] + g[3 + n] * ARMS.fore * ARMS.at[1]); }
    o[i] += side * ARMS.shoulder; o[i + 3] += side * ARMS.shoulder;
  }
}
/** The same for the arms as they are just now (s: freshArms), four weights of three numbers. */
export function armPlaces(o, s) { for (let i = 0; i < 6; i++) qq[i] = s[KEYS[i]]; weights(o, qq); return o; }
/** How the weights move with their own arm's joints: J[weight number * 3 + joint]. */
function slopes(J, q) {
  for (let k = 0; k < 3; k++) {
    const a = q[k], b = q[3 + k]; q[k] = a + H; q[3 + k] = b + H; weights(P, q); q[k] = a - H; q[3 + k] = b - H; weights(P1, q); q[k] = a; q[3 + k] = b;
    for (let i = 0; i < 12; i++) J[i * 3 + k] = (P[i] - P1[i]) / (2 * H);
  }
}

/** The pose his arms are to have, the same as render/pose.js would draw. spread 0..1; low: 0 standing to 1 a tuck; slid 0..1; turn: + chest toward the tail; road: where the road is from his chest, rad, + toward his toes;
    out, on: how far he is off his balance toward the shoulder in front and toward his chest's side (rad, + he should be further that way); hand: 0..1 his glove is down; heels: 0..1 he hangs over his heels. */
export function wantArms(o, { spread, low, slid, turn, road, out, on, still, hand = 0, heels = 0 }) {
  const slim = clamp(1 - spread * 1.15, 0, 1) * clamp((low - 0.2) / 0.55, 0, 1), wide = Math.min(1.1, spread * 1.15) * (1 - 0.5 * slim), tall = slid * clamp((0.7 - low) / 0.4, 0, 1), back = heels * tall, free = still ? 0 : 1 - 0.6 * hand; // resting on a hand he needs the other one less
  // small slips are his feet's business: only what is left over is worth an arm
  const save = (x) => { const over = x - clamp(x, -ARMS.save[3], ARMS.save[3]); return clamp(over * ARMS.save[0], -ARMS.save[1], ARMS.save[1]) * free; };
  const pull = turn > 0 ? Math.sqrt(turn) : 0, thrown = turn < 0 ? -turn : 0, base = 24 * (1 - 0.6 * slim) + 60 * wide * (1 - 0.45 * hand), up = (e, high) => e + (Math.max(e, high) - e) * tall, easy = 30 - 22 * spread - 52 * low * (1 - slid), point = clamp(-road / R + 90, -20, 95), bent = 62 * (1 - 0.45 * slim) * (1 - 0.35 * tall);
  o[0] = up(base, 80 - 14 * back) * R + save(out); o[3] = up(base - 22 * thrown * slid, 80 + 8 * back) * R - save(out);
  o[1] = (easy + (point - easy) * 0.6 * slid + 24 * back) * R + save(on); o[4] = (easy - 14 * slid * (1 - Math.min(1, 2 * thrown)) - 30 * hand * heels + (70 * thrown - 60 * pull) * slid - 40 * back) * R + save(on);
  if (tall > 0) o[4] += (Math.max(o[4], (-25 - 30 * heels) * R) - o[4]) * tall; // held out wide it goes back only so far
  o[2] = bent * (0.85 - 0.6 * wide) * R; o[5] = bent * (1.15 - 0.3 * wide) * (1 - 0.6 * back) * R;
  for (let i = 0; i < 6; i++) o[i] = clamp(o[i], LOW[i % 3], HIGH[i % 3]);
  return o;
}

/** Both arms further out to their sides and further forward than he wants them: [rad, rad]. */
export function moveArms(o, [out, on]) { for (let i = 0; i < 6; i += 3) { o[i] = clamp(o[i] + out, LOW[0], HIGH[0]); o[i + 1] = clamp(o[i + 1] + on, LOW[1], HIGH[1]); } return o; }

/** One small step of dt. s: the state (freshArms). chest: his chest's own inertia (kg m2), its turning rate (rad/s, + toward his toes) and the turning push on it (Nm).
    fold: rad he is bent forward; up: m/s2 his chest is thrown up; m: his weight, kg; str, skill. own: the part of that push he makes himself, and so knows beforehand. damp, stiff: how his muscles settle and how hard they hold just now, 1 as he is, less is loose, more is braced. mid: where his shoulders are from his middle as he stands now, [up, ahead] in m and upright; null: ARMS.down along his chest. Returns the chest's turning rate after it. */
export function stepArms(s, dt, chest, rate, push, fold, up, m, str, skill, target, own = 0, damp = 1, stiff = 1, mid = null) {
  for (let i = 0; i < 6; i++) { qq[i] = s[KEYS[i]]; vv[i] = s[RATES[i]]; }
  const a1 = -cos(fold), a2 = sin(fold); // the upright he turns about, seen from his chest, turned so that + is toward his toes
  slopes(JJ, qq); for (let i = 0; i < 6; i++) qq[i] += vv[i] * H; slopes(JK, qq); for (let i = 0; i < 6; i++) qq[i] -= vv[i] * H; weights(P, qq);
  A.fill(0); y.fill(0); A[0] = chest; y[0] = push; h0[0] = h0[1] = h0[2] = 0;
  const wn = ARMS.quick[0] + ARMS.quick[1] * skill;
  for (let w = 0; w < 4; w++) {
    const i = w * 3, arm = w >> 1, mass = m * ARMS.share[w & 1], x = P[i], u = P[i + 1], z = P[i + 2];
    const c0 = a1 * z - a2 * u, c1 = a2 * x, c2 = -a1 * x; // axis x place: how it moves when he turns
    let v0 = 0, v1 = 0, v2 = 0; for (let k = 0; k < 3; k++) { const v = vv[arm * 3 + k]; v0 += JJ[i * 3 + k] * v; v1 += JJ[(i + 1) * 3 + k] * v; v2 += JJ[(i + 2) * 3 + k] * v; }
    acc[0] = rate * rate * (a1 * c2 - a2 * c1) + 2 * rate * (a1 * v2 - a2 * v1); acc[1] = rate * rate * a2 * c0 + 2 * rate * a2 * v0; acc[2] = -rate * rate * a1 * c0 - 2 * rate * a1 * v0;
    for (let k = 0; k < 3; k++) { const v = vv[arm * 3 + k]; for (let n = 0; n < 3; n++) acc[n] += ((JK[(i + n) * 3 + k] - JJ[(i + n) * 3 + k]) / H) * v; }
    y[0] -= mass * (c0 * acc[0] + c1 * acc[1] + c2 * acc[2]); A[0] += mass * (c0 * c0 + c1 * c1 + c2 * c2);
    const t1 = acc[1] - a1 * up, t2 = acc[2] - a2 * up; // thrown up with the chest (his muscles carry their weight already)
    for (let k = 0; k < 3; k++) {
      const K = 1 + arm * 3 + k, j0 = JJ[i * 3 + k], j1 = JJ[(i + 1) * 3 + k], j2 = JJ[(i + 2) * 3 + k], cross = mass * (c0 * j0 + c1 * j1 + c2 * j2); A[K] += cross; A[K * N] += cross; y[K] -= mass * (j0 * acc[0] + j1 * t1 + j2 * t2);
      for (let l = 0; l < 3; l++) A[K * N + 1 + arm * 3 + l] += mass * (j0 * JJ[i * 3 + l] + j1 * JJ[(i + 1) * 3 + l] + j2 * JJ[(i + 2) * 3 + l]);
    }
    // the swing both arms have about his middle
    if (mid) { const cf = -a1, high = mid[0] + u * cf - z * a2, ahead = mid[1] + u * a2 + z * cf, goUp = v1 * cf - v2 * a2; h0[0] += mass * (high * (v1 * a2 + v2 * cf) - ahead * goUp); h0[2] += mass * (high * v0 - x * goUp); }
    else { h0[0] += mass * ((u + ARMS.down) * v2 - z * v1); h0[2] += mass * ((u + ARMS.down) * v0 - x * v1); }
  }
  // What his muscles do: they take each joint to where he wants it, reckoning with the weight of the whole arm and, as far as he sees it coming, with what his chest is about to do and with the swing he is in.
  const know = ARMS.expects[0] + ARMS.expects[1] * skill, soon = (know * own) / A[0];
  for (let i = 0; i < 6; i++) { A[(1 + i) * N + 1 + i] += 0.004; aim[i] = wn * wn * stiff * (target[i] - qq[i]) - 2 * ARMS.damp * damp * wn * vv[i]; } // 0.004: the bone's own thickness, so an arm hanging straight down can still be turned
  for (let i = 0; i < 6; i++) {
    const K = 1 + i, k = i % 3, most = ARMS.most[k] * str, over = qq[i] - clamp(qq[i], LOW[k], HIGH[k]); let need = A[K * N] * soon - know * y[K]; for (let l = 0; l < 6; l++) need += A[K * N + 1 + l] * aim[l];
    pull[i] = clamp(need, -most, most) - 200 * over - (over ? 4 * vv[i] : 0);
  }
  for (let i = 0; i < 6; i++) y[1 + i] += pull[i];
  for (let a = 0; a < N; a++) for (let c = a + 1; c < N; c++) { const f = A[c * N + a] / A[a * N + a]; if (f) { for (let i = a; i < N; i++) A[c * N + i] -= f * A[a * N + i]; y[c] -= f * y[a]; } }
  for (let a = N - 1; a >= 0; a--) { let t = y[a]; for (let i = a + 1; i < N; i++) t -= A[a * N + i] * y[i]; y[a] = t / A[a * N + a]; }
  for (let i = 0; i < 6; i++) { const v = clamp(vv[i] + y[1 + i] * dt, -16, 16); s[RATES[i]] = v; s[KEYS[i]] = clamp(qq[i] + v * dt, LOW[i % 3] - 0.2, HIGH[i % 3] + 0.2); }
  s.swingOut = h0[2]; s.swingOn = h0[0];
  return rate + y[0] * dt;
}
export const armTarget = want;
/** How hard the joint that worked hardest in the last small step pulled, as a share of the most it can (str: as for stepArms). */
export function armWork(str) { let most = 0; for (let i = 0; i < 6; i++) most = Math.max(most, Math.abs(pull[i]) / (ARMS.most[i % 3] * str)); return Math.min(1, most); }
