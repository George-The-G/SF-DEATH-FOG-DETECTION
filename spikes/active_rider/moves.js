/* The page for pushing, tricks and falls (rider.js), drawn with the game's own figure and read with the game's own thumb. A page of its own, so that the slide test page can go on changing. */
import * as THREE from 'three';
import { createCourse } from './course.js';
import { createRider, MOVE } from '../../site/v3/game/skater/rider.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { createAhead } from '../../site/v3/game/skater/ahead.js';
import { createEntities } from '../../site/v3/game/render/entities.js';
import { newThumb, createStrokes, createHand } from '../../site/v3/game/ui/hand.js';
import { createGrabs } from '../../site/v3/game/ui/grabs.js';
import { createCoach, createChoice } from '../../site/v3/game/ui/coach.js';
import { TRICKS } from '../../site/v3/game/sim/tricks.js';
import { createTutor } from './tutor.js';
import { WATCH, HOW } from './watch.js';
import { SKATER_SCALE as K, VIEW_EX, ENTITY_SCALE } from '../../site/v3/game/render/scale.js';

const $ = (id) => document.getElementById(id), JUMP = 1, TRICK = 2, SLIDE = 4, PUSH = 16;
let grade = 0.04, course, rider, see, stance = 1, view = 0, slow = false, demo = null, demoT = 0;
const BODY = createPose(), P = { id: 1, color: 0xf2f4f5, body: BODY }, cam = { h: 0, y: 0, fresh: true };

// @sec: moves to watch: the strokes of a thumb (watch.js), read by the game's own reader and shown as they are made
const shown = createHand(), grabs = createGrabs(); let script = null, watched = '';
const kept = (() => { try { return localStorage; } catch { return null; } })(), coach = createCoach({ choice: createChoice(kept) });
let want = []; const tutor = createTutor({ coach, want: () => want, line: () => innerHeight * 0.7, onGo: () => { thumb.cancel(); start(WATCH[watched].v); }, onShow: () => watch(watched) }); // an example plays round and round until Go
/* no thumb move for a manual yet: numbers that keep it balanced */
const manual = (t) => { if (t > 190) return { steer: 0, thr: t < 215 ? 110 : 0, btn: 0 }; const m = rider.m, on = m.move === MOVE.MANUAL; return { steer: 0, thr: on ? Math.round(Math.max(-127, Math.min(127, -(m.bal * 170 + m.balV * 50)))) : -60, btn: t > 30 && t < 190 ? TRICK : 0 }; };
function watch(k) { watched = k; demo = WATCH[k]; demoT = 0; run = -1; $('place').textContent = 'Test road'; $('hill').hidden = false; setCourse(0.02); rider.place(0, 0, 0, demo.v); cam.fresh = true; $('said').style.opacity = 0; shown.hide(); script = demo.strokes ? createStrokes(demo.strokes, { W: innerWidth, H: innerHeight, top: innerHeight * 0.7, stance }) : null; want = script ? script.want : []; $('hint').style.opacity = 0; $('note').textContent = demo.note || ''; for (const b of $('watch').querySelectorAll('button')) b.setAttribute('aria-pressed', b.textContent === k); }
for (const k in WATCH) { const b = document.createElement('button'); b.textContent = k; b.addEventListener('click', () => { watch(k); tutor.show(k, HOW[k]); }); $('watch').append(b); }

function setCourse(g) { course = createCourse({ bumps: [], halfW: 14, grade: g }); rider = createRider(course); see = createAhead(); drawn = -1e9; }
let town = null, run = -1, loading = false; // run: which of the city's runs, -1 the plain test road
const start = (v = 0) => { demo = script = null; shown.hide(); $('note').textContent = ''; if (run >= 0) { course = town.course(); rider = createRider(course); see = createAhead(); town.place(rider, run); } else { setCourse(grade); rider.place(0, 0, 0, v); } cam.fresh = true; };
const BASE = new URL(document.documentElement.dataset.base, location.href).href;
$('place').addEventListener('click', async () => {
  if (loading) return; const b = $('place'); try { if (!town) { loading = true; b.textContent = 'Loading streets'; town = await (await import('./town.js')).createTown({ THREE, renderer, base: BASE, onProgress: (f) => { b.textContent = `Loading ${Math.round(f * 100)}%`; } }); size(); } run = run + 1 < town.routes.length ? run + 1 : -1; } catch (e) { console.error(e); run = -1; b.textContent = 'Streets did not load'; loading = false; return; }
  loading = false; leave(); b.textContent = run < 0 ? 'Test road' : town.routes[run].zone === 'potrero' ? 'Potrero Hill' : town.routes[run].name.split(': ').pop(); $('hill').hidden = run >= 0; start();
});

// @sec: scene
const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.1, 160), SKY = 0x8fa6b0; renderer.setClearColor(SKY); scene.fog = new THREE.Fog(SKY, 30, 115);
scene.add(new THREE.HemisphereLight(0xeaf3f7, 0x59636a, 1.9)); const sun = new THREE.DirectionalLight(0xfff0d8, 1.7); sun.position.set(-6, 10, 5); scene.add(sun);
let drawn = -1e9; const gy = (x, z = 0) => (course.y(x, z) - 1000) * K, ents = createEntities({ THREE, scene, groundAt: (x, z) => gy(x, z) / VIEW_EX, maxSkaters: 2, maxFar: 1, maxVehicles: 1 });
const road = new THREE.Group(), quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); scene.add(road);
const strip = (w, z, color, up) => { const m = new THREE.Mesh(quad, new THREE.MeshLambertMaterial({ color })); m.scale.set(260, 1, w); m.position.set(0, up, z); road.add(m); }; strip(200, 0, 0x59686a, -0.3); strip(29.2, 0, 0xa9b1b3, -0.12); strip(28, 0, 0x3a4349, 0); for (const z of [-7, 0, 7]) strip(0.1, z, 0xd9b34a, 0.03);
const lines = new THREE.InstancedMesh(quad, new THREE.MeshLambertMaterial({ color: 0x4a555c }), 80); lines.frustumCulled = false; road.add(lines); const mat = new THREE.Matrix4(); for (let i = 0; i < 80; i++) { mat.makeScale(0.07, 1, 28).setPosition((i - 40) * 2, 0.015, 0); lines.setMatrixAt(i, mat); }
function ground(x) { const g = Math.atan(course.grade * K); road.rotation.z = -g; const at = Math.round(x / 2) * 2; road.position.set(at, gy(at), 0); }
const size = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 62 : 48; camera.updateProjectionMatrix(); thumb.size(w, h, h * 0.7, 1); if (town) town.size(w, h); };

// @sec: input
const thumb = newThumb(), keys = new Set(); let ks = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); if (demo) { e.preventDefault(); return; } const t = performance.now(); thumb.down(e.pointerId, e.clientX, e.clientY, t); coach.touch(0, e.pointerId, e.clientX, e.clientY, t); $('hint').style.opacity = 0; e.preventDefault(); });
canvas.addEventListener('pointermove', (e) => { for (const q of e.getCoalescedEvents?.() ?? [e]) { const t = performance.now(); thumb.move(e.pointerId, q.clientX, q.clientY, t); coach.touch(1, e.pointerId, q.clientX, q.clientY, t); } });
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => { const t = performance.now(); thumb.up(e.pointerId, t); coach.touch(2, e.pointerId, 0, 0, t); });
addEventListener('keydown', (e) => { keys.add(e.key); if (/^Arrow| $/.test(e.key)) e.preventDefault(); }); addEventListener('keyup', (e) => keys.delete(e.key)); addEventListener('blur', () => { keys.clear(); thumb.cancel(); });
function read(t) { // keys: arrows, P push, space held and let go to pop, F with an arrow for a flip, F with down on the ground for a manual, Shift to slide
  const i = thumb.read(t); if (!keys.size && Math.abs(ks) < 0.02) return i; const has = (k) => keys.has(k) || keys.has(k.toUpperCase()); ks += ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0) - ks) * 0.15;
  return { steer: Math.round(ks * 127), thr: has('p') ? 60 : keys.has('ArrowUp') ? 100 : keys.has('ArrowDown') ? -60 : 0, btn: (keys.has(' ') ? JUMP : 0) | (has('f') ? TRICK : 0) | (has('p') ? PUSH : 0) | (keys.has('Shift') ? SLIDE : 0) };
}
$('side').addEventListener('click', () => { view = (view + 1) % 3; $('side').textContent = ['Behind', 'Side', 'Front'][view]; cam.fresh = true; });
$('slow').addEventListener('click', () => { slow = !slow; $('slow').setAttribute('aria-pressed', slow); });
$('stance').addEventListener('click', () => { stance = -stance; $('stance').textContent = stance > 0 ? 'Goofy' : 'Regular'; if (demo) watch(watched); });
$('hill').addEventListener('click', () => { grade = { 0: 0.04, 0.04: 0.08, 0.08: 0 }[grade]; $('hill').textContent = `Hill ${Math.round(grade * 100)}%`; leave(); start(); });
const leave = () => { tutor.hide(); for (const b of $('watch').querySelectorAll('button')) b.setAttribute('aria-pressed', false); };
$('again').addEventListener('click', () => { if (tutor.trying) { coach.clear(); start(WATCH[watched].v); } else { leave(); start(); } });

// @sec: loop
let saidT = 0; const same = (a, b) => a.replace(/\W/g, '').toLowerCase() === b.replace(/\W/g, '').toLowerCase(), says = (o) => { if (o.name && tutor.trying && same(o.name, watched)) coach.worked(); if (o.name === 'Gripped up' || o.name === 'Drift') return; $('said').firstChild.textContent = o.name || 'Fell'; $('said').lastChild.textContent = o.name ? '' : `${o.tried}, ${o.got}`; $('said').style.opacity = 1; saidT = 110; };
function tick(t) {
  const m = rider.m, s = rider.s; thumb.stance = rider.opt.stance = stance; thumb.feel(m.move === MOVE.AIR || m.move === MOVE.POP, s.on); let i = read(t);
  if (demo) { if (demoT >= demo.ticks) { if (demoT++ > demo.ticks + 45) watch(watched); return; } i = script ? script.read((demoT++ * 1000) / 60, m.move === MOVE.AIR || m.move === MOVE.POP, s.on) : manual(demoT++);
    if (demo.bad === 1 && m.move === MOVE.AIR && m.fly === 12) { m.free = true; m.goR = 1; m.wr = 5; } if (demo.bad === 2 && demoT > 75 && m.move === MOVE.RIDE && s.on) { s.risk = m.lost = 99; s.astray = s.dir * 0.3; } }
  rider.step(i, says, run >= 0 ? town.cars(s) : null); if (tutor.trying && rider.m.grab && same(TRICKS[rider.m.grab].name, watched)) coach.worked(); P.next = rider.riding && !demo ? see(rider.slider, course, i, 22) : null; if (saidT > 0 && --saidT === 0) $('said').style.opacity = 0; if (run < 0 && s.x > 1500) { s.x -= 1400; cam.fresh = true; }
}
function draw(dt) {
  const s = rider.s, next = P.next; rider.opt.stance = stance; rider.show(P); P.next = P.feetOff ? null : next; hud(); if (run >= 0) { town.draw(P, s, dt, [0, (Math.PI / 2) * stance, Math.PI][view]); return; } P.y = ((P.y - 1000) * K) / VIEW_EX; P.air = (P.air * K) / ENTITY_SCALE; P.pitch = Math.atan((Math.tan(P.pitch) * K) / VIEW_EX); P.bank = 0;
  ground(s.x); ents.begin(); ents.skater(P); ents.end(dt); if (cam.fresh) cam.h = s.h; cam.h += Math.atan2(Math.sin(s.h - cam.h), Math.cos(s.h - cam.h)) * (1 - Math.exp(-dt * 2.6));
  const tall = innerWidth < innerHeight, a = cam.h + [0, (Math.PI / 2) * stance, Math.PI][view], c = Math.cos(a), n = Math.sin(a), D = (view === 1 ? (tall ? 6.4 : 4.4) : 5) * (demo ? 0.9 : 1), y = gy(s.x) + (view === 1 ? 1.0 : 1.9); cam.y = cam.fresh ? y : cam.y + (y - cam.y) * (1 - Math.exp(-dt * 12)); cam.fresh = false;
  camera.position.set(s.x - c * D, Math.max(cam.y, gy(s.x - c * D) + 0.4), s.z - n * D); camera.lookAt(s.x, gy(s.x) + (tall ? (tutor.open ? 0.95 : 0.35) : 0.85), s.z); renderer.render(scene, camera);
}
function hud() {
  if (demo) tutor.at((demoT * 1000) / 60); grabs.draw((script ? script.thumb : thumb).view, { sliding: rider.s.on, grab: rider.m.grab, heels: P.heels }, { W: innerWidth, H: innerHeight, top: innerHeight * 0.7, full: !!script || tutor.trying });
  coach.draw(performance.now(), { W: innerWidth }); if (script) shown.draw(script.hand, (demoT * 1000) / 60, { W: innerWidth });
  const s = rider.s, v = script ? script.thumb.view : thumb.view, b = $('ball'); $('deck').classList.toggle('armed', !!v.trick); if (v.trick) $('trick').textContent = v.trick[0].toUpperCase() + v.trick.slice(1); if (script) v.deck = null; b.style.opacity = v.deck ? 1 : 0; if (v.deck) b.style.transform = `translate(${v.deck.x}px,${v.deck.y}px)`; $('mph').textContent = `${Math.round(s.speed * 2.237)} mph`;
}
let last = performance.now(), acc = 0; function frame(t) { const dt = Math.min(0.05, (t - last) / 1000) * (slow ? 0.25 : 1); last = t; acc += dt; while (acc >= 1 / 60) { acc -= 1 / 60; tick(performance.now()); } draw(dt); requestAnimationFrame(frame); }
addEventListener('resize', () => { size(); if (demo) watch(watched); }); size(); start(); if (!window.__hold) requestAnimationFrame(frame);
window.__test = { set course(c) { course = c; }, get town() { return town; }, start, set view(v) { view = v; }, tick, draw, BODY, P, get rider() { return rider; }, watch: (k, v, st = 1) => { view = v; stance = st; watch(k); }, says };
