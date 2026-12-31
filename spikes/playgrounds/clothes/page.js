/* Clothes in the wind: the player's skater as he is on beta beside the same one in cloth (render/garments.js), in the same ride and the same wind. All of it is the app's own code: the figure, the ride (skater/player2.js), the rain (render/fx.js).
   ?scene=&show=&set=&top=&fit=&cuffs=&hem=&legs=&legfit=&ankles=&fabric=&height=&wind=&from= open it on a choice; hold=1&weave=1 or 2 shows the simpler clothes a slow phone gets. window.__play is for taking pictures. */
import * as THREE from 'three';
import { createEntities } from '../../../site/v3/game/render/entities.js';
import { createFx } from '../../../site/v3/game/render/fx.js';
import { makeRoom } from '../../../site/v3/game/open/room.js';
import { createBody, dress } from '../../../site/v3/game/skater/player2.js';
import { MOVES } from '../../../site/v3/game/open/studio.js';
import { FRESH, JACKETS, TABS, rideOf, styleOf, wearOf } from '../../../site/v3/game/open/gear.js';

const MPH = 0.44704, TICK = 1 / 60, $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ride = (mph, low = 0) => ({ v: mph * MPH, steps: [[600, 0, low, 0]] });
/* what he does, and the wind it starts with (mph) */
const SCENES = {
  storm: { name: 'Standing in a storm', wind: 38, rain: 6 }, breeze: { name: 'Standing, breeze', wind: 9 }, r15: { name: 'Riding 15 mph', move: ride(15), wind: 5 }, r30: { name: '30 mph', move: ride(30), wind: 5 }, r45: { name: '45 mph, low', move: ride(45, 60), wind: 5 }, deep: { name: '45 mph, deepest tuck', move: ride(45, 127), wind: 5 },
  slides: { name: 'Slides', move: MOVES.link, wind: 5 }, wet: { name: 'Carving in a storm', move: MOVES.carve, wind: 34, rain: 6 },
};
/* the choices of the skater page */
const WORN = Object.fromEntries(['top', 'fit', 'cuffs', 'hem', 'legs', 'legfit', 'ankles', 'fabric'].map((k) => [k, Object.fromEntries(TABS[0].rows.find((r) => r.key === k).list.filter((c) => c[0] !== 'suit').map((c) => [c[0], c[1]]))])), SIZES = { short: "4'10\"", usual: "5'10\"", tall: "6'6\"" }, HEIGHT = { short: 0, usual: 0.65, tall: 1 };
/* whole outfits to start from: what is left out is as it comes */
const SETS = { street: ['Baggy street', {}], shell: ['Storm shell', { top: 'shell', cuffs: 'elastic', hem: 'elastic', legfit: 'relaxed', ankles: 'elastic', jacket: 'teal', pants: 'black' }], jogger: ['Hoodie and joggers', { fit: 'relaxed', cuffs: 'rib', hem: 'rib', legfit: 'relaxed', ankles: 'rib', fabric: 'heavy', jacket: 'violet', pants: 'grey' }], bomber: ['Bomber', { top: 'open', cuffs: 'rib', hem: 'rib', legfit: 'fitted', jacket: 'lime', pants: 'black' }], cinched: ['Cinched', { top: 'shell', cuffs: 'cord', hem: 'cord', ankles: 'cord', jacket: 'gold' }], close: ['Close fit', { top: 'tee', fit: 'fitted', legfit: 'fitted', jacket: 'rose', pants: 'navy' }] };
const SHOW = { new: 'Cloth', old: 'Stiff, as it was', both: 'Both' };
const has = (list, id, d) => (id in list ? id : d), pick = { scene: has(SCENES, q.get('scene'), 'storm'), show: has(SHOW, q.get('show'), 'new'), ...Object.fromEntries(Object.keys(WORN).map((k) => [k, has(WORN[k], q.get(k), FRESH[k])])), height: has(SIZES, q.get('height'), 'usual'), set: '', wind: 0, from: +(q.get('from') ?? 60) };

const canvas = document.querySelector('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), room = makeRoom(THREE), { scene } = room, camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
const make = (cloth) => createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 2, maxFar: 1, maxVehicles: 1, morePoses: true, fabric: cloth && (q.has('hold') ? { budget: 1e9, level: Math.max(0, Math.min(2, +q.get('weave') || 0)) } : { budget: 1e9 /* the game goes back to the stiff ones on a slow phone; here they are what there is to see */ }) }), now = make(false), next = make(true), fx = createFx({ THREE, scene, camera, quality: 'high' }), air = { wx: 0, wz: 0, rain: 0, real: 0 }; next.setAir(air); fx.setWeather(air);
const world = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };

let body = null, step = 0, left = 0, owed = 0, yaw = +(q.get('yaw') ?? 0.7), up = 0.12, near = +(q.get('near') ?? 1), facing = 0, cut = true, tick0 = 0; const pose = {}, stood = { id: 'me', x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, kick: 0, tuck: 0, bare: true, stance: 1, move: 'wait' }, gear = { ...FRESH, jacket: 'orange' }, at = new THREE.Vector3();
const move = () => SCENES[pick.scene].move, looks = () => ({ color: JACKETS.find((c) => c[0] === gear.jacket)[2], deck: 0xefe6cf, ...wearOf(gear) }); let look = looks();
function begin() { const m = move(); body = null; step = 0; cut = true; now.clear(); next.clear(); if (!m) return; body = createBody(world); body.setPreset('ryan_zm1', null); Object.assign(body.s, rideOf(gear), { stance: 1 }); body.place(0, 0, 0, m.v); left = m.steps[0][0]; }
function tick() {
  const s = body.s, m = move(); Object.assign(s, rideOf(gear), { stance: 1 }); if (left-- <= 0) { step = (step + 1) % m.steps.length; left = m.steps[step][0]; } const [, steer, thr, btn] = m.steps[step];
  if (s.speed > 0.3 && !(btn & 1)) { const k = 1 + Math.max(-0.02, Math.min(0.03, (m.v - s.speed) * 0.03)); s.vx *= k; s.vz *= k; } body.step({ steer, thr, btn }, { tick: tick0++, wetMinute: 0, cars: null }); if (s.afoot || s.speed < 1) begin();
}
function advance(dt) {
  let p = stood; if (body) { owed = Math.min(0.1, owed + dt); while (owed >= TICK && body) { owed -= TICK; tick(); } if (!body) return; const { ownBody, ownStyle } = pose; Object.assign(pose, body.s, { ownBody, ownStyle }); pose.id = 'me'; if (pose.figure) dress(pose, styleOf(gear)); p = pose; }
  Object.assign(p, look); const a = (pick.from * Math.PI) / 180, r = SCENES[pick.scene].rain || 0; air.wx = -Math.cos(a) * pick.wind * MPH; air.wz = -Math.sin(a) * pick.wind * MPH; air.rain = r; // from: 0 blows into his face as he rides, 90 comes from his right
  for (const e of [now, next]) { e.begin(); e.skater({ ...p, ownBody: p.ownBody }); e.end(dt); }
  const d = Math.atan2(Math.sin(p.h - facing), Math.cos(p.h - facing)); facing += d * (cut ? 1 : 1 - Math.exp(-dt * 2.5)); cut = false; at.set(p.x, 0.98, p.z); room.ground(p.x, p.z); fx.update({ x: p.x, y: 0, z: p.z }, dt, 0);
}
const wide = () => innerWidth >= 900, free = () => { const b = $('bar').getBoundingClientRect(); return wide() ? { x: b.right, w: innerWidth - b.right, h: innerHeight } : { x: 0, w: innerWidth, h: b.top || innerHeight }; };
function draw() {
  const F = free(), both = pick.show === 'both', parts = both ? [[now, 0], [next, 1]] : [[pick.show === 'old' ? now : next, 0]], w = F.w / parts.length; renderer.setScissorTest(true);
  for (const [e, i] of parts) {
    now.group.visible = e === now; next.group.visible = e === next; const x = Math.round(F.x + i * w), bottom = innerHeight - F.h, dist = (Math.max(2.5, (1.5 * F.h) / w) / 2 / Math.tan((32 * Math.PI) / 360)) / near, a = facing + yaw; camera.aspect = w / F.h; camera.updateProjectionMatrix();
    camera.position.set(at.x + Math.cos(a) * Math.cos(up) * dist, Math.max(0.1, at.y + Math.sin(up) * dist), at.z + Math.sin(a) * Math.cos(up) * dist); camera.lookAt(at); scene.fog.near = dist + 1.5; scene.fog.far = dist + 13; renderer.setViewport(x, bottom, w, F.h); renderer.setScissor(x, bottom, w, F.h); renderer.render(scene, camera);
  }
  $('ta').textContent = both ? 'Stiff, as it was' : ''; $('tb').textContent = both ? 'Cloth' : ''; $('ta').style.left = `${F.x + 14}px`; $('tb').style.left = `${F.x + w + 14}px`;
}

/* the choices */
const COMPASS = ['ahead', 'ahead, right', 'the right', 'behind, right', 'behind', 'behind, left', 'the left', 'ahead, left'];
function say() { for (const b of document.querySelectorAll('button')) b.setAttribute('aria-pressed', String(pick[b.dataset.k] === b.dataset.v)); $('wind').value = pick.wind; $('from').value = pick.from; $('windsay').textContent = `${pick.wind} mph`; $('fromsay').textContent = COMPASS[Math.round(pick.from / 45) % 8]; }
function choose(k, v, windToo = true) { pick[k] = v; if (k === 'scene') { if (windToo) pick.wind = SCENES[v].wind; begin(); } if (k in WORN) { gear[k] = v; pick.set = ''; look = looks(); } if (k === 'height') { gear.height = HEIGHT[v]; look = looks(); } if (k === 'set') { for (const w of Object.keys(WORN)) pick[w] = FRESH[w]; const { jacket, pants, ...worn } = SETS[v][1]; Object.assign(pick, worn); Object.assign(gear, Object.fromEntries(Object.keys(WORN).map((w) => [w, pick[w]])), { jacket: jacket || 'orange', pants: pants || 'blue' }); look = looks(); } say(); }
for (const [box, k, list] of [['scenes', 'scene', Object.fromEntries(Object.entries(SCENES).map(([i, s]) => [i, s.name]))], ['show', 'show', SHOW], ['set', 'set', Object.fromEntries(Object.entries(SETS).map(([i, x]) => [i, x[0]]))], ['height', 'height', SIZES], ...Object.keys(WORN).map((k) => [k, k, WORN[k]])]) for (const [v, name] of Object.entries(list)) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name, onclick: () => choose(k, v) }); b.dataset.k = k; b.dataset.v = v; $(box).append(b); }
for (const k of ['wind', 'from']) $(k).oninput = (e) => { pick[k] = +e.target.value; say(); };
const hands = new Map(); let apart = 0; canvas.onpointerdown = (e) => { hands.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); apart = 0; }; canvas.onpointerup = canvas.onpointercancel = (e) => { hands.delete(e.pointerId); apart = 0; };
canvas.onpointermove = (e) => { const h = hands.get(e.pointerId); if (!h) return; if (hands.size === 1) { yaw += (e.clientX - h[0]) * 0.008; up = Math.max(-0.1, Math.min(1.3, up + (e.clientY - h[1]) * 0.006)); } h[0] = e.clientX; h[1] = e.clientY; if (hands.size === 2) { const [a, b] = [...hands.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) near = Math.max(0.5, Math.min(4, near * d / apart)); apart = d; } };
canvas.onwheel = (e) => { near = Math.max(0.5, Math.min(4, near * Math.exp(-e.deltaY * 0.001))); };
const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight, false); }; addEventListener('resize', size); size();
for (const k in WORN) choose(k, pick[k]); if (q.get('set') in SETS) choose('set', q.get('set')); choose('height', pick.height); choose('scene', pick.scene); if (q.has('wind')) { pick.wind = +q.get('wind'); say(); }

let last = 0; const loop = (t) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; advance(calm ? dt * 0.35 : dt); draw(); };
window.__play = { choose, pick, advance, draw, next, hold() { renderer.setAnimationLoop(null); }, look(y, u, n, h = 0.98) { yaw = y; up = u; near = n; at.y = h; } };
if (q.get('hold') !== '1') renderer.setAnimationLoop(loop);
