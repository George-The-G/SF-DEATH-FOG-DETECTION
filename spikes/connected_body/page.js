/* Both skaters get the same thumb, tick by tick. What differs is only their bodies. */
import * as THREE from 'three';
const load = (d) => Promise.all(['skater/player2.js', 'ui/hand.js', 'render/entities.js', 'open/room.js'].map((f) => import(`./${d}/game/${f}`))).then(([P, H, E, R]) => ({ d, P, H, E, R }));
const $ = (i) => document.getElementById(i), view = $('view'), pad = $('pad'), DT = 1 / 60;
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setScissorTest(true); view.prepend(renderer.domElement);
const world = () => ({ minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) });
/* examples: where the thumb is (px from where it touched, + right and + up) at these times (ms) */
const SHOW = {
  'Glove down': { v: 14, p: [[0, 0, 0], [250, 0, 80], [600, -25, 80], [690, 115, 80], [2300, 115, 80], [2450, 0, 40]], end: 3600 },
  'Glove, other side': { v: 14, p: [[0, 0, 0], [250, 0, 80], [600, 25, 80], [690, -115, 80], [2300, -115, 80], [2450, 0, 40]], end: 3600 },
  'Standing check': { v: 13, p: [[0, 0, 0], [250, 0, -45], [600, -25, -45], [690, 115, -45], [2000, 115, -45], [2150, 0, -20]], end: 3300 },
  'Side to side': { v: 14, p: [[0, 0, 0], [500, -25, 0], [590, 110, 0], [1500, 110, 0], [1620, -110, 0], [2500, -110, 0], [2620, 110, 0], [3500, 110, 0], [3650, 0, 0]], end: 4700 },
  'Carves': { v: 11, p: [[0, 0, 0], [600, 55, 0], [1500, 60, 0], [2300, -60, 0], [3100, -60, 0], [3900, 60, 0], [4600, 60, 0], [5200, 0, 0]], end: 5700 },
  'Tuck': { v: 17, p: [[0, 0, 0], [500, 0, 90], [1500, 0, 90], [2100, 35, 90], [3000, 35, 90], [3600, -35, 90], [4500, -35, 90], [5000, 0, 0]], end: 5800 },
};
const along = (p, t) => { let i = 0; while (i < p.length - 2 && t > p[i + 1][0]) i++; const [t0, x0, y0] = p[i], [t1, x1, y1] = p[i + 1], k = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))); return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]; };
const W = 390, H = 844, HOME = [195, 700];
const riders = (await Promise.all([load('now'), load('new')])).map((m) => {
  const room = m.R.makeRoom(THREE), ents = m.E.createEntities({ THREE, scene: room.scene, groundAt: () => 0, maxSkaters: 2, maxFar: 1, maxVehicles: 1, morePoses: true });
  return { ...m, room, ents, cam: new THREE.PerspectiveCamera(30, 1, 0.1, 60), body: null, th: null, pose: {}, facing: 0, say: $(m.d === 'now' ? 'sa' : 'sb') };
});
let damp = 1, show = 'Glove down', T = 0, owed = 0, rate = 1, still = false, yaw = 0.55, up = 0.2, hand = null, knock = 0, wait = 0, bad = false; const env = { tick: 0, wetMinute: 0, cars: null };
function fresh() {
  T = 0; wait = 0; for (const r of riders) { r.body = r.P.createBody(world(), 'skater'); r.body.setPreset?.('ryan_zm1'); r.body.s.stance = 1; r.body.s.skill = 0.7; if (r.d === 'new') r.body.s.damp = damp; r.body.place(0, 0, 0, SHOW[show]?.v || 12); r.th = r.H.newThumb(); r.th.size(W, H, 590, 1); r.th.stance = 1; r.pose = {}; r.down = false; r.at = 0; r.facing = 0; r.ents.clear(); }
}
function tick() {
  T += DT * 1000; env.tick++; const ex = SHOW[show]; let at = null;
  if (ex) { if (T > ex.end) { fresh(); return; } const last = ex.p[ex.p.length - 1][0]; if (T < last + 60) at = along(ex.p, T); } else at = hand;
  for (const r of riders) {
    const s = r.body.s, x = at ? HOME[0] + at[0] : 0, y = at ? HOME[1] - at[1] : 0;
    if (at && !r.down) { r.th.down(1, HOME[0], HOME[1], T); r.down = true; } if (at) r.th.move(1, x, y, T); else if (r.down) { r.th.up(1, T); r.down = false; }
    r.th.feel(s.air > 0, s.on); const i = r.th.read(T), v = ex?.v || 12; if (!s.on && s.speed > 0.3) { const k = 1 + Math.max(-0.01, Math.min(0.03, (v - s.speed) * 0.02)); s.vx *= k; s.vz *= k; } // no hill here: between slides something keeps him going
    if (knock === 1 && r.d === 'new') r.body.sim.bio.s.f1V += 14; // somebody hits his back arm forward
    r.body.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: r.th.intent(T, s.speed) }, env);
    if (bad) { const at = r.at = (r.at || 0) + s.speed * DT, k = at % 38; r.body.sim.s.bears *= Math.max(0.1, 1 + 0.35 * (0.6 * Math.sin(3 * at) + 0.6 * Math.sin(1.3 * at + 2) + (k < 0.6 ? 2 : k < 1.4 ? -1.2 : 0))); } // the same bumps and cracks he practises on (shaken in spikes/controller/practice.mjs)
    if (s.speed < 1 && !s.on) wait++;
  }
  if (knock) knock = 0; if (wait > 120) fresh();
  dot(at);
}
function dot(at) { const w = pad.clientWidth, h = pad.clientHeight, k = Math.min(1, h / 230), X = w / 2, Y = h * 0.5; $('from').hidden = $('dot').hidden = !at; if (at) { $('from').style.cssText = `left:${X}px;top:${Y}px`; $('dot').style.cssText = `left:${X + at[0] * k}px;top:${Y - at[1] * k}px`; } }
function draw(r, i, dt) {
  const b = r.body.s, p = r.pose, own = p.ownBody; Object.assign(p, b); p.ownBody = own; p.id = 'me'; if (p.figure) r.P.dress(p); if (p.bio && b.bio) for (const k of ['arms', 'tense', 'pushUp', 'pushLat', 'pushLon', 'knees']) p.bio[k] = b.bio[k]; p.skill = b.skill; p.damp = b.damp;
  if (knocked > 0 && r.d === 'now' && p.ownBody?.at) { p.ownBody.at[14] += knocked * 0.35; if (i === 0) knocked = 0; }
  if (r.d === 'new') { const t = b.bio?.tense || [0, 0, 0]; for (let l = 0; l < 3; l++) { const v = Math.max(-1, Math.min(1, t[l])); bars[l].style.cssText = v < 0 ? `right:50%;width:${-50 * v}%` : `left:50%;width:${50 * v}%`; } }
  r.ents.begin(); r.ents.skater(p); r.ents.end(dt);
  const w = view.clientWidth, h = view.clientHeight, half = Math.floor(w / 2), d = Math.atan2(Math.sin(p.h - r.facing), Math.cos(p.h - r.facing)); r.facing += d * (1 - Math.exp(-dt * 2.5));
  const tall = Math.max(2.35, (2.1 * h) / half), dist = tall / 2 / Math.tan((15 * Math.PI) / 180), a = r.facing + yaw, c = r.cam; c.aspect = half / h; c.updateProjectionMatrix();
  c.position.set(p.x + Math.cos(a) * Math.cos(up) * dist, 0.8 + Math.sin(up) * dist, p.z + Math.sin(a) * Math.cos(up) * dist); c.lookAt(p.x, 0.8, p.z); r.room.scene.fog.near = dist + 2; r.room.scene.fog.far = dist + 14; r.room.ground(p.x, p.z);
  renderer.setViewport(i * half, 0, half, h); renderer.setScissor(i * half, 0, half, h); renderer.render(r.room.scene, c);
  const slide = Math.max(r.body.sim.s.round || 0, Math.abs(b.slide)) * 57.3; r.say.textContent = slide > 13 ? `sliding, ${Math.round(slide)}°` : `${Math.round(b.speed * 2.237)} mph`;
}
const bars = document.querySelectorAll('#tense i');
let was = 0, knocked = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - was) / 1000 || 0); was = now; const w = view.clientWidth, h = view.clientHeight, sz = renderer.getSize(new THREE.Vector2()); if (sz.x !== w || sz.y !== h) renderer.setSize(w, h);
  if (!still) { owed += dt * rate; while (owed >= DT) { owed -= DT; tick(); } }
  riders.forEach((r, i) => draw(r, i, still ? 0 : dt * rate)); requestAnimationFrame(frame);
}
const nav = $('nav'), button = (t, f, id) => { const b = document.createElement('button'); b.textContent = t; if (id) b.id = id; b.onclick = f; nav.append(b); return b; }, picks = [];
const mark = () => { for (const [n, b] of picks) b.setAttribute('aria-pressed', String(n === show)); };
for (const n of Object.keys(SHOW)) picks.push([n, button(n, () => { show = n; mark(); fresh(); })]);
$('damp').oninput = (e) => { damp = +e.target.value; $('dampsay').textContent = (1.05 * damp).toFixed(2); for (const r of riders) if (r.d === 'new' && r.body) r.body.s.damp = damp; };
const slow = button('Slow motion', () => { rate = rate === 1 ? 0.25 : 1; slow.setAttribute('aria-pressed', String(rate < 1)); }); slow.setAttribute('aria-pressed', 'false');
const road = button('Bad road', () => { bad = !bad; road.setAttribute('aria-pressed', String(bad)); fresh(); }); road.setAttribute('aria-pressed', 'false');
button('Knock his back arm', () => { knock = 1; knocked = 1; }, 'knock');
const pt = (e) => { const q = pad.getBoundingClientRect(), k = Math.min(1, q.height / 230); return [(e.clientX - q.left - hand0[0]) / k, -(e.clientY - q.top - hand0[1]) / k]; }; let hand0 = [0, 0];
pad.addEventListener('pointerdown', (e) => { const q = pad.getBoundingClientRect(); pad.setPointerCapture(e.pointerId); hand0 = [e.clientX - q.left, e.clientY - q.top]; if (show) { show = ''; mark(); fresh(); } hand = [0, 0]; });
pad.addEventListener('pointermove', (e) => { if (hand) hand = pt(e); }); for (const n of ['pointerup', 'pointercancel']) pad.addEventListener(n, () => { hand = null; });
let turn = null; renderer.domElement.addEventListener('pointerdown', (e) => { turn = [e.clientX, e.clientY]; renderer.domElement.setPointerCapture(e.pointerId); }); renderer.domElement.addEventListener('pointermove', (e) => { if (!turn) return; yaw += (e.clientX - turn[0]) * 0.008; up = Math.max(0.03, Math.min(1.3, up + (e.clientY - turn[1]) * 0.006)); turn = [e.clientX, e.clientY]; }); for (const n of ['pointerup', 'pointercancel']) renderer.domElement.addEventListener(n, () => { turn = null; });
window.__page = { riders, hold(v) { still = v; }, go(n, ms) { show = n; mark(); fresh(); still = true; while (T < ms) { tick(); riders.forEach((r, i) => draw(r, i, DT)); } }, look(y, u) { yaw = y; up = u; }, knock() { knock = knocked = 1; }, bad(v) { bad = v; } };
mark(); fresh(); requestAnimationFrame(frame);
