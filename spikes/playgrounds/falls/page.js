/* How he falls: the body of skater/tumble.js with the reflexes of skater/reflex.js, drawn by the app's own figure, on an endless hill. Beside it the same body limp, and today's fall (skater/rider.js).
   ?kind=&who=&mph=&seed= open it on a choice; hold=1 stops the clock, window.__play is for taking pictures. */
import * as THREE from 'three';
import { createEntities } from '../../../site/v3/game/render/entities.js';
import { setViewEx } from '../../../site/v3/game/render/scale.js';
import { makeRoom } from '../../../site/v3/game/open/room.js';
import { FRESH, JACKETS, rideOf, wearOf } from '../../../site/v3/game/open/gear.js';
import { createBody, dress } from '../../../site/v3/game/skater/player2.js';
import { createTumble, SPOT, SPOTS } from '../../../site/v3/game/skater/tumble.js';
import { OUT } from '../../../site/v3/game/skater/harm.js';
import { createReflex, SAYS, SEES } from '../../../site/v3/game/skater/reflex.js';
import { KIND, makeFall, throwOff, hurts } from './falls.js';
import { mindOf } from '../../../site/v3/game/skater/fall_net.js';
import TRAINED from '../../../site/v3/game/skater/fall_weights.js';

const MPH = 0.44704, $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches; setViewEx(1);
const WHO = { fights: ['Fights back', 'He fights until the damage knocks him out. Steer him with the stick to save him, or to make it worse.'], limp: ['Limp', 'The same body and the same fall, with no muscles. You can still nudge him.'], today: ['Today', 'The fall in the game now: always the same one.'] };
const NAMES = { 'high side': 'High side', 'low side': 'Low side', 'stopped board': 'Board stops dead', 'bad landing': 'Bad landing', 'step off': 'Slow step off', backwards: 'Over backwards', 'hit by a car': 'Hit by a car', 'into a wall': 'Into a wall' };
const USUAL = { 'high side': 26, 'low side': 24, 'stopped board': 16, 'bad landing': 18, 'step off': 8, backwards: 14, 'hit by a car': 14, 'into a wall': 20 };
const pick = { who: WHO[q.get('who')] ? q.get('who') : 'fights', kind: NAMES[q.get('kind')] ? q.get('kind') : 'high side', seed: +(q.get('seed') || 1), mph: 0, slow: q.has('slow') }; pick.mph = +(q.get('mph') || USUAL[pick.kind]);

const canvas = document.querySelector('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), room = makeRoom(THREE), { scene } = room, camera = new THREE.PerspectiveCamera(38, 1, 0.05, 120), slope = { x: 0, z: 0 }, high = (x, z) => -(slope.x * x + slope.z * z);
const people = createEntities({ THREE, scene, groundAt: Object.assign((x, z) => high(x, z), { o: { nx: 0, ny: 1, nz: 0, kerb: 0, lift: 0 } }), maxSkaters: 2, maxFar: 1, maxVehicles: 1, morePoses: true });
const floor = scene.children.find((o) => o.isMesh && o.geometry.type === 'PlaneGeometry'), wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.4, 9), new THREE.MeshLambertMaterial({ color: 0x9a8f80 })); scene.add(wall); wall.visible = false; scene.fog.near = 14; scene.fog.far = 45;
const gear = { ...FRESH, jacket: 'orange', pads: 'black', gloves: 'black' }, look = { color: JACKETS.find((c) => c[0] === gear.jacket)[2], deck: 0xefe6cf, ...wearOf(gear) };
const body = createTumble(), reflex = createReflex(body), mind = mindOf(TRAINED), say = new Float64Array(SAYS), see = new Float64Array(SEES), sore = {};
const flat = { minute: 0, surface: (x, z, hx, hz, o = {}) => { const n = Math.hypot(1, slope.x, slope.z); return Object.assign(o, { y: high(x, z), nx: slope.x / n, ny: 1 / n, nz: slope.z / n, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: 1, tz: 0, grade: 0, node: -1, wet: 0 }); }, collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0 }) };

let f = null, t = 0, owed = 0, game = null, p = null, board = null, before = 0, rest = 0, tally = null, yaw = +(q.get('yaw') ?? 1.05), up = +(q.get('up') ?? 0.16), near = +(q.get('near') ?? 1), at = new THREE.Vector3(), cut = true;
const LEAD = 26, DONE = 60; // ticks of riding shown before he comes off; and how long he lies there
function begin() {
  f = makeFall(pick.seed, pick.kind); f.v = pick.mph * MPH; t = -LEAD; rest = 0; cut = true; tally = { head: 0, most: 0, pads: 0, all: 0, feet: true, first: '' }; people.clear(); owed = 0;
  throwOff(body, reflex, f); const g = body.planes[0]; slope.x = g.nx / g.ny; slope.z = g.nz / g.ny; say.fill(0); game = null; wall.visible = f.wall != null; if (f.wall != null) { wall.position.set(f.wall + 0.15, 0.9, 0); wall.rotation.y = -f.crooked; }
  if (pick.who === 'today') { game = createBody(flat); game.setPreset('ryan_zm1', null); Object.assign(game.s, rideOf(gear), { stance: f.stance }); game.place(-f.v * LEAD / 60, 0, 0, f.v); wall.visible = false; }
  const psi = f.across > 0.45 ? (f.toes >= 0 ? 1 : -1) * f.stance * Math.PI / 2 * f.across : 0; p = { id: 'me', x: 0, y: 0, z: 0, h: 0, yaw: psi, slide: psi, rawSlide: true, vx: f.v, vz: 0, speed: f.v, air: 0, lean: 0, state: psi ? 4 : 1, trick: 0, kick: 0, tuck: 0, stance: f.stance, low: 1 - f.low, fallen: null, joints: new Float32Array(51), deckAt: [0, 0, 0, 0, 0, 0.1, 0] };
  board = { x: 0, z: 0, v: f.trip > 0.4 ? f.v * 0.25 : f.trip < 0 ? f.v * 1.3 : f.v * 0.9, h: psi, off: f.across ? 0.7 * (f.crooked > 0 ? 1 : -1) : 0, go: f.wall != null ? -0.25 : 1 }; label();
}
/* your say in the fall: the stick (or arrows, WASD), as you see it on the screen; Space or the button lets him go limp */
const lead = { sx: 0, sy: 0, x: 0, z: 0, limp: false }, keys = new Set(), KEY = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1] }, stick = $('stick'), knob = stick.firstElementChild; let held = null;
function aim() {
  let x = lead.sx, y = lead.sy; for (const k of keys) { x += KEY[k][0]; y += KEY[k][1]; } const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  const a = turned(), fx = -Math.cos(a), fz = -Math.sin(a); lead.x = fx * y - fz * x; lead.z = fz * y + fx * x; // up is away from the camera
}
const push = (e) => { const b = stick.getBoundingClientRect(), R = b.width / 2, x = (e.clientX - b.left - R) / R, y = (e.clientY - b.top - R) / R, l = Math.max(1, Math.hypot(x, y)); lead.sx = x / l; lead.sy = -y / l; knob.style.transform = `translate(${lead.sx * R * 0.6}px,${-lead.sy * R * 0.6}px)`; }, leave = () => { held = null; lead.sx = lead.sy = 0; knob.style.transform = ''; };
stick.onpointerdown = (e) => { held = e.pointerId; stick.setPointerCapture(held); push(e); }; stick.onpointermove = (e) => { if (e.pointerId === held) push(e); }; stick.onpointerup = stick.onpointercancel = stick.onlostpointercapture = leave;
const limp = (v) => { lead.limp = v; $('limp').setAttribute('aria-pressed', String(v)); }; $('limp').onpointerdown = (e) => { $('limp').setPointerCapture(e.pointerId); limp(true); }; $('limp').onpointerup = $('limp').onpointercancel = $('limp').onlostpointercapture = () => limp(false);
addEventListener('keydown', (e) => { if (e.target.matches?.('input')) return; if (KEY[e.code]) { keys.add(e.code); e.preventDefault(); } else if (e.code === 'Space') { limp(true); e.preventDefault(); } }); addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space') limp(false); }); addEventListener('blur', () => { keys.clear(); limp(false); leave(); });
function tick() {
  t++;
  if (game) { const b = game.s; if (t === 0) game.rider.s.caught = 999; game.step({ steer: 0, thr: 0, btn: 0 }, { tick: t, wetMinute: 0, cars: null }); if (t > 10 && b.speed < 0.05) rest++; return; }
  if (t <= 0) return;
  aim(); if (pick.who === 'fights' && !lead.limp) { if (t % 2) { reflex.sense(see); mind(see, say); } reflex.act(say); } else { reflex.feel(); body.firm.fill(0.02); }
  if (lead.x || lead.z) reflex.steer(lead.x, lead.z); body.step(); hurts(body, sore); tally.head = Math.max(tally.head, body.hit[0]); for (let s = 0; s < SPOTS; s++) { const n = SPOT[s].name; if (n === 'shoe' || t > 100) continue; tally.all += body.hit[s]; if (n === 'glove' || n === 'pad') tally.pads += body.hit[s]; if (!tally.first && body.hit[s] > 60) { tally.first = n; tally.feet = false; } }
  board.v = Math.max(0, board.v - 2.2 / 60); board.x += board.v * board.go / 60; if (board.v) board.z += board.off / 60; if (f.wall != null) board.x = Math.min(board.x, f.wall - 0.5);
  const v = Math.hypot(body.V[0], body.V[2]); if (v < 0.25 && t > 60 || t > 420) rest++;
}
const NAME = { head: 'head', chest: 'chest', back: 'back', shoulder: 'shoulder', seat: 'backside', elbow: 'elbow', glove: 'gloves', pad: 'knee pads', ankle: 'shin' };
function label() {
  $('what').textContent = `${NAMES[pick.kind]} at ${pick.mph} mph`; const [, how] = WHO[pick.who]; const T = tally, done = !game && t > 45 && (T.first || rest > 5);
  $('how').textContent = !done ? how : T.first ? `Down on his ${NAME[T.first]} first, ${Math.round(100 * T.pads / Math.max(1, T.all))} % of it on gloves and pads.` : 'Kept his feet.';
  $('harm').hidden = !!game; if (game) return; const h = t > 0 ? reflex.m.hurt : 0, part = {}; reflex.by.forEach((v, s) => { const n = NAME[SPOT[s].name] || 'feet'; part[n] = (part[n] || 0) + v; }); const worst = Object.entries(part).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).slice(0, 3);
  $('much').textContent = `${Math.round(h)}${h >= OUT ? ', out cold' : ''}`; $('harm').classList.toggle('out', h >= OUT); $('level').style.width = `${Math.min(100, h)}%`; $('where').textContent = t > 0 && worst.length ? worst.map(([n, v]) => `${n} ${Math.round(v)}`).join(', ') : 'No damage yet';
}
function advance(dt) {
  owed = Math.min(0.1, owed + dt * (pick.slow ? 0.25 : 1)); while (owed >= 1 / 60) { owed -= 1 / 60; tick(); if (t % 5 === 0) label(); }
  let me = p; people.begin();
  if (game) { me = p.game ||= {}; const { ownFree, ownBio, ownDeck, ownBody, ownStyle, graze } = me; Object.assign(me, game.s, { ownFree, ownBio, ownDeck, ownBody, ownStyle, graze }); me.id = 'me'; if (me.figure) dress(me); }
  else if (t <= 0) { me.x = f.v * t / 60; me.z = 0; me.y = high(me.x, 0); me.pitch = -Math.atan(slope.x); }
  else { me.x = body.P[0]; me.z = body.P[2]; me.y = high(me.x, me.z); me.vx = body.V[0]; me.vz = body.V[2]; me.fallen = { j: body.joints(me.joints, me.x, me.z, f.stance), k: 1 }; const s = Math.sin(me.yaw), c = Math.cos(me.yaw), dx = (board.x - me.x) / 1.0625, dz = (board.z - me.z) / 1.0625; me.deckAt[4] = dx * c + dz * s; me.deckAt[6] = -dx * s + dz * c; }
  Object.assign(me, look); people.skater(me); people.end(dt * (pick.slow ? 0.25 : 1) || 1e-4);
  const k = cut || calm ? 1 : 1 - Math.exp(-dt * 9), hy = !game && t > 0 ? Math.max(0.45, Math.min(0.9, body.P[1] - high(body.P[0], body.P[2]))) : 0.9; at.x += (me.x - at.x) * (cut ? 1 : 1 - Math.exp(-dt * 25)); at.z += (me.z - at.z) * k; at.y += (high(at.x, at.z) + hy - at.y) * k; if (cut) at.y = high(at.x, at.z) + hy; cut = false;
  room.ground(me.x, me.z); floor.position.y = high(me.x, me.z); floor.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(slope.x, 1, slope.z).normalize());
  if (rest > DONE && !q.has('hold')) begin();
}
const turned = () => (wall.visible && Math.cos(yaw) > -0.3 ? Math.PI - yaw : yaw);
function draw() {
  const wide = innerWidth >= 900, b = $('bar').getBoundingClientRect(), x = wide ? 430 : 0, w = innerWidth - x, h = wide ? innerHeight : b.top, dist = 4.6 / near * Math.max(1, 0.85 * h / w), a = turned(); camera.aspect = w / h; camera.updateProjectionMatrix();
  camera.position.set(at.x + Math.cos(a) * Math.cos(up) * dist, at.y + Math.sin(up) * dist, at.z + Math.sin(a) * Math.cos(up) * dist); camera.position.y = Math.max(camera.position.y, high(camera.position.x, camera.position.z) + 0.15); camera.lookAt(at); renderer.setScissorTest(true); renderer.setViewport(x, innerHeight - h, w, h); renderer.setScissor(x, innerHeight - h, w, h); renderer.render(scene, camera);
}
function show() { for (const b of document.querySelectorAll('.row button')) b.setAttribute('aria-pressed', String(pick[b.dataset.k] === b.dataset.v)); const i = $('speed').querySelector('input'); i.value = pick.mph; $('speed').querySelector('b').textContent = `${pick.mph} mph`; $('slow').setAttribute('aria-pressed', String(pick.slow)); }
function choose(k, v) { pick[k] = v; if (k === 'kind') pick.mph = USUAL[v]; begin(); show(); }
for (const [box, k, list] of [['who', 'who', Object.fromEntries(Object.entries(WHO).map(([i, w]) => [i, w[0]]))], ['kinds', 'kind', NAMES]]) for (const [v, name] of Object.entries(list)) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name, onclick: () => choose(k, v) }); b.dataset.k = k; b.dataset.v = v; $(box).append(b); }
$('speed').querySelector('input').oninput = (e) => choose('mph', +e.target.value); $('again').onclick = begin; $('next').onclick = () => choose('seed', pick.seed + 1); $('slow').onclick = () => { pick.slow = !pick.slow; show(); };
const hands = new Map(); let apart = 0; canvas.onpointerdown = (e) => { hands.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); apart = 0; }; canvas.onpointerup = canvas.onpointercancel = (e) => { hands.delete(e.pointerId); apart = 0; };
canvas.onpointermove = (e) => { const h = hands.get(e.pointerId); if (!h) return; if (hands.size === 1) { yaw -= (e.clientX - h[0]) * 0.008; up = Math.max(0.02, Math.min(1.4, up + (e.clientY - h[1]) * 0.006)); } h[0] = e.clientX; h[1] = e.clientY; if (hands.size === 2) { const [a, b] = [...hands.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) near = Math.max(0.4, Math.min(3, near * d / apart)); apart = d; } };
canvas.onwheel = (e) => { near = Math.max(0.4, Math.min(3, near * Math.exp(-e.deltaY * 0.001))); };
const size = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight, false); }; addEventListener('resize', size); size();
begin(); show(); let last = 0; window.__play = { pick, choose, advance, draw, begin, body, get t() { return t; } };
if (!q.has('hold')) renderer.setAnimationLoop((n) => { const dt = Math.min(0.05, (n - last) / 1000); last = n; advance(dt); draw(); });
