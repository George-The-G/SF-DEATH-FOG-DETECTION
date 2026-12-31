/* The picture on the skater page. Look: you, off your board, so that only your clothes are seen. Board: the board alone, hovering, as it was measured (render/board.js), near the part that is worked on.
   Skater: you, riding, with your own body, board and style: the game's own ride (skater/player2.js) with a thumb that goes round and round, on a road without end. For the setting that was touched last it
   rides the moves in which that one shows most (SHOWS), one after the other, so that both ends of a slider can be told apart.
     studio = createStudio({ THREE, renderer, me, F, still }); studio.show(id of a tab in gear.js); studio.demo(key of a row, or null); studio.bench = bench.at of bench.js, what the workbench has in hand;
     every frame studio.frame(dt, free); studio.turn(dx, dy) by a finger, studio.zoom(times) by two, studio.pick(x, y) what is under a tap; studio.marks: lines and words to lay over the picture, in CSS pixels; studio.doing: what he shows just now, in words, or ''
   free = { x, y, w, h }: the part of the window nothing lies over, in CSS pixels. still: the device asks for little movement, so what moves only for looks does not. */
import { BTN, KIND } from '../core/const.js';
import { createEntities } from '../render/entities.js'; // its own: inside the city, F.createEntities gives the ones that stand in the street
import { createBoard } from '../render/board.js';
import { SHAPE_OF, pictureOf, freshBuild, facts } from '../skater/workshop.js';
import { PRESETS } from '../skater/hardware.js';
import { DRAWN_AS, hardwareForGear } from './gear.js';
import { ENTITY_SCALE } from '../render/scale.js';
import { makeRoom } from './room.js';
import { speed } from '../core/units.js';

const TICK = 1 / 60, S = BTN.SLIDE, PUSH = BTN.GRAB, POP = BTN.JUMP;
/* what the thumb does: v, how fast he goes (m/s); steps [ticks, steer, thr, buttons]. steer + is toward the toes for a goofy rider; turned round for the other. thr + is low. free: nothing keeps him going but himself */
export const MOVES = {
  mix: { say: '', v: 11, steps: [[50, 0, -10, 0], [65, 75, 40, 0], [65, -75, 40, 0], [35, 30, 60, 0], [70, -127, 20, S], [50, 0, 0, 0], [30, -30, 60, 0], [65, 127, 90, S], [55, 0, -20, 0], [45, 127, 30, S], [70, -127, 30, S], [60, 0, 0, 0]] },
  carve: { say: 'carving', v: 9, steps: [[60, 80, 20, 0], [60, -80, 20, 0], [60, 80, 20, 0], [60, -80, 20, 0]] },
  heel: { say: 'low heelside slide', v: 13, steps: [[40, 30, 60, 0], [70, -127, 100, S], [60, 0, 0, 0]] },
  toe: { say: 'low toeside slide', v: 13, steps: [[40, -30, 60, 0], [70, 127, 100, S], [60, 0, 0, 0]] },
  heelUp: { say: 'standing heelside slide', v: 12, steps: [[40, 30, 0, 0], [60, -127, -60, S], [60, 0, 0, 0]] },
  toeUp: { say: 'standing toeside slide', v: 12, steps: [[40, -30, 0, 0], [60, 127, -60, S], [60, 0, 0, 0]] },
  link: { say: 'linked slides', v: 12, steps: [[30, 30, 40, 0], [45, -127, 30, S], [45, 127, 30, S], [45, -127, 30, S], [70, 0, 0, 0]] },
  fast: { say: 'going fast', v: 18, steps: [[170, 0, 40, 0]] },
  roll: { say: 'rolling', v: 6, steps: [[150, 0, 0, 0]] },
  ollie: { say: 'ollie', v: 7, steps: [[30, 0, 0, 0], [20, 0, 90, POP], [90, 0, 0, 0]] },
  pass: { say: 'passing close', v: 9, near: true, steps: [[240, 0, 10, 0], [240, 0, 60, 0]] },
  push: { say: 'pushing', v: 0, free: true, steps: [[12, 0, 0, 0], [6, 0, 100, PUSH], [52, 0, 0, 0]] },
};
/** Somebody to pass closely, on his left, where the camera is not: a bus, then a car, slower than he is. cars: as env.cars, for the ride; shown: for the drawing, or null; step(s): one tick; clear(): the next one comes from the start. */
export function createPassed() {
  const cars = { n: 0, id: [0], x: [0], z: [0], h: [0], speed: [4], halfL: [0], halfW: [0] }, view = { y: 0 }; let nth = 0;
  return {
    cars, get shown() { return cars.n ? view : null; }, clear() { cars.n = 0; },
    step(s) {
      const c = Math.cos(s.h), n = Math.sin(s.h); if (!cars.n || (s.x - cars.x[0]) * c + (s.z - cars.z[0]) * n > cars.halfL[0] + 6) { const bus = nth % 2 === 0, far = 20, aside = (bus ? 1.31 : 0.93) * ENTITY_SCALE + 0.9; nth++; Object.assign(view, { id: nth, kind: bus ? KIND.BUS : KIND.CAR }); cars.n = 1; cars.id[0] = nth; cars.halfL[0] = bus ? 6 : 2.3; cars.halfW[0] = bus ? 1.3 : 0.95; cars.h[0] = s.h; cars.x[0] = s.x + c * far + n * aside; cars.z[0] = s.z + n * far - c * aside; }
      cars.x[0] += (Math.cos(cars.h[0]) * cars.speed[0]) / 60; cars.z[0] += (Math.sin(cars.h[0]) * cars.speed[0]) / 60; view.x = cars.x[0]; view.z = cars.z[0]; view.h = cars.h[0]; view.speed = cars.speed[0];
    },
  };
}
/* which moves show a setting, and from where. Chosen by measuring how far apart the joints are with the slider at its two ends (tests_js/game/studio.test.mjs). */
export const SHOWS = {
  stance: { moves: ['roll', 'carve'] }, strength: { moves: ['carve', 'heelUp'] }, push: { moves: ['push'], view: 'whole' }, skill: { moves: ['toe', 'link'] }, arms: { moves: ['carve', 'toe'] }, tension: { moves: ['link', 'toe'] },
  height: { moves: ['roll', 'carve', 'heel'], view: 'whole' }, wind: { moves: ['fast', 'toeUp'] }, graze: { moves: ['pass'], view: 'whole' }, kick: { moves: ['heelUp', 'toe'] }, width: { moves: ['roll', 'carve'], view: 'feet' }, front: { moves: ['roll', 'heel'], view: 'feet' }, back: { moves: ['heelUp', 'toe'], view: 'feet' },
};
/* where the camera stands: how much of the window's free height the picture is (m), the height looked at, the first turn round him (rad, 0 = ahead of him) and up, and how wide it has to be beside that height */
const VIEWS = {
  look: { tall: 2.5, at: 1.05, yaw: 0.5, up: 0.1, wide: 0.36 }, skater: { tall: 2.5, at: 0.8, yaw: 0.5, up: 0.2, wide: 0.62 }, whole: { tall: 2.6, at: 0.9, yaw: 0.9, up: 0.16, wide: 0.62 }, jump: { tall: 3.1, at: 1.15, yaw: 0.5, up: 0.12, wide: 0.62 }, feet: { tall: 1.25, at: 0.32, yaw: 0.85, up: 0.5, wide: 0.8 },
  board: { tall: 0.6, at: 0, yaw: 1.05, up: 0.42, wide: 1.75 }, deck: { tall: 0.6, at: 0, yaw: 1.2, up: 0.32, wide: 1.75 }, wheels: { tall: 0.5, at: -0.05, yaw: 1.15, up: 0.12, wide: 1.95 },
  shapes: { tall: 1.02, at: 0, yaw: 1.25, up: 0.3, wide: 0.98 }, long: { tall: 0.7, at: 0, yaw: 1.4, up: 0.55, wide: 1.83 }, across: { tall: 0.78, at: 0, yaw: 0.5, up: 0.9, wide: 1.6 }, above: { tall: 0.62, at: 0, yaw: 1.5, up: 1.3, wide: 1.75 }, bowl: { tall: 0.2, at: 0, yaw: 0.12, up: 0.3, wide: 1.7, close: true }, under: { tall: 0.5, at: -0.02, yaw: 1.25, up: -0.3, wide: 2 }, sag: { tall: 0.5, at: 0, yaw: 1.52, up: 0.04, wide: 2 }, step: { tall: 0.22, at: 0, yaw: 1.25, up: 0.22, wide: 1.2, near: true },
  side: { tall: 0.2, at: -0.05, yaw: 1.5, up: 0.03, wide: 1.05, near: true }, head: { tall: 0.17, at: -0.06, yaw: 0.12, up: 0.02, wide: 1.8, near: true }, rubber: { tall: 0.15, at: -0.062, yaw: 1.3, up: -0.12, wide: 1.05, near: true }, wheel: { tall: 0.19, at: -0.06, yaw: 1.35, up: 0.05, wide: 1.05, near: true },
  trucks: { tall: 0.27, at: -0.05, yaw: 0.75, up: -0.32, wide: 1.1, near: true }, bushings: { tall: 0.2, at: -0.065, yaw: 1.15, up: -0.16, wide: 1.05, near: true },
};
/* where a setting of the workshop is seen best */
const FROM = { length: 'long', wb: 'long', width: 'across', concave: 'bowl', contour: 'bowl', rocker: 'sag', rockAt: 'sag', rockF: 'sag', rockR: 'sag', micro: 'step', dropLen: 'above', dropAt: 'above', flush: 'side', footF: 'above', footR: 'above', heavy: 'under', behind: 'under', below: 'sag', kpo: 'side', piv: 'side', cupDepth: 'side', cupDia: 'side', cupDuro: 'side', seatDepth: 'rubber', wheelW: 'head', lipR: 'head', coreW: 'head', coreDia: 'wheel', skin: 'wheel', riser: 'side', angle: 'side', height: 'side', rake: 'side', offset: 'side', kpb: 'side', bpa: 'side', gap: 'side', tall: 'rubber', hanger: 'head', wheel: 'wheel', patch: 'head', lip: 'head', core: 'head' };
const SHAPES = [['double', 'Double kick'], ['single', 'Single kick'], ['none', 'No kick']], STEP = 0.3; // m between them, one above the other
const FOV = 30, HOVER = 0.42, ease = (x) => x * x * (3 - 2 * x);

/** The board he has on the page, as a build: his own, or the ready-made one or the sliders taken apart. */
export function boardShown(me, real) {
  if (real && me.garage?.riding) return me.garage.riding; const setup = me.chosen('setup'); if (real && PRESETS[setup]) return pictureOf(PRESETS[setup], SHAPE_OF[setup]);
  const g = Object.fromEntries(['board', 'trucks', 'rebound', 'wheels'].map((k) => [k, me.chosen(k)])); return pictureOf(hardwareForGear(g), Object.keys(DRAWN_AS).find((k) => DRAWN_AS[k] === g.board) || 'double');
}

export function createStudio({ THREE, renderer, me, F, still = false }) {
  const { scene, ground, dispose } = makeRoom(THREE), camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 60), at = new THREE.Vector3();
  const ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 3, maxFar: 1, maxVehicles: 1, morePoses: true, fabric: !!F.cloth && { least: 2 } }); // cloth on a slow phone too: a choice must show, and be found by a tap
  ents.setAir(still ? { wx: 0, wz: 0, rain: 0 } : { wx: -2.6, wz: 1.6, rain: 0 }); // a breeze, so that the clothes show what they are
  /* flat, and it goes on for ever; along x there is a street to line up with */
  const world = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
  let tab = 'look', key = null, view = VIEWS.look, body = null, owed = 0, clock = 0, yaw = view.yaw, up = view.up, facing = 0, tall = view.tall, mid = view.at, ahead = 0, wide = view.wide, calm = 0, cut = true;
  const passed = createPassed(), pose = {}, input = { steer: 0, thr: 0, btn: 0 }, env = { tick: 0, wetMinute: 0, cars: null }, size = new THREE.Vector2(), here = { x: 0, z: 0 };

  // @sec: riding
  let riding = null; const onBoard = () => { const { preset, own } = me.setup, k = JSON.stringify([preset, own]); if (k !== riding) { riding = k; body.setPreset?.(preset, own); } }; // the board he has on the page, under him at once
  let list = ['mix'], nth = 0, step = 0, left = 0; const move = () => MOVES[list[nth]], start = () => { nth = step = 0; left = move().steps[0][0]; };
  function fresh() { body = F.createPlayerBody(world, 'skater'); riding = null; onBoard(); Object.assign(body.s, me.ride); body.place(0, 0, 0, move().v); start(); facing = 0; calm = 0; cut = true; passed.clear(); ents.clear(); }
  function tick() {
    onBoard(); const s = body.s; Object.assign(s, me.ride); if (left <= 0) { if (++step >= move().steps.length) { step = 0; nth = (nth + 1) % list.length; } left = move().steps[step][0]; }
    const m = move(), q = m.steps[step], way = s.stance; input.steer = q[1] * way; input.thr = q[2]; input.btn = q[3]; left--; env.tick++;
    if (!m.free && s.speed > 0.3 && !(input.btn & S)) { const k = 1 + Math.max(-0.02, Math.min(0.03, (m.v - s.speed) * 0.02)); s.vx *= k; s.vz *= k; } // no hill here: between slides something has to keep him going
    else if (m.free && s.speed > s.pushTop + 0.5) { s.vx *= 0.985; s.vz *= 0.985; } // the slider came down: he is soon back where his legs matter
    if (m.near) passed.step(s); else passed.clear(); env.cars = m.near ? passed.cars : null;
    body.step(input, env); if (s.afoot || (!m.free && s.speed < 1.2 && !(input.btn & S)) || s.safeT > 0) { s.safeT = 0; if (++calm > 50) fresh(); } else calm = 0; // off, or stopped: once it has been seen, from the start
  }
  function ride(dt) {
    if (!body) fresh(); owed = Math.min(0.1, owed + dt); while (owed >= TICK) { owed -= TICK; tick(); }
    const own = pose.ownBody, ownStyle = pose.ownStyle; Object.assign(pose, body.s); pose.ownBody = own; pose.ownStyle = ownStyle; pose.id = 'me'; if (pose.figure) F.dress(pose, me.style); me.dressUp(pose); ents.skater(pose); if (passed.shown) ents.vehicle(passed.shown);
    here.x = pose.x; here.z = pose.z; const d = Math.atan2(Math.sin(pose.h - facing), Math.cos(pose.h - facing)); facing += d * (cut ? 1 : 1 - Math.exp(-dt * 2.5));
  }

  // @sec: standing, and the board alone
  const stood = { id: 'you', x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, kick: 0, tuck: 0, bare: true };
  function stand() { stood.move = still ? 'stand' : 'wait'; stood.stance = me.stance; me.dressUp(stood); ents.skater(stood); here.x = here.z = facing = 0; }
  let board = null, shade = null, tip = 0, span = 0, room = null, open = 0, veil = 0, three = null, round = 0, path = null; const paint = { deck: 0, wheels: 0, trucks: 0 };
  function hover(dt) {
    if (!board) {
      board = createBoard(THREE); board.group.rotation.order = 'YXZ'; /* it leans about its own length whichever way it points: the other way round its nose dips into the road halfway round the circle */ scene.add(board.group); const n = 32, px = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) px[i * 4 + 3] = 150 * ease(Math.max(0, 1 - Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5));
      const map = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true; shade = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })); shade.position.y = 0.01; scene.add(shade);
    }
    const worn = me.dressUp({}); paint.deck = worn.deck; paint.wheels = worn.kit.wheels; paint.trucks = worn.kit.trucks; const build = boardShown(me, !!F.sim2); board.stance = me.stance; board.set(build, paint); span = build.length * 0.0254;
    const b = api.bench, pick = !!b?.shapes, near = !!b && !!view.near; board.group.visible = !pick; shade.visible = !pick; choice(pick, dt); path = null; if (pick) return;
    const rolls = b?.key === 'lean', full = b ? (b.lean * Math.PI) / 180 : 0, to = rolls ? full : b?.part === 'trucks' && !b.key ? full * (still ? 1 : Math.sin(clock * 1.5)) : 0; tip += (to - tip) * (1 - Math.exp(-dt * 8)); board.lean(tip); // at work on a truck it leans as far as the bench says, and the axles steer
    const apart = b?.part === 'bushings' && b.key !== 'nut' && b.key !== 'tall' ? 1 : 0; open += (apart - open) * (still ? 1 : 1 - Math.exp(-dt * 5)); board.apart(b ? b.end : 'front', open); // the outer bushing comes off the kingpin, to be seen
    const urethane = !!b && ['core', 'coreW', 'coreDia'].includes(b.key), from = Math.sin(facing + yaw) > 0 ? 1 : -1, clear = near && urethane ? 1 : near && b.part !== 'wheels' && Math.abs(Math.sin(yaw)) > 0.55 ? 1 : 0; veil += (clear - veil) * (still ? 1 : 1 - Math.exp(-dt * 6)); board.ghost(b ? b.end : 'front', from, veil > 0.01 ? veil : 0, urethane); // the wheel in front of what is worked on
    const g = board.group; here.x = here.z = facing = 0; g.rotation.y = 0; if (rolls) { roll(dt, b); return; }
    g.position.set(0, lift + (still || b ? 0 : 0.012 * Math.sin(clock * 1.3)), 0); shade.position.set(0, 0.01, 0); shade.rotation.y = 0; if (!still && !b && !held) yaw += dt * 0.25;
  }

  /** On the road, round the circle that follows from its two axles: both of their lines meet in the middle of it. */
  function roll(dt, b) {
    const round1 = (build) => { const { hw } = facts(build), told = b.turns?.[build === b.was ? 1 : 0], s = Math.sin((b.lean * Math.PI) / 180), f = s * hw.front.tanTheta, r = s * hw.rear.tanTheta, R = told && Number.isFinite(told) ? told : hw.wheelbaseAxle / Math.max(1e-4, f + r); return { hw, R, x: hw.lf - R * f }; }; // the middle is beside the point of the deck x ahead of its own middle
    const build = boardShown(me, !!F.sim2), { hw, R, x } = round1(build), was = round1(b.was), small = R < 5; round = (round + (still ? 0 : (dt * 1.3) / R)) % (2 * Math.PI);
    const c = Math.cos(round), s = Math.sin(round), out = (px, pz) => [px * c - pz * s, px * s + pz * c], g = board.group, [gx, gz] = out(-x, -R), high = (0.0055 - board.flush + (hw.front.rideHeight + hw.rear.rideHeight) / 2) * Math.cos(tip) + (build.wheels.dia / 2 - build.worn.reduce((n, q) => n + q.in + q.out, 0) / 8) * 0.001;
    g.position.set(gx, high, gz); g.rotation.y = -round; shade.position.set(gx, 0.012, gz); shade.rotation.y = -round; const k = small ? 0.5 : 1; here.x = gx * k; here.z = gz * k; // between the board and the middle, so that both are seen and the board is not small
    view.tall = small ? 1.05 * R + 0.8 : 5; const arc = (r) => Array.from({ length: 73 }, (_, i) => { const a = round - Math.PI + (i * Math.PI) / 36; return new THREE.Vector3(Math.sin(a) * r, 0.01, -Math.cos(a) * r); });
    const axle = (lx) => { const [px, pz] = out(lx - x, -R); return [new THREE.Vector3(px, 0.04, pz), new THREE.Vector3(0, 0.04, 0)]; }, [mx, mz] = out(-x, -R / 2);
    const lost = b.turns?.[0] === Infinity; path = { lines: lost ? [] : [arc(R)], thin: small && !lost ? [axle(hw.lf), axle(-hw.lr)] : [], dashes: (lost || Math.abs(was.R / R - 1) > 0.03) && b.turns?.[1] !== Infinity && was.R < 40 ? [arc(was.R)] : [], at: small ? new THREE.Vector3(mx * 0.7, 0.04, mz * 0.7) : new THREE.Vector3(gx, 0.3, gz) };
  }
  /** The three shapes to begin with, one above the other. */
  function choice(on, dt) {
    if (on && !three) three = SHAPES.map(([shape], i) => { const b = createBoard(THREE); b.group.visible = false; b.group.position.y = HOVER + (1 - i) * STEP; b.shape = shape; scene.add(b.group); return b; });
    if (three) for (const b of three) { if (on && !b.group.visible) b.set(freshBuild(b.shape), paint); b.group.visible = on; if (on) { b.group.position.y = b.group.userData.y ??= b.group.position.y; b.group.rotation.set(still ? 0 : 0.05 * Math.sin(clock * 1.1), still ? 0 : 0.12 * Math.sin(clock * 0.7), 0); } }
  }

  // @sec: lines and words over the picture
  const v3 = new THREE.Vector3(), v0 = new THREE.Vector3(), mark = { lines: [], thin: [], dashes: [], words: [] };
  const flat = (p, m) => { v3.copy(p); if (m) v3.applyMatrix4(m); v3.project(camera); return v3.z < 1 && v3.z > -1 ? [Math.round((v3.x + 1) * size.x * 5) / 10, Math.round((1 - v3.y) * size.y * 5) / 10] : null; };
  const line = (l, m) => { let d = '', on = false; for (const p of l) { const q = flat(p, m); d += q ? `${on ? 'L' : 'M'}${q[0]} ${q[1]}` : ''; on = !!q; } return d; };
  function measure() {
    for (const k in mark) mark[k] = []; const b = api.bench; if (tab !== 'board' || !b) return mark; const word = (p, m, say, more) => { const q = p && say && flat(p, m); if (!q) return; const half = say.length * 4.5 + 4, mid = more?.mid ? 0 : half + 6, inside = (v, a, b) => Math.max(a, Math.min(b, v)); mark.words.push({ say, ...more, x: Math.round(inside(q[0] + mid, room.x + half, room.x + room.w - half) - mid), y: Math.round(inside(q[1], room.y + 12, room.y + room.h - 12)) }); }; // never cut off at the edge of the picture
    if (b.shapes) { if (three) three.forEach((o, i) => word(new THREE.Vector3(0, -0.13, 0), o.group.matrixWorld, SHAPES[i][1], { mid: true })); return mark; }
    if (path) { for (const k of ['lines', 'thin', 'dashes']) mark[k] = path[k].map((l) => line(l)); word(path.at, null, b.say); return mark; }
    const M = board.group.matrixWorld, m = b.key ? board.measure(b.key, b.end, b.side) : b.part === 'deck' ? board.measure('axles') : null;
    if (m) { mark.lines = m.lines.map((l) => line(l, M)); mark.dashes = m.dashes.map((l) => line(l, M)); const l = m.lines[0], p = l && flat(l[0], M), q = l && flat(l[l.length - 1], M), level = p && q && b.key !== 'angle' && Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]); word(m.at, M, b.key ? b.say : `${(facts(boardShown(me, !!F.sim2)).axles).toFixed(1)} in axle to axle`, level ? { mid: true, dy: -14 } : null); }
    else if (b.part === 'bushings' && !b.key && open > 0.9) { const q = board.measure('duro', b.end, 'bs'), o = board.measure('duro', b.end, 'rs'); word(q.at, M, `Boardside ${b.hard[0]}A`); word(o.at, M, `Roadside ${b.hard[1]}A`); }
    return mark;
  }

  // @sec: camera
  let held = 0, lift = 0, near2 = 1, goal = null, mine = false; const under = () => (tab === 'board' ? -1.2 : 0.02);
  /* the clothes editor: the picture goes to what is being changed, and back to all of him */
  const part = { ...VIEWS.look }; function dressing(dt) { const r = api.rack; if (!r) return; const { names, amount } = r.frame(dt), o = ents.clothesAt('you'), l = o && r.look(o.joints, o.K); ents.glow('you', names, amount); if (l) { part.tall = l.tall; part.at = l.y; part.wide = 0.75; } const to = l ? part : VIEWS.look; if (view !== to) { view = to; near2 = 1; } }
  /* it goes over to the new place, the short way round */
  function look(v, over) { view = v; const y = tab === 'board' && api.bench?.end === 'rear' && v.near ? Math.PI - v.yaw : v.yaw; if (over && !cut) goal = { yaw: yaw + Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw)), up: v.up }; else { goal = null; yaw = y; up = v.up; } }
  function aim(over) { const b = tab === 'board' && api.bench; if (b?.shapes || b?.key === 'lean') { near2 = 1; look(b.shapes ? VIEWS.shapes : { tall: 4, at: 0, yaw: 0.9, up: 0.7, wide: 1.15 }, over); return; } if (b && FROM[b.key]) { look(VIEWS[FROM[b.key]], over); return; } if (b?.side) { look(VIEWS.rubber, over); return; }
    const d = tab === 'skater' && SHOWS[key]; look(VIEWS[b ? b.part : d ? d.view || 'skater' : tab] || VIEWS[tab], over); }
  function place(free, dt) {
    room = free;     renderer.getSize(size); const W = size.x, H = Math.max(1, size.y), k = cut || still ? 1 : 1 - Math.exp(-dt * 6), off = tab === 'board' && view.near ? (view === VIEWS.step ? board.step : board.end(api.bench.end)) : 0; cut = false;
    tall += (view.tall - tall) * k; mid += (view.at - mid) * k; ahead += (off - ahead) * k; wide += ((tab === 'board' && !view.near && !view.close && !path && !api.bench?.shapes ? Math.max(view.wide, (1.2 * span) / view.tall) : view.wide) - wide) * k; /* a long board needs more room */ if (goal) { yaw += (goal.yaw - yaw) * k; up += (goal.up - up) * k; }
    const high = Math.max(tall, (tall * wide * free.h) / Math.max(1, free.w)), dist = (high * H) / free.h / 2 / Math.tan((FOV * Math.PI) / 360) / near2, a = facing + yaw, low = Math.sin(up) * dist; lift = tab === 'board' && !path ? Math.max(HOVER, 0.12 - mid - low) : 0; // it rises when it is looked at from underneath. As tall as asked for, or as wide as it needs on a narrow screen
    at.set(here.x + ahead, mid + lift, here.z); camera.aspect = W / H; camera.position.set(at.x + Math.cos(a) * Math.cos(up) * dist, Math.max(0.05, at.y + low), at.z + Math.sin(a) * Math.cos(up) * dist); camera.far = dist + 40; camera.lookAt(at);
    camera.setViewOffset(W, H, W / 2 - (free.x + free.w / 2), H / 2 - (free.y + free.h / 2), W, H); scene.fog.near = dist + 1.5; scene.fog.far = dist + 13; ground(here.x, here.z);
  }

  let shown = ''; const api = {
    bench: null,
    /// The clothes editor (rack.js) while its tab is open: what of him lights up, and where the picture goes.
    rack: null,
    /// Which tab is open.
    show(id) { tab = id; key = null; list = ['mix']; start(); body = null; cut = true; tip = open = 0; near2 = 1; mine = false; ents.clear(); if (board) board.group.visible = shade.visible = id === 'board'; if (three) choice(false); path = null; api.bench = null; shown = ''; aim(); },
    /// The row of the Skater tab that is being set, or null for a bit of everything. He goes over to its moves from where he is.
    demo(k) { if (tab !== 'skater' || k === key || (k && !SHOWS[k])) return; key = k; list = k ? SHOWS[k].moves : ['mix']; start(); aim(); },
    get doing() { if (tab !== 'skater' || !key || !body) return ''; const m = move(); return m.say + (m.free ? `, ${speed(body.s.speed)}` : ''); },
    turn(dx, dy) { goal = null; mine = true; yaw += dx; up = Math.max(under(), Math.min(1.35, up + dy)); held = 4; },
    zoom(times) { near2 = Math.max(0.5, Math.min(3.5, near2 * times)); mine = true; held = 4; },
    /// What of the board is under this point of the window: { part, end }, { shape }; of him the name of a part of his clothes, or head, hands, feet; or null.
    pick(x, y) {
      if (tab === 'skater' || (tab === 'board' && !board)) return null; const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((x / size.x) * 2 - 1, 1 - (y / size.y) * 2), camera); if (tab === 'look') return ents.hit('you', ray)?.spot || null; // of him
      if (api.bench?.shapes) { const far = (o) => Math.abs((flat(v0.set(0, -0.05, 0), o.group.matrixWorld)?.[1] ?? 1e6) - y), o = three && [...three].sort((p, q) => far(p) - far(q))[0]; return o && far(o) < 60 ? { shape: o.shape } : null; } // the nearest: a finger is not exact
      return board.hit(ray);
    },
    get marks() { return measure(); },
    get body() { return body; }, get board() { return board; }, camera, scene,
    /// Moves everything on and draws it over whatever is on the screen. Call it once the page has drawn everything else.
    frame(dt, free) {
      clock += dt; held = Math.max(0, held - dt); if (tab === 'board') { const b = api.bench, place1 = b ? (b.shapes ? 'shapes' : b.key === 'lean' ? 'lean' : `${b.part} ${b.end}`) : '', now = b?.key ? `${place1} ${b.key} ${b.side}` : place1; if (now !== shown) { const same = shown.split(' ', 2).join(' ') === place1; shown = now; if (!same) { mine = false; near2 = 1; } if (!mine) aim(true); } }
      ents.begin(); if (tab === 'board') hover(dt); else if (tab === 'look') { stand(); dressing(dt); } else ride(dt); ents.end(dt); place(free, dt);
      const tone = renderer.toneMapping, clear = renderer.autoClear, target = renderer.getRenderTarget(); renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; renderer.setRenderTarget(null); renderer.render(scene, camera); renderer.toneMapping = tone; renderer.autoClear = clear; renderer.setRenderTarget(target);
    },
    dispose() { ents.dispose(); dispose(); for (const b of three || []) b.dispose(); if (board) { board.dispose(); shade.geometry.dispose(); shade.material.map.dispose(); shade.material.dispose(); } },
  };
  return api;
}
