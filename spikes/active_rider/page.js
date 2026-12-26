/* The page of the active skater test: draws both skaters with the game's own figure, reads the game's own one-thumb control. */
import * as THREE from 'three';
import { createCourse } from './course.js';
import { createTrack } from './track.js';
import { createActive } from './body.js';
import { createRider, MOVE } from '../../site/v3/game/skater/rider.js';
import { SETUPS } from '../../site/v3/game/skater/setups.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { createAhead } from '../../site/v3/game/skater/ahead.js';
import { createBed, SAME } from './bed.js';
import { RIDES, HOW as STEPS, alone } from './poses.js';
import { createTutor } from './tutor.js';
import { createCoach, createChoice } from '../../site/v3/game/ui/coach.js';
import { createGrabs } from '../../site/v3/game/ui/grabs.js';
import { grabOf, onHeels } from '../../site/v3/game/sim/tricks.js';
import { createStrokes, createHand } from '../../site/v3/game/ui/hand.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createEntities } from '../../site/v3/game/render/entities.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { SKATER_SCALE as K, VIEW_EX, ENTITY_SCALE } from '../../site/v3/game/render/scale.js';

const BUILD = 'dev'; // build.mjs puts the fingerprint of the files here, so that a kept attempt says which physics it was ridden on
const $ = (id) => document.getElementById(id), MPH = 2.237, SL = 4, HOOK = 2, KICK = 8;
let testing = false, who = 'new', side = false, slow = false, speed = 24 / MPH, slick = 0.4, grade = 0.08, board = 'plain', mode = 'slides', demo = null, demoT = 0, script = null, view = 0; // view: 0 behind, 1 from the side, 2 from the front
const sliding = () => mode !== 'bumps', oldOnly = () => who === 'old' && mode !== 'poses';
/* the new skater whole, so that he can fall; of the buttons only those of a slide reach him: no pushing or jumping on this page */
const newRider = (course, opt) => { const r = createRider(course, opt), step = r.step; r.step = (i, say) => step({ steer: i.steer, thr: i.thr, btn: i.btn & (SL | HOOK | KICK) }, say); return r; };
const TESTS = {
  slides: { course: createCourse({ bumps: [], halfW: 24, grade: 0.08 }), hint: '' },
  bumps: { course: createCourse(), hint: 'Thumb here. Sideways carves, forward gets low, back stands tall.<br>Swipe up from above the line to ollie. To pump, be low over a bump and tall in the dip after it.' },
};
const POSED = 'Two bodies on one ride. White: every pose worked out from balance, joints and effort.<br>Orange: the shapes the game draws today. Thumb back a little stands up, forward squats.'; TESTS.poses = { ...TESTS.slides, hint: POSED };
for (const t of [TESTS.slides, TESTS.bumps]) t.old = createBody(t.course.world); TESTS.slides.now = newRider(TESTS.slides.course, { slick }); TESTS.bumps.now = createActive(TESTS.bumps.course, { help: 0.6 }); Object.assign(TESTS.poses, { now: TESTS.slides.now, old: TESTS.slides.old });
let { course, now, old } = TESTS.slides; const vel = (b) => b.s.v ?? b.s.speed;
const LANE = 1.3; // both start in the middle of their physics and are only drawn apart
const start = (x) => { if (course.spot) { const p = course.spot(4); now.place(p.x, p.z, p.h, speed); old.place(p.x, p.z, p.h, speed); old.s.slick = slick; clearTrails(); return; } if (sliding()) now.place(x, 0, 0, speed); else now.place(x, 0, speed); old.place(x, 0, 0, speed); old.s.slick = slick; clearTrails(); };
const HOW = 'Swipe sideways and stay out there: that holds a check. Ease straight back in to come home.<br><b>Swipe and curve round like a U, then lift: a 180.</b> Keep going round, a full circle: a 360. Stop before the circle closes and stay there: a check held at 270.<br>Thumb forward: bend the knees, all the way up to the line a full tuck, or a hand on the road in a slide.';
TESTS.slides.hint = HOW;
const BODY = createPose(), see = createAhead(); let looking = true;
// @sec: scene. The ground is drawn at the skaters' own scale, so that a level body looks level
const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.1, 160);
const SKY = 0x8fa6b0; renderer.setClearColor(SKY); scene.fog = new THREE.Fog(SKY, 30, 115);
scene.add(new THREE.HemisphereLight(0xeaf3f7, 0x59636a, 1.9)); const sun = new THREE.DirectionalLight(0xfff0d8, 1.7); sun.position.set(-6, 10, 5); scene.add(sun);
const gy = (x, z = 0) => (course.y(x, z) - 1000) * K, ents = createEntities({ THREE, scene, groundAt: (x, z) => gy(x, z) / VIEW_EX, maxSkaters: 4, maxFar: 1, maxVehicles: 1 });
const STEP = 0.25, COLS = 480, EDGE = (w) => [-70, -w - 0.6, -w, -0.06, 0.06, w, w + 0.6, 70], tint = [0x59686a, 0xa9b1b3, 0x353d43, 0xd9b34a, 0x353d43, 0xa9b1b3, 0x59686a];
const strips = tint.map((color, i) => {
  const g = new THREE.BufferGeometry(), pos = new Float32Array(COLS * 6), col = new Float32Array(COLS * 6), idx = []; for (let n = 0; n < COLS - 1; n++) { const a = n * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(COLS * 6), 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); m.frustumCulled = false; scene.add(m); return { g, pos, col, nor: g.attributes.normal.array, base: new THREE.Color(color), a: 0, b: 0 };
});
const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 1, 6), new THREE.MeshLambertMaterial({ color: 0x2c353b }), 40); posts.frustumCulled = false; scene.add(posts);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0x59686a })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
const lay = () => { const e = EDGE(course.halfW); floor.visible = !!course.spot; if (course.spot) { e[0] = -course.halfW - 5; e[7] = -e[0]; } strips.forEach((s, i) => { s.a = e[i]; s.b = e[i + 1]; }); drawnFrom = -1e9; };
let drawnFrom = -1e9; lay(); const mat = new THREE.Matrix4();
/** The same strips along a road that bends and tilts; the ground beside it falls away a little. */
function groundTrack(x, z) {
  const st = 0.4, s0 = course.find(x, z).s, from = Math.floor((s0 - 30) / st) * st; floor.position.set(x, gy(x, z) - 4, z); if (from === drawnFrom) return; drawnFrom = from;
  for (const s of strips) {
    const road = s.a >= -course.halfW && s.b <= course.halfW, off = s.a === -0.06 ? 0.004 : 0;
    for (let n = 0; n < COLS; n++) { const S = Math.min(course.length - 1, Math.max(0, from + n * st)), stripe = road && Math.abs(S / 5 - Math.round(S / 5)) < 0.045 ? 0.09 : 0; for (let e = 0; e < 2; e++) { const l = e ? s.b : s.a, p = course.spot(S, l), i = (n * 2 + e) * 3, c = Math.cos(p.h), m = Math.sin(p.h), tilt = p.tilt * K, d = Math.hypot(1, tilt, course.grade); s.pos[i] = p.x; s.pos[i + 1] = (p.y - 1000) * K + off - (Math.abs(l) > course.halfW + 1 ? 2.5 : 0); s.pos[i + 2] = p.z; s.nor[i] = (course.grade * c + tilt * m) / d; s.nor[i + 1] = 1 / d; s.nor[i + 2] = (course.grade * m - tilt * c) / d; s.col[i] = s.base.r + stripe; s.col[i + 1] = s.base.g + stripe * 0.9; s.col[i + 2] = s.base.b + stripe * 0.7; } }
    for (const k of ['position', 'color', 'normal']) s.g.attributes[k].needsUpdate = true;
  }
  const p0 = Math.floor(s0 / 5) - 3; for (let i = 0; i < 40; i++) { const p = course.spot(Math.max(0, (p0 + (i >> 1)) * 5), (i & 1 ? 1 : -1) * (course.halfW + 0.4)); mat.makeTranslation(p.x, (p.y - 1000) * K + 0.5, p.z); posts.setMatrixAt(i, mat); } posts.instanceMatrix.needsUpdate = true;
}
function ground(x, z = 0) {
  if (course.spot) return groundTrack(x, z);
  const from = Math.floor((x - 30) / STEP) * STEP; if (from === drawnFrom) return; drawnFrom = from;
  for (const s of strips) {
    for (let n = 0; n < COLS; n++) {
      const X = from + n * STEP, y = gy(X), r = course.rise(X), d = course.slope(X), l = Math.hypot(d, 1), road = s.a >= -course.halfW && s.b <= course.halfW, stripe = !road ? 0 : r > 0 ? 0.16 + r * 0.5 : !course.bumps.length && Math.abs(X / 5 - Math.round(X / 5)) < 0.01 ? 0.09 : 0, off = Math.abs(s.a) === 0.06 || s.b === 0.06 ? 0.004 : 0;
      for (let e = 0; e < 2; e++) { const i = (n * 2 + e) * 3; s.pos[i] = X; s.pos[i + 1] = y + off; s.pos[i + 2] = e ? s.b : s.a; s.nor[i] = -d / l; s.nor[i + 1] = 1 / l; s.nor[i + 2] = 0; s.col[i] = s.base.r + stripe; s.col[i + 1] = s.base.g + stripe * 0.9; s.col[i + 2] = s.base.b + stripe * 0.7; }
    }
    for (const k of ['position', 'color', 'normal']) s.g.attributes[k].needsUpdate = true;
  }
  const p0 = Math.floor(x / 10) - 2; for (let i = 0; i < 40; i++) { const X = (p0 + (i >> 1)) * 10; mat.makeTranslation(X, gy(X) + 0.5, (i & 1 ? 1 : -1) * (course.halfW + 0.9)); posts.setMatrixAt(i, mat); } posts.instanceMatrix.needsUpdate = true;
}
/* where each skater has been: a ribbon on the ground, wide while the board is across it */
const TRAIL = 700, trail = (color) => { const g = new THREE.BufferGeometry(), pos = new Float32Array(TRAIL * 6), idx = []; for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.frustumCulled = false; scene.add(m); return { m, g, pos, n: 0 }; };
const trails = [trail(0xf2f4f5), trail(0xff9a55)]; function clearTrails() { for (const t of trails) { t.n = 0; t.g.setDrawRange(0, 0); } }
function mark(t, s, z) {
  if (t.n === TRAIL) { t.pos.copyWithin(0, 6); t.n--; } const w = 0.05 + 0.35 * Math.abs(Math.sin(s.slide || 0)), c = Math.cos(s.h), n = Math.sin(s.h), i = t.n++ * 6;
  for (const [k, d] of [[0, w], [3, -w]]) { const x = s.x - n * d; t.pos[i + k] = x; t.pos[i + k + 1] = gy(x, s.z + z + c * d) + 0.025; t.pos[i + k + 2] = s.z + z + c * d; } t.g.setDrawRange(0, Math.max(0, t.n - 1) * 6); t.g.attributes.position.needsUpdate = true;
}
const size = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 62 : 48; camera.updateProjectionMatrix(); for (const q of [trial, plain]) q.size(w, h, h * (q === trial ? 1 - deck() : 0.7), 1); document.documentElement.style.setProperty('--deck', `${deck() * 100}%`); };
/* how tall the touch area is: the setting, and a shorter board has a shorter one */
let line = 0.3; const deck = () => line * (0.5 + (0.5 * (SETUPS[board]?.base ?? 0.7)) / 0.7);

// @sec: input
const plain = createThumb(), trial = createThumb({ rise: true }), keys = new Set(); let touched = false;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); touch(0, e.pointerId, e.clientX, e.clientY, performance.now()); if (!touched) { touched = true; $('hint').style.opacity = 0; } e.preventDefault(); });
canvas.addEventListener('pointermove', (e) => { for (const q of e.getCoalescedEvents?.() ?? [e]) touch(1, e.pointerId, q.clientX, q.clientY, performance.now()); });
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => touch(2, e.pointerId, 0, 0, performance.now()));
addEventListener('keydown', (e) => { if (e.target === document.body) { keys.add(e.key); if (/^Arrow| $/.test(e.key)) e.preventDefault(); } }); addEventListener('keyup', (e) => keys.delete(e.key)); addEventListener('blur', () => { keys.clear(); for (const h of [trial, plain]) h.cancel(); });
let ks = 0; const read = (t, thumb) => {
  if (!keys.size && Math.abs(ks) < 0.02) return thumb.read(t);
  if (thumb === trial) ks += ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0) - ks) * 0.12; const across = sliding() && Math.abs(ks) > 0.6; if (across) return { steer: Math.round(ks * 127), thr: keys.has('ArrowUp') ? 100 : 40, btn: SL | (keys.has('ArrowDown') && thumb === trial ? HOOK : 0) }; return { steer: Math.round(ks * 100), thr: keys.has('ArrowUp') ? 100 : keys.has('ArrowDown') ? -40 : 0, btn: keys.has(' ') ? 1 : 0 };
};
/** One touch to both readers: the trial one for the new skater, the game's as it is for today's. */
function touch(kind, id, x, y, t) { if (testing) { if (!bed.on) return; bed.touch(kind, x, y, t); } for (const h of [trial, plain]) { if (kind === 0) h.down(id, x, y, t); else if (kind === 1) h.move(id, x, y, t); else h.up(id, t); } coach.touch(kind, id, x, y, t); if (kind !== 1 || e10(id)) { pts.push([Math.round(t), kind, Math.round(x * 10) / 10, Math.round(y * 10) / 10, id % 1000]); if (pts.length > 6000) pts.splice(0, 1000); } }
/* the last half minute of the thumb and of what it did, kept on the page until "Send my thumb" is pressed */
const pts = [], ticks = [], downs = new Set(), KEEP = 1800; canvas.addEventListener('pointerdown', (e) => downs.add(e.pointerId), true); for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => downs.delete(e.pointerId), true); const e10 = (id) => downs.has(id);
function log(i, s) { ticks.push([Math.round(performance.now()), i.steer, i.thr, i.btn, Math.round((s.slide || 0) * 57.3), Math.round((s.speed ?? s.v) * 10) / 10, s.turned || 0]); if (ticks.length > KEEP) ticks.shift(); }
const store = () => globalThis.claude?.use?.('db') ?? Promise.resolve(null);
$('send').addEventListener('click', async () => {
  const b = $('send'), from = ticks.length ? ticks[0][0] : 0, p = pts.filter((q) => q[0] >= from); if (!p.length) { b.textContent = 'Ride first'; setTimeout(() => { b.textContent = 'Send my thumb'; }, 1800); return; }
  b.disabled = true; b.textContent = 'Sending'; const ride = { made: new Date().toISOString(), v: 3, how: 'swirl', mode, who, skill, travel, build: BUILD, line, free: trial.free, steady: trial.steady, road, slick, tight, lively, grade, board, touchy, weigh, force, press: leans, falls: falls * easy, looking, help: TESTS.bumps.now.opt.help, screen: [innerWidth, innerHeight], points: JSON.stringify(p), ticks: JSON.stringify(ticks) };
  try { const db = await db10(); if (!db) throw new Error('no storage'); await db.doc(`rides/r${Date.now()}`).set(ride); b.textContent = 'Sent'; } catch (e) { console.warn(e); b.textContent = 'Not sent'; }
  setTimeout(() => { b.disabled = false; b.textContent = 'Send my thumb'; }, 2500);
});
const db10 = () => Promise.race([store(), new Promise((r) => setTimeout(r, 10000, null))]);
const press = (group, on) => { for (const b of group) b.setAttribute('aria-pressed', on(b)); };
$('who').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; who = v; press($('who').querySelectorAll('button'), (b) => b.dataset.v === v); start(v === 'old' && mode !== 'poses' ? old.s.x : now.s.x); });
/* how far the thumb goes for the same move: short is quick, long is fine */
let travel = 1; const setTravel = (v) => { travel = trial.travel = 0.6 * Math.pow(2.8, v); $('travelv').textContent = v < 0.34 ? 'short' : v < 0.67 ? 'mid' : 'long'; size(); }; $('travel').addEventListener('input', () => setTravel($('travel').value / 100));
trial.letGo = true;
const setLine = (v) => { line = v; $('line').value = Math.round(v * 100); $('linev').textContent = `${Math.round(v * 100)}%`; size(); }; $('line').addEventListener('input', () => setLine($('line').value / 100));
const setFree = (v) => { trial.free = v; $('free').value = Math.round(v * 100); $('freev').textContent = v < 0.05 ? 'never' : v < 0.3 ? 'a little' : v < 0.7 ? 'some' : v < 0.95 ? 'a lot' : 'always'; }; $('free').addEventListener('input', () => setFree($('free').value / 100));
const panel = (open) => { $('panel').hidden = !open; $('setup').setAttribute('aria-expanded', open); }; $('setup').addEventListener('click', () => panel($('panel').hidden)); $('shut').addEventListener('click', () => { panel(false); remember(); });
$('mode').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v) setMode(v); });
function setMode(v) { if (testing) leave(); if (v !== 'slides' && road !== 'straight') setRoad('straight'); mode = v; demo = null; ({ course, now, old } = TESTS[v]); press($('mode').querySelectorAll('button'), (b) => b.dataset.v === v); $('wheels').hidden = $('trucks').hidden = $('rebound').hidden = $('hill').hidden = v === 'bumps'; $('weigh').hidden = $('force').hidden = $('press').hidden = $('falls').hidden = $('howeasy').hidden = $('steady').hidden = $('touchy').hidden = $('board').hidden = $('demo').hidden = v !== 'slides'; $('stood').hidden = v !== 'poses'; $('helps').hidden = v !== 'bumps'; $('nerve').hidden = $('thumb').hidden = $('look').hidden = $('linebox').hidden = $('roam').hidden = v === 'bumps'; names(); if (v === 'poses') { who = 'both'; press($('who').querySelectorAll('button'), (b) => b.dataset.v === who); } $('hint').innerHTML = TESTS[v].hint; $('hint').style.opacity = 1; touched = false; $('said').style.opacity = 0; lay(); setSpeed(v === 'bumps' ? 17 : 24); start(0); cam.fresh = true; }
const names = () => { $('who').querySelector('[data-v=old]').textContent = mode !== 'poses' ? 'Today' : 'Shapes'; $('who').querySelector('[data-v=new]').textContent = mode !== 'poses' ? 'New' : 'Rules'; };
/* a better rider settles sooner: the hands are back behind the back in a quarter of a second instead of a second and a half */
$('look').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; looking = v === 'on'; press($('look').querySelectorAll('button'), (b) => b.dataset.v === v); });
let skill = 0.6; const setSkill = (v) => { skill = v; BODY.style.nerve = 1.5 * Math.pow(0.17, v); $('skillv').textContent = v < 0.34 ? 'new' : v < 0.75 ? 'good' : 'expert'; }; $('skill').addEventListener('input', () => setSkill($('skill').value / 100));
/* an example plays round and round, with how to do it, until Go or another one */
let picked = null, want = []; const kept = (() => { try { return localStorage; } catch { return null; } })(), coach = createCoach({ choice: createChoice(kept) }), grabs = createGrabs(), above = () => innerHeight * (1 - deck());
const tutor = createTutor({ top: '100px', coach, want: () => want, line: above, onGo: () => { demo = null; for (const h of [trial, plain]) h.cancel(); setSpeed(picked.v); if (picked.slick != null) setSlick(picked.slick); start(0); cam.fresh = true; $('said').style.opacity = 0; }, onShow: () => play(picked) });
for (const g of ['demo', 'stood']) $(g).addEventListener('click', (e) => { const k = e.target.dataset.v, d = RIDES[k]; if (!d) return; panel(false); play(d); tutor.show(e.target.textContent, STEPS[k]); });
function play(d) { picked = demo = d; demoT = 0; script = createStrokes(d.strokes, { W: innerWidth, H: innerHeight, top: above() }); want = script.want; shown.hide(); setSpeed(d.v); if (d.slick != null) setSlick(d.slick); start(0); cam.fresh = true; $('said').style.opacity = 0; }
const setSlick = (v) => { slick = v; TESTS.slides.now.opt.slick = v; TESTS.slides.old.s.slick = v; $('slick').value = v * 100; $('slickv').textContent = v < 0.2 ? 'grippy' : v < 0.6 ? 'mid' : 'slidey'; };
let tight = 0.3; const setTight = (v) => { tight = v; TESTS.slides.now.opt.trucks = v; $('tight').value = Math.round(v * 100); $('tightv').textContent = v < 0.2 ? 'loose' : v < 0.65 ? 'mid' : 'tight'; };
let lively = 0.5; const setLively = (v) => { lively = v; TESTS.slides.now.opt.rebound = v; $('lively').value = Math.round(v * 100); $('livelyv').textContent = v < 0.35 ? 'dead' : v < 0.65 ? 'mid' : 'lively'; };
const setSpeed = (m) => { speed = m / MPH; $('speed').value = m; $('speedv').textContent = `${m} mph`; };
let force = TESTS.slides.now.opt.body = 1; $('force').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; force = TESTS.slides.now.opt.body = v === 'on' ? 1 : 0; press($('force').querySelectorAll('button'), (b) => b.dataset.v === v); });
let leans = TESTS.slides.now.opt.press = 1; $('press').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; leans = TESTS.slides.now.opt.press = v === 'on' ? 1 : 0; press($('press').querySelectorAll('button'), (b) => b.dataset.v === v); }); // in the records it is called press
let weigh = TESTS.slides.now.opt.weigh = 1; $('weigh').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; weigh = TESTS.slides.now.opt.weigh = v === 'on' ? 1 : 0; press($('weigh').querySelectorAll('button'), (b) => b.dataset.v === v); });
trial.steady = true; $('steady').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; trial.steady = v === 'on'; press($('steady').querySelectorAll('button'), (b) => b.dataset.v === v); });
let touchy = 0; $('touchy').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; touchy = TESTS.slides.now.opt.touchy = v === 'on' ? 1 : 0; press($('touchy').querySelectorAll('button'), (b) => b.dataset.v === v); });
let falls = 1, easy = 1; $('easy').addEventListener('input', (e) => { easy = e.target.value / 100; $('easyv').textContent = easy === 1 ? 'as he is' : `${easy.toFixed(2)} times`; });
const fallsNow = () => (testing ? 0 : demo ? 1 : falls * easy); // an example falls, or not, whatever the switch says
$('falls').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; falls = v === 'on' ? 1 : 0; press($('falls').querySelectorAll('button'), (b) => b.dataset.v === v); });
let road = 'straight'; // or 'corners': every kind of corner in turn; or one of track.js KINDS, for the test bed
const setRoad = (v) => { road = v; press($('road').querySelectorAll('button'), (b) => b.dataset.v === v); setGrade(grade); };
$('road').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; if (mode !== 'slides') setMode('slides'); demo = null; setRoad(v); });
const setGrade = (g) => { grade = g; const S = TESTS.slides; S.course = road === 'straight' ? createCourse({ bumps: [], halfW: 24, grade }) : createTrack({ grade, only: road === 'corners' ? null : road }); S.old = createBody(S.course.world); S.now = newRider(S.course, { slick }); S.now.opt.falls = fallsNow(); S.now.opt.board = SETUPS[board] || null; S.now.opt.trucks = tight; S.now.opt.rebound = lively; S.now.opt.touchy = touchy; S.now.opt.weigh = weigh; S.now.opt.body = force; S.now.opt.press = leans; S.old.s.slick = slick; $('grade').value = Math.round(g * 100); $('gradev').textContent = `${Math.round(g * 100)}%`; Object.assign(TESTS.poses, { course: S.course, now: S.now, old: S.old }); if (sliding()) { ({ course, now, old } = S); lay(); start(0); cam.fresh = true; } };
$('board').addEventListener('click', (e) => { const v = e.target.dataset.v; if (!v) return; board = v; TESTS.slides.now.opt.board = SETUPS[v] || null; setTight(SETUPS[v]?.trucks ?? 0.3); press($('board').querySelectorAll('button'), (b) => b.dataset.v === v); size(); });
$('grade').addEventListener('input', (e) => { demo = null; setGrade(e.target.value / 100); });
$('lively').addEventListener('input', (e) => setLively(e.target.value / 100)); $('tight').addEventListener('input', (e) => setTight(e.target.value / 100)); $('slick').addEventListener('input', (e) => setSlick(e.target.value / 100));
$('side').addEventListener('click', () => { view = (view + 1) % 3; side = view === 1; $('side').textContent = ['Behind', 'Side', 'Front'][view]; cam.fresh = true; }); $('slow').addEventListener('click', () => { slow = !slow; press([$('slow')], () => slow); });
$('help').addEventListener('input', (e) => { TESTS.bumps.now.opt.help = e.target.value / 100; $('helpv').textContent = `${e.target.value}%`; });
$('speed').addEventListener('input', (e) => setSpeed(+e.target.value));

// @sec: loop
const STILL = matchMedia('(prefers-reduced-motion:reduce)'); let saidT = 0, wob = 0; const call = (a, b) => { $('said').firstChild.textContent = a; $('said').lastChild.textContent = b; $('said').style.opacity = 1; }, says = (m) => { if (oldOnly()) return; $('said').firstChild.textContent = m.name || m.fell || 'Fell'; $('said').lastChild.textContent = m.name ? `Tried: ${m.tried}. Got: ${m.got}` : `${m.tried[0].toUpperCase()}${m.tried.slice(1)}`; $('said').style.opacity = 1; saidT = 150; };
/* the hand on the board on your own ride: the slide alone knows nothing of it, so it is read here as rider.js reads it, and he gets low for it. The bits that say which grab would throw a 180 */
let hand = 0, way = -1; const LOW = 96;
function reach(i) {
  if (!(i.btn & 128) || !now.s.on) { hand = 0; way = -1; } else if ((i.btn & 139) !== way || !hand) { way = i.btn & 139; hand = grabOf(i.btn, onHeels(now.s)); }
  return alone({ ...i, thr: hand ? Math.max(i.thr, LOW) : i.thr });
}
const fallen = () => sliding() && now.m.move !== MOVE.RIDE; // down, or on his way up
function tick(t) {
  if (testing) { // the test bed: one skater, nothing helps the speed along, every tick is written down
    if (!bed.on) return; trial.feel(false, now.s.on); const i = bed.tick(t, () => read(t, trial)); if (i) { A.next = looking ? see(now.slider || now, course, i, 8 + 24 * skill) : null; mark(trails[0], now.s, 0); } return;
  }
  if (demo && demoT >= demo.ticks) { if (demoT++ > demo.ticks + 45) play(demo); return; } // stay on the end of it for a moment
  if (course.spot && course.find((oldOnly() ? old : now).s.x, (oldOnly() ? old : now).s.z).s > course.length - 40) { start(0); cam.fresh = true; }
  const lead = oldOnly() ? old.s : now.s; for (const h of [trial, plain]) h.feel(lead.air > 0 || lead.air === true, lead.on); let i = read(t, trial), j = read(t, plain); if (demo) { i = script.read((demoT++ * 1000) / 60, false, now.s.on); alone(i); j = { ...i, btn: i.btn & ~(HOOK | KICK) }; } else { log(i, lead); i = reach(i); if (hand && tutor.trying && picked?.grab?.(100) === hand) coach.worked(); }
  now.step(i, says); old.step(sliding() ? j : { ...j, btn: j.btn & ~SL }, {}, () => {}); // no slides over the bumps
  A.next = twin.next = looking && !fallen() && mode !== 'bumps' && !oldOnly() ? see(now.slider || now, course, i, 8 + 24 * skill) : null; // a better rider sees further: 0.13 to 0.53 s
  const o = old.s, k = (speed - o.speed) * 0.004, m = now.s; // both are nudged toward the chosen speed while they roll
  TESTS.slides.now.opt.falls = fallsNow(); TESTS.slides.now.opt.skill = demo ? demo.skill ?? 0.6 : skill; if (!demo) { if (mode === 'bumps') m.v += (speed - m.v) * 0.004; else if (!m.on && !fallen()) { const g = (speed - m.speed) * 0.006; m.vx += Math.cos(m.h) * g; m.vz += Math.sin(m.h) * g; } if (o.state === 0) { o.vx += Math.cos(o.h) * k; o.vz += Math.sin(o.h) * k; } if (o.state === 5) old.place(o.x, o.z, course.spot ? course.find(o.x, o.z).h : 0, 4); if (sliding() && !m.on && m.speed < 1 && !fallen()) now.place(m.x, m.z, course.spot ? course.find(m.x, m.z).h : 0, 4); }
  if (!demo && Math.hypot(o.x - m.x, o.z - m.z) > (sliding() ? 30 : 12)) { if (oldOnly()) { if (sliding()) now.place(o.x, o.z, o.h, o.speed); else now.place(o.x, 0, speed); } else { old.place(m.x, m.z, m.h, Math.max(3, vel(now))); o.slick = slick; } }
  if (mode === 'slides') { const apart = who === 'both' ? (side ? -LANE : LANE) : 0; if (who !== 'old') mark(trails[0], m, -apart); if (who !== 'new') mark(trails[1], o, apart); }
  { const w = sliding() && !oldOnly() ? now.s.totter : 0; if (w > 0 && !(wob > 0)) { call('Sink down!', 'Thumb forward'); saidT = 1e4; } else if (wob > 0 && w <= 0 && !fallen()) { call('Saved it', ''); saidT = 60; } wob = w; } // the warning stays for as long as he can still save it
  $('said').style.top = demo ? '62%' : ''; /* an example has its steps up there */ if (saidT > 0 && --saidT === 0) $('said').style.opacity = 0;
}
const A = { id: 1, color: 0xf2f4f5, body: null }, B = { id: 2, color: 0xff7a2f }, cam = { x: 0, y: 0, z: 0, h: 0, fresh: true };
/** The game stretches heights when it draws; this ground is not stretched, so undo it. */
const scaled = (p, z) => { p.y = ((p.y - 1000) * K) / VIEW_EX; p.air = (p.air * K) / ENTITY_SCALE; p.pitch = Math.atan((Math.tan(p.pitch) * K) / VIEW_EX); p.bank = -Math.atan(Math.tan(p.bank || 0) * K); p.z += z; return p; };
/* the same ride twice, side by side as the camera sees it: posed by rules, and by the game's shapes */
const twin = { id: 3, color: 0xf2f4f5, body: BODY }, shape = { id: 4, color: 0xff7a2f };
function drawPoses(dt) {
  const s = now.s, tall = innerWidth < innerHeight, turn = [0, Math.PI / 2, Math.PI][view]; if (cam.fresh) cam.h = s.h; cam.h += Math.atan2(Math.sin(s.h - cam.h), Math.cos(s.h - cam.h)) * (1 - Math.exp(-dt * 2.2)); cam.fresh = false;
  const a = cam.h + turn, c = Math.cos(a), n = Math.sin(a), D = tall ? 6.6 : 4.9, gap = who === 'both' ? (tall ? 0.72 : 0.95) : 0; ground(s.x); ents.begin();
  const at = (p, k) => { now.show(p); if (!p.body) p.free = p.deckAt = null; p.grab = !p.body ? 0 : demo ? demo.grab?.(demoT) || 0 : hand; if (p.next) p.next.grab = p.grab; if (!p.body) p.off = 0; scaled(p, c * k); const x = p.x; p.x -= n * k; p.y += (gy(p.x, p.z) - gy(x, p.z)) / VIEW_EX; ents.skater(p); };
  if (who !== 'old') at(twin, -gap); if (who !== 'new') at(shape, gap); ents.end(dt);
  const x = s.x - c * D, z = s.z - n * D, y = gy(s.x); camera.position.set(x, Math.max(gy(x) + 0.5, y + 1.7), z); camera.lookAt(s.x, y + (tall ? 0.45 : 0.95), s.z); renderer.render(scene, camera);
}
const shown = createHand(); let told = '';
/* an example shows the thumb that makes it, in place of the words about the controls */
function drawThumb() { if (demo) tutor.at((demoT * 1000) / 60); else if (!tutor.trying) tutor.hide(); if (demo) shown.draw(script.hand, (demoT * 1000) / 60, { W: innerWidth }); else shown.hide(); const s = now.s; grabs.draw((demo ? script.thumb : trial).view, { sliding: !!s.on, grab: demo ? demo.grab?.(demoT) || 0 : hand, heels: onHeels(s) }, { W: innerWidth, H: innerHeight, top: above(), full: !!demo || tutor.trying }); coach.draw(performance.now(), { W: innerWidth }); $('hint').style.visibility = tutor.open ? 'hidden' : ''; const say = demo?.note || ''; if (told !== say) $('note').innerHTML = told = say; }
function draw(dt) {
  drawThumb();
  if (mode === 'poses') { drawPoses(dt); ball(); return; }
  const a = oldOnly() ? old.s : now.s, both = who === 'both' && sliding() && Math.hypot(old.s.x - a.x, old.s.z - a.z) < 26, gap = both ? Math.hypot(old.s.x - a.x, old.s.z - a.z) : 0, k = both ? (demo ? 0.5 : 0.2) : 0, s = { x: a.x + (old.s.x - a.x) * k, z: a.z + (old.s.z - a.z) * k, h: a.h }, apart = who === 'both' ? (side ? -LANE : LANE) : 0; ground(s.x, s.z); ents.begin();
  A.body = sliding() ? BODY : null; if (who !== 'old') { A.free = A.deckAt = null; now.show(A); A.grab = demo ? 0 : hand; if (A.next) A.next.grab = A.grab; ents.skater(scaled(A, -apart)); } if (who !== 'new') ents.skater(scaled(Object.assign(B, old.s), apart)); ents.end(dt);
  if (cam.fresh) { cam.h = s.h; } const far = sliding() ? (demo ? 1.7 : 1.45) + gap * (demo ? 0.13 : 0.03) * (innerWidth < innerHeight ? 2.6 : 1) : 1, tall = innerWidth < innerHeight; cam.h += Math.atan2(Math.sin((demo ? 0 : s.h) - cam.h), Math.cos((demo ? 0 : s.h) - cam.h)) * (1 - Math.exp(-dt * 2.6));
  const c = Math.cos(cam.h), n = Math.sin(cam.h), D = (side ? (tall ? 7.6 : 5.6) : 4.6) * far, ox = side ? -n * D : -c * D, oz = side ? c * D : -n * D, want = [s.x + ox, gy(s.x + ox, s.z + oz) + (side ? (who === 'both' ? 2.4 : 1.1) : 2.1) * far, s.z + oz], f = cam.fresh ? 1 : 1 - Math.exp(-dt * 7); cam.fresh = false;
  cam.y += (want[1] - cam.y) * (Math.abs(want[1] - cam.y) > 5 ? 1 : f); camera.position.set(want[0], cam.y, want[2]); const drop = (tall ? 0.5 : 0) + (STILL.matches || oldOnly() || !sliding() ? 0 : 0.35 * (now.s.gut || 0)); /* the stomach drops with him */ if (side) camera.lookAt(s.x, cam.y - (who === 'both' ? 1.6 : 0.4) - drop, s.z); else camera.lookAt(s.x + c * 3, gy(s.x + c * 3, s.z + n * 3) + 0.7 - drop, s.z + n * 3); renderer.render(scene, camera);
  ball();
}
function ball() {
  const v = trial.view, b = $('ball'), m = $('mid'), up = $('forward'); up.style.opacity = wob > 0 && v.deck ? 1 : 0; if (v.deck) up.style.transform = `translate(${v.deck.x}px,${v.deck.y}px)`; b.style.opacity = m.style.opacity = v.deck ? 1 : 0; if (!v.deck) return; b.style.transform = `translate(${v.deck.x}px,${v.deck.y}px)`; m.style.transform = `translate(${v.deck.ox}px,${v.deck.oy}px)`; // the dot is the middle: upright and easy
}

// @sec: test bed
let before = null;
const setBoard = (v) => { board = v; TESTS.slides.now.opt.board = SETUPS[v] || null; press($('board').querySelectorAll('button'), (b) => b.dataset.v === v); size(); };
const bed = createBed({
  root: $('bed'), now: () => now, build: BUILD, store: db10, screen: () => [innerWidth, innerHeight], fresh: () => { clearTrails(); cam.fresh = true; $('said').style.opacity = 0; $('hint').style.opacity = 0; if (now) A.next = null; for (const h of [trial, plain]) h.cancel(); },
  put: (x, v) => { const p = course.spot ? course.spot(x) : { x, z: 0, h: 0 }; now.place(p.x, p.z, p.h, v); }, course: () => course,
  opts: (s) => { road = s.road || 'straight'; setBoard(SAME.board); setSlick(SAME.slick); setTight(SAME.tight); setLively(SAME.lively); setGrade(s.grade); setSpeed(s.mph); },
  settings: () => ({ road, board, slick, tight, lively, grade, touchy, weigh, force, press: leans, looking, skill, line, free: trial.free, steady: trial.steady, travel, how: 'swirl' }),
});
function enter() { panel(false); if (mode !== 'slides') setMode('slides'); before = { road, board, slick, tight, lively, grade, who, speed: Math.round(speed * MPH) }; demo = null; who = 'new'; testing = true; document.body.classList.add('testing'); $('bed').hidden = false; press($('tabs').children, (b) => b.dataset.v === 'bed'); now.place(0, 0, 0, 0); bed.open(); }
function leave() { if (!testing) return; testing = false; bed.leave(); document.body.classList.remove('testing'); $('bed').hidden = true; const b = before; who = b.who; setRoad(b.road); setBoard(b.board); setSlick(b.slick); setTight(b.tight); setLively(b.lively); setGrade(b.grade); setSpeed(b.speed); press($('tabs').children, (q) => q.dataset.v === 'free'); $('hint').style.opacity = touched ? 0 : 1; cam.fresh = true; }
$('tabs').addEventListener('click', (e) => { const v = e.target.dataset.v; if (v === 'bed' && !testing) enter(); else if (v === 'free') { panel(false); leave(); } });

// @sec: settings kept between visits, on this device
const DIALS = ['line', 'free', 'travel', 'slick', 'tight', 'lively', 'grade', 'speed', 'skill', 'easy'], PICKS = ['road', 'board', 'look', 'weigh', 'force', 'press', 'falls', 'steady', 'touchy'], KEY = 'skating-test-settings';
const read1 = () => ({ ...Object.fromEntries(DIALS.map((d) => [d, +$(d).value])), ...Object.fromEntries(PICKS.map((p) => [p, $(p).querySelector('[aria-pressed=true]')?.dataset.v])) }), usual = read1();
function put(v) { for (const p of PICKS) if (v[p] && $(p).querySelector(`[aria-pressed=true]`)?.dataset.v !== v[p]) $(p).querySelector(`[data-v="${CSS.escape(String(v[p]))}"]`)?.click(); for (const d of DIALS) if (Number.isFinite(v[d]) && +$(d).value !== v[d]) { $(d).value = v[d]; $(d).dispatchEvent(new Event('input')); } }
function remember() { if (testing) return; try { localStorage.setItem(KEY, JSON.stringify(read1())); } catch { /* private window: only for this visit */ } }
$('panel').addEventListener('change', remember); $('panel').addEventListener('click', (e) => { if (e.target.dataset.v) remember(); });
$('reset').addEventListener('click', () => { const v = { ...usual }; if (testing) for (const k of ['slick', 'tight', 'lively', 'grade', 'speed', 'board']) delete v[k]; put(v); remember(); });
const used = (v = 0) => `${Math.round(Math.min(1, v) * 100)}%`; // 100% and he falls
let last = performance.now(), acc = 0, n = 0;
function frame(t) { const dt = Math.min(0.05, (t - last) / 1000); last = t; acc += dt * (slow ? 0.25 : 1); while (acc >= 1 / 60) { acc -= 1 / 60; tick(performance.now()); } draw(dt * (slow ? 0.25 : 1)); if (n++ % 6 === 0) { const s = now.s, turn = course.next && course.spot && !oldOnly() ? course.next(course.find(s.x, s.z).s) : null; $('body').innerHTML = turn ? `${turn.dir > 0 ? 'Right' : 'Left'}, ${turn.name}<br>${Math.round(s.speed * MPH)} mph<br>${Math.round(Math.abs(s.slide) * 57.3)}° across` : oldOnly() ? `${Math.round(old.s.speed * MPH)} mph` : sliding() ? `${Math.round(s.speed * MPH)} mph, today ${Math.round(old.s.speed * MPH)}<br>balance used ${used(now.slider?.spilt?.())}, grip of shoes ${used(now.slider?.skidded?.())}<br>energy left ${Math.round(Math.min(1, s.fuel) * 100)}%<br>${Math.round(Math.abs(s.slide) * 57.3)}° across, today ${Math.round(Math.abs(old.s.slide) * 57.3)}°` : `${Math.round(s.v * MPH)} mph<br>legs push ${s.legF.toFixed(1)} g<br>front foot ${Math.round(s.front * 100)}%`; } requestAnimationFrame(frame); }
addEventListener('resize', size); setTravel(0.5); setFree(0.4); setLine(0.3); try { put(JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* nothing kept */ } $('hint').innerHTML = TESTS.slides.hint; start(0); if (!window.__hold) requestAnimationFrame(frame);
window.__test = { bed, touch, tick, draw, setMode, body: BODY, get now() { return now; }, get old() { return old; }, set: (o) => { ({ who = who, side = side } = o); } };
