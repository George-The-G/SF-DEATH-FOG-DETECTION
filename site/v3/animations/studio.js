/** Death Fog Animations Playground: real rig.js / frames.js / moves.js / walk.js / human.js / ragdoll.js / entities.js side-by-side studio.
    Compares Classic (27 poses, live) vs Key-Frame (84 poses, 21 tracks, beta) using entities.inspect(id) for exact bone-to-mesh alignment,
    true stretched slope math (drawY / drawnPitch), deterministic seek/frame-step, independent diagnostic overlays, reference strips,
    expected-move coverage checklist, and journal notes from play/notes.json. */
import * as THREE from 'three';
import { J, JOINTS } from '../game/render/rig.js';
import { LIMIT } from '../game/render/human.js';
import { createEntities } from '../game/render/entities.js';
import { drawY, drawnPitch } from '../game/render/models.js';
import { SKATER_SCALE } from '../game/render/scale.js';
import { STATE } from '../game/core/const.js';
import { CLIPS, CLIP_BY_ID, EXPECTED_MOVES, POSE_LIBRARY, REF_STRIPS, TRACK_LIST, computeMetrics } from './catalog.js';
import { createSimLab } from './sim_lab.js';
import { createCompare, RIDES, SECONDS, MOST, ready } from './compare.js';
import { createCompareUi } from './compare_ui.js';
import { createWheelsPage } from './wheels.js';

const simLab = createSimLab(), cmp = createCompare();

const DT = 1 / 60, DEG = 180 / Math.PI, GAP = 2.6, MAX_SEEK_S = 24;
const BONES = [
  [J.HIPS, J.HIPN, 'n'], [J.HIPS, J.HIPT, 't'], [J.HIPS, J.CHEST, 'c'], [J.CHEST, J.HEAD, 'c'],
  [J.CHEST, J.SHN, 'n'], [J.CHEST, J.SHT, 't'],
  [J.HIPN, J.KNEEN, 'n'], [J.KNEEN, J.ANKN, 'n'], [J.ANKN, J.TOEN, 'n'],
  [J.HIPT, J.KNEET, 't'], [J.KNEET, J.ANKT, 't'], [J.ANKT, J.TOET, 't'],
  [J.SHN, J.ELBN, 'n'], [J.ELBN, J.HANDN, 'n'],
  [J.SHT, J.ELBT, 't'], [J.ELBT, J.HANDT, 't'],
];
const CAM_VIEWS = [
  { id: 'rear', name: 'Rear chase', yaw: Math.PI + 0.25, pitch: 0.28, dist: 5.2, ty: 1.05 },
  { id: 'side', name: 'Side', yaw: Math.PI * 0.5, pitch: 0.14, dist: 4.8, ty: 1.0 },
  { id: 'front', name: 'Front 3/4', yaw: 0.55, pitch: 0.24, dist: 4.9, ty: 1.05 },
  { id: 'foot', name: 'Feet', yaw: Math.PI * 0.65, pitch: 0.08, dist: 2.35, ty: 0.45 },
  { id: 'deck', name: 'Deck, from the side', yaw: Math.PI * 0.5, pitch: 0.06, dist: 2.9, ty: 0.42 },
  { id: 'top', name: 'Top', yaw: Math.PI * 0.5, pitch: 1.28, dist: 5.8, ty: 0.4 },
];

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const errBox = $('err');
const showErr = (msg) => { errBox.textContent = msg; errBox.classList.add('show'); };
const missBanner = el('div', { id: 'missBanner', role: 'status' });
document.body.append(missBanner);

// ------------------------------------------------------------------ state
const state = {
  cmp: 'both',         // both | overlay | classic | frames
  tab: 'compare',      // compare | moves | clips | poses | physics | journal
  moveFilter: 'all',   // all | missing | partial | beta | live
  clipId: 'ollie',
  selectedMoveId: null,
  selectedPose: null,
  t: 0,
  playing: true,
  loop: true,
  speed: 1,
  stance: 1,
  fakie: false,
  grade: 0,            // slope grade -0.18..0.18 (+ = downhill toward +x)
  rise: 0,             // bus step rise m
  sandbox: false,
  ovLow: 0, ovSh: 0, ovSlide: 0, ovSit: 0, ovLean: 0, ovKick: 0, ovKickF: 0.6,
  ovAir: 0, ovBrake: 0, ovWobble: 0, ovDab: 0, ovCreep: 0, ovHung: false,
  showSkel: true,
  showCom: true,
  showFeet: true,
  showTrail: true,
  showBoard: true,
  notes: null,
};

// Dynamic pose count on tab button (no hardcoded number)
const posesTabBtn = document.querySelector('#ltabs button[data-t="poses"]');
if (posesTabBtn) posesTabBtn.textContent = `Poses (${POSE_LIBRARY.length})`;
// Collapse side drawers on narrow screens so they don't overlap the viewport
if (innerWidth <= 960) { $('left').classList.add('hide'); $('right').classList.add('hide'); }

// ------------------------------------------------------------------ scene
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setClearColor(0x161c26, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x161c26, 18, 48);
const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 100);

scene.add(new THREE.HemisphereLight(0xdceaff, 0x2a313d, 1.35));
const keyL = new THREE.DirectionalLight(0xffffff, 1.5); keyL.position.set(6, 12, 8); scene.add(keyL);
const rimL = new THREE.DirectionalLight(0x88d8ff, 0.75); rimL.position.set(-7, 6, -9); scene.add(rimL);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x1d2532, roughness: 0.92, metalness: 0.05 }),
);
scene.add(floor);
const grid = new THREE.GridHelper(60, 60, 0x3b4d66, 0x263142);
grid.position.y = 0.004;
scene.add(grid);

// Deck support wireframe matching rendered deck dimensions in entities.js (total length 0.89, width 0.23)
const slope = () => (cmp.active ? cmp.grade : state.grade);
const deckGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.89, 0.03, 0.23));
const mkDeckBox = (col) => { const l = new THREE.LineSegments(deckGeo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.65 })); l.matrixAutoUpdate = false; scene.add(l); return l; };
const deckA = mkDeckBox(0xff9d4d), deckB = mkDeckBox(0x5ef2ff);

const groundAt = (x) => -x * slope(); // true metres; +grade slopes downhill toward +x
const entA = createEntities({ THREE, scene, groundAt, maxSkaters: MOST, maxFar: 1, maxVehicles: 1, morePoses: false });
const entB = createEntities({ THREE, scene, groundAt, maxSkaters: MOST, maxFar: 1, maxVehicles: 1, morePoses: true });
scene.add(entA.group, entB.group);

// Diagnostic overlays: skeleton/trails separated from independent CoM plumb line & foot rays
function makeOverlay(colMain, isGhost = false) {
  const bonePos = new Float32Array(BONES.length * 6), boneCol = new Float32Array(BONES.length * 6);
  const boneGeo = new THREE.BufferGeometry();
  boneGeo.setAttribute('position', new THREE.BufferAttribute(bonePos, 3));
  boneGeo.setAttribute('color', new THREE.BufferAttribute(boneCol, 3));
  const lines = new THREE.LineSegments(boneGeo, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: isGhost ? 0.55 : 0.95 }));
  lines.renderOrder = isGhost ? 8 : 10;

  const jGeo = new THREE.SphereGeometry(isGhost ? 0.025 : 0.032, 10, 8);
  const jMesh = new THREE.InstancedMesh(jGeo, new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, opacity: isGhost ? 0.5 : 0.95 }), JOINTS);
  jMesh.renderOrder = isGhost ? 9 : 11;

  const skelGrp = new THREE.Group();
  skelGrp.add(lines, jMesh);

  const trail = isGhost ? [] : Array.from({ length: 4 }, () => {
    const p = new Float32Array(BONES.length * 6), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: colMain, transparent: true, opacity: 0.16, depthTest: false }));
    l.renderOrder = 5;
    skelGrp.add(l); // inside skelGrp so trails never leak across modes or past Skeleton toggle
    return { p, g, l };
  });

  const grp = new THREE.Group(); grp.add(skelGrp);
  let comLine = null, comDot = null, comPos = null, comGeo = null, footLines = null, footPos = null, footGeo = null;
  if (!isGhost) {
    comPos = new Float32Array(6);
    comGeo = new THREE.BufferGeometry(); comGeo.setAttribute('position', new THREE.BufferAttribute(comPos, 3));
    comLine = new THREE.Line(comGeo, new THREE.LineBasicMaterial({ color: 0xf5c542, depthTest: false, transparent: true, opacity: 0.9 }));
    comLine.renderOrder = 12;
    comDot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf5c542, depthTest: false }));
    comDot.renderOrder = 12;

    footPos = new Float32Array(12);
    footGeo = new THREE.BufferGeometry(); footGeo.setAttribute('position', new THREE.BufferAttribute(footPos, 3));
    footLines = new THREE.LineSegments(footGeo, new THREE.LineBasicMaterial({ color: colMain, depthTest: false }));
    footLines.renderOrder = 12;
    grp.add(comLine, comDot, footLines);
  }
  scene.add(grp);
  return { grp, skelGrp, bonePos, boneCol, boneGeo, jMesh, comPos, comGeo, comLine, comDot, footPos, footGeo, footLines, trail, trailTick: 0 };
}
const ovA = makeOverlay(0xff9d4d), ovB = makeOverlay(0x5ef2ff);
const ghostA = makeOverlay(0xff9d4d, true);

// Orbit camera
let camYaw = CAM_VIEWS[0].yaw, camPitch = CAM_VIEWS[0].pitch, camDist = CAM_VIEWS[0].dist, camTy = CAM_VIEWS[0].ty;
const closer = (k) => { camDist = Math.max(1.4, Math.min(14, camDist * k)); };
let drag = null, span = 0; const hands = new Map(); // fingers on the picture: one turns, two come closer
const grab = () => { const [a, b] = hands.values(); span = b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; drag = a && !b ? { ...a, yaw: camYaw, pitch: camPitch } : null; };
canvas.addEventListener('pointerdown', (e) => { hands.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); grab(); });
canvas.addEventListener('pointermove', (e) => {
  if (!hands.has(e.pointerId)) return; hands.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (span) { const was = span; grab(); if (span) closer(was / span); return; }
  if (!drag) return;
  camYaw = drag.yaw + (e.clientX - drag.x) * 0.008; // turns the way the map does
  camPitch = Math.max(-0.08, Math.min(1.48, drag.pitch + (e.clientY - drag.y) * 0.006));
});
for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => { hands.delete(e.pointerId); grab(); });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); closer(1 + Math.sign(e.deltaY) * 0.1); }, { passive: false });
function applyCamView(v) { camYaw = v.yaw; camPitch = v.pitch; camDist = v.dist; camTy = v.ty; }

// ------------------------------------------------------------------ simulation helpers
const cRed = new THREE.Color(0xff424f), cCyan = new THREE.Color(0x5ef2ff), cOrg = new THREE.Color(0xff9d4d), cGold = new THREE.Color(0xf5c542);
const mTmp = new THREE.Matrix4(), vProj = new THREE.Vector3();
let walkDist = 0;

function clearTrails() {
  for (const ov of [ovA, ovB, ghostA]) {
    ov.trailTick = 0;
    for (const tr of ov.trail) { tr.p.fill(0); tr.g.attributes.position.needsUpdate = true; }
  }
}

function resetRigs() {
  if (cmp.active) cmp.reset();
  entA.clear(); entB.clear();
  walkDist = 0;
  clearTrails();
}

function sampleAt(t) {
  if (state.sandbox) {
    const slide = state.ovSlide, isSlide = Math.abs(slide) > 0.08;
    const isAir = state.ovAir > 0.02, isPush = !isAir && !isSlide && state.ovKick > 0.01;
    const tuck = !isAir && !isSlide && !isPush ? Math.max(0, (state.ovLow - 0.6) / 0.35) : 0;
    const p = {
      id: 1, x: 0, y: 0, z: 0, h: 0, yaw: slide, vx: 11, vz: 0, speed: 11, air: state.ovAir,
      lean: state.ovLean, pitch: -Math.atan(state.grade),
      state: isAir ? STATE.AIR : isSlide ? STATE.SLIDE : STATE.RIDE,
      trick: 0, flip: 0, grab: 0, kick: isPush ? state.ovKick : 0, kickF: state.ovKickF,
      tuck, crouch: 0, slide, slideV: 0, sh: state.ovSh, shV: 0, brace: 1,
      low: state.ovLow, stance: state.stance, fakie: state.fakie,
      sit: isSlide ? state.ovSit : undefined, style: isSlide ? Math.round(state.ovSit) : undefined,
      holdT: 90, airbrake: state.ovBrake, wobble: state.ovWobble,
      dab: state.ovDab, creep: state.ovCreep, hung: state.ovHung, popped: isAir, vAir: 0, gvy: 0,
    };
    const name = isAir ? 'air' : isSlide ? 'slide' : isPush ? 'push' : tuck > 0.5 ? 'tuck' : 'ride';
    return { p, name, walkSpeed: 0 };
  }
  const clip = CLIP_BY_ID[state.clipId] || CLIPS[0];
  return clip.sample(t, { stance: state.stance, fakie: state.fakie, grade: state.grade, rise: state.rise });
}

/** Step both real entities forward by `dt` at clip time `t`. Returns { smp, focusX, focusY }. */
function advanceEntities(t, dt) {
  if (cmp.active) {
    cmp.step(dt); entA.begin(); entB.begin(); let p = null;
    for (const [i, z, x] of cmpUi.places()) { const [, deck, color] = cmpUi.colorOf(i); entB.skater(p = cmp.draw(cmp.riders[i], i + 1, z, { deck, color }, x)); }
    entA.end(dt); entB.end(dt); return { smp: { p, walkSpeed: 0 }, p, focusX: 0, focusY: 0, offZ: 0 };
  }
  if (simLab.lab.active) {
    const out = simLab.sample(t, dt, state.stance);
    const offZ = state.cmp === 'both' ? GAP * 0.5 : 0;
    const pA = { ...out.pRef, x: 0, z: -offZ, y: 0, id: 1, deck: 0xffe0b8, color: 0xff8232 };
    const pB = { ...out.p, x: 0, z: offZ, y: 0, id: 2, deck: 0xdff8ff, color: 0x35c7b8 };
    entA.begin(); entB.begin();
    entA.skater(pA);
    entB.skater(pB);
    entA.end(dt); entB.end(dt);
    return { smp: { p: out.p, walkSpeed: 0 }, p: out.p, focusX: 0, focusY: 0, offZ };
  }
  const smp = sampleAt(t), p = smp.p;
  if (smp.walkSpeed) walkDist += smp.walkSpeed * dt;
  const offZ = state.cmp === 'both' ? GAP * 0.5 : 0;
  const focusX = p.move ? walkDist : 0, focusY = groundAt(focusX);
  const pA = { ...p, x: focusX, z: -offZ, y: focusY, id: 1, deck: 0xffe0b8, color: 0xff8232 };
  const pB = { ...p, x: focusX, z: offZ, y: focusY, id: 2, deck: 0xdff8ff, color: 0x35c7b8 };
  entA.begin(); entB.begin();
  entA.skater(pA);
  entB.skater(pB);
  entA.end(dt); entB.end(dt);
  return { smp, p, focusX, focusY, offZ };
}

/** Deterministic seek from t=0 in fixed DT ticks so springs, clocks, walk, and ragdoll bail match any scrubbed/stepped timestamp. */
function seekTo(targetT) {
  const tClamped = Math.max(0, Math.min(MAX_SEEK_S, targetT));
  resetRigs();
  const n = Math.max(1, Math.round(tClamped / DT));
  let res;
  for (let i = 0; i < n; i++) {
    const ti = (i + 1 === n) ? tClamped : (i + 1) * DT;
    res = advanceEntities(ti, DT);
  }
  return res;
}

function badJointsFromStrain(st) {
  const s = new Set();
  for (const k of Object.keys(st)) {
    if (k.startsWith('armN')) { s.add(J.SHN); s.add(J.ELBN); s.add(J.HANDN); }
    if (k.startsWith('armT')) { s.add(J.SHT); s.add(J.ELBT); s.add(J.HANDT); }
    if (k.startsWith('legN')) { s.add(J.HIPN); s.add(J.KNEEN); s.add(J.ANKN); }
    if (k.startsWith('legT')) { s.add(J.HIPT); s.add(J.KNEET); s.add(J.ANKT); }
    if (k === 'waist') { s.add(J.HIPS); s.add(J.CHEST); }
  }
  return s;
}

/** Draw diagnostic skeleton, pelvis/chest plumb line, slope-aligned foot rays, and onion-skin trail from entities.js's exact world joints. */
function drawOverlay(ov, w, badSet, isGhost, pushTrail) {
  for (let i = 0; i < JOINTS; i++) {
    mTmp.makeTranslation(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]);
    ov.jMesh.setMatrixAt(i, mTmp);
    const bad = badSet.has(i);
    ov.jMesh.setColorAt(i, bad ? cRed : isGhost ? cOrg : (i === J.HIPS || i === J.CHEST || i === J.HEAD ? cGold : (i % 2 === 1 ? cCyan : cOrg)));
  }
  ov.jMesh.instanceMatrix.needsUpdate = true;
  if (ov.jMesh.instanceColor) ov.jMesh.instanceColor.needsUpdate = true;

  for (let i = 0; i < BONES.length; i++) {
    const [a, b, tag] = BONES[i], o = i * 6;
    ov.bonePos[o] = w[a * 3]; ov.bonePos[o + 1] = w[a * 3 + 1]; ov.bonePos[o + 2] = w[a * 3 + 2];
    ov.bonePos[o + 3] = w[b * 3]; ov.bonePos[o + 4] = w[b * 3 + 1]; ov.bonePos[o + 5] = w[b * 3 + 2];
    const c = (badSet.has(a) || badSet.has(b)) ? cRed : isGhost ? cOrg : tag === 'n' ? cCyan : tag === 't' ? cOrg : cGold;
    ov.boneCol[o] = c.r; ov.boneCol[o + 1] = c.g; ov.boneCol[o + 2] = c.b;
    ov.boneCol[o + 3] = c.r; ov.boneCol[o + 4] = c.g; ov.boneCol[o + 5] = c.b;
  }
  ov.boneGeo.attributes.position.needsUpdate = true;
  ov.boneGeo.attributes.color.needsUpdate = true;

  if (!isGhost) {
    // Pelvis/chest midpoint plumb line (approximate; excludes head and limbs)
    const cx = w[J.HIPS * 3] * 0.6 + w[J.CHEST * 3] * 0.4;
    const cy = w[J.HIPS * 3 + 1] * 0.6 + w[J.CHEST * 3 + 1] * 0.4;
    const cz = w[J.HIPS * 3 + 2] * 0.6 + w[J.CHEST * 3 + 2] * 0.4;
    const gY = drawY(groundAt(cx));
    ov.comPos[0] = cx; ov.comPos[1] = cy; ov.comPos[2] = cz;
    ov.comPos[3] = cx; ov.comPos[4] = gY + 0.02; ov.comPos[5] = cz;
    ov.comGeo.attributes.position.needsUpdate = true;
    ov.comDot.position.set(cx, gY + 0.025, cz);

    // Foot angle rays aligned to the stretched slope surface
    for (let s = 0; s < 2; s++) {
      const a = s ? J.ANKT : J.ANKN, toe = s ? J.TOET : J.TOEN, o = s * 6;
      const ax = w[a * 3], az = w[a * 3 + 2], ay = Math.max(drawY(groundAt(ax)) + 0.04, w[a * 3 + 1] - 0.05);
      const dx = w[toe * 3] - ax, dz = w[toe * 3 + 2] - az, l = Math.hypot(dx, dz) || 1;
      const tx = ax + (dx / l) * 0.55, tz = az + (dz / l) * 0.55;
      const ty = ay + (drawY(groundAt(tx)) - drawY(groundAt(ax)));
      ov.footPos[o] = ax; ov.footPos[o + 1] = ay; ov.footPos[o + 2] = az;
      ov.footPos[o + 3] = tx; ov.footPos[o + 4] = ty; ov.footPos[o + 5] = tz;
    }
    ov.footGeo.attributes.position.needsUpdate = true;

    if (pushTrail) {
      ov.trailTick++;
      if (ov.trailTick % 5 === 0) {
        for (let k = ov.trail.length - 1; k > 0; k--) {
          ov.trail[k].p.set(ov.trail[k - 1].p);
          ov.trail[k].g.attributes.position.needsUpdate = true;
        }
        ov.trail[0].p.set(ov.bonePos);
        ov.trail[0].g.attributes.position.needsUpdate = true;
      }
    }
    for (const tr of ov.trail) tr.l.visible = state.showTrail;
    ov.comLine.visible = ov.comDot.visible = state.showCom;
    ov.footLines.visible = state.showFeet;
  }
}

// ------------------------------------------------------------------ UI rendering
const cmpUi = createCompareUi({ THREE, scene, camera, C: cmp, el, again: () => { state.t = 0; state.playing = true; $('playBtn').textContent = 'Pause'; resetRigs(); updateTitle(); }, pause: () => { $('playBtn').click(); return state.playing; }, views: CAM_VIEWS.map((v) => ({ name: v.name, use: () => applyCamView(v) })), from: () => lookFrom() });
/** From where a comparison is looked at first: its own view, or from behind. */
function lookFrom() { applyCamView(CAM_VIEWS.find((v) => v.id === cmp.set?.view) ?? { yaw: Math.PI + 0.28, pitch: 0.26, dist: 4.2, ty: 0.75 }); }
const selectedMoveObj = () => EXPECTED_MOVES.find((m) => m.id === state.selectedMoveId) || null;
const compareTab = () => { cmp.active = state.tab === 'compare'; if (cmp.active && !cmp.set) cmp.load(ready()[0].id); cmpUi.show(); };
const currentDur = () => cmp.active ? (cmp.set.ride === 'steer' ? 600 : SECONDS / cmp.set.pace) : simLab.lab.active ? simLab.duration() : state.sandbox ? 6 : (CLIP_BY_ID[state.clipId]?.duration || 3);

function renderLeft() {
  const b = $('lbody'), open = [...b.querySelectorAll('details[open] summary')].map((q) => q.textContent), top = b.scrollTop; b.innerHTML = '';
  if (cmp.active) { cmpUi.panel(b, renderLeft); for (const q of b.querySelectorAll('details')) q.open = open.includes(q.querySelector('summary').textContent); b.scrollTop = top; }
  else if (state.tab === 'moves') {
    const f = el('div', { className: 'filter' });
    for (const [id, lbl] of [['all', 'All'], ['missing', 'Missing'], ['partial', 'Partial'], ['beta', 'Beta'], ['live', 'Live']]) {
      const btn = el('button', { textContent: lbl, className: state.moveFilter === id ? 'on' : '' });
      btn.onclick = () => { state.moveFilter = id; renderLeft(); };
      f.append(btn);
    }
    b.append(f);
    let lastCat = '';
    for (const m of EXPECTED_MOVES) {
      if (state.moveFilter !== 'all' && m.status !== state.moveFilter) continue;
      if (m.category !== lastCat) { lastCat = m.category; b.append(el('div', { className: 'grp', textContent: m.category })); }
      const isOn = state.selectedMoveId ? state.selectedMoveId === m.id : (m.clipId && m.clipId === state.clipId && !state.selectedPose);
      const item = el('button', { className: `item ${m.status === 'missing' ? 'missing' : ''} ${isOn ? 'on' : ''}` },
        el('span', { className: 'nm', textContent: m.name }),
        el('span', { className: `pill ${m.status}`, textContent: m.status }),
      );
      item.onclick = () => {
        state.selectedMoveId = m.id; state.selectedPose = null; state.sandbox = false;
        if (m.clipId && CLIP_BY_ID[m.clipId]) { state.clipId = m.clipId; state.t = 0; resetRigs(); }
        updateTitle(); renderLeft(); renderRight();
      };
      b.append(item);
    }
  } else if (state.tab === 'clips') {
    let lastG = '';
    for (const c of CLIPS) {
      if (c.group !== lastG) { lastG = c.group; b.append(el('div', { className: 'grp', textContent: c.group })); }
      const item = el('button', { className: `item ${state.clipId === c.id && !state.sandbox && !state.selectedMoveId && !state.selectedPose ? 'on' : ''}` },
        el('span', { className: 'nm', textContent: c.label }),
        c.track ? el('span', { className: 'pill beta', textContent: c.track }) : el('span', { className: 'pill poses', textContent: `${c.duration}s` }),
      );
      item.onclick = () => {
        state.clipId = c.id; state.selectedMoveId = null; state.selectedPose = null; state.sandbox = false; state.t = 0;
        resetRigs(); updateTitle(); renderLeft(); renderRight();
      };
      b.append(item);
    }
  } else if (state.tab === 'poses') {
    b.append(el('div', { className: 'card' }, el('p', { style: 'margin:0;color:var(--soft);font-size:12px', textContent: `All ${POSE_LIBRARY.length} riding keyframes (raw authored vectors, board frame). Click any pose to inspect its numbers and jump to a track using it.` })));
    for (const src of ['POSES', 'FRAMES']) {
      b.append(el('div', { className: 'grp', textContent: src === 'POSES' ? 'Base POSES (27 · live & beta)' : 'Extra FRAMES (57 · beta only)' }));
      for (const p of POSE_LIBRARY.filter((x) => x.source === src)) {
        const usedIn = TRACK_LIST.filter((tr) => tr.keys.some((k) => k[1] === p.name)).map((tr) => tr.name);
        const item = el('button', { className: `item ${state.selectedPose?.name === p.name ? 'on' : ''}` },
          el('span', { className: 'nm', textContent: p.name }),
          el('span', { className: `pill ${src === 'POSES' ? 'poses' : 'frames'}`, textContent: usedIn[0] || src }),
        );
        item.onclick = () => { state.selectedPose = p; renderLeft(); renderRight(); };
        b.append(item);
      }
    }
  } else if (state.tab === 'physics') {
    const L = simLab.lab;
    const modeRow = el('div', { className: 'seg', style: 'margin-bottom:8px;width:100%' },
      el('button', {
        textContent: 'Live 4-Wheel Lab', className: L.mode === 'live' ? 'on' : '',
        onclick: () => { L.mode = 'live'; simLab.resetLive(); state.t = 0; resetRigs(); updateTitle(); renderLeft(); renderRight(); },
      }),
      el('button', {
        textContent: 'Real Telemetry', className: L.mode === 'replay' ? 'on' : '',
        onclick: async () => {
          L.mode = 'replay'; state.t = 0; resetRigs(); updateTitle(); renderLeft(); renderRight();
          await simLab.ensureReplay(L.replayId);
          renderLeft(); renderRight();
        },
      }),
    );
    b.append(modeRow);

    if (L.mode === 'live') {
      const hwCard = el('div', { className: 'card' }, el('h3', { textContent: 'Hardware Setup (Riot DB)' }));
      const sel = el('select', { style: 'width:100%;margin-bottom:6px;background:#101722;color:#e6eef8;border:1px solid #2c3a4f;border-radius:6px;padding:4px 6px;font-size:11.5px' });
      for (const [id, nm] of simLab.PRESET_LIST) sel.append(el('option', { value: id, textContent: nm, selected: L.presetId === id }));
      sel.onchange = () => { L.presetId = sel.value; simLab.resetLive(); renderLeft(); renderRight(); };
      hwCard.append(sel);
      const hw = simLab.hw;
      hwCard.append(el('table', { className: 'kv' },
        el('tr', {}, el('td', { textContent: 'WB inner -> axle' }), el('td', { textContent: `${(hw.wheelbaseInner * 39.37).toFixed(2)}" -> ${(hw.wheelbaseAxle * 39.37).toFixed(2)}"` })),
        el('tr', {}, el('td', { textContent: 'Front truck' }), el('td', { textContent: `${hw.front.angleDeg}° · ${(hw.front.hangerWidth * 1000).toFixed(0)}mm · ${(hw.front.rake * 1000).toFixed(1)}mm rake` })),
        el('tr', {}, el('td', { textContent: 'Rear truck' }), el('td', { textContent: `${hw.rear.angleDeg}° · ${(hw.rear.hangerWidth * 1000).toFixed(0)}mm · ${(hw.rear.rake * 1000).toFixed(1)}mm rake` })),
        el('tr', {}, el('td', { textContent: 'Wheels' }), el('td', { textContent: `${(hw.wheel.diameter * 1000).toFixed(0)}mm ${hw.wheel.duroA.toFixed(0)}a · ${(hw.wheel.patch * 1000).toFixed(0)}mm (${hw.wheel.lipProfile})` })),
        el('tr', {}, el('td', { textContent: 'Peak / Slide μ' }), el('td', { textContent: `${hw.wheel.muPeak.toFixed(2)} / ${hw.wheel.muSlideBase.toFixed(2)}` })),
      ));
      const slCb = el('input', { type: 'checkbox', checked: L.sliders.useSliders });
      slCb.onchange = () => { L.sliders.useSliders = slCb.checked; simLab.rebuildHardware(); renderLeft(); };
      hwCard.append(el('div', { className: 'checks', style: 'margin-top:6px' }, el('label', {}, slCb, 'Override with simple UI sliders')));
      if (L.sliders.useSliders) {
        const addSl = (lbl, k) => {
          const v = el('span', { className: 'val', textContent: L.sliders[k].toFixed(2) });
          const inp = el('input', { type: 'range', min: 0, max: 1, step: 0.02, value: L.sliders[k] });
          inp.oninput = () => { L.sliders[k] = Number(inp.value); v.textContent = L.sliders[k].toFixed(2); simLab.rebuildHardware(); };
          hwCard.append(el('div', { className: 'row' }, el('label', { textContent: lbl }), inp, v));
        };
        addSl('Trucks', 'trucks'); addSl('Bushings', 'rebound'); addSl('Wheels', 'slick');
      }
      b.append(hwCard);

      const inCard = el('div', { className: 'card' }, el('h3', { textContent: 'Continuous Pose Intent' }));
      const addIn = (lbl, obj, k, min, max, step, fmt = (v) => v.toFixed(2)) => {
        const v = el('span', { className: 'val', textContent: fmt(obj[k]) });
        const inp = el('input', { type: 'range', min, max, step, value: obj[k] });
        inp.oninput = () => { obj[k] = Number(inp.value); v.textContent = fmt(obj[k]); };
        inCard.append(el('div', { className: 'row' }, el('label', { textContent: lbl }), inp, v));
      };
      addIn('Speed', L, 'speed0', 4, 22, 0.5, (v) => `${(v * 3.6).toFixed(0)} km/h`);
      addIn('Lean', L.intent, 'leanTarget', -1, 1, 0.02);
      addIn('Height', L.intent, 'heightTarget', 0.02, 1, 0.02);
      addIn('Fore/Aft', L.intent, 'foreAftTarget', -0.8, 0.8, 0.02);
      addIn('Twist', L.intent, 'twistTarget', -1, 1, 0.02);
      addIn('Kick', L.intent, 'kickUrgency', 0, 1, 0.02);
      addIn('Glove', L.intent, 'gloveIntent', 0, 1, 0.02);
      addIn('Road Bank', L, 'bank', -12, 12, 0.5, (v) => `${v.toFixed(1)}°`);
      inCard.append(el('button', { className: 'btn', style: 'width:100%;margin-top:6px', textContent: 'Reset board state', onclick: () => simLab.resetLive() }));
      b.append(inCard);
    } else {
      const rpSel = el('select', { style: 'width:100%;margin-bottom:6px;background:#101722;color:#e6eef8;border:1px solid #2c3a4f;border-radius:6px;padding:4px 6px;font-size:11.5px' });
      for (const [id, nm] of simLab.REPLAY_LIST) rpSel.append(el('option', { value: id, textContent: nm, selected: L.replayId === id }));
      rpSel.onchange = async () => {
        L.replayId = rpSel.value; state.t = 0; resetRigs(); updateTitle(); renderLeft(); renderRight();
        await simLab.ensureReplay(L.replayId);
        renderLeft(); renderRight();
      };
      const rpCard = el('div', { className: 'card' }, el('h3', { textContent: L.replayId === 'hwy35' ? 'HWY 35 Skyline · Run dfaf23e0 (24 Hz IMU)' : 'Metcalf Rd · Run 8630e531 (25 Hz IMU)' }), rpSel);
      if (L.loadingReplay) rpCard.append(el('p', { className: 'note', textContent: 'Loading 100% open-loop scripted replay...' }));
      else if (L.replayErr) rpCard.append(el('p', { className: 'bad-txt', textContent: `No recording: ${L.replayErr}` }));
      else if (L.replay) {
        const m = L.replay.openLoopMetrics;
        rpCard.append(
          el('p', { className: 'note', textContent: `100% open-loop scripted sim2 playback (0 feedback, 1 m USGS LiDAR true bank). Orange = Ryan real IMU, Cyan = Sim2.` }),
          el('table', { className: 'kv' },
            el('tr', {}, el('td', { textContent: 'Pos / Lat RMSE' }), el('td', { textContent: `${m.posRmseM} m / ${m.latRmseM} m` })),
            el('tr', {}, el('td', { textContent: 'Speed RMSE' }), el('td', { textContent: `${m.speedRmseKmh} km/h` })),
            el('tr', {}, el('td', { textContent: 'LatG / LonG RMSE' }), el('td', { textContent: `${m.latGRmse} g / ${m.lonGRmse} g` })),
            el('tr', {}, el('td', { textContent: 'Slip / Tilt RMSE' }), el('td', { textContent: `${m.slipRmseDeg}° / ${m.tiltRmseDeg}°` })),
            el('tr', {}, el('td', { textContent: 'Peak Power' }), el('td', { textContent: `${m.maxPowerW} W` })),
          ),
        );
      }
      b.append(rpCard);
    }
  } else {
    const j = state.notes?.animation;
    if (!j) {
      b.append(el('div', { className: 'card' }, el('p', { textContent: 'Journal notes not loaded (run node tools/play/journal.mjs).' })));
    } else {
      for (const [id, entry] of Object.entries(j)) {
        b.append(el('div', { className: `jcard ${id === 'classic' ? 'classic' : ''}` },
          el('h4', { textContent: `${entry.name} ` }, el('span', { className: `pill ${entry.status === 'keep' ? 'live' : 'beta'}`, textContent: entry.status })),
          el('p', {}, el('b', { textContent: 'Where: ' }), entry.where),
          el('p', {}, el('b', { textContent: 'How: ' }), entry.how),
          el('p', {}, el('b', { textContent: 'Good: ' }), entry.good),
          el('p', {}, el('b', { textContent: 'Bad: ' }), entry.bad),
          el('p', {}, el('b', { textContent: 'Score: ' }), entry.score),
          el('p', {}, el('b', { textContent: 'Looks: ' }), entry.looks),
          el('p', {}, el('b', { textContent: 'Decision: ' }), entry.decision),
        ));
      }
    }
    const counts = { live: 0, beta: 0, partial: 0, missing: 0 };
    for (const m of EXPECTED_MOVES) counts[m.status]++;
    b.append(el('div', { className: 'card' },
      el('h3', { textContent: 'Expected-move coverage' }),
      el('table', { className: 'kv' },
        el('tr', {}, el('td', { textContent: 'Live' }), el('td', { className: 'ok-txt', textContent: counts.live })),
        el('tr', {}, el('td', { textContent: 'Beta (frames.js)' }), el('td', { style: 'color:var(--beta)', textContent: counts.beta })),
        el('tr', {}, el('td', { textContent: 'Partial' }), el('td', { style: 'color:var(--warn)', textContent: counts.partial })),
        el('tr', {}, el('td', { textContent: 'Missing' }), el('td', { className: 'bad-txt', textContent: counts.missing })),
      ),
    ));
  }
}

let metricsEl = null;
let physicsTelEl = null;
let chartCanvas = null;
function renderRight() {
  const b = $('rbody'); b.innerHTML = '';
  const clip = CLIP_BY_ID[state.clipId], selMove = selectedMoveObj();
  const noteCard = el('div', { className: 'card' });
  physicsTelEl = null; chartCanvas = null;

  if (simLab.lab.active) {
    physicsTelEl = el('div', { className: 'card' });
    b.append(physicsTelEl);
    if (simLab.lab.mode === 'replay') {
      const cc = el('div', { className: 'card' }, el('h3', { textContent: 'Real (amber) vs Sim2 (cyan)' }));
      chartCanvas = el('canvas', { width: 256, height: 260, style: 'width:100%;height:260px;border-radius:6px;display:block' });
      cc.append(chartCanvas);
      b.append(cc);
    }
  }

  if (state.selectedPose) {
    const p = state.selectedPose, d = p.data;
    const matchClip = CLIPS.find((c) => c.track && TRACK_LIST.find((tr) => tr.name === c.track && tr.keys.some((k) => k[1] === p.name)));
    noteCard.append(
      el('h3', {}, el('span', { textContent: `Raw Pose: ${p.name}` }), el('span', { className: `pill ${p.source === 'POSES' ? 'poses' : 'frames'}`, textContent: p.source })),
      el('p', { style: 'margin:0 0 6px;color:var(--soft);font-size:11.5px', textContent: 'Authored board-frame vector (does not replace the playing 3D clip).' }),
      el('table', { className: 'kv' },
        ...[['hip', d.hip], ['chest', d.chest], ['turn°', d.turn], ['foot L', d.l], ['foot T', d.t], ['hand L', d.hl], ['hand T', d.ht]].map(([k, v]) =>
          el('tr', {}, el('td', { textContent: k }), el('td', { textContent: v.map((n) => n.toFixed(2)).join(', ') }))),
      ),
    );
    if (matchClip) {
      noteCard.append(el('button', {
        className: 'btn on', style: 'margin-top:8px;width:100%', textContent: `Jump to clip: ${matchClip.label}`,
        onclick: () => { state.clipId = matchClip.id; state.selectedPose = null; state.selectedMoveId = null; state.sandbox = false; state.t = 0; resetRigs(); updateTitle(); renderLeft(); renderRight(); },
      }));
    }
    noteCard.append(el('button', { className: 'btn', style: 'margin-top:6px;width:100%', textContent: 'Close pose card', onclick: () => { state.selectedPose = null; renderRight(); } }));
  } else if (selMove) {
    noteCard.append(
      el('h3', {}, el('span', { textContent: selMove.name }), el('span', { className: `pill ${selMove.status}`, textContent: selMove.status })),
      el('p', { style: 'margin:0;color:var(--soft);font-size:12px', textContent: selMove.notes }),
    );
  } else if (clip) {
    noteCard.append(
      el('h3', {}, el('span', { textContent: clip.label }), clip.track ? el('span', { className: 'pill beta', textContent: clip.track }) : ''),
      el('p', { style: 'margin:0;color:var(--soft);font-size:12px', textContent: clip.notes }),
    );
  }
  if (!simLab.lab.active) b.append(noteCard);

  metricsEl = el('div', { className: 'card' });
  b.append(metricsEl);

  const camCard = el('div', { className: 'card' }, el('h3', { textContent: 'Camera' }));
  const camRow = el('div', { id: 'camrow' });
  CAM_VIEWS.forEach((v, i) => {
    const btn = el('button', { className: 'btn', textContent: v.name, title: `Key ${i + 1}` });
    btn.onclick = () => applyCamView(v);
    camRow.append(btn);
  });
  camCard.append(camRow);
  b.append(camCard);

  const optCard = el('div', { className: 'card' }, el('h3', { textContent: 'Overlays & Stance' }));
  optCard.append(
    el('div', { className: 'row' }, el('label', { textContent: 'Stance' }),
      el('div', { className: 'seg' },
        el('button', { textContent: 'Goofy', className: state.stance === 1 ? 'on' : '', onclick: () => { state.stance = 1; resetRigs(); renderRight(); } }),
        el('button', { textContent: 'Regular', className: state.stance === -1 ? 'on' : '', onclick: () => { state.stance = -1; resetRigs(); renderRight(); } }),
      )),
    el('div', { className: 'row' }, el('label', { textContent: 'Direction' }),
      el('div', { className: 'seg' },
        el('button', { textContent: 'Normal', className: !state.fakie ? 'on' : '', onclick: () => { state.fakie = false; renderRight(); } }),
        el('button', { textContent: 'Switch', className: state.fakie ? 'on' : '', onclick: () => { state.fakie = true; renderRight(); } }),
      )),
  );
  const checks = el('div', { className: 'checks' });
  for (const [k, lbl] of [['showSkel', 'Skeleton'], ['showCom', 'Pelvis/chest plumb'], ['showFeet', 'Foot angles'], ['showBoard', 'Deck box'], ['showTrail', 'Ghost trail'], ['sandbox', 'Manual sliders']]) {
    const cb = el('input', { type: 'checkbox', checked: !!state[k] });
    cb.onchange = () => { state[k] = cb.checked; if (k === 'sandbox') { resetRigs(); updateTitle(); renderRight(); } };
    checks.append(el('label', {}, cb, lbl));
  }
  const addSlider = (parent, label, key, min, max, step, fmt = (v) => v.toFixed(2)) => {
    const val = el('span', { className: 'val', textContent: fmt(state[key]) });
    const inp = el('input', { type: 'range', min, max, step, value: state[key] });
    inp.oninput = () => { state[key] = Number(inp.value); val.textContent = fmt(state[key]); };
    parent.append(el('div', { className: 'row' }, el('label', { textContent: label }), inp, val));
  };
  optCard.append(checks);
  addSlider(optCard, 'Slope %', 'grade', -0.18, 0.18, 0.01, (v) => `${(v * 100).toFixed(0)}%`);
  if (clip?.move) addSlider(optCard, 'Bus step', 'rise', 0, 0.35, 0.01, (v) => `${v.toFixed(2)}m`);
  if (state.sandbox) {
    addSlider(optCard, 'low', 'ovLow', -0.6, 0.95, 0.01);
    addSlider(optCard, 'sh (rad)', 'ovSh', -1.0, 1.0, 0.02);
    addSlider(optCard, 'slide', 'ovSlide', -1.5, 1.5, 0.02, (v) => `${(v * DEG).toFixed(0)}°`);
    addSlider(optCard, 'sit', 'ovSit', 0, 2, 0.02);
    addSlider(optCard, 'lean', 'ovLean', -0.8, 0.8, 0.02);
    addSlider(optCard, 'kick', 'ovKick', 0, 0.99, 0.01);
    addSlider(optCard, 'kickF', 'ovKickF', 0, 1, 0.02);
    addSlider(optCard, 'air (m)', 'ovAir', 0, 1.5, 0.02);
    addSlider(optCard, 'airbrake', 'ovBrake', 0, 1, 0.02);
    addSlider(optCard, 'wobble', 'ovWobble', 0, 1, 0.02);
    addSlider(optCard, 'dab', 'ovDab', 0, 1, 0.02);
    addSlider(optCard, 'creep', 'ovCreep', 0, 1, 0.02);
    const hcb = el('input', { type: 'checkbox', checked: state.ovHung });
    hcb.onchange = () => { state.ovHung = hcb.checked; };
    optCard.append(el('div', { className: 'checks' }, el('label', {}, hcb, 'hung (caught spin)')));
  }
  b.append(optCard);

  const refKey = selMove?.ref || clip?.ref;
  if (refKey && REF_STRIPS[refKey]) {
    const ref = REF_STRIPS[refKey];
    const rc = el('div', { className: 'card refbox' },
      el('h3', { textContent: `Reference · ${ref.shot}` }),
      el('p', { className: 'note', textContent: ref.title }),
    );
    rc.append(el('p', { className: 'note', textContent: ref.compare }));
    b.append(rc);
  }
}

function updateMetrics(mA, mB, isBail) {
  if (!metricsEl) return;
  const f = (n) => n.toFixed(1);
  const strList = (st) => {
    const e = Object.entries(st);
    return e.length ? e.map(([k, v]) => `${k} +${v}°`).join(', ') : 'OK';
  };
  const sA = strList(mA.strain), sB = strList(mB.strain);
  const tag = isBail ? '<span class="pill missing">Ragdoll</span>' : `<span class="pill poses">${state.fakie ? 'Switch' : 'Normal'}</span>`;
  metricsEl.innerHTML = `<h3><span>Live metrics &amp; strain()</span>${tag}</h3>
    <table class="kv">
      <tr><th>Metric</th><th class="org">Classic</th><th class="cyan">Frames</th></tr>
      <tr><td>hipY (m)</td><td>${mA.hipY.toFixed(3)}</td><td>${mB.hipY.toFixed(3)}</td></tr>
      <tr><td>Front knee</td><td>${f(mA.fKnee)}°</td><td>${f(mB.fKnee)}°</td></tr>
      <tr><td>Back knee</td><td>${f(mA.bKnee)}°</td><td>${f(mB.bKnee)}°</td></tr>
      <tr><td>Torso lean</td><td>${f(mA.lean)}°</td><td>${f(mB.lean)}°</td></tr>
      <tr><td>Waist (±${LIMIT.waist}°)</td><td>${f(mA.waist)}°</td><td>${f(mB.waist)}°</td></tr>
      <tr><td>Front foot</td><td>${f(mA.fFoot)}°</td><td>${f(mB.fFoot)}°</td></tr>
      <tr><td>Back foot</td><td>${f(mA.bFoot)}°</td><td>${f(mB.bFoot)}°</td></tr>
      <tr><td>Limits</td><td class="${sA === 'OK' ? 'ok-txt' : 'bad-txt'}">${sA}</td><td class="${sB === 'OK' ? 'ok-txt' : 'bad-txt'}">${sB}</td></tr>
    </table>`;
}

function updateTitle() {
  if (cmp.active) { $('nowTitle').textContent = `${RIDES[cmp.set.ride].name}, ${Math.round(cmp.mph())} mph`; $('togL').textContent = 'Boards'; missBanner.classList.remove('show'); return; }
  if (simLab.lab.active) {
    $('nowTitle').textContent = simLab.lab.mode === 'replay' ? 'Metcalf Rd · Ryan 8630e531 (Open-Loop Sim2)' : `Physics Lab · ${simLab.hw.name}`;
    $('lblA').textContent = simLab.lab.mode === 'replay' ? 'Ryan Real IMU (raw yaw/tilt)' : 'Legacy Rig (comparison)';
    $('lblB').textContent = 'Sim2 · 4-Wheel + Biomech';
    missBanner.classList.remove('show');
    return;
  }
  $('togL').textContent = 'Library'; $('lblA').textContent = 'Classic · 27 poses (live)';
  $('lblB').textContent = 'Frames · 84 poses (beta)';
  const selMove = selectedMoveObj();
  if (selMove && selMove.status === 'missing') {
    $('nowTitle').textContent = `${selMove.name} (missing)`;
    missBanner.textContent = `Not built yet: ${selMove.name} — showing previous clip`;
    missBanner.classList.add('show');
  } else {
    $('nowTitle').textContent = state.sandbox ? 'Manual sandbox sliders' : (selMove?.name || CLIP_BY_ID[state.clipId]?.label || 'Playground');
    missBanner.classList.remove('show');
  }
}

function projectLabel(elLbl, worldJoints, fallbackPx) {
  if (!worldJoints) { elLbl.style.left = fallbackPx; elLbl.style.top = '72px'; return; }
  vProj.set(worldJoints[J.HEAD * 3], worldJoints[J.HEAD * 3 + 1] + 0.35, worldJoints[J.HEAD * 3 + 2]).project(camera);
  if (vProj.z < -1 || vProj.z > 1) { elLbl.style.left = fallbackPx; elLbl.style.top = '72px'; return; }
  elLbl.style.left = `${Math.max(100, Math.min(innerWidth - 100, (vProj.x * 0.5 + 0.5) * innerWidth))}px`;
  elLbl.style.top = `${Math.max(66, Math.min(innerHeight - 96, (-vProj.y * 0.5 + 0.5) * innerHeight))}px`;
}

// ------------------------------------------------------------------ wire buttons & keyboard
document.querySelectorAll('#cmpMode button').forEach((btn) => btn.onclick = () => {
  state.cmp = btn.dataset.m;
  document.querySelectorAll('#cmpMode button').forEach((b) => b.classList.toggle('on', b === btn));
  clearTrails();
});
let wheels = null; const openWheels = () => { (wheels ||= createWheelsPage({ THREE })).show(); }; // over everything else, which stays as it was
document.querySelectorAll('#ltabs button').forEach((btn) => btn.onclick = () => {
  if (btn.dataset.t === 'wheels') { openWheels(); return; }
  state.tab = btn.dataset.t;
  const wasLab = simLab.lab.active;
  simLab.lab.active = state.tab === 'physics';
  const wasCmp = cmp.active; compareTab();
  if (wasLab !== simLab.lab.active || wasCmp !== cmp.active) { state.t = 0; resetRigs(); updateTitle(); renderRight(); }
  document.querySelectorAll('#ltabs button').forEach((b) => b.classList.toggle('on', b === btn));
  renderLeft();
});
document.querySelectorAll('#spdSeg button').forEach((btn) => btn.onclick = () => {
  state.speed = Number(btn.dataset.s);
  document.querySelectorAll('#spdSeg button').forEach((b) => b.classList.toggle('on', b === btn));
});
$('playBtn').onclick = () => { state.playing = !state.playing; $('playBtn').textContent = state.playing ? 'Pause' : 'Play'; };
$('loopBtn').onclick = () => { state.loop = !state.loop; $('loopBtn').classList.toggle('on', state.loop); };
$('stepBack').onclick = () => {
  state.playing = false; $('playBtn').textContent = 'Play';
  const dur = currentDur();
  state.t = state.t - DT < 0 ? (state.loop ? Math.max(0, dur - DT) : 0) : state.t - DT;
  seekTo(state.t);
};
$('stepFwd').onclick = () => {
  state.playing = false; $('playBtn').textContent = 'Play';
  const dur = currentDur();
  if (state.t + DT >= dur) { state.t = state.loop ? 0 : dur; if (state.loop) resetRigs(); }
  else { state.t += DT; advanceEntities(state.t, DT); }
};
$('togL').onclick = () => $('left').classList.toggle('hide');
$('togR').onclick = () => $('right').classList.toggle('hide');
$('scrub').oninput = (e) => {
  state.playing = false; $('playBtn').textContent = 'Play';
  state.t = Number(e.target.value) * currentDur();
  seekTo(state.t);
};
window.addEventListener('keydown', (e) => {
  const tg = e.target;
  if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable)) return;
  if (e.code === 'Space') { if (tg?.tagName === 'BUTTON') return; e.preventDefault(); $('playBtn').click(); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); $('stepFwd').click(); }
  else if (e.code === 'ArrowLeft') { e.preventDefault(); $('stepBack').click(); }
  else if (e.key >= '1' && e.key <= '6') applyCamView(CAM_VIEWS[Number(e.key) - 1]);
});

// ------------------------------------------------------------------ resize & main loop
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let last = performance.now(), frameNo = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const realDt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  const dur = currentDur();
  let simDt = 0;
  if (state.playing) {
    simDt = realDt * state.speed;
    let nt = state.t + simDt;
    if (nt >= dur) {
      if (state.loop) { nt %= dur; resetRigs(); }
      else { nt = dur; state.playing = false; $('playBtn').textContent = 'Play'; }
    }
    state.t = nt;
  }
  $('scrub').value = String(state.t / dur);
  $('timeTxt').textContent = `${state.t.toFixed(2)} / ${dur.toFixed(2)} s`;

  const { p, focusX, focusY } = advanceEntities(state.t, simDt);
  const slopeAng = Math.atan(slope()), drawAng = -drawnPitch(slopeAng);
  const gridX = Math.floor(focusX); // snap grid to 1 m steps so feet never look treadmill-locked
  floor.position.set(focusX, drawY(focusY), 0); floor.rotation.z = drawAng;
  grid.position.set(gridX, drawY(groundAt(gridX)) + 0.004, 0); grid.rotation.z = drawAng;

  floor.visible = grid.visible = !cmp.active; cmpUi.road(drawAng);
  const showA = state.cmp === 'both' || state.cmp === 'classic';
  const showB = state.cmp === 'both' || state.cmp === 'frames' || state.cmp === 'overlay';
  entA.group.visible = showA && !cmp.active;
  entB.group.visible = showB || cmp.active;
  if (cmp.active) { for (const o of [ovA, ovB, ghostA]) o.grp.visible = false; deckA.visible = deckB.visible = false; if (frameNo++ % 4 === 0) cmpUi.tell(); }

  const insA = entA.inspect(1), insB = entB.inspect(2);
  if (!cmp.active && insA && insB) {
    const isBail = insA.bailing || insB.bailing || p.state === STATE.BAIL;
    const mA = isBail ? computeMetrics(insA.world, state.stance, state.fakie, insA.world) : computeMetrics(insA.rig, state.stance, state.fakie, insA.world);
    const mB = isBail ? computeMetrics(insB.world, state.stance, state.fakie, insB.world) : computeMetrics(insB.rig, state.stance, state.fakie, insB.world);
    if (isBail) {
      mA.hipY = (insA.world[J.HIPS * 3 + 1] - drawY(groundAt(insA.world[J.HIPS * 3]))) / SKATER_SCALE;
      mB.hipY = (insB.world[J.HIPS * 3 + 1] - drawY(groundAt(insB.world[J.HIPS * 3]))) / SKATER_SCALE;
    }
    const badA = badJointsFromStrain(mA.strain), badB = badJointsFromStrain(mB.strain);
    drawOverlay(ovA, insA.world, badA, false, state.playing);
    drawOverlay(ovB, insB.world, badB, false, state.playing);
    drawOverlay(ghostA, insA.world, badA, true, false);
    ovA.grp.visible = showA; ovA.skelGrp.visible = state.showSkel;
    ovB.grp.visible = showB; ovB.skelGrp.visible = state.showSkel;
    ghostA.grp.visible = state.cmp === 'overlay'; ghostA.skelGrp.visible = state.showSkel;

    deckA.matrix.copy(insA.boardAt); deckA.matrixWorldNeedsUpdate = true; deckA.visible = state.showBoard && showA && !p.move;
    deckB.matrix.copy(insB.boardAt); deckB.matrixWorldNeedsUpdate = true; deckB.visible = state.showBoard && showB && !p.move;

    if (frameNo++ % 4 === 0 || !state.playing) {
      updateMetrics(mA, mB, isBail);
      if (simLab.lab.active && physicsTelEl && simLab.lab.lastTel) {
        const T = simLab.lab.lastTel;
        if (T.mode === 'live') {
          const N = T.wheelLoads, U = T.wheelUtil;
          physicsTelEl.innerHTML = `<h3>4-Wheel Telemetry</h3><table class="kv">
            <tr><td>Speed / LatG</td><td>${T.speedKmh.toFixed(1)} km/h · ${T.latG.toFixed(2)} g</td></tr>
            <tr><td>Slip / Roll</td><td>${T.slipDeg.toFixed(1)}° · ${T.tiltDeg.toFixed(2)}°</td></tr>
            <tr><td>Axle δF / δR</td><td>${T.deltaFDeg.toFixed(2)}° / ${T.deltaRDeg.toFixed(2)}°</td></tr>
            <tr><td>FL / FR load</td><td>${N[0].toFixed(0)} N (${U[0].toFixed(2)}u) / ${N[1].toFixed(0)} N (${U[1].toFixed(2)}u)</td></tr>
            <tr><td>RL / RR load</td><td>${N[2].toFixed(0)} N (${U[2].toFixed(2)}u) / ${N[3].toFixed(0)} N (${U[3].toFixed(2)}u)</td></tr>
            <tr><td>hCom / Lean</td><td>${T.hCom.toFixed(2)} m · ${T.thetaLatDeg.toFixed(1)}°</td></tr>
            <tr><td>Glove / CdA</td><td>${T.gloveLoad.toFixed(0)} N · ${T.cda.toFixed(2)} m²</td></tr>
            <tr><td>Power / Energy</td><td>${T.powerW.toFixed(0)} W · ${(T.energy * 100).toFixed(0)}%</td></tr>
          </table>`;
        } else {
          physicsTelEl.innerHTML = `<h3>Metcalf Rd Telemetry (t=${T.t.toFixed(1)}s)</h3><table class="kv">
            <tr><th>Channel</th><th class="org">Real</th><th class="cyan">Sim2</th></tr>
            <tr><td>Speed km/h</td><td>${T.spdReal.toFixed(1)}</td><td>${T.spdSim.toFixed(1)}</td></tr>
            <tr><td>Lat G</td><td>${T.latGReal.toFixed(2)}</td><td>${T.latGSim.toFixed(2)}</td></tr>
            <tr><td>Lon G</td><td>${T.lonGReal.toFixed(2)}</td><td>${T.lonGSim.toFixed(2)}</td></tr>
            <tr><td>Slip °</td><td>${T.slipReal.toFixed(1)}°</td><td>${T.slipSim.toFixed(1)}°</td></tr>
            <tr><td>World Tilt °</td><td>${T.tiltReal.toFixed(1)}°</td><td>${T.tiltSim.toFixed(1)}°</td></tr>
            <tr><td>LiDAR Bank / Roll</td><td colspan="2">${T.bankDeg.toFixed(1)}° / ${T.deckRoll.toFixed(1)}°</td></tr>
            <tr><td>Glove / CdA</td><td colspan="2">${T.gloveN.toFixed(0)} N · ${T.cda.toFixed(2)} m²</td></tr>
          </table>`;
          simLab.drawCharts(chartCanvas, state.t);
        }
      }
    }
  }

  const free = cmp.active ? cmpUi.free() : null; if (free) camera.setViewOffset(innerWidth, innerHeight, innerWidth / 2 - free.x, innerHeight / 2 - free.y, innerWidth, innerHeight); else camera.clearViewOffset(); // the riders stand in the middle of what no panel covers
  const drawnY = drawY(focusY), far = (free ? free.back : 1) * camDist * Math.max(cmp.active ? 0.7 + cmpUi.wide() * 0.13 : 1, (cmp.active ? 0.7 + cmpUi.wide() * 0.15 : state.cmp === 'both' ? 1.1 : .7) / camera.aspect); // an upright phone stands further back, so that all fit
  camera.position.set(
    focusX + Math.cos(camYaw) * Math.cos(camPitch) * far,
    drawnY + camTy + Math.sin(camPitch) * far,
    Math.sin(camYaw) * Math.cos(camPitch) * far,
  );
  camera.lookAt(focusX, drawnY + camTy, 0);
  renderer.render(scene, camera);

  // Project live floating labels over each skater's head
  if (cmp.active) { $('lblA').style.display = $('lblB').style.display = 'none'; cmpUi.names(cmpUi.places().map(([i]) => { const w = entB.inspect(i + 1)?.world; return w && [i, [w[J.HEAD * 3], w[J.HEAD * 3 + 1] + 0.35, w[J.HEAD * 3 + 2]]]; }).filter(Boolean)); return; }
  cmpUi.names([]);
  $('lblA').style.display = (state.cmp === 'both' || state.cmp === 'classic' || state.cmp === 'overlay') ? '' : 'none';
  $('lblB').style.display = (state.cmp === 'both' || state.cmp === 'frames' || state.cmp === 'overlay') ? '' : 'none';
  if (state.cmp === 'overlay') {
    $('lblA').style.left = 'calc(50% - 110px)'; $('lblA').style.top = '66px';
    $('lblB').style.left = 'calc(50% + 110px)'; $('lblB').style.top = '66px';
  } else {
    projectLabel($('lblA'), insA?.world, 'calc(50% - 170px)');
    projectLabel($('lblB'), insB?.world, 'calc(50% + 170px)');
  }
}

// ------------------------------------------------------------------ boot
(async function boot() {
  try {
    const q = new URL(import.meta.url).search;
    const res = await fetch(`./play/notes.json${q}`);
    if (res.ok) state.notes = await res.json();
  } catch { /* optional */ }
  try { const at = new URL('../old/', import.meta.url), [mod, what] = await Promise.all([import(`${at}game/skater/player2.js`), fetch(`${at}what.json`).then((r) => r.json())]); cmp.before = mod; cmp.beta = what; } catch { /* a page that was not built by playground.mjs has no old side */ }
  compareTab(); if (cmp.active) { lookFrom(); resetRigs(); }
  updateTitle(); renderLeft(); renderRight();
  requestAnimationFrame(tick); // opens on Compare, with its first comparison: what George is to look at now
})().catch((e) => showErr(`Animations playground error: ${e.message}`));
