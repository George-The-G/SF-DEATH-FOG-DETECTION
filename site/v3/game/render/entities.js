/** Instanced people and vehicles. Immediate mode, once per frame:
      ents.begin(); ents.skater(p); ents.vehicle(p); ... ents.end(dt);
    skater(p): a body.s. y = ground height (true metres), h = direction of travel, yaw = which way the board and rider point.
      Optional fields from the sim: trick + flip (progress 0..1), grab, kick (push stroke 0..1), tuck, crouch, bal, wobble, gesture,
      and for drifting bodies (skaters and vehicles): slide (drift angle, rad), chargeLvl 1..3 (spark colour), burst (> 0: boost firing).
      Optional from the caller: id, color, deck (board colour), aim (heading the blocking gesture faces). Without the sim's fields, push and tuck are guessed.
    vehicle(p): {x,y,z,h,speed,braking,kind,held,id} plus optional yaw, pitch, air.
    Poses blend between frames, keyed by p.id (or call order). Draw calls do not grow with the number of entities. */
import { buildVehicleKit, CAR_COLORS, ENTITY_SCALE, SKATER_SCALE, KIND, drawY, drawnPitch } from './models.js';
import { STATE } from '../core/const.js';

export const HOODIES = [0xff7a2f, 0x35c7b8, 0xe0527a, 0x8d6cf0, 0xf2c531, 0x55b347, 0x4a8fe8, 0xd8453a];
const PANTS = [0x2f5fb8, 0x3a3f4b, 0x6b5a45, 0x24303f];
const WHITE = 0xf0f2f5, BUS_SILVER = 0xc9ced6, VAN_COLORS = [0xd9dde2, 0x2c4a7a, 0x9a3b2a];

/* pose vector slots */
const HIP = 0, CHEST = 3, YAW = 6, FOOTF = 7, FOOTB = 10, HANDF = 13, HANDB = 16, BPITCH = 19, BYAW = 20, BROLL = 21,
  BX = 22, BY = 23, BZ = 24, TURN = 25, N = 26;

/* turns of the board over one flip trick (roll, yaw, pitch), indexed by s.trick */
export const FLIPS = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0.5, 0], [1, 1, 0], [0, 0, 1]];
export const SPARKS = [0x4fc3ff, 0xffa62b, 0xd66bff]; // drift charge levels 1, 2, 3
const SKID_HOT = [0x1d5f8a, 0x9a5a10, 0x6e2c8c]; // the marks glow in the charge colour, so a charging drift reads on a dark road
/** The drift angle as drawn: the true one is widened so a small drift still reads from behind (25 degrees shows as about 45).
    Drawing only; the sim's angle is untouched. */
export function shownSlide(slide = 0, gain = 0.8) {
  return slide + gain * 0.568 * Math.sin(2 * slide); // nothing added at broadside, so a board swinging round has no jump in it
}
const gestureOf = (p) => (p.gesture === 2 || p.gesture === 'finger' ? 'finger' : p.gesture ? 'palm' : null);

const set3 = (q, i, x, y, z) => { q[i] = x; q[i + 1] = y; q[i + 2] = z; };

/** Which named pose a skater state shows. 'push' and 'tuck' are inferred when the caller does not say. */
export function poseName(p, prevSpeed) {
  switch (p.state) {
    case STATE.AIR: return 'air';
    case STATE.SLIDE: return 'slide';
    case STATE.MANUAL: return 'manual';
    case STATE.BAIL: return 'bail';
    case STATE.BLOCKING: return 'block';
    case STATE.STOPPED: return gestureOf(p) ? 'block' : 'stopped';
    default:
      if (Math.abs(p.slide || 0) > 0.7) return 'slide';
      if (p.pose) return p.pose;
      if (p.kick != null) return p.kick > 0 ? 'push' : p.tuck > 0.5 ? 'tuck' : 'ride';
      if (p.speed > 11) return 'tuck';
      if (p.speed < 6 && prevSpeed != null && p.speed > prevSpeed + 0.003) return 'push';
      return 'ride';
  }
}

/** The powerslide, deeper as the drift angle grows: hips down and back, body hung away from the direction of travel,
    the uphill hand brushing the road and the other arm reaching down the hill. low 0 is the stand-up slide: tall, leaning
    back on the wheels, both arms out. */
export function slidePose(q, slide, low = 1) {
  const tall = 1 - low, a = Math.min(1, 0.2 + Math.abs(slide) / 1.4), yaw = 1.25 - 0.45 * a;
  const lx = -Math.cos(slide), lz = Math.sin(slide);        // uphill (against travel), in the board's frame
  const ux = Math.sin(yaw), uz = -Math.cos(yaw), fx = Math.cos(yaw), fz = Math.sin(yaw); // shoulders and chest of the stance
  q[YAW] = yaw;
  set3(q, HIP, lx * (0.14 + 0.1 * tall) * a, 0.72 - 0.32 * a + tall * (0.06 + 0.2 * a), lz * (0.14 + 0.1 * tall) * a);
  set3(q, CHEST, lx * (0.36 - 0.12 * tall) * a, 0.44 - 0.16 * a + 0.12 * a * tall, lz * (0.36 - 0.12 * tall) * a + 0.05);
  set3(q, FOOTF, 0.31, 0.19, 0); set3(q, FOOTB, -0.31, 0.19, 0);
  // hand targets are given in the board's frame, then turned into (along shoulders, up, forward) from the chest
  const hand = (slot, x, y, z) => { const dx = x - q[CHEST] - q[HIP], dz = z - q[CHEST + 2] - q[HIP + 2]; set3(q, slot, dx * ux + dz * uz, y - q[CHEST + 1] - q[HIP + 1], dx * fx + dz * fz); };
  const trailing = lx * ux + lz * uz >= 0 ? HANDF : HANDB, leading = trailing === HANDF ? HANDB : HANDF; // which hand is on the uphill side
  hand(trailing, lx * (0.5 + 0.12 * a + 0.1 * tall), 0.8 - 0.66 * a + tall * (0.3 + 0.5 * a), lz * (0.5 + 0.12 * a + 0.1 * tall) + 0.2);
  hand(leading, -lx * 0.55, 1.05 - 0.1 * a, -lz * 0.55 + 0.2);
  return q;
}

/** 0 standing up .. 1 hand on the road: a drift held for a while sinks low, a check or a thrown slide stays tall. */
export const lowness = (p) => (p.holdT == null ? 1 : p.thrown > 4.5 || p.peak > 1.05 || p.turned ? 0 : Math.max(0, Math.min(1, (p.holdT - 20) / 45)));

/** Fill q with the target pose. Coordinates are model metres: +X travel, +Y up, +Z right. */
export function poseTarget(q, name, p, phase) {
  q.fill(0);
  set3(q, HIP, 0, 0.86, 0); set3(q, CHEST, 0, 0.48, 0.07); q[YAW] = 1.25;
  set3(q, FOOTF, 0.25, 0.19, 0); set3(q, FOOTB, -0.24, 0.19, 0);
  set3(q, HANDF, 0.3, -0.34, 0.1); set3(q, HANDB, -0.3, -0.34, 0.1);
  q[BY] = 0.1;
  if (name === 'push') {
    const t = p.kick != null ? Math.min(0.999, p.kick) : phase - Math.floor(phase), planted = t < 0.6, k = planted ? t / 0.6 : 1 - (t - 0.6) / 0.4; // 0 = foot ahead, 1 = foot behind
    if (p.foot < 0) { // with the front foot, on the other side of the board
      q[YAW] = -0.25; set3(q, HIP, -0.06, 0.83, -0.03); set3(q, CHEST, 0.14, 0.46, 0); set3(q, FOOTB, -0.1, 0.19, 0.02); set3(q, FOOTF, 0.25 - 0.7 * k, planted ? 0.07 : 0.24, -0.22);
      set3(q, HANDF, 0.25 - 0.5 * k, -0.42, -0.05); set3(q, HANDB, -0.25 + 0.5 * k, -0.42, 0.05); return q;
    }
    q[YAW] = 0.3; set3(q, HIP, 0.08, 0.83, 0.03); set3(q, CHEST, 0.12, 0.46, 0);
    set3(q, FOOTF, 0.14, 0.19, -0.02); set3(q, FOOTB, 0.2 - 0.7 * k, planted ? 0.07 : 0.24, 0.22);
    set3(q, HANDF, -0.25 + 0.5 * k, -0.42, -0.05); set3(q, HANDB, 0.25 - 0.5 * k, -0.42, 0.05);
  } else if (name === 'tuck') {
    q[YAW] = 0.7; set3(q, HIP, -0.12, 0.47, -0.08); set3(q, CHEST, 0.42, 0.13, 0.12); // thighs folded, back flat, hands behind: a different outline from riding, also seen from behind
    set3(q, HANDF, -0.42, -0.06, -0.12); set3(q, HANDB, -0.5, -0.02, 0.02);
  } else if (name === 'air') {
    set3(q, HIP, 0, 0.72, -0.06); set3(q, CHEST, 0.05, 0.45, 0.17);
    set3(q, FOOTF, 0.25, 0.24, 0); set3(q, FOOTB, -0.24, 0.24, 0);
    set3(q, HANDF, 0.5, 0.04, 0.1); set3(q, HANDB, -0.5, 0.02, 0.1); q[BY] = 0.15;
    if (p.grab === 11) set3(q, HANDB, 0.42, -0.9, -0.2);       // melon: back hand, heel edge, front
    else if (p.grab === 12) set3(q, HANDF, 0.36, -0.92, 0.02);  // nose
    else if (p.grab === 13) set3(q, HANDB, -0.36, -0.92, 0.02); // tail
    else if (p.grab) set3(q, HANDF, 0.02, -0.92, 0.12);        // indy
  } else if (name === 'slide') {
    if (p.yaw == null) { // no sim fields: a fixed powerslide
      q[TURN] = -1.35; set3(q, HIP, 0, 0.6, -0.08); set3(q, CHEST, 0, 0.4, 0.26);
      set3(q, FOOTF, 0.3, 0.19, 0); set3(q, FOOTB, -0.3, 0.19, 0);
      set3(q, HANDF, 0.4, -0.2, 0.2); set3(q, HANDB, -0.15, -0.55, 0.3);
    } else { const ang = p.slide == null ? -1.1 : p.fakie ? p.slide + Math.PI : p.slide; slidePose(q, p.slide == null ? ang : ang + shownSlide(p.slide) - p.slide, lowness(p)); }
  } else if (name === 'manual') {
    q[BPITCH] = 0.28; q[BY] = 0.18; set3(q, HIP, -0.14, 0.86, 0);
    set3(q, FOOTF, 0.24, 0.34, 0); set3(q, FOOTB, -0.24, 0.2, 0);
    set3(q, HANDF, 0.52, -0.08, 0.1); set3(q, HANDB, -0.52, -0.08, 0.1);
  } else if (name === 'bail') {
    q[YAW] = 0.2; set3(q, HIP, 0, 0.18, 0); set3(q, CHEST, 0.52, 0.06, 0.08);
    set3(q, FOOTF, -0.75, 0.09, -0.28); set3(q, FOOTB, -0.6, 0.09, 0.34);
    set3(q, HANDF, 0.42, -0.1, -0.3); set3(q, HANDB, 0.2, -0.1, 0.45);
    q[BX] = 1.35; q[BZ] = 0.7; q[BYAW] = 1.0;
  } else if (name === 'stopped') {
    q[YAW] = 0.6; set3(q, HIP, 0, 0.92, 0.04); set3(q, CHEST, 0, 0.5, 0.02);
    set3(q, FOOTF, 0.18, 0.19, 0); set3(q, FOOTB, -0.1, 0.07, 0.24);
    set3(q, HANDF, 0.12, -0.55, -0.12); set3(q, HANDB, -0.12, -0.55, 0.12);
  } else if (name === 'block') {
    q[YAW] = 0; set3(q, HIP, 0, 0.93, 0.02); set3(q, CHEST, 0.02, 0.5, 0);
    set3(q, FOOTF, 0.18, 0.19, -0.02); set3(q, FOOTB, -0.08, 0.07, 0.24);
    set3(q, HANDF, 0.5, gestureOf(p) === 'finger' ? 0.16 : 0.04, -0.14); set3(q, HANDB, 0.02, -0.55, 0.22);
    const facing = p.yaw ?? p.h;
    if (p.aim != null) q[TURN] = Math.atan2(Math.sin(p.aim - facing), Math.cos(p.aim - facing));
  }
  if (name === 'manual' && p.bal) q[BPITCH] -= p.bal * 0.12;
  if (name === 'ride' && p.low > 0) { q[HIP + 1] -= 0.2 * p.low; q[CHEST] += 0.12 * p.low; q[CHEST + 1] -= 0.08 * p.low; }
  if (p.crouch && (name === 'ride' || name === 'tuck')) { q[HIP + 1] -= 0.2 * p.crouch; q[CHEST] += 0.08 * p.crouch; }
  const turns = p.trick ? FLIPS[p.trick] : null;
  if (turns) {
    const k = 2 * Math.PI * (p.flip || 0);
    q[BROLL] = turns[0] * k; q[BYAW] += turns[1] * k; q[BPITCH] += turns[2] * k;
  }
  return q;
}

/* soft round texture for shadows and headlight pools, built without a canvas */
function dotTexture(THREE) {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x - (n - 1) / 2, y - (n - 1) / 2) / (n / 2), a = Math.max(0, 1 - r * r);
    data.set([255, 255, 255, Math.round(255 * a)], (y * n + x) * 4);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.needsUpdate = true; t.magFilter = t.minFilter = THREE.LinearFilter;
  return t;
}

export function createEntities({ THREE, scene, groundAt = null, maxSkaters = 96, maxVehicles = 400 }) {
  const group = new THREE.Group(); group.name = 'entities'; scene.add(group);
  const meshes = [], owned = [], tmpC = new THREE.Color();
  const lit = (opts = {}) => { // Lambert that keeps some of its own colour at night
    const m = new THREE.MeshLambertMaterial(opts);
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * 0.32;'); };
    owned.push(m); return m;
  };
  const inst = (geo, mat, cap) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    for (let i = 0; i < cap; i++) m.setColorAt(i, tmpC.setHex(0xffffff));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.userData = { cap, n: 0 };
    group.add(m); meshes.push(m); return m;
  };
  const own = (x) => { owned.push(x); return x; };

  /* ------------------------------------------------------------------ people */
  const cube = own(new THREE.BoxGeometry(1, 1, 1));
  const ball = own(new THREE.SphereGeometry(0.5, 10, 8));
  const cap = own(new THREE.SphereGeometry(0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const wheelG = own(new THREE.CylinderGeometry(0.5, 0.5, 1, 8).rotateX(Math.PI / 2));
  const skin = lit(), cloth = lit();
  const S = maxSkaters;
  const P = {
    deck: inst(cube, cloth, S), grip: inst(cube, cloth, S), tails: inst(cube, cloth, S * 2), wheels: inst(wheelG, cloth, S * 4),
    shoes: inst(cube, cloth, S * 2), legs: inst(cube, cloth, S * 4), hips: inst(cube, cloth, S), torso: inst(cube, cloth, S),
    arms: inst(cube, cloth, S * 4), hands: inst(cube, skin, S * 2), head: inst(ball, skin, S), hat: inst(cap, cloth, S), finger: inst(cube, skin, S),
  };

  /* ------------------------------------------------------------------ vehicles */
  const kit = buildVehicleKit(THREE);
  const paintMat = lit({ vertexColors: true }), trimMat = lit({ vertexColors: true });
  const glow = own(new THREE.MeshBasicMaterial({ toneMapped: false }));
  const V = kit.kinds.map((k) => ({
    k, paint: inst(k.paint, paintMat, maxVehicles), trim: inst(k.trim, trimMat, maxVehicles),
    head: inst(k.head, glow, maxVehicles), tail: inst(k.tail, glow, maxVehicles),
    lidar: k.lidar ? inst(k.lidar, trimMat, maxVehicles) : null,
  }));
  const dot = own(dotTexture(THREE));
  const flat = own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const shadowMat = own(new THREE.MeshBasicMaterial({ map: dot, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const beamMat = own(new THREE.MeshBasicMaterial({ map: dot, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 }));
  const shadows = inst(flat, shadowMat, maxSkaters + maxVehicles * 4);
  const beams = inst(flat, beamMat, maxVehicles);

  /* ------------------------------------------------------------------ drift effects: a fixed pool of puffs and sparks */
  const smokeMat = own(new THREE.MeshBasicMaterial({ color: 0xc3ccd9, transparent: true, opacity: 0.17, depthWrite: false }));
  const puff = own(new THREE.SphereGeometry(0.5, 7, 5)); // few triangles: there are a lot of these
  const PUFFS = 320;
  const fx = { smoke: inst(puff, smokeMat, PUFFS), spark: inst(cube, glow, PUFFS) };

  /* skid marks: a ring of flat quads that stay on the road until newer ones replace them; one draw call */
  const SKIDS = 1600, skidPos = new THREE.BufferAttribute(new Float32Array(SKIDS * 18), 3), skidCol = new THREE.BufferAttribute(new Float32Array(SKIDS * 18), 3);
  const skidGeo = own(new THREE.BufferGeometry());
  skidPos.setUsage(THREE.DynamicDrawUsage); skidCol.setUsage(THREE.DynamicDrawUsage);
  skidGeo.setAttribute('position', skidPos); skidGeo.setAttribute('color', skidCol); skidGeo.setDrawRange(0, 0);
  const skidMat = own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const skids = new THREE.Mesh(skidGeo, skidMat); skids.name = 'skids'; skids.frustumCulled = false; skids.renderOrder = 1; group.add(skids);
  const tracks = new Map(); // body -> where its two marking wheels were last
  let skidNext = 0, skidUsed = 0, skidNew = 0;
  function quad(ax, ay, az, bx, by, bz, half, hex) {
    let dx = bx - ax, dz = bz - az; const len = Math.hypot(dx, dz) || 1; const nx = (-dz / len) * half, nz = (dx / len) * half;
    const o = skidNext * 18, v6 = [ax + nx, ay, az + nz, ax - nx, ay, az - nz, bx + nx, by, bz + nz, bx + nx, by, bz + nz, ax - nx, ay, az - nz, bx - nx, by, bz - nz];
    skidPos.array.set(v6, o); tmpC.setHex(hex);
    for (let i = 0; i < 18; i += 3) { skidCol.array[o + i] = tmpC.r; skidCol.array[o + i + 1] = tmpC.g; skidCol.array[o + i + 2] = tmpC.b; }
    skidNext = (skidNext + 1) % SKIDS; skidUsed = Math.min(SKIDS, skidUsed + 1); skidNew = Math.min(SKIDS, skidNew + 1);
  }
  /* wheels: [along, across] offsets from the body centre, along the way it points */
  function mark(key, p, yaw, wheels, half) {
    // only a real slide marks the road: the sim can carry a small angle while rolling or pulling away
    if ((p.state != null && p.state !== STATE.SLIDE) || Math.abs(p.slide || 0) < 0.25 || (p.speed || 0) < 3 || (p.air || 0) > 0.05) return;
    let t = tracks.get(key);
    const c = Math.cos(yaw), sn = Math.sin(yaw), fresh = !t || frame - t.frame > 2;
    if (!t) { t = { at: [0, 0, 0, 0, 0, 0], frame }; tracks.set(key, t); }
    t.frame = frame;
    const hex = p.chargeLvl ? SKID_HOT[Math.min(3, p.chargeLvl) - 1] : 0x020205;
    for (let w = 0; w < 2; w++) {
      const [along, across] = wheels[w], x = p.x + c * along - sn * across, z = p.z + sn * along + c * across, i = w * 3;
      // the road under this wheel, not under the body's middle. groundAt has no height hint, so an answer far from the
      // body's own height is another deck of a split street or bridge
      const g = groundAt ? groundAt(x, z) : p.y, y = drawY(Math.abs(g - p.y) < 2.5 ? g : p.y) + 0.06;
      const gap = fresh ? 0 : Math.hypot(x - t.at[i], z - t.at[i + 2]);
      if (!fresh && gap < 0.25) continue;                       // wait until there is something to draw
      if (!fresh && gap < 4) quad(t.at[i], t.at[i + 1], t.at[i + 2], x, y, z, half, hex);
      t.at[i] = x; t.at[i + 1] = y; t.at[i + 2] = z;
    }
  }
  const BOARD_WHEELS = [[0.3, 0], [-0.3, 0]], carWheels = V.map((v) => [[-v.k.len * 0.38, v.k.width * 0.55], [-v.k.len * 0.38, -v.k.width * 0.55]]);
  const pool = Array.from({ length: PUFFS }, () => ({ t: 1, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hex: 0, spark: false }));
  let next = 0, seq = 0;
  const jitter = () => { const x = Math.sin(++seq * 91.17) * 43758.5453; return x - Math.floor(x) - 0.5; }; // cheap scatter, drawing only
  function emit(x, y, z, vx, vy, vz, life, spark, hex) {
    const o = pool[next]; next = (next + 1) % PUFFS;
    o.t = 0; o.life = life; o.x = x; o.y = y; o.z = z; o.vx = vx; o.vy = vy; o.vz = vz; o.spark = spark; o.hex = hex;
  }
  /* smoke grows with |slide| x speed; sparks show the charge level; a burst leaves a bright trail. `tail` = metres back to the rear wheels */
  function drift(p, tail, width) {
    const amount = Math.abs(p.slide || 0) * (p.speed || 0), level = p.chargeLvl || 0, burst = p.burst > 0;
    if ((amount < 1.5 && !level && !burst) || (p.air || 0) > 0.05) return;
    const yaw = p.yaw ?? p.h, c = Math.cos(yaw), sn = Math.sin(yaw), y = drawY(p.y, 0) + 0.12;
    const at = (side, hex, spark, life, up) => {
      const x = p.x - c * tail - sn * side, z = p.z - sn * tail + c * side;
      emit(x, y, z, jitter() * 1.6 - c * (spark ? 2 : 0.3), up * (0.6 + jitter()), jitter() * 1.6 - sn * (spark ? 2 : 0.3), life, spark, hex);
    };
    const rate = dtLast * 60;
    if (amount >= 1.5) for (let k = Math.min(3.5, amount / 3.5) * rate + jitter(); k > 0.5; k--) at(jitter() * width * 1.6, 0xffffff, false, 0.75, 0.9);
    if (level) for (let k = 0; k < rate; k++) at((k % 2 ? 0.5 : -0.5) * width, SPARKS[Math.min(3, level) - 1], true, 0.25, 2.2);
    if (burst) for (let k = 0; k < 2 * rate; k++) at(jitter() * width * 0.5, 0xffd27a, true, 0.3, 0.8);
  }
  function drawFx() {
    for (const o of pool) {
      if (o.t >= o.life) continue;
      o.t += dtLast; if (o.t >= o.life) continue;
      o.x += o.vx * dtLast; o.y += o.vy * dtLast; o.z += o.vz * dtLast;
      if (o.spark) o.vy -= 9 * dtLast;
      const u01 = o.t / o.life, size = o.spark ? 0.16 * (1 - u01) + 0.03 : (0.35 + 1.3 * u01) * (u01 > 0.7 ? (1 - u01) / 0.3 : 1); // swells, then thins out
      local.compose(pos.set(o.x, o.y, o.z), q.identity(), scl.setScalar(size));
      push(o.spark ? fx.spark : fx.smoke, null, local, o.hex);
    }
  }

  /* ------------------------------------------------------------------ matrix helpers (no per-frame allocation) */
  const v = () => new THREE.Vector3();
  const root = new THREE.Matrix4(), body = new THREE.Matrix4(), board = new THREE.Matrix4(), m = new THREE.Matrix4(), turnM = new THREE.Matrix4(), leanM = new THREE.Matrix4();
  const yawQ = new THREE.Quaternion(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = v(), scl = v(), up = new THREE.Vector3(0, 1, 0), dir = v();
  const hip = v(), chest = v(), u = v(), f = v(), footF = v(), footB = v(), handF = v(), handB = v(), shF = v(), shB = v(), joint = v(), bend = v(), a = v(), b = v();

  const push = (mesh, parent, matrix, hex) => {
    const i = mesh.userData.n; if (i >= mesh.userData.cap) return;
    mesh.userData.n = i + 1;
    if (parent) m.multiplyMatrices(parent, matrix); else m.copy(matrix);
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, tmpC.setHex(hex));
  };
  const local = new THREE.Matrix4();
  const box = (mesh, parent, x, y, z, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) => {
    local.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), scl.set(sx, sy, sz));
    push(mesh, parent, local, hex);
  };
  const bone = (mesh, parent, from, to, w, d, hex) => { // box stretched between two joints
    dir.subVectors(to, from); const len = dir.length() || 1e-4;
    q.setFromUnitVectors(up, dir.multiplyScalar(1 / len));
    local.compose(pos.addVectors(from, to).multiplyScalar(0.5), q, scl.set(w, len + 0.03, d));
    push(mesh, parent, local, hex);
  };
  /* two equal bones of length L from `from` to `to`; the middle joint bulges towards `bend` */
  const limb = (mesh, parent, from, to, L, w, hex, prefer) => {
    dir.subVectors(to, from); let d = dir.length() || 1e-4; dir.multiplyScalar(1 / d);
    if (d > L * 2.1) { d = L * 2.1; to.copy(from).addScaledVector(dir, d); } // limbs do not stretch far past their length
    bend.copy(prefer).addScaledVector(dir, -prefer.dot(dir)); if (bend.lengthSq() < 1e-6) bend.set(0, 0, 1); bend.normalize();
    joint.addVectors(from, to).multiplyScalar(0.5).addScaledVector(bend, Math.sqrt(Math.max(0, L * L - d * d / 4)));
    a.copy(joint);
    bone(mesh, parent, from, a, w, w * 1.05, hex); bone(mesh, parent, a, to, w * 0.85, w * 0.9, hex);
  };

  let dtLast = 1 / 60, clock = 0, frame = 0, nS = 0, nV = 0;
  const memory = new Map(); // id -> { pose, speed, phase, seen }
  const target = new Float32Array(N);

  /* The body has weight: joints follow the pose on springs with a little overshoot, the hips sink when the ground comes up or a landing hits,
     the chest rocks when speed changes, and the lean arrives after the board's. Drawing only. */
  function weigh(mem, p, name) {
    const s = mem.pose, w = mem.vel, steps = Math.max(1, Math.ceil(dtLast * 90)), h = dtLast / steps, pushing = name === 'push';
    const y = p.y + (p.air || 0), vy = dtLast > 0 ? Math.max(-12, Math.min(12, (y - mem.y) / dtLast)) : 0, landed = mem.state === STATE.AIR && p.state !== STATE.AIR;
    const lift = dtLast > 0 ? (vy - mem.vy) / dtLast : 0, gain = dtLast > 0 ? (p.speed - mem.speed) / dtLast : 0; mem.y = y; mem.vy = vy;
    if (landed) mem.dipV += 1.8;
    for (let n = 0; n < steps; n++) {
      for (let i = 0; i < BPITCH; i++) { const stiff = pushing && i >= FOOTF && i < HANDF ? 700 : 230; w[i] += ((target[i] - s[i]) * stiff - w[i] * (stiff > 300 ? 50 : 22)) * h; s[i] += w[i] * h; }
      mem.leanV += (((p.lean || 0) - mem.lean) * 95 - mem.leanV * 11) * h; mem.lean += mem.leanV * h;
      mem.dipV += (Math.max(-15, Math.min(25, lift)) * 0.35 - mem.dip * 160 - mem.dipV * 15) * h; mem.dip = Math.max(-0.08, Math.min(0.32, mem.dip + mem.dipV * h));
      mem.surgeV += (Math.max(-12, Math.min(12, gain)) * 0.9 - mem.surge * 110 - mem.surgeV * 13) * h; mem.surge = Math.max(-0.16, Math.min(0.16, mem.surge + mem.surgeV * h));
    }
  }

  function skater(p) {
    if (nS >= maxSkaters) return;
    const id = p.id ?? `#${nS}`; nS++;
    let mem = memory.get(id);
    let name = poseName(p, mem ? mem.speed : null);
    const drawnExtra = shownSlide(p.slide || 0) - (p.slide || 0);
    // speed only changes on sim ticks, so hold a guessed push for a moment or it flickers between frames
    let pushHold = mem ? Math.max(0, mem.pushHold - dtLast) : 0;
    if (name === 'push') pushHold = 0.35; else if (name === 'ride' && !p.pose && pushHold > 0) name = 'push';
    const phase = ((mem ? mem.phase : 0) + dtLast * 1.3) % 1000;
    poseTarget(target, name, p, phase);
    if (!mem) { mem = { pose: Float32Array.from(target), vel: new Float32Array(N), lean: p.lean || 0, leanV: 0, dip: 0, dipV: 0, surge: 0, surgeV: 0, vy: 0, y: p.y + (p.air || 0), speed: p.speed, phase, seen: frame, pushHold }; memory.set(id, mem); }
    if (mem.pose[BPITCH] > Math.PI || mem.pose[BPITCH] < -Math.PI) mem.pose[BPITCH] = 0; // left over from an impossible
    const k = 1 - Math.exp(-dtLast * (name === 'bail' ? 16 : 11)), s = mem.pose;
    for (let i = 0; i < N; i++) if (i >= BPITCH || name === 'bail') { s[i] += (target[i] - s[i]) * (i === BROLL || i === BYAW || (i === BPITCH && p.trick) ? 1 : k); mem.vel[i] = 0; }
    if (name !== 'bail') weigh(mem, p, name);
    mem.speed = p.speed; mem.phase = phase; mem.seen = frame; mem.pushHold = pushHold; mem.state = p.state;

    const n = typeof p.id === 'number' ? p.id : nS - 1;
    const hoodie = p.color ?? HOODIES[n % HOODIES.length], pants = PANTS[n % PANTS.length];
    const gy = drawY(p.y, 0), yy = drawY(p.y, p.air || 0);
    // slope and lean belong to the direction of travel; the board and rider are then turned to s.yaw
    const facing = (p.yaw ?? p.h) + drawnExtra;
    const turnedBy = Math.atan2(Math.sin(facing - p.h), Math.cos(facing - p.h));
    q.setFromEuler(e.set(p.lean || 0, -p.h, drawnPitch(p.pitch || 0), 'YZX')).multiply(yawQ.setFromAxisAngle(up, -turnedBy));
    root.compose(pos.set(p.x, yy, p.z), q, scl.setScalar(SKATER_SCALE));
    // in a drift the rider (not the board) hangs into the turn, about the direction of travel: this is what reads from behind
    const hang = name === 'bail' ? 0 : Math.max(-0.25, Math.min(0.25, Math.sin(2 * (p.slide || 0)) * 0.17)) + Math.max(-0.35, Math.min(0.35, (mem.lean - (p.lean || 0)) * 0.9));
    dir.set(Math.cos(turnedBy), 0, -Math.sin(turnedBy));
    body.copy(root).multiply(turnM.makeRotationAxis(dir, hang)).multiply(leanM.makeRotationY(s[TURN]));

    // board
    local.compose(pos.set(s[BX], s[BY], s[BZ]), q.setFromEuler(e.set(s[BROLL], s[BYAW], s[BPITCH], 'YZX')), scl.set(1, 1, 1));
    board.multiplyMatrices(body, local);
    box(P.deck, board, 0, 0, 0, 0.66, 0.03, 0.23, p.deck ?? 0xefe6cf);
    box(P.grip, board, 0, 0.019, 0, 0.65, 0.008, 0.21, 0x20242c);
    for (const sx of [-1, 1]) {
      box(P.tails, board, sx * 0.38, 0.022, 0, 0.13, 0.03, 0.23, p.deck ?? 0xefe6cf, 0, 0, sx * 0.35);
      for (const sz of [-1, 1]) box(P.wheels, board, sx * 0.27, -0.055, sz * 0.11, 0.09, 0.09, 0.05, 0xffffff);
    }

    hip.fromArray(s, HIP);
    if (p.wobble) hip.z += Math.sin(clock * 15 + n) * 0.09 * p.wobble; chest.fromArray(s, CHEST).add(hip);
    // the shoulders turn ahead of the board or behind it (s.sh in sim/swing.js), the hips a third as much, and the arms are flung out and trail
    const live = p.sh != null && name !== 'bail' && name !== 'block' && name !== 'stopped';
    const twist = live ? Math.max(-1.1, Math.min(1.1, (p.sh - (p.slide || 0) - (p.spin || 0)) * 0.9)) : 0, rate = live ? Math.max(-9, Math.min(9, p.shV || 0)) : 0;
    chest.y -= mem.dip * 0.35; hip.y = Math.max(0.3, hip.y - mem.dip); hip.x -= mem.surge * 0.4; chest.x -= mem.surge;
    const yawH = s[YAW] + twist * 0.35, yaw = s[YAW] + twist; u.set(Math.sin(yaw), 0, -Math.cos(yaw)); f.set(Math.cos(yaw), 0, Math.sin(yaw));
    footF.fromArray(s, FOOTF); footB.fromArray(s, FOOTB);
    box(P.shoes, body, footF.x, footF.y - 0.025, footF.z, 0.12, 0.07, 0.26, 0xf2f2f2, 0, -s[YAW] * 0.4, 0);
    box(P.shoes, body, footB.x, footB.y - 0.025, footB.z, 0.12, 0.07, 0.26, 0xf2f2f2, 0, -s[YAW] * 0.4, 0);
    for (const [foot, side] of [[footF, 1], [footB, -1]]) {
      b.copy(hip).addScaledVector(u, side * 0.09);
      limb(P.legs, body, b, foot, 0.44, 0.14, pants, f);
    }
    box(P.hips, body, hip.x, hip.y, hip.z, 0.22, 0.17, 0.3, pants, 0, -yawH, 0);
    dir.subVectors(chest, hip).normalize(); q.setFromUnitVectors(up, dir);
    local.compose(pos.addVectors(hip, chest).multiplyScalar(0.5), q.multiply(yawQ.setFromAxisAngle(up, -yaw)), scl.set(0.22, hip.distanceTo(chest) + 0.06, 0.38));
    push(P.torso, body, local, hoodie);
    shF.copy(chest).addScaledVector(u, 0.2); shB.copy(chest).addScaledVector(u, -0.2);
    // hand slots are (along the shoulders, up, forward of the chest) relative to the chest
    const fling = Math.abs(rate) / 9, trail = -rate * 0.055, tc = Math.cos(trail), ts = Math.sin(trail);
    const hand = (out, i) => { // outward along the shoulders and upward with the speed of the turn, then turned back by how far they trail
      const along = s[i] * (1 + 0.5 * fling), fwd = s[i + 2]; return out.copy(chest).addScaledVector(u, along * tc + fwd * ts).addScaledVector(up, s[i + 1] + 0.22 * fling).addScaledVector(f, fwd * tc - along * ts);
    };
    hand(handF, HANDF); hand(handB, HANDB);
    b.set(-f.x * 0.6, -1, -f.z * 0.6);
    limb(P.arms, body, shF, handF, 0.3, 0.095, hoodie, b);
    b.set(-f.x * 0.6, -1, -f.z * 0.6);
    limb(P.arms, body, shB, handB, 0.3, 0.095, hoodie, b);
    const gesture = name === 'block' ? gestureOf(p) || 'palm' : null;
    if (gesture === 'palm') box(P.hands, body, handF.x + f.x * 0.04, handF.y + 0.05, handF.z + f.z * 0.04, 0.045, 0.19, 0.15, 0xe2a77a, 0, -yaw, 0);
    else box(P.hands, body, handF.x, handF.y, handF.z, 0.09, 0.09, 0.09, 0xe2a77a);
    box(P.hands, body, handB.x, handB.y, handB.z, 0.09, 0.09, 0.09, 0xe2a77a);
    if (gesture === 'finger') box(P.finger, body, handF.x, handF.y + 0.11, handF.z, 0.035, 0.15, 0.035, 0xe2a77a);
    dir.subVectors(chest, hip).normalize();
    a.copy(chest).addScaledVector(dir, 0.18);
    box(P.head, body, a.x, a.y, a.z, 0.23, 0.25, 0.23, 0xe2a77a);
    box(P.hat, body, a.x, a.y + 0.025, a.z, 0.255, 0.25, 0.255, 0x1d2b52);

    const fade = Math.max(0.35, 1 - (p.air || 0) / 4);
    q.setFromEuler(e.set(0, -facing, 0, 'YZX'));
    local.compose(pos.set(p.x, gy + 0.05, p.z), q, scl.set(1.28 * fade, 1, 0.77 * fade));
    push(shadows, null, local, 0xffffff);
    drift(p, 0.3, 0.26);
    mark(id, p, facing, BOARD_WHEELS, 0.06);
  }
  function vehicle(p) {
    const wanted = p.kind === 'bus' ? KIND.BUS : p.kind === 'car' ? KIND.CAR : p.kind; // a driven body names its kind, traffic numbers it
    const kind = V[wanted] ? wanted : KIND.CAR, set = V[kind], k = set.k;
    if (set.paint.userData.n >= maxVehicles) return;
    const id = typeof p.id === 'number' ? Math.abs(p.id | 0) : nV; nV++;
    let pitch = p.pitch != null ? drawnPitch(p.pitch) : 0;
    if (p.pitch == null && groundAt) {
      const cx = Math.cos(p.h) * k.len * 0.4, cz = Math.sin(p.h) * k.len * 0.4;
      pitch = Math.atan2(drawY(groundAt(p.x + cx, p.z + cz)) - drawY(groundAt(p.x - cx, p.z - cz)), k.len * 0.8);
      // groundAt has no height hint, so where streets cross on two levels it can answer for the other one: no street is this steep
      pitch = Math.max(-0.5, Math.min(0.5, pitch));
    }
    const facing = (p.yaw ?? p.h) + shownSlide(p.slide || 0, 0.35) - (p.slide || 0);
    q.setFromEuler(e.set(p.lean || 0, -facing, pitch, 'YZX'));
    root.compose(pos.set(p.x, drawY(p.y, p.air || 0), p.z), q, scl.setScalar(ENTITY_SCALE));
    const paint = p.color ?? (kind === KIND.WAYMO ? WHITE : kind === KIND.BUS ? BUS_SILVER : kind === KIND.VAN ? VAN_COLORS[id % VAN_COLORS.length] : CAR_COLORS[id % CAR_COLORS.length]);
    const stop = p.braking || p.held;
    push(set.paint, null, root, paint); push(set.trim, null, root, 0xffffff);
    push(set.head, null, root, 0xfff1c9); push(set.tail, null, root, stop ? 0xff2a1f : 0x5a1210);
    if (set.lidar) {
      local.makeTranslation(k.lidarX, 0, 0).multiply(turnM.makeRotationY(clock * 9 + id));
      push(set.lidar, root, local, 0xffffff);
    }
    local.compose(pos.set(0, 0.05, 0), q.identity(), scl.set(k.len * 1.25, 1, k.width * 1.4));
    push(shadows, root, local, 0xffffff);
    local.compose(pos.set(k.len / 2 + 3.4, 0.08, 0), q.identity(), scl.set(7, 1, k.width * 1.7));
    push(beams, root, local, 0x8a7a52);
    drift(p, k.len * 0.4, k.width);
    if (p.slide) mark(`v${p.id ?? nV}`, p, facing, carWheels[kind], 0.16);
  }

  return {
    group,
    stats: () => ({ skaters: nS, vehicles: nV, drawCalls: meshes.filter((x) => x.count > 0).length }),
    begin() { nS = 0; nV = 0; for (const x of meshes) x.userData.n = 0; },
    skater, vehicle,
    end(dt = 1 / 60) {
      dtLast = Math.min(0.1, Math.max(0, dt)); clock += dtLast; frame++;
      drawFx();
      if (skidNew) { // send only what was written, unless the ring wrapped
        const first = (skidNext - skidNew + SKIDS) % SKIDS;
        for (const at of [skidPos, skidCol]) {
          at.clearUpdateRanges();
          if (first + skidNew <= SKIDS) at.addUpdateRange(first * 18, skidNew * 18);
          at.needsUpdate = true;
        }
        skidGeo.setDrawRange(0, skidUsed * 6); skidNew = 0;
      }
      for (const x of meshes) {
        x.count = x.userData.n; x.visible = x.count > 0;
        for (const at of [x.instanceMatrix, x.instanceColor]) { // send only the used part of each buffer
          at.clearUpdateRanges(); at.addUpdateRange(0, x.count * at.itemSize); at.needsUpdate = x.count > 0;
        }
      }
      if (frame % 120 === 0) {
        for (const [id, mem] of memory) if (frame - mem.seen > 120) memory.delete(id);
        for (const [key, t] of tracks) if (frame - t.frame > 120) tracks.delete(key);
      }
    },
    dispose() {
      scene.remove(group); tracks.clear(); for (const x of meshes) x.dispose(); for (const x of owned) x.dispose(); kit.dispose(); memory.clear();
    },
  };
}
