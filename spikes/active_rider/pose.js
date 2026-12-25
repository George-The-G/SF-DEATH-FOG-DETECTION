/* EXPERIMENT, not in the game: a skater with no key poses. Every frame the pose is worked out from what the body has to do:

     feet      stay on the board; the back heel may come up
     balance   the weight sits where the push of the wheels goes through it: the harder they push, the further it hangs off the board
     joints    bend only as people's do: an ankle folds about 28 degrees over a flat foot, a hip hardly opens backwards, a waist turns 50
     effort    of the poses that do all that, the one that costs least: a back that has to be held up, a knee held bent, an arm held out
     intent    the height the thumb asks for, eyes down the road, arms out when there is something to balance

   Heelside and toeside are never named. Leaning back over the heels the legs do the leaning, because a hip does not fold that way; over the toes the ankles run out and the
   back has to fold. Style is only what counts as comfortable (STYLE), so it can never put a foot off the board or a body off balance.
   Drawing only: reads what slide.js shows, writes nothing back. Units: metres, radians. Frame as in render/rig.js: +x nose, +y up from the street, +z right of the nose. */
import { J, BONE, DECK } from '../../site/v3/game/render/rig.js';
import { tameArms, tameWaist } from '../../site/v3/game/render/human.js';

export const STYLE = {
  stand: 0.94, ride: 0.87, squat: 0.45, // height of the hips above the street, standing in a slide, just riding, squatting
  feet: 0.26, front: 45, back: 85, backToe: 52, // half the distance between the feet; how they stand, degrees from straight ahead, and the back one when the weight is over the toes
  knee: 30, upright: 1, // degrees of bend that feel right, and how much the rider minds a back that is not upright
  arms: 24, wings: 84, elbow: 62, open: 18, // degrees the arms hang out when nothing is happening, and when all is; how bent the elbows are; how far the chest turns to the road
  swing: 34, reach: 0.6, pull: 46, throw: 58, // degrees the shoulders turn to start a slide or to stop one; how much the front arm points down the road; how far the back arm pulls back, and swings forward
  downhill: 28, // how far a check on the toes opens the hips and chest to the road below, to catch the turn
  tuck: 0.55, fold: 78, tuckHip: 16, tuckChest: 0, // a full tuck: height of the hips, how flat the back goes, degrees the hips and chest stay turned from the road
  sinkIn: 0.07, ready: 1, touch: 1, // leaning a tuck into a turn: how much deeper it goes, how much the arms come off the back and get ready, and whether the glove goes down before any slide
  glove: [0.24, -0.6, -0.02, 0.56], crouch: 0.4, // where a hand goes on the road, ahead and out over the toes, sliding on the heels and on the toes; how low the hips are then
  kick: 1, // how much body goes into kicking the board out
  quick: 1, // how fast it moves
  // what a style can add; none of it is there in the plain skater
  wing: 0, stiff: 0, lay: 0, // standing on the heels: degrees both arms go up; how straight the arms are, 0 to 1, in any slide; and how far the back lies along the push instead of standing up
  dip: 0, hinge: 0, heel: 0, aim: 0, trail: 0, // on the toes: metres lower than on the heels, degrees the back folds further, metres the back heel comes up, degrees the front arm and the back one lift
  brace: 0, high: 0, proud: 0, // squatting on the heels: back arm straight down behind the front heel, degrees the front arm goes up, how straight the back stands, 0 to 1
  sink: 1, // how deep the legs give when the wheels grip again
};
/* the same rules with other comforts. From measured footage (docs/game/ANIMATION_REFERENCE.md); what is a guess is said there and in README.md */
export const STYLES = {
  plain: {},
  freeride: { stand: 1, knee: 12, wing: 0, lay: 1, stiff: 0.85, reach: 0.9, pull: 22, swing: 40, downhill: 34, dip: 0.13, hinge: 44, heel: 0.15, aim: 28, trail: -4, brace: 1, high: 52, proud: 1, sink: 2.1, kick: 1.3 },
};
const R = Math.PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, hyp = Math.hypot;
const ANKLE = 0.075, FOOT = DECK + ANKLE;
/* the numbers the search may move: hips along, up, out over the toes; pelvis and chest turned (from the nose, toward the toes); back folded forward and to the tail; heels of the
   front and back foot; and for the front arm, then the back one: raised, brought forward, elbow */
const HX = 0, HU = 1, HT = 2, PY = 3, CY = 4, BF = 5, BS = 6, LF = 7, LB = 8, AF = 9, AB = 12, N = 15;
const STEP = [2e-3, 2e-3, 2e-3, 5e-3, 5e-3, 5e-3, 5e-3, 2e-3, 2e-3, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01];
/* how quickly each follows, 1/s: hips and legs first, then the back, the arms last */
const RATE = [15, 15, 15, 13, 15, 15, 13, 14, 14, 9, 8, 8, 8, 7, 7];
const ARM = [J.ELBN, J.ELBT, J.HANDN, J.HANDT].flatMap((i) => [i * 3, i * 3 + 1, i * 3 + 2]);
const MASS = { trunk: 0.5, head: 0.08, upper: 0.027, fore: 0.022, thigh: 0.1, shin: 0.061 };

/** createPose(style): body(mem, p, dt, slide) for a skater's `body` field (see rig.js). */
export function createPose(style = {}) {
  const S = { ...STYLE, ...style }, x = new Float64Array(N), v = new Float64Array(N), goal = new Float64Array(N), res = new Float64Array(64), res1 = new Float64Array(64), Jm = new Float64Array(64 * N), A = new Float64Array(N * N), b = new Float64Array(N), trial = new Float64Array(N);
  const j = new Float64Array(51), com = [0, 0, 0], want = { hip: S.ride, tilt: 0, busy: 0, look: 0, toe: 0, turn: 0, slid: 0, open: 0, pop: 0, tuck: 0, hand: 0, toes: 1, squat: 0, stood: 0, rail: 0, ready: 0, shove: 0, lean: 0 }, facts = {}, feet = [S.front * R, S.back * R], keep = new Float64Array(N), raw = new Float64Array(12), eased = new Float64Array(12); let count = 0, stuck = 0, fresh = true, was = false, load = 0, loadV = 0, handV = 0, shoveV = 0, stance = 0;
  const set = (i, a, u, t) => { j[i * 3] = a; j[i * 3 + 1] = u; j[i * 3 + 2] = t; };

  /* Everything below is for a rider whose front foot is on the +x side and whose toes point to +t; it is turned round for the others at the end. */
  const limb = (a, m, e, L1, L2, dx, dy, dt) => { // two bones, the middle one pushed toward (dx, dy, dt)
    a *= 3; m *= 3; e *= 3; let ex = j[e] - j[a], ey = j[e + 1] - j[a + 1], et = j[e + 2] - j[a + 2], d = hyp(ex, ey, et) || 1e-6; const l = Math.min(d, (L1 + L2) * 0.998); ex /= d; ey /= d; et /= d;
    const k = (L1 * L1 - L2 * L2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, L1 * L1 - k * k)), q = dx * ex + dy * ey + dt * et; dx -= q * ex; dy -= q * ey; dt -= q * et; const n = hyp(dx, dy, dt) || 1e-6;
    j[m] = j[a] + ex * k + (dx / n) * h; j[m + 1] = j[a + 1] + ey * k + (dy / n) * h; j[m + 2] = j[a + 2] + et * k + (dt / n) * h; return d - l;
  };
  const bendOf = (a, m, e) => { a *= 3; m *= 3; e *= 3; const ax = j[m] - j[a], ay = j[m + 1] - j[a + 1], at = j[m + 2] - j[a + 2], bx = j[e] - j[m], by = j[e + 1] - j[m + 1], bt = j[e + 2] - j[m + 2]; return Math.acos(clamp((ax * bx + ay * by + at * bt) / (hyp(ax, ay, at) * hyp(bx, by, bt)), -1, 1)); };

  /** Joints of the body the numbers q describe. */
  function build(q) {
    const yaw = feet; let short = 0;
    for (let s = 0; s < 2; s++) { const c = Math.cos(yaw[s]), n = Math.sin(yaw[s]), X = s ? -S.feet : S.feet, lift = Math.max(0, q[LF + s]), f = lift * 0.4; set(J.ANKN + s, X - c * 0.05 + c * f, FOOT + lift, -n * 0.05 + n * f); set(J.TOEN + s, X + c * 0.13, FOOT - 0.045, n * 0.13); }
    const hc = Math.cos(q[PY]), hs = Math.sin(q[PY]); set(J.HIPS, q[HX], q[HU], q[HT]); set(J.HIPN, q[HX] + hs * BONE.hip, q[HU], q[HT] - hc * BONE.hip); set(J.HIPT, q[HX] - hs * BONE.hip, q[HU], q[HT] + hc * BONE.hip);
    for (let s = 0; s < 2; s++) { const y = yaw[s] - (s ? 0.35 : 0) * (0.4 + 0.6 * want.toe) - (s ? 0.6 * want.tuck * (1 - 0.6 * want.toe * want.lean) + 0.35 * want.squat * (1 - want.toe) : 0.4 * want.tuck * (1 - 0.7 * want.toe * want.lean) + 0.6 * want.hand * want.toe); short += Math.max(0, limb(s ? J.HIPT : J.HIPN, J.KNEEN + s, J.ANKN + s, BONE.thigh, BONE.shin, Math.cos(y), s ? 0.12 - 0.5 * want.tuck : 0.12, Math.sin(y))); }
    // the back: folded forward the way the ribs face, half way between hips and chest
    const mid = q[PY] + (q[CY] - q[PY]) * 0.5, mc = Math.cos(mid), ms = Math.sin(mid), sf = Math.sin(q[BF]), ss = Math.sin(q[BS]), up = Math.sqrt(Math.max(0.02, 1 - sf * sf - ss * ss)), tx = mc * sf - ms * ss, tt = ms * sf + mc * ss;
    facts.far = 0; const cx = q[HX] + tx * BONE.spine, cu = q[HU] + up * BONE.spine, ct = q[HT] + tt * BONE.spine; set(J.CHEST, cx, cu, ct);
    let gx = Math.cos(q[CY]), gu = 0, gt = Math.sin(q[CY]); const d = gx * tx + gt * tt; gx -= d * tx; gu -= d * up; gt -= d * tt; const gl = hyp(gx, gu, gt); gx /= gl; gu /= gl; gt /= gl;
    const ox = up * gt - tt * gu, ou = tt * gx - tx * gt, ot = tx * gu - up * gx; // out to the front shoulder
    set(J.SHN, cx + ox * BONE.shoulder, cu + ou * BONE.shoulder, ct + ot * BONE.shoulder); set(J.SHT, cx - ox * BONE.shoulder, cu - ou * BONE.shoulder, ct - ot * BONE.shoulder);
    { const nx = tx * 0.75, nu = up + 0.35, nt = tt * 0.75, l = BONE.neck / hyp(nx, nu, nt); set(J.HEAD, cx + nx * l, cu + nu * l, ct + nt * l); }
    for (let s = 0; s < 2; s++) {
      const i = s ? AB : AF, k = s ? -1 : 1, ce = Math.cos(q[i]), se = Math.sin(q[i]), ca = Math.cos(q[i + 1]), sa = Math.sin(q[i + 1]), fl = q[i + 2];
      const ux = -tx * ce + se * (ox * k * ca + gx * sa), uu = -up * ce + se * (ou * k * ca + gu * sa), ut = -tt * ce + se * (ot * k * ca + gt * sa);
      let wx = gx + tx * 0.35, wu = gu + up * 0.35, wt = gt + tt * 0.35; const e = wx * ux + wu * uu + wt * ut; wx -= e * ux; wu -= e * uu; wt -= e * ut; const wl = hyp(wx, wu, wt) || 1e-6, c = Math.cos(fl), n = Math.sin(fl) / wl, a = (s ? J.SHT : J.SHN) * 3;
      const ex = j[a] + ux * BONE.upper, eu = j[a + 1] + uu * BONE.upper, et = j[a + 2] + ut * BONE.upper; set(J.ELBN + s, ex, eu, et); set(J.HANDN + s, ex + (ux * c + wx * n) * BONE.fore, eu + (uu * c + wu * n) * BONE.fore, et + (ut * c + wt * n) * BONE.fore);
      // a hand with somewhere to be: in a tuck on the middle of the back, dropped in front of the shoulders as it leans into a turn, on the road inside the turn in a glove down
      const road = s === want.toes ? want.hand : 0, rail = s ? want.rail : 0, held = Math.max(want.tuck, road, rail); if (held > 0.01) {
        const h = (J.HANDN + s) * 3, H = J.HIPS * 3, g = want.toes * 2, ready = want.lean * S.ready, mix = Math.min(1, road / Math.max(0.01, held)), out = (0.22 * Math.sin(Math.PI * held) * (1 - mix) + 0.24 * Math.sin(Math.PI * ready) * want.tuck * (1 - mix)) * k; let bx, bu, bt, px, pu, pt; // out: it goes round the body, not through it
        if (rail > want.tuck) { bx = 0.06; bu = 0.33; bt = -0.2; px = ox * k * 0.7; pu = 0.2; pt = -0.7; }
        else {
          const back = s ? 0.2 : 0.14, w = 1 - ready; bx = (j[H] + tx * back - gx * 0.15 + ox * k * 0.01) * w + (j[a] + 0.1) * ready; bu = (j[H + 1] + up * back - gu * 0.15 + ou * k * 0.01) * w + Math.max(0.26, j[a + 1] - 0.4) * ready; bt = (j[H + 2] + tt * back - gt * 0.15 + ot * k * 0.01) * w + (j[a + 2] - 0.06 * k) * ready;
          px = (ox * k - gx * 0.5) * w + (ox * k * 0.7 - 0.5) * ready; pu = (ou * k - gu * 0.5) * w + 0.35 * ready; pt = (ot * k - gt * 0.5) * w + ot * k * 0.7 * ready;
        }
        if (mix > 0) { const q = want.tuck > 0.01 ? mix : 1, z = [S.glove[g], 0.03, S.glove[g + 1], ox * k * 0.5, 0.6, (g ? 1 : -1) * 0.5]; bx += (z[0] - bx) * q; bu += (z[1] - bu) * q; bt += (z[2] - bt) * q; px += (z[3] - px) * q; pu += (z[4] - pu) * q; pt += (z[5] - pt) * q; }
        for (const [i, to, o] of [[0, bx, ox], [1, bu, ou], [2, bt, ot]]) j[h + i] += (to - j[h + i]) * held + o * out;
        const m = (J.ELBN + s) * 3, qx = (j[m] - j[a]) / BONE.upper, qu = (j[m + 1] - j[a + 1]) / BONE.upper, qt = (j[m + 2] - j[a + 2]) / BONE.upper; // the elbow goes over from where it was
        facts.far += Math.max(0, limb(s ? J.SHT : J.SHN, J.ELBN + s, J.HANDN + s, BONE.upper, BONE.fore, qx + (px - qx) * held, qu + (pu - qu) * held, qt + (pt - qt) * held)) * held;
      }
    }
    // where the weight is
    com[0] = com[1] = com[2] = 0; const add = (p1, p2, m, k = 0.5) => { for (let i = 0; i < 3; i++) com[i] += (j[p1 * 3 + i] * (1 - k) + j[p2 * 3 + i] * k) * m; };
    add(J.HIPS, J.CHEST, MASS.trunk, 0.55); add(J.CHEST, J.HEAD, MASS.head, 1); for (let s = 0; s < 2; s++) { add(J.SHN + s, J.ELBN + s, MASS.upper); add(J.ELBN + s, J.HANDN + s, MASS.fore, 0.6); add(s ? J.HIPT : J.HIPN, J.KNEEN + s, MASS.thigh, 0.45); add(J.KNEEN + s, J.ANKN + s, MASS.shin, 0.5); }
    const all = MASS.trunk + MASS.head + 2 * (MASS.upper + MASS.fore + MASS.thigh + MASS.shin); for (let i = 0; i < 3; i++) com[i] /= all;
    facts.ou = ou; facts.ox = ox; facts.tx = tx; facts.up = up; facts.tt = tt; facts.short = short; facts.yaw = yaw;
  }

  /** What is wrong with a pose, as a list of numbers whose squares add up to its cost. */
  function judge(q, r) {
    build(q); let n = 0; const over = (d, soft) => { r[n++] = d > 0 ? d / soft : 0; }, like = (d, soft) => { r[n++] = d / soft; };
    // balance. The feet can move the push a few centimetres, heel to toe, and that costs little; past the edge of the shoe there is nothing
    const lift = Math.max(0, q[LB]) + Math.max(0, q[LF]), tan = Math.tan(want.tilt), foot = com[2] - 0.02 - tan * (com[1] - DECK); const in1 = 0.24 * want.hand * want.toes, in2 = 0.24 * want.hand - in1; // a hand on the road holds some of it too
    like(foot - (in1 - in2) * 0.6, 0.07 + 0.05 * want.hand); over(foot - 0.085 - in1, 0.01); over(-foot - 0.055 - in2, 0.01); over(facts.far, 0.008);
    like(com[0] - 0.035, 0.04); over(facts.short, 0.004);
    // the height asked for
    like(hyp(q[HU] - FOOT, q[HT], q[HX]) - (want.hip - FOOT), 0.055); over(0.42 - 0.08 * want.hand - q[HU], 0.01); // measured along the legs: leaning off the board is not standing up
    for (let s = 0; s < 2; s++) {
      const a = (J.ANKN + s) * 3, k = (J.KNEEN + s) * 3, y = facts.yaw[s], h = Math.max(0, q[LF + s]), sx = j[k] - j[a], su = j[k + 1] - j[a + 1], st = j[k + 2] - j[a + 2], sole = Math.asin(clamp(h / 0.17, 0, 0.95));
      const fold = Math.atan2(sx * Math.cos(y) + st * Math.sin(y), su) - sole; over(fold - 28 * R, 3 * R); over(-fold - 25 * R, 4 * R); like(fold - 8 * R, 45 * R); // shin over the foot
      const knee = bendOf(s ? J.HIPT : J.HIPN, J.KNEEN + s, J.ANKN + s); like(knee - (s ? S.knee + 14 + 30 * want.ready - 55 * want.shove : S.knee + 18 * want.ready + 16 * want.shove) * R, (34 - 14 * want.shove) * R); over(8 * R - knee, 4 * R); over(knee - 140 * R, 4 * R);
      const H = (s ? J.HIPT : J.HIPN) * 3, wx = j[k] - j[H], wu = j[k + 1] - j[H + 1], wt = j[k + 2] - j[H + 2], c = Math.cos(q[PY]), o = Math.sin(q[PY]), fx = c * facts.up, fu = -(c * facts.tx + o * facts.tt), ft = o * facts.up; // thigh against the back, front to back
      over(-Math.atan2(wx * fx + wu * fu + wt * ft, -(wx * facts.tx + wu * facts.up + wt * facts.tt)) - 12 * R, 5 * R); // no further open than this
      { const sg = s ? -1 : 1, across = -(wx * o - wt * c) * sg; over(Math.asin(clamp(across / BONE.thigh, -1, 1)) - 24 * R, 5 * R); } // a knee crosses in front of the other only so far
      like(h - (s ? 0.07 * want.tuck : 0), s ? 0.07 : 0.02); over(-q[LF + s], 0.004); over(h - (s ? 0.12 + 0.5 * Math.max(0, S.heel - 0.1) : 0.04), 0.01); if (want.tuck > 0.01 && s) like((q[LB] - 0.07) * want.tuck, 0.03); if (s && want.shove > 0.02) like((q[LB] - 0.09) * want.shove, 0.03); if (s && S.heel) like((q[LB] - S.heel) * want.stood * want.toe, 0.025);
    }
    // the back is a weight on the hips: easiest along the push, but people like it, and their eyes, upright
const T = want.tuck, L = want.hand, toed = want.stood * want.toe, sat = want.squat * (1 - want.toe) * (1 - L), side = Math.atan2(facts.tt, T > 0.01 ? hyp(facts.up, facts.tx * T) : facts.up); // in a tuck the back lies along the board and leans over into the turn with the rest
    like(side - want.tilt * (1 - 0.8 * S.proud * sat), (60 - 30 * T - 46 * S.proud * sat - 44 * S.lay * want.stood * (1 - want.toe)) * R); like(Math.atan2(facts.tx, facts.up), (30 + 200 * T + 30 * L) * R); like(q[BF] - (12 + (S.fold - 12) * T + S.hinge * toed - 8 * S.proud * sat) * R, (46 / S.upright - 34 * T - (S.hinge ? 34 * toed : 0) - 34 * S.proud * sat) * R); like(q[BS], 26 * R); if (T > 0.01) { like(facts.ou * T * (1 - 0.8 * want.lean), 0.04); like(facts.ox * T * (1 - 0.7 * want.lean), 0.08); } over(side - 68 * R, 5 * R); over(-q[BF] - 14 * R, 5 * R); over(q[BF] - (66 + 16 * T + (S.hinge ? 10 * toed : 0)) * R, 5 * R); over(Math.abs(q[BS]) - (24 + 12 * L) * R, 4 * R);
    // turned to the road. The hips go with the feet, the chest with the eyes as far as the waist lets it
    const hips = (facts.yaw[0] + facts.yaw[1]) / 2 - S.downhill * want.open * R; like(q[PY] - hips - (S.tuckHip * R - hips) * T, (16 - 5 * want.open + 8 * L * (1 - want.toe)) * R); const twist = (q[CY] - q[PY]); like(twist + ((S.open - S.swing * want.turn + 0.5 * S.downhill * want.open) * (1 - T) * (1 - L) + (S.tuckHip - S.tuckChest) * T + 34 * L * (1 - want.toes)) * R, (26 - 14 * Math.abs(want.turn) * (1 - L) + 60 * T) * R); over(Math.abs(twist) - 42 * R, 4 * R); over(Math.abs(q[CY] - want.look) - 72 * R, 14 * R);
    // arms: hang when nothing is happening, out like a tightrope walker's when there is, but free to go where they help the balance
    const el = (S.arms + (S.wings - S.arms) * want.busy + (38 - S.arms - (S.wings - S.arms) * want.busy) * T) * R, bent = S.elbow * (1 - 0.55 * want.busy) * R; // the front arm points down the road; the back one swings forward as the shoulders start a slide and is pulled back and away to stop it
    const easy = (30 - 22 * want.busy) * R, k = want.slid * (1 - T), point = clamp(want.look - q[CY] + 90 * R, -20 * R, 95 * R), fwd = [easy + 28 * R * T + (point - easy) * S.reach * k, easy + 12 * R * T + (want.turn < 0 ? S.throw * -want.turn : -S.pull * Math.sqrt(want.turn)) * k * R];
    const heeled = want.stood * (1 - want.toe), up1 = [S.wing * heeled + S.aim * toed + S.high * sat, S.wing * heeled + S.trail * toed], flat = 1 - S.stiff * Math.max(want.stood, sat);
    for (const i of [AF, AB]) { const e = i === AF ? 0 : 1; like(q[i] - el - up1[e] * R + (i === AB && want.turn < 0 ? 22 * R * -want.turn * k : 0), 20 * R); like(q[i + 1] - fwd[i === AF ? 0 : 1], 20 * R); like(q[i + 2] - (i === AF ? bent * 0.75 * flat : bent * (1.2 + 0.6 * S.stiff)), (28 - 12 * S.stiff) * R); over(q[i] - (120 + 20 * S.stiff) * R, 5 * R); over(8 * R - q[i], 5 * R); over(5 * R - q[i + 2], 4 * R); }
    return count = n;
  }

  /** A few steps downhill in cost from the last answer (Gauss-Newton). It starts next to the answer, so one or two are enough. */
  function search(steps) {
    let n = judge(goal, res); for (let it = 0; it < steps; it++) {
      let cost = 0; for (let i = 0; i < n; i++) cost += res[i] * res[i];
      for (let k = 0; k < N; k++) { const keep = goal[k]; goal[k] += STEP[k]; judge(goal, res1); goal[k] = keep; for (let i = 0; i < n; i++) Jm[k * 64 + i] = (res1[i] - res[i]) / STEP[k]; }
      for (let damp = 0.02, tries = 0; tries < 4; tries++, damp *= 8) {
        for (let a = 0; a < N; a++) { for (let c = a; c < N; c++) { let t = 0; for (let i = 0; i < n; i++) t += Jm[a * 64 + i] * Jm[c * 64 + i]; A[a * N + c] = A[c * N + a] = t; } let t = 0; for (let i = 0; i < n; i++) t += Jm[a * 64 + i] * res[i]; b[a] = -t; A[a * N + a] *= 1 + damp; A[a * N + a] += damp; }
        for (let a = 0; a < N; a++) for (let c = a + 1; c < N; c++) { const f = A[c * N + a] / A[a * N + a]; if (f) { for (let i = a; i < N; i++) A[c * N + i] -= f * A[a * N + i]; b[c] -= f * b[a]; } }
        for (let a = N - 1; a >= 0; a--) { let t = b[a]; for (let i = a + 1; i < N; i++) t -= A[a * N + i] * b[i]; b[a] = t / A[a * N + a]; }
        for (let k = 0; k < N; k++) trial[k] = goal[k] + clamp(b[k], -0.35, 0.35);
        const m = judge(trial, res1); let c1 = 0; for (let i = 0; i < m; i++) c1 += res1[i] * res1[i]; if (c1 < cost) { goal.set(trial); res.set(res1); break; }
      }
    }
  }

  const begin = () => goal.set([want.tilt * 0.02, want.hip, Math.sin(want.tilt) * (want.hip - FOOT), 1.05, 0.8, 0.3, 0, 0, 0, 0.5, 0.4, 0.8, 0.5, 0.4, 1]), total = (l) => { let c = 0; for (let i = 0; i < count; i++) c += l[i] * l[i]; return c; };

  function body(mem, p, dt, slide) {
    const st = p.stance === -1 ? -1 : 1, lead = p.fakie ? -1 : 1, on = p.state === 2 || Math.abs(slide) > 0.2, s = Math.sin(slide), wide = Math.abs(s);
    /* turn everything to a rider with the front foot at +x and the toes at +t: x = lead * X, z = zs * t, with zs the side the toes are on */
    const zs = -st, push = p.push ?? (p.lean || 0) * lead; // the way the wheels push the rider, + to the right of the nose
    if (stance !== st * 2 + lead) { if (stance && Math.sign(stance) === st) { // riding switch swaps what the front limb is
        const swap = (o) => { o[HX] *= -1; o[BS] *= -1; for (let i = 0; i < 3; i++) [o[AF + i], o[AB + i]] = [o[AB + i], o[AF + i]]; [o[LF], o[LB]] = [o[LB], o[LF]]; }; swap(goal); swap(x); swap(v); for (const o of [goal, x]) { o[PY] = Math.PI - o[PY]; o[CY] = Math.PI - o[CY]; } v[PY] *= -1; v[CY] *= -1; [feet[0], feet[1]] = [Math.PI - feet[1], Math.PI - feet[0]]; } else fresh = true; stance = st * 2 + lead; }
    if (was && !on) loadV += 1.5 * S.sink; was = on; loadV += (-load * 70 - loadV * 13) * dt; load += loadV * dt; // the wheels grip again and the legs take it
    const low = Math.max(0, p.low || 0), roll = S.ride - 0.36 * low + 0.06 * Math.max(0, -(p.low || 0)), slid = S.stand + (S.squat - S.stand) * Math.min(1, p.sit || 0), k = on ? ease(0, 0.5, wide) : 0;
    { const f = 1 - Math.exp(-dt * 9), sit = on ? p.sit || 0 : 0; want.tuck += ((on ? 0 : p.tuck || 0) - want.tuck) * f; { const to = ease(0.14, 0.34, Math.abs(want.tilt)) - want.lean; want.lean += to * (to > 0 ? f * 0.7 : 1 - Math.exp(-dt * 2.5)); } // from one side to the other the arms stay out
      
      // a carve about to let go is felt first: lower, on bent knees. When it goes, the back leg straightens and shoves the board out, harder the faster the body was already going
      want.ready += ((on ? 0 : p.near || 0) - want.ready) * f; shoveV += (-want.shove * 130 - shoveV * 17) * dt; want.shove = clamp(want.shove + shoveV * dt, 0, 1); if (want.hand < 0.08) want.toes = want.tilt > 0 ? 1 : 0; { const w = 10, n = 4, touch = S.touch * want.tuck * (1 - k) * (0.4 * ease(0.2, 0.34, Math.abs(want.tilt)) + 0.6 * ease(0.4, 0.52, Math.abs(want.tilt))), down = Math.max(touch, k * ease(1.15, 1.75, sit)) * (1 - ease(3, 6, Math.abs(p.slideV || 0))); for (let i = 0; i < n; i++) { handV += (((want.tilt > 0 ? 1 : 0) === want.toes ? down - want.hand : -want.hand) * w * w - 2 * w * handV) * dt / n; want.hand = clamp(want.hand + handV * dt / n, 0, 1); } } want.squat += (k * ease(0.4, 1, sit) - want.squat) * f; want.stood = Math.max(0, k * want.slid - want.squat); want.rail += (S.brace * k * ease(0.6, 1, sit) * (1 - ease(1.2, 1.7, sit)) * (1 - want.toe) * (1 - ease(3, 6, Math.abs(p.slideV || 0))) - want.rail) * f * 0.6; }
    want.hip = clamp(roll + (slid - roll) * k + (S.crouch + 0.06 * want.toe - S.squat) * want.hand * (1 - want.tuck) - S.sinkIn * want.lean * want.tuck * (1 - 0.8 * want.toe) - 0.07 * want.ready * (1 - want.tuck) + 0.06 * want.shove + (S.tuck - roll) * want.tuck - S.dip * want.stood * want.toe + 0.05 * (p.light || 0) - load, 0.42 - 0.04 * want.hand, 0.98); want.tilt = push * zs; want.toe += (ease(0.05, 0.4, want.tilt) - want.toe) * Math.min(1, dt * 10);
    want.busy = Math.max(ease(0.08, 0.5, Math.abs(want.tilt)) * ease(1, 7, p.speed), 0.7 * (p.light || 0), 0.5 * ease(3, 8, Math.abs(p.slideV || 0)));
    { const spin = ease(2.5, 6, Math.abs(p.slideV || 0)), f = fresh ? 1 : 1 - Math.exp(-dt * 9), T = want.tuck * want.lean, to = [S.front + 12 * T * (1 - 2 * want.toe), S.back + (S.backToe - S.back) * want.toe - 4 * want.open - 12 * T * want.toe]; for (let i = 0; i < 2; i++) feet[i] += (to[i] * R + (80 - to[i]) * R * spin - feet[i]) * f; } // the feet pivot on their balls, both nearly square in a fast spin
    { const f = 1 - Math.exp(-dt * 25); want.turn += (clamp((p.turn || 0) * lead * zs, -1, 1) - want.turn) * f; want.slid += ((on ? 1 : 0) - want.slid) * f * 0.35; } // + turns the chest toward the tail, - opens it to the nose
    want.open += ((on ? want.toe * ease(0.5, 1, wide) * ease(0.05, 0.3, -want.turn) : 0) - want.open) * (1 - Math.exp(-dt * 7)); // on the toes a rider ends up scrunched over the board; to hold it there, or to stop it going round, the chest has to come open to the road
    /* the kick that breaks the last of the grip: the hips throw themselves into the turn and up off the board, and the legs push it out from under them */
    { const k = p.pop || 0, going = clamp(hyp(v[HX], v[HU], v[HT]) / 0.9, 0, 1), hit = (k - want.pop) * S.kick * (0.75 + 0.6 * going); want.pop = k; if (hit > 0.01 && !fresh) { const way = Math.sign(want.tilt || 1); shoveV += 34 * hit; v[HU] += 1.9 * hit; v[HT] += 1.7 * hit * way; v[PY] += 3 * hit * way; v[CY] += 6 * hit * way; v[BF] -= 2.2 * hit; v[LB] += way > 0 ? 0.9 * hit : 0; } }
    if (!fresh) { const d = clamp((p.slideV || 0) * dt, -0.2, 0.2) * lead * zs; x[CY] -= d * 0.5; x[PY] -= d * 0.15; x[AF + 1] += d * 0.3; x[AB + 1] -= d * 0.3; } // the upper body has a turn of its own: the board spins under it, and the arms trail
    const tz = -Math.sin(slide) * zs, tx = Math.cos(slide) * lead; want.look = Math.atan2(tz, Math.max(0.05, tx)); // the road, from the front of the board toward the toes
    const still = fresh; if (fresh) { begin(); search(30); x.set(goal); v.fill(0); fresh = false; } else { search(2); if (stuck > 0) stuck--; else if (total(res) > 14) { const c = total(res); keep.set(goal); begin(); search(12); if (total(res) > c * 0.9) goal.set(keep); stuck = 12; } } // in a corner of its own making: look again from standing easy
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps; for (let n = 0; n < steps; n++) for (let i = 0; i < N; i++) { const w = RATE[i] * S.quick; v[i] += ((goal[i] - x[i]) * w * w - 2 * 0.85 * w * v[i]) * h; x[i] += v[i] * h; }
    judge(x, res1); facts.com = [...com]; facts.tilt = want.tilt; facts.cost = total(res1);
    // back to the board's own frame: N is the limb at the nose, whichever leads
    const o = mem.j, put = (to, from) => { o[to * 3] = j[from * 3] * lead; o[to * 3 + 1] = j[from * 3 + 1]; o[to * 3 + 2] = j[from * 3 + 2] * zs; };
    put(J.HIPS, J.HIPS); put(J.CHEST, J.CHEST); put(J.HEAD, J.HEAD); for (const a of [J.HIPN, J.SHN, J.KNEEN, J.ANKN, J.TOEN, J.ELBN, J.HANDN]) { put(a, lead > 0 ? a : a + 1); put(a + 1, lead > 0 ? a + 1 : a); }
    tameWaist(o); for (let i = 0; i < 12; i++) raw[i] = o[ARM[i]];
    tameArms(o, st); { const f = still ? 1 : 1 - Math.exp(-dt * 14); for (let i = 0; i < 12; i++) { eased[i] += (o[ARM[i]] - raw[i] - eased[i]) * f; o[ARM[i]] = raw[i] + eased[i]; } } // a shoulder at its limit lets go gradually, not from one frame to the next
    const face = clamp(want.look - x[CY], -1.35, 1.35) + x[CY]; mem.face = Math.atan2(Math.sin(face) * zs, Math.cos(face) * lead);
  }
  body.facts = facts; body.want = want; body.at = x; body.style = S; body.goal = goal; body.joints = j; return body;
}
