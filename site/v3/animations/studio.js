/** Death Fog Animations Playground: real rig.js / frames.js / moves.js / walk.js / human.js / ragdoll.js / entities.js side-by-side studio.
    Compares Classic (27 poses, live) vs Key-Frame (84 poses, 21 tracks, beta) with identical physics inputs, live strain(), CoM plumb line, ghost trails,
    reference strips, expected-move gap checklist, and journal notes from play/notes.json. */
import * as THREE from 'three';
import { J, JOINTS, createRig, stepRig } from '../game/render/rig.js';
import { createWalk, stepWalk } from '../game/render/walk.js';
import { strain, waist, LIMIT } from '../game/render/human.js';
import { createEntities, shownSlide } from '../game/render/entities.js';
import { drawnPitch } from '../game/render/models.js';
import { SKATER_SCALE } from '../game/render/scale.js';
import { STATE } from '../game/core/const.js';
import { CLIPS, CLIP_BY_ID, EXPECTED_MOVES, POSE_LIBRARY, REF_STRIPS, TRACK_LIST } from './catalog.js';

const DT = 1 / 60, DEG = 180 / Math.PI, GAP = 2.6;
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
  { id: 'top', name: 'Top', yaw: Math.PI * 0.5, pitch: 1.28, dist: 5.8, ty: 0.4 },
];

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const errBox = $('err');
const showErr = (msg) => { errBox.textContent = msg; errBox.classList.add('show'); };

// ------------------------------------------------------------------ state
const state = {
  cmp: 'both',         // both | overlay | classic | frames
  tab: 'moves',        // moves | clips | poses | journal
  moveFilter: 'all',   // all | missing | partial | beta | live
  clipId: 'ollie',
  selectedMove: null,
  selectedPose: null,
  t: 0,
  playing: true,
  loop: true,
  speed: 1,
  stance: 1,
  fakie: false,
  hold: 'arm',
  grade: 0,            // slope grade -0.18..0.18
  rise: 0,             // bus step rise m
  sandbox: false,
  ovLow: 0, ovSlide: 0, ovSit: 0, ovLean: 0, ovKickF: 0.6, ovBrake: 0, ovWobble: 0,
  showSkel: true,
  showCom: true,
  showFeet: true,
  showTrail: true,
  showBoard: true,
  notes: null,
};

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
  new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: 0x1d2532, roughness: 0.92, metalness: 0.05 }),
);
scene.add(floor);
const grid = new THREE.GridHelper(40, 40, 0x3b4d66, 0x263142);
grid.position.y = 0.004;
scene.add(grid);

// Deck support rectangles + curb prop
const deckGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.95 * SKATER_SCALE, 0.02, 0.28 * SKATER_SCALE));
const mkDeckBox = (col) => { const l = new THREE.LineSegments(deckGeo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.6 })); l.position.y = 0.02; scene.add(l); return l; };
const deckA = mkDeckBox(0xff9d4d), deckB = mkDeckBox(0x5ef2ff);

const groundAt = (x) => -x * state.grade;
const entA = createEntities({ THREE, scene, groundAt, maxSkaters: 4, maxFar: 1, maxVehicles: 1, morePoses: false });
const entB = createEntities({ THREE, scene, groundAt, maxSkaters: 4, maxFar: 1, maxVehicles: 1, morePoses: true });
scene.add(entA.group, entB.group);

// Diagnostic overlays (skeleton, CoM plumb line, foot yaw rays, ghost trails)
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

  const comPos = new Float32Array(6);
  const comGeo = new THREE.BufferGeometry(); comGeo.setAttribute('position', new THREE.BufferAttribute(comPos, 3));
  const comLine = new THREE.Line(comGeo, new THREE.LineBasicMaterial({ color: 0xf5c542, depthTest: false, transparent: true, opacity: 0.9 }));
  comLine.renderOrder = 12;
  const comDot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf5c542, depthTest: false }));
  comDot.renderOrder = 12;

  const footPos = new Float32Array(12);
  const footGeo = new THREE.BufferGeometry(); footGeo.setAttribute('position', new THREE.BufferAttribute(footPos, 3));
  const footLines = new THREE.LineSegments(footGeo, new THREE.LineBasicMaterial({ color: colMain, depthTest: false }));
  footLines.renderOrder = 12;

  const trail = Array.from({ length: 4 }, () => {
    const p = new Float32Array(BONES.length * 6), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: colMain, transparent: true, opacity: 0.16, depthTest: false }));
    l.renderOrder = 5;
    scene.add(l);
    return { p, g, l };
  });

  const grp = new THREE.Group(); grp.add(lines, jMesh, comLine, comDot, footLines);
  scene.add(grp);
  return { grp, bonePos, boneCol, boneGeo, jMesh, comPos, comGeo, comLine, comDot, footPos, footGeo, footLines, trail, trailTick: 0 };
}
const ovA = makeOverlay(0xff9d4d), ovB = makeOverlay(0x5ef2ff);
const ghostA = makeOverlay(0xff9d4d, true);

// Orbit camera
let camYaw = CAM_VIEWS[0].yaw, camPitch = CAM_VIEWS[0].pitch, camDist = CAM_VIEWS[0].dist, camTy = CAM_VIEWS[0].ty;
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw: camYaw, pitch: camPitch }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  camYaw = drag.yaw - (e.clientX - drag.x) * 0.008;
  camPitch = Math.max(-0.08, Math.min(1.48, drag.pitch + (e.clientY - drag.y) * 0.006));
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); camDist = Math.max(1.4, Math.min(14, camDist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });

function applyCamView(v) { camYaw = v.yaw; camPitch = v.pitch; camDist = v.dist; camTy = v.ty; }

// ------------------------------------------------------------------ paired rigs for telemetry + overlays
let rigA = createRig(false), rigB = createRig(true);
let walkA = createWalk(), walkB = createWalk();
let walkDist = 0;

function resetRigs() {
  rigA = createRig(false); rigB = createRig(true);
  walkA = createWalk(); walkB = createWalk();
  walkDist = 0;
  for (const ov of [ovA, ovB, ghostA]) for (const tr of ov.trail) tr.p.fill(0);
}

// ------------------------------------------------------------------ helpers
const D = 180 / Math.PI;
const sub = (j, a, b) => [j[b * 3] - j[a * 3], j[b * 3 + 1] - j[a * 3 + 1], j[b * 3 + 2] - j[a * 3 + 2]];
const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.hypot(...u) * Math.hypot(...v)) || 1)))) * D;
function metrics(j, stance) {
  const fKnee = 180 - ang(sub(j, J.KNEEN, J.HIPN), sub(j, J.KNEEN, J.ANKN));
  const bKnee = 180 - ang(sub(j, J.KNEET, J.HIPT), sub(j, J.KNEET, J.ANKT));
  const lean = ang(sub(j, J.HIPS, J.CHEST), [0, 1, 0]);
  const fFoot = Math.atan2(j[J.TOEN * 3 + 2] - j[J.ANKN * 3 + 2], j[J.TOEN * 3] - j[J.ANKN * 3]) * D * stance;
  const bFoot = Math.atan2(j[J.TOET * 3 + 2] - j[J.ANKT * 3 + 2], j[J.TOET * 3] - j[J.ANKT * 3]) * D * stance;
  return {
    hipY: j[J.HIPS * 3 + 1],
    fKnee, bKnee, lean,
    waist: waist(j),
    fFoot, bFoot,
    strain: strain(j, stance),
  };
}

const cRed = new THREE.Color(0xff424f), cCyan = new THREE.Color(0x5ef2ff), cOrg = new THREE.Color(0xff9d4d), cGold = new THREE.Color(0xf5c542);
const mTmp = new THREE.Matrix4();
function drawOverlay(ov, j, offsetX, offsetZ, offsetY, facing, pitch, badSet, isGhost) {
  const sc = SKATER_SCALE, cf = Math.cos(facing), sf = Math.sin(facing), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const toW = (lx, ly, lz) => {
    const rx = (lx * cf - lz * sf) * sc, rz = (lx * sf + lz * cf) * sc, ry = ly * sc;
    return [offsetX + rx * cp - ry * sp, offsetY + rx * sp + ry * cp, offsetZ + rz];
  };
  for (let i = 0; i < JOINTS; i++) {
    const [x, y, z] = toW(j[i * 3], j[i * 3 + 1], j[i * 3 + 2]);
    mTmp.makeTranslation(x, y, z);
    ov.jMesh.setMatrixAt(i, mTmp);
    const bad = badSet.has(i);
    ov.jMesh.setColorAt(i, bad ? cRed : isGhost ? cOrg : (i === J.HIPS || i === J.CHEST || i === J.HEAD ? cGold : (i % 2 === 1 ? cCyan : cOrg)));
  }
  ov.jMesh.instanceMatrix.needsUpdate = true;
  if (ov.jMesh.instanceColor) ov.jMesh.instanceColor.needsUpdate = true;

  for (let i = 0; i < BONES.length; i++) {
    const [a, b, tag] = BONES[i], o = i * 6;
    const pa = toW(j[a * 3], j[a * 3 + 1], j[a * 3 + 2]), pb = toW(j[b * 3], j[b * 3 + 1], j[b * 3 + 2]);
    ov.bonePos[o] = pa[0]; ov.bonePos[o + 1] = pa[1]; ov.bonePos[o + 2] = pa[2];
    ov.bonePos[o + 3] = pb[0]; ov.bonePos[o + 4] = pb[1]; ov.bonePos[o + 5] = pb[2];
    const c = (badSet.has(a) || badSet.has(b)) ? cRed : isGhost ? cOrg : tag === 'n' ? cCyan : tag === 't' ? cOrg : cGold;
    ov.boneCol[o] = c.r; ov.boneCol[o + 1] = c.g; ov.boneCol[o + 2] = c.b;
    ov.boneCol[o + 3] = c.r; ov.boneCol[o + 4] = c.g; ov.boneCol[o + 5] = c.b;
  }
  ov.boneGeo.attributes.position.needsUpdate = true;
  ov.boneGeo.attributes.color.needsUpdate = true;

  // CoM plumb line (pelvis/torso midpoint weighted 60/40)
  const [cx, cy, cz] = toW(
    j[J.HIPS * 3] * 0.6 + j[J.CHEST * 3] * 0.4,
    j[J.HIPS * 3 + 1] * 0.6 + j[J.CHEST * 3 + 1] * 0.4,
    j[J.HIPS * 3 + 2] * 0.6 + j[J.CHEST * 3 + 2] * 0.4,
  );
  ov.comPos[0] = cx; ov.comPos[1] = cy; ov.comPos[2] = cz;
  ov.comPos[3] = cx; ov.comPos[4] = offsetY + 0.02; ov.comPos[5] = cz;
  ov.comGeo.attributes.position.needsUpdate = true;
  ov.comDot.position.set(cx, offsetY + 0.025, cz);

  // Foot angle rays
  for (let s = 0; s < 2; s++) {
    const a = s ? J.ANKT : J.ANKN, toe = s ? J.TOET : J.TOEN, o = s * 6;
    const pa = toW(j[a * 3], 0.03, j[a * 3 + 2]), pt = toW(j[toe * 3], 0.03, j[toe * 3 + 2]);
    const dx = pt[0] - pa[0], dz = pt[2] - pa[2], l = Math.hypot(dx, dz) || 1;
    ov.footPos[o] = pa[0]; ov.footPos[o + 1] = pa[1]; ov.footPos[o + 2] = pa[2];
    ov.footPos[o + 3] = pa[0] + (dx / l) * 0.55; ov.footPos[o + 4] = pa[1]; ov.footPos[o + 5] = pa[2] + (dz / l) * 0.55;
  }
  ov.footGeo.attributes.position.needsUpdate = true;

  // Onion-skin trail (shift every 4 ticks while playing)
  ov.trailTick++;
  if (state.playing && ov.trailTick % 5 === 0) {
    for (let k = ov.trail.length - 1; k > 0; k--) {
      ov.trail[k].p.set(ov.trail[k - 1].p);
      ov.trail[k].g.attributes.position.needsUpdate = true;
    }
    ov.trail[0].p.set(ov.bonePos);
    ov.trail[0].g.attributes.position.needsUpdate = true;
  }
  for (const tr of ov.trail) tr.l.visible = state.showTrail && !isGhost;
  ov.comLine.visible = ov.comDot.visible = state.showCom && !isGhost;
  ov.footLines.visible = state.showFeet && !isGhost;
  ov.grp.visible = isGhost ? state.cmp === 'overlay' : state.showSkel;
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

// ------------------------------------------------------------------ sample current clip or sandbox
function currentSample(t) {
  if (state.sandbox) {
    const slide = state.ovSlide, isSlide = Math.abs(slide) > 0.08;
    const p = {
      id: 1, x: 0, y: 0, z: 0, h: 0, yaw: slide, vx: 11, vz: 0, speed: 11, air: 0,
      lean: state.ovLean, pitch: state.grade, state: isSlide ? STATE.SLIDE : STATE.RIDE,
      trick: 0, flip: 0, grab: 0, kick: state.ovKickF > 0 && state.ovLow < -0.5 ? (t * 0.7) % 1 : 0,
      kickF: state.ovKickF, tuck: Math.max(0, (state.ovLow - 0.6) / 0.35), crouch: 0,
      slide, slideV: 0, sh: 0, shV: 0, brace: 1, low: state.ovLow, stance: state.stance, fakie: state.fakie,
      sit: isSlide ? state.ovSit : undefined, style: isSlide ? Math.round(state.ovSit) : undefined,
      holdT: 90, airbrake: state.ovBrake, wobble: state.ovWobble,
    };
    return { p, name: isSlide ? 'slide' : p.tuck > 0.5 ? 'tuck' : 'ride' };
  }
  const clip = CLIP_BY_ID[state.clipId] || CLIPS[0];
  return clip.sample(t, { stance: state.stance, fakie: state.fakie, pitch: state.grade, rise: state.rise });
}

// ------------------------------------------------------------------ UI rendering
function renderLeft() {
  const b = $('lbody'); b.innerHTML = '';
  if (state.tab === 'moves') {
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
      const item = el('button', { className: `item ${m.status === 'missing' ? 'missing' : ''} ${state.selectedMove?.id === m.id || (m.clipId && m.clipId === state.clipId && !state.selectedMove) ? 'on' : ''}` },
        el('span', { className: 'nm', textContent: m.name }),
        el('span', { className: `pill ${m.status}`, textContent: m.status }),
      );
      item.onclick = () => {
        state.selectedMove = m; state.selectedPose = null; state.sandbox = false;
        if (m.clipId && CLIP_BY_ID[m.clipId]) { state.clipId = m.clipId; state.t = 0; resetRigs(); }
        updateTitle(); renderLeft(); renderRight();
      };
      b.append(item);
    }
  } else if (state.tab === 'clips') {
    let lastG = '';
    for (const c of CLIPS) {
      if (c.group !== lastG) { lastG = c.group; b.append(el('div', { className: 'grp', textContent: c.group })); }
      const item = el('button', { className: `item ${state.clipId === c.id && !state.sandbox && !state.selectedPose ? 'on' : ''}` },
        el('span', { className: 'nm', textContent: c.label }),
        c.track ? el('span', { className: 'pill beta', textContent: c.track }) : el('span', { className: 'pill poses', textContent: `${c.duration}s` }),
      );
      item.onclick = () => {
        state.clipId = c.id; state.selectedMove = null; state.selectedPose = null; state.sandbox = false; state.t = 0;
        resetRigs(); updateTitle(); renderLeft(); renderRight();
      };
      b.append(item);
    }
  } else if (state.tab === 'poses') {
    b.append(el('div', { className: 'card' }, el('p', { style: 'margin:0;color:var(--soft);font-size:12px', textContent: `All ${POSE_LIBRARY.length} riding keyframes (27 POSES in rig.js + 57 FRAMES in frames.js). Click any pose to inspect its raw authored vectors.` })));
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
  } else {
    const j = state.notes?.animation;
    if (!j) {
      b.append(el('div', { className: 'card' }, el('p', { textContent: 'Journal notes not loaded (run node tools/play/journal.mjs).' })));
    } else {
      for (const [id, entry] of Object.entries(j)) {
        const c = el('div', { className: `jcard ${id === 'classic' ? 'classic' : ''}` },
          el('h4', { textContent: `${entry.name} ` }, el('span', { className: `pill ${entry.status === 'keep' ? 'live' : 'beta'}`, textContent: entry.status })),
          el('p', {}, el('b', { textContent: 'Where: ' }), entry.where),
          el('p', {}, el('b', { textContent: 'How: ' }), entry.how),
          el('p', {}, el('b', { textContent: 'Good: ' }), entry.good),
          el('p', {}, el('b', { textContent: 'Bad: ' }), entry.bad),
          el('p', {}, el('b', { textContent: 'Score: ' }), entry.score),
          el('p', {}, el('b', { textContent: 'Looks: ' }), entry.looks),
          el('p', {}, el('b', { textContent: 'Decision: ' }), entry.decision),
        );
        b.append(c);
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
function renderRight() {
  const b = $('rbody'); b.innerHTML = '';

  // Active move / pose note
  const clip = CLIP_BY_ID[state.clipId];
  const noteCard = el('div', { className: 'card' });
  if (state.selectedPose) {
    const p = state.selectedPose, d = p.data;
    noteCard.append(
      el('h3', {}, el('span', { textContent: `Pose: ${p.name}` }), el('span', { className: `pill ${p.source === 'POSES' ? 'poses' : 'frames'}`, textContent: p.source })),
      el('table', { className: 'kv' },
        ...[['hip', d.hip], ['chest', d.chest], ['turn°', d.turn], ['foot L', d.l], ['foot T', d.t], ['hand L', d.hl], ['hand T', d.ht]].map(([k, v]) =>
          el('tr', {}, el('td', { textContent: k }), el('td', { textContent: v.map((n) => n.toFixed(2)).join(', ') }))),
      ),
      el('button', { className: 'btn', style: 'margin-top:8px;width:100%', textContent: 'Close pose card', onclick: () => { state.selectedPose = null; renderRight(); } }),
    );
  } else if (state.selectedMove) {
    const m = state.selectedMove;
    noteCard.append(
      el('h3', {}, el('span', { textContent: m.name }), el('span', { className: `pill ${m.status}`, textContent: m.status })),
      el('p', { style: 'margin:0;color:var(--soft);font-size:12px', textContent: m.notes }),
    );
  } else if (clip) {
    noteCard.append(
      el('h3', {}, el('span', { textContent: clip.label }), clip.track ? el('span', { className: 'pill beta', textContent: clip.track }) : ''),
      el('p', { style: 'margin:0;color:var(--soft);font-size:12px', textContent: clip.notes }),
    );
  }
  b.append(noteCard);

  // Live metrics & strain table (updated every frame)
  metricsEl = el('div', { className: 'card' });
  b.append(metricsEl);

  // Camera views
  const camCard = el('div', { className: 'card' }, el('h3', { textContent: 'Camera' }));
  const camRow = el('div', { id: 'camrow' });
  CAM_VIEWS.forEach((v, i) => {
    const btn = el('button', { className: 'btn', textContent: v.name, title: `Key ${i + 1}` });
    btn.onclick = () => applyCamView(v);
    camRow.append(btn);
  });
  camCard.append(camRow);
  b.append(camCard);

  // Overlays & rig options
  const optCard = el('div', { className: 'card' }, el('h3', { textContent: 'Overlays & Stance' }));
  const stRow = el('div', { className: 'row' },
    el('label', { textContent: 'Stance' }),
    el('div', { className: 'seg' },
      el('button', { textContent: 'Goofy', className: state.stance === 1 ? 'on' : '', onclick: () => { state.stance = 1; resetRigs(); renderRight(); } }),
      el('button', { textContent: 'Regular', className: state.stance === -1 ? 'on' : '', onclick: () => { state.stance = -1; resetRigs(); renderRight(); } }),
    ),
  );
  const fkRow = el('div', { className: 'row' },
    el('label', { textContent: 'Direction' }),
    el('div', { className: 'seg' },
      el('button', { textContent: 'Normal', className: !state.fakie ? 'on' : '', onclick: () => { state.fakie = false; renderRight(); } }),
      el('button', { textContent: 'Switch', className: state.fakie ? 'on' : '', onclick: () => { state.fakie = true; renderRight(); } }),
    ),
  );
  const checks = el('div', { className: 'checks' });
  for (const [k, lbl] of [['showSkel', 'Skeleton'], ['showCom', 'CoM & balance'], ['showFeet', 'Foot angles'], ['showTrail', 'Ghost trail'], ['sandbox', 'Manual sliders']]) {
    const cb = el('input', { type: 'checkbox', checked: !!state[k] });
    cb.onchange = () => { state[k] = cb.checked; if (k === 'sandbox') { updateTitle(); renderRight(); } };
    checks.append(el('label', {}, cb, lbl));
  }
  const addSlider = (parent, label, key, min, max, step, fmt = (v) => v.toFixed(2)) => {
    const val = el('span', { className: 'val', textContent: fmt(state[key]) });
    const inp = el('input', { type: 'range', min, max, step, value: state[key] });
    inp.oninput = () => { state[key] = Number(inp.value); val.textContent = fmt(state[key]); };
    parent.append(el('div', { className: 'row' }, el('label', { textContent: label }), inp, val));
  };
  optCard.append(stRow, fkRow, checks);
  addSlider(optCard, 'Slope %', 'grade', -0.18, 0.18, 0.01, (v) => `${(v * 100).toFixed(0)}%`);
  if (clip?.move) {
    addSlider(optCard, 'Bus step', 'rise', 0, 0.35, 0.01, (v) => `${v.toFixed(2)}m`);
  }
  if (state.sandbox) {
    addSlider(optCard, 'low', 'ovLow', -0.6, 0.95, 0.01);
    addSlider(optCard, 'slide', 'ovSlide', -1.5, 1.5, 0.02, (v) => `${(v * DEG).toFixed(0)}°`);
    addSlider(optCard, 'sit', 'ovSit', 0, 2, 0.02);
    addSlider(optCard, 'lean', 'ovLean', -0.8, 0.8, 0.02);
    addSlider(optCard, 'airbrake', 'ovBrake', 0, 1, 0.02);
    addSlider(optCard, 'wobble', 'ovWobble', 0, 1, 0.02);
  }
  b.append(optCard);

  // Reference strip (if available for current move/clip)
  const refKey = state.selectedMove?.ref || clip?.ref;
  if (refKey && REF_STRIPS[refKey]) {
    const ref = REF_STRIPS[refKey];
    const rc = el('div', { className: 'card refbox' },
      el('h3', { textContent: `Reference · ${ref.shot}` }),
      el('p', { className: 'note', textContent: ref.title }),
    );
    const img = el('img', { src: `../../docs/game/img/ref/${ref.file}`, alt: ref.title });
    img.onerror = () => { img.replaceWith(el('p', { className: 'note', textContent: `Image at docs/game/img/ref/${ref.file} (serve repo root to view strips inline).` })); };
    rc.append(img, el('p', { className: 'note', textContent: ref.compare }));
    b.append(rc);
  }
}

function updateMetrics(mA, mB) {
  if (!metricsEl) return;
  const f = (n) => n.toFixed(1);
  const strList = (st) => {
    const e = Object.entries(st);
    return e.length ? e.map(([k, v]) => `${k} +${v}°`).join(', ') : 'OK';
  };
  const sA = strList(mA.strain), sB = strList(mB.strain);
  metricsEl.innerHTML = `<h3><span>Live metrics &amp; strain()</span></h3>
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
  $('nowTitle').textContent = state.sandbox ? 'Manual sandbox sliders' : (CLIP_BY_ID[state.clipId]?.label || 'Playground');
}

// ------------------------------------------------------------------ wire buttons
document.querySelectorAll('#cmpMode button').forEach((btn) => btn.onclick = () => {
  state.cmp = btn.dataset.m;
  document.querySelectorAll('#cmpMode button').forEach((b) => b.classList.toggle('on', b === btn));
  for (const ov of [ovA, ovB, ghostA]) for (const tr of ov.trail) { tr.p.fill(0); tr.g.attributes.position.needsUpdate = true; }
  updateLabels();
});
document.querySelectorAll('#ltabs button').forEach((btn) => btn.onclick = () => {
  state.tab = btn.dataset.t;
  document.querySelectorAll('#ltabs button').forEach((b) => b.classList.toggle('on', b === btn));
  renderLeft();
});
document.querySelectorAll('#spdSeg button').forEach((btn) => btn.onclick = () => {
  state.speed = Number(btn.dataset.s);
  document.querySelectorAll('#spdSeg button').forEach((b) => b.classList.toggle('on', b === btn));
});
$('playBtn').onclick = () => { state.playing = !state.playing; $('playBtn').textContent = state.playing ? 'Pause' : 'Play'; };
$('loopBtn').onclick = () => { state.loop = !state.loop; $('loopBtn').classList.toggle('on', state.loop); };
$('stepBack').onclick = () => { state.playing = false; $('playBtn').textContent = 'Play'; stepClock(-DT); };
$('stepFwd').onclick = () => { state.playing = false; $('playBtn').textContent = 'Play'; stepClock(DT); };
$('togL').onclick = () => $('left').classList.toggle('hide');
$('togR').onclick = () => $('right').classList.toggle('hide');
$('scrub').oninput = (e) => {
  const dur = currentDur();
  state.t = Number(e.target.value) * dur;
  if (CLIP_BY_ID[state.clipId]?.bail) resetRigs();
};
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') { e.preventDefault(); $('playBtn').click(); }
  else if (e.code === 'ArrowRight') $('stepFwd').click();
  else if (e.code === 'ArrowLeft') $('stepBack').click();
  else if (e.key >= '1' && e.key <= '5') applyCamView(CAM_VIEWS[Number(e.key) - 1]);
});

const currentDur = () => state.sandbox ? 6 : (CLIP_BY_ID[state.clipId]?.duration || 3);
function stepClock(d) {
  const dur = currentDur();
  let nt = state.t + d;
  if (nt >= dur) { if (state.loop) { nt %= dur; if (CLIP_BY_ID[state.clipId]?.bail) resetRigs(); } else { nt = dur; state.playing = false; $('playBtn').textContent = 'Play'; } }
  if (nt < 0) nt = state.loop ? (nt % dur + dur) % dur : 0;
  state.t = nt;
}

function updateLabels() {
  $('lblA').style.display = (state.cmp === 'both' || state.cmp === 'classic' || state.cmp === 'overlay') ? '' : 'none';
  $('lblB').style.display = (state.cmp === 'both' || state.cmp === 'frames' || state.cmp === 'overlay') ? '' : 'none';
  if (state.cmp === 'both') { $('lblA').style.left = 'calc(50% - 170px)'; $('lblB').style.left = 'calc(50% + 170px)'; }
  else if (state.cmp === 'overlay') { $('lblA').style.left = 'calc(50% - 110px)'; $('lblB').style.left = 'calc(50% + 110px)'; }
  else { $('lblA').style.left = '50%'; $('lblB').style.left = '50%'; }
}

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
  if (state.playing) stepClock(realDt * state.speed);
  const dur = currentDur();
  $('scrub').value = String(state.t / dur);
  $('timeTxt').textContent = `${state.t.toFixed(2)} / ${dur.toFixed(2)} s`;

  const smp = currentSample(state.t), p = smp.p;
  const offZ = state.cmp === 'both' ? GAP * 0.5 : 0;
  const simDt = state.playing ? Math.max(DT * 0.1, realDt * state.speed) : 0;
  if (smp.walkSpeed) walkDist += smp.walkSpeed * simDt;
  const focusX = p.move ? walkDist : 0, focusY = groundAt(focusX);
  const yA = focusY, yB = focusY;
  floor.position.set(focusX, focusY, 0); grid.position.set(focusX, focusY + 0.004, 0);
  const pitch = drawnPitch(p.pitch || 0);
  floor.rotation.z = Math.atan(state.grade); grid.rotation.z = Math.atan(state.grade);

  const pLocalA = { ...p, x: focusX, z: -offZ, y: yA, id: 1, deck: 0xffe0b8, color: 0xff8232 };
  const pLocalB = { ...p, x: focusX, z: offZ, y: yB, id: 2, deck: 0xdff8ff, color: 0x35c7b8 };
  const facing = (p.yaw ?? p.h) + shownSlide(p.slide || 0) - (p.slide || 0);

  if (p.move) {
    stepWalk(walkA, pLocalA, simDt, { road: () => yA, scale: SKATER_SCALE, stance: state.stance, fresh: false, start: () => [0, 0, 0, 0] });
    stepWalk(walkB, pLocalB, simDt, { road: () => yB, scale: SKATER_SCALE, stance: state.stance, fresh: false, start: () => [0, 0, 0, 0] });
    rigA.walk = walkA; rigB.walk = walkB;
  } else {
    rigA.walk = null; rigB.walk = null;
  }
  stepRig(rigA, pLocalA, smp.name, simDt, shownSlide(p.slide || 0));
  stepRig(rigB, pLocalB, smp.name, simDt, shownSlide(p.slide || 0));

  // Draw real game meshes via createEntities
  entA.begin(); entB.begin();
  const showA = state.cmp === 'both' || state.cmp === 'classic';
  const showB = state.cmp === 'both' || state.cmp === 'frames' || state.cmp === 'overlay';
  if (showA) entA.skater(pLocalA);
  if (showB) entB.skater(pLocalB);
  entA.end(simDt); entB.end(simDt);

  const mA = metrics(rigA.j, state.stance), mB = metrics(rigB.j, state.stance);
  const badA = badJointsFromStrain(mA.strain), badB = badJointsFromStrain(mB.strain);
  const airY = (p.air || 0) * SKATER_SCALE;
  drawOverlay(ovA, rigA.j, focusX, -offZ, yA + airY, facing, pitch, badA, false);
  drawOverlay(ovB, rigB.j, focusX, offZ, yB + airY, facing, pitch, badB, false);
  drawOverlay(ghostA, rigA.j, focusX, offZ, yB + airY, facing, pitch, badA, true);
  ovA.grp.visible = state.showSkel && showA;
  ovB.grp.visible = state.showSkel && showB;
  deckA.position.set(focusX, yA + 0.02, -offZ); deckA.rotation.set(0, -facing, pitch, 'YZX'); deckA.visible = showA && !p.move;
  deckB.position.set(focusX, yB + 0.02, offZ); deckB.rotation.set(0, -facing, pitch, 'YZX'); deckB.visible = showB && !p.move;

  if (frameNo++ % 4 === 0) updateMetrics(mA, mB);

  // Orbit camera tracks focusX
  camera.position.set(
    focusX + Math.cos(camYaw) * Math.cos(camPitch) * camDist,
    focusY + camTy + Math.sin(camPitch) * camDist,
    Math.sin(camYaw) * Math.cos(camPitch) * camDist,
  );
  camera.lookAt(focusX, focusY + camTy, 0);
  renderer.render(scene, camera);
}

// ------------------------------------------------------------------ boot
(async function boot() {
  try {
    const res = await fetch('./play/notes.json');
    if (res.ok) state.notes = await res.json();
  } catch { /* optional */ }
  updateLabels(); updateTitle(); renderLeft(); renderRight();
  requestAnimationFrame(tick);
})().catch((e) => showErr(`Animations playground error: ${e.message}`));
