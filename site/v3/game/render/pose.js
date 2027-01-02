/* The new skater's body (skater/player.js): a skater with no key poses. Every frame the pose is worked out from what the body has to do:

     feet      stay on the board; the back heel may come up, but not on a heelside
     balance   the weight sits where the push of the wheels goes through it: the harder they push, the further it hangs off the board
     joints    bend only as people's do: an ankle folds about 28 degrees over a flat foot, a hip hardly opens backwards, a waist turns 50
     effort    of the poses that do all that, the one that costs least: a back that has to be held up, a knee held bent, an arm held out
     intent    the height the thumb asks for, eyes down the road, arms out when there is something to balance

   There are no stances to switch between. How low, how far over and how far sideways the board is are three plain numbers, and every hint below is a smooth function of them:
   a full tuck is only the lowest crouch while the board still points down the road, and anything between that and a stand-up lean is as good a pose as either end.
   The hints pull, they do not set. The one thing fixed in place is a hand that has reached the road.
   Two things have a memory: nerve (steady for a while, the hands go to the small of the back; shaken, they come off it at once) and the catch (falling into a low turn, the
   inside hand goes down before anything else).

   Heelside and toeside are never named. Leaning back over the heels the legs do the leaning, because a hip does not fold that way; over the toes the ankles run out and the
   back has to fold. Style is only what counts as comfortable (STYLE), so it can never put a foot off the board or a body off balance.
   Drawing only: reads what slide.js shows, writes nothing back. Units: metres, radians. Frame as in render/rig.js: +x nose, +y up from the street, +z right of the nose. */
import { STATE } from '../core/const.js';
import { J, BONE, DECK, TILT_LIFT } from './rig.js';
import { sizeOf } from './carry.js';
import { upAt } from './bent.js';
import { tameArms, thigh, tameWaist } from './human.js';
import { createSkeleton } from './skeleton.js';
import { CHEST } from '../skater/biomech.js';

export const STYLE = {
  ride: 0.87, stand: 0.94, down: 0.5, crouch: 0.41, // height of the hips above the street: riding, standing right up with the thumb back, as low as a crouch goes, and with a hand on the road
  folded: 0.07, // how much higher a crouch ends going straight, where the feet point ahead and the knees meet the chest: past it the thumb would move nothing
  feet: 0.26, front: 45, back: 82, // half the distance between the feet; which way each points when standing, degrees from straight ahead
  tuckBack: 40, toeBack: 50, // the back foot pivots: low in a straight line it is up on its toes and points this way, on a toeside it comes round this far, on a heelside it stays across the board
  tuckIn: [32, 0, 7], // the realistic skater, rolling low: his back foot points this way, degrees; how much of that leaning back over the heels takes away; and degrees more his back knee swings in behind the front one
  rail: 0.09, // m a knee may hang out past the line of the push before it is work to hold it there
  knee: 30, upright: 1, // degrees of bend that feel right, and how much the rider minds a back that is not upright
  arms: 24, wings: 84, elbow: 62, open: 18, // degrees the arms hang out when nothing is happening, and when all is; how bent the elbows are; how far the chest turns to the road
  swing: 34, reach: 0.6, pull: 46, throw: 70, // degrees the shoulders turn to start a slide or to stop one; how much the front arm points down the road; how far the back arm pulls back, and swings forward
  wound: 0.5, cock: 14, // with a body that is simulated: how much of that swing comes on top of the shoulders it has already wound up; degrees further back the back arm is cocked against the turn of a check on the heels
  square: 1, // rolling and carving, 0 to 1: how much he minds one shoulder hanging lower than the other: he leans from the feet and hips and keeps his chest square to the road (George, 2026-12-30)
  tipped: 30, // degrees his back may lean, any way, while he stands up in a slide
  loose: 0.5, // the arms: 0 quiet, near the body, 1 thrown wide. How much they do about a balance that is going, too
  slip: 1, // how much he minds the wind on his arms. It grows with the square of the speed and pulls them in; balance pulls them out
  downhill: 28, // how far a check on the toes opens the hips and chest to the road below, to catch the turn
  bow: 24, dive: 34, // folding at the waist apart from the knees, degrees: into the wind at speed, and ahead of the knees when the thumb goes forward quickly (or up ahead of them, coming back)
  fold: 78, tuckHip: 16, tuckChest: 0, // a full tuck: how flat the back goes, degrees the hips and chest stay turned from the road
  sinkIn: 0.05, touch: 1, // leaning a low crouch into a turn: how much deeper it goes, and whether the glove goes down before any slide
  nerve: 0.55, // seconds of steady riding until the hands are most of the way to the back again. A good rider needs less
  glove: [0.24, -0.6, -0.02, 0.56], // where a hand goes on the road, ahead and out over the toes, sliding on the heels and on the toes
  kick: 1, // how much body goes into kicking the board out
  legs: 10, // how soon the knees follow the thumb, 1/s
  quick: 1, // how fast it moves
  air: [64, 82, 0.62], // off the road, on the realistic skater: degrees the front and the back arm are held out to steady him, and how bent (rad)
  spring: [9, 1], // how his shoulders hold his arms: 1/s, as quick as the arms he balances with on the road (biomech.js, wnArm), and how much of a swing they take out
  float: 0.32, trail: 0.45, // s until an arm swung against his legs is home again in the air, quicker than on the road; how much of a turn of his body the arms stay behind
  counter: 0.85, settle: 0.7, lag: 0.16, shoulders: 14, // pushing: how much of the turning of a leg the arms make up for; s until they are back at rest once it is still; s they lag behind and so start early; degrees the shoulders go along with them, a rad of arm
  ahead: 1, // how much of the pose he sees coming is taken up before it is needed; 0 lives in the moment. How far ahead he sees is for whoever sends `next`
  throwIn: 0.6, // how much of the lean to come he throws himself into early (never the height: setting up low or tall for a slide is the player's): off balance for a moment on purpose, to be caught by the push of the slide
  calm: 0.4, // how much smaller the throws of hips, shoulders and arms are at 45 mph than at 15: a push there does more
  pole: [100, 0.4, 2.2], // in a grab the other arm is all he has to balance with, like a tightrope walker's pole: degrees it is raised to, how far the shoulders tip so that hand, shoulders and hand make one line, and how much more it does about a balance that is going
  heavy: 0.03, // m further over the front foot the weight goes while the wheels slide
  graze: 0.35, // a near miss he plays with: how often, of 1, his nearer hand glides along what he passes (skater/graze.js)
  lost: 40, // how bad a pose must be before the search looks again from the start
};
/** Grabs in a slide: which hand (0 front, 1 back) and where it takes the board, m: ahead of the middle, above the deck, out over the toes (minus: the heels). Numbered as in sim/tricks.js, which has no stalefish yet. */
export const GRABS = {
  10: { name: 'Indy', hand: 1, at: [-0.04, 0.005, 0.125] },
  11: { name: 'Melon', hand: 0, at: [0.05, 0.005, -0.125] },
  12: { name: 'Nose grab', hand: 0, at: [0.43, 0.05, 0] },
  13: { name: 'Tail grab', hand: 1, at: [-0.43, 0.05, 0] },
  14: { name: 'Stalefish', hand: 1, at: [-0.1, 0.005, -0.125] },
};
/** On the realistic skater that is where his palm is: his wrist is this much further up and out (GRIP: at an edge, at an end), and the hand, HAND long, lies over the edge from there. With the wrist itself at the edge, hand and forearm went through the deck. */
const GRIP = { edge: [0.075, 0.035], end: [0.05, 0.025] }, HAND = 0.12;
const R = Math.PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, hyp = Math.hypot;
const ANKLE = 0.075, FOOT = DECK + ANKLE, SOLE = 0.16; // SOLE: m above the road that the physics measures the height of his weight from
/* the numbers the search may move: hips along, up, out over the toes; pelvis and chest turned (from the nose, toward the toes); back folded forward and to the tail; heels of the
   front and back foot; and where the front hand is, then the back one, from its own shoulder: out, up along the back, forward of the chest, the elbow follows; which way each foot points; and how far each knee swings off the way its foot points, + toward the toes */
const HX = 0, HU = 1, HT = 2, PY = 3, CY = 4, BF = 5, BS = 6, LF = 7, LB = 8, AF = 9, AB = 12, YF = 15, KF = 17, N = 19;
const STEP = [2e-3, 2e-3, 2e-3, 5e-3, 5e-3, 5e-3, 5e-3, 2e-3, 2e-3, 4e-3, 4e-3, 4e-3, 4e-3, 4e-3, 4e-3, 5e-3, 5e-3, 5e-3, 5e-3];
/* how quickly each follows, 1/s: hips and legs first, then the back, the arms last */
const RATE = [15, 15, 15, 13, 15, 15, 13, 14, 14, 9, 9, 9, 8, 8, 8, 11, 11, 13, 13];
/* how closely the pose to come is taken up early, m or rad: the smaller the closer. Nothing for the height, which the thumb says, nor for how far over the hips are, which balance does */
const EARLY = [0.05, 0, 0, 0.15, 0.12, 0.2, 0.12, 0, 0.03, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.12, 0.12, 0.15, 0.15];
const M = 144, ELBOW = [0.7, -0.35, -0.6], ARMS = BONE.upper + BONE.fore, TRUNK = 0.15; // most residuals; the way an elbow points, in the same frame as the hands; how thick a chest is
/** Where a hand is for an arm raised by el from the side, brought forward by f, and bent by b (rad). */
const KNEELEAN = 2.2; // rad a bent knee swings round the line from hip to ankle for each rad its shin leans to the side
const KNEEIN = 0.75; // how far the back knee is tucked in toward the front one in a low slide on the toes, 0 where the foot points to 1
const FLAT = 0.35; // how near to level his back may count as when the way his ribs face is worked out (build): 0 is the plain sum
const BACK = { fold: [0.3, 0.42], side: [0.45, 0.3] }, bow = (a, [k, most]) => most * Math.tanh(k * a / most), low2 = [0, 0, 0], top2 = [0, 0, 0]; // how much of a fold his back takes by rounding itself, and how far each half can go off the line from hips to chest, rad
const swung = [0, 0, 0], handAt = (o, el, f, b) => { const ce = Math.cos(el), se = Math.sin(el), u = [se * Math.cos(f), -ce, se * Math.sin(f)], e = 0.35 * u[1] + u[2], w = [-e * u[0], 0.35 - e * u[1], 1 - e * u[2]], l = hyp(...w) || 1e-6, c = Math.cos(b), n = Math.sin(b) / l; for (let i = 0; i < 3; i++) o[i] = u[i] * (BONE.upper + BONE.fore * c) + w[i] * n * BONE.fore; return o; };
const ARM = [J.ELBN, J.ELBT, J.HANDN, J.HANDT].flatMap((i) => [i * 3, i * 3 + 1, i * 3 + 2]);
const MASS = { trunk: 0.5, head: 0.08, upper: 0.027, fore: 0.022, thigh: 0.1, shin: 0.061 };

const ARMTURN = 2 * (MASS.upper * BONE.upper * 0.5 + MASS.fore * (BONE.upper + BONE.fore * 0.6)) * (BONE.shoulder + 0.1); // how much both arms turn him with, swung opposite ways at 1 rad/s

const ARMROCK = 2 * (MASS.upper * (BONE.shoulder + BONE.upper * 0.5) ** 2 + MASS.fore * (BONE.shoulder + BONE.upper + BONE.fore * 0.4) ** 2); // the same for both arms held out, one going up and the other down
const NODECK = [0, 0, 0, 0, 0, 0, 0], BOARD = [0.0022, 0.0004]; // the board against its middle, as a share of his weight, m2: nose over tail, and round its long axis

// A glove hand coming up from the road, m: ahead of its shoulder, never lower than, this far under the shoulder, at least this far out from the middle of the board, out past the shoulder; and s until his arm is all his own again [ASSUMED]
const LIFT = [0.05, 0.12, 0.42, 0.34, 0.08, 0.6];
/** createPose(style): body(mem, p, dt, slide) for a skater's `body` field (see rig.js). */
export function createPose(style = {}) {
  const S = { ...STYLE, ...style }, x = new Float64Array(N), v = new Float64Array(N), goal = new Float64Array(N), res = new Float64Array(M), res1 = new Float64Array(M), Jm = new Float64Array(M * N), A = new Float64Array(N * N), A0 = new Float64Array(N * N), b = new Float64Array(N), b0 = new Float64Array(N), row = new Uint8Array(M), trial = new Float64Array(N);
  const j = new Float64Array(51), com = [0, 0, 0], want = { square: 0, round: 0, chest: null, byNose: false, real: 0, joint: [[0, 0, 0], [0, 0, 0]], roll: 0, hip: S.ride, tilt: 0, deep: 0, legs: 0, bow: 0, flat: 0, lean: 0, busy: 0, look: 0, toe: 0, heel: 0, turn: 0, slid: 0, open: 0, pop: 0, guess: 1, level: 0, ready: 0, shove: 0, sure: 0, knee: 0.5, sit: 0, squat: 0, road: [0, 0], hand: 0, grab: [0, 0], hold: [[0, 0, 0], [0, 0, 0]], rail: [0, 0], tail: 0, slim: 0, arm: [[0, 0, 0], [0, 0, 0]], walk: 0, kneeIn: 0, sway: 0, palm: 0, gloved: 0, other: 0, rolls: 0, tip: 0, pole: 0, tall: 0, sim: 0, mid: [0, 0, 0], swing: [0, 0] }, NOFREE = { off: 0, down: 0, hold: 1, at: [0, 0], feet: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]] }, facts = { real: [[0, 0, 0, 0], [0, 0, 0, 0]], yaw: [0, 0], far: [0, 0], go: [[0, 0, 0], [0, 0, 0]], arm: [[0, 0, 0], [0, 0, 0]], back: [0, 0, 0], off: 0 }, feet = [S.front * R, S.back * R], keep = new Float64Array(N), roadV = [0, 0], clear = [0, 0], outer = [-1, 1], rising = [0, 0, 0], grabV = [0, 0], grip = [[S.glove[0], S.glove[1]], [S.glove[2], S.glove[3]]], spot = new Float64Array(9), socket = [0, 0, 0], raw = new Float64Array(12), eased = new Float64Array(12); let count = 0, stuck = 0, fresh = true, was = false, load = 0, loadV = 0, shoveV = 0, tilt0 = 0, stance = 0, whole = false;
  const neck = [0, 0], top = [0, 1, 0], feltArms = new Float64Array(6), ownArms = [0, 0], felt = [0, 0, 0]; let bones = null, headed = null;
  const stoop = [0, 0, 0], HURRY = 1; let hurry = 0, late = 0; /* what a hand that holds on asks of the rest of him, see body(); HURRY: how much quicker his back gets there, 1 is twice as quick */ let half = S.feet, shift = 0, stood = 0; /* p.apart, p.ahead (skater/player.js): where he stands on his board. Everything here is counted from the middle between his feet, and at the very end put where that is; shift: m it is off the board's middle toward the leading foot, 0 with him off the board; stood: the same for a foot on the board */ let free = NOFREE; /* p.free: feet that have left the board, see rider.js */ let ghost = null, seen = 0; const ghostMem = { j: new Float32Array(51) }, hold = new Float64Array(N); // the same rider a moment from now, and the pose he holds there
  const set = (i, a, u, t) => { j[i * 3] = a; j[i * 3 + 1] = u; j[i * 3 + 2] = t; };

  /* the deck of an own board isn't straight and gives under his feet (bent.js). nose: 1 when its nose is ahead; sunk: m the wood is higher under both feet together than a straight one */
  let wood = null, sag = 0, nose = 1, sunk = 0;

  /* Everything below is for a rider whose front foot is on the +x side and whose toes point to +t; it is turned round for the others at the end. */
  const limb = (a, m, e, L1, L2, dx, dy, dt) => { // two bones, the middle one pushed toward (dx, dy, dt)
    a *= 3; m *= 3; e *= 3; let ex = j[e] - j[a], ey = j[e + 1] - j[a + 1], et = j[e + 2] - j[a + 2], d = hyp(ex, ey, et) || 1e-6; const l = Math.min(d, (L1 + L2) * 0.998); ex /= d; ey /= d; et /= d;
    const k = (L1 * L1 - L2 * L2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, L1 * L1 - k * k)), q = dx * ex + dy * ey + dt * et; dx -= q * ex; dy -= q * ey; dt -= q * et; const n = hyp(dx, dy, dt) || 1e-6;
    j[m] = j[a] + ex * k + (dx / n) * h; j[m + 1] = j[a + 1] + ey * k + (dy / n) * h; j[m + 2] = j[a + 2] + et * k + (dt / n) * h; return d - l;
  };
  const bendOf = (a, m, e) => { a *= 3; m *= 3; e *= 3; const ax = j[m] - j[a], ay = j[m + 1] - j[a + 1], at = j[m + 2] - j[a + 2], bx = j[e] - j[m], by = j[e + 1] - j[m + 1], bt = j[e + 2] - j[m + 2]; return Math.acos(clamp((ax * bx + ay * by + at * bt) / (hyp(ax, ay, at) * hyp(bx, by, bt)), -1, 1)); };

  /** Joints of the body the numbers q describe. */
  function build(q) {
    const roll = Math.sin(want.roll) * (1 - free.off), rise = TILT_LIFT * Math.abs(roll), yaw = facts.yaw; yaw[0] = q[YF]; yaw[1] = q[YF + 1]; let short = 0;
    for (let s = 0; s < 2; s++) { const c = Math.cos(yaw[s]), n = Math.sin(yaw[s]), F = free.feet[s], w = F[5], X = ((s ? -half : half) + stood - shift) * (1 - w) + (F[0] - shift) * w, U = FOOT + F[1] * w, Z = F[2] * w, tilt = F[4] * w, lift = Math.max(0, q[LF + s]) * (1 - w), f = lift * 0.4, on = wood ? 1 - w * clamp(Math.max(F[1], Math.abs(F[2])) / 0.1, 0, 1) : 0, up = (x) => (on ? on * upAt(wood, sag, nose * (x + shift)) : 0), back = 0.13 - 0.18 * Math.cos(tilt) + 0.045 * Math.sin(tilt) + f;
      set(J.ANKN + s, X + c * back, U - 0.045 + 0.18 * Math.sin(tilt) + 0.045 * Math.cos(tilt) + lift + rise - roll * n * back + up(X + c * back), Z + n * back); set(J.TOEN + s, X + c * 0.13, U - 0.045 + rise - roll * n * 0.13 + up(X + c * 0.13), Z + n * 0.13); } // the soles lie on the deck, and it leans over for a turn
    const hc = Math.cos(q[PY]), hs = Math.sin(q[PY]); set(J.HIPS, q[HX], q[HU], q[HT]); set(J.HIPN, q[HX] + hs * BONE.hip, q[HU], q[HT] - hc * BONE.hip); set(J.HIPT, q[HX] - hs * BONE.hip, q[HU], q[HT] + hc * BONE.hip);
    for (let s = 0; s < 2; s++) { const y = yaw[s] + q[KF + s], H = (s ? J.HIPT : J.HIPN) * 3, A = (J.ANKN + s) * 3; let kx = Math.cos(y), ku = s ? 0.12 - 0.5 * want.flat : 0.12, kt = Math.sin(y);
      if (free.off > 0 && !free.arms && free.feet[s][5] > 0) { // a leg swung out behind takes its knee along: it points ahead under him and at the road when the leg is level. Told only "ahead", a level leg has no way left for it, and it falls out to the side
        const ex = j[A] - j[H], eu = j[A + 1] - j[H + 1], et = j[A + 2] - j[H + 2], l = hyp(ex, eu, et) || 1e-6, along = (ex * kx + et * kt) / l, w = ease(0.2, 0.6, -along) * free.feet[s][5] * free.off, k = along / Math.max(0.2, 1 - eu / l); kx -= k * (ex / l) * w; ku += (-k * (eu / l - 1) - ku) * w; kt -= k * (et / l) * w; }
      if (want.sim > 0) { // low over the toes his hips are out where the toes point, and a leg folded along its own line has no way left for its knee. It goes in toward the other knee then: the back one forward and down to the board
        const ex = j[A] - j[H], eu = j[A + 1] - j[H + 1], et = j[A + 2] - j[H + 2], l = hyp(ex, eu, et) || 1e-6, in1 = s ? 1 : 0.6, w = want.sim * Math.max(ease(0.75, 0.97, Math.abs(ex * kx + eu * ku + et * kt) / (l * (hyp(kx, ku, kt) || 1))), s ? KNEEIN * want.squat * want.toe : 0); kx += (in1 - kx) * w; ku += ((s ? -0.2 : 0.3) - ku) * w; kt += (0.35 - kt) * w; }
      short += Math.max(0, limb(s ? J.HIPT : J.HIPN, J.KNEEN + s, J.ANKN + s, BONE.thigh, BONE.shin, kx, ku, kt)); }
    // the back: folded forward the way the ribs face, half way between hips and chest
    const mid = q[PY] + (q[CY] - q[PY]) * 0.5, mc = Math.cos(mid), ms = Math.sin(mid), sf = Math.sin(q[BF]), ss = Math.sin(q[BS]), flat2 = sf * sf + ss * ss, one = whole && flat2 > 0.98 ? Math.sqrt(0.98 / flat2) : 1; // bent far forward and to the side at once the back is level, never longer than it is (sim2)
    let up = Math.sqrt(Math.max(0.02, 1 - sf * sf - ss * ss)), tx = (mc * sf - ms * ss) * one, tt = (ms * sf + mc * ss) * one, cx = q[HX] + tx * BONE.spine, cu = q[HU] + up * BONE.spine, ct = q[HT] + tt * BONE.spine;
    if (want.round > 0) { // a simulated body bends in the middle of its back as well: the lower half stays nearer to upright, the upper half goes further, by the same angle
      const f = bow(q[BF], BACK.fold) * want.round, g = bow(q[BS], BACK.side) * want.round; let l = 0; const half = (df, ds, o) => { const a = Math.sin(q[BF] + df), b = Math.sin(q[BS] + ds); o[0] = mc * a - ms * b; o[1] = Math.sqrt(Math.max(0.02, 1 - a * a - b * b)); o[2] = ms * a + mc * b; l = hyp(o[0], o[1], o[2]); for (let i = 0; i < 3; i++) o[i] /= l; };
      half(-f, -g, low2); half(f, g, top2); tx = top2[0]; up = top2[1]; tt = top2[2]; const H = BONE.spine / 2;
      cx = q[HX] + (low2[0] + tx) * H; cu = q[HU] + (low2[1] + up) * H; ct = q[HT] + (low2[2] + tt) * H; for (let i = 0; i < 3; i++) facts.back[i] = q[HX + i] + low2[i] * H; }
    set(J.CHEST, cx, cu, ct);
    // which way the ribs face on a folded back. With the back nearly level a few degrees of twist stood his shoulders on edge, one up and one down, and they jumped there: the plain sum divides by how far from level it is. So it never divides by less than FLAT
    let gx = Math.cos(q[CY]), gu = 0, gt = Math.sin(q[CY]); const d = gx * tx + gt * tt; gx -= d * tx; gu -= d * up; gt -= d * tt; if (want.round > 0) { const h2 = tx * tx + tt * tt, m = h2 > 1e-6 ? d / h2 * (Math.hypot(up, FLAT * Math.sqrt(h2)) - up) * want.round : 0; gx += m * up * tx; gu -= m * h2; gt += m * up * tt; } const gl = hyp(gx, gu, gt); gx /= gl; gu /= gl; gt /= gl;
    const ox = up * gt - tt * gu, ou = tt * gx - tx * gt, ot = tx * gu - up * gx; // out to the front shoulder
    set(J.SHN, cx + ox * BONE.shoulder, cu + ou * BONE.shoulder, ct + ot * BONE.shoulder); set(J.SHT, cx - ox * BONE.shoulder, cu - ou * BONE.shoulder, ct - ot * BONE.shoulder);
    { const nx = tx * 0.75, nu = up + 0.35, nt = tt * 0.75, l = BONE.neck / hyp(nx, nu, nt); set(J.HEAD, cx + nx * l + (gx * neck[0] + ox * neck[1]) * BONE.neck, cu + nu * l + (gu * neck[0] + ou * neck[1]) * BONE.neck, ct + nt * l + (gt * neck[0] + ot * neck[1]) * BONE.neck); }
    for (let s = 0; s < 2; s++) {
      const i = s ? AB : AF, k = s ? -1 : 1, a = (s ? J.SHT : J.SHN) * 3, h = (J.HANDN + s) * 3, put = (o, n) => { o[n] = ox * k; o[n + 1] = ou * k; o[n + 2] = ot * k; }; put(spot, 0);
      let O = q[i], F = q[i + 2]; const U = q[i + 1], c = O + BONE.shoulder, l = hyp(c, F), thick = TRUNK * ease(-BONE.spine - 0.1, 0.05 - BONE.spine, U) * ease(0.12, 0, U); if (l < thick) { const g = thick / (l || 1e-6); O = c * g - BONE.shoulder; F *= g; } // round the chest, not through it
      for (let n = 0; n < 3; n++) { const o = spot[n], t = n === 0 ? tx : n === 1 ? up : tt, g = n === 0 ? gx : n === 1 ? gu : gt; j[h + n] = j[a + n] + o * O + t * U + g * F; spot[3 + n] = o * ELBOW[0] * (1 - 0.65 * want.slim) * (1 - 0.7 * want.walk) + t * ELBOW[1] + g * (ELBOW[2] + 0.2 * want.flat * want.sure); } // out of the wind the elbows lie along the ribs, they do not stand up like wings
      const out = outer[s], off = ease(0, 1, clear[s]) * ease(-0.1, 0.2, out * j[a + 2]); if (off > 0) { // on its way to the road or up from it: under its own shoulder, outside of knee and board, the elbow leading. Along his ribs it would swing in between his legs, folded as he still is. Once his shoulder has gone over to the other side it goes with him
        rising[0] = j[a] + LIFT[0] * k; rising[1] = Math.max(LIFT[1], j[a + 1] - LIFT[2]); rising[2] = out * Math.max(LIFT[3], out * j[a + 2] + LIFT[4]); for (let n = 0; n < 3; n++) j[h + n] += (rising[n] - j[h + n]) * off; }
      const down = ease(0.35, 1, want.road[s]); if (down > 0) { j[h] += (grip[s][0] - j[h]) * down; j[h + 1] += (0.03 - j[h + 1]) * down; j[h + 2] += (grip[s][1] - j[h + 2]) * down; } j[h + 1] = Math.max(0.03, j[h + 1]); // the road holds it
      const held = ease(0.5, 1, want.grab[s]), edge = want.hold[s]; for (let n = 0; n < 3; n++) facts.arm[s][n] = j[h + n]; if (held > 0) { for (let n = 0; n < 3; n++) j[h + n] += (edge[n] - j[h + n]) * held; spot[3] += (s ? -1.4 : 1.4) * held * want.rail[s]; } // and so does the board. For the heel edge the arm goes round behind the leg, so the elbow stays out along the board
      if (free.off > 0) { const r = facts.real[s], dx = j[h] - j[a], du = j[h + 1] - j[a + 1], dt = j[h + 2] - j[a + 2]; r[0] = dx * ox * k + du * ou * k + dt * ot * k; r[1] = dx * tx + du * up + dt * tt; r[2] = dx * gx + du * gu + dt * gt; r[3] = down; }
      facts.far[s] = limb(s ? J.SHT : J.SHN, J.ELBN + s, J.HANDN + s, BONE.upper, BONE.fore, spot[3], spot[4], spot[5]);
      // and where it would like to be: every hint is a place, and pulls as hard as it applies. Loose at the sides and out like a tightrope walker's (want.arm), hanging in front of the shoulder when the back is
      // flat, along the ribs when there is wind to hide from, on the middle of the back when the rider is sure, on the road. Behind the back is reached round the side, not through the ribs
      const Z = want.arm[s], road = want.road[s], flat = want.flat * (1 - road), back = flat * want.sure, hang = flat - back, loose = 1 - flat - road, side = (want.real ? 0 : 0.04) + (1.1 - 1.1 * want.slim) * back * (1 - back), up1 = s ? -0.08 : -0.13, to = ease(0, 0.6, want.grab[s]), H = J.HIPS * 3, G = facts.go[s];
      for (let n = 0; n < 3; n++) { const o = spot[n], t = n === 0 ? tx : n === 1 ? up : tt, g = n === 0 ? gx : n === 1 ? gu : gt, h0 = j[a + n] + (n === 0 ? 0.1 : n === 1 ? -0.4 : -0.06 * k);
        G[n] = loose * (j[a + n] + o * Z[0] + t * Z[1] + g * Z[2]) + hang * ((n === 1 ? Math.max(0.26, h0) : h0) * (1 - want.slim) + (j[a + n] - t * ARMS * 0.93 + o * 0.05 - g * 0.05) * want.slim) + back * (j[H + n] + t * up1 - g * 0.15) + o * side * (1 - road) + road * (n === 1 ? 0.03 : grip[s][n >> 1]); if (off > 0) G[n] += (rising[n] - G[n]) * off * (1 - road); G[n] += (edge[n] - G[n]) * to; }
    }
    // where the weight is
    com[0] = com[1] = com[2] = 0; const add = (p1, p2, m, k = 0.5) => { for (let i = 0; i < 3; i++) com[i] += (j[p1 * 3 + i] * (1 - k) + j[p2 * 3 + i] * k) * m; };
    add(J.HIPS, J.CHEST, MASS.trunk, 0.55); add(J.CHEST, J.HEAD, MASS.head, 1); for (let s = 0; s < 2; s++) { add(J.SHN + s, J.ELBN + s, MASS.upper); add(J.ELBN + s, J.HANDN + s, MASS.fore, 0.6); add(s ? J.HIPT : J.HIPN, J.KNEEN + s, MASS.thigh, 0.45); add(J.KNEEN + s, J.ANKN + s, MASS.shin, 0.5); }
    const all = MASS.trunk + MASS.head + 2 * (MASS.upper + MASS.fore + MASS.thigh + MASS.shin); for (let i = 0; i < 3; i++) com[i] /= all;
    facts.ou = ou; facts.ox = ox; facts.ot = ot; facts.tx = tx; facts.up = up; facts.tt = tt; facts.short = short;
  }

  /** What is wrong with a pose, as a list of numbers whose squares add up to its cost. */
  function judge(q, r) {
    build(q); let n = 0; const over = (d, soft) => { r[n++] = d > 0 ? d / soft : 0; }, like = (d, soft) => { r[n++] = d / soft; };
    // balance. The feet can move the push a few centimetres, heel to toe, and that costs little; past the edge of the shoe there is nothing
    const off = free.off, down = free.down, hold1 = free.hold, tan = Math.tan(want.tilt), foot = (com[2] - 0.02 - free.at[1] - tan * (com[1] - DECK)) * hold1; const in1 = 0.36 * want.road[1], in2 = 0.36 * want.road[0]; // a hand on the road holds some of it too
    const sim = want.sim, old = 1 - sim; if (sim > 0) for (let i = 0; i < 3; i++) like((com[i] - want.mid[i]) * sim, 0.012); // a simulated body: his weight is where the physics has it, and that is all there is to say about balance and height
    like((foot - (in1 - in2) * 0.6) * old, 0.07 + 0.05 * want.hand); over((foot - 0.085 - in1) * old, 0.01); over((-foot - 0.055 - in2) * old, 0.01); over(facts.far[0], 0.008 - 0.005 * want.grab[0] * want.sim); over(facts.far[1], 0.008 - 0.005 * want.grab[1] * want.sim);
    like(old * (want.xCop != null ? com[0] - want.xCop - free.at[0] : com[0] - 0.035 * (1 - off) - free.at[0] - S.heavy * want.slid + 0.17 * want.tail) * hold1, 0.04); over(facts.short, 0.004);
    // the height asked for. It pulls hard: every bit of the way the thumb goes has to be seen, leaning or not, and a softer pull lost the lower half of it to what is comfortable
    like(old * (hyp(q[HU] - FOOT, q[HT] - free.at[1], q[HX] - free.at[0]) * (1 - down) + q[HU] * down - (want.hip - FOOT * (1 - down))), 0.027 + 0.028 * Math.max(want.grab[0], want.grab[1])); over(0.42 - 0.08 * Math.max(want.hand, want.grab[1]) - 0.3 * down - q[HU], 0.01); like((q[HT] - want.sit - free.at[1]) * old, 0.13); like(q[HX] - free.at[0] + 0.22 * ease(0.1, 0.75, want.legs) * (1 - 0.7 * want.slid), 0.12); // measured along the legs: leaning off the board is not standing up
    for (let s = 0; s < 2; s++) {
      const a = (J.ANKN + s) * 3, k = (J.KNEEN + s) * 3, y = facts.yaw[s], h = Math.max(0, q[LF + s]), sx = j[k] - j[a], su = j[k + 1] - j[a + 1], st = j[k + 2] - j[a + 2], F = free.feet[s], w = F[5], sole = Math.asin(clamp(h / 0.17, 0, 0.95)) * (1 - w) + F[4] * w; if (off) over(0.055 - j[k + 1], 0.01);
      const fold = Math.atan2(sx * Math.cos(y) + st * Math.sin(y), su) - sole; over(fold - 28 * R, 3 * R); over(-fold - 25 * R, 4 * R); like(fold - 8 * R, 45 * R); // shin over the foot
      const knee = bendOf(s ? J.HIPT : J.HIPN, J.KNEEN + s, J.ANKN + s); like((knee - Math.max(0, want.knee + (s ? 12 - 55 * want.shove : 16 * want.shove) * R)) * (1 - 0.8 * w), (34 - 14 * want.shove) * R); over(8 * R - knee, 4 * R); over(knee - 140 * R, 4 * R);
      const H = (s ? J.HIPT : J.HIPN) * 3, wx = j[k] - j[H], wu = j[k + 1] - j[H + 1], wt = j[k + 2] - j[H + 2], c = Math.cos(q[PY]), o = Math.sin(q[PY]), fx = c * facts.up, fu = -(c * facts.tx + o * facts.tt), ft = o * facts.up; // thigh against the back, front to back
      let hug = Math.atan2(wx * fx + wu * fu + wt * ft, -(wx * facts.tx + wu * facts.up + wt * facts.tt)); if (hug < -90 * R) hug += 360 * R; over(-hug - 12 * R, 5 * R); over(hug - 172 * R, 5 * R); // no further open than this, and the chest stops at the thighs
      thigh(socket, j, s, -1); over(socket[0] + 20, 24 - 18 * want.slid); over(socket[1] + 8, 6); over(socket[2] + 8, 6); // a knee crosses in front of the other only so far, and a thigh rolls only so far in its socket
      // which way the foot points and the knee over it. A knee is a hinge: it goes where the toes go, give or take. It is a weight as well, and hanging out past the line of the push it has to be held there
      const swing = q[KF + s], out = j[k + 2] - F[2] * w - 0.02 - 0.5 * tan * (j[k + 1] - DECK); like(q[YF + s] - feet[s], (9 - (s ? 3 * want.tucked : 0)) * R); like(swing + (s ? 10 + 22 * want.squat * (1 - want.toe) + want.kneeIn : 8 + 14 * want.flat * (1 - want.lean * (1 - 0.4 * want.toe)) + 30 * want.road[1] * want.toe) * R, (14 - (s ? 6 * want.tucked : 0)) * R); over(Math.abs(swing) - 30 * R, 5 * R);
      like(Math.max(0, out - S.rail) + Math.min(0, out + S.rail), 0.07 + 0.1 * want.slid);
      like(h - (s ? 0.07 * want.flat * (1 - want.heel) : 0), s ? 0.07 - 0.055 * want.heel : 0.02 + 0.03 * want.toe); over(-q[LF + s], 0.004); over(h - (s ? 0.12 - 0.1 * want.heel : 0.04 + 0.03 * want.toe), 0.01); if (s) { like((q[LB] - 0.07) * want.flat * (1 - want.heel), 0.03); like((q[LB] - 0.09) * want.shove, 0.03); }
    }
    // the back is a weight on the hips: easiest along the push, but people like it, and their eyes, upright. A hand going back for the edge of the board stiffens it
    const T = want.flat, L = want.hand, side = Math.atan2(facts.tt, hyp(facts.up, facts.tx * T)); // the flatter the back, the more it lies along the board, and it leans over into the turn with the rest
    like(side - want.tilt, (60 - 30 * T) * R); like(Math.atan2(facts.tx, facts.up) - (free.trunk || 0) * off, (30 + 200 * T + 30 * L - 12 * off) * R); if (off) like((Math.atan2(facts.tx, facts.up) - (free.trunk || 0)) * off, 14 * R); like(q[BF] - (12 + (S.fold - 12) * T) * R - want.bow * (1 - T) * (1 - want.grab[1] * want.rail[1]) - want.swing[0], (28 / S.upright - 16 * T - 16 * want.grab[1] * want.rail[1]) * R / (1 + 5 * Math.abs(want.swing[0]))); like(q[BS] - want.swing[1], 15 * R); like(facts.ou * T * (1 - 0.8 * want.lean), 0.04); like((facts.ou - S.pole[1] * (want.grab[1] - want.grab[0])) * Math.max(want.grab[0], want.grab[1]), 0.2); like(facts.ox * T * (1 - 0.7 * want.lean), 0.08); over(side - 68 * R, 5 * R); over(-side * Math.tanh(want.tilt * 6) + 4 * R * want.lean, 3 * R); over(-q[BF] - 14 * R, 5 * R); over(q[BF] - (66 + 16 * T) * R, 5 * R); over(Math.abs(q[BS]) - (24 + 12 * L + 8 * sim) * R, 4 * R);
    // turned to the road. The hips go with the feet, the chest with the eyes as far as the waist lets it
    const hips = (facts.yaw[0] + facts.yaw[1]) / 2 - S.downhill * want.open * R - 25 * R * want.tail + (want.bioPelvis || 0); like(q[PY] - hips - (S.tuckHip * R - hips) * T, (16 - 5 * want.open + 8 * L * (1 - want.toe)) * R); const twist = (q[CY] - q[PY]); like(twist + ((S.open * (1 - want.walk) + want.sway - S.shoulders * counter.twist - S.swing * want.turn * want.guess + 0.5 * S.downhill * want.open) * (1 - T) * (1 - L) + (S.tuckHip - S.tuckChest) * T + 34 * want.road[0]) * R - (want.bioWaist || 0), (want.chest === null ? 26 - 14 * Math.abs(want.turn) * (1 - L) + 60 * T : 400) * R); over(Math.abs(twist) - 42 * R, 4 * R); over(want.chest === null ? Math.abs(q[CY] - want.look) - 72 * R : 0, 14 * R);
    // carving, his shoulders stay near level: he leans from the feet and hips. And he doesn't fold right over at half height: that was a second posture, and he jumped into it and back out in every turn on the heels
    like(facts.ou * want.square * S.square, 0.08); over((q[BF] - (38 + 25 * T) * R) * want.square * S.square, 4 * R);
    if (want.chest !== null) like((q[CY] - want.chest) * sim, 3 * R); // one pair of shoulders: his chest points where the physics has it
    // standing up in a slide his back stays up and his shoulders near level, however far he winds them: bent over sideways instead, one hand would point at the sky and the other at the road
    if (want.level > 0.01) over(Math.acos(clamp(facts.up, -1, 1)) - S.tipped * R, 5 * R / want.level);
    // the arm itself, not the hand the edge is holding: so that it is where it should be when he lets go
    for (let s = 0; s < 2; s++) { const i = s ? AB : AF, h = (J.HANDN + s) * 3; for (let n = 0; n < 3; n++) like(facts.arm[s][n] - facts.go[s][n], 0.11 - 0.08 * Math.max(want.road[s], want.grab[s], want.real)); over(hyp(q[i], q[i + 1], q[i + 2]) - ARMS * 0.985, 0.01); over(0.29 - hyp(j[h] - j[(J.SHN + s) * 3], j[h + 1] - j[(J.SHN + s) * 3 + 1], j[h + 2] - j[(J.SHN + s) * 3 + 2]), 0.02); }
    // the arm on the outside of a lean is for balance, up in the air: it never hangs down to the road, whichever way the chest has turned
    for (let s = 0; s < 2; s++) over(0.5 * ease(0.05, 0.25, s ? -want.tilt : want.tilt) * (1 - want.grab[s]) - j[(J.HANDN + s) * 3 + 1], 0.05);
    // an arm that holds the heel edge goes round behind its leg, on the heel side of the thigh and the seat, not between the legs
    for (let s = 0; s < 2; s++) { const w = ease(0.2, 0.9, want.grab[s]) * want.rail[s], a = (J.SHN + s) * 3, h = (J.HANDN + s) * 3, p0 = (s ? J.HIPT : J.HIPN) * 3, k = (J.KNEEN + s) * 3, u = clamp((j[a + 1] - (j[p0 + 1] * 0.65 + j[k + 1] * 0.35)) / Math.max(0.05, j[a + 1] - j[h + 1]), 0, 1), ax = j[a] + (j[h] - j[a]) * u, at = j[a + 2] + (j[h + 2] - j[a + 2]) * u, g = clamp((at - j[p0 + 2]) / ((j[k + 2] - j[p0 + 2]) || 1e-6), 0, 1), lx = j[p0] + (j[k] - j[p0]) * g; over(w * (0.04 - (ax - lx) * (s ? -1 : 1)), 0.03); }
    // the pose he is going to need. Balance now comes first, whatever is left over goes to getting there
    if (seen > 0.001) for (let i = 0; i < N; i++) if (EARLY[i]) like((q[i] - hold[i]) * seen, EARLY[i]);
    return count = n;
  }

  /** A few steps downhill in cost from the last answer (Gauss-Newton). It starts next to the answer, so one or two are enough. */
  function search(steps) {
    let n = judge(goal, res); for (let it = 0; it < steps; it++) {
      let cost = 0; for (let i = 0; i < n; i++) cost += res[i] * res[i];
      for (let k = 0; k < N; k++) { const keep = goal[k]; goal[k] += STEP[k]; judge(goal, res1); goal[k] = keep; for (let i = 0; i < n; i++) Jm[k * M + i] = (res1[i] - res[i]) / STEP[k]; }
      // most of the list are limits he is nowhere near, which no number moves: only the rows that do something are multiplied, and only once however often it is damped
      let rows = 0; for (let i = 0; i < n; i++) for (let k = 0; k < N; k++) if (Jm[k * M + i] !== 0) { row[rows++] = i; break; }
      for (let a = 0; a < N; a++) { const p = a * M; for (let c = a; c < N; c++) { const q = c * M; let t = 0; for (let e = 0; e < rows; e++) { const i = row[e]; t += Jm[p + i] * Jm[q + i]; } A0[a * N + c] = A0[c * N + a] = t; } let t = 0; for (let e = 0; e < rows; e++) t += Jm[p + row[e]] * res[row[e]]; b0[a] = -t; }
      for (let damp = 0.02, tries = 0; tries < 4; tries++, damp *= 8) {
        A.set(A0); b.set(b0); for (let a = 0; a < N; a++) { A[a * N + a] *= 1 + damp; A[a * N + a] += damp; }
        for (let a = 0; a < N; a++) for (let c = a + 1; c < N; c++) { const f = A[c * N + a] / A[a * N + a]; if (f) { for (let i = a; i < N; i++) A[c * N + i] -= f * A[a * N + i]; b[c] -= f * b[a]; } }
        for (let a = N - 1; a >= 0; a--) { let t = b[a]; for (let i = a + 1; i < N; i++) t -= A[a * N + i] * b[i]; b[a] = t / A[a * N + a]; }
        for (let k = 0; k < N; k++) trial[k] = goal[k] + clamp(b[k], -0.35, 0.35);
        const m = judge(trial, res1); let c1 = 0; for (let i = 0; i < m; i++) c1 += res1[i] * res1[i]; if (c1 < cost) { goal.set(trial); res.set(res1); break; }
      }
    }
  }

  /* A leg swung past the hips turns the body the other way, and nobody lets that happen: the arms, and the shoulders a little, swing to cancel it. So it is not told when to swing. The turning push of both legs about
     the middle of him (their weight, how far out they are, how fast they go) is measured from the pose, and the arms get the speed that makes up for it; they settle again once the legs are still.
     arm: how far the front one is ahead and the back one behind, rad; twist: the shoulders, the same way; legs: what they turn him with */
  const counter = { arm: 0, rate: 0, w: 0, fold: 0, twist: 0, legs: 0 }, LEG = [[J.KNEEN, MASS.thigh * 0.5 + MASS.shin * 0.5], [J.ANKN, MASS.shin * 0.5]], was1 = new Float64Array(8); let known = false;
  function feelLegs(p, dt, still) {
    if (!(dt > 0)) return; // a paused game is drawn without time going by: no speed can be told from that, and 0 / 0 would stay in him for good
    const go = free.off > 0 && !free.down && !free.arms && p.feetOff && !(p.air > 0); let turn = 0, n = 0;
    for (let s = 0; s < 2; s++) for (const [at, m] of LEG) { const i = (at + s) * 3, X = j[i] - com[0], T = j[i + 2] - com[2]; if (known && !still) turn += m * (T * (X - was1[n]) - X * (T - was1[n + 1])) / dt; was1[n++] = X; was1[n++] = T; } known = go;
    counter.legs += (clamp(go ? turn : 0, -0.12, 0.12) - counter.legs) * (1 - Math.exp(-dt * 30));
    counter.rate = clamp(counter.legs / ARMTURN, -7, 7) * S.counter - counter.arm / S.settle; counter.arm = clamp(counter.arm + counter.rate * dt, -1.1, 1.1); counter.w += ((go ? free.off : 0) - counter.w) * (1 - Math.exp(-dt * 14)); counter.fold += ((free.trunk || 0) * free.off - counter.fold) * (1 - Math.exp(-dt * 12)); counter.twist = counter.arm * counter.w;
  }

  /* Off the road nothing outside holds him, so what his legs and the board do turns the rest of him the other way, and his arms take it up. The same law as `counter`, about all three axes, and nothing says which
     trick it is. An arm is also a weight on a spring: when the legs throw him up it stays behind and drops, in the air it floats up, at the landing it swings down and comes back. Only on the realistic skater (free.steady).
     lift: both arms up; rock: the front one up and the back one down; tip: both forward; twist: the front one forward and the back one back, all rad. w: how much of it shows */
  const flight = { w: 0, lift: 0, liftV: 0, rock: 0, tip: 0, twist: 0, up: 0, upV: 0, psi: 0, pitch: 0, roll: 0, known: false }, was2 = new Float64Array(12);
  function feelAir(p, dt, still) {
    const F = flight, G = LEG; if (!free.steady || !(dt > 0)) { if (!free.steady) { F.w = 0; F.known = false; } return; }
    const high = (p.air || 0) + x[HU], upV = F.known && !still ? clamp((high - F.up) / dt, -8, 8) : 0, up = p.state === STATE.AIR, go = up || (p.feetOff && !free.arms && !free.down && upV > 0.7 && p.state === STATE.RIDE);
    const lead = p.fakie ? -1 : 1, zs = p.stance === -1 ? 1 : -1, D = p.deckAt || NODECK, psi = p.yaw ?? p.h ?? 0; let rock = 0, tip = 0, twist = 0, n = 0;
    const turned = (a, b) => { const d = Math.atan2(Math.sin(a - b), Math.cos(a - b)); return Math.abs(d) < 0.6 ? d / dt : 0; };
    for (let s = 0; s < 2; s++) for (const [at, m] of G) { const i = (at + s) * 3, X = j[i] - com[0], U = j[i + 1] - com[1], T = j[i + 2] - com[2], x0 = was2[n], u0 = was2[n + 1], t0 = was2[n + 2]; rock += m * (X * (U - u0) - U * (X - x0)) / dt; tip += m * (U * (T - t0) - T * (U - u0)) / dt; twist += m * (X * (T - t0) - T * (X - x0)) / dt; was2[n++] = X; was2[n++] = U; was2[n++] = T; }
    if (F.known && !still) {
      const most = 0.1, on = up ? 1 : 0, home = Math.exp(-dt / S.float), k = S.counter * on * dt; rock += BOARD[0] * turned(D[1], F.pitch) * lead; tip += BOARD[1] * turned(D[3], F.roll) * zs;
      F.rock = clamp((F.rock - (clamp(rock, -most, most) / ARMROCK) * k) * home, -0.6, 0.6); F.tip = clamp((F.tip - (clamp(tip, -most, most) / ARMROCK) * k) * home, -0.6, 0.6);
      F.twist = clamp((F.twist - ((clamp(twist, -most, most) / ARMTURN) * S.counter + S.trail * turned(psi, F.psi) * lead * zs) * on * dt) * home, -1, 1);
      F.liftV -= (upV - F.upV) / ARMS; const steps = Math.max(1, Math.ceil(dt * 120)), q = dt / steps, w = S.spring[0]; for (let i = 0; i < steps; i++) { F.liftV -= (w * w * F.lift + S.spring[1] * w * F.liftV) * q; F.lift = clamp(F.lift + F.liftV * q, -0.8, 0.8); }
    } else F.lift = F.liftV = F.rock = F.tip = F.twist = 0;
    F.up = high; F.upV = upV; F.psi = psi; F.pitch = D[1]; F.roll = D[3]; F.known = true; F.w = still ? 0 : F.w + ((go ? 1 : 0) - F.w) * (1 - Math.exp(-dt * (go ? 14 : 5)));
  }

  const begin = () => goal.set([want.tilt * 0.02, want.hip, Math.sin(want.tilt) * (want.hip - FOOT), 1.05, 0.8, 0.3, 0, 0, 0, ...handAt([], 0.5, 0.4, 0.8), ...handAt([], 0.5, 0.4, 1), feet[0], feet[1], -0.14, -0.17]), total = (l) => { let c = 0; for (let i = 0; i < count; i++) c += l[i] * l[i]; return c; };

  /* sim2 only: leaning far back into a low slide a leg lies almost level, and then which way its knee points can change from one frame to the next. The knee swings round the line from hip to ankle instead, no
     faster than a knee can. The same for an elbow, when a hand comes close by its shoulder. Remembered for the end of the board it is on: the way it points out from that line */
  const jointWay = new Float64Array(12), KNEES = 14, ELBOWS = 14, armWas = new Float64Array(12), ARMSPEED = 3; let armSeen = false; // rad/s, and m/s from the shoulder [ASSUMED]
  /** The bone from joint h to joint k swings round to where it should be, no faster than ARMSPEED at its end. Remembers where it pointed at armWas[m]. Returns how far short its end stays, or null. */
  const short = [0, 0, 0];
  function swing(o, h, k, m, still, dt) {
    const d = [o[k] - o[h], o[k + 1] - o[h + 1], o[k + 2] - o[h + 2]], l = hyp(d[0], d[1], d[2]) || 1e-6; let nx = d[0] / l, nu = d[1] / l, nt = d[2] / l, held = null; const px = armWas[m], pu = armWas[m + 1], pt = armWas[m + 2], most = (ARMSPEED * dt) / l;
    if (!still && armSeen) {
      const c = clamp(nx * px + nu * pu + nt * pt, -1, 1); let sx = nx - c * px, su = nu - c * pu, st = nt - c * pt, r = hyp(sx, su, st);
      if (Math.acos(c) > most) {
        if (r < 1e-3) { sx = pt; su = 0; st = -px; r = hyp(sx, su, st) || 1; } const C = Math.cos(most), S1 = Math.sin(most) / r; nx = px * C + sx * S1; nu = pu * C + su * S1; nt = pt * C + st * S1; // straight across: round the side
        held = short; short[0] = d[0] - nx * l; short[1] = d[1] - nu * l; short[2] = d[2] - nt * l; o[k] = o[h] + nx * l; o[k + 1] = o[h + 1] + nu * l; o[k + 2] = o[h + 2] + nt * l;
      }
    }
    armWas[m] = nx; armWas[m + 1] = nu; armWas[m + 2] = nt; return held;
  }
  function swingJoints(o, still, dt) {
    for (let i = 0; i < 4; i++) {
      const s = i & 1, arm = i > 1, h = ((arm ? J.SHN : J.HIPN) + s) * 3, k = ((arm ? J.ELBN : J.KNEEN) + s) * 3, a = ((arm ? J.HANDN : J.ANKN) + s) * 3, m = i * 3; let ex = o[a] - o[h], eu = o[a + 1] - o[h + 1], et = o[a + 2] - o[h + 2]; const l = hyp(ex, eu, et) || 1e-6; ex /= l; eu /= l; et /= l;
      let nx = o[k] - o[h], nu = o[k + 1] - o[h + 1], nt = o[k + 2] - o[h + 2]; const along = nx * ex + nu * eu + nt * et; nx -= along * ex; nu -= along * eu; nt -= along * et; const r = hyp(nx, nu, nt); if (r < 1e-4) continue; nx /= r; nu /= r; nt /= r;
      let px = jointWay[m], pu = jointWay[m + 1], pt = jointWay[m + 2]; const q = px * ex + pu * eu + pt * et; px -= q * ex; pu -= q * eu; pt -= q * et; const pl = hyp(px, pu, pt);
      if (!still && pl > 1e-3) {
        px /= pl; pu /= pl; pt /= pl; const turn = Math.atan2(ex * (pu * nt - pt * nu) + eu * (pt * nx - px * nt) + et * (px * nu - pu * nx), px * nx + pu * nu + pt * nt), most = (arm ? ELBOWS : KNEES) * dt;
        if (Math.abs(turn) > most) { const c = Math.cos(most), n = Math.sin(most) * Math.sign(turn), wx = eu * pt - et * pu, wu = et * px - ex * pt, wt = ex * pu - eu * px; nx = px * c + wx * n; nu = pu * c + wu * n; nt = pt * c + wt * n; o[k] = o[h] + ex * along + nx * r; o[k + 1] = o[h + 1] + eu * along + nu * r; o[k + 2] = o[h + 2] + et * along + nt * r; }
      }
      jointWay[m] = nx; jointWay[m + 1] = nu; jointWay[m + 2] = nt;
    }
    // and an arm is not quicker than an arm: upper arm and forearm each swing round toward where they should be, no faster than that. Both bones keep their length
    for (let s = 0; s < 2; s++) {
      const h = (J.SHN + s) * 3, k = (J.ELBN + s) * 3, a = (J.HANDN + s) * 3, m = s * 6, upper = swing(o, h, k, m, still, dt);
      if (upper) for (let i = 0; i < 3; i++) o[a + i] -= upper[i]; // the hand goes along with the elbow
      if (swing(o, k, a, m + 3, still, dt) || upper) o[a + 1] = Math.max(0.03, o[a + 1]);
    }
    armSeen = true;
  }

  /** A loose arm doesn't reach under his own leg or his seat, that takes a contortionist: he lifts the hand out instead, ahead of his shoulder and away from his hips (LOOSE; George, 2026-12-31, who posed it: "he just lifts his hands up instead of reaching under his shoe"). From hip, knee and ankle a curtain hangs down to the board; as much of the way to that pose as it takes for the arm to stay clear of it. It comes back slowly, so that he doesn't dip in again and out. A hand that has the board or the road is let be. */
  const CURTAIN = [[J.HIPN, J.KNEEN], [J.KNEEN, J.ANKN], [J.HIPT, J.KNEET], [J.KNEET, J.ANKT], [J.HIPN, J.HIPT]], ABOVE = 0.09, LOOSE = [0.8, -0.6, 0.97, 0.2], OUT = 30, HOME = 5, lifted = [0, 0], liftedV = [0, 0], bent2 = new Float64Array(12);
  const crosses = (o, p, q) => { // does the way from p to q in bent2 go through the curtain
    const px = bent2[p], pu = bent2[p + 1], pt = bent2[p + 2], dx = bent2[q] - px, du = bent2[q + 1] - pu, dt = bent2[q + 2] - pt;
    for (const [a1, b1] of CURTAIN) { const a = a1 * 3, b = b1 * 3, ex = o[b] - o[a], et = o[b + 2] - o[a + 2], D = dx * et - dt * ex; if (Math.abs(D) < 1e-9) continue; const rx = o[a] - px, rt = o[a + 2] - pt, t = (rx * et - rt * ex) / D, w = (rx * dt - rt * dx) / D; if (t >= 0 && t <= 1 && w >= -0.1 && w <= 1.1 && pu + du * t < o[a + 1] + (o[b + 1] - o[a + 1]) * clamp(w, 0, 1) + ABOVE) return true; }
    return false;
  };
  /** The arm, w of the way from where it is to the loose pose, into bent2: shoulder, elbow, hand, tip of the hand. Both bones keep their length. */
  function lift(o, s, w) {
    const a = (J.SHN + s) * 3, e = (J.ELBN + s) * 3, h = (J.HANDN + s) * 3; let gx = o[a] - o[0], gt = o[a + 2] - o[2]; const g = hyp(gx, gt) || 1; gx /= g; gt /= g;
    for (let i = 0; i < 3; i++) bent2[i] = o[a + i];
    for (let m = 0; m < 2; m++) { const p = m ? e : a, q = m ? h : e; let x = o[q] - o[p], u = o[q + 1] - o[p + 1], t = o[q + 2] - o[p + 2]; const l = hyp(x, u, t) || 1e-6; x += (gx * LOOSE[m * 2] * l - x) * w; u += (LOOSE[m * 2 + 1] * l - u) * w; t += (gt * LOOSE[m * 2] * l - t) * w; const k = l / (hyp(x, u, t) || 1e-6), z = m * 3; bent2[z + 3] = bent2[z] + x * k; bent2[z + 4] = bent2[z + 1] + u * k; bent2[z + 5] = bent2[z + 2] + t * k; if (m) { bent2[9] = bent2[6] + (x * k * HAND) / l; bent2[10] = bent2[7] + (u * k * HAND) / l; bent2[11] = bent2[8] + (t * k * HAND) / l; } }
  }
  function liftArms(o, lead, still, dt) {
    for (let s = 0; s < 2; s++) {
      const own = lead > 0 ? s : 1 - s, loose = (1 - ease(0.05, 0.35, Math.max(want.grab[own], want.road[own]))) * (1 - ease(0.1, 0.5, want.flat)); let to = 0; // in a tuck his hands go to the small of his back, close over his seat, and that is no reaching under it: lifted out from there the hand shot down and forward and back again (George, 2026-12-31)
      if (loose > 0 && free.off < 0.02) for (; to < 1; to += 0.125) { lift(o, s, to); if (!crosses(o, 0, 3) && !crosses(o, 3, 9)) break; }
      to = Math.min(1, to && to + 0.4) * loose; if (still) { lifted[s] = to; liftedV[s] = 0; } else { const r = to > lifted[s] ? OUT : HOME + 11 * (1 - loose), d = lifted[s] - to, n = (liftedV[s] + r * d) * dt, q = Math.exp(-r * dt); lifted[s] = clamp(to + (d + n) * q, 0, 1); liftedV[s] = (liftedV[s] - r * n) * q; }
      if (lifted[s] < 1e-3) continue; lift(o, s, lifted[s]); for (let i = 0; i < 3; i++) { o[(J.ELBN + s) * 3 + i] = bent2[3 + i]; o[(J.HANDN + s) * 3 + i] = bent2[6 + i]; }
    }
  }

  /** An arm goes round a leg, not through it: where a forearm comes nearer to a thigh or a shin than both are thick, it is pushed out, gently. A hand that holds the board stays where it is, one on the road slides along it (sim2). keepArms puts the elbow right afterwards, and swingJoints lets it go there no quicker than an arm can. */
  const THICK = [0.145, 0.125], ASIDE = 26, BYBOARD = 75, aside = new Float64Array(12), asideV = new Float64Array(12), near2 = [0, 0, 0], from2 = new Float64Array(24), pushed = new Float64Array(6);
  function clearLegs(o, lead, still, dt) {
    for (let s = 0; s < 2; s++) {
      const e = (J.ELBN + s) * 3, h = (J.HANDN + s) * 3, own = lead > 0 ? s : 1 - s, held = want.grab[own], down = Math.max(held, want.road[own]); pushed.fill(0);
      for (let round1 = 0; round1 < 3; round1++) for (let g = 0; g < 4; g++) { // both thighs, both shins
        const a = ((g < 2 ? J.HIPN : J.KNEEN) + (g & 1)) * 3, b1 = ((g < 2 ? J.KNEEN : J.ANKN) + (g & 1)) * 3; let uu = 0, ww = 0, uw = 0, ur = 0, wr = 0;
        for (let i = 0; i < 3; i++) { const p0 = o[e + i] + pushed[i], u = o[h + i] + pushed[3 + i] - p0, w = o[b1 + i] - o[a + i], r = p0 - o[a + i]; uu += u * u; ww += w * w; uw += u * w; ur += u * r; wr += w * r; }
        const den = uu * ww - uw * uw; let f = den > 1e-9 ? clamp((uw * wr - ur * ww) / den, 0, 1) : 0, t = (uw * f + wr) / (ww || 1e-9); if (t < 0) { t = 0; f = clamp(-ur / (uu || 1e-9), 0, 1); } else if (t > 1) { t = 1; f = clamp((uw - ur) / (uu || 1e-9), 0, 1); }
        let d = 0; for (let i = 0; i < 3; i++) { near2[i] = (o[e + i] + pushed[i]) * (1 - f) + (o[h + i] + pushed[3 + i]) * f - o[a + i] - (o[b1 + i] - o[a + i]) * t; d += near2[i] * near2[i]; } d = Math.sqrt(d); const m = (s * 4 + g) * 3; let same = 0; for (let i = 0; i < 3; i++) same += near2[i] * from2[m + i];
        if (d < 1e-4) continue; let in1 = THICK[g >> 1] - d, way = 1 / d; if (same < 0 && in1 > -0.06 && !still) { in1 = THICK[g >> 1] + d; if (in1 < 0.24) way = 0; else in1 -= 2 * d; } // it has gone past the middle of the leg: back out the way it came in, unless that is the longer way by far
        if (way) for (let i = 0; i < 3; i++) from2[m + i] = near2[i] / d; if (in1 <= 0) continue;
        const free1 = 1 - down, ny = from2[m + 1], l = hyp(from2[m], ny + 2 * free1, from2[m + 2]) || 1, out = Math.max(0.35, (from2[m] * from2[m] + ny * (ny + 2 * free1) + from2[m + 2] * from2[m + 2]) / l), k = in1 / out / ((1 - f) * (1 - f) + f * f); for (let i = 0; i < 3; i++) { const n1 = (from2[m + i] + (i === 1 ? 2 * free1 : 0)) / l; pushed[i] += n1 * k * (1 - f); pushed[3 + i] += n1 * k * f; }
      }
      for (let i = 0; i < 6; i++) { const m = s * 6 + i, to = clamp(pushed[i], -0.4, 0.4); if (still) { aside[m] = to; asideV[m] = 0; } else for (let n = 0; n < 4; n++) { asideV[m] += ((to - aside[m]) * ASIDE * ASIDE - 2 * ASIDE * asideV[m]) * dt / 4; aside[m] += asideV[m] * dt / 4; } }
      for (let i = 0; i < 3; i++) { o[e + i] += aside[s * 6 + i]; o[h + i] += aside[s * 6 + 3 + i] * (1 - (i === 1 ? down : held)); }
      if (o[h + 1] < 0.03) o[h + 1] = 0.03;
    }
  }

  /* A near miss he plays with (skater/graze.js, p.graze): the hand nearer to it goes out and glides along it, his fingertips a few inches off. The place on the thing that is nearest to his hand is what counts, whatever it
     is: the side of a bus, or the top of a wall that is lower than his hand. Too far for his arm he only points at it. The other arm, his back and his way stay as they are; and it is let go of for anything that needs the hand. */
  const GLIDE = { gap: 0.11, sway: 0.02, tip: 0.13, drop: 0.2, ahead: 0.08, out: 0.96, on: 4.4, off: 3.6, swap: 7, glance: 0.45, calm: 5, flinch: 40, near: [0.04, 0.09] }; // m: between fingertips and thing, how much that breathes; fingertips past the wrist; how far under the shoulder the hand likes to be, and ahead of it; share of his arm he stretches; 1/s out, back, and back when the other hand has to go; share of the way his head turns to it; 1/s the hand follows the thing, and how fast it pulls away when his fingertips come nearer than `near` (m, from all of it to none)
  const glide = { w: 0, v: 0, s: 0, t: 0, d: 1, top: 1, n: [0, 0], raw: [0, 0], at: [0, 0, 0], u: [0, 0, 0], known: false };
  function graze(o, p, lead, dt, still, bio) {
    const G = p.graze, g = glide, size = p.tall || 1; if (!G) { g.w = g.v = 0; return; } g.t += dt;
    let go = bio && G[0] > 0.5 && G[4] < S.graze && !free.down && p.state !== STATE.BAIL && p.state !== STATE.AIR ? 1 - free.off : 0; const X = G[1] / size - shift * lead, Z = G[2] / size, d = hyp(X, Z);
    let other = false; if (go > 0 && d > 0.05 && g.w > 0.03) { const a = (J.SHN + g.s) * 3, b = (J.SHT - g.s) * 3; if ((o[b] - o[a]) * X / d + (o[b + 2] - o[a + 2]) * Z / d > 0.1) { go = 0; other = true; } } // the next thing is on his other side: this arm goes back first, then the nearer one goes out
    const fresh = !(g.known && g.w > 0.03) || still; if (go > 0 && d > 0.05) { const f = fresh ? 1 : 1 - Math.exp(-dt * GLIDE.calm); g.raw[0] = X / d; g.raw[1] = Z / d; g.d = d; g.top = G[3] / size; for (let i = 0; i < 2; i++) g.n[i] += (g.raw[i] - g.n[i]) * f; const l = hyp(g.n[0], g.n[1]) || 1; g.n[0] /= l; g.n[1] /= l; g.known = true; } else go = 0;
    const [nx, nz] = g.raw, [ex, ez] = g.n, near1 = (s) => { const a = (J.SHN + s) * 3; return o[a] * nx + o[a + 2] * nz; }; if (g.w <= 0.03 && go) g.s = near1(0) > near1(1) ? 0 : 1;
    const s = g.s, own = lead > 0 ? s : 1 - s, busy = Math.max(want.road[own], want.grab[own]); go *= 1 - ease(0, 0.2, busy); const w0 = other ? GLIDE.swap : go > g.w ? GLIDE.on : GLIDE.off, n = Math.max(1, Math.ceil(dt * 120)); if (still) { g.w = 0; g.v = 0; } else for (let i = 0; i < n; i++) { g.v += ((go - g.w) * w0 * w0 - 2 * w0 * g.v) * dt / n; g.w = clamp(g.w + g.v * dt / n, 0, 1); }
    if (g.w < 0.002 || !g.known) return;
    const a = (J.SHN + s) * 3, e = (J.ELBN + s) * 3, h = (J.HANDN + s) * 3, off = GLIDE.gap + GLIDE.sway * Math.sin(g.t * 1.6), D = g.d - near1(s), ay = -GLIDE.drop, most = (BONE.upper + BONE.fore) * GLIDE.out, top1 = g.top - o[a + 1];
    // from the shoulder to the nearest place on the thing: level with the hand, or its upper edge. The hand stops before it, on the line from there to where the arm hangs from
    const qy = Math.min(ay, top1), up1 = ay - qy, flat = Math.max(0.02, D), l = hyp(flat, up1), back = off + GLIDE.tip, tn = Math.max(0.06, flat - (flat / l) * back), to = [GLIDE.ahead * (1 - Math.abs(nx)) * lead + nx * tn, qy + (up1 / l) * back, nz * tn], far = hyp(to[0], to[1], to[2]); if (far > most) for (let i = 0; i < 3; i++) to[i] *= most / far;
    // the hand follows on a slow spring, so that neither his small turns nor the corners of a wall shake it. Only when the thing is about to touch his fingertips does it pull away quickly
    if (fresh) { for (let i = 0; i < 3; i++) { g.at[i] = to[i]; g.u[i] = 0; } } else {
      const q = hyp(g.at[0], g.at[1], g.at[2]) || 1, k = 1 + GLIDE.tip / q, out1 = D - (g.at[0] * nx + g.at[2] * nz) * k, over = g.at[1] * k - top1, room = over > 0 ? hyp(Math.max(0, out1), over) : out1, w1 = GLIDE.flinch + (GLIDE.calm - GLIDE.flinch) * ease(GLIDE.near[0], GLIDE.near[1], room);
      const f = Math.exp(-w1 * dt); for (let i = 0; i < 3; i++) { const c = g.at[i] - to[i], m = (g.u[i] + w1 * c) * dt; g.at[i] = to[i] + (c + m) * f; g.u[i] = (g.u[i] - w1 * m) * f; }
    }
    const w = ease(0, 1, g.w); for (let i = 0; i < 3; i++) o[h + i] += (o[a + i] + g.at[i] - o[h + i]) * w;
    o[e] += (o[a] - ex * 0.1 - lead * 0.12 - o[e]) * w * 0.5; o[e + 1] += (o[a + 1] - 0.3 - o[e + 1]) * w * 0.5; o[e + 2] += (o[a + 2] - ez * 0.1 - o[e + 2]) * w * 0.5; // the elbow hangs under the arm, away from the thing
    setArm(o, a, e, h);
  }
  /** Both bones of an arm as long as they are, the hand where it is and the elbow on its side. */
  function setArm(o, a, e, h) {
    let dx = o[h] - o[a], dy = o[h + 1] - o[a + 1], dz = o[h + 2] - o[a + 2]; const U = BONE.upper, F = BONE.fore, d0 = hyp(dx, dy, dz) || 1e-6, d = clamp(d0, 0.12, (U + F) * 0.995), k = (U * U - F * F + d * d) / (2 * d), r = Math.sqrt(Math.max(0, U * U - k * k)); dx /= d0; dy /= d0; dz /= d0;
    let ex = o[e] - o[a], ey = o[e + 1] - o[a + 1], ez = o[e + 2] - o[a + 2]; const q = ex * dx + ey * dy + ez * dz; ex -= q * dx; ey -= q * dy; ez -= q * dz; const l = hyp(ex, ey, ez) || 1e-6;
    o[h] = o[a] + dx * d; o[h + 1] = o[a + 1] + dy * d; o[h + 2] = o[a + 2] + dz * d; o[e] = o[a] + dx * k + (ex / l) * r; o[e + 1] = o[a + 1] + dy * k + (ey / l) * r; o[e + 2] = o[a + 2] + dz * k + (ez / l) * r;
  }

  /** Where the hand of a grab goes, in the rider's frame. The realistic skater's: over the edge of the board he has, leaning as it leans. */
  const grasp = [0, 0, 0];
  function graspOf(p, it, real) {
    const [x, u, t] = it.at; if (!real) { grasp[0] = x - shift; grasp[1] = u + DECK - Math.sin(want.roll) * t; grasp[2] = t; return grasp; }
    const tall = p.tall || 1, B = boardOf(p), c = Math.cos(want.roll), n = Math.sin(want.roll), up = u + GRIP[t ? 'edge' : 'end'][0], out = t ? Math.sign(t) * (B.half / tall + GRIP.edge[1]) : 0;
    grasp[0] = (t ? x : Math.sign(x) * (B.tip / tall + GRIP.end[1])) - shift; grasp[1] = DECK + (TILT_LIFT * Math.abs(n)) / tall + up * c - out * n; grasp[2] = out * c + up * n; return grasp;
  }
  let sizeFor, size1 = null; const boardOf = (p) => { if (size1 === null || sizeFor !== p.kit) { sizeFor = p.kit; size1 = sizeOf(p.kit); } return size1; };

  /** An arm goes round the board, not through it: forearm and hand, both arms, whatever they are doing (grabbing, hanging, reaching for the road). What of them is in the deck or under it is moved out the way that is shorter for the whole arm: up over it, or out past an edge or an end. It keeps to that way until another one is much shorter, so it doesn't flicker. The board is taken where it is drawn: its size, lean and pitch. */
  const ARMR = 0.05, HANDR = 0.04, WOOD = 0.013, boardWay = [0, 0], boardOut = new Float64Array(12), boardV = new Float64Array(12), axes = new Float64Array(9), dent = new Float64Array(5);
  function clearBoard(o, p, still, dt) {
    const there = free.off <= 0.02 && !p.trick && p.state !== STATE.BAIL, size1 = boardOf(p), tall = p.tall || 1, half = size1.half / tall, end = size1.tip / tall, D = p.deckAt || NODECK, tilt = p.tilt || 0, a = D[3] + tilt, b = D[1], c = -D[2], ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    // the board's own three ways, along, up out of the deck and across: Euler (a, c, b) in the order YZX, as entities.js draws it
    axes[0] = cc * cb; axes[1] = sb; axes[2] = -sc * cb; axes[3] = -cc * sb * ca + sc * sa; axes[4] = cb * ca; axes[5] = sc * sb * ca + cc * sa; axes[6] = cc * sb * sa + sc * ca; axes[7] = -cb * sa; axes[8] = -sc * sb * sa + cc * ca;
    const px = -shift * (p.fakie ? -1 : 1), py = DECK + (TILT_LIFT * Math.abs(Math.sin(tilt)) - 0.015) / tall;
    for (let s = 0; s < 2; s++) {
      const e = (J.ELBN + s) * 3, h = (J.HANDN + s) * 3; pushed.fill(0);
      if (there) for (let round1 = 0; round1 < 5; round1++) {
        let l = 0; for (let i = 0; i < 3; i++) l += (o[h + i] + pushed[3 + i] - o[e + i] - pushed[i]) ** 2; l = Math.sqrt(l) || 1e-6; const far = 1 + HAND / l; dent.fill(0); let deep = 0, at1 = 0, wide1 = 0;
        const probe = (f) => { // how far this bit of the arm is in or under the deck, and how far out it would have to go each way
          let x = 0, y = 0, z = 0; for (let i = 0; i < 3; i++) { const v = (o[e + i] + pushed[i]) * (1 - f) + (o[h + i] + pushed[3 + i]) * f - (i === 0 ? px : i === 1 ? py : 0); x += v * axes[i]; y += v * axes[3 + i]; z += v * axes[6 + i]; }
          const thick = f > 1 ? HANDR : ARMR, up = (WOOD + size1.tipUp * ease(end * 0.7, end, Math.abs(x))) / tall + thick - y, side = half + thick - Math.abs(z), out = end + thick - Math.abs(x); if (up <= 0 || side <= 0 || out <= 0) return 0;
          near2[0] = up; near2[1] = z; near2[2] = x; wide1 = thick; return Math.min(up, side, out); };
        const least = (w) => (w === 0 ? near2[0] : (w < 3 ? half : end) + wide1 + (w & 1 ? -1 : 1) * near2[w < 3 ? 1 : 2]);
        for (let n = 0; n <= 14; n++) { const f = (far * n) / 14; if (probe(f)) for (let w = 0; w < 5; w++) dent[w] = Math.max(dent[w], least(w)); }
        if (!(dent[0] > 0.002)) { if (!round1) boardWay[s] = -1; break; }
        if (!round1) { let w = 0; for (let k = 1; k < 5; k++) if (dent[k] < dent[w]) w = k; if (!(boardWay[s] >= 0) || dent[w] < dent[boardWay[s]] - 0.05) boardWay[s] = w; }
        const w = boardWay[s]; for (let n = 0; n <= 14; n++) { const f = (far * n) / 14; if (probe(f) && least(w) > deep) { deep = least(w); at1 = Math.min(1, f); } }
        const row = w === 0 ? 3 : w < 3 ? 6 : 0, sign = w === 0 || w === 1 || w === 3 ? 1 : -1, k = deep / ((1 - at1) ** 2 + at1 * at1); for (let i = 0; i < 3; i++) { const g = axes[row + i] * sign * k; pushed[i] += g * (1 - at1); pushed[3 + i] += g * at1; }
      }
      for (let i = 0; i < 6; i++) { const m = s * 6 + i, to = clamp(pushed[i], -0.4, 0.4); if (still) { boardOut[m] = to; boardV[m] = 0; } else { const d = boardOut[m] - to, n = (boardV[m] + BYBOARD * d) * dt, q = Math.exp(-BYBOARD * dt); boardOut[m] = to + (d + n) * q; boardV[m] = (boardV[m] - BYBOARD * n) * q; } } // the spring worked out exactly: in small steps it blew up below 23 pictures a second, and he vanished
      for (let i = 0; i < 3; i++) { o[e + i] += boardOut[s * 6 + i]; o[h + i] += boardOut[s * 6 + 3 + i]; } if (o[h + 1] < 0.03) o[h + 1] = 0.03;
    }
  }

  /** Whatever pulled at them, his arms are as long as they are: a hand that would be out of reach comes in along the road, or toward the shoulder in the air, and the elbow goes where both bones meet. */
  function keepArms(o, lead) {
    for (let s = 0; s < 2; s++) {
      const a = (J.SHN + s) * 3, e = (J.ELBN + s) * 3, h = (J.HANDN + s) * 3, U = BONE.upper, F = BONE.fore, most = (U + F) * 0.995, high = o[a + 1] - o[h + 1]; let dx = o[h] - o[a], dy = o[h + 1] - o[a + 1], dz = o[h + 2] - o[a + 2], d = hyp(dx, dy, dz) || 1e-6;
      if (d > most) { const flat = hyp(dx, dz) || 1e-6, in1 = (flat * most) / d, down = Math.min(high, most * 0.98), road = Math.min(flat, Math.sqrt(most * most - down * down)), f = high > 0 ? in1 + (road - in1) * want.road[lead > 0 ? s : 1 - s] : in1; dx *= f / flat; dz *= f / flat; dy = Math.sign(dy) * Math.sqrt(most * most - f * f); d = most; } else if (d < 0.12) { const k = 0.12 / d; dx *= k; dy *= k; dz *= k; d = 0.12; }
      const off = Math.abs(hyp(o[e] - o[a], o[e + 1] - o[a + 1], o[e + 2] - o[a + 2]) - U) + Math.abs(hyp(o[h] - o[e], o[h + 1] - o[e + 1], o[h + 2] - o[e + 2]) - F); if (off < 1e-4) continue;
      const nx = dx / d, ny = dy / d, nz = dz / d, k = (U * U - F * F + d * d) / (2 * d), r = Math.sqrt(Math.max(0, U * U - k * k)); let ex = o[e] - o[a], ey = o[e + 1] - o[a + 1], ez = o[e + 2] - o[a + 2]; const q = ex * nx + ey * ny + ez * nz; ex -= q * nx; ey -= q * ny; ez -= q * nz; const l = hyp(ex, ey, ez) || 1e-6;
      o[h] = o[a] + dx; o[h + 1] = o[a + 1] + dy; o[h + 2] = o[a + 2] + dz; o[e] = o[a] + nx * k + (ex / l) * r; o[e + 1] = o[a + 1] + ny * k + (ey / l) * r; o[e + 2] = o[a + 2] + nz * k + (ez / l) * r;
    }
  }

  /** Where the joint in the middle of his back is, off the middle of the line from hips to chest: m out to the nose-side shoulder, and m forward out of the chest. */
  const round = [0, 0];
  function arch(o, st, lead) {
    const m = (i) => facts.back[i] - (j[J.HIPS * 3 + i] + j[J.CHEST * 3 + i]) / 2, dx = m(0) * lead, du = m(1), dz = -m(2) * st;
    const v3 = (a, b) => { const x = o[a * 3] - o[b * 3], y = o[a * 3 + 1] - o[b * 3 + 1], z = o[a * 3 + 2] - o[b * 3 + 2], l = hyp(x, y, z) || 1e-6; return [x / l, y / l, z / l]; }, a = v3(J.SHN, J.SHT), b = v3(J.CHEST, J.HIPS), f = [b[1] * a[2] - b[2] * a[1], b[2] * a[0] - b[0] * a[2], b[0] * a[1] - b[1] * a[0]];
    round[0] = dx * a[0] + du * a[1] + dz * a[2]; round[1] = (dx * f[0] + du * f[1] + dz * f[2]) * st; return round;
  }

  function body(mem, p, dt, slide) {
    const st = p.stance === -1 ? -1 : 1, lead = p.fakie ? -1 : 1, on = p.state === 2 || Math.abs(slide) > 0.2, s = Math.sin(slide), wide = Math.abs(s);
    free = p.free || NOFREE; half = p.apart || S.feet; stood = (p.ahead || 0) * lead; shift = stood * (1 - free.off); wood = p.wood || null; sag = p.bent || 0; nose = lead; sunk = wood ? (upAt(wood, sag, nose * (stood + half)) + upAt(wood, sag, nose * (stood - half))) / 2 * (1 - free.off) : 0; want.walk = free.arms ? free.off : 0; want.sway = want.walk * 17 * (free.feet[0][0] - free.feet[1][0]); /* on foot the chest faces ahead, and the shoulders turn against the legs */ /* turn everything to a rider with the front foot at +x and the toes at +t: x = lead * X, z = zs * t, with zs the side the toes are on */
    const zs = -st, push = p.push ?? (p.lean || 0) * lead; // the way the wheels push the rider, + to the right of the nose
    if (stance !== st * 2 + lead) { if (stance && Math.sign(stance) === st && p.free?.arms) { // on foot nothing says which end is the nose: the same body, counted from the other side (onfoot.js)
        for (const o of [goal, x, v]) { for (const i of [HT, PY, CY, BS]) o[i] *= -1; for (let i = 0; i < 3; i++) [o[AF + i], o[AB + i]] = [o[AB + i], o[AF + i]]; [o[LF], o[LB]] = [o[LB], o[LF]]; for (const i of [YF, KF]) [o[i], o[i + 1]] = [-o[i + 1], -o[i]]; } [feet[0], feet[1]] = [-feet[1], -feet[0]];
      } else if (stance && Math.sign(stance) === st) { // riding switch swaps what the front limb is
        const swap = (o) => { o[HX] *= -1; o[BS] *= -1; for (let i = 0; i < 3; i++) [o[AF + i], o[AB + i]] = [o[AB + i], o[AF + i]]; for (const i of [LF, YF, KF]) [o[i], o[i + 1]] = [o[i + 1], o[i]]; o[KF] *= -1; o[KF + 1] *= -1; }; swap(goal); swap(x); swap(v); for (const o of [goal, x]) { o[PY] = Math.PI - o[PY]; o[CY] = Math.PI - o[CY]; o[YF] = Math.PI - o[YF]; o[YF + 1] = Math.PI - o[YF + 1]; } for (const i of [PY, CY, YF, YF + 1]) v[i] *= -1; [feet[0], feet[1]] = [Math.PI - feet[1], Math.PI - feet[0]]; want.road.reverse(); roadV.reverse(); clear.reverse(); outer.reverse(); want.grab.reverse(); grabV.reverse(); want.hold.reverse(); want.rail.reverse(); for (const o of want.hold) o[0] *= -1; grip.reverse(); for (const g of grip) g[0] *= -1; } else fresh = true; stance = st * 2 + lead; }
    if (was && !on) loadV += 1.5; was = on; loadV += (-load * 70 - loadV * 13) * dt; load += loadV * dt; // the wheels grip again and the legs take it
    /* what is coming: the same rider, a moment on. He goes toward that pose now, as far as it is a slide he is not in yet; the road is where it is, so chest and hips are aimed at it, not at the board that is about to turn under them */
    const next = S.ahead > 0 && p.next && !!p.next.fakie === !!p.fakie ? p.next : null, soon = next ? ease(0.2, 0.7, Math.abs(next.slide)) * (1 - ease(0.5, 1, Math.abs(s) / Math.max(0.2, Math.abs(Math.sin(next.slide))))) : 0;
    if (S.ahead > 0 && p.next) { if (!ghost) { ghost = createPose({ ...style, ahead: 0, tries: 1 }); } Object.assign(ghost.style, S, { ahead: 0, tries: 1 }); p.next.stance = st; ghost(ghostMem, p.next, dt, p.next.slide || 0); }
    seen += ((next ? S.ahead * soon : 0) - seen) * (1 - Math.exp(-dt * 16)); if (next) { const g = ghost.goal, round = Math.atan2(-Math.sin(slide) * zs, Math.max(0.05, Math.cos(slide) * lead)) - ghost.want.look; for (let i = 0; i < N; i++) hold[i] = g[i]; hold[CY] += round; hold[PY] += round * 0.5; }
    /* the three numbers everything follows: how low (0 standing to 1), how far over (rad, + over the toes), how far the board is sideways.
       When p.bio (from sim2.js) is present, physical inverted-pendulum lean, COM height, xCop, conserved waist/pelvis twist,
       arm spread (tuck vs upright airbrake), and glove contact drive the pose directly! */
    const bio = p.bio || null; whole = !!p.free?.steady;
    const f = 1 - Math.exp(-dt * 9), lead1 = next ? seen * S.throwIn : 0, low = clamp(p.deep ?? (p.low || 0) / 0.95, -1, 1), deep = Math.max(0, low), k = ease(0, 0.5, wide), ahead = 1 - ease(0.1, 0.7, wide), spin1 = Math.abs(p.slideV || 0);
    // sim2 leans him across his path and along it (back into the hill while the wheels brake); a board turned sideways shares both out differently
    const c1 = Math.cos(slide), over1 = bio ? bio.thetaLat * c1 - (bio.thetaLon || 0) * s : 0, along = bio ? (bio.thetaLon || 0) * c1 + bio.thetaLat * s : 0;
    want.tilt = bio ? clamp(over1 * lead * zs, -1.05, 1.05) : (next ? push + (next.push - push) * lead1 : push) * zs;
    want.xCop = bio ? clamp(bio.xCop + k * bio.hCom * Math.sin(along), -0.22, 0.22) : null;
    { const to = bio ? 1 - free.off : 0; want.on = !to || fresh ? to : Math.min(to, (want.on || 0) + dt / 0.3); want.sim = to; want.round = fresh ? to : want.round + clamp(to - want.round, -dt / 0.3, dt / 0.3); } // back from a push or a trick his weight comes over to the simulated one in 0.3 s, not in one frame, and so does the round back (round): switched on at once in a deep fold it threw one shoulder down
    if (want.sim) { // the middle of his weight, on the pendulum the physics leans: along the board to the front foot, up from the road, out over the toes
      const a = Math.sin(bio.thetaLat), b = Math.sin(bio.thetaLon), t = lead * zs; want.mid[0] = bio.hCom * (b * c1 + a * s); want.mid[1] = SOLE + sunk + bio.hCom * Math.sqrt(Math.max(0.05, 1 - a * a - b * b)); want.mid[2] = bio.hCom * (a * c1 - b * s) * t;
      const y = (x[PY] + x[CY]) / 2, c = Math.cos(y), n = Math.sin(y); want.swing[0] = want.sim * (bio.swingA * c + bio.swingS * t * n); want.swing[1] = want.sim * (bio.swingS * t * c - bio.swingA * n); // his trunk thrown to one side to save his balance
    } else want.swing[0] = want.swing[1] = 0;
    want.bioPelvis = bio ? bio.arms ? clamp((bio.psiPelvis + bio.hipsAt) * zs * lead - CHEST.hips, -1, 1) : clamp(bio.psiPelvis * zs * lead, -0.5, 0.5) : 0;
    const airT = bio ? clamp((bio.armSpread - 0.55) / 0.45, 0, 1) * clamp((bio.hCom - 0.78) / 0.16, 0, 1) * (1 - k) : 0;
    want.chest = bio && bio.arms ? bio.psiUpper * zs * lead : null;
    want.level = bio ? k * (1 - ease(0.6, 0.85, deep)) * (1 - want.hand) : 0; want.guess = bio ? S.wound : 1; // the simulation knows how far his shoulders are turned (bioWaist); without it the turn is all there is to go by
    want.bioWaist = bio ? clamp((bio.psiUpper - bio.psiPelvis) * zs * lead - 0.36 * airT, -0.8, 0.8) : 0;
    const bend = Math.abs(want.tilt); if (fresh) tilt0 = want.tilt; want.byNose ||= !!bio; want.roll = (p.tilt || 0) * (want.byNose ? 1 : lead) * zs; /* the simulation counts the deck's lean from its nose, slide.js from the way he goes */
    /* knees and waist are two things. A quick move of the thumb is made at the waist first and the legs come after; a slow one is shared. Fast riding folds a rider into the wind, more the lower he already is */
    if (fresh) want.legs = deep; want.legs += (deep - want.legs) * (1 - Math.exp(-dt * S.legs)); const first = clamp((deep - want.legs) * 2.6, -1, 1), wind = ease(6, 17, p.speed || 0) * (0.35 + 0.65 * ease(0.05, 0.4, deep)) * ease(-0.5, 0, low); want.bow = (24 * deep + S.bow * wind * (1 - 0.8 * k) + S.dive * first) * R * (1 - 0.9 * ease(0.08, 0.35, -want.tilt)); // leaning back over the heels a fold at the waist would hang out of the turn
    want.deep = deep; want.slid = k; want.flat = ease(0.3, 0.97, deep) * ahead; want.squat = k * ease(0.3, 0.75, deep); want.lean = ease(0.1, 0.42, bend); want.square = want.sim * (1 - k) * (1 - want.flat * (1 - want.lean)) * (1 - Math.max(want.grab[0], want.grab[1])) + 0.15 * want.sim * k * Math.max(want.grab[0], want.grab[1]); want.tucked = want.sim * (1 - k) * ease(0, 0.6, deep); want.kneeIn = (S.tuckIn[2] + 6 * want.heel) * want.tucked; want.toe += (ease(0.05, 0.4, want.tilt) - want.toe) * Math.min(1, dt * 10);
    /* balance: how much further over the rider is than the push of the wheels holds up. A little is the feet's business; more, and he is falling, into the turn or out of it */
    const calm = 1 - S.calm * ease(7, 20, p.speed || 0), near = Math.max(p.near || 0, next && next.in < 1 ? S.ahead * (1 - next.in / next.time) : 0);
    const over = clamp((p.astray || 0) * zs, -1, 1), rate = Math.abs(want.tilt - tilt0) / Math.max(dt, 1e-3); want.tip += (clamp((want.tilt - tilt0) / Math.max(dt, 1e-3), -4, 4) - want.tip) * (1 - Math.exp(-dt * 10)); tilt0 = want.tilt; const shaken = Math.max(ease(0.05, 0.2, Math.abs(over)), near, seen, ease(1.4, 4, rate), p.light || 0, k, 0.8 * ease(0.3, 0.6, bend));
    want.sure += (1 - shaken - want.sure) * (1 - Math.exp(-dt * (1 - shaken > want.sure ? 1 / S.nerve : 11))); if (fresh) want.sure = 1 - shaken;
    // a carve about to let go is felt first: lower, on bent knees. When it goes, the back leg straightens and shoves the board out, harder the faster the body was already going
    want.ready += (near - want.ready) * f; shoveV += (-want.shove * 130 - shoveV * 17) * dt; want.shove = clamp(want.shove + shoveV * dt, 0, 1);
    /* a hand goes to the road on the inside of a lean only, the front one on the heels and the back one on the toes, never both. When the lean changes side the one that is down comes up quickly, and then the other goes: low in a slide, over far enough in a tuck, or falling that way. A fall is caught faster than a glove is put down */
    // The glove he slides on stays the same one until the slide is over, also when the board goes past square and the other end leads: palm 1 the hand at the nose, 2 at the tail.
    const under = bio && bio.gloveLoad > 5 ? bio.gloveSide * lead : 0; want.other = under && want.palm && under !== want.gloved ? want.other + dt : 0;
    want.rolls = Math.abs(slide) < 0.3 ? want.rolls + dt : 0; if (want.rolls > 0.12 && under !== want.gloved) want.palm = 0; // rolling again he may use the other one. While the board spins under him he may hang over its other side for a moment: that changes no hand
    if (under && (!want.palm || want.other > 0.25)) { want.palm = (under * zs > 0) === (lead > 0) ? 2 : 1; want.gloved = under; want.other = 0; }
    for (let s = 0; s < 2; s++) {
      const in1 = s ? want.tilt : -want.tilt, fall = s ? over : -over, falling = ease(0.09, 0.22, fall) * ease(0.3, 0.6, deep) * ease(0.02, 0.15, in1), slide1 = k * ease(0.79, 0.94, deep) * ease(0.04, 0.16, in1), corner = S.touch * want.flat * (0.35 * ease(0.2, 0.36, in1) * (1 - want.sure) + 0.65 * ease(0.4, 0.52, in1));
      const bioGlove = under && (want.palm === 2) === (s === (lead > 0 ? 1 : 0)) ? clamp(bio.gloveLoad / 65, 0.35, 1) * Math.max(p.round > 2.6 ? 1 : 0, ease(0.25, 0.45, Math.abs(slide)), ease(0.25, 0.45, (p.lean || 0) * bio.gloveSide)) : 0; // rolling again and coming up out of his lean he lets the road go: held on to, it pulls his shoulder down. Not while he rides on backwards out of the slide (round): there he keeps it down through the whole bend
      const down = bio ? bioGlove : Math.max(falling, Math.max(slide1, corner) * (1 - ease(3, 6, spin1)) * (GRABS[p.grab] ? 0 : 1) * (1 - Math.max(want.grab[0], want.grab[1]))) * (1 - ease(0.15, 0.5, want.road[1 - s])), w = 10 + 5 * falling + 10 * (1 - ease(-0.08, 0.02, in1)), n = 4; for (let i = 0; i < n; i++) { roadV[s] += ((down - want.road[s]) * w * w - 2 * w * roadV[s]) * dt / n; want.road[s] = clamp(want.road[s] + roadV[s] * dt / n, 0, 1); } if (s) want.catch = falling; else want.catch0 = falling;
      clear[s] = fresh ? 0 : bio ? Math.max(ease(0.05, 0.4, want.road[s]), clear[s] - dt / LIFT[5]) : Math.max(0, clear[s] - dt / 0.25); if (want.road[s] > 0.05) outer[s] = grip[s][1] < 0 ? -1 : 1; // it comes up with him, not before him; a move that takes the wheels away (ollie, pivot) takes the lift away over 0.25 s, not in one frame
    }
    want.heel += (Math.max(ease(0.03, 0.18 + 0.12 * (1 - k), -want.tilt), ease(0.1, 0.6, want.road[0])) - want.heel) * Math.min(1, dt * 10); // on the heels: over them, or with the glove down behind them. The weight is on both heels then, however low he is
    want.catch = Math.max(want.catch, want.catch0);
    for (let s = 0; s < 2; s++) {
      const gxT = bio && bio.gloveLoad > 5 ? clamp(bio.gloveX, (under * zs > 0) === !!s ? -0.15 : -0.42, 0.42) : S.glove[s * 2];
      const gyT = bio && bio.gloveLoad > 5 ? under * zs * clamp(Math.abs(bio.gloveY), 0.42, 0.72) : S.glove[s * 2 + 1];
      grip[s][0] += (gxT - grip[s][0]) * f; grip[s][1] += (gyT - grip[s][1]) * f;
    }
    /* a grab is something the rider means to do (p.grab, one of GRABS). The hand goes for its place on the board at once, bending down for it as far as the height allows, and takes hold when it gets there. The other arm goes up the other way, for balance */
    for (let s = 0; s < 2; s++) {
      const it = GRABS[p.grab], mine = it?.hand === s, o1 = want.hold[s], a1 = facts.arm[s], near1 = mine && want.grab[s] > 0.3 ? 1 - ease(0.15, 0.42, hyp(a1[0] - o1[0], a1[1] - o1[1], a1[2] - o1[2])) : 0, go = mine ? (0.48 + 0.52 * Math.max(near1, ease(0.35, 0.65, deep))) * (1 - want.road[s]) : 0; grabV[s] += ((go - want.grab[s]) * 150 - 24 * grabV[s]) * dt; want.grab[s] = clamp(want.grab[s] + grabV[s] * dt, 0, 1);
      if (mine) { const g = want.grab[s] < 0.05 ? 1 : f, o = want.hold[s], to = graspOf(p, it, !!bio); for (let i = 0; i < 3; i++) o[i] += (to[i] - o[i]) * g; want.rail[s] += ((it.at[2] < 0 ? 1 : 0) - want.rail[s]) * g; } // from one grab straight to another the hand slides along
    }
    want.tail += ((p.grab === 13 ? want.grab[1] : 0) - want.tail) * f; // sitting back over the tail to reach it: the weight goes with him, and the other hand stays up
    want.hand = Math.max(want.road[0], want.road[1]);
    if (bio) {
      // Direct biomechanical hip height above street from sim2's vertical COM (hCom 0.44..0.98 -> hip 0.42..0.96)
      want.hip = clamp(DECK + bio.hCom * 0.96 - load * 0.5, 0.38, 0.98) + sunk;
      if (free.hip != null) want.hip += (free.hip - want.hip) * free.off;
    } else {
      const top = S.ride + 0.02 * k + (S.stand - S.ride) * Math.max(0, -low), fold = 1 - (1 - want.legs) ** 1.3, hip = top + (S.down + S.folded * (1 - k) * (1 - want.lean) - top) * fold - S.sinkIn * want.lean * want.flat * (1 - 0.8 * want.toe) - 0.07 * want.ready * (1 - deep); want.hip = clamp(hip + (S.crouch + 0.03 * want.heel + want.toe * (0.13 - 0.07 * k) - hip) * want.hand * ease(0.5, 1, deep) + 0.06 * want.shove + 0.05 * (p.light || 0) + 0.07 * want.tail - load, 0.36, 0.98); if (free.hip != null) want.hip += (free.hip - want.hip) * free.off;
    }
    { const l = clamp(want.hip - FOOT + 0.02, 0.2, BONE.thigh + BONE.shin - 0.005), c = (l * l - BONE.thigh * BONE.thigh - BONE.shin * BONE.shin) / (2 * BONE.thigh * BONE.shin); want.knee = hyp(Math.acos(clamp(c, -1, 1)), S.knee * R * 0.5) + 10 * R * want.ready; want.sit = 0.8 * Math.sin(want.tilt) * (want.hip - FOOT); if (bio) want.sit = clamp(want.sit + clamp(-(bio.yOut || 0) * lead * zs * 0.65, -0.22, 0.22), -0.58, 0.58); } // how bent legs of that length are, and how far over (plus lateral Coleman/check push-out!) that puts the hips
    want.busy = Math.max(ease(0.08, 0.5, bend) * ease(1, 7, p.speed), 0.7 * (p.light || 0), 0.5 * ease(3, 8, spin1), ease(0.06, 0.25, Math.abs(over)));
    { // how the feet would like to stand; the search has the last word. The front one hardly moves. The back one works the rail: round toward the nose and up on its toes when the rider is low or on his toes, flat and across the board on the heels and in a slide on them. In a fast spin both are nearly square
      const spin = ease(2.5, 6, spin1), g = fresh ? 1 : 1 - Math.exp(-dt * 9), T = want.flat * want.lean, heel = ease(0.08, 0.42, -want.tilt), sim = want.sim, bent = ease(0, 0.75, deep) * (1 - k) * (1 - (0.8 + (S.tuckIn[1] - 0.8) * sim) * heel), round = Math.max(bent * (S.back - S.tuckBack - (S.tuckIn[0] - S.tuckBack) * sim), want.toe * (S.back - S.toeBack)) + 6 * bent * want.toe, to = [S.front + T * (4 - 12 * want.toe), S.back - round - 4 * want.open];
      for (let i = 0; i < 2; i++) { const w = free.feet[i][5], y = to[i] * R + (80 - to[i]) * R * spin; feet[i] += (y + (free.feet[i][3] - y) * w - feet[i]) * (g + (1 - g) * 0.2 * w); }
    }
    { const g = 1 - Math.exp(-dt * 25); want.turn += (clamp((p.turn || 0) * calm * lead * zs, -1, 1) - want.turn) * g; } // + turns the chest toward the tail, - opens it to the nose
    want.open += (want.toe * (bio ? 0.2 : 1) * ease(0.5, 1, wide) * ease(0.05, 0.3, -want.turn) - want.open) * (1 - Math.exp(-dt * 7)); // on the toes a rider ends up scrunched over the board; to hold it there, or to stop it going round, the chest has to come open to the road
    /* the kick that breaks the last of the grip: the hips throw themselves into the turn and up off the board, and the legs push it out from under them */
    { const k = p.pop || 0, going = clamp(hyp(v[HX], v[HU], v[HT]) / 0.9, 0, 1), hit = (k - want.pop) * S.kick * calm * (0.75 + 0.6 * going); want.pop = k; if (hit > 0.01 && !fresh) { const way = Math.sign(want.tilt || 1); shoveV += 34 * hit; v[HU] += 1.9 * hit; v[HT] += 1.7 * hit * way; v[PY] += 3 * hit * way; v[CY] += 6 * hit * way; v[BF] -= 2.2 * hit; v[LB] += way > 0 ? 0.9 * hit : 0; } }
    if (!fresh) { const d = clamp((p.slideV || 0) * dt, -0.2, 0.2) * lead * zs; x[CY] -= d * 0.5; x[PY] -= d * 0.15; x[AF + 2] += d * 0.12; x[AB + 2] -= d * 0.12; } // the upper body has a turn of its own: the board spins under it, and the arms trail
    const tz = -Math.sin(slide) * zs * (bio ? lead : 1), tx = Math.cos(slide) * (bio ? 1 : lead); want.look = Math.atan2(tz, Math.max(0.05, tx)); // the road, from the front of the board toward the toes
    { /* loose arms: hanging when nothing is happening, out when there is something to balance, and never a pair. How far out is how much there is to balance: the speed, the lean, how hard the board is being held.
         The inside one of a lean drops toward the road and the outside one comes up; a rider who is falling throws both the other way. The front one goes nearly straight and points down the road, the back one stays
         bent and trails: it swings forward as the shoulders start a slide and is pulled back and away to stop it */
      const wild = 0.72 + 0.56 * S.loose, risk = ease(0.4, 1, p.risk || 0), hold1 = Math.max(risk, ease(1, 4, spin1), ease(0.06, 0.25, Math.abs(over))), rudder = want.road[0] * k; // the glove down on the heels: the back arm steers the slide. Close in is the easy place, far out turns him less and costs more, so only when it is needed
      const need = bio ? clamp(bio.armSpread * 1.15, 0.05, 1.15) : want.busy * (0.45 + 0.35 * ease(5, 14, p.speed || 0) + 0.2 * risk) * (1 - rudder) + (0.2 + 0.7 * hold1) * rudder;
      /* wind against balance: the cheapest place for the arms if being out costs drag and being in costs balance */
      { const drag = S.slip * ((p.speed || 0) / 12) ** 2 * (0.1 + 0.9 * ease(0.02, 0.35, deep)), to = bio ? clamp(1 - bio.armSpread * 1.15, 0, 1) * ease(0.2, 0.75, deep) : drag / (drag + 1.6 * need + 0.6 * near + 0.12); want.slim += (to - want.slim) * (fresh ? 1 : 1 - Math.exp(-dt * 12)); }
      want.tall += (k * (1 - ease(0.3, 0.7, deep)) * ease(2, 6, p.speed || 0) - want.tall) * f; const wide1 = Math.min(1.1, need * wild) * (1 - 0.5 * want.slim), t = want.turn, easy = (30 - 22 * want.busy - 44 * want.slim) * R, point = clamp(want.look - x[CY] + 90 * R, -20 * R, 95 * R), tall = want.tall, pole = want.pole = Math.max(want.grab[0], want.grab[1], tall), save = -clamp(over * 2.2 * (1 + S.pole[2] * pole) + want.tip * 0.16 * S.pole[2] * pole, -0.7 - 0.3 * pole, 0.7 + 0.3 * pole) * wild, line = Math.sin(want.tilt) * (facts.ot || 0) * 60 * wild;
      const el = (S.arms * (1 - 0.6 * want.slim) + (S.wings - S.arms) * wide1 * (1 - 0.45 * want.hand)) * R, sat = tall * ease(0.1, 0.5, -want.tilt), up = (e, g, high) => { const h = e + (Math.max(e, high * R) - e) * tall; return h + (S.pole[0] * R - h) * ease(0.2, 1, g); }, back = (f) => f + (Math.max(f, -25 * R) - f) * pole, bent = S.elbow * (1 - 0.45 * want.slim) * (1 - 0.35 * pole) * R; // an arm held out wide goes back only so far. Sitting back over the heels (sat), arms brought forward hold the hips up: the front one low, ahead, the back one higher and bent, not a pair
      handAt(want.arm[0], up(Math.max(0.2, el - clamp(line, -14, 26) * R), want.grab[1], 80 - 14 * sat), back(easy + (point - easy) * S.reach * k + save) + 24 * R * sat, bent * (0.85 - 0.6 * wide1)); handAt(want.arm[1], up(Math.max(0.2, el * (1 - 0.12 * k) + clamp(line, -26, 14) * R - (t < 0 ? 22 * R * -t * k : 0)), want.grab[0], 80 + 8 * sat), 30 * R * sat + back(easy - 14 * R * k * (1 - clamp(-2 * t, 0, 1)) - 30 * R * rudder + (t < 0 ? S.throw * -t : -(S.pull + (bio ? S.cock : 0)) * Math.sqrt(t)) * k * R + save), bent * (1.15 - 0.3 * wide1 + 0.12 * sat));
      // Full T-pose airbrake: when upright & spreading arms wide in sim2, extend both arms horizontally (86 deg) to match aerodynamic silhouette!
      if (airT > 0.01) {
        const tPose = handAt([], 86 * R, 0, 10 * R);
        for (let s = 0; s < 2; s++) for (let i = 0; i < 3; i++) want.arm[s][i] += (tPose[i] - want.arm[s][i]) * airT;
      }
      want.real = bio && bio.arms ? want.sim : 0; if (want.real) for (let s = 0; s < 2; s++) { const q = bio.arms, to = handAt(want.joint[s], q[s * 3], q[s * 3 + 1], q[s * 3 + 2]); for (let i = 0; i < 3; i++) want.arm[s][i] = to[i]; } // his arms have joints of their own in the simulation
      if (flight.w > 0.001) for (let s = 0; s < 2; s++) { // in the air, and until he has settled after it (flight)
        const F = flight, m = s ? -1 : 1, air = S.air[s] * R, to = handAt(swung, clamp(air + F.lift + m * F.rock, 0.3, 1.9), clamp(0.15 + F.tip + m * F.twist + save, -1, 1.35), S.air[2] * (s ? 1.2 : 0.85) * (1 - 0.35 * Math.abs(F.lift)));
        for (let i = 0; i < 3; i++) want.arm[s][i] += (to[i] - want.arm[s][i]) * F.w * (1 - want.grab[s]); }
      if (p.free?.arms) for (let s = 0; s < 2; s++) for (let i = 0; i < 3; i++) want.arm[s][i] += (p.free.arms[s][i] - want.arm[s][i]) * p.free.off; // on foot they swing against the legs, and one has the board (onfoot.js)
      else if (counter.w > 0.001) { // a foot is off the board: the arms swing as far as it takes to stop the leg turning him (counter), ahead of time by what they lag behind; bent and close for a small swing, reaching for a big one, and hanging down under a chest that is tipped forward
        for (let s = 0; s < 2; s++) { const c = clamp((s ? -1 : 1) * (counter.arm + counter.rate * S.lag), -1.15, 1.15), a = c + 0.85 * counter.fold, long = ease(0.5, 1.1, Math.abs(c)), to = handAt(swung, Math.abs(a) + 0.25, Math.atan2(Math.sin(a), 0.3 + 0.25 * long), (0.9 - 0.65 * long) * (c > 0 ? 1 : 0.7)); for (let i = 0; i < 3; i++) want.arm[s][i] += (to[i] - want.arm[s][i]) * counter.w; }
      }
    }
    const still = fresh; if (fresh) { begin(); search(30); x.set(goal); v.fill(0); fresh = false; } else { search(S.tries || 2); if (stuck > 0) stuck--; else if (total(res) > S.lost) { const c = total(res); keep.set(goal); begin(); if (want.level > 0.3) goal[CY] = (goal[PY] = 0.6 + 0.8 * want.bioWaist) + want.bioWaist; search(12); if (total(res) > c * (want.level > 0.3 ? 0.98 : 0.9)) goal.set(keep); stuck = 12; facts.again = (facts.again || 0) + 1; } } // in a corner of its own making: look again, wound up as he should be in a check, else from standing easy
    if (bio) hurry += (HURRY * ease(0, 0.06, late) - hurry) * (still ? 1 : 1 - Math.exp(-dt * 20)); else hurry = 0; // a hand that can't reach yet what it holds on to: his back and hips get there quicker
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps, quick = (i) => RATE[i] * S.quick * (i < AF ? 1 + hurry : 1 + 0.8 * want.catch + 0.35 * want.slim * want.flat + 0.5 * want.pole + 1.2 * flight.w), joined = bio && bio.arms && want.sim > 0.5; /* the simulation has his joints: hips, back, arms, knees and neck are one body that muscles move (skeleton.js) */ if (joined && !bones) bones = createSkeleton(build, j, neck);
    for (let n = 0; n < steps; n++) for (let i = 0; i < N; i++) { if (joined && bones.q.includes(i)) continue; const w = quick(i); v[i] += ((goal[i] - x[i]) * w * w - 2 * 0.85 * w * v[i]) * h; x[i] += v[i] * h; }
    for (let s = 0; s < 2; s++) { ownArms[s] = want.real * ease(0, 1, want.on) * (1 - flight.w) * (1 - want.road[s]) * (1 - ease(0, 0.5, want.grab[s])) * (1 - want.flat); for (let n = 0; n < 3; n++) feltArms[s * 3 + n] = want.joint[s][n]; }
    const lean = bio && bio.knees; if (joined && lean) for (let s = 0; s < 2; s++) goal[KF + s] += KNEELEAN * lean[(s === 0) === (lead > 0) ? 0 : 1] * zs; // where the physics has his knees
    if (joined) { const a = bio.pushLat || 0, b = bio.pushLon || 0; felt[0] = b * c1 + a * s; felt[1] = bio.pushUp || 9.81; felt[2] = (a * c1 - b * s) * lead * zs; bones.step(x, v, goal, quick, dt, { push: felt, arms: feltArms, own: ownArms, skill: bio.skill ?? 0.55, strength: bio.strength || 1, damp: bio.damp || 1, tense: bio.tense || undefined, still }); } else if (bones) bones.forget();
    if (joined && lean) for (let s = 0; s < 2; s++) goal[KF + s] -= KNEELEAN * lean[(s === 0) === (lead > 0) ? 0 : 1] * zs;
    // sim2 only: after the springs, lower the hips until the legs reach the feet without over-stretching the knees
    if (want.real) for (let s = 0; s < 2; s++) { const i = s ? AB : AF, w = ownArms[s]; for (let n = 0; n < 3; n++) { const was = x[i + n]; x[i + n] += (want.joint[s][n] - was) * w; if (w > 0.5 && dt > 0) v[i + n] = 0; } } // drawn where they are, not on springs of the drawing
    /* a hand that holds the road or the board can ask for more than his weight allows, where the physics has it. The posture found is then the best of both (goal), and he goes there: a few cm lower, not back up with an arm that is too short */
    if (bio) { const f = still ? 1 : 1 - Math.exp(-dt * 14), held = Math.max(want.road[0], want.road[1], want.grab[0], want.grab[1]); if (held > 0.01) judge(goal, res1); for (let i = 0; i < 3; i++) stoop[i] += ((held > 0.01 ? com[i] - want.mid[i] : 0) - stoop[i]) * f; }
    judge(x, res1);
    if (want.sim > 0) for (let n = 0, w = ease(0, 1, want.on), c0 = com[0], c1 = com[1], c2 = com[2]; n < 3; n++) { let e = 0; for (let i = 0; i < 3; i++) { const from = i === 0 ? c0 : i === 1 ? c1 : c2, d = from + (want.mid[i] + stoop[i] - from) * w - com[i]; e = Math.max(e, Math.abs(d)); x[HX + i] += d * 1.25; } if (e < 0.002) break; judge(x, res1); } // what the springs left over: his hips carry his weight to exactly where the physics has it, or as near as the hand lets him (stoop)
    if (bio && facts.short > 0.002) {
      for (let fix = 0; fix < 3 && facts.short > 0.002; fix++) {
        const drop = Math.min(0.08, facts.short * 0.65);
        x[HU] = Math.max(0.36, x[HU] - drop);
        x[HT] *= 1 - Math.min(0.12, drop * 0.8);
        if (v[HU] > 0) v[HU] *= 0.3;
        judge(x, res1);
      }
    }
    if (joined) { const h = p.yaw ?? p.h ?? 0, d = headed === null ? 0 : Math.atan2(Math.sin(h - headed), Math.cos(h - headed)); bones.look(x, d * lead * zs, dt, still || Math.abs(d) > 1); headed = h; judge(x, res1); } else headed = null; // last: his head
    late = Math.max(facts.far[0], facts.far[1]); feelLegs(p, dt, still); feelAir(p, dt, still); if (free.off > 0) for (let s = 0; s < 2; s++) if (facts.real[s][3] > 0) for (let n = 0; n < 3; n++) { const i = (s ? AB : AF) + n; x[i] = goal[i] = facts.real[s][n]; v[i] = 0; } // a hand let go of the road starts from where it was
    facts.off = want.sim > 0.5 ? hyp(com[0] - want.mid[0], com[1] - want.mid[1], com[2] - want.mid[2]) : 0; facts.com = [...com]; facts.tilt = want.tilt; facts.cost = total(res1);
    // back to the board's own frame: N is the limb at the nose, whichever leads
    const o = mem.j, put = (to, from) => { o[to * 3] = j[from * 3] * lead; o[to * 3 + 1] = j[from * 3 + 1]; o[to * 3 + 2] = j[from * 3 + 2] * zs; };
    put(J.HIPS, J.HIPS); put(J.CHEST, J.CHEST); put(J.HEAD, J.HEAD); for (const a of [J.HIPN, J.SHN, J.KNEEN, J.ANKN, J.TOEN, J.ELBN, J.HANDN]) { put(a, lead > 0 ? a : a + 1); put(a + 1, lead > 0 ? a + 1 : a); }
    mem.bow = want.sim > 0 ? arch(o, st, lead) : null;
    tameWaist(o); if (bio || glide.w > 0) graze(o, p, lead, dt, still, bio); /* off the board too, until the arm is back: else it would come back from there at once later */ for (let i = 0; i < 12; i++) raw[i] = o[ARM[i]];
    tameArms(o, st); { const f = still ? 1 : 1 - Math.exp(-dt * 14); for (let i = 0; i < 12; i++) { eased[i] += (o[ARM[i]] - raw[i] - eased[i]) * f; o[ARM[i]] = raw[i] + eased[i]; } } // a shoulder at its limit lets go gradually, not from one frame to the next
    if (bio) { liftArms(o, lead, still, dt); clearLegs(o, lead, still, dt); clearBoard(o, p, still, dt); keepArms(o, lead); } else { aside.fill(0); asideV.fill(0); lifted.fill(0); liftedV.fill(0); boardOut.fill(0); boardV.fill(0); } // before swingJoints, so that an elbow pushed over to the other side swings there and doesn't jump
    if (bio) swingJoints(o, still, dt); else { jointWay.fill(0); armSeen = false; }
    if (bio) keepArms(o, lead);
    if (shift) for (let i = 0; i < o.length; i += 3) o[i] += shift * lead;
    const face = clamp(want.look - x[CY], -1.35, 1.35) + x[CY]; mem.face = Math.atan2(Math.sin(face) * zs, Math.cos(face) * lead); if (glide.w > 0.01) { const d = Math.atan2(glide.n[1], glide.n[0]) - mem.face; mem.face += clamp(Math.atan2(Math.sin(d), Math.cos(d)) * GLIDE.glance, -0.7, 0.7) * ease(0, 1, glide.w) * ease(0, 0.7, Math.sin(glide.t * 1.1)); } // now and then he looks at it
    mem.top = joined ? bones.upright(o, p.yaw ?? p.h ?? 0, mem.face, dt, still, top) : null; // which way up his head is; without joints it goes by his neck
  }
  body.facts = facts; body.counter = counter; body.flight = flight; body.glide = glide; body.hold = hold; body.seen = () => seen; body.want = want; body.at = x; body.style = S; body.goal = goal; body.joints = j; body.res = res1; body.from = (list, steps = 40) => { goal.set(list); search(steps); return total(res); }; return body;
}
