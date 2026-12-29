/* The skater on the skater page, riding: your own body, board and clothes on a road without end, so that every setting shows what it does while it is moved.
   It is the game's own ride (skater/player.js) with a thumb that goes round and round (LOOPS), drawn by the game's own figures (render/entities.js), in a scene of its own that is put over the city's picture.
     studio = createStudio({ THREE, renderer, me, F }); studio.show(id of a tab in gear.js); every frame studio.frame(dt, free); studio.turn(dx, dy) by a finger
   free = { x, y, w, h }: the part of the window nothing lies over, in CSS pixels. */
import { BTN } from '../core/const.js';
import { createEntities } from '../render/entities.js'; // its own: inside the city, F.createEntities gives the ones that stand in the street
import { makeRoom } from './room.js';

const TICK = 1 / 60, S = BTN.SLIDE;
/* what the thumb does, for each tab: [until tick, steer, thr, buttons], and how fast he goes (m/s). steer + is toward the toes for a goofy rider; turned round for the other */
const LOOPS = {
  look: { v: 6, steps: [[200, 24, -10, 0], [400, -24, -10, 0]] },
  board: { v: 7.5, steps: [[90, 80, 20, 0], [180, -80, 20, 0], [270, 80, 45, 0], [360, -80, 45, 0]] },
  skater: { v: 11, steps: [[50, 0, -10, 0], [115, 75, 40, 0], [180, -75, 40, 0], [215, 30, 60, 0], [285, -127, 20, S], [335, 0, 0, 0], [365, -30, 60, 0], [430, 127, 90, S], [485, 0, -20, 0], [530, 127, 30, S], [600, -127, 30, S], [660, 0, 0, 0]] },
};
/* where the camera stands: how much of the window's free height the picture is (m), the height looked at, and the first turn round him (rad, 0 = ahead of him) and up */
const VIEWS = { look: { tall: 2.2, at: 0.94, yaw: 0.65, up: 0.12 }, board: { tall: 1.0, at: 0.24, yaw: 1.05, up: 0.42 }, skater: { tall: 2.5, at: 0.8, yaw: 0.5, up: 0.2 } };
const FOV = 30;

export function createStudio({ THREE, renderer, me, F }) {
  const { scene, ground, dispose } = makeRoom(THREE), camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60), at = new THREE.Vector3();
  const ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 3, maxFar: 1, maxVehicles: 1, morePoses: true });
  /* flat, and it goes on for ever; along x there is a street to line up with */
  const world = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
  let body = null, t = 0, owed = 0, loop = LOOPS.look, view = VIEWS.look, yaw = view.yaw, up = view.up, facing = 0, tall = view.tall, mid = view.at, calm = 0; const pose = {}, input = { steer: 0, thr: 0, btn: 0 }, env = { tick: 0, wetMinute: 0, cars: null }, still = new THREE.Vector2();

  let riding = null; const onBoard = () => { const { preset, own } = me.setup, key = JSON.stringify([preset, own]); if (key !== riding) { riding = key; body.setPreset?.(preset, own); } }; // the board he has on the page, under him at once
  function fresh() { body = F.createPlayerBody(world, 'skater'); riding = null; onBoard(); Object.assign(body.s, me.ride); body.place(0, 0, 0, loop.v); t = 0; facing = 0; ents.clear(); }
  function tick() {
    onBoard(); const s = body.s, end = loop.steps[loop.steps.length - 1][0]; Object.assign(s, me.ride); if (t >= end) t = 0; const step = loop.steps.find((q) => t < q[0]), way = s.stance;
    input.steer = step[1] * way; input.thr = step[2]; input.btn = step[3]; t++; env.tick++;
    if (s.speed > 0.3 && !(input.btn & S)) { const k = 1 + Math.max(-0.01, Math.min(0.03, (loop.v - s.speed) * 0.02)); s.vx *= k; s.vz *= k; } // no hill here: between slides something has to keep him going
    body.step(input, env); if (s.afoot || (s.speed < 1.2 && !(input.btn & S)) || s.safeT > 0) { s.safeT = 0; if (++calm > 50) { calm = 0; fresh(); } } else calm = 0; // off, or stopped: once it has been seen, from the start
  }
  function place(free, dt) {
    renderer.getSize(still); const W = still.x, H = Math.max(1, still.y), k = 1 - Math.exp(-dt * 6); tall += (view.tall - tall) * k; mid += (view.at - mid) * k;
    const s = pose, d = Math.atan2(Math.sin(s.h - facing), Math.cos(s.h - facing)); facing += d * (1 - Math.exp(-dt * 2.5));
    const high = Math.max(tall, (tall * 0.62 * free.h) / Math.max(1, free.w)), dist = (high * H) / free.h / 2 / Math.tan((FOV * Math.PI) / 360), a = facing + yaw; // as tall as asked for, or as wide as he needs on a narrow screen
    at.set(s.x, mid, s.z); camera.aspect = W / H; camera.position.set(at.x + Math.cos(a) * Math.cos(up) * dist, at.y + Math.sin(up) * dist, at.z + Math.sin(a) * Math.cos(up) * dist); camera.far = dist + 40; camera.lookAt(at);
    camera.setViewOffset(W, H, W / 2 - (free.x + free.w / 2), H / 2 - (free.y + free.h / 2), W, H); scene.fog.near = dist + 1.5; scene.fog.far = dist + 13; ground(s.x, s.z);
  }
  return {
    /// Which tab is open: what he rides, and how near the camera is.
    show(id) { const l = LOOPS[id] || LOOPS.look; if (l !== loop || !body) { loop = l; fresh(); } view = VIEWS[id] || VIEWS.look; yaw = view.yaw; up = view.up; },
    turn(dx, dy) { yaw += dx; up = Math.max(0.02, Math.min(1.1, up + dy)); },
    get body() { return body; }, camera, scene,
    /// Moves him on and draws him over whatever is on the screen. Call it once the page has drawn everything else.
    frame(dt, free) {
      if (!body) fresh(); owed = Math.min(0.1, owed + dt); while (owed >= TICK) { owed -= TICK; tick(); }
      const own = pose.ownBody, ownStyle = pose.ownStyle; Object.assign(pose, body.s); pose.ownBody = own; pose.ownStyle = ownStyle; pose.id = 'me'; if (pose.figure) F.dress(pose, me.style); me.dressUp(pose); ents.begin(); ents.skater(pose); ents.end(dt); place(free, dt);
      const tone = renderer.toneMapping, clear = renderer.autoClear, target = renderer.getRenderTarget(); renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; renderer.setRenderTarget(null); renderer.render(scene, camera); renderer.toneMapping = tone; renderer.autoClear = clear; renderer.setRenderTarget(target);
    },
    dispose() { ents.dispose(); dispose(); },
  };
}
