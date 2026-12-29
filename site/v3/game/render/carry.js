/* The board while its rider is off it: popped up from the road into his hand, and held between his arm and his side. By rules, from where his joints and feet are; nothing is posed for one board or one size of body.
     getting off   the front foot steps down beside the board, the other goes to the end behind him and presses it (w.q in walk.js, 0 to 1). The board turns up about its wheels until that end touches the
                   road, jumps off it standing up, and his hand takes it by the edge, the wheels toward his arm (w.carry, 0 to CATCH)
     tucked        he turns its grip in, lays it over and brings it in under his arm (w.carry, CATCH to 1). His arm never changes sides, so it never goes through the board: the grip against his hip, his arm over the wheels' side and his fingers round the lower edge
   w.end: which end he pressed, 1 the tail, -1 the nose, for someone who rode switch. The hand on that side has the board until he is back on it.
   Positions in the scene. ahead, up and out are his: the way he walks, and away from his body on the side of that hand. Drawing only. No DOM, no three.js. */
import { J, BONE } from './rig.js';
import { SKATER_SCALE as S } from './scale.js';
import { SHAPES } from './kit.js';

export const CATCH = 0.42; // of w.carry: the hand has the board
const PRESS = 0.7, RIDE = 0.1, AHEAD = 0.36, ASIDE = 0.17; // of w.q: the end begins to go down; m: the middle of the deck above the road; how far the board rolls on while he steps off; how far he stands beside it
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), soft = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v) => { const l = Math.sqrt(dot(v, v)) || 1e-6; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sum = (o, ...r) => { const v = [...o]; for (let i = 0; i < r.length; i += 2) for (let n = 0; n < 3; n++) v[n] += r[i][n] * r[i + 1]; return v; };

/** The size of the board a skater is drawn with, m from its middle. end: 1 the tail is pressed, -1 the nose. half: its width; tip: how far away the end is that he presses, and tipUp how much higher its underside is than the middle; axle: the wheels there. */
export function sizeOf(kit, end = 1) {
  const B = SHAPES[kit && kit.board] || SHAPES.plain, W = kit && kit.built, L = B.along, k = W ? Math.min(1.07, Math.max(0.86, W.long)) / (L[L.length - 1][0] - L[0][0]) : 1, t = end > 0 ? L[0] : L[L.length - 1];
  return { half: W ? W.wide / 2 : Math.max(...L.map((q) => q[1])), tip: Math.abs(t[0]) * k, tipUp: t[2] - 0.013, axle: W ? (end > 0 ? W.rear.x : W.front.x) : B.axle };
}

/** Where the board is while he presses its end. q: w.q; f: the way from that end to the other, level; at: the middle of it, on the road under it. Gives { at, x, y }: its middle, the way from the pressed end to the other, and the way its grip faces. */
export function pressed(B, q, f, at) {
  const most = Math.atan2(RIDE + B.tipUp, Math.max(0.1, B.tip - B.axle)), a = most * soft((q - PRESS) / (1 - PRESS)), c = Math.cos(a), n = Math.sin(a), up = [0, 1, 0];
  return { at: sum(at, f, (B.axle * c - RIDE * n - B.axle) * S, up, (B.axle * n + RIDE * c) * S), x: sum([0, 0, 0], f, c, up, n), y: sum([0, 0, 0], up, c, f, -n) };
}
/** How far the board has rolled on ahead of him, and how far he has moved aside of it, m. */
export const rolled = (w) => AHEAD * soft(w.q), aside = (w) => { const back = !w.was && w.carry > 0, c = back ? w.k0 : w.carry; return ASIDE * soft(w.q * 1.4) * (1 - soft((c - CATCH) / (1 - CATCH))) * (back ? w.carry / c : 1); };
/** Where the foot that presses stands: [along the board from its middle toward the end he does not press, up from the road to its sole], m. */
export function onEnd(B, q) { const p = pressed(B, q, [1, 0, 0], [0, 0, 0]), x = -(B.tip - 0.07); return [p.at[0] / S + p.x[0] * x + p.y[0] * 0.02, p.at[1] / S + p.x[1] * x + p.y[1] * (0.02 + B.tipUp * 0.5)]; }

/* the body a board is held against */
const frame = (j, heading, side, end) => {
  const v = (i) => [j[i * 3], j[i * 3 + 1], j[i * 3 + 2]], c = Math.cos(heading), n = Math.sin(heading), hips = v(J.HIPS), up = unit(sum(v(J.CHEST), hips, -1)), L = end > 0 ? 1 : 0, hip = sum(v(J.HIPN + L), v(J.HIPN + 1 - L), -1), sh = sum(v(J.SHN + L), v(J.SHN + 1 - L), -1);
  const out = [-n * side, 0, c * side], turned = unit(sum([0, 0, 0], unit(hip), 0.6, unit(sh), 0.3, out, 0.6)); turned[1] = 0; unit(turned); // it goes along with his hips and shoulders, but swings less than they do
  return { hips, up, out: turned, ahead: [turned[2] * side, 0, -turned[0] * side], shoulder: v(J.SHN + L), L };
};
/* a board between two ways of holding it, k of the way. The two axes are mixed and squared again: they are never opposite here */
const between = (a, b, k, t = k, r = t) => { const x = unit(sum([0, 0, 0], a.x, 1 - t, b.x, t)), y = sum([0, 0, 0], a.y, 1 - r, b.y, r); return { at: sum([0, 0, 0], a.at, 1 - k, b.at, k), x, y: unit(sum(y, x, -dot(x, y))), g: mix(a.g || 0, b.g || 0, k), over: mix(a.over || 0, b.over || 0, k) }; };
/** Where the hand holds a board h. over 0: by the edge. 1, from the catch on: that edge is the lower one under his arm, his hand lies over the wheels' side and his fingers go round it. */
export const holdAt = (h, B, side) => sum(h.at, cross(h.x, h.y), -side * (B.half + mix(0.01, -0.045, h.over)) * S, h.y, -0.055 * S * h.over, h.x, h.g * S);

/* how far the lowest corner of the pressed end is above the middle of a board h: its very end, or where it is widest, a hand's breadth before that */
const lowest = (h, B) => { const z = Math.abs(cross(h.x, h.y)[1]) * B.half; return Math.min(h.y[1] * B.tipUp - h.x[1] * B.tip - z * 0.5, h.y[1] * B.tipUp * 0.5 - h.x[1] * (B.tip - 0.07) - z) * S; };

/** The board in his hand. j: his joints, heading: the way he walks, side: 1 the hand is his right one, -1 left, K: his size, k: w.carry, from: where it left the road (pressed). Without from it is tucked. Gives { at, x, y, hand }. */
export function held(j, heading, side, end, K, B, k = 1, from = null, floor = -1e9) {
  const F = frame(j, heading, side, end), up = [0, 1, 0], none = [0, 0, 0];
  const tuck = { x: unit(sum(none, F.ahead, 1, up, 0.07)), g: 0.02, over: 1, at: null }; tuck.y = unit(sum(none, F.out, -1, up, -0.05)); tuck.y = unit(sum(tuck.y, tuck.x, -dot(tuck.x, tuck.y)));
  tuck.at = sum(F.hips, F.up, 0.0 * K + (B.half - 0.02) * S, F.out, 0.205 * K + 0.02 * S, F.ahead, 0.02 * K); // clear of his hips and his jacket, however wide it is
  let h = tuck; if (from && k < 1) {
    // he takes it standing up behind his arm, grip to the back: so his arm is on the wheels' side from the first, and stays there while the board is laid over
    const take = { x: unit(sum(none, up, 1, F.ahead, 0.05)), g: 0.2, over: 1, at: none }; take.y = sum(none, F.ahead, -1, F.out, 0.1); take.y = unit(sum(take.y, take.x, -dot(take.x, take.y)));
    const at = sum(F.shoulder, F.ahead, 0.21 * K, F.out, 0.07 * K, up, -0.44 * K), off = holdAt(take, B, side); take.at = sum(at, off, -1); take.at[1] = Math.max(take.at[1], floor + (B.tip + 0.05) * S);
    if (k < CATCH) {
      const u = k / CATCH, n = Math.sin(Math.PI * u); h = between(from, take, 1 - (1 - u) ** 2, soft(u)); h.at = sum(h.at, F.ahead, 0.14 * K * n, F.out, 0.25 * K * n);
      h.at[1] = Math.max(h.at[1], from.at[1] + lowest(from, B) - lowest(h, B)); // it turns faster than it rises, so its end is kept on the road until it is off it
      const ready = sum(F.shoulder, F.ahead, 0.42 * K, F.out, 0.05 * K, up, -0.28 * K), t = soft((u - 0.38) / 0.62); h.hand = sum(none, ready, 1 - t, holdAt(h, B, side), t); // his hand waits in front of him until the board has come up beside it
    } else { // round his hand: first the grip turns in to face him, then the board lies down along his side. Meanwhile its lower end swings out, clear of the knee that comes forward
      const u = (k - CATCH) / (1 - CATCH), t = soft(u), n = Math.sin(Math.PI * t); h = between(take, tuck, t, soft(u), soft(u / 0.35)); h.x = unit(sum(h.x, F.out, -0.6 * Math.sin(Math.PI * u))); h.y = unit(sum(h.y, h.x, -dot(h.x, h.y))); h.at = none;
      h.at = sum(sum(at, tuck.at, t, at, -t), holdAt({ ...tuck, at: none }, B, side), t, holdAt(h, B, side), -1, F.out, 0.12 * K * n, F.ahead, -0.03 * K * n, up, -0.06 * K * n); }
  }
  h.hand ||= holdAt(h, B, side); h.F = F; return h;
}

/** Take the hand of limb L (0 the nose side, 1 the tail side) to `to`, k of the way, and find the elbow: a little back, and toward `way`, off the board's wheels' side. Both bones keep their length. */
export function reach(j, F, to, K, k, way = null) {
  if (k <= 0) return; const E = (J.ELBN + F.L) * 3, H = (J.HANDN + F.L) * 3, sh = F.shoulder, a = BONE.upper * K, b = BONE.fore * K, hand = [mix(j[H], to[0], k), mix(j[H + 1], to[1], k), mix(j[H + 2], to[2], k)], d = sum(hand, sh, -1), l0 = Math.sqrt(dot(d, d)) || 1e-6, l = clamp(l0, Math.abs(a - b) + 0.02 * K, (a + b) * 0.995);
  unit(d); const along = (a * a - b * b + l * l) / (2 * l), off = Math.sqrt(Math.max(0, a * a - along * along)), was = [j[E] - sh[0], j[E + 1] - sh[1], j[E + 2] - sh[2]], w = sum(sum([0, 0, 0], unit(was), 1 - k), way || F.out, 0.8 * k, F.ahead, -0.3 * k), p = unit(sum(w, d, -dot(w, d)));
  for (let i = 0; i < 3; i++) { j[E + i] = sh[i] + d[i] * along + p[i] * off; j[H + i] = sh[i] + d[i] * l; }
}
