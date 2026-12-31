/* The realistic simulation (sim2.js) as the player's skater, in the shape of skater/player.js (docs/game/CONTRACTS.md section 6). On by itself on beta, off with ?feat=-sim2. No DOM, deterministic.
     sim2.js    four wheels and a body with weight: carving, sliding, spinning round
     ride2.js   lets rider.js stand on it, so pushing, ollies, flips, manuals, the pivot, crests, walls, walking and falls are the ones of the live page
     here       which parts he rides, and what happened as the game's events and points */
import { PI, cos, sin, atan2, clamp, wrap } from '../core/dmath.js';
import { DT, STATE, BTN, EV } from '../core/const.js';
import { HASH0, hashNum } from '../core/hash.js';
import { announce, nearestCar, BAIL } from '../sim/body.js';
import { driftState, startDrift, endDrift, burstPush } from '../sim/drift.js';
import { T, TRICKS, spinTrick, heldPoints, speedPoints } from '../sim/tricks.js';
import { HELD as PAID, DRIFT } from '../sim/points.js';
import { createVehicle } from '../sim/vehicle.js';
import { createStreet } from './street.js';
import { createSim2, isSlide } from './sim2.js';
import { CAUGHT } from './groove.js';
import { createRide, LEG } from './ride2.js';
import { createRider, MOVE, FOOT, RIDER } from './rider.js';
import { PRESETS, applySliders } from './hardware.js';
import { specOf, packOwn, unpack, sameBut, setIn, KEPT } from './workshop.js';
import { USED, WORN_AT } from './warm_wheels.js';
import { WEAR, EACH, MORE as ONE_FLAT, STOPPED, COARSE } from './wheel_wear.js';
import { freshWish, goRound } from './slide_sense.js';
import { aeroForOutfit } from '../open/gear.js';
import { createPose } from '../render/pose.js';
import { createGraze } from './graze.js';
import { createFallen } from './fallen.js';
import { woodOf, drawnSag } from '../render/bent.js';
import { MORE, FALL_AT, dress as putOn, blend, packPhysics, packStand, packGraze } from './player.js';

export { MORE, blend };

/** dress() of player.js. The page draws everybody from the figure, never from body.s, and a figure does not say whose it is: here they all steady themselves with their arms in the air (pose.js, feelAir). */
export function dress(p, style = null) {
  putOn(p, style); if (p.free) p.free.steady = true; return p;
}

// @sec: hardware preset bridge & figure packing
const BOARD_PRESETS = [PRESETS.cruiser, PRESETS.freeride, PRESETS.ryan_zm1]; // by s.ride (0 plain, 1 kick, 2 race)
const CAUSE = [0, BAIL.WOBBLE, BAIL.LANDING, BAIL.LANDING, BAIL.WOBBLE, BAIL.WALL, BAIL.CAR, BAIL.LANDING]; // by WHY in rider.js
const down = (move) => move === MOVE.FALL || move === MOVE.UP;

/** Pack drawing fields into s.figure identically to skater/player.js so dress(), clips, and interpolation work seamlessly. */
function packFigure(p, o) {
  const SOLO = ['bank', 'astray', 'deep', 'near', 'pop', 'push', 'risk', 'turn'];
  for (let i = 0; i < SOLO.length; i++) o[i] = p[SOLO[i]] || 0;
  const f = p.free;
  let k = SOLO.length;
  o[k++] = f.off; o[k++] = f.down; o[k++] = f.hold;
  o[k++] = f.at[0]; o[k++] = f.at[1]; o[k++] = f.trunk;
  o[k++] = f.hip === null ? 0 : 1; o[k++] = f.hip || 0;
  for (const q of f.feet) for (let i = 0; i < 6; i++) o[k++] = q[i];
  for (const q of f.hands) for (let i = 0; i < 3; i++) o[k++] = q[i];
  for (let i = 0; i < 7; i++) o[k++] = p.deckAt[i];
  o[k++] = p.tilt || 0;
  o[k++] = p.grab || 0;
}

/** createBody(world, 'skater' | 'bus' | 'car') backed by sim2 (4-wheel board_sim + 10-DOF biomech). */
export function createBody(world, kind = 'skater', { falls = false } = {}) {
  if (kind !== 'skater') return createVehicle(world, kind);

  const course = createStreet(world);
  // Default to Ryan's ZM-1 setup on custom downhill tracks, or match s.ride dynamically in tune()
  const sim = createSim2(course, { hardware: PRESETS.ryan_zm1, gloveMaxFrac: 0.24, gloveMu: 0.18 });

  const d = {
    ...driftState(),
    turned: 0, peak: 0, thrown: 0, style: 0, sit: 0, sitV: 0, wasted: 0, press: 0, low: 0,
    spinDir: 0, sh: 0, letGo: false, hung: false, late: false, spun: false, more: false,
    speed: 0, fakie: false, stance: 1, node: -1, h: 0,
    on: false, manT: 0, missT: 0, gesture: 0, prevBtn: 0, toldState: STATE.STOPPED, toldBoost: false,
    vx: 0, vz: 0,
    foot: 0,
    // Cached hardware signature so setHardware only runs when sliders/board actually change
    hwRide: -1, hwTrucks: -1, hwReb: -1, hwSlick: -1, hwPreset: 0,
  };
  const D_KEYS = Object.keys(d);
  const wish = freshWish(); // the slide he is asked for
  const ride = createRide(course, sim, wish), r = createRider(course, {}, () => ride), input1 = { steer: 0, thr: 0, btn: 0 };
  ride.bind(r.m); r.opt.falls = 0; // he is never thrown off for being off balance in a slide: parked by George
  const fallen = r.opt.fallen = falls ? createFallen(course) : null; // his falls: a body with weight that tries to save itself
  const graze = createGraze(world);
  const PRESET_LIST = [null, 'ryan_zm1', 'adrien_ap1', 'freeride', 'cruiser'];

  const s = {
    x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, vAir: 0, gvy: 0,
    lean: 0, pitch: 0, bank: 0, tilt: 0, yaw: 0, slide: 0, fakie: false,
    onRoad: false, node: -1, edge: -1, state: STATE.STOPPED, trick: 0,
    get boost() { return null; }, set boost(v) {},
    burst: 0, stance: 1, slick: 0.25, strength: 1, skill: 0.55, damp: 1, arms: 0.5, safeT: 0, btn: 0, pushTop: LEG.top,
    trucks: 0.45, rebound: 0.7, ride: 2, // default to Race (Ryan ZM-1) for sim2 playground; Wardrobe sliders override live!
    charge: 0, chargeLvl: 0, flip: 0, grab: 0, spin: 0, kick: 0, kickF: 0, crouch: 0,
    bal: 0, dab: 0, airbrake: 0, foot: -1, mongo: 0, move: undefined, afoot: false,
    rawSlide: true,
    check: { n: 0, hand: 0, up: 0, wide: 0, round: false }, // the slide he is in or was in last (noteSlide)
    body: createPose(),
    free: null,
    deckAt: null, wood: null, bent: 0,
    bio: null,
    figure: new Float32Array(MORE),
  };

  /* a board he built himself (workshop.js) and what he weighs, as numbers, so that a saved ride keeps them: [lb or 0, 1 with a board, the board]. null: a ready-made board under the rider it was measured with */
  let own = null;
  let emit = () => {};
  const car = {};
  const trick = (id, pts) => { if (pts > 0) emit(EV.TRICK, id, pts); };

  /** Sync wardrobe sliders, rider clothing aerodynamics, optional named real-gear preset, & traits into sim2. */
  let shod = true; // are other wheels to be put on with the next hardware?
  function tune() {
    sim.bio.cfg.stance = r.opt.stance = s.stance === -1 ? -1 : 1;
    sim.bio.cfg.strength = clamp(s.strength || 1, 0.4, 2.2); sim.bio.cfg.damp = clamp(s.damp || 1, 0.4, 2.6);
    r.opt.top = clamp(s.pushTop || LEG.top, 3, 15);
    sim.bio.cfg.skill = clamp(s.skill, 0, 1);
    sim.bio.cfg.arms = clamp(s.arms, 0, 1);
    if (s.kit !== undefined) { // null: nobody's clothes count
      const aero = aeroForOutfit(s.kit);
      sim.bio.cfg.tuckCdA = aero.tuckCdA;
      sim.bio.cfg.standCdA = aero.standCdA;
    }
    const rideIdx = clamp(Math.round(s.ride ?? 2), 0, BOARD_PRESETS.length - 1);
    const presetIdx = s.preset ? Math.max(0, PRESET_LIST.indexOf(s.preset)) : 0;
    if (rideIdx !== d.hwRide || s.trucks !== d.hwTrucks || s.rebound !== d.hwReb || s.slick !== d.hwSlick || presetIdx !== d.hwPreset) {
      d.hwRide = rideIdx; d.hwTrucks = s.trucks; d.hwReb = s.rebound; d.hwSlick = s.slick; d.hwPreset = presetIdx;
      const presetKey = PRESET_LIST[presetIdx];
      let spec, build = null;
      if (own && own[1]) {
        build = unpack(own.slice(2)); spec = specOf(build, own[0] || undefined);
        if (own[1] === 2) spec.wheels.section.fresh = true; // these don't wear (wheel_wear.js)
      } else if (presetKey && PRESETS[presetKey]) {
        spec = PRESETS[presetKey];
      } else {
        const base = BOARD_PRESETS[rideIdx];
        spec = (rideIdx === 2 && Math.abs(s.trucks - 0.45) < 0.03 && Math.abs(s.rebound - 0.7) < 0.03 && Math.abs(s.slick - 0.25) < 0.03)
          ? base
          : applySliders(base, { trucks: s.trucks, rebound: s.rebound, slick: s.slick });
      }
      const on = shod ? null : sim.board.used.slice(), hw = sim.setHardware(spec); if (on) sim.board.used.set(on); shod = false; s.wood = build ? woodOf(build, spec.deck.ride, hw) : null; // setHardware puts on the wheels as the board's numbers have them
      sim.bio.cfg.mass = (own && !own[1] && own[0] * 0.45359237) || hw.riderMassRef || 75;
    }
  }

  /* Wherever he is set down, after a fall or by a Reset, he stands on the wheels he rode there: their wear and their inner warmth stay. A run starts with a body of its own, so with fresh ones. */
  function putDown(x, z, h, speed) { const used = sim.board.used.slice(); for (let i = 0; i < 4; i++) used[WORN_AT + i * EACH + STOPPED] = 0; r.place(x, z, h, speed); sim.board.used.set(used); }

  /** Back on the street, facing downhill. */
  function respawn() {
    const nr = course.nearest(ride.s.x, ride.s.z); if (!nr) return;
    course.tell(undefined, 0); const tx = nr.tx ?? 1, tz = nr.tz || 0, way = course.y(nr.x + tx * 6, nr.z + tz * 6) <= course.y(nr.x - tx * 6, nr.z - tz * 6) ? 1 : -1;
    putDown(nr.x, nr.z, atan2(tz * way, tx * way), 0); stand(); hear('back', 0, 0);
  }
  /** One foot on the road, waiting for a push. */
  function stand() { const m = r.m; m.foot = FOOT.REST; m.ft = 1; m.off = 1; m.safe = RIDER.safe; }

  /** What rider.js says happened, as the game's events and points. */
  function hear(what, a, b) {
    const v = ride.s.speed, m = r.m;
    if (what === 'jump') emit(EV.JUMP, a, b);
    else if (what === 'fall') { d.on = false; d.holdT = d.driftPts = d.manT = 0; emit(EV.BAIL, v, CAUSE[a]); }
    else if (what === 'wall') emit(EV.WALL_HIT, a, 0);
    else if (what === 'car') { d.missT = 90; emit(EV.CAR_HIT, a, b); }
    else if (what === 'back') { d.on = false; d.holdT = d.driftPts = d.manT = 0; emit(EV.RESPAWN, 0, 0); }
    else if (what === 'land') {
      emit(EV.LAND, a, b);
      const k = b ? 1 : 0.5, spun = m.popped ? spinTrick(m.half) : 0, pay = (id) => trick(id, speedPoints(TRICKS[id].pts * k, v));
      if (m.did > 0) pay(m.did);
      if (spun) pay(spun);
      if (!m.popped) { if (m.fly >= 24) trick(T.BIG_AIR, speedPoints((TRICKS[T.BIG_AIR].pts + m.fly * PAID.air) * k, v)); } else if (!(m.did > 0) && !spun) pay(T.OLLIE);
    }
  }

  /** Cars that only just missed him. */
  function nearMiss(cars) {
    const q = ride.s, m = r.m;
    if (d.missT > 0) { d.missT--; return; }
    if (!cars || !cars.n || q.speed <= 6 || m.safe || down(m.move) || (m.move === MOVE.AIR && m.A > 1.5)) return;
    nearestCar(cars, q.x, q.z, RIDER.wide0, q.vx, q.vz, car);
    if (car.i < 0 || car.gap < 0 || car.gap >= 0.9) return;
    const i = car.i, x = q.vx - cars.speed[i] * cos(cars.h[i]), z = q.vz - cars.speed[i] * sin(cars.h[i]);
    if (x * x + z * z > 36) { d.missT = 90; trick(T.NEAR_MISS, speedPoints(TRICKS[T.NEAR_MISS].pts, q.speed)); }
  }

  function updateDrifts() {
    const bs = sim.s;
    const sliding = r.m.move === MOVE.RIDE && !r.m.foot && bs.speed > 2.5 && isSlide(bs, d.on);
    d.speed = bs.speed;
    d.node = s.node;
    if (!sliding && !d.on) {
      if (d.linkT > 0) d.linkT--;
      d.h = bs.h;
      return;
    }
    if (sliding && !d.on) {
      d.low = s.low;
      d.stance = s.stance;
      d.fakie = bs.fakie;
      startDrift(d, bs.slide >= 0 ? 1 : -1, true);
      d.on = true;
      d.h = bs.h;
    }
    if (sliding) {
      const a = Math.abs(bs.slide);
      d.holdT++;
      d.peak = Math.max(d.peak, a * 1.15);
      d.turned = bs.turned;
      d.fakie = bs.fakie;
      d.driftTurn += wrap(bs.h - d.h);
      if (d.node >= 0) {
        let paid = false;
        for (let i = 0; i < 8; i++) if (d['paid' + i] === d.node + 1) paid = true;
        if (!paid) d.driftNode = d.node + 1;
      }
      if (a > 0.2) d.driftPts += Math.min(a, 1) * bs.speed * bs.speed * DRIFT.rate;
    } else {
      d.turned = bs.turned;
      endDrift(d, false, trick); d.on = false; // paid when it ends however it ends, except in a fall (hear)
    }
    d.h = bs.h;
  }

  /* What the slide he is in has been, for the lessons (ui/lessons.js), in ticks so that a slow phone counts the same. n: ticks of it; hand, up: with his hand on the road, stood up;
     wide: the furthest the board went across (rad); round: it came round into switch. A new one for every slide, and it keeps what it says after the slide. Nothing rides by it, so no save holds it. */
  function noteSlide(was) {
    if (s.state !== STATE.SLIDE) return;
    if (was !== STATE.SLIDE) s.check = { n: 0, hand: 0, up: 0, wide: 0, round: false };
    const c = s.check, b = sim.bio.s; c.n++; if (b.gloveLoad > 5) c.hand++; if (b.hCom > 0.72) c.up++; c.wide = Math.max(c.wide, Math.abs(sim.s.slide)); c.round ||= !!sim.s.turned;
  }

  /** Fill body.s from the ride. */
  function show(still = false) {
    const bs = sim.s, b = sim.bio.s, m = r.m, u = course.look(ride.s.x, ride.s.z, ride.s.h), air = m.move === MOVE.AIR, riding = m.move === MOVE.RIDE && m.foot !== FOOT.REST;
    r.show(s); s.on = d.on; s.free.steady = true; // his arms steady him in the air (pose.js, feelAir)
    const phys = s.bio; if (m.move !== MOVE.RIDE && !(m.move === MOVE.PIVOT && m.t < 3)) s.bio = null; // (letting go of the thumb nearly standing asks for a pivot for one tick: he doesn't jump up and down again for it) nobody is on the wheels, so the simulation says nothing about his body: the drawing goes by where rider.js has his feet and weight
    else { // with a foot off the deck his height counts from standing easy, as rider.js means it, and his weight is where rider.js puts it; reaching for the tail he sits back over it
      const w = s.free.off, back = Math.max(w, s.grab === T.TAIL ? 1 : 0); s.deep += (clamp(ride.s.low, 0, 1) - s.deep) * w; s.low += (ride.s.low - s.low) * w; s.bio.xCop -= (s.bio.xCop + 0.15 * (1 - w)) * back;
    }
    s.onRoad = !!u.onRoad; s.edge = u.edge; s.node = u.node;
    s.air = air || m.move === MOVE.FALL ? Math.max(0, m.A) : 0; s.vAir = air ? m.vA : m.vy; s.gvy = m.gvy;
    s.state = down(m.move) ? STATE.BAIL : air ? STATE.AIR : m.move === MOVE.MANUAL ? STATE.MANUAL : m.foot === FOOT.REST ? (d.gesture ? STATE.BLOCKING : STATE.STOPPED) : d.on ? STATE.SLIDE : STATE.RIDE;
    s.gesture = s.state === STATE.BLOCKING ? d.gesture : 0;
    s.slideDir = d.slideDir; s.linkT = d.linkT; s.driftPts = d.on ? d.driftPts : 0; s.edging = s.on;
    s.load = 0.8 + 0.2 * (s.near || 0);
    // How near he is to where nothing brings him back over the board. Leaning on his hand deep in a slide is no wobble.
    const tip = bs.speed > 4 ? Math.max(Math.abs(b.tipLat), Math.abs(b.tipLon)) : 0;
    s.wobble = riding ? clamp((tip - 0.6) * 1.2, 0, 1) : 0;
    s.rail = riding ? clamp(ride.s.caught / CAUGHT.ticks, 0, 1) : 0; if (riding && ride.s.rub) { s.wobble = Math.max(s.wobble, s.rail); s.load = Math.max(s.load, 0.8 + 0.2 * Math.max(ride.s.rub, s.rail)); } // caught in a groove he feels it before it throws him: the picture shakes, the wheels scrape
    s.harsh = sim.hw.wheel.onRough; // how hard these wheels ride where the road is rough, 1 for usual ones: for the camera's shake and the sound
    { const to = s.wood && riding ? drawnSag(s.wood, sim.bio.flex.z) : 0; s.bent = still || riding ? to : s.bent * 0.7; } // the deck he sees give: m under his feet. Off his feet it springs back. Drawing only, no save holds it
    if (own && own[1]) wheelsNow(); else { s.rolls = null; s.flats = 0; }
    s.tuck = riding ? clamp((0.58 - b.hCom) / 0.14, 0, 1) : 0;
    s.airbrake = riding && !m.foot ? clamp((b.hCom - 0.84) / 0.12, 0, 1) : 0;
    s.carve = s.sh = clamp(b.thetaLat / 0.75, -1.5, 1.5);
    s.bal = m.move === MOVE.MANUAL ? clamp(m.bal, -1, 1) : 0;
    s.popped = air && m.popped; s.letGo = false; s.boosting = s.burst > 0; s.safeT = m.safe; s.downT = 0; s.next = null; s.btn = m.btn; s.mongo = m.foot ? m.mongo : 0;
    s.peak = d.on ? d.peak : 0;
    d.vx = s.vx = ride.s.vx; d.vz = s.vz = ride.s.vz;
    if (fallen) { fallen.pack(s.figure, FALL_AT, s.x, s.z); s.hurt = fallen.hurt; }
    feet(still); packFigure(s, s.figure); packPhysics(phys, !!s.bio, s.figure); packStand(sim.hw.feet, s.figure);
  }

  /** rider.js has a foot on the board at once when he pops or steps off in the middle of a push. Here it comes there in a few ticks. Drawing only, so no save holds it.
      still: he was put there, nothing is behind. */
  const seen = [0, 1].map(() => ({ at: [0, 0, 0], late: [0, 0, 0] })), long = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
  function feet(still) {
    const on = sim.hw.feet, half = on ? on.half : 0.26, mid = on ? on.mid * (s.fakie ? -1 : 1) : 0;
    /* rider.js knows only the usual places, 0.26 m from the middle. On a board where he stands elsewhere a foot goes home to there instead: all of the difference while the board is under both feet, less the further to the side or along a foot is from its place */
    if (on) { const move = r.m.move, both = move === MOVE.AIR || move === MOVE.MANUAL || move === MOVE.PIVOT || move === MOVE.POP; s.free.feet.forEach((f, i) => { if (!f[5]) return; const was = i ? -0.26 : 0.26, d = clamp(1 - long(f[0] - was, 0, f[2]) / 0.24, 0, 1); f[0] += (mid + (i ? -half : half) - was) * (both ? 1 : d * d * (3 - 2 * d)); }); }
    s.free.feet.forEach((f, i) => {
      const w = f[5], o = seen[i].late, p = seen[i].at, at = [f[0] * w + (mid + (i ? -half : half)) * (1 - w), f[1] * w, f[2] * w]; // off the board or not, from the same place
      const far = long(at[0] - p[0], at[1] - p[1], at[2] - p[2]) > 0.25 + long(...o); for (let n = 0; n < 3; n++) { o[n] = still ? 0 : far ? (p[n] - at[n]) * 0.8 : Math.abs(o[n]) < 0.002 ? 0 : o[n] * 0.8; p[n] = at[n] + o[n]; }
      if (o[0] || o[1] || o[2]) { f[0] = p[0]; f[1] = p[1]; f[2] = p[2]; f[5] = 1; }
    });
  }

  function place(x, z, h, speed = 0) {
    tune(); putDown(x, z, wrap(h), speed); if (speed <= 0.3) stand();
    r.m.safe = 0; d.on = false; d.holdT = d.driftPts = d.linkT = d.manT = d.gesture = d.foot = 0; s.burst = 0; graze.clear(); show(true); packGraze(graze.out, s.figure);
  }

  function step(input, env, emitFn = () => {}) {
    const stood = s.state; emit = emitFn; tune(); ride.refresh();
    const bs = sim.s, m = r.m, q = ride.s, btn = input.btn || 0, pressed = btn & ~m.btn, was = m.move;
    if (pressed & BTN.RESPAWN) { m.btn = btn; respawn(); m.btn = btn; show(true); emit = () => {}; return; }
    // The thumb drew a U (ui/thumb.js): the slide he is in goes the whole way round. A full circle (with BOOST): and round once more.
    if (pressed & BTN.TRICK && btn & BTN.SLIDE && !(btn & BTN.HOLD) && was === MOVE.RIDE) goRound(wish, (input.steer || 0) < 0 ? -1 : 1, bs.slide, bs.fakie, !!(btn & BTN.BOOST));
    if (s.vx !== d.vx || s.vz !== d.vz) { q.vx = s.vx; q.vz = s.vz; } // a slipstream pulled at him
    m.safe = s.safeT;
    if (env && env.wetMinute != null) world.minute = env.wetMinute;
    if (pressed & BTN.HORN && !(btn & BTN.HOLD)) emit(EV.HORN, -1, 0); // with HOLD it is AFOOT (rider.js)
    if (s.burst > 0) { s.burst--; if (was === MOVE.RIDE && !q.on) { const a = burstPush(q.speed) * DT; q.vx += cos(q.h) * a; q.vz += sin(q.h) * a; } }
    input1.steer = input.steer || 0; input1.thr = input.thr || 0; input1.btn = btn;
    if (d.gesture && (Math.abs(input1.steer) > 2 || btn & BTN.GRAB)) d.gesture = 0;
    const cars = env && env.cars, manual = was === MOVE.MANUAL ? m.t : 0, grab = m.grab, grabT = m.grabT;
    if (fallen) fallen.low = clamp(sim.bio.s.hCom - 0.08, 0.42, 0.86); ride.asked(input); r.step(input1, null, cars, hear);
    const rolls = m.move === MOVE.RIDE || m.move === MOVE.MANUAL || m.move === MOVE.POP || m.move === MOVE.PIVOT;
    if (!rolls || m.foot === FOOT.REST) ride.loosen();
    q.own = was !== MOVE.RIDE || m.move !== MOVE.RIDE || m.foot === FOOT.REST; // rider.js had his body, so the simulation takes it over from there
    if (grab && m.grab !== grab && !down(m.move)) trick(grab, heldPoints(grab, grabT, q.speed));
    if (m.foot === FOOT.DOWN && d.foot !== FOOT.DOWN) emit(EV.PUSH, q.speed, m.kf);
    d.foot = m.foot; if (m.foot !== FOOT.REST) d.gesture = 0;
    if (was === MOVE.MANUAL && m.move !== MOVE.MANUAL && !down(m.move)) trick(T.MANUAL, heldPoints(T.MANUAL, manual, q.speed));
    nearMiss(cars); show(); updateDrifts();
    s.on = s.edging = d.on; if (s.state === STATE.RIDE || s.state === STATE.SLIDE) s.state = d.on ? STATE.SLIDE : STATE.RIDE;
    s.driftPts = d.on ? d.driftPts : 0; s.slideDir = d.slideDir; s.linkT = d.linkT; noteSlide(stood);
    packGraze(graze.step(s, m.safe ? null : cars, m.move === MOVE.RIDE && !m.foot && s.state === STATE.RIDE && !s.grab), s.figure); // drawing only: nothing here is in save() or hash()
    s.toldState = d.toldState; s.toldBoost = d.toldBoost; announce(emit, s); d.toldState = s.toldState; d.toldBoost = s.toldBoost;
    emit = () => {};
  }

  /** 1 palm, 2 finger, 0 stop: only standing still. */
  function block(gesture) {
    if (gesture && r.m.foot === FOOT.REST) { d.gesture = gesture; s.state = STATE.BLOCKING; s.gesture = gesture; return true; }
    if (!gesture) { d.gesture = 0; if (s.state === STATE.BLOCKING) { s.state = STATE.STOPPED; s.gesture = 0; } }
    return false;
  }

  // Bit-exact save / load / hash over the ride + adapter state + tunable fields
  const OWN = ['stance', 'slick', 'burst', 'vx', 'vz', 'safeT', 'strength', 'skill', 'damp', 'arms', 'trucks', 'rebound', 'ride', 'pushTop'];
  const bools = D_KEYS.map((k) => typeof d[k] === 'boolean');
  const [n1, n2] = r.save().map((a) => a.length);
  const LEN = n1 + n2 + D_KEYS.length + OWN.length;

  /* A ride on an own board ends with that board's numbers and how far his feet have pressed its deck down (`flex` in biomech.js), then what the ride has done to its wheels: how warm they are (warm_wheels.js), how worn and where flat (wheel_wear.js), and three empty places. Rides kept before 2026-12-31 lack all of it, those of that day have the feet or the feet and the warmth. The empty places are there so that no two of these lengths are alike (tests_js/game/wheel_wear.test.mjs). */
  const DOWN = 2, WARM = DOWN + WORN_AT, MORE_OWN = DOWN + USED + 3, EDGES = 6, BY_EDGE = DOWN + WORN_AT + 4 * EDGES + 3, BY_STRIP = DOWN + WORN_AT + 4 * ONE_FLAT + 1 + 3, KEPT_ENDS = new Map(KEPT.flatMap((n, i) => [[n + MORE_OWN, MORE_OWN], ...(i < 8 ? [[n + BY_STRIP, BY_STRIP]] : []), ...(i < 7 ? [[n + BY_EDGE, BY_EDGE]] : []), ...(i < 6 ? [[n + WARM, WARM]] : []), ...(i < 5 ? [[n + DOWN, DOWN]] : []), ...(i < 4 ? [[n, 0]] : [])]));
  const DOWNED = fallen ? fallen.SIZE : Infinity; // while he is down in a fall of fallen.js that comes last of all; it is longer than everything of a board together
  function save(out = new Float64Array((own ? LEN + own.length + MORE_OWN : LEN) + (fallen && fallen.on ? DOWNED : 0))) {
    if (fallen && fallen.on) fallen.save(out, out.length - DOWNED);
    const [a, b] = r.save(); out.set(a, 0); out.set(b, n1); let k = n1 + n2;
    for (const f of D_KEYS) out[k++] = +d[f];
    for (const f of OWN) out[k++] = s[f];
    if (own) { out.set(own, k); k += own.length; out[k++] = sim.bio.flex.z; out[k++] = sim.bio.flex.v; out.set(sim.board.used, k); }
    return out;
  }

  function load(a) {
    const lies = a.length >= LEN + DOWNED; if (lies) { fallen.load(a, a.length - DOWNED); a = a.subarray(0, a.length - DOWNED); } else if (fallen) fallen.stop();
    const end = KEPT_ENDS.get(a.length - LEN - 2); if (a.length !== LEN && end === undefined) throw new Error(`player2.load: expected ${LEN}, got ${a.length}`);
    r.load([a.subarray(0, n1), a.subarray(n1, n1 + n2)]); let k = n1 + n2;
    D_KEYS.forEach((f, i) => { d[f] = bools[i] ? a[k++] !== 0 : a[k++]; });
    const put = () => OWN.forEach((f, i) => { s[f] = a[k + i]; });
    const at = a.length - (end || 0); own = a.length > LEN ? Array.from(a.subarray(LEN, at)) : null; s.preset = PRESET_LIST[d.hwPreset] || null;
    put(); d.hwRide = -1; shod = true; tune(); // force hardware re-sync on load
    course.tell(ride.s.y, r.m.lift); show(true); put(); sim.bio.flex.z = end ? a[at] : 0; sim.bio.flex.v = end ? a[at + 1] : 0; if (end >= WARM) sim.board.used.set(a.subarray(at + DOWN, at + (end === MORE_OWN ? DOWN + USED : WARM))); if (end === BY_EDGE || end === BY_STRIP) for (let i = 0, n = end === BY_EDGE ? EDGES : ONE_FLAT; i < 4; i++) sim.board.used.set(a.subarray(at + WARM + i * n, at + WARM + (i + 1) * n), WORN_AT + i * EACH); /* kept when wear had two edges and no strips, or one flat a wheel */ // one kept before wheels wore keeps those of its board
  }

  function hash() {
    let h = HASH0;
    for (const v of save()) h = hashNum(h, v);
    return h;
  }

  const wheelsOf = (o) => (o && o[1] ? JSON.stringify(unpack(o.slice(2)).wheels) : '');
  /** name: a ready-made board, null for the sliders. mine: { build, lb }, a board of his own and his weight; either may be missing. */
  function setPreset(name, mine = null) {
    const next = packOwn(mine), plain = (name && PRESETS[name]) ? name : null, ownBoth = !!(next && own && next[1] && own[1]), worn = ownBoth && alike(mine.build.worn);
    if (worn && plain === s.preset && sameBut(next, own)) return; // what he rides already, worn as far as he has worn it: nothing is mounted anew, so a run on it stays whole
    const kept = ownBoth && setIn(next) === setIn(own) && wheelsOf(next) === wheelsOf(own) ? sim.board.used.slice() : null; // another deck or other trucks keep the wheels, warm as they are
    own = next; s.preset = plain; shod = true;
    d.hwPreset = -1;
    tune();
    if (kept) sim.board.used.set(worn ? kept : kept.subarray(0, 4)); // told that they are worn otherwise, that counts, and only the warmth stays
    else { const b = sim.board.s; b.tFL = b.tFR = b.tRL = b.tRR = b.cFL = b.cFR = b.cRL = b.cRR = 0; } // other wheels, or a new set of the same, are cold
    show();
  }

  /* his four wheels for the drawing and the sound, front left, front right, rear left, rear right: where they are from the middle of the board (m), what is left of them (m), how much of each is plastic, how coarse its surface is, and all the urethane they have left on the road (m3, always growing) */
  const rolls = { at: [[0, 0], [0, 0], [0, 0], [0, 0]], size: [0, 0, 0, 0], wide: [0, 0, 0, 0], long: [0, 0, 0, 0], core: [0, 0, 0, 0], shed: [0, 0, 0, 0], grit: [0, 0, 0, 0] };
  function wheelsNow() {
    const W = sim.board.wheels, hw = sim.hw, now = sim.board.used, flats = sim.board.flats; let shake = 0;
    for (let i = 0; i < 4; i++) {
      const w = W[i], end = i < 2 ? hw.front : hw.rear, f = flats && flats[i].length ? flats[i][0][0] : 0, load = sim.board.bounce[i].load; sim.board.bounce[i].load = 0; /* felt only in a tick in which the board rolls under him, not in a fall or on foot */ rolls.at[i][0] = i < 2 ? hw.lf : -hw.lr; rolls.at[i][1] = (i & 1 ? 0.5 : -0.5) * end.trackWidth;
      rolls.size[i] = 2 * w.radius; rolls.wide[i] = w.patch; rolls.long[i] = Math.max(WEAR.patch, 2 * Math.sqrt(2 * f * w.radius)); rolls.core[i] = w.left ? w.left.core : 0; rolls.shed[i] += sim.board.shed[i]; sim.board.shed[i] = 0; /* taken once: in the air and on foot the board isn't stepped, and what it said last would count again */ rolls.grit[i] = now[WORN_AT + i * EACH + COARSE]; shake += flats && !now[WORN_AT + i * EACH + STOPPED] ? load * load : 0;
    }
    s.rolls = rolls; s.flats = clamp(0.13 * Math.sqrt(shake), 0, 0.6); // how hard he is shaken by wheels that aren't round, at this speed (wheel_round.js): with 1 mm on each at 11 mph, where it is worst, like a rough street [ASSUMED]
  }
  const alike = (worn) => { const now = sim.board.worn; return !!now && !!worn && now.every((q, i) => Object.keys(q).every((k) => (d => Math.min(d, Math.abs(d - 360)))(Math.abs(q[k] - worn[i][k])) < 1e-3)); };

  return { kind, s, place, step, block, addBoost() {}, save, load, hash, sim, rider: r, /** he falls now (rider.js WHY): for trials and tests */ fall(why) { r.fall(why); show(); }, setPreset, /** his own board and weight as numbers (packOwn), or null */ get own() { return own; },
    /** How worn the wheels of his own board are now, for its owner to keep (open/garage.js): { set: which set of wheels, worn: WORN in workshop.js }, or null. */
    get wear() { return own && own[1] === 1 ? { set: setIn(own), worn: sim.board.worn } : null; }, get boardKey() { return `${s.preset}|${own ? own.join() : ''}`; } };
}

/** The same skater with falls that are worked out (fallen.js) instead of drawn beforehand. A run or ride with him can only be repeated with him: `falls` tells the two apart. */
export const createFaller = (world, kind) => createBody(world, kind, { falls: true });
createFaller.falls = true;
