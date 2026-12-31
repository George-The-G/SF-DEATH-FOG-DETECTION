/* The clothes editor: the player's skater in clothes of cloth (render/garments.js), and everything an outfit is made of beside him (open/rack.js, the same editor as on the skater page of the game). Point at a part of him to change it.
   All of it is the app's own code: the figure, the ride (skater/player2.js), the rain (render/fx.js).
   ?scene=&wind=&from=&height=&outfit=<code>, or any row of gear.js by its key (&top=tee&neck=vee&sleeves=0.8), and &part=<id of rack.js> open it on a choice; hold=1&weave=1 or 2 shows the simpler clothes a slow phone gets. window.__play is for taking pictures. */
import * as THREE from 'three';
import { createEntities } from '../../../site/v3/game/render/entities.js';
import { createFx } from '../../../site/v3/game/render/fx.js';
import { makeRoom } from '../../../site/v3/game/open/room.js';
import { createBody, dress } from '../../../site/v3/game/skater/player2.js';
import { MOVES } from '../../../site/v3/game/open/studio.js';
import { FRESH, JACKETS, RECUT, allowed, rideOf, styleOf, wearOf } from '../../../site/v3/game/open/gear.js';
import { PIECES, fromCode, putOn } from '../../../site/v3/game/open/outfits.js';
import { createRack } from '../../../site/v3/game/open/rack.js';

const MPH = 0.44704, TICK = 1 / 60, $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ride = (mph, low = 0) => ({ v: mph * MPH, steps: [[600, 0, low, 0]] });
/* what he does, and the wind it starts with (mph) */
const SCENES = {
  storm: { name: 'Standing in a storm', wind: 38, rain: 6 }, breeze: { name: 'Standing, breeze', wind: 9 }, r15: { name: 'Riding 15 mph', move: ride(15), wind: 5 }, r30: { name: '30 mph', move: ride(30), wind: 5 }, r45: { name: '45 mph, low', move: ride(45, 60), wind: 5 }, deep: { name: '45 mph, deepest tuck', move: ride(45, 127), wind: 5 },
  slides: { name: 'Slides', move: MOVES.link, wind: 5 }, wet: { name: 'Carving in a storm', move: MOVES.carve, wind: 34, rain: 6 },
};
const SIZES = { short: "4'10\"", usual: "5'10\"", tall: "6'6\"" }, HEIGHT = { short: 0, usual: 0.65, tall: 1 };
const has = (list, id, d) => (id in list ? id : d), pick = { scene: has(SCENES, q.get('scene'), 'storm'), height: has(SIZES, q.get('height'), 'usual'), wind: 0, from: +(q.get('from') ?? 60) };

const canvas = document.querySelector('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), room = makeRoom(THREE), { scene } = room, camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
const next = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 2, maxFar: 1, maxVehicles: 1, morePoses: true, fabric: (q.has('hold') ? { budget: 1e9, level: Math.max(0, Math.min(2, +q.get('weave') || 0)) } : { budget: 1e9 /* the game goes back to the stiff ones on a slow phone; here they are what there is to see */ }) }), fx = createFx({ THREE, scene, camera, quality: 'high' }), air = { wx: 0, wz: 0, rain: 0, real: 0 }; next.setAir(air); fx.setWeather(air);
const world = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };

let body = null, step = 0, left = 0, owed = 0, yaw = +(q.get('yaw') ?? 0.7), up = 0.12, near = +(q.get('near') ?? 1), facing = 0, cut = true, tick0 = 0; const pose = {}, stood = { id: 'me', x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, kick: 0, tuck: 0, bare: true, stance: 1, move: 'wait' }, gear = { ...FRESH, jacket: 'orange' }, at = new THREE.Vector3();
const move = () => SCENES[pick.scene].move, looks = () => ({ color: JACKETS.find((c) => c[0] === gear.jacket)[2], deck: 0xefe6cf, ...wearOf(gear) }); let look = looks();
function begin() { const m = move(); body = null; step = 0; cut = true; next.clear(); if (!m) return; body = createBody(world); body.setPreset('ryan_zm1', null); Object.assign(body.s, rideOf(gear), { stance: 1 }); body.place(0, 0, 0, m.v); left = m.steps[0][0]; }
function tick() {
  const s = body.s, m = move(); Object.assign(s, rideOf(gear), { stance: 1 }); if (left-- <= 0) { step = (step + 1) % m.steps.length; left = m.steps[step][0]; } const [, steer, thr, btn] = m.steps[step];
  if (s.speed > 0.3 && !(btn & 1)) { const k = 1 + Math.max(-0.02, Math.min(0.03, (m.v - s.speed) * 0.03)); s.vx *= k; s.vz *= k; } body.step({ steer, thr, btn }, { tick: tick0++, wetMinute: 0, cars: null }); if (s.afoot || s.speed < 1) begin();
}
function advance(dt) {
  let p = stood; if (body) { owed = Math.min(0.1, owed + dt); while (owed >= TICK && body) { owed -= TICK; tick(); } if (!body) return; const { ownBody, ownStyle } = pose; Object.assign(pose, body.s, { ownBody, ownStyle }); pose.id = 'me'; if (pose.figure) dress(pose, styleOf(gear)); p = pose; }
  Object.assign(p, look); const a = (pick.from * Math.PI) / 180, r = SCENES[pick.scene].rain || 0; air.wx = -Math.cos(a) * pick.wind * MPH; air.wz = -Math.sin(a) * pick.wind * MPH; air.rain = r; // from: 0 blows into his face as he rides, 90 comes from his right
  next.begin(); next.skater(p); next.end(dt); const { names, amount } = rack.frame(dt); next.glow('me', names, amount);
  const d = Math.atan2(Math.sin(p.h - facing), Math.cos(p.h - facing)); facing += d * (cut ? 1 : 1 - Math.exp(-dt * 2.5)); cut = false; spot(p, dt); room.ground(p.x, p.z); fx.update({ x: p.x, y: 0, z: p.z }, dt, 0);
}
/* what the picture looks at: all of him, or what is being changed */
const mid = new THREE.Vector3(0, 0.98, 0); let tall = 2.5, wideOf = 0.6; function spot(p, dt) { const o = next.clothesAt('me'), l = held ? held : o && rack.look(o.joints, o.K), k = first || calm ? 1 : 1 - Math.exp(-dt * 5); mid.x += ((l ? l.x : 0) - mid.x) * k; mid.y += ((l ? l.y : 0.98) - mid.y) * k; mid.z += ((l ? l.z : 0) - mid.z) * k; tall += ((l ? l.tall : 2.5) - tall) * k; wideOf += ((l ? 0.85 : 0.6) - wideOf) * k; at.set(p.x + mid.x, mid.y, p.z + mid.z); first = false; } let held = null, first = true;
const wide = () => innerWidth >= 900, free = () => { const b = $('bar').getBoundingClientRect(); return wide() ? { x: b.right, w: innerWidth - b.right, h: innerHeight } : { x: 0, w: innerWidth, h: b.top || innerHeight }; };
function draw() {
  const F = free(), x = Math.round(F.x), bottom = innerHeight - F.h, dist = (Math.max(tall, (tall * wideOf * F.h) / F.w) / 2 / Math.tan((32 * Math.PI) / 360)) / near, a = facing + yaw; renderer.setScissorTest(true); camera.aspect = F.w / F.h; camera.updateProjectionMatrix();
  camera.position.set(at.x + Math.cos(a) * Math.cos(up) * dist, Math.max(0.1, at.y + Math.sin(up) * dist), at.z + Math.sin(a) * Math.cos(up) * dist); camera.lookAt(at); scene.fog.near = dist + 1.5; scene.fog.far = dist + 13; renderer.setViewport(x, bottom, F.w, F.h); renderer.setScissor(x, bottom, F.w, F.h); renderer.render(scene, camera);
}

/* the choices */
const COMPASS = ['ahead', 'ahead, right', 'the right', 'behind, right', 'behind', 'behind, left', 'the left', 'ahead, left'];
function say() { for (const b of document.querySelectorAll('#world button')) b.setAttribute('aria-pressed', String(pick[b.dataset.k] === b.dataset.v)); $('wind').value = pick.wind; $('from').value = pick.from; $('windsay').textContent = `${pick.wind} mph`; $('fromsay').textContent = COMPASS[Math.round(pick.from / 45) % 8]; $('doing').textContent = `${SCENES[pick.scene].name}, wind ${pick.wind} mph`; }
function choose(k, v) { pick[k] = v; if (k === 'scene') { pick.wind = SCENES[v].wind; begin(); } if (k === 'height') { gear.height = HEIGHT[v]; look = looks(); } say(); }
for (const [box, k, list] of [['scenes', 'scene', Object.fromEntries(Object.entries(SCENES).map(([i, s]) => [i, s.name]))], ['height', 'height', SIZES]]) for (const [v, name] of Object.entries(list)) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name, onclick: () => choose(k, v) }); b.dataset.k = k; b.dataset.v = v; $(box).append(b); }
/* the editor */
let store = null; try { store = window.localStorage; } catch { /* blocked */ } const WORN = 'deathfog.editor', bar = $('bar'); // what he wears here stays for the next visit
const set = (k, v) => { const was = gear[k]; gear[k] = allowed(k, v); if (gear[k] !== was) for (const x of RECUT[k] || []) gear[x] = null; look = looks(); try { store.setItem(WORN, rack.code); } catch { /* blocked */ } };
const rack = createRack({ get: (k) => gear[k], choose: set, storage: store, redraw(focus, top) { const y = bar.scrollTop; bar.innerHTML = rack.html(); bar.scrollTop = top ? 0 : y; const f = bar.querySelector(focus), row = /data-row/.test(focus); if (row) f?.scrollIntoView({ block: 'center' }); (row ? f?.querySelector('button, input') : f)?.focus({ preventScroll: true }); } });
bar.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) rack.click(b); }); bar.addEventListener('input', (e) => rack.input(e.target, false)); bar.addEventListener('keydown', (e) => rack.key(e)); bar.addEventListener('submit', (e) => e.preventDefault()); bar.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && rack.over(e.target)); bar.addEventListener('pointerleave', () => rack.over(null));
const under = (e) => { const F = free(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((e.clientX - F.x) / F.w) * 2 - 1, 1 - (e.clientY / F.h) * 2), camera); return next.hit('me', ray)?.spot || null; }, tag = $('tag');
for (const k of ['wind', 'from']) $(k).oninput = (e) => { pick[k] = +e.target.value; say(); };
const hands = new Map(); let apart = 0, far = 0; canvas.onpointerdown = (e) => { hands.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); apart = 0; far = hands.size > 1 ? 99 : 0; }; canvas.onpointerup = (e) => { hands.delete(e.pointerId); apart = 0; if (far < 8) { tag.textContent = ''; rack.tap(under(e)); } }; canvas.onpointercancel = (e) => { hands.delete(e.pointerId); apart = 0; };
canvas.onpointermove = (e) => { const h = hands.get(e.pointerId); if (!h) { if (e.pointerType === 'mouse') { const n = rack.hover(under(e)); tag.textContent = n; tag.style.left = `${e.clientX}px`; tag.style.top = `${e.clientY}px`; canvas.style.cursor = n ? 'pointer' : ''; } return; } far += Math.abs(e.clientX - h[0]) + Math.abs(e.clientY - h[1]); if (hands.size === 1 && far >= 8) { yaw += (e.clientX - h[0]) * 0.008; up = Math.max(-0.1, Math.min(1.3, up + (e.clientY - h[1]) * 0.006)); } h[0] = e.clientX; h[1] = e.clientY; if (hands.size === 2) { const [a, b] = [...hands.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) near = Math.max(0.5, Math.min(4, near * d / apart)); apart = d; } };
canvas.onpointerleave = () => { rack.hover(null); tag.textContent = ''; }; canvas.onwheel = (e) => { near = Math.max(0.5, Math.min(4, near * Math.exp(-e.deltaY * 0.001))); };
const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight, false); }; addEventListener('resize', size); size();
let was = null; try { was = q.get('outfit') || store.getItem(WORN); } catch { was = q.get('outfit'); } const wearing = q.has('hold') && !q.get('outfit') ? null : fromCode(was || ''); if (wearing) putOn(wearing, set); for (const k of PIECES) if (q.has(k)) set(k, q.get(k) !== '' && !isNaN(q.get(k)) ? +q.get(k) : q.get(k)); if (q.has('part')) rack.click({ dataset: { part: q.get('part') } }); bar.innerHTML = rack.html();
choose('height', pick.height); choose('scene', pick.scene); if (q.has('wind')) { pick.wind = +q.get('wind'); say(); }

let last = 0; const loop = (t) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; advance(calm ? dt * 0.35 : dt); draw(); };
window.__play = { choose, set, rack, pick, advance, draw, next, camera, hold() { renderer.setAnimationLoop(null); }, look(y, u, n, h = 0.98) { yaw = y; up = u; near = n; held = h === null ? null : { x: 0, y: h, z: 0, tall: 2.5 }; first = true; } };
if (q.get('hold') !== '1') renderer.setAnimationLoop(loop);
