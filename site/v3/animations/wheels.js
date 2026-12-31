/* The Wheels tab of the animations playground: one skater slides down an endless street on the game's own physics and wears his wheels down, with the wheel seen from near, cut through, and in words.
   Everything shown is the game's: the ride (skater/player2.js), the wear (skater/wheel_wear.js), the wheel in 3D (render/board.js) and the lines on the road (render/entities.js). Only the thumb is made up. */
import { createBody, dress } from '../game/skater/player2.js';
import { freshBuild, lipped, newWheels, STRIP_KEYS, flatsIn, wornOf, WHEELS, CORES } from '../game/skater/workshop.js';
import { WEAR, FLAT, sectionOf, stripsOf, outline, profileOf, deepest, gritOf } from '../game/skater/wheel_wear.js';
import { createBoard } from '../game/render/board.js';
import { createEntities } from '../game/render/entities.js';
import { wearTold } from '../game/open/bench.js';
import { newThumb } from '../game/ui/hand.js';
import { wearOf, gearOf, builtOf } from '../game/open/gear.js';
import { drawY } from '../game/render/scale.js';
import { street } from './street.js';

const FINE = { good: 0, bad: 0.5 }, TICK = 1 / 60, GRADE = 0.05, SPEED = 14, LB = 200;
export const DOES = { slides: 'Slides', square: 'Slides near 90°', one: 'Slides one way only', roll: 'Just rolls' };
export const PACES = { 1: 'As in the game', 5: '5 times faster', 25: '25 times faster' };
/** Wheels to begin with: mm gone and mm of flat. */
export const STARTS = { new: ['New', 0, 0], lips: ['Lips going', 0.25, 0], lippy: ['Lippy', 0.5, 0], thin: ['Close to the core', 0.76, 0], flat: ['One flat', 0.12, 2], flats: ['Several flats', 0.12, 1.5, [[1, 110], [1.8, -95]]], cored: ['Cored', 1, 0] };
/** Roads to wear them on, as world/pave.js knows them. */
export const ROADS = { good: ['Fine grain', 0x474b50], bad: ['Chunky', 0x5a5750] };
const COLORS = [['Cream', 0xe9e0c6], ['Teal', 0x5fc9b8], ['Red', 0xe2553b], ['Purple', 0x8d6cf0], ['Black', 0x26262b]];

/** The ride by itself, without a picture. */
export function createWear() {
  const W = { does: 'slides', road: 'good', pace: 5, build: freshBuild('single'), body: null, t: 0, slides: 0 }; let th = null, on = false; Object.assign(W.build.wheels, { lip: 'round' }, lipped({ ...W.build.wheels, lip: 'round' }));
  W.mount = () => { W.body = createBody(street(W.road, GRADE)); W.body.setPreset(null, { build: W.build, lb: LB }); W.back(); };
  W.back = () => { W.body.place(0, 0, 0, SPEED); W.body.s.stance = 1; th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); on = false; W.t = 0; };
  W.start = (id) => { const [, share, flat, more = []] = STARTS[id], d = share * deepest(sectionOf(W.build.wheels)) * 1000; W.build.worn = newWheels().map((q, i) => ({ ...q, ...Object.fromEntries(more.flatMap(([f, at], k) => [[`flat${k + 2}`, f], [`at${k + 2}`, at + 11 * i]])), in: d, out: d, flat, skin: d ? 1 : 0, grit: d ? gritOf(FINE[W.road]) : 0 })); W.mount(); W.slides = 0; };
  W.onto = (road) => { W.keep(); W.road = road; W.mount(); }; // the same wheels on another road
  W.keep = () => { W.build.worn = W.body.wear.worn; return W.build; };
  W.step = () => {
    W.t += TICK; const ms = W.t * 1000, q = ms % 4000, side = W.does === 'one' || Math.floor(ms / 4000) % 2 ? -1 : 1, s = W.body.s, bs = W.body.sim.s, f = W.does === 'roll' ? 0 : Math.min(1, Math.max(0, (q - 900) / 90)), out = q < 2500 ? f : f * Math.max(0, 1 - (q - 2500) / 200);
    if (!on) { th.down(1, 195, 690, ms); on = true; } th.move(1, 195 + side * (95 * out - (f ? 0 : 20 * Math.min(1, q / 300))) * (W.does === 'roll' ? 0 : 1), 690 + (W.does === 'square' ? 60 * out : 0), ms); th.feel(s.air > 0, s.on);
    if (q < 900 || W.does === 'roll') { const k = 1 + (SPEED / Math.max(1, bs.speed) - 1) * 0.12; bs.vx *= k; bs.vz *= k; bs.speed *= k; } if (Math.floor(ms / 4000) > Math.floor((ms - 17) / 4000) && W.does !== 'roll') W.slides++;
    const i = th.read(ms), was = WEAR.pace, one = FLAT.pace; WEAR.pace = was * W.pace; FLAT.pace = one * W.pace; try { W.body.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(ms, bs.speed) }, {}, () => {}); } finally { WEAR.pace = was; FLAT.pace = one; }
    if (s.x > 3000 || Math.abs(s.z) > 300 || Math.cos(bs.psi ?? s.h) < 0.2 && bs.speed < 2) W.back();
  };
  W.mount(); return W;
}

/** root: where the page goes. onClose(): back to the other tabs. */
export function createWheelsPage({ THREE, root = document.body, onClose }) {
  const W = createWear(), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const canvas = el('canvas', { ariaLabel: 'The skater from behind, and one wheel from near' }), told = el('div', { className: 'told' }), now = el('p', { className: 'now' }), cut = el('div', { className: 'cut' }), speed = el('b'); let color = COLORS[1][1], live = false, playing = true, frame = 0, last = 0, owed = 0, dirty = true, bars = []; const TALL = 16;
  const pick = (label, list, value, on) => { const s = el('select', { ariaLabel: label, onchange: () => on(s.value) }, ...list.map(([v, t]) => el('option', { value: v, textContent: t }))); s.value = value; return el('label', {}, label, s); }, button = (textContent, onclick) => el('button', { className: 'btn', type: 'button', textContent, onclick });
  const begin = (id) => { W.start(id); wipe(); dirty = true; };
  const panel = el('div', { className: 'panel' }, el('div', { className: 'top' }, cut, told), now, el('div', { className: 'set starts' }, ...Object.entries(STARTS).map(([id, [name]]) => button(id === 'new' ? 'Put on new wheels' : name, () => begin(id)))),
    el('div', { className: 'set picks' }, pick('He', Object.entries(DOES), W.does, (v) => { W.does = v; }), pick('Road', Object.entries(ROADS).map(([v, [t]]) => [v, t]), W.road, (v) => { W.onto(v); ground.material.color.setHex(ROADS[v][1]); wipe(); dirty = true; }), pick('Wear', Object.entries(PACES).map(([v, t]) => [v, t]), String(W.pace), (v) => { W.pace = Number(v); }), pick('Lips', WHEELS.find((f) => f.key === 'lip').list, W.build.wheels.lip, (v) => { Object.assign(W.build.wheels, { lip: v }, lipped({ ...W.build.wheels, lip: v })); begin('new'); }), pick('Core', CORES.map(([id, name, dia, wide]) => [id, `${name}, ${dia} x ${wide} mm`]), 'small', (v) => { const [, , coreDia, coreW, face, disc] = CORES.find((c) => c[0] === v); Object.assign(W.build.wheels, { coreDia, coreW, face, disc }); begin('new'); }), pick('Color', COLORS.map(([n, c]) => [String(c), n]), String(color), (v) => { color = Number(v); wipe(); dirty = true; }), button('Pause', (e) => { playing = !playing; e.target.textContent = playing ? 'Pause' : 'Play'; })));
  const page = el('section', { id: 'wheels', hidden: true, ariaLabel: 'Wheels' }, canvas, el('header', {}, el('strong', { textContent: 'Wheels wearing down' }), speed, button('Other tabs', () => { W.hide(); onClose?.(); })), panel); root.append(page);

  let r = null, scene, cam, near, eye, ents, board, wheel, ground, sun; const p = {};
  function make() {
    r = new THREE.WebGLRenderer({ canvas, antialias: true }); r.autoClear = false; scene = new THREE.Scene(); scene.background = new THREE.Color(0x8fa3b3); scene.fog = new THREE.Fog(0x8fa3b3, 40, 130); near = new THREE.Scene(); near.background = new THREE.Color(0x1b222b);
    for (const s of [scene, near]) { const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(-3, 6, 4); s.add(new THREE.HemisphereLight(0xffffff, 0x5b6470, 1.5), d); }
    cam = new THREE.PerspectiveCamera(48, 1, 0.1, 300); eye = new THREE.PerspectiveCamera(22, 1, 0.01, 10); ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x474b50 })); sun = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.01, 0.1), new THREE.MeshLambertMaterial({ color: 0xc9b04a }), 40); sun.frustumCulled = false; scene.add(ground, sun);
    ents = createEntities({ THREE, scene, groundAt: (x) => -x * GRADE, maxSkaters: 2, maxFar: 1, maxVehicles: 1 }); board = createBoard(THREE); near.add(board.group);
  }
  const wipe = () => ents?.clear();
  function show() {
    dirty = false; const b = W.keep(), S = sectionOf(b.wheels); board.set(b, { deck: 0xc98d4f, wheels: color, trucks: 0x9aa0a8 }); wheel = null;
    board.group.traverse((o) => { if (o.isMesh) { const u = o.userData; o.visible = u.end === 'front' && (u.part === 'wheels' || u.part === 'trucks'); } });
    told.innerHTML = wearTold(b);
    const L = stripsOf(S), R = S.R * 1000, most = deepest(S) * 1000, half = S.half * 1000, gap = half + 5, hex = `#${color.toString(16).padStart(6, '0')}`, was = outline(S), path = (l) => `M${l.map(([y, x]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L')}Z`;
    const one = (i) => { const q = b.worn[i], now = outline(S, Math.min(q.in, most) / 1000, Math.min(q.out, most) / 1000, STRIP_KEYS.map((k) => q[k] / 1000)), rc = Math.min(S.rc * 1000, ...now.map((p) => p[0]).slice(20, -20)), side = i ? 1 : -1;
      return `<g transform="translate(${side * gap} 0) scale(${side} -1)"><path d="${path(was)}" fill="none" stroke="#fff" stroke-width=".9" stroke-dasharray="2.4 2" opacity=".75"/><path d="${path(now)}" fill="${hex}"/><rect x="${-S.core[0] * 1000}" y="${-rc}" width="${(S.core[0] + S.core[1]) * 1000}" height="${rc - 10}" fill="#4d5663"/>${L.y.map((y, k) => `<rect data-load="${i}" x="${(-y - L.w[k] / 2 + 0.3).toFixed(2)}" y="${-R - 2}" width="${(L.w[k] - 0.6).toFixed(2)}" height="0" fill="#ffb454"/>`).join('')}</g>`; };
    cut.innerHTML = `<svg viewBox="${-2 * gap} 8 ${4 * gap} ${R - 8 + TALL + 3}" role="img" aria-label="Both front wheels cut through the axle, new and now, with the load on each part while they slide">${one(0)}${one(1)}</svg><small>Front wheels from behind. Bars: load while sliding</small>${sides(b, S, hex)}`; bars = [0, 1].map((i) => [...cut.querySelectorAll(`[data-load="${i}"]`)]); loads();
  }
  /** All four from the side, with every flat where it is. */
  const sides = (b, S, hex) => { const R0 = S.R * 1000, gap = 2 * R0 + 8; return `<svg viewBox="${-R0 - 2} ${-R0 - 2} ${3 * gap + 2 * R0 + 4} ${2 * R0 + 4}" role="img" aria-label="All four wheels from the side, with their flat spots">${b.worn.map((q, i) => { const R = profileOf(S, Math.min(q.in, deepest(S) * 1000) / 1000, Math.min(q.out, deepest(S) * 1000) / 1000, STRIP_KEYS.map((k) => q[k] / 1000)).radius * 1000, L = flatsIn(q), P = Array.from({ length: 180 }, (_, k) => { const a = k * Math.PI / 90; let r = R; for (const [f, at] of L) { const c = Math.cos(a - at * Math.PI / 180); if (c > 0) r = Math.min(r, (R - f) / c); } return `${(r * Math.sin(a)).toFixed(2)},${(-r * Math.cos(a)).toFixed(2)}`; }); return `<g transform="translate(${i * gap} 0)"><circle r="${R0}" fill="none" stroke="#fff" stroke-width="1" stroke-dasharray="3 3" opacity=".6"/><path d="M${P.join('L')}Z" fill="${hex}"/><circle r="${S.rc * 1000}" fill="#4d5663"/>${L.map(([f, at]) => { const h = Math.sqrt(2 * f * R), y = -(R - f); return `<line x1="${-h}" x2="${h}" y1="${y}" y2="${y}" transform="rotate(${at})" stroke="#ffb454" stroke-width="3" stroke-linecap="round"/>`; }).join('')}</g>`; }).join('')}</svg><small>All four from the side, flat spots marked</small>`; };
  /** What wheels that are not round do to the ride at this speed. */
  function bounce() {
    const B = W.body.sim.board, L = B.flats ?? []; if (!L.some((l) => l.length)) return 'Round wheels: no shake.'; const all = B.bounce, mean = (k) => all.reduce((n, q) => n + q[k], 0) / 4, pc = (v) => `${Math.round(100 * v)} %`;
    return `At this speed: ${pc(1 - mean('holds'))} less grip in a hard turn, off the road ${pc(mean('off'))} of the time, slowed as by a ${(100 * mean('drag')).toFixed(1)} % climb.`;
  }
  /** How hard each part of the two wheels is pressed on the road right now, N per mm. */
  function loads() {
    const sim = W.body.sim, w = stripsOf(sectionOf(W.build.wheels)).w, R = W.build.wheels.dia / 2;
    bars.forEach((list, i) => { const share = sim.board.leans(i), N = sim.s[i ? 'nFR' : 'nFL']; list.forEach((r, k) => { const h = share ? Math.min(TALL, share[k] * N / w[k] * 1.3) : 0; r.setAttribute('height', h.toFixed(1)); r.setAttribute('y', (-R - 1.5 - h).toFixed(1)); }); });
  }
  function draw(dt) {
    const s = W.body.s, w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { r.setPixelRatio(d); r.setSize(w, h, false); }
    const keep = { ownBody: p.ownBody, ownFree: p.ownFree, ownDeck: p.ownDeck, ownStyle: p.ownStyle, ownBio: p.ownBio }; Object.assign(p, s, keep); if (p.figure) dress(p, null); const wears = wearOf({ ...gearOf({}), board: 'kick' }); Object.assign(p, wears, { id: 1, color: 0xff7a2f, deck: 0xc98d4f }); p.kit.built = builtOf(W.build, LB); p.kit.wheels = color;
    if (!draw.kit || draw.of !== `${color}${W.build.wheels.lip}`) { draw.kit = p.kit; draw.of = `${color}${W.build.wheels.lip}`; } p.kit = draw.kit; ents.begin(); ents.skater(p); ents.end(dt);
    const y = drawY(s.y); ground.position.set(s.x, drawY(-s.x * GRADE), 0); ground.rotation.z = Math.atan2(drawY(-1000 * GRADE) - drawY(0), 1000); const m = new THREE.Matrix4(); for (let i = 0; i < 40; i++) { const x = (Math.floor(s.x / 7) + i - 12) * 7; sun.setMatrixAt(i, m.makeTranslation(x, drawY(-x * GRADE) + 0.01, 4)); } sun.instanceMatrix.needsUpdate = true;
    const wide = w > h, low = panel.offsetHeight, top = 52, roomH = Math.max(200, h - low - top), big = wide ? [0, 0, Math.round(w * 0.42), h] : [0, h - top - Math.round(roomH * 0.46), w, Math.round(roomH * 0.46)], far = wide ? [big[2], 0, w - big[2], h] : [0, low, w, roomH - big[3]];
    const view = (c, sc, [x, yy, ww, hh], lift) => { r.setViewport(x, yy, ww, hh); r.setScissor(x, yy, ww, hh); r.setScissorTest(true); c.aspect = ww / hh; c.setViewOffset(ww, hh, 0, lift, ww, hh); c.updateProjectionMatrix(); r.clear(); r.render(sc, c); };
    cam.position.set(s.x - 5.2, y + 2.5, s.z + 1.9); cam.lookAt(s.x + 1.2, y + 0.35, s.z); view(cam, scene, far, wide ? low * 0.35 : 0);
    const X = board.end('front'), Z = W.body.sim.hw.front.trackWidth / 2, drop = -0.045, a = 0.75 + 0.5 * Math.sin(frame / 160); eye.fov = wide ? 28 : 22; eye.position.set(X + 0.36 * Math.cos(a), drop + 0.1, Z + 0.36 * Math.sin(a)); eye.lookAt(X, drop - 0.012, Z - 0.012); view(eye, near, big, wide ? low * 0.35 : 0);
    loads(); if (frame % 10 === 0) now.textContent = bounce(); speed.textContent = `${Math.round(s.speed * 2.237)} mph · slide ${W.slides}`;
  }
  function tick(now) { if (!live) return; requestAnimationFrame(tick); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; frame++; if (playing) { owed += dt; while (owed >= TICK) { owed -= TICK; W.step(); } } if (dirty || (playing && frame % 20 === 0)) show(); draw(playing ? dt : 0); }
  W.show = () => { if (live) return; if (!r) make(); live = true; page.hidden = false; last = performance.now(); requestAnimationFrame(tick); }; W.hide = () => { live = false; page.hidden = true; };
  W.at = (n) => { for (let i = 0; i < n; i++) { W.step(); if (i % 2) draw(TICK * 2); } show(); draw(0); }; return W; // at: so many ticks at once, for pictures
}
