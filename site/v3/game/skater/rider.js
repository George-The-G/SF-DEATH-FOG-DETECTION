/* Everything the new skater does that is not carving or sliding. Pushing, the ollie and its flips, manuals, falling and getting up. No DOM, deterministic.

   Wraps slide.js, which goes on doing the riding. What is added is what slide.js has no room for: a foot that leaves the board, a board that leaves the feet, and a body that leaves both.
     push    the back foot lands on the road and stays where it landed while the board rolls on, so the shove lasts as long as the leg can reach: long from a standstill, short at speed. That, and
             a leg being weaker the faster it has to go, is what limits pushing. No top speed is written down
             Once he rolls, and most of all from one kick to the next, the leg first swings forward past where it lands and comes down already moving back with the road (SWING). That adds a little
             The front foot can push too (mongo): he stands on the back one, and the other goes down on the heel side, as far behind the foot he stands on as in any push
     pop     the legs throw the body up: the deeper the crouch, the longer they push and the higher it goes. The tail hits the road, the nose comes up, the front foot levels it
     flip    a flick lets the board go. It turns freely at the speed it was given; the feet wait above it and stop it when it is the right way up. Too little height and it is not round in time
     manual  a weight balanced over the back wheels
     pivot   slow, leaning hard with the weight back: the nose comes up and the board swings round on its back wheels, tighter than its trucks could ever turn it. Half a turn at most, then the nose is
             put down. How quickly is what legs and shoulders can do, and the grip of two wheels
     launch  on the game's streets (street.js) a road that drops away faster than he can fall leaves him in the air, with the board held under his feet
     meet    houses turn him along the wall, cars push him; hit hard he comes off, and what he does then is a fall like any other
     fall    no ragdoll: the body goes on and does what it can. Slow enough it steps off and runs it out; faster it goes down on its knee pads and gloves, or sits down into the hill
   walk    off the board and back on it, no faster than he can run: he walks, runs, and turns where he stands, with the board in his hand
   What it is called is read from what the board and the body did, not from what was asked.
   show() adds for the drawing: free (where the feet, the weight and the hands are, for pose.js) and deckAt (where the board is, for render/entities.js). */
import { PI, TAU, sin, cos, atan, atan2, clamp, wrap } from '../core/dmath.js';
import { persistence, nearestCar, KNEES } from '../sim/body.js';
import { pickFlip, TRICKS, grabOf, canGrab, onHeels as heelside } from '../sim/tricks.js';
import { STATE, BTN } from '../core/const.js';
import { createSlider, BOARD } from './slide.js';
import { CAUGHT } from './groove.js';

const FLIPS = TRICKS.slice(0, 6).map((k) => (k ? [k.rollTurns, k.yawTurns, k.pitchTurns] : [0, 0, 0]));
const G = 9.81, DT = 1 / 60, DECK = 0.115, FEET = 0.26, SIZE = 1.0625; // SIZE: the figure is drawn this much larger than life (SKATER_SCALE), and a foot on the road must stay where it is drawn
/** Numbers other files compare with; a new move takes a new one. */
export const MOVE = { RIDE: 0, POP: 1, AIR: 2, MANUAL: 3, FALL: 4, UP: 5, WALK: 6, PIVOT: 7 };
export const FOOT = { ON: 0, REACH: 1, DOWN: 2, BEHIND: 3, BACK: 4, REST: 5, SWAP: 6 };
/** With GRAB on the ground: which foot pushes. Neither, and it is the one behind. The front one is pushing mongo. */
const LOW = 96; // how far forward the thumb counts at least while a hand is on the board: low enough to reach it
export const LEFT = BTN.BOOST, RIGHT = BTN.SLIDE;
/** Held together they mean: off the board, or back on it. No thumb, key or pad sends both for anything else. */
export const AFOOT = BTN.HOLD | BTN.HORN;
export const RIDER = {
  leg: [5, 13], tired: 9, reach: [0.3, 0.52], long: 0.55, land: 0.2, wide: 0.2, // m/s2 a soft and a hard shove give; m/s at which a leg can no longer push; m behind the middle of the board the foot leaves the road, soft and hard; most s it stays; where it lands, ahead and to the side
  swing: 0.15, behind: [0.1, 0.34], drawn: [0.4, 0.74], beat: 0.12, home: 0.24, calm: 0.34,        // s to bring the foot down, to follow through soft and hard; how hard a push starts to be drawn out and is all the way, one long line from the head to the foot behind, over the standing leg (warrior three), and s that is held; s to put the foot back on the board, and after such a push, which is not hurried
  stand: [FEET - 0.05, 0.07 - FEET], swap: 0.26, cross: 0.32, // where the foot he stands on is, pushing with the back foot and with the front one; s to change feet from standing still, and to bring the front one home
  legs: [30, 40], dip: 0.1, sink: 5, top: 3.7, strike: 13, nose: [0.42, 0.68], // m/s2 the legs throw the body up with, flicked softly and hard; m he sinks first if he stands, and how fast (m/s); most m/s; rad/s the tail strike turns the board, and how far (rad)
  tuck: 0.27, clear: 0.2, most: 0.4,                   // m the feet come up under the body in an ollie; how far above a turning board they wait; as far as knees go
  spin: [9, 27], catch: 0.42, settle: 0.14,            // rad/s a flick can turn the board at; rad before flat at which the feet can stop it; s kept for landing
  square: 0.1, turn: 9, crooked: 0.95, primo: 0.6,                  // s before landing by which a turn has to be round; rad/s the body can turn in the air; rad off the way it goes that can still be ridden out, and rad off flat that can still be stood on
  walk: 1.5, jog: 5.2, backwards: 0.9, halfway: 0.55, still: 0.15, go: 8, stop: 9, turnOn: [5, 4], turnIn: 12, plant: 16, bend: 0.32, climb: 1.6, off: 0.3, hop: 0.35, own: 0.7, // on foot: m/s walking, running, backwards; the share of the thumb's way where a walk becomes a run, and where nothing happens yet; m/s2 speeding up and slowing down; rad/s he turns standing and running, and how soon (1/s); m/s2 his feet hold him in a turn, so he slows for a sharp one by himself; rad he leans into it at most; how much a climb slows him; s to step off, to step on, and until he has forgotten which way round he rode
  runs: 6.5, run: 4.2, knees: 4, seat: 4.6, up: 0.95, on: 0.35, // m/s he can still run at; m/s2 lost running, on knee pads, sitting; s to get up, and to step back on
  lost: 2.1, lostFor: 8,                              // risk (see slide.js) at which he is past saving, and for how many ticks
  wide0: 0.35, slow: 1.2, wall: 5, car: 4, drop: 9.5, safe: 150,   // m he takes up; m/s into a wall, from a car and on to the road that take him off the board; ticks in which cars pass through him after he got up
  kerb: [0.03, 0.9, 0.15, 0.9],         // up a kerb (m in a tick): m/s it costs straight into it, and of the speed; the most it pushes his knees in (m/s)
  steps: [1, 0.4],                      // rolling over the noses of a stairway: m/s2 lost, and of the speed (1/s)
  rough: 1.6, press: [-8.8, 15], give: 0.5, follow: 1.3, // m/s2 lost off the road; the least and the most a bend in the road can add to his weight (m/s2), and how much of it the knees take up; how firmly he lines up with the street when the thumb asks for nothing (1/s)
  pivot: 2.7, ask: [0.7, 0.45], back: [-0.35, -0.15], whip: 4.4, holds: 7, lift: 0.3, rest: 12, // m/s below which he can pivot (faster, the trucks turn as tight as two wheels can hold); thumb to the side, and back, that begins one and that keeps it going; rad/s the board can be swung at, and m/s2 two wheels hold him to the side with; rad the nose comes up; ticks it stays down after half a turn
  axle: 0.27, tip: 0.3,                                // m from the middle to the back wheels; rad the board is tipped in a manual when it is in balance
};
/** The leg swung forward before it comes down. None from a standstill: there is nothing to swing out of yet. [ASSUMED, by eye and by what a foot takes, see LEG.stamp in ride2.js] */
export const SWING = {
  from: [0.8, 3], first: 0.35, again: 1.8, // m/s at which it begins and is whole; how much of it a first kick has; s after a kick in which the next one still counts as following it
  ahead: 0.3, up: 0.13, soft: 0.45,        // m the foot goes further forward than it lands, and above the deck; the share of that in the softest kick
  time: [0.07, 0.17], down: [0.1, 0.14], quick: [0.6, 0.4], // s it takes longer when kicks follow quickly and when they don't; s of it on the way back and down; share of the way forward that is left when quick, and s from foot up to the next kick in which it is calm again
  back: 1, falls: 1.3, fades: 0.12,        // m/s the foot comes back quicker than the road, and how fast it meets it; s in which what the swing adds is used up
  plain: 0.2,                              // on slide.js, which knows no leg: how much harder the shove is at first
};
const mix = (a, b, k) => a + (b - a) * k, soft = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

const fresh = () => ({
  move: 0, t: 0, btn: 0, held: 0, snap: 0, grab: 0, grabT: 0, way: 0,
  foot: 0, ft: 0, kf: 0, next: 0, fx: -FEET, fu: 0, fz: 0, x0: 0, u0: 0, z0: 0, off: 0, tilt: 0, mongo: 0, nextM: 0, wind: 0, again: 0, // the foot that pushes: what it is doing, for how long, how hard; where it is (from the middle of the board, forward, up from the deck, toward the toes) and where that stroke of it began; how much it swings forward first (0..1), and s in which another kick follows on from the last
  A: 0, vA: 0, b: 0, vb: 0, th: 0, w: 0, ground: 0,     // height of the body above riding, height of the board above the road, m; nose up, rad
  roll: 0, wr: 0, yaw: 0, wy: 0, flipP: 0, wp: 0, ask: 0, free: false, caught: false, fly: 0, spun: 0, spinV: 0, tk: 0, want: 0, goR: 0, goY: 0, goP: 0,
  bal: 0, balV: 0, pivot: 0, down1: 0, restP: 0, asked: 0, how: 0, down: 0, lost: 0, stride: 0, bx: 0, bz: 0, bh: 0, bv: 0, side: 1, why: 0, v0: 0, get: 0, stood: 0,
  feet: false, pace: 0, tw: 0, mount: 0, rest: 0, // on foot: whether the button is down; m/s ahead, minus backwards; how fast he turns (rad/s); s since he began to step on, 0 when he has not; 1 when he stood with a foot on the road before
  vy: 0, gvy: 0, hop: 0, lift: 0, pitch: 0, bank: 0, popped: true, slid: false, safe: 0, carT: 0, did: 0, half: 0, // on streets: how fast he and the road under him go up (m/s), how far he is off it before that counts as air, how hard the road pushes up; the drawn tilt; whether he jumped or was thrown, and still sliding; ticks cars leave him alone; the last landing: which flip (its id, -1 for one without a name) and how many half turns
});
const WHY = ['', 'lost his balance', 'landed on the edge of the board', 'landed too far round', 'the wheels bit', 'hit a wall', 'hit by a car', 'came down too hard'];

/** make: what he rides on, slide.js or anything in its shape (ride2.js). */
export function createRider(course, opt0 = {}, make = createSlider) {
  const sl = make(course, opt0), s = sl.s, m = fresh(), keep = persistence(m, Object.keys(m)), opt = sl.opt, input1 = { steer: 0, thr: 0, btn: 0 }; opt.weigh = 1; opt.body = 1; opt.press = 1; opt.falls = 1; opt.stance = 1; // stance: 1 goofy, -1 regular, for which way a fall goes
  let split = 0, note = () => {}; // note(what, a, b): what happened to him, for player.js: 'jump' (m/s up from the road, 1 thrown by a crest), 'land' (m/s, 1 clean), 'fall' (which of WHY), 'wall' (m/s), 'car' (m/s, id), 'back' on the street
  const place = (x, z, h, v) => { sl.place(x, z, h, v); if (opt.fallen) opt.fallen.stop(); Object.assign(m, fresh()); if (course.street) { course.tell(undefined, 0); s.y = course.y(x, z); course.tell(s.y, 0); m.gvy = m.vy = rising0(); m.pitch = atan(uphill()); m.safe = v > 0 ? 0 : RIDER.safe; } };
  /** How steeply the road goes up the way he goes, and how fast that takes him up. */
  const uphill = () => (course.street ? course.slope(s.x, s) : course.slope ? course.slope(s.x, s) * (course.at ? 1 : cos(s.h)) : 0), rising0 = () => uphill() * s.speed;
  const free = { off: 0, down: 0, hold: 1, at: [0, 0], trunk: 0, hip: null, feet: [[FEET, 0, 0, 0, 0, 0], [-FEET, 0, 0, 0, 0, 0]], hands: [[0, 0, 0], [0, 0, 0]] }, deckAt = new Float32Array(7);

  // @sec: pushing
  const stage = (n) => { m.foot = n; m.ft = 0; m.x0 = m.fx; m.u0 = m.fu; m.z0 = m.fz; };
  const home = () => { stage(FOOT.ON); m.mongo = 0; m.fx = -FEET; m.fu = m.fz = m.tilt = m.next = m.wind = m.again = 0; };
  /** Does this button ask for the front foot? The left one is in front of a goofy rider only when he rolls backwards. */
  const front = (btn) => (btn & (LEFT | RIGHT) ? ((btn & LEFT ? 1 : 0) === ((opt.stance > 0) !== s.fakie ? 1 : 0) ? 0 : 1) : 0);
  /** The foot sets off for the road. */
  const reach = () => { m.wind = soft((s.speed - SWING.from[0]) / (SWING.from[1] - SWING.from[0])) * (m.again > 0 ? 1 : SWING.first); stage(FOOT.REACH); };
  /** 0..1: how calm the rhythm is, by how long the foot had been up when this kick began. */
  const calm = () => soft((SWING.again - m.again - m.ft) / SWING.quick[1]);
  /** How much of a swing there is in this kick: the thumb may still be making it harder. */
  const swung = () => m.wind * mix(SWING.soft, 1, m.kf);
  /** From a, standing still, to b, arriving with speed v after n s. k 0..1. Never turning round on the way. */
  const whip = (a, b, v, n, k) => { const d = b - a, e = d < 0 ? clamp(v * n, 3 * d, 0) : clamp(v * n, 0, 3 * d); return a + d * k * k * (3 - 2 * k) + e * k * k * (k - 1); };
  const lift = (hard, mongo) => { m.kf = hard; if (m.foot === FOOT.REST && mongo) { stage(FOOT.SWAP); return; } if (m.foot === FOOT.ON) { m.mongo = mongo; m.fx = mongo ? FEET : -FEET; } reach(); };
  /** 0..1: how much of a big push this is. */
  const homeT = () => (m.mongo ? RIDER.cross : mix(RIDER.home, m.next ? RIDER.home : RIDER.calm, drawnOut()));
  const drawnOut = () => soft((m.kf - RIDER.drawn[0]) / (RIDER.drawn[1] - RIDER.drawn[0]));
  function push(asked, hard, held, mongo, hurry = false) { // hurry: the thumb wants something else already
    const R = RIDER, dt = DT, v = s.speed, same = mongo === m.mongo || m.foot === FOOT.ON || m.foot === FOOT.REST;
    m.again = Math.max(0, m.again - dt);
    if (asked) { if (same && (m.foot === FOOT.ON || (m.foot >= FOOT.BEHIND && m.foot !== FOOT.SWAP))) { if (v < (opt.top || 7.6)) lift(hard, mongo); } else { m.next = hard; m.nextM = mongo; } } // the other foot has to wait until this one is home
    if (held && m.foot !== FOOT.ON && (m.foot < FOOT.BEHIND || m.foot === FOOT.SWAP) && !m.next) m.kf = Math.max(m.kf, hard); else if (held && m.next && mongo === m.nextM) m.next = Math.max(m.next, hard); // the swipe is still going
    if (m.foot === FOOT.ON) { m.off = Math.max(0, m.off - dt * 6); if (v < 0.25) { m.mongo = 0; m.fx = -FEET; stage(FOOT.REST); } else return; }
    m.ft += dt * (hurry && m.foot === FOOT.REACH ? 1 + mix(SWING.time[0], SWING.time[1], calm()) * m.wind / R.swing : 1); /* something else is asked for: the swing takes no longer than a plain step */ m.off = Math.min(1, m.off + dt * 9); const f = m.kf, T = m.ft, g = m.mongo, z = g ? -1 : 1, at = g ? R.stand[1] - R.stand[0] : 0; // z: the side of the board that foot is on; at: how much further back everything is
    if (m.foot === FOOT.REACH) { // forward past the board and down, already going back as fast as the road by the time it lands
      const easy = calm(), n = R.swing + mix(SWING.time[0], SWING.time[1], easy) * m.wind, k = clamp(T / n, 0, 1), q = soft(k); m.fx = mix(m.x0, R.land + at, q) + 0.05 * sin(PI * k); m.fz = mix(m.z0, R.wide * z, g ? soft(k * 1.6) : q); m.fu = mix(m.u0, -DECK, k * k) + (g ? 0.08 : 0.05) * sin(PI * k); m.tilt *= 1 - dt / Math.max(dt, 0.8 * n - T + dt); // not at once: a foot that lay back out behind him would pull his hips down with a jerk
      const w = swung(); if (w > 0) { // forward and up, low past the board like any leg that swings, then back and down
        const down = mix(SWING.down[0], SWING.down[1], easy), turn = 1 - down / n, x1 = R.land + at + SWING.ahead * mix(SWING.quick[0], 1, easy), a = soft(k / turn), b = clamp((k - turn) / (1 - turn), 0, 1);
        m.fx = mix(m.fx, k < turn ? mix(m.x0, x1, a) : whip(x1, R.land + at, -v / SIZE - SWING.back, down, b), w);
        m.fu = mix(m.fu, k < turn ? mix(m.u0, SWING.up, a) - 0.25 * Math.max(0, m.u0) * sin(PI * k / turn) : whip(SWING.up, -DECK, -SWING.falls, down, b), w);
      }
      if (k >= 1) stage(FOOT.DOWN);
    } else if (m.foot === FOOT.DOWN) {
      m.fx -= (v * dt) / SIZE; m.fu = -DECK; m.tilt = 1.0 * soft((R.land + at - m.fx) / (R.land + mix(R.reach[0], R.reach[1], f)));
      const w = swung(), add = w * clamp(1 - T / SWING.fades, 0, 1), a = (sl.shove ? sl.shove(f, v, at - m.fx, add) : mix(R.leg[0], R.leg[1], f) * clamp(1 - v / R.tired, 0, 1) * (1 + SWING.plain * add)) * Math.min(1, T / mix(0.05, 0.03, w)), c = cos(s.psi + (s.fakie ? PI : 0)), n = sin(s.psi + (s.fakie ? PI : 0)); s.vx += c * a * dt; s.vz += n * a * dt;
      if (m.fx < at - mix(R.reach[0], R.reach[1], f) || T > R.long) { m.again = SWING.again; stage(FOOT.BEHIND); }
    } else if (m.foot === FOOT.BEHIND) {
      const w = drawnOut(), n = mix(R.behind[0], R.behind[1], f), k = clamp(T / n, 0, 1), q = 1 - (1 - k) * (1 - k); m.fx = mix(m.x0, at - mix(0.43 + 0.46 * f, g ? 0.98 : 1.04, w), q); m.fu = mix(m.u0, mix(0.02 + 0.3 * f * f, 0.47, w), mix(q, soft(clamp(T / 0.36, 0, 1)), w)); m.fz = mix(m.z0, (0.13 - 0.05 * w) * z, q); m.tilt = 1.0 + (0.2 + 0.45 * w) * q; if (w > 0) { const h = clamp((T - 0.3) / (n + R.beat - 0.3), 0, 1); m.fu += 0.04 * w * sin(PI * h); m.fx += 0.03 * w * soft(h); } // held, not frozen: the leg floats up to its highest and is already coming home as it sinks
      if (m.next && m.nextM === g) { m.kf = m.next; m.next = 0; reach(); } else if (T >= n + (hurry ? 0 : R.beat * w)) stage(FOOT.BACK);
    } else if (m.foot === FOOT.BACK) { // the front foot has the other one to go round
      const k = clamp(T / homeT(), 0, 1), q = soft(k), side = g ? soft((k - 0.55) / 0.45) : q; m.fx = mix(m.x0, g ? FEET : -FEET, q); m.fu = mix(m.u0, 0, q) + (g ? 0.12 : 0.09) * sin(PI * k); m.fz = mix(m.z0, 0, side) - (g ? 0.1 * sin(PI * k) * (1 - side) : 0); m.tilt *= 1 - dt / Math.max(dt, homeT() * (g ? 0.5 : 1) - T + dt); // all the way, so that the heel does not drop and straighten the knee with a jerk
      if (k >= 1) { stage(FOOT.ON); m.mongo = 0; m.fx = -FEET; m.fu = m.fz = m.tilt = 0; if (m.next) { const h = m.next; m.next = 0; if (v < (opt.top || 7.6)) lift(h, m.nextM); } }
    } else if (m.foot === FOOT.SWAP) { // from standing still: the foot on the road steps up on the back of the board, and the other is free
      const k = clamp(T / R.swap, 0, 1), q = soft(k); m.fx = mix(m.x0, R.stand[1], q); m.fu = mix(m.u0, 0, q) + 0.07 * sin(PI * k); m.fz = mix(m.z0, 0, q); m.tilt = 0; s.vx = s.vz = 0; if (k >= 1) { m.mongo = 1; m.fx = R.stand[0]; m.fu = m.fz = 0; reach(); }
    } else { // standing still: one foot on the road holds the board, and turns it back the way it was going
      const q = soft(T / 0.3); m.fx = mix(m.x0, -0.12, q); m.fu = mix(m.u0, -DECK, q) + 0.04 * sin(PI * clamp(T / 0.3, 0, 1)); m.fz = mix(m.z0, 0.24, q); m.tilt = 0; s.vx = s.vz = 0;
    }
  }

  // @sec: in the air
  const start = (snap) => { s.swing = 0; m.move = MOVE.POP; m.t = 0; m.snap = snap; m.ask = 0; m.th = m.w = m.b = m.vb = m.roll = m.yaw = m.flipP = m.wr = m.wy = m.wp = 0; m.free = m.caught = false; m.fly = m.spun = m.spinV = m.tk = 0; m.want = 0; if (m.foot) home(); m.mongo = 0; };
  /** Seconds until the body is back at riding height, if the road goes on as steep as it is. */
  const left = () => { const v = m.vA - m.gvy; return (v + Math.sqrt(Math.max(0, v * v + 2 * G * Math.max(0, m.A - 0.03)))) / G; };
  function pop() {
    const R = RIDER; m.t++; if (m.t === 1) { if (s.up > -R.dip) m.want = -R.dip; else s.upV = Math.max(s.upV, 0); } // standing up there is nothing to push with: down first. Already on his way down, he pushes from where he is
    if (m.want < 0) { s.upV = -R.sink; s.up += s.upV * DT; if (s.up <= m.want) { s.up = m.want; m.want = 0; s.upV = 0; } } else { s.upV = Math.min(R.top, s.upV + mix(R.legs[0], R.legs[1], m.snap) * DT); s.up += s.upV * DT; }
    s.low = -s.up / 0.42; if (s.upV > 0 && s.up > -0.03) { m.move = MOVE.AIR; m.fly = 0; m.popped = true; m.slid = false; if (!course.street) m.gvy = rising0(); m.A = s.up + m.hop; m.vA = s.upV + Math.max(m.vy, m.gvy); m.b = m.hop; m.hop = 0; note('jump', m.vA - m.gvy, 0); m.w = R.strike; m.ground = s.y; }
  }
  function flick(steer, thr) { m.ask = pickFlip(steer, thr); }
  function release() { // the front foot slides off the side of the nose and the back one scoops: how fast depends on how long there is
    const f = FLIPS[m.ask], T = Math.max(0.12, left() - RIDER.settle), rate = (turns) => (turns ? Math.sign(turns) * clamp((Math.abs(turns) * TAU - RIDER.catch * 0.6) / T, RIDER.spin[0] * Math.abs(turns), RIDER.spin[1]) : 0);
    m.goR = f[0]; m.goY = f[1]; m.goP = f[2]; m.wr = rate(f[0]); m.wy = rate(f[1]); m.wp = rate(f[2]); m.free = true; m.caught = false; m.vb = Math.min(m.vb, m.vA + 0.25); m.w = 0; m.ask = 0;
  }
  function air(steer, thr, pressed) {
    const R = RIDER, dt = DT; m.fly++; if (pressed & BTN.TRICK && !m.free) flick(steer * 127, thr * 127);
    s.x += s.vx * dt; s.z += s.vz * dt; const y = course.y(s.x, s.z), fell = y - m.ground; m.gvy += (rising0() - m.gvy) * 0.3; m.ground = y; s.y = y; m.A -= fell; m.b -= fell; // heights are above the road, and the road may drop away
    m.vA -= G * dt; m.A += m.vA * dt; s.load = 0; s.light = Math.max(0, s.light - 0.05);
    const tail = () => Math.max(0, 0.43 * sin(Math.max(0, m.th)) - 0.13), T = left(), top = mix(R.nose[0], R.nose[1], m.snap);
    // the knees come up under the body and reach for the road again
    const reach = soft(1 - (T - 0.02) / 0.2), tuck = mix(R.tuck * soft(m.fly / 8), -0.05, reach); m.tk += (tuck - m.tk) * 0.4;
    if (!m.free) {
      if (m.fly < 7 && m.w > 0) { m.th += m.w * dt; if (m.th >= top) { m.th = top; m.vb = m.vA + 0.9; m.w = 0; m.fly = Math.max(m.fly, 4); } m.b = Math.max(m.b, tail()); if (m.w > 0) { m.vb = m.vA; } }
      else { // the front foot drags it level, and shoes hold it under the feet
        const f = clamp((m.A + m.tk - m.b) * 260 + (m.vA - m.vb) * 26, -70, 45); m.vb += (f - G * (m.b > m.A + m.tk ? 1 : 0)) * dt; m.w += (-m.th * 170 - m.w * 22) * dt; m.th += m.w * dt; m.b += m.vb * dt; if (m.b < tail() && m.th > 0.05) { m.b = tail(); m.vb = Math.max(m.vb, m.gvy); }
      }
      if (m.ask && m.fly > 3 && m.th < 0.6 && T > 0.12 && !m.caught) release();
    } else {
      m.vb -= G * dt; m.b += m.vb * dt; m.th *= 0.85; m.roll += m.wr * dt; m.yaw += m.wy * dt; m.flipP += m.wp * dt; if (m.b - m.A > 0.2) { m.b = m.A + 0.2; m.vb = Math.min(m.vb, m.vA); } // the soles are above it
      const to = (a, go) => (go ? Math.abs(go) * TAU - Math.abs(a) : 0), rest = Math.max(to(m.roll, m.goR), to(m.yaw, m.goY), to(m.flipP, m.goP)); if (rest < R.catch) { m.free = false; m.caught = true; m.w = 0; }
    }
    if (m.caught) { const near = (a, step) => Math.round(a / step) * step, hold = (a, w, step) => clamp((near(a, step) - a) * 26, -14, 14); m.wr = mix(m.wr, hold(m.roll, m.wr, TAU), 0.5); m.wy = mix(m.wy, hold(m.yaw, m.wy, PI), 0.5); m.wp = mix(m.wp, hold(m.flipP, m.wp, TAU), 0.5); m.roll += m.wr * dt; m.yaw += m.wy * dt; m.flipP += m.wp * dt; }
    // the body turns with the thumb, as many half turns as there is time for, or squares up to the nearest one
    { const way = steer < 0 ? -1 : 1, held = m.popped && !m.slid && Math.abs(steer) > 0.25, fit = Math.floor((m.spun * way + R.turn * Math.max(0, T - R.square)) / PI + 0.05), half = held ? Math.max(1, fit) * PI * way : Math.round(m.spun / PI) * PI;
      const w = m.slid ? 0 : held ? clamp((half - m.spun) * 9, -1, 1) * Math.min(R.turn * Math.abs(steer), Math.abs(half - m.spun) * 9) : clamp((half - m.spun) * 9, -5, 5); m.spinV += (w - m.spinV) * 0.14; m.spun += m.spinV * dt; s.psi = wrap(s.psi + m.spinV * dt); s.r = m.spinV; }
    if ((m.fly > 8 || !m.popped) && m.vA < m.gvy && (m.b <= 0.004 || m.A < -0.05)) land();
  }
  let say = null;
  const off = (a, step) => Math.abs(a - Math.round(a / step) * step);
  function named() {
    const r = Math.round(m.roll / TAU), y = Math.round(m.yaw / PI), p = Math.round(m.flipP / TAU), b = Math.round(m.spun / PI), id = FLIPS.findIndex((f) => f[0] === r && f[1] * 2 === y && f[2] === p), flip = (m.did = id, m.half = b, id > 0) ? TRICKS[id].name : id < 0 ? 'Flip' : '', turn = b ? `${Math.abs(b) * 180}` : '';
    return flip && turn ? `${flip} ${turn}` : flip || (turn ? `Ollie ${turn}` : 'Ollie');
  }
  function land() {
    const R = RIDER, name = named(), bad = off(m.roll, TAU) > R.primo || off(m.flipP, TAU) > R.primo, askew = off(m.yaw, PI), hit = m.gvy - m.vA, on = m.slid; s.up = clamp(m.A, -0.1, 0.12); s.upV = Math.max(-3.2, -hit); m.vy = m.gvy; m.hop = 0; m.slid = false; s.low = -s.up / 0.42; s.load = 1.6; m.b = 0; m.move = MOVE.RIDE; m.th = m.roll = m.flipP = m.yaw = 0; s.lat = 0;
    let e = wrap(s.psi - s.h - (s.fakie ? PI : 0)); if (Math.abs(e) > PI / 2) { e -= e < 0 ? -PI : PI; s.fakie = !s.fakie; } s.slide = e; s.on = on && Math.abs(e) < 1.4; s.r = 0; s.coil = 0; s.push = s.pushV = s.astray = 0; s.hand = 0; m.A = 0;
    m.u0 = bad || askew > R.primo ? Math.min(R.most, R.clear + 0.02) : 0; const why = bad ? 2 : askew > R.primo || (Math.abs(e) > R.crooked && !s.on) ? 3 : hit > R.drop ? 7 : 0; if (why) { fall(why); return; } note('land', hit, Math.abs(e) < 0.4 || s.on ? (hit < 7 ? 1 : 0) : 0);
    if (say && (m.popped || m.fly > 14)) say({ name: m.popped ? name : name.replace('Ollie', 'Air'), tried: m.popped ? 'a pop' : 'a drop in the road', got: `${m.fly} ticks up, landed at ${hit.toFixed(1)} m/s`, air: m.fly / 60 });
    if (Math.abs(e) < 0.3 && !s.on) { s.psi = wrap(s.h + (s.fakie ? PI : 0)); s.slide = 0; }
  }

  // @sec: manual
  function manual(steer, thr) { // a weight on a stick: it falls whichever way it is going, faster the further it is, and the thumb moves the weight
    m.t++; m.balV += (m.bal * (6 + m.t * 0.03) + thr * 9 - m.balV * 1.4) * DT; m.bal += m.balV * DT; m.th = Math.max(0, mix(m.th, RIDER.tip - m.bal * 0.22, 0.25)); m.b = RIDER.axle * sin(m.th);
    if (m.bal > 1 || s.speed < 0.8) { m.move = MOVE.RIDE; if (say && m.t > 30) say({ name: 'Manual', tried: 'balancing on the back wheels', got: `${(m.t / 60).toFixed(1)} s` }); } else if (m.bal < -1) fall(1);
  }

  /** Is he asking for a pivot? Weight on the tail (thumb back) while leaning hard, or a swipe to the side too slow for a slide. Not with a thumb still out there from a slide that has just ended. */
  const pivots = (steer, thr, btn, on) => Math.abs(steer) > RIDER.ask[on] && (thr < RIDER.back[on] || (btn & BTN.SLIDE) !== 0 && s.speed < BOARD.vMin + on) && (on || !s.spent);
  function pivot(steer, thr, btn) {
    const R = RIDER; m.t++; const way = m.pivot, up = !m.down1 && steer * way > 0 && pivots(steer, thr, btn, 1) && s.speed < R.pivot + 0.6 && Math.abs(m.spun) < PI - 0.33; if (!up) m.down1 = 1;
    m.th = up ? Math.min(R.lift, m.th + 0.045) : Math.max(0, m.th - 0.05); m.b = R.axle * sin(m.th); s.swing = way * (up ? Math.min(R.whip, R.holds / Math.max(0.5, s.speed)) * Math.min(1, Math.abs(steer) * 1.1) * soft(m.th / R.lift) : 0) || way * 1e-6; m.spun += s.r / 60;
    if (!up && m.th <= 0) { m.move = MOVE.RIDE; s.swing = 0; s.r *= 0.3; m.restP = R.rest; if (say && Math.abs(m.spun) > 0.5) say({ name: 'Pivot', tried: 'leaning hard with the weight back', got: `${Math.abs(m.spun * 57.3).toFixed(0)}° in ${(m.t / 60).toFixed(1)} s` }); }
  }

  // @sec: on foot
  /** Off the board, or back on it. Not in the air, not in a slide, and no faster than he can run. */
  function feet() {
    if (m.move === MOVE.WALK) { if (!m.mount) m.mount = DT; return; } if ((m.move !== MOVE.RIDE && m.move !== MOVE.PIVOT) || s.on || s.speed > RIDER.runs) return;
    const rest = m.foot === FOOT.REST ? 1 : 0, v = s.speed; home(); m.off = 0; m.rest = rest; m.move = MOVE.WALK; s.swing = m.pivot = m.asked = m.restP = m.spun = m.th = m.b = 0; m.t = m.mount = m.tw = m.grab = m.grabT = m.held = m.lost = 0; m.pace = v; s.on = s.edge = false; s.r = s.lat = s.push = s.pushV = s.pop = s.turn = 0;
  }
  /** Walks, runs, turns where he stands. thr is how fast, steer how quickly he turns. */
  function walking(steer, thr) {
    const R = RIDER; m.t += DT; const a = Math.abs(thr), k = clamp((a - R.still) / (1 - R.still), 0, 1), hill = Math.max(0, uphill()); let want = thr < 0 ? -R.backwards * Math.min(1, k * 2) : k < R.halfway ? (R.walk * k) / R.halfway : mix(R.walk, R.jog, (k - R.halfway) / (1 - R.halfway)); want = Math.min(want / (1 + R.climb * hill), R.plant / Math.max(1, Math.abs(m.tw)));
    if (m.mount) want = Math.max(0, m.pace); // on the way back on to the board he keeps his speed
    const most = (Math.abs(want) > Math.abs(m.pace) ? R.go : R.stop) * DT; m.pace += clamp(want - m.pace, -most, most); m.tw += (steer * mix(R.turnOn[0], R.turnOn[1], clamp(Math.abs(m.pace) / R.jog, 0, 1)) * (m.mount ? 0.3 : 1) - m.tw) * Math.min(1, R.turnIn * DT); s.h = wrap(s.h + m.tw * DT);
    if (s.fakie && m.t > R.own && !m.mount) s.fakie = false; const nose = wrap(s.h + (s.fakie ? PI : 0)); s.psi = nose; s.slide = 0; s.vx = cos(s.h) * m.pace; s.vz = sin(s.h) * m.pace; s.speed = Math.abs(m.pace); s.x += s.vx * DT; s.z += s.vz * DT; s.y = course.y(s.x, s.z); if (course.halfW) s.z = clamp(s.z, -course.halfW, course.halfW);
    s.push += (clamp(0.7 * atan((m.pace * m.tw) / G), -R.bend, R.bend) * (s.fakie ? -1 : 1) - s.push) * 0.2; // into the turn, + to the right of the nose
    s.up *= 0.85; s.upV = 0; s.low = -s.up / 0.42; for (const q of ['back', 'astray', 'risk', 'near']) if (q in s) s[q] *= 0.85;
    if (m.mount && (m.mount += DT) > R.hop) { const v = Math.max(0, m.pace); m.move = MOVE.RIDE; m.t = m.mount = m.tw = m.pace = 0; s.vx = cos(s.h) * v; s.vz = sin(s.h) * v; s.speed = v; home(); if (v < 0.25) { m.fx = -0.12; m.fu = -DECK; m.fz = 0.24; stage(FOOT.REST); m.ft = 1; m.off = 1; } }
  }

  // @sec: falling
  function fall(why) {
    s.swing = 0;
    note('fall', why, 0); const v = s.speed; if (m.move !== MOVE.AIR) m.A = 0; m.slid = false; m.hop = 0; if (why !== 2 && why !== 3) m.u0 = 0; m.why = why; m.v0 = v; m.move = MOVE.FALL; m.t = 0; m.down = 0; m.lost = 0; m.get = 0; m.stride = 0;
    m.how = v < RIDER.runs ? 0 : s.on && s.dir * opt.stance > 0 && s.astray * s.dir > -0.1 ? 2 : 1; // 0 runs it out; 1 knees and gloves; 2 sliding on the heels and falling into the hill, he sits down
    m.side = s.dir || 1; const h = s.h; m.bx = 0.05; m.bz = 0; m.bh = wrap(s.psi - h); m.bv = 0; m.foot = 0; m.off = 0; m.fx = -FEET; m.fu = m.fz = m.tilt = m.kf = m.next = m.mongo = 0; s.on = s.edge = false; s.r = 0; s.lat = 0; s.push = s.pushV = 0; s.pop = 0; if (say) say({ name: null, tried: WHY[why], got: ['ran it out', 'knees and gloves', 'sat down into it'][m.how] });
    if (opt.fallen && course.street) { opt.fallen.start(s, { A: m.A, vA: m.vA, low: opt.fallen.low, why, stance: opt.stance, was: from1 }); m.b += m.A; m.A = 0; if (why === 5) m.bx = 0; m.how = 1; }
  }
  const from1 = { vx: 0, vz: 0 }; // how he went at the start of this tick: a wall or a car has changed it by the time he falls
  /** The same with a body that has weight (fallen.js): it says where he goes, and when he gets up. Only the board is still moved here: left behind when his feet were stopped, ahead when it slipped out from under him. */
  function tumbling(steer, thr, btn) {
    m.t += DT; const how = opt.fallen.step(s, steer, thr, btn), to = m.why === 1 || m.why === 2 ? 1.7 : -1.5; m.down = Math.min(1, m.down + DT / 0.3); m.A = 0; m.b *= 0.8; s.psi = wrap(s.psi - wrap(s.psi - s.h - (s.fakie ? PI : 0)) * 0.12); s.slide = 0; s.up *= 0.85; s.upV = 0; s.low = -s.up / 0.42;
    for (const k of ['astray', 'back', 'risk', 'turn']) if (k in s) s[k] *= 0.9; m.bv += ((Math.min(1, m.t / 0.5) * to - m.bx) * 9 - m.bv * 6) * DT; m.bx += m.bv * DT; m.bz += (1.15 * m.side * soft(m.t / 0.25) - m.bz) * 0.14; m.bh += (0 - wrap(m.bh)) * 0.04;
    if (how >= 0) { m.how = how; m.down = how ? 1 : 0; m.move = MOVE.UP; m.t = 0; s.vx = s.vz = s.speed = 0; }
  }
  const downed = () => (m.move === MOVE.FALL || m.move === MOVE.UP) && !!opt.fallen && opt.fallen.on;
  function falling() {
    const R = RIDER; m.t += DT; const v = s.speed, a = [R.run, R.knees, R.seat][m.how], hill = -G * uphill(), slow = m.A > 0 ? v : Math.max(0, v - Math.max(0.5, m.how ? a : a + hill) * DT), y0 = s.y; m.down = m.how ? Math.min(1, m.down + DT / 0.3) : 0;
    s.vx = cos(s.h) * slow; s.vz = sin(s.h) * slow; s.speed = slow; s.x += s.vx * DT; s.z += s.vz * DT; s.y = course.y(s.x, s.z); if (m.A > 0) { m.vA -= G * DT; m.A = Math.max(0, m.A + m.vA * DT - (s.y - y0)); } if (course.halfW) s.z = clamp(s.z, -course.halfW, course.halfW); const nose = wrap(s.psi - s.h - (s.fakie ? PI : 0)); s.psi = wrap(s.psi - nose * 0.12); s.slide = 0; s.up *= 0.85; s.upV = 0; s.low = -s.up / 0.42; s.astray *= 0.9; s.back *= 0.9; s.risk *= 0.9; s.turn *= 0.9;
    m.stride += DT / Math.max(0.36, 0.62 - 0.035 * slow); // steps
    // the board rolls on ahead without him, then waits: it is slowed so that he ends up beside it. How far ahead, and to the side
    const stop = (slow * slow) / (2 * a), ahead = m.how ? 1.7 : 0.75; m.bv += ((Math.min(1, m.t / 0.5) * ahead - m.bx) * 9 - m.bv * 6) * DT; m.bx += m.bv * DT; m.bz += (0.3 * m.side * soft(m.t / 0.4) - m.bz) * 0.08; m.bh += (0 - wrap(m.bh)) * 0.04; m.b *= 0.8; if (stop < 0) m.bx = 0;
    if (slow < 0.35 && m.A <= 0) { m.move = MOVE.UP; m.t = 0; s.vx = s.vz = 0; s.speed = 0; }
  }
  function rising() { // off the knees or the seat, on to his feet, and back on the board
    const R = RIDER; m.t += DT; s.vx = s.vz = s.speed = 0; const n = m.how ? R.up : 0.15; m.get = clamp(m.t / n, 0, 1); m.down = m.how ? 1 - soft((m.get - 0.15) / 0.75) : 0; const on = clamp((m.t - n * 0.6) / (n * 0.4 + 0.1), 0, 1); m.bx *= 1 - 0.14 * on; m.bz *= 1 - 0.14 * on; m.bh *= 1 - 0.14 * on;
    if (m.t >= n + R.on) { m.move = MOVE.RIDE; m.fx = -0.12; m.fu = -DECK; m.fz = 0.24; m.mongo = 0; stage(FOOT.REST); m.ft = 1; m.off = 1; m.safe = R.safe; m.bx = m.bz = m.bh = 0; }
  }

  // @sec: streets
  function respawn() { const r = course.nearest(s.x, s.z); if (r) { const f = cos(s.h) * r.tx + sin(s.h) * r.tz < 0 ? -1 : 1; place(r.x, r.z, atan2(r.tz * f, r.tx * f), 0); } else place(s.x, s.z, s.h, 0); note('back', 0, 0); }

  /** With the thumb asking for nothing he leans a little himself, to go the way the street goes and to stay off its edge. */
  const lined = { steer: 0, thr: 0, btn: 0 };
  function lineUp(input) {
    if (s.on || Math.abs(input.steer) > 40 || s.speed < 1 || input.btn & BTN.SLIDE) return input; const u = course.look(s.x, s.z, s.h); if (!u.onRoad || u.node >= 0) return input;
    const c = cos(s.h), n = sin(s.h), side = c * u.tx + n * u.tz < 0 ? -1 : 1, cross = clamp((c * u.tz - n * u.tx) * side, -0.5, 0.5), lat = u.lat * side, over = clamp(Math.abs(lat) - (u.halfW - 1.2), 0, 1.2); // lat: to his right
    const turn = cross * RIDER.follow - (lat < 0 ? -1 : 1) * over * 0.5 * Math.min(1, 8 / s.speed), lean = clamp((turn * s.speed) / (12.4 * 0.5), -0.5, 0.5) * (1 - Math.abs(input.steer) / 40); // 12.4: BOARD.ask in slide.js
    lined.steer = clamp(input.steer + Math.round(lean * 127), -127, 127); lined.thr = input.thr; lined.btn = input.btn; return lined;
  }

  /* The road pushes him up whenever falling freely would take him under it. So one that drops away faster than he can fall leaves him in the air by itself. The same rule as sim/body.js */
  function ground(y0) {
    const was = m.gvy, slope = uphill(); m.pitch += ((m.move === MOVE.AIR ? m.pitch * 0.97 : atan(slope)) - m.pitch) * 0.25; m.bank += ((m.move === MOVE.AIR ? 0 : s.bank) - m.bank) * 0.25; if (m.move === MOVE.AIR) { m.lift = 0; return; }
    if (m.move === MOVE.WALK) { m.vy = m.gvy = slope * m.pace; m.hop = m.lift = 0; return; } // a crest does not throw someone on foot
    m.gvy += (slope * s.speed - m.gvy) * 0.3; const top = y0 + m.hop + (m.vy - G * DT) * DT; m.vy -= G * DT; if (top <= s.y) { m.hop = 0; m.vy = m.gvy; } else m.hop = top - s.y;
    const up = clamp((m.gvy - was) / DT, RIDER.press[0], RIDER.press[1]); m.lift += (up - m.lift) * 0.5; if (m.move === MOVE.RIDE) { s.upV -= m.lift * RIDER.give * DT; s.up = clamp(s.up, -0.42, 0.2); }
    const u = course.look(s.x, s.z, s.h); if (!opt.rough && !(u.paved ?? u.onRoad) && s.speed > 0.1) { const k = Math.max(0, 1 - (RIDER.rough * DT) / s.speed); s.vx *= k; s.vz *= k; s.speed *= k; }
    if (!opt.rough && u.drag && s.speed > 0.1) { const k = Math.max(0, 1 - (u.drag * G * DT) / s.speed); s.vx *= k; s.vz *= k; s.speed *= k; } // dirt (world/pave.js); the realistic skater's wheels feel it themselves
    if (u.steps && s.speed > 0.1) { const k = Math.max(0, 1 - (RIDER.steps[0] / s.speed + RIDER.steps[1]) * DT); s.vx *= k; s.vz *= k; s.speed *= k; }
    if (m.hop > KNEES && (m.move === MOVE.RIDE || m.move === MOVE.MANUAL || m.move === MOVE.PIVOT)) { s.swing = 0; const h = m.hop, b = m.th > 0.05 && m.move === MOVE.MANUAL ? m.b : 0, slid = s.on; start(0); m.move = MOVE.AIR; m.popped = false; m.slid = slid; m.A = h; m.b = h + b; m.vA = m.vb = m.vy; note('jump', m.vy - m.gvy, 1); m.ground = s.y; m.hop = 0; m.off = 0; home(); if (!slid) m.spun = wrap(s.psi - s.h - (s.fakie ? PI : 0)); }
  }

  /** Rolling up a kerb without a jump: the wheels bump up it, which costs speed across it, and his knees take the knock. Nobody falls. from: the sidewalk's height above the street where he came from. */
  function kerb(from) {
    const u = course.look(s.x, s.z, s.h), up = (u.lift || 0) - from; if (up < RIDER.kerb[0] || m.move === MOVE.AIR || m.move === MOVE.WALK) return;
    const o = u.lat < 0 ? -1 : 1, nx = -u.tz * o, nz = u.tx * o, into = s.vx * nx + s.vz * nz; if (into <= 0.05) return; const take = Math.min(into * 0.7, RIDER.kerb[1] + RIDER.kerb[2] * into) * Math.min(1, up / 0.1);
    s.vx -= nx * take; s.vz -= nz * take; const h = atan2(s.vz, s.vx), d = wrap(h - s.h); s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz); s.h = h; s.psi = wrap(s.psi + d); const knock = Math.min(RIDER.kerb[3], 0.3 * into); s.upV -= knock; if ('knock' in s) s.knock += knock; note('kerb', into, 0);
  }

  /** Thrown against something: n points away from it, rel is how fast they met. The board is turned with him, so a brush is not a slide. */
  function knock(nx, nz, rel, back) {
    s.vx += nx * rel * back; s.vz += nz * rel * back; const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz); s.speed = v; if (v < 0.4) return; const h = atan2(s.vz, s.vx), d = wrap(h - s.h); s.h = h; if (Math.abs(d) < PI / 2) s.psi = wrap(s.psi + d); else s.fakie = !s.fakie; m.gvy = rising0(); if (m.move !== MOVE.AIR) m.vy = m.gvy;
  }
  /** Turned where he stands or barely rolls: he, the board and the little speed he has. */
  function turnBy(d) { s.h = wrap(s.h + d); s.psi = wrap(s.psi + d); s.vx = cos(s.h) * s.speed; s.vz = sin(s.h) * s.speed; }
  /** Barely rolling into a wall: it takes only the speed into it, and turns him along it if he points at it. Never back to it. */
  function lean(nx, nz, into, tx, tz) {
    const vx = s.vx + nx * into, vz = s.vz + nz * into; s.speed = Math.sqrt(vx * vx + vz * vz); s.on = false; s.slide = 0; s.psi = wrap(s.h + (s.fakie ? PI : 0));
    turnBy(cos(s.h) * nx + sin(s.h) * nz < 0 ? clamp(wrap(atan2(tz, tx) - s.h), -0.12, 0.12) : 0);
  }
  function walls(ox, oz) {
    const q = course.walls(s.x, s.z, RIDER.wide0, m.move === MOVE.AIR ? m.A : 0, ox, oz); if (!q.hits && !q.wedged) return; if (q.wedged) { s.x = ox; s.z = oz; s.vx = s.vz = s.speed = 0; } else { s.x = q.x; s.z = q.z; }
    const into = -(s.vx * q.nx + s.vz * q.nz); s.y = course.y(s.x, s.z); if (m.move === MOVE.WALK) { if (into > 0) m.pace *= 1 - 0.3 * Math.min(1, into / Math.max(0.1, s.speed)); return; } if (into <= 0 || q.wedged) return; // on foot he goes along a wall, slower the more he walks into it
    const c = cos(s.h), n = sin(s.h); let tx = -q.nz, tz = q.nx; if (tx * c + tz * n < 0) { tx = -tx; tz = -tz; }
    if (s.speed < RIDER.slow && m.move !== MOVE.AIR) { lean(q.nx, q.nz, into, tx, tz); return; }
    knock(q.nx, q.nz, into, 1.15); if (into > 0.5) note('wall', into, 0); if (m.move === MOVE.FALL || m.move === MOVE.UP) return; if (into > RIDER.wall) { fall(5); return; }
    if (s.speed < RIDER.slow && m.move !== MOVE.AIR) { s.vx = s.vz = s.speed = 0; s.on = false; s.slide = 0; s.psi = wrap(s.h + (s.fakie ? PI : 0)); } // stopped by it, he puts a foot down
  }
  const near = {};
  function traffic(cars) {
    if (m.carT > 0) m.carT--; if (m.safe > 1) m.safe--; if (m.move === MOVE.FALL || m.move === MOVE.UP) return; if (!cars || !cars.n) { if (m.safe === 1) m.safe = 0; return; } if (m.move === MOVE.AIR && m.A > 1.5) return; // they go round, or over, someone who is down
    nearestCar(cars, s.x, s.z, RIDER.wide0, s.vx, s.vz, near); if (m.safe > 0) { if (m.safe === 1 && (near.i < 0 || near.gap > 0.3)) m.safe = 0; return; } if (near.i < 0 || near.gap >= 0) return; // it never ends inside one
    s.x -= near.nx * near.gap; s.z -= near.nz * near.gap; s.y = course.y(s.x, s.z); if (near.rel <= 0) return; if (m.move === MOVE.WALK) { if (!m.carT) note('car', near.rel, cars.id[near.i]); m.carT = 30; if (near.rel <= RIDER.car) return; m.pace = 0; } if (m.foot === FOOT.REST) home(); knock(near.nx, near.nz, near.rel, 1.1); if (!m.carT) note('car', near.rel, cars.id[near.i]); m.carT = 30; if (near.rel > RIDER.car) fall(6);
  }

  // @sec: tick
  /** One tick. tell({ name, tried, got }) hears what was done; cars: as env.cars in the game (sim/body.js), only on streets. hear: see note. */
  function step(input, tell = null, cars = null, hear = null) {
    note = hear || (() => {});
    if (!course.street) { tick(input, tell); return; }
    if (input.btn & ~m.btn & BTN.RESPAWN) { m.btn = input.btn; respawn(); return; }
    if (opt.fallen && m.move !== MOVE.FALL) opt.fallen.rise(); course.tell(s.y, m.lift); from1.vx = s.vx; from1.vz = s.vz; const ox = s.x, oz = s.z, y0 = s.y; const from = course.world && course.world.walks ? course.look(ox, oz, s.h).lift || 0 : -1; tick(m.move === MOVE.RIDE ? lineUp(input) : input, tell); ground(y0); const free1 = downed(); /* then he meets kerbs and walls with his body */ if (from >= 0 && !free1) kerb(from); if (!free1 && (s.x !== ox || s.z !== oz)) walls(ox, oz); traffic(cars);
    const u = course.look(s.x, s.z, s.h); if (!u.onRoad && u.y < 0.2 && m.move !== MOVE.AIR) respawn(); // the bay
  }

  /** Sliding on his heels, not on his toes? */
  const onHeels = () => heelside(s, opt.stance);
  const held = { steer: 0, thr: 0, btn: 0 };
  /** A hand on the board: only while the wheels slide, and he gets low enough to reach it. */
  function grabbing(input) {
    if (!(input.btn & BTN.HOLD) || !s.on || m.move !== MOVE.RIDE) { m.grab = m.grabT = 0; if (!(input.btn & BTN.HOLD)) return input; }
    else { const way = (input.btn & 3) | (input.btn & BTN.BOOST ? 4 : 0), heel = onHeels(); if (way !== m.way || !m.grab || !canGrab(m.grab, heel)) { m.way = way; m.grab = grabOf(input.btn, heel); } m.grabT++; }
    held.steer = input.steer; held.thr = m.grab ? Math.max(input.thr, LOW) : input.thr; held.btn = input.btn & BTN.SLIDE; return held;
  }
  const none = { steer: 0, thr: 0, btn: 0 };
  function tick(raw, tell) {
    const both = (raw.btn & AFOOT) === AFOOT; if (both && !m.feet) feet(); m.feet = both; if (both) { none.steer = raw.steer; none.thr = raw.thr; raw = none; }
    const input = m.move === MOVE.WALK ? raw : grabbing(raw); say = tell; const pressed = input.btn & ~m.btn, let1 = m.btn & ~input.btn, steer = clamp(input.steer, -127, 127) / 127, thr = clamp(input.thr, -127, 127) / 127; m.btn = input.btn;
    if (m.move === MOVE.WALK) { walking(steer, thr); return; }
    if (m.move === MOVE.POP) { if (pressed & BTN.TRICK) flick(input.steer, input.thr); glide(steer); pop(); return; }
    if (m.move === MOVE.AIR) { air(steer, thr, pressed); return; }
    if (m.move === MOVE.FALL) { if (downed()) tumbling(steer, thr, raw.btn); else falling(); return; } if (m.move === MOVE.UP) { rising(); return; }
    const kicking = (input.btn & BTN.GRAB) !== 0; m.held = input.btn & BTN.JUMP ? m.held + 1 : m.held;
    if (let1 & BTN.JUMP && !s.on && s.speed > 0.2) { const snap = clamp(Math.max((thr - 0.45) / 0.55, m.held / 30), 0, 1); m.held = 0; m.move = MOVE.RIDE; start(snap); if (pressed & BTN.TRICK) flick(input.steer, input.thr); glide(steer); return; } if (!(input.btn & BTN.JUMP)) m.held = 0;
    if (!s.on && Math.abs(s.slide) < 0.3 && m.move === MOVE.RIDE) push(pressed & BTN.GRAB, clamp(kicking ? thr / 0.79 : 0.6, 0.05, 1), kicking, kicking ? front(input.btn) : 0, !kicking && (Math.abs(steer) > 0.35 || (input.btn & (BTN.SLIDE | BTN.JUMP)) !== 0)); else { m.again = 0; if (m.foot) { home(); m.off = 0; } }
    if (m.foot === FOOT.REST) { s.speed = 0; const e = wrap(s.psi - s.h - (s.fakie ? PI : 0)); s.psi = wrap(s.psi - clamp(e, -0.04, 0.04) + steer * 0.03); s.h = wrap(s.h + steer * 0.03); s.slide = e; s.r = 0; s.on = false; s.up *= 0.9; s.upV = 0; s.low = -s.up / 0.42; for (const k of ['push', 'back', 'lat', 'astray', 'risk', 'turn', 'near']) if (k in s) s[k] *= 0.85; return; }
    if (m.move === MOVE.RIDE && !s.on && m.foot === FOOT.ON && pressed & BTN.TRICK && s.speed > 1.5 && Math.abs(s.slide) < 0.2 && thr < -0.2) { m.move = MOVE.MANUAL; m.t = 0; m.bal = -0.15; m.balV = 0; }
    const asks = !kicking && pivots(steer, thr, input.btn, 0); if (m.restP > 0) m.restP--; if (!asks) m.asked = 0; // asked for while slow: a carve that was held like this all along and has slowed down stays a carve
    if (m.move === MOVE.RIDE && !s.on && m.foot === FOOT.ON && !m.restP && asks && m.asked !== 1 && s.speed < RIDER.pivot && Math.abs(s.slide) < 0.3) { m.move = MOVE.PIVOT; m.t = m.spun = m.down1 = 0; m.pivot = steer < 0 ? -1 : 1; }
    if (asks) m.asked = m.move === MOVE.PIVOT ? 2 : m.asked || 1; if (m.move === MOVE.PIVOT) pivot(steer, thr, input.btn);
    const busy = m.foot !== FOOT.ON || m.move === MOVE.MANUAL || m.move === MOVE.PIVOT; input1.steer = busy ? clamp(input.steer * 0.45, -55, 55) : input.steer; input1.thr = kicking ? 0 : m.move === MOVE.MANUAL || m.move === MOVE.PIVOT ? 0 : input.thr; input1.btn = busy || kicking ? 0 : input.btn & ~(BTN.GRAB | BTN.JUMP);
    const was = s.on; sl.step(input1, tell); if (m.foot && !s.on && s.speed < RIDER.slow) turnBy(steer * 0.03 * (1 - s.speed / RIDER.slow)); // with a foot on the road he can still turn it
    if (m.move === MOVE.MANUAL) { manual(steer, thr); return; } if (m.move === MOVE.PIVOT) return; m.th *= 0.7; m.b *= 0.7;
    if (!m.foot && s.speed < 1.2 && was) s.vx = s.vz = s.speed = 0;
    if (s.caught > CAUGHT.ticks) { s.caught = 0; fall(4); return; } // skater/groove.js
    m.lost = opt.falls && s.risk > RIDER.lost && s.speed > 3 ? m.lost + 1 : 0; if (m.lost > RIDER.lostFor) fall(s.on ? 1 : 4);
  }
  const glide = (steer) => { input1.steer = clamp(steer * 40, -40, 40); input1.thr = 0; input1.btn = 0; const up = s.up, upV = s.upV, low = s.low; sl.step(input1, null); s.up = up; s.upV = upV; s.low = low; };

  // @sec: show
  const put = (f, x, u, t, yaw, tilt, w) => { f[0] = x; f[1] = u; f[2] = t; f[3] = yaw; f[4] = tilt; f[5] = w; };
  /** Where a running foot is: on the road it stays put, then it swings through. ph 0..1 of a stride. */
  const stride = (ph, v, out) => { const on = Math.min(0.45, 0.8 / Math.max(0.1, v) / Math.max(0.36, 0.62 - 0.035 * v)), S = Math.min(0.4, v * on * Math.max(0.36, 0.62 - 0.035 * v) / 2); const p = ph - Math.floor(ph); if (p < on) { out[0] = S - (2 * S * p) / on; out[1] = 0; out[2] = 0.5 * soft(p / on * 2 - 1); } else { const k = (p - on) / (1 - on); out[0] = mix(-S, S, soft(k)); out[1] = (0.06 + 0.035 * Math.min(v, 6)) * sin(PI * k); out[2] = mix(0.5, 0, k) + 0.7 * sin(PI * k) * Math.min(1, v / 4); } return out; };
  const g0 = [0, 0, 0], g1 = [0, 0, 0];
  function show(out) {
    sl.show(out); out.stance = opt.stance; out.grab = m.grab; out.heels = onHeels(); const F = free.feet, H = free.hands, rad = PI / 180, lead = s.fakie ? -1 : 1, st = opt.stance; out.free = free; out.deckAt = deckAt; out.trick = 0; free.hip = null; free.trunk = 0; free.down = 0; free.hold = 1; free.off = 0; free.at[0] = free.at[1] = 0; H[0][2] = H[1][2] = 0; for (const f of F) f[5] = 0;
    deckAt.fill(0); deckAt[5] = 0.1; out.next = null; out.move = m.move === MOVE.WALK && !m.mount ? 'walk' : undefined; out.afoot = m.move === MOVE.WALK; out.feetOff = m.foot !== FOOT.ON || m.move >= MOVE.POP;
    if (m.move === MOVE.RIDE && (m.foot || m.off > 0)) {
      // all the weight goes over the front foot, which turns to point ahead. The other pushes, reaches out behind and comes back
      const g = m.mongo, T = homeT(), w = soft(m.off) * (m.foot === FOOT.BACK ? 1 - soft(m.ft / T) : m.foot === FOOT.ON ? 0 : 1), swap = m.foot === FOOT.SWAP ? soft(m.ft / RIDER.swap) : 0, rest = m.foot === FOOT.REST ? 1 : m.foot === FOOT.SWAP ? 1 - swap : 0, back = clamp(((g ? RIDER.stand[1] - RIDER.stand[0] : 0) - m.fx - 0.2) / 0.5, 0, 1) * (1 - rest) * (m.foot === FOOT.SWAP ? 0 : 1), f = m.kf * (1 - rest), stand = RIDER.stand[g], line = drawnOut() * back * (m.foot === FOOT.BEHIND ? soft((m.ft + 0.05) / 0.12) : 1);
      put(F[g], stand, 0, 0, 16 * rad, 0, w); put(F[1 - g], m.fx, m.fu, m.fz, (m.foot === FOOT.SWAP ? mix(40, 16, swap) : rest ? 40 : 12) * rad, m.tilt, m.foot === FOOT.ON ? 0 : 1); if (m.foot === FOOT.BACK) F[1 - g][3] = mix(12, g ? 45 : 75, soft(m.ft / T)) * rad;
      const on = m.foot === FOOT.DOWN ? 0.3 : 0.55 * rest; free.off = w; free.at[0] = mix(mix(stand, RIDER.stand[1], swap), m.fx, on) + (m.foot === FOOT.DOWN ? 0.1 : 0); free.at[1] = mix(0, m.fz, on); free.trunk = mix(16 + 16 * f + 34 * f * back + (74 - 16 - 16 * f - 34 * f * back) * line, 2, rest) * rad; free.hip = mix(0.85 - 0.05 * f - (m.foot === FOOT.DOWN ? 0.05 + 0.04 * f : 0) + 0.04 * back + 0.1 * line, 0.93, rest); out.state = m.foot === FOOT.REST ? STATE.STOPPED : STATE.RIDE; if (rest) { out.lean = 0; }
    } else if (m.move === MOVE.WALK) { // the steps are the drawing's (render/onfoot.js). Here is only what he steps out of and into: one foot on the road, if he stood
      const w = m.mount ? (m.pace < 0.25 ? soft(m.mount / RIDER.hop) : 0) : m.rest * (1 - soft(m.t / RIDER.off)), x = RIDER.stand[0]; put(F[0], x, 0, 0, 16 * rad, 0, w); put(F[1], -0.12, -DECK, 0.24, 40 * rad, 0, w); free.off = w; free.at[0] = mix(x, -0.12, 0.55); free.at[1] = 0.13; free.trunk = 2 * rad; free.hip = 0.93;
      out.state = STATE.RIDE; out.slide = 0; out.lean = 0; out.push = 0; out.off = 0; out.deep = 0; out.near = 0; out.light = 0; out.tilt = 0;
    } else if (m.move === MOVE.POP || m.move === MOVE.AIR) {
      const up = m.move === MOVE.AIR, A = up ? m.A : 0, d = m.b - A, T = up ? left() : 1, c = cos(m.th), n = sin(m.th), clear = m.free ? 1 : 0; split += (clear - split) * 0.28; out.air = A; out.slide = 0; out.state = STATE.AIR; out.lean = 0; out.back = 0; out.off = 0; out.push = 0; out.speed = s.speed;
      const wait = Math.min(RIDER.most, Math.max(d + RIDER.clear, 0.3)), u = (x) => mix(d + x * n, wait, split); put(F[0], FEET * c + (up && m.fly < 14 ? 0.05 * soft(m.fly / 6) : 0), Math.min(RIDER.most, u(FEET)), -0.05 * split, 42 * rad, 0, up ? 1 : 0); put(F[1], -FEET * c - 0.06 * (up && m.fly < 5 ? 1 : 0), Math.min(RIDER.most, u(-FEET)), 0.02 * split, 78 * rad, up && m.fly < 10 ? 0.35 * soft(m.th / 0.4) : 0, up ? 1 : 0);
      free.hold = up ? 0.35 : 1; free.off = up ? 0.35 * Math.min(1, m.fly / 5) : 0; free.trunk = 14 * rad; out.deep = up ? 0.1 * (1 - soft(1 - T / 0.15)) : m.want < 0 ? Math.max(out.deep, 0.5) : Math.min(out.deep, 0.15); out.light = up ? 0.7 : 0;
      const zs = -st; deckAt[1] = (m.th + m.flipP) * lead; deckAt[2] = zs * lead * m.yaw; deckAt[3] = st * m.roll; deckAt[5] = 0.1 + d;
    } else if (m.move === MOVE.MANUAL) {
      const c = cos(m.th), n = sin(m.th); put(F[0], FEET * c, m.b + FEET * n, 0, 45 * rad, 0, 1); put(F[1], -FEET * c - 0.05, m.b - FEET * n, 0, 80 * rad, 0, 1); const w = soft(m.t / 14); free.off = w; free.at[0] = -RIDER.axle * w + 0.03; free.trunk = (6 + m.bal * 16) * rad; free.hip = 0.84; out.light = 0.8 * w; deckAt[1] = m.th * lead; deckAt[5] = 0.1 + m.b;
    } else if (m.move === MOVE.PIVOT) { // on the back leg, the front one light on the nose it lifts; the shoulders go round first
      const c = cos(m.th), n = sin(m.th), w = soft(m.th / RIDER.lift); put(F[0], FEET * c, m.b + FEET * n, 0, 45 * rad, 0, w); put(F[1], -FEET * c - 0.05 * w, m.b - FEET * n, 0, 80 * rad, 0, w); free.off = w; free.at[0] = (-RIDER.axle + 0.05) * w; free.trunk = 8 * rad; free.hip = 0.86; out.light = 0.5 * w; out.turn = m.pivot * w; out.tilt = 0; deckAt[1] = m.th * lead; deckAt[5] = 0.1 + m.b;
    } else if (m.move === MOVE.FALL || m.move === MOVE.UP) {
      const v = s.speed, k = soft(m.move === MOVE.UP ? 1 : m.t / 0.22), D = soft(m.down), up = m.move === MOVE.UP, on = up ? soft((m.t - (m.how ? RIDER.up : 0.15)) / RIDER.on) : 0; stride(m.stride, v, g0); stride(m.stride + 0.5, v, g1); out.state = STATE.STOPPED; out.slide = 0; out.lean = 0; out.push = 0; out.off = 0; out.deep = 0; out.near = 0; out.light = up ? 0 : 0.8 * k;
      // knees and gloves, or sitting; and on the way up the front foot comes under first
      const low = m.how === 1 ? [[-0.36, -0.1, -0.13, 1.35], [-0.36, -0.1, 0.13, 1.35]] : [[0.62, -0.1, -0.12, -0.3], [0.5, -0.1, 0.12, -0.2]], step1 = up ? soft((m.get - 0.05) / 0.35) : 0, step2 = up ? soft((m.get - 0.4) / 0.45) : 0;
      for (let i = 0; i < 2; i++) { const r = i ? g1 : g0, L = low[i], z = i ? 0.09 : -0.09, s1 = i ? step2 : step1, lift = up && m.how ? 0.08 * sin(PI * s1) : 0, side = i ? 0.24 : 0; let x = mix(r[0], mix(L[0], i ? -0.05 : 0.14, s1), D), u = mix(-DECK + r[1], mix(L[1], -DECK, s1) + lift, D), t = mix(z, L[2], D), a = mix(r[2], mix(L[3], 0, s1), D); // running, blended into down
        const x1 = i ? -0.12 : FEET - 0.05, u1 = i ? -DECK : 0; x = mix(x, x1, on); u = mix(u, u1, on) + (i ? 0.03 : 0.12) * sin(PI * on); t = mix(t, side, on); put(F[i], mix(i ? -FEET : FEET, x, k), mix(m.u0, u, k), mix(0, t, k), mix(i ? 75 : 45, i ? mix(8, 40, on) : mix(4, 16, on), k) * rad, a * k, 1); }
      free.off = k; free.down = D; const lean1 = m.how ? 0 : mix(0.3, -0.1, soft(m.t / 0.6)) * Math.min(1, v / 3); free.at[0] = mix(lean1, m.how === 1 ? -0.12 : 0.02, D) + on * 0.04; free.at[1] = 0.1 * on; free.hold = 1 - 0.95 * D; free.hip = mix(mix(0.93, 0.82, Math.min(1, v / 4)) * (1 - on) + 0.93 * on, m.how === 1 ? 0.46 : 0.17, D); free.trunk = mix(m.how ? 20 : 12 * Math.min(1, v / 4), m.how === 1 ? 48 : -26, D) * rad;
      const hands = D * (up ? 1 - soft((m.get - 0.35) / 0.3) : 1); if (m.how === 1) { H[0][0] = 0.42; H[0][1] = -0.24; H[1][0] = 0.42; H[1][1] = 0.24; H[0][2] = H[1][2] = hands; } else if (m.how === 2) { const q = H[1]; q[0] = -0.34; q[1] = 0.3; q[2] = hands; }
      deckAt[0] = 0; deckAt[2] = m.bh * (1 - on); deckAt[4] = m.bx * lead / SIZE; deckAt[6] = m.bz / SIZE; deckAt[5] = 0.1 + m.b;
    }
    if (course.street) { out.pitch = m.pitch; out.bank = m.bank; if (m.move === MOVE.FALL && m.A > 0) { out.air = m.A; deckAt[5] -= m.A; } }
    return out;
  }
  return { s, m, opt, slider: sl, place, step, show, /** down he goes, why: of WHY; for trials and tests */ fall, get riding() { return m.move === MOVE.RIDE && m.foot === FOOT.ON; }, save: () => [sl.save(), keep.save()], load: (a) => { sl.load(a[0]); keep.load(a[1]); }, hash: () => `${sl.hash()}${keep.hash()}` };
}
