/* The realistic simulation (sim2.js) in the shape of slide.js, so that rider.js can put its moves on top of it: pushing, ollies and flips, manuals, the pivot, crests, walls, walking and falling
   are the same code for both skaters. No DOM, deterministic.

   As long as he only rides, nothing here changes a number of the simulation. A move takes it over in one of three ways:
     a foot on the road, a manual    the wheels still roll in the simulation; he stands easy over the foot that stays, and leans no more than that foot can hold
     a pivot on the back wheels      the board swings round here, because the four wheels of the simulation always stand on the road
     in the air, on foot, falling    the wheels carry nobody: the simulation waits, and what it knows of his lean and twist fades (loosen)
   s is what rider.js reads and writes. What it wrote goes into the simulation before the next step (take), what came of it goes back after (give). */
import { PI, sin, cos, clamp, wrap } from '../core/dmath.js';
import { DT, BTN } from '../core/const.js';
import { persistence } from '../sim/body.js';
import { onHeels } from '../sim/tricks.js';
import { inputToIntent, isSlide } from './sim2.js';
import { CHEST, KNEES, PULL } from './biomech.js';
import { crossed, leaning } from './groove.js';
import { readWish, endWish, sense } from './slide_sense.js';

const G = 9.81;
/** How a leg shoves him along [ASSUMED]: it can push along its own line, from the hip to the foot, and the hip swings it back as well. Never harder than the shoe grips the road. */
export const LEG = {
  share: [0.3, 1],     // of his weight that is on the pushing foot, softly and hard: in a hard push he falls onto it
  hip: [90, 420],      // Nm the hip swings the leg back with
  shoe: 0.95,          // grip of a rubber sole on asphalt
  stamp: 0.25, whip: 60, // a leg that swung forward first: how much more of his weight meets the road as it comes down (at most 1.25 times his weight, a brisk step; running is over 2), and Nm more its swing back gives
  top: 8.9408, fades: 0.85, // m/s, 20 mph: a leg can go no faster, so it pushes nothing (George, 2026-12-28; a setting of the skater), and from which share of that it gives less
  stance: 0.8, ahead: 0.1, // m from hip to road, and how far the hip is ahead of the middle of the board
};
export const RIDE = {
  tall: 0.786,         // m, height of his middle when the thumb asks for nothing: where rider.js counts from
  easy: 0.62, tilt: 0.45, // with a foot off the deck: the height he keeps (0..1) and how much of the lean asked for he can hold on one foot
  slow: 1.6, turn: 2.4, // m/s below which he helps the board round with his feet, and rad/s he does it with, standing
  low: 0.3,            // height (0..1) from which he reaches the board with a hand
  reach: 15,           // ticks until that hand has hold of it and can pull (PULL in biomech.js) [ASSUMED]
  pivot: 34, hinge: 0.29, scrub: 0.4, // on the back wheels, as in slide.js (BOARD)
  late: 12, kick: 0.75, // ticks after a push or a landing in which a swipe that was already there still counts, and how hard at least
  heavy: 0.1, // share of his weight the road pushes back more than that while he lands: until then the wheels hold too well to kick, so he waits
  drop: 1, // m/s his middle still comes down with: the wheels have touched, but the landing is yet to come
  shaken: 0.4,         // how loose they stay on a surface that is rough all over, of how loose a bump leaves them [ASSUMED]
  firm: 4,             // how quickly his knees are firm again behind a bump, 1/s
  fade: 0.9,           // what is left each tick of lean and twist when the wheels carry nobody
};
/** m/s2 a leg gives him. hard 0..1, v m/s, back: m the foot is behind the middle of the board, mass: kg, strength: 1 as people are, top: m/s at which his leg can go no faster, swing: 0..1, what is left of a forward swing. */
export function legPush(hard, v, back, mass, strength, top = LEG.top, swing = 0) {
  const mix = (r) => r[0] + (r[1] - r[0]) * hard, load = mix(LEG.share) * mass * G * (1 + LEG.stamp * swing);
  const line = clamp((back + LEG.ahead) / LEG.stance, -0.2, 0.8), pull = (mix(LEG.hip) * strength + LEG.whip * swing) / LEG.stance;
  return (clamp(line * load + pull, 0, LEG.shoe * load) / mass) * clamp((1 - v / top) / (1 - LEG.fades), 0, 1);
}

const fresh = () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, h: 0, speed: 0, psi: 0, r: 0, slide: 0, fakie: false, on: false, edge: false, dir: 1, spent: false, low: 0, light: 0, up: 0, upV: 0, load: 1, bank: 0, swing: 0,
  push: 0, pushV: 0, lat: 0, astray: 0, risk: 0, turn: 0, near: 0, pop: 0, coil: 0, back: 0, turned: 0, hand: 0, own: false, // own: rider.js has moved his body since the last step
  steer0: 0, gvy: 0, lift: 0, rise: 0, riseV: 0, loose: 0, knock: 0, kept: 0, late: 0, caught: 0, rub: 0 }); // the last steer, for how quickly it moves; how the road under him rises and bends; how fast a bump lifts the board, now and over the last tick, how loose that leaves his knees, 0..1, and what a kerb pushes them in, m/s; how hard the thumb swiped, and to which side, while he could not follow; ticks he still has to do it, once he can; ticks he has leaned into the wall of a rail's groove, and how hard it rubs on the wheels, 0..1

/** createRide(course, sim, wish): wish as freshWish() in slide_sense.js. asked(input): what the player wants this tick, before rider.js makes less of it. */
export function createRide(course, sim, wish) {
  const s = fresh(), KEYS = Object.keys(s), keep = persistence(s, KEYS), bs = sim.s, env = { wet: 0, offRoad: false, grip: 1, drag: 0 }, opt = { board: null, trucks: 0.3, rebound: 0.5, stance: 1, rough: true, top: LEG.top };
  let raw = null, moves = null; // moves: `m` of rider.js

  /** What rider.js did to him goes into the simulation. Untouched numbers go back exactly as they came. */
  function take() {
    const pushed = bs.vx !== s.vx || bs.vz !== s.vz; for (const k of ['x', 'y', 'z', 'vx', 'vz', 'h', 'psi', 'r', 'slide', 'fakie']) bs[k] = s[k];
    bs.speed = s.speed = pushed ? Math.sqrt(s.vx * s.vx + s.vz * s.vz) : s.speed;
    if (s.own) { sim.bio.s.hCom = clamp(RIDE.tall + s.up, 0.44, 0.98); sim.bio.s.hComV = s.upV; s.own = false; }
    if (s.knock) { sim.bio.s.hComV -= s.knock; s.knock = 0; }
  }
  /** What came of the step, back to rider.js. push: to the right of the nose, as in slide.js. */
  function give() {
    const b = sim.bio.s; for (const k of ['x', 'y', 'z', 'vx', 'vz', 'h', 'psi', 'r', 'slide', 'fakie', 'speed', 'bank']) s[k] = bs[k];
    s.on = isSlide(bs, s.on); if (s.on) s.dir = bs.slide < 0 ? -1 : 1; s.up = b.hCom - RIDE.tall; s.upV = b.hComV; s.low = -s.up / 0.42; s.lat = bs.latA; s.push = (bs.latA / G) * (bs.fakie ? -1 : 1); s.astray = b.balanceErr; s.risk = b.risk; s.turned = bs.turned; s.load = 1;
  }

  /** Before a tick: between ticks the simulation is the one that is right, whoever changed it (tests and tools do). */
  const refresh = () => { for (const k of ['x', 'y', 'z', 'vx', 'vz', 'h', 'psi', 'r', 'slide', 'fakie', 'speed', 'bank']) s[k] = bs[k]; };

  function place(x, z, h, v) { sim.place(x, z, wrap(h), v, 0.74); Object.assign(s, fresh()); give(); raw = null; }

  /** (Nearly) standing he puts a foot down: the thumb turns him and the board on the spot, and a board left sideways comes round. */
  function turnSlow(steer) {
    const k = 1 - bs.speed / RIDE.slow; if (k <= 0) return; const a = steer * RIDE.turn * k * DT, c = cos(a), n = sin(a), vx = bs.vx;
    bs.vx = vx * c - bs.vz * n; bs.vz = vx * n + bs.vz * c; bs.h = wrap(bs.h + a); bs.slide *= 1 - 0.12 * k; bs.psi = wrap(bs.h + (bs.fakie ? PI : 0) + bs.slide);
  }

  /** Nose up, the board swings about its back wheels at s.swing rad/s, and he goes where it points. */
  function swing() {
    const R = RIDE, way = s.fakie ? -1 : 1, c0 = cos(s.psi), n0 = sin(s.psi); s.r += clamp(s.swing - s.r, -R.pivot * DT, R.pivot * DT); s.psi = wrap(s.psi + s.r * DT);
    const c = cos(s.psi), n = sin(s.psi), on = Math.max(0, s.speed - R.scrub * DT) * way; s.vx = c * on; s.vz = n * on; s.speed = Math.abs(on); s.x += R.hinge * way * (c - c0) + s.vx * DT; s.z += R.hinge * way * (n - n0) + s.vz * DT;
    s.y = course.y(s.x, s.z); s.h = wrap(s.psi - (s.fakie ? PI : 0)); s.slide = 0; s.on = false; loosen();
  }

  /** Rolling across rails: each axle dips into the groove and has to climb out, which costs what lifting its half of him costs. Barely rolling, he stays in it. */
  function bumpOver(list, x0, z0, c0, n0) {
    const c = cos(bs.psi), n = sin(bs.psi), { lf, lr, wheel } = sim.hw; let d = 0; for (const l of [lf, -lr]) d += crossed(list, x0 + l * c0, z0 + l * n0, bs.x + l * c, bs.z + l * n, c, n, bs.speed, wheel.diameter / 2, wheel.patch, s);
    if (!d) return; const v = Math.sqrt(Math.max(0, bs.speed * bs.speed - G * d)), k = bs.speed > 1e-6 ? v / bs.speed : 0; bs.vx *= k; bs.vz *= k; bs.speed = v;
  }

  /** What the thumb asks of his body, or the keys. */
  function intentOf(input) {
    if (input.intent) return input.intent; const it = inputToIntent(input, s.steer0, bs.speed);
    if ((input.thr || 0) < -95 && Math.abs(input.steer || 0) < 40 && bs.speed < 6) it.footBrake = 0.85; return it;
  }

  /** What the player wants this tick, before rider.js makes less of it. A slide swipe that comes while a foot is off the board or the board off the road waits, for as long as the thumb stays out there. */
  function asked(input) {
    raw = input; const it = intentOf(input), lean = it.leanTarget || 0;
    if (lean * s.kept < 0 || Math.abs(lean) < 0.2) s.kept = 0;
    if (moves && (moves.foot || moves.move)) { s.late = RIDE.late; if (it.kickUrgency > 0.3) s.kept = (lean < 0 ? -1 : 1) * Math.max(Math.abs(s.kept), it.kickUrgency); }
  }

  /** One tick on the wheels. input is what rider.js leaves of the player's: it counts while a foot is off the board, otherwise the player's own does. */
  function step(input) {
    if (s.swing) { swing(); return; }
    take(); const y0 = bs.y, whole = raw || input, foot = moves && moves.foot, busy = moves && (moves.foot || moves.move), keys = !whole.intent, u = course.look(bs.x, bs.z, bs.h);
    course.tell(bs.y, s.lift); env.wet = u.wet ?? 0; env.loose = s.loose; env.grip = u.grip ?? 1; env.drag = foot ? 0 : u.drag ?? 0; env.uneven = u.rough > 0; env.fine = foot ? 0 : u.fine ?? 0; env.offRoad = !(u.paved ?? u.onRoad) && !foot; // pushing, the grass hardly holds him
    const rails = env.grooves = course.grooves && !(moves && moves.move) /* popping or in a manual his front wheels are up */ ? course.grooves(bs.x, bs.z) : null, x0 = bs.x, z0 = bs.z, c0 = cos(bs.psi), n0 = sin(bs.psi);
    let it = intentOf(whole); const steer = clamp(whole.intent ? it.leanTarget || 0 : (whole.steer || 0) / 127, -1, 1); if (!foot) turnSlow(steer);
    if (busy) it = { ...it, leanTarget: clamp(input.steer / 127, -RIDE.tilt, RIDE.tilt), heightTarget: RIDE.easy, foreAftTarget: 0.14, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: 0, footBrake: 0, push: 0 };
    else if (moves?.grab) it = { ...it, push: 0, heightTarget: Math.min(it.heightTarget, RIDE.low), gloveIntent: 0, ...(PULL.on ? { grab: moves.grab, grabbed: clamp(moves.grabT / RIDE.reach, 0, 1) } : null) }; // low enough to reach the board, and a hand that holds it is not on the road
    else if (it.push) it = { ...it, push: 0 };
    if (!busy && s.late > 0) { // both feet are on the board and the board is on the road again: a swipe that still stands counts now
      const lands = sim.bio.s.unweight < -RIDE.heavy || sim.bio.s.hComV < -RIDE.drop; if (!lands) s.late--; if (wish.side) s.late = 0;
      else if (lands) { if (it.kickUrgency > 0.3) s.kept = ((it.leanTarget || 0) < 0 ? -1 : 1) * Math.max(Math.abs(s.kept), it.kickUrgency); it = { ...it, kickUrgency: 0, twistTarget: 0 }; } // he takes up the landing first, then he kicks
      else if (whole.btn & BTN.SLIDE && Math.abs(it.leanTarget || 0) > 0.3) { const k = Math.max(it.kickUrgency, Math.abs(s.kept), RIDE.kick); it = { ...it, kickUrgency: k, twistTarget: it.leanTarget < 0 ? 0.85 * k : -0.85 * k }; s.late = 0; }
      if (!s.late) s.kept = 0;
    }
    s.steer0 += (steer - s.steer0) * 0.35;
    readWish(wish, it, bs.speed); if (keys && !(whole.btn & BTN.SLIDE)) endWish(wish); // a thumb starts a slide with a swipe; on the keys it lasts as long as the key is held
    const vx = bs.vx, vz = bs.vz;
    sim.stepIntent(sense(it, wish, sim.bio.s, bs), env); bs.round = wish.angle; if (foot && !bs.speed && (vx || vz)) { bs.vx = vx; bs.vz = vz; bs.speed = Math.sqrt(vx * vx + vz * vz); } if (rails) bumpOver(rails, x0, z0, c0, n0); const wall = rails ? sim.board.held * (bs.fakie ? -1 : 1) : 0; s.caught = leaning(s.caught, steer, wall, bs.speed); s.rub += (Math.min(1, 2 * Math.abs(wall)) - s.rub) * 0.2; if (!rails && s.rub < 1e-3) s.rub = 0; give(); // the simulation stops a board that creeps; not one that a leg has just begun to shove
    const vy = (bs.y - y0) / DT;
    /* A bump lifts the board, not him: his body goes on as it went and his knees take it up. What reaches him is what his legs then push. The street's own bends are long, and lift him with it. */
    const back = DT / 4, x = bs.x - bs.vx * back, z = bs.z - bs.vz * back, c = cos(bs.psi), n = sin(bs.psi), { lf, lr } = sim.hw, laid = (l) => { const q = course.look(x + l * c, z + l * n, bs.h); shake += (q.shake || 0) / 2; return q.bump || 0; }; let shake = 0; // where the wheels were when the board's height was read: it is the mean of theirs
    const rise = (laid(lf) + laid(-lr)) / 2 * bs.speed, all = rise + shake * bs.speed, riseV = (all + s.rise) / 2, up = riseV - s.riseV; s.rise = all; s.riseV = riseV; s.loose = rise ? 1 : Math.max(RIDE.shaken * (u.rough || 0), s.loose - RIDE.firm * DT); if (up) sim.bio.s.hComV -= up;
    s.lift = clamp((vy - s.gvy - up) / DT, -6, 12); s.gvy = vy;
  }

  /** The wheels carry nobody: his lean and twist go, and so does what the wheels remember. */
  function loosen() {
    const b = sim.bio.s, f = RIDE.fade; for (const k of ['thetaLat', 'thetaLatV', 'thetaLon', 'thetaLonV', 'lonErr', 'tipLon', 'tipLat', 'yOut', 'yOutV', 'psiPelvis', 'wPelvis', ...(CHEST.on ? [] : ['psiUpper']), 'wUpper', 'armSide', 'armSideV', 'balFelt', 'balanceErr', 'risk', 'leanFilt', 'kickPulse', 'unweight', 'latDes', 'xComV', 'footRollTorque', 'footRollTorqueF', 'footRollTorqueR', 'footYawTorque', 'swingA', 'swingAV', 'swingS', 'swingSV', 'xCom', ...(KNEES.on ? ['hipX', 'hipXV', 'kneeF', 'kneeFV', 'kneeR', 'kneeRV', 'hipT', 'hipOff', 'hipGo', 'feltF', 'feltR'] : [])]) b[k] *= f; b.share += (0.5 - b.share) * (1 - f);
    b.gloveLoad = 0; for (const k of ['phiF', 'phiFV', 'phiR', 'phiRV', 'tilt', 'deltaF', 'deltaR', 'latA', 'lonA', 'eFL', 'eFR', 'eRL', 'eRR', 'mFL', 'mFR', 'mRL', 'mRR', 'fxBoard', 'fyBoard', 'tauYaw', 'uFL', 'uFR', 'uRL', 'uRR']) bs[k] *= f; endWish(wish); wish.far = wish.angle = bs.round = 0; s.steer0 *= f; s.lift = s.rise = s.riseV = s.loose = s.caught = s.rub = 0;
  }

  function show(out) { const own = s.own; take(); s.own = own; out.on = s.on; sim.show(out); out.light = s.light; out.push = s.push; out.round = bs.round; /* to the right of the nose, as slide.js has it */ out.slideV = s.r; return out; }

  const n1 = sim.save().length, n2 = KEYS.length, W = Object.keys(wish);
  return {
    s, opt, place, step, show, loosen, refresh, /** After the simulation was put somewhere from outside (tools/play/watch.mjs). */ read: give, heels: () => onHeels(s, opt.stance),
    asked, bind(m) { moves = m; },
    shove: (hard, v, back, swing) => legPush(hard, v, back, sim.bio.cfg.mass, clamp(sim.bio.cfg.strength, 0.5, 1.6), opt.top, swing),
    save() { const out = new Float64Array(n1 + n2 + W.length); sim.save(out.subarray(0, n1)); keep.save(out.subarray(n1, n1 + n2)); W.forEach((k, i) => { out[n1 + n2 + i] = wish[k]; }); return out; },
    load(a) { sim.load(a.subarray(0, n1)); keep.load(a.subarray(n1, n1 + n2)); W.forEach((k, i) => { wish[k] = a[n1 + n2 + i]; }); },
  };
}
