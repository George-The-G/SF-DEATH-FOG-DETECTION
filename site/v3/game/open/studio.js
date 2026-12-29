/* The picture on the skater page. Look: you, off your board, so that only your clothes are seen. Board: the board alone, hovering, as it was measured (render/board.js), near the part that is worked on.
   Skater: you, riding, with your own body, board and style: the game's own ride (skater/player2.js) with a thumb that goes round and round, on a road without end. For the setting that was touched last it
   rides the moves in which that one shows most (SHOWS), one after the other, so that both ends of a slider can be told apart.
     studio = createStudio({ THREE, renderer, me, F, still }); studio.show(id of a tab in gear.js); studio.demo(key of a row, or null); studio.bench = { part, end, lean } or null, what the workbench has in hand;
     every frame studio.frame(dt, free); studio.turn(dx, dy) by a finger; studio.doing: what he shows just now, in words, or ''
   free = { x, y, w, h }: the part of the window nothing lies over, in CSS pixels. still: the device asks for little movement, so what moves only for looks does not. */
import { BTN } from '../core/const.js';
import { createEntities } from '../render/entities.js'; // its own: inside the city, F.createEntities gives the ones that stand in the street
import { createBoard } from '../render/board.js';
import { SHAPE_OF, buildOf } from '../skater/workshop.js';
import { PRESETS } from '../skater/hardware.js';
import { DRAWN_AS, hardwareForGear } from './gear.js';
import { makeRoom } from './room.js';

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
  push: { say: 'pushing', v: 0, free: true, steps: [[12, 0, 0, 0], [6, 0, 100, PUSH], [52, 0, 0, 0]] },
};
/* which moves show a setting, and from where. Chosen by measuring how far apart the joints are with the slider at its two ends (tests_js/game/studio.test.mjs). */
export const SHOWS = {
  stance: { moves: ['roll', 'carve'] }, strength: { moves: ['carve', 'heelUp'] }, push: { moves: ['push'], view: 'whole' }, skill: { moves: ['toe', 'link'] }, arms: { moves: ['carve', 'toe'] },
  height: { moves: ['roll', 'carve', 'heel'], view: 'whole' }, wind: { moves: ['fast', 'toeUp'] }, kick: { moves: ['heelUp', 'toe'] }, width: { moves: ['roll', 'carve'], view: 'feet' }, front: { moves: ['roll', 'heel'], view: 'feet' }, back: { moves: ['heelUp', 'toe'], view: 'feet' },
};
/* where the camera stands: how much of the window's free height the picture is (m), the height looked at, the first turn round him (rad, 0 = ahead of him) and up, and how wide it has to be beside that height */
const VIEWS = {
  look: { tall: 2.5, at: 1.05, yaw: 0.5, up: 0.1, wide: 0.36 }, skater: { tall: 2.5, at: 0.8, yaw: 0.5, up: 0.2, wide: 0.62 }, whole: { tall: 2.6, at: 0.9, yaw: 0.9, up: 0.16, wide: 0.62 }, jump: { tall: 3.1, at: 1.15, yaw: 0.5, up: 0.12, wide: 0.62 }, feet: { tall: 1.25, at: 0.32, yaw: 0.85, up: 0.5, wide: 0.8 },
  board: { tall: 0.6, at: 0, yaw: 1.05, up: 0.42, wide: 1.75 }, deck: { tall: 0.6, at: 0, yaw: 1.2, up: 0.32, wide: 1.75 }, wheels: { tall: 0.5, at: -0.05, yaw: 1.15, up: 0.12, wide: 1.95 },
  trucks: { tall: 0.27, at: -0.05, yaw: 0.75, up: -0.32, wide: 1.1, near: true }, bushings: { tall: 0.17, at: -0.045, yaw: 0.8, up: -0.3, wide: 1.1, near: true },
};
const FOV = 30, HOVER = 0.42, ease = (x) => x * x * (3 - 2 * x);

/** The board he has on the page, as a build: his own, or the ready-made one or the sliders taken apart. */
export function boardShown(me, real) {
  if (real && me.garage?.riding) return me.garage.riding; const setup = me.chosen('setup'); if (real && PRESETS[setup]) return buildOf(PRESETS[setup], SHAPE_OF[setup]);
  const g = Object.fromEntries(['board', 'trucks', 'rebound', 'wheels'].map((k) => [k, me.chosen(k)])); return buildOf(hardwareForGear(g), Object.keys(DRAWN_AS).find((k) => DRAWN_AS[k] === g.board) || 'double');
}

export function createStudio({ THREE, renderer, me, F, still = false }) {
  const { scene, ground, dispose } = makeRoom(THREE), camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 60), at = new THREE.Vector3();
  const ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 3, maxFar: 1, maxVehicles: 1, morePoses: true });
  /* flat, and it goes on for ever; along x there is a street to line up with */
  const world = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
  let tab = 'look', key = null, view = VIEWS.look, body = null, owed = 0, clock = 0, yaw = view.yaw, up = view.up, facing = 0, tall = view.tall, mid = view.at, ahead = 0, wide = view.wide, calm = 0, cut = true;
  const pose = {}, input = { steer: 0, thr: 0, btn: 0 }, env = { tick: 0, wetMinute: 0, cars: null }, size = new THREE.Vector2(), here = { x: 0, z: 0 };

  // @sec: riding
  let riding = null; const onBoard = () => { const { preset, own } = me.setup, k = JSON.stringify([preset, own]); if (k !== riding) { riding = k; body.setPreset?.(preset, own); } }; // the board he has on the page, under him at once
  let list = ['mix'], nth = 0, step = 0, left = 0; const move = () => MOVES[list[nth]], start = () => { nth = step = 0; left = move().steps[0][0]; };
  function fresh() { body = F.createPlayerBody(world, 'skater'); riding = null; onBoard(); Object.assign(body.s, me.ride); body.place(0, 0, 0, move().v); start(); facing = 0; calm = 0; cut = true; ents.clear(); }
  function tick() {
    onBoard(); const s = body.s; Object.assign(s, me.ride); if (left <= 0) { if (++step >= move().steps.length) { step = 0; nth = (nth + 1) % list.length; } left = move().steps[step][0]; }
    const m = move(), q = m.steps[step], way = s.stance; input.steer = q[1] * way; input.thr = q[2]; input.btn = q[3]; left--; env.tick++;
    if (!m.free && s.speed > 0.3 && !(input.btn & S)) { const k = 1 + Math.max(-0.02, Math.min(0.03, (m.v - s.speed) * 0.02)); s.vx *= k; s.vz *= k; } // no hill here: between slides something has to keep him going
    else if (m.free && s.speed > s.pushTop + 0.5) { s.vx *= 0.985; s.vz *= 0.985; } // the slider came down: he is soon back where his legs matter
    body.step(input, env); if (s.afoot || (!m.free && s.speed < 1.2 && !(input.btn & S)) || s.safeT > 0) { s.safeT = 0; if (++calm > 50) fresh(); } else calm = 0; // off, or stopped: once it has been seen, from the start
  }
  function ride(dt) {
    if (!body) fresh(); owed = Math.min(0.1, owed + dt); while (owed >= TICK) { owed -= TICK; tick(); }
    const own = pose.ownBody, ownStyle = pose.ownStyle; Object.assign(pose, body.s); pose.ownBody = own; pose.ownStyle = ownStyle; pose.id = 'me'; if (pose.figure) F.dress(pose, me.style); me.dressUp(pose); ents.skater(pose);
    here.x = pose.x; here.z = pose.z; const d = Math.atan2(Math.sin(pose.h - facing), Math.cos(pose.h - facing)); facing += d * (cut ? 1 : 1 - Math.exp(-dt * 2.5));
  }

  // @sec: standing, and the board alone
  const stood = { id: 'you', x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, kick: 0, tuck: 0, bare: true };
  function stand() { stood.move = still ? 'stand' : 'wait'; stood.stance = me.stance; me.dressUp(stood); ents.skater(stood); here.x = here.z = facing = 0; }
  let board = null, shade = null, tip = 0; const paint = { deck: 0, wheels: 0, trucks: 0 };
  function hover(dt) {
    if (!board) {
      board = createBoard(THREE); scene.add(board.group); const n = 32, px = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) px[i * 4 + 3] = 150 * ease(Math.max(0, 1 - Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5));
      const map = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true; shade = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })); shade.position.y = 0.01; scene.add(shade);
    }
    const worn = me.dressUp({}); paint.deck = worn.deck; paint.wheels = worn.kit.wheels; paint.trucks = worn.kit.trucks; board.set(boardShown(me, !!F.sim2), paint);
    const b = api.bench, near = !!b && VIEWS[b.part]?.near, to = !near ? 0 : ((b.lean * Math.PI) / 180) * (still ? 1 : Math.sin(clock * 1.5)); tip += (to - tip) * (1 - Math.exp(-dt * 8)); board.lean(tip); // at work on a truck it leans as far as the Lean slider says, and the axles steer
    board.group.position.y = lift + (still || near ? 0 : 0.012 * Math.sin(clock * 1.3)); here.x = here.z = facing = 0; if (!still && !near && !held) yaw += dt * 0.25;
  }

  // @sec: camera
  let held = 0, lift = 0; const under = () => (tab === 'board' ? -1.2 : 0.02);
  function look(v) { view = v; yaw = v.yaw; up = v.up; }
  function aim() { const b = tab === 'board' && api.bench, d = tab === 'skater' && SHOWS[key]; look(VIEWS[b ? b.part : d ? d.view || 'skater' : tab] || VIEWS[tab]); }
  function place(free, dt) {
    renderer.getSize(size); const W = size.x, H = Math.max(1, size.y), k = cut ? 1 : 1 - Math.exp(-dt * 6), off = tab === 'board' && view.near ? board.end(api.bench.end) : 0; cut = false;
    tall += (view.tall - tall) * k; mid += (view.at - mid) * k; ahead += (off - ahead) * k; wide += (view.wide - wide) * k;
    const high = Math.max(tall, (tall * wide * free.h) / Math.max(1, free.w)), dist = (high * H) / free.h / 2 / Math.tan((FOV * Math.PI) / 360), a = facing + yaw, low = Math.sin(up) * dist; lift = tab === 'board' ? Math.max(HOVER, 0.12 - mid - low) : 0; // it rises when it is looked at from underneath. As tall as asked for, or as wide as it needs on a narrow screen
    at.set(here.x + ahead, mid + lift, here.z); camera.aspect = W / H; camera.position.set(at.x + Math.cos(a) * Math.cos(up) * dist, Math.max(0.05, at.y + low), at.z + Math.sin(a) * Math.cos(up) * dist); camera.far = dist + 40; camera.lookAt(at);
    camera.setViewOffset(W, H, W / 2 - (free.x + free.w / 2), H / 2 - (free.y + free.h / 2), W, H); scene.fog.near = dist + 1.5; scene.fog.far = dist + 13; ground(here.x, here.z);
  }

  let shown = ''; const api = {
    bench: null,
    /// Which tab is open.
    show(id) { tab = id; key = null; list = ['mix']; body = null; cut = true; tip = 0; ents.clear(); if (board) board.group.visible = shade.visible = id === 'board'; api.bench = null; shown = ''; aim(); },
    /// The row of the Skater tab that is being set, or null for a bit of everything. He goes over to its moves from where he is.
    demo(k) { if (tab !== 'skater' || k === key || (k && !SHOWS[k])) return; key = k; list = k ? SHOWS[k].moves : ['mix']; start(); aim(); },
    get doing() { if (tab !== 'skater' || !key || !body) return ''; const m = move(); return m.say + (m.free ? `, ${Math.round(body.s.speed / 0.44704)} mph` : ''); },
    turn(dx, dy) { yaw += dx; up = Math.max(under(), Math.min(1.35, up + dy)); held = 4; },
    get body() { return body; }, get board() { return board; }, camera, scene,
    /// Moves everything on and draws it over whatever is on the screen. Call it once the page has drawn everything else.
    frame(dt, free) {
      clock += dt; held = Math.max(0, held - dt); if (tab === 'board') { const b = api.bench, now = b ? `${b.part} ${b.end}` : ''; if (now !== shown) { shown = now; aim(); } }
      ents.begin(); if (tab === 'board') hover(dt); else if (tab === 'look') stand(); else ride(dt); ents.end(dt); place(free, dt);
      const tone = renderer.toneMapping, clear = renderer.autoClear, target = renderer.getRenderTarget(); renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; renderer.setRenderTarget(null); renderer.render(scene, camera); renderer.toneMapping = tone; renderer.autoClear = clear; renderer.setRenderTarget(target);
    },
    dispose() { ents.dispose(); dispose(); if (board) { board.dispose(); shade.geometry.dispose(); shade.material.map.dispose(); shade.material.dispose(); } },
  };
  return api;
}
