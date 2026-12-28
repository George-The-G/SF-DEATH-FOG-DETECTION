/* In-game playable adapter for the 4-wheel + 10-DOF biomechanical simulation (sim2.js) in the exact shape
   of docs/game/CONTRACTS.md section 6 (drop-in replacement for skater/player.js, on by itself on beta, off with ?feat=-sim2).
   No DOM, no three.js, deterministic (core/dmath.js only).

   Bridges:
     - World streets/tracks (createStreet -> 2D LiDAR road normal gx, gz, bank, grade, walls, nearestRoad)
     - Real hardware presets + UI sliders (s.ride -> Cruiser/Freeride/Ryan ZM-1 + trucks/rebound/slick via hardware.js)
     - Continuous Pose Intent (input.intent from phone thumb.intent() OR smooth inputToIntent from keyboard/gamepad)
     - Real ollie air parabola, wall/traffic collisions, respawn, drift scoring, near-miss tricks, and save/load/hash. */
import { PI, cos, sin, atan2, clamp, wrap } from '../core/dmath.js';
import { DT, STATE, BTN, EV } from '../core/const.js';
import { HASH0, hashNum } from '../core/hash.js';
import { announce, nearestCar, BAIL } from '../sim/body.js';
import { driftState, startDrift, endDrift, burstPush } from '../sim/drift.js';
import { T, TRICKS, heldPoints, speedPoints } from '../sim/tricks.js';
import { createVehicle } from '../sim/vehicle.js';
import { createStreet } from './street.js';
import { createSim2, inputToIntent, isSlide } from './sim2.js';
import { PRESETS, applySliders } from './hardware.js';
import { freshWish, readWish, endWish, goRound, sense } from './slide_sense.js';
import { WEIGHTS as BODY_WEIGHTS } from './slide_weights_body.js';
import { aeroForOutfit } from '../open/gear.js';
import { createPose } from '../render/pose.js';
import { MORE, dress, blend } from './player.js';

export { MORE, dress, blend };

// @sec: hardware preset bridge & figure packing
const BOARD_PRESETS = [PRESETS.cruiser, PRESETS.freeride, PRESETS.ryan_zm1]; // by s.ride (0 plain, 1 kick, 2 race)
const G = 9.81;
const WIDE_R = 0.42; // collision radius (m)
const SLOW = 1.6, TURN = 2.4; // m/s below which he turns the board with a foot on the road, and rad/s he does it with, standing
const SHOVE = 3, SHOVE_TO = 4; // m/s2 the first pushes give on top of the ones at speed, fading out at so many m/s: about 1.5 m/s for one push from a standstill, enough for a 10 % climb [ASSUMED]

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
export function createBody(world, kind = 'skater') {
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
    // Air / jump / vertical curvature state & input steer filter
    air: 0, vAir: 0, vy: 0, gvy: 0, lift: 0, fly: 0, popped: false, heldJump: 0, carT: 0, prevSteer: 0,
    // Cached hardware signature so setHardware only runs when sliders/board actually change
    hwRide: -1, hwTrucks: -1, hwReb: -1, hwSlick: -1, hwPreset: 0,
  };
  const D_KEYS = Object.keys(d);
  const wish = freshWish(), WISH = Object.keys(wish); // the slide he is asked for
  const PRESET_LIST = [null, 'ryan_zm1', 'adrien_ap1', 'freeride', 'cruiser'];

  const deckAt = new Float32Array(7);
  deckAt[5] = 0.1;
  const free = { off: 0, down: 0, hold: 1, at: [0, 0], trunk: 0, hip: null, feet: [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]], hands: [[0, 0, 0], [0, 0, 0]] };

  const s = {
    x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, vAir: 0, gvy: 0,
    lean: 0, pitch: 0, bank: 0, tilt: 0, yaw: 0, slide: 0, fakie: false,
    onRoad: false, node: -1, edge: -1, state: STATE.STOPPED, trick: 0,
    get boost() { return null; }, set boost(v) {},
    thumbs: 0, // what a swipe asks for: 0 an angle, 1 how his body moves (slide_sense.js)
    burst: 0, stance: 1, slick: 0.25, strength: 1, skill: 0.55, arms: 0.5, safeT: 0, btn: 0,
    trucks: 0.45, rebound: 0.7, ride: 2, // default to Race (Ryan ZM-1) for sim2 playground; Wardrobe sliders override live!
    charge: 0, chargeLvl: 0, flip: 0, grab: 0, spin: 0, kick: 0, kickF: 0, crouch: 0,
    bal: 0, dab: 0, airbrake: 0, foot: -1, mongo: 0, move: undefined, afoot: false,
    rawSlide: true,
    body: createPose(),
    free,
    deckAt,
    bio: null,
    figure: new Float32Array(MORE),
  };

  let emit = () => {};
  const car = {};
  const trick = (id, pts) => { if (pts > 0) emit(EV.TRICK, id, pts); };

  /** Sync wardrobe sliders, rider clothing aerodynamics, optional named real-gear preset, & traits into sim2. */
  function tune() {
    sim.bio.cfg.stance = s.stance === -1 ? -1 : 1;
    sim.bio.cfg.strength = clamp(s.strength || 1, 0.4, 2.2);
    sim.bio.cfg.skill = clamp(s.skill, 0, 1);
    sim.bio.cfg.arms = clamp(s.arms, 0, 1);
    if (s.kit) {
      const aero = aeroForOutfit(s.kit);
      sim.bio.cfg.tuckCdA = aero.tuckCdA;
      sim.bio.cfg.standCdA = aero.standCdA;
    }
    const rideIdx = clamp(Math.round(s.ride ?? 2), 0, BOARD_PRESETS.length - 1);
    const presetIdx = s.preset ? Math.max(0, PRESET_LIST.indexOf(s.preset)) : 0;
    if (rideIdx !== d.hwRide || s.trucks !== d.hwTrucks || s.rebound !== d.hwReb || s.slick !== d.hwSlick || presetIdx !== d.hwPreset) {
      d.hwRide = rideIdx; d.hwTrucks = s.trucks; d.hwReb = s.rebound; d.hwSlick = s.slick; d.hwPreset = presetIdx;
      const presetKey = PRESET_LIST[presetIdx];
      let spec;
      if (presetKey && PRESETS[presetKey]) {
        spec = PRESETS[presetKey];
      } else {
        const base = BOARD_PRESETS[rideIdx];
        spec = (rideIdx === 2 && Math.abs(s.trucks - 0.45) < 0.03 && Math.abs(s.rebound - 0.7) < 0.03 && Math.abs(s.slick - 0.25) < 0.03)
          ? base
          : applySliders(base, { trucks: s.trucks, rebound: s.rebound, slick: s.slick });
      }
      const hw = sim.setHardware(spec);
      sim.bio.cfg.mass = hw.riderMassRef || 75;
    }
  }

  function respawn() {
    const nr = course.nearest(sim.s.x, sim.s.z);
    if (nr) {
      course.tell(undefined, 0);
      const yFwd = course.y(nr.x + (nr.tx || 1) * 6, nr.z + (nr.tz || 0) * 6);
      const yBack = course.y(nr.x - (nr.tx || 1) * 6, nr.z - (nr.tz || 0) * 6);
      const down = yFwd <= yBack ? 1 : -1;
      const h = nr.h !== undefined ? nr.h : atan2((nr.tz || 0) * down, (nr.tx || 1) * down);
      sim.place(nr.x, nr.z, h, 0, 0.78);
      d.air = d.vAir = d.vy = d.gvy = d.lift = d.fly = d.prevSteer = 0;
      d.on = false; d.holdT = d.driftPts = 0;
      s.safeT = 90;
      emit(EV.RESPAWN, 0, 0);
    }
  }

  /** One tick on the ground. The first pushes from a standstill are the strong ones, and while his foot is on the road the grass hardly holds him. */
  function ride(intent, envSim, byKeys = false) {
    const bs = sim.s, k = clamp(intent.push || 0, 0, 1) * clamp(1 - bs.speed / SHOVE_TO, 0, 1);
    if (k > 0) {
      const a = k * SHOVE * clamp(s.strength, 0.6, 1.4) * DT;
      bs.vx += cos(bs.h) * a;
      bs.vz += sin(bs.h) * a;
      bs.speed = Math.sqrt(bs.vx * bs.vx + bs.vz * bs.vz);
      envSim.offRoad = false;
    }
    // The slide he is asked for. A thumb starts it with a swipe; on the keys it lasts as long as the slide key is held.
    readWish(wish, intent, bs.speed);
    if (byKeys && !(d.prevBtn & BTN.SLIDE)) endWish(wish);
    sim.stepIntent(s.thumbs ? sense(intent, wish, sim.bio.s, bs, BODY_WEIGHTS, 'body') : sense(intent, wish, sim.bio.s, bs), envSim);
  }

  /** (Nearly) standing he puts a foot down: the thumb turns him and the board on the spot, and a board left sideways comes round.
      Without it nobody gets away from a wall, because the trucks only steer a rolling board and he only pushes a straight one. */
  function turnSlow(steer) {
    const bs = sim.s, k = 1 - bs.speed / SLOW;
    if (k <= 0) return;
    const a = steer * TURN * k * DT, c = cos(a), n = sin(a), vx = bs.vx;
    bs.vx = vx * c - bs.vz * n;
    bs.vz = vx * n + bs.vz * c;
    bs.h = wrap(bs.h + a);
    bs.slide *= 1 - 0.12 * k;
    bs.psi = wrap(bs.h + (bs.fakie ? PI : 0) + bs.slide);
  }

  function walls(ox, oz) {
    const bs = sim.s;
    const q = course.walls(bs.x, bs.z, WIDE_R, d.air);
    if (!q.hits && !q.wedged) return;
    if (q.wedged) { bs.x = ox; bs.z = oz; bs.vx = bs.vz = bs.speed = 0; return; }
    bs.x = q.x; bs.z = q.z;
    const into = -(bs.vx * q.nx + bs.vz * q.nz);
    bs.y = course.y(bs.x, bs.z);
    if (into <= 0) return;
    // Slide/bounce cleanly along wall normal without sticking
    bs.vx += q.nx * into * 1.12;
    bs.vz += q.nz * into * 1.12;
    bs.speed = Math.sqrt(bs.vx * bs.vx + bs.vz * bs.vz);
    if (bs.speed > 0.3) {
      const hNew = atan2(bs.vz, bs.vx);
      const dh = wrap(hNew - bs.h);
      bs.h = hNew;
      bs.psi = wrap(bs.psi + dh * 0.7);
    }
    if (into > 0.8) emit(EV.WALL_HIT, into, 0);
  }

  function traffic(cars) {
    const bs = sim.s;
    if (d.carT > 0) d.carT--;
    if (s.safeT > 1) s.safeT--;
    if (!cars || !cars.n || d.air > 1.5) return;
    nearestCar(cars, bs.x, bs.z, WIDE_R, bs.vx, bs.vz, car);
    if (s.safeT > 0) {
      if (s.safeT === 1 && (car.i < 0 || car.gap > 0.3)) s.safeT = 0;
      return;
    }
    if (car.i < 0) return;
    if (car.gap < 0) {
      bs.x -= car.nx * car.gap;
      bs.z -= car.nz * car.gap;
      bs.y = course.y(bs.x, bs.z);
      if (car.rel > 0) {
        bs.vx += car.nx * car.rel * 1.05;
        bs.vz += car.nz * car.rel * 1.05;
        bs.speed = Math.sqrt(bs.vx * bs.vx + bs.vz * bs.vz);
        if (!d.carT) { emit(EV.CAR_HIT, car.rel, cars.id[car.i]); d.carT = 30; }
      }
      return;
    }
    // Near-miss bonus
    if (d.missT > 0) { d.missT--; return; }
    if (bs.speed > 6 && car.gap < 0.9) {
      const i = car.i;
      const rx = bs.vx - cars.speed[i] * cos(cars.h[i]);
      const rz = bs.vz - cars.speed[i] * sin(cars.h[i]);
      if (rx * rx + rz * rz > 36) {
        d.missT = 90;
        trick(T.NEAR_MISS, speedPoints(TRICKS[T.NEAR_MISS].pts, bs.speed));
      }
    }
  }

  function updateDrifts() {
    const bs = sim.s;
    const sliding = d.air <= 0.02 && bs.speed > 2.5 && isSlide(bs, d.on);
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
      if (a > 0.2) d.driftPts += Math.min(a, 1) * bs.speed * bs.speed * 0.1;
    } else {
      d.turned = bs.turned;
      endDrift(d, false, trick);
      d.on = false;
    }
    d.h = bs.h;
  }

  function show() {
    const bs = sim.s;
    const u = course.look(bs.x, bs.z, bs.h);
    s.on = d.on; sim.show(s);
    s.onRoad = !!u.onRoad;
    s.edge = u.edge;
    s.node = u.node;
    s.air = Math.max(0, d.air);
    s.vAir = d.air > 0 ? d.vAir : d.vy;
    s.gvy = d.gvy;
    s.state = d.air > 0.02 ? STATE.AIR : bs.speed < 0.25 ? STATE.STOPPED : s.on ? STATE.SLIDE : STATE.RIDE;
    s.slideDir = d.slideDir;
    s.linkT = d.linkT;
    s.driftPts = d.on ? d.driftPts : 0;
    s.edging = s.on;
    s.load = 0.8 + 0.2 * (s.near || 0);
    // With swipes that move his body: how near he is to where nothing brings him back over the board. Leaning on his hand deep in a slide is no wobble.
    const own = s.thumbs && sim.s.speed > 4, tip = own ? Math.max(Math.abs(sim.bio.s.tipLat), Math.abs(sim.bio.s.tipLon)) : 0;
    s.wobble = own ? clamp((tip - 0.6) * 1.2, 0, 1) : clamp((s.risk - 0.9) * 0.8, 0, 1);
    s.tuck = clamp((0.58 - sim.bio.s.hCom) / 0.14, 0, 1);
    s.airbrake = clamp((sim.bio.s.hCom - 0.84) / 0.12, 0, 1);
    s.carve = s.sh = clamp(sim.bio.s.thetaLat / 0.75, -1.5, 1.5);
    s.popped = d.air > 0.02 && d.popped;
    s.letGo = false;
    s.boosting = s.burst > 0;
    s.downT = 0;
    s.next = null;
    s.btn = d.prevBtn;
    s.peak = d.on ? d.peak : 0;
    s.free = free;
    s.deckAt = deckAt;
    d.vx = s.vx = bs.vx;
    d.vz = s.vz = bs.vz;
    packFigure(s, s.figure);
  }

  function place(x, z, h, speed = 0) {
    tune();
    course.tell(undefined, 0);
    sim.place(x, z, wrap(h), speed, 0.74);
    d.air = d.vAir = d.vy = d.gvy = d.lift = d.fly = d.heldJump = d.prevSteer = 0;
    d.popped = false;
    Object.assign(wish, freshWish());
    d.on = false; d.holdT = d.driftPts = d.linkT = d.gesture = 0;
    s.burst = 0;
    show();
  }

  function step(input, env, emitFn = () => {}) {
    emit = emitFn;
    tune();
    const bs = sim.s;
    const btn = input.btn || 0;
    const pressed = btn & ~d.prevBtn;
    const released = d.prevBtn & ~btn;
    d.prevBtn = btn;
    // The thumb drew a U (ui/thumb.js): the slide he is in goes the whole way round. The new swipes only, the old ones have no body to do it with.
    if (s.thumbs && pressed & BTN.TRICK && btn & BTN.SLIDE && !(btn & BTN.BOOST) && d.air <= 0.02) goRound(wish, (input.steer || 0) < 0 ? -1 : 1, bs.slide, bs.fakie);

    if (pressed & BTN.RESPAWN) { respawn(); show(); emit = () => {}; return; }
    if (s.vx !== d.vx || s.vz !== d.vz) { bs.vx = s.vx; bs.vz = s.vz; bs.speed = Math.sqrt(bs.vx * bs.vx + bs.vz * bs.vz); }
    if (env && env.wetMinute != null) world.minute = env.wetMinute;
    if (pressed & BTN.HORN) emit(EV.HORN, -1, 0);

    // Slipstream / drift gate burst acceleration
    if (s.burst > 0) {
      s.burst--;
      if (d.air <= 0.02 && !s.on) {
        const a = burstPush(bs.speed) * DT;
        bs.vx += cos(bs.h) * a;
        bs.vz += sin(bs.h) * a;
      }
    }

    // Ollie jump charge & launch
    if (btn & BTN.JUMP) d.heldJump = Math.min(35, d.heldJump + 1);
    if ((released & BTN.JUMP) && d.air <= 0.02 && bs.speed > 0.3) {
      const snap = clamp(d.heldJump / 22, 0.25, 1.0);
      d.heldJump = 0;
      d.air = 0.03;
      d.vAir = d.gvy + (3.2 + 1.5 * snap) * clamp(s.strength, 0.6, 1.4);
      d.popped = true;
      d.fly = 0;
      emit(EV.JUMP, snap, bs.speed);
    } else if (!(btn & BTN.JUMP)) {
      d.heldJump = 0;
    }

    const ox = bs.x, oz = bs.z, y0 = bs.y;
    course.tell(bs.y, d.lift);
    const uBefore = course.look(bs.x, bs.z, bs.h);
    const wet = uBefore.wet ?? 0;
    const offRoad = !uBefore.onRoad;

    if (d.air > 0.02) {
      // Airborne ballistic arc with mid-air yaw spin from steer
      d.fly++;
      bs.x += bs.vx * DT;
      bs.z += bs.vz * DT;
      const steerNorm = clamp((input.steer || 0) / 127, -1, 1);
      bs.psi = wrap(bs.psi + steerNorm * 4.5 * DT);
      bs.slide = wrap(bs.psi - bs.h - (bs.fakie ? PI : 0));
      d.vAir -= G * DT;
      const yGround = course.y(bs.x, bs.z);
      const yBody = (y0 + d.air) + d.vAir * DT;
      d.air = yBody - yGround;
      bs.y = yGround;
      if (d.air <= 0) {
        d.air = 0;
        const clean = Math.abs(bs.slide) < 0.65;
        emit(EV.LAND, d.fly, clean ? 1 : 0);
        if (d.popped) trick(T.OLLIE, speedPoints(TRICKS[T.OLLIE].pts * (clean ? 1 : 0.5), bs.speed));
        else if (d.fly >= 24) trick(T.BIG_AIR, speedPoints((TRICKS[T.BIG_AIR].pts + d.fly * 4) * (clean ? 1 : 0.5), bs.speed));
        d.popped = false;
        d.fly = 0;
      }
    } else {
      // Grounded pure 4-wheel + biomechanical step!
      // Accept continuous PoseIntent directly if supplied by phone thumb.intent(), otherwise convert {steer, thr, btn} smoothly!
      const envSim = { wet, offRoad };
      turnSlow(clamp(input.intent ? input.intent.leanTarget || 0 : (input.steer || 0) / 127, -1, 1));
      if (input.intent) {
        ride(input.intent, envSim);
        d.prevSteer += (clamp(input.intent.leanTarget || 0, -1, 1) - d.prevSteer) * 0.35;
      } else {
        const steerNorm = clamp((input.steer || 0) / 127, -1, 1);
        const intent = inputToIntent(input, d.prevSteer, bs.speed);
        d.prevSteer += (steerNorm - d.prevSteer) * 0.35;
        // Keyboard convenience: W / Up pushes smoothly when below 6 m/s (matching player.js/input.js feel!)
        if ((input.thr || 0) > 90 && bs.speed < 6.0 && !(btn & BTN.SLIDE)) {
          intent.push = Math.max(intent.push, 0.75);
        }
        // Holding S / Down straight back at low speed engages gentle trailing-shoe footbrake!
        if ((input.thr || 0) < -95 && Math.abs(input.steer || 0) < 40 && bs.speed < 6.0) {
          intent.footBrake = 0.85;
        }
        ride(intent, envSim, true);
      }
      // Track road vertical velocity & curvature normal acceleration (bears / lift)
      const vyNew = (bs.y - y0) / DT;
      d.lift = clamp((vyNew - d.gvy) / DT, -6, 12);
      d.gvy = vyNew;
      d.vy = vyNew;
    }

    if (bs.x !== ox || bs.z !== oz) walls(ox, oz);
    traffic(env && env.cars);

    // Bay water safety respawn (matching rider.js)
    const uAfter = course.look(bs.x, bs.z, bs.h);
    if (!uAfter.onRoad && uAfter.y < 0.2 && d.air <= 0.02) respawn();

    show();
    updateDrifts();
    s.driftPts = d.on ? d.driftPts : 0;
    s.slideDir = d.slideDir;
    s.linkT = d.linkT;
    s.toldState = d.toldState;
    s.toldBoost = d.toldBoost;
    announce(emit, s);
    d.toldState = s.toldState;
    d.toldBoost = s.toldBoost;
    emit = () => {};
  }

  function block() { return false; }

  // Bit-exact save / load / hash over sim2 + adapter state + tunable fields
  const OWN = ['stance', 'slick', 'burst', 'vx', 'vz', 'safeT', 'strength', 'skill', 'arms', 'trucks', 'rebound', 'ride', 'thumbs'];
  const bools = D_KEYS.map((k) => typeof d[k] === 'boolean');
  const simLen = sim.save().length;
  const LEN = simLen + D_KEYS.length + OWN.length + WISH.length;

  function save(out = new Float64Array(LEN)) {
    sim.save(out.subarray(0, simLen));
    let k = simLen;
    for (const f of D_KEYS) out[k++] = +d[f];
    for (const f of OWN) out[k++] = s[f];
    for (const f of WISH) out[k++] = wish[f];
    return out;
  }

  function load(a) {
    if (a.length !== LEN) throw new Error(`player2.load: expected ${LEN}, got ${a.length}`);
    sim.load(a.subarray(0, simLen));
    let k = simLen;
    D_KEYS.forEach((f, i) => { d[f] = bools[i] ? a[k++] !== 0 : a[k++]; });
    const kOwn = k;
    WISH.forEach((f, i) => { wish[f] = a[kOwn + OWN.length + i]; });
    OWN.forEach((f, i) => { s[f] = a[kOwn + i]; });
    d.hwRide = -1; // force hardware re-sync on load
    tune();
    course.tell(sim.s.y, d.lift);
    show();
    OWN.forEach((f, i) => { s[f] = a[kOwn + i]; });
  }

  function hash() {
    let h = HASH0;
    for (const v of save()) h = hashNum(h, v);
    return h;
  }

  function setPreset(name) {
    s.preset = (name && PRESETS[name]) ? name : null;
    d.hwPreset = -1;
    tune();
    show();
  }
  /** 'body': the thumb sets his body and kick; else it asks for an angle. */
  function setSwipes(how) { s.thumbs = how === 'body' ? 1 : 0; }

  return { kind, s, place, step, block, addBoost() {}, save, load, hash, sim, setPreset, setSwipes };
}
