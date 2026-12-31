/** Instanced people and vehicles. Immediate mode, once per frame:
      ents.begin(); ents.skater(p); ents.vehicle(p); ... ents.end(dt);
    skater(p): a body.s. y = ground height (true metres), h = direction of travel, yaw = which way the board and rider point.
      The body itself is in rig.js (key poses, springs, feet on the board) and ragdoll.js (falls); this file places and draws it.
      Optional fields from the sim: trick + flip (progress 0..1), grab, kick (push stroke 0..1), tuck, crouch, bal, wobble, gesture,
      stance (1 goofy, the default, or -1 regular), foot, low, style, light, sh, shV, brace, downT,
      and for drifting bodies (skaters and vehicles): slide (drift angle, rad), chargeLvl 1..3 (spark colour), burst (> 0: boost firing).
      On foot: move ('walk', 'wait', or any name in moves.js; missing while riding), rise (metres above the street the next foot lands, for bus steps), and act while
      waiting (1 talking, 2 sitting on the kerb). The steps follow x and z, so the walk fits any speed. play(id, 'wave') adds one move over what the body is doing on foot.
      bare: no board at all, in hand or underfoot (the skater page's Look tab).
      Looks, fixed per person: pants, hat, skin (colours) and tall (1 is the usual size; his board stays as it is, tall.js). Skaters far from the camera are drawn from a few boxes and moved less often.
      Optional from the caller: id, color, deck (board colour), aim (heading the blocking gesture faces). Without the sim's fields, push and tuck are guessed.
      kit (the player's own skater and the other players online, open/gear.js; at most KITS at once, the rest in the same colours without it): { helmet, hair, glasses, top, legs, gloves, pads, shoes, board, wheels, trucks }: what they wear and ride, in more detail. Not drawn far away.
    fabric (createEntities): the clothes of those with a kit are real cloth, moved by the wind and by his speed (garments.js); setAir says what weather there is. { budget, level } as in garments.js. Without it they are part of the body as before.
    strangers (createEntities): the skaters of the streets (npc/) move like the player's new body, from a table (easy.js), and the nearest wear clothes and helmets of their own, always stiff ones. strangers(on) of what it returns shows the plain ones instead, and back.
    filming = { x, y, z, air } of somebody: the near hand holds a camera out toward them, and lensOf(id) says where its lens is.
    vehicle(p): {x,y,z,h,speed,braking,kind,held,id} plus optional yaw, pitch, air.
    cloth, kits (render/echoes.js): f(opts) -> the material of everything drawn here, and how many may wear a kit at once. With cloth only bodies are drawn, without shadows, smoke or marks, and every part
      of a body has the colour p.glow = [r, g, b] instead of its own; under: a second material the same parts are drawn with first.
    morePoses: draw every key pose and key frame there is (frames.js), and lean the torso into every turn; without it, the first 29 poses. Skaters far from the camera always have the first ones.
    Poses blend between frames, keyed by p.id (or call order). Draw calls do not grow with the number of entities. */
import { buildVehicleKit, CAR_COLORS, ENTITY_SCALE, KIND, drawY, drawnPitch } from './models.js';
import { SKATER_SCALE, VIEW_EX } from './scale.js';
import { grow } from './tall.js';
import { hoodOf } from './lens.js';
import { tameLimbs } from './human.js';
import { J, JOINTS, BONE, TILT_LIFT, createRig, stepRig, stanceOf } from './rig.js';
import { createWalk, stepWalk, resetWalk } from './walk.js';
import { createOnFoot, onFootFree, footDown } from './onfoot.js';
import { sizeOf, pressed, rolled, aside, onEnd, held, holdAt, reach, CATCH } from './carry.js';
import { HOLDS, MOVES } from './moves.js';
import { FALL, startFall, stepFall, tieBones } from './ragdoll.js';
import { STATE } from '../core/const.js';
import { createKit } from './kit.js';
import { createEasy, dressStranger, isStranger } from './easy.js';
import { sample } from './sample.js';
import { createGarments, endsOf, formOf } from './garments.js';
import { makeRoom } from './room.js';

export const SOCK = 0xe6e3da, HOODIES = [0xff7a2f, 0x35c7b8, 0xe0527a, 0x8d6cf0, 0xf2c531, 0x55b347, 0x4a8fe8, 0xd8453a];
const PANTS = [0x2f5fb8, 0x3a3f4b, 0x6b5a45, 0x24303f];
const WHITE = 0xf0f2f5, BUS_SILVER = 0xc9ced6, VAN_COLORS = [0xd9dde2, 0x2c4a7a, 0x9a3b2a];

/* turns of the board over one flip trick (roll, yaw, pitch), indexed by s.trick */
export const FLIPS = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 0.5, 0], [1, 1, 0], [0, 0, 1]];
export const SPARKS = [0x4fc3ff, 0xffa62b, 0xd66bff]; // drift charge levels 1, 2, 3
const SKID_HOT = [0x1d5f8a, 0x9a5a10, 0x6e2c8c]; // the marks glow in the charge colour, so a charging drift reads on a dark road
/** The drift angle as drawn: the true one is widened so a small drift still reads from behind (25 degrees shows as about 45).
    Drawing only; the sim's angle is untouched. */
export function shownSlide(slide = 0, gain = 0.8) {
  return slide + gain * 0.568 * Math.sin(2 * slide); // nothing added at broadside, so a board swinging round has no jump in it
}
const BAIL_TIME = 100 / 60; // seconds on the ground, TUNE.bailTicks in sim/rider.js
const ease01 = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
const gestureOf = (p) => (p.gesture === 2 || p.gesture === 'finger' ? 'finger' : p.gesture ? 'palm' : null);

/** Which named pose a skater state shows. 'push' and 'tuck' are inferred when the caller does not say. */
export function poseName(p, prevSpeed) {
  switch (p.state) {
    case STATE.AIR: return 'air';
    case STATE.SLIDE: return 'slide';
    case STATE.MANUAL: return 'manual';
    case STATE.BAIL: return p.deckAt ? 'stopped' : 'bail'; // a body that knows where its board is gets itself out of a fall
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

const DRESS = 30, DRESSED = 10; // metres within which skaters of the streets wear a kit too (strangers), and how many at most
export function createEntities({ THREE, scene, groundAt = null, maxSkaters = 96, maxFar = 320, maxVehicles = 400, morePoses = false, cloth: ghost = null, under = null, kits = 12, fabric = false, strangers = false }) {
  const KITS = kits + (strangers ? DRESSED : 0); // room for everybody's; the player and his friends have theirs whatever the street is like
  const LEGS = [[J.HIPN, J.KNEEN, J.ANKN, J.TOEN], [J.HIPT, J.KNEET, J.ANKT, J.TOET]], ARMS = [[J.ELBN, J.HANDN], [J.ELBT, J.HANDT]];
  const group = new THREE.Group(); group.name = 'entities'; scene.add(group);
  const meshes = [], owned = [], tmpC = new THREE.Color();
  /* behind: GLSL, metres that a layer of clothes, or the body in them, counts as further from the eye than it is. What is worn underneath then never shows through what is worn over it, however tight cloth lies; a knee that is really in front stays in front */
  const lit = (opts = {}, behind = '', words = '') => { if (ghost) return ghost; // Lambert that keeps some of its own colour at night
    const m = new THREE.MeshLambertMaterial(opts); if (behind) m.customProgramCacheKey = () => `lit ${behind}`;
    m.onBeforeCompile = (sh) => { if (behind) sh.vertexShader = words + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n\tvec4 further = projectionMatrix * vec4(mvPosition.xyz * (1.0 + ${behind} / max(0.2, -mvPosition.z)), 1.0); gl_Position.z = further.z / further.w * gl_Position.w;`); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * 0.32;'); };
    owned.push(m); return m;
  };
  const inst = (geo, mat, cap) => {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    for (let i = 0; i < cap; i++) m.setColorAt(i, tmpC.setHex(0xffffff));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.userData = { cap, n: 0 };
    group.add(m); meshes.push(m); if (under) { const u = m.userData.under = new THREE.InstancedMesh(geo, under, cap); u.instanceMatrix = m.instanceMatrix; u.instanceColor = m.instanceColor; u.frustumCulled = false; u.count = 0; u.renderOrder = 5; m.renderOrder = 6; group.add(u); } return m;
  };
  const own = (x) => { owned.push(x); return x; };

  /* ------------------------------------------------------------------ people */
  const wear = fabric ? createGarments({ THREE, group, material: () => cut(), ...(fabric === true ? {} : fabric) }) : null; let clothes = null; const cut = () => (clothes ||= lit({ vertexColors: true, side: THREE.DoubleSide }, 'behind', 'attribute float behind;\n'));
  const cube = own(new THREE.BoxGeometry(1, 1, 1));
  const ball = own(new THREE.SphereGeometry(0.5, 10, 8));
  const shell = own(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.6)); // helmet
  const wheelG = own(new THREE.CylinderGeometry(0.5, 0.5, 1, 8).rotateX(Math.PI / 2));
  /* a box with its corners rounded off, narrower at the bottom by `taper` */
  const soft = (round, taper = 0, cuts = 2) => {
    const g = own(new THREE.BoxGeometry(1, 1, 1, cuts, cuts, cuts)), at = g.attributes.position, nor = g.attributes.normal, p = new THREE.Vector3(), o = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i); o.copy(p).normalize().multiplyScalar(0.62); p.lerp(o, round);
      const w = 1 - taper * (0.5 - p.y); at.setXYZ(i, p.x * w, p.y, p.z * w); o.copy(p).normalize(); nor.setXYZ(i, o.x, o.y, o.z);
    }
    return g;
  };
  /* a limb: round, thicker at the lower end of its own axis (where the bone starts), with closed ends */
  const limbOf = (sides) => own(new THREE.LatheGeometry([[0, -0.53], [0.3, -0.51], [0.5, -0.4], [0.46, 0], [0.36, 0.42], [0.22, 0.51], [0, 0.53]].map(([x, y]) => new THREE.Vector2(x, y)), sides)), limbG = limbOf(7);
  const chestG = soft(0.5, 0.22), hipG = soft(0.5), shoeG = soft(0.35);
  const skin = lit(), cloth = lit();
  const S = maxSkaters;
  const far = inst(cube, cloth, maxFar * 11), eye = { x: 0, z: 0, on: false }; // the camera, seen from the last frame that was drawn
  const P = {
    deck: inst(cube, cloth, S), grip: inst(cube, cloth, S * 2), tails: inst(cube, cloth, S * 2), wheels: inst(wheelG, cloth, S * 4),
    shoes: inst(shoeG, cloth, S * 2), limbs: inst(limbG, cloth, S * 9), hips: inst(hipG, cloth, S), torso: inst(chestG, cloth, S + 4),
    hands: inst(shoeG, skin, S * 2), head: inst(ball, skin, S), hat: inst(shell, cloth, S), finger: inst(cube, skin, S),
  };

  /* ------------------------------------------------------------------ vehicles */
  const cars1 = buildVehicleKit(THREE);
  const paintMat = lit({ vertexColors: true }), trimMat = lit({ vertexColors: true });
  const glow = own(new THREE.MeshBasicMaterial({ toneMapped: false }));
  const V = cars1.kinds.map((k) => ({
    k, paint: inst(k.paint, paintMat, maxVehicles), trim: inst(k.trim, trimMat, maxVehicles),
    head: inst(k.head, glow, maxVehicles), tail: inst(k.tail, glow, maxVehicles),
    lidar: k.lidar ? inst(k.lidar, trimMat, maxVehicles) : null,
  }));
  const dot = own(dotTexture(THREE));
  const flat = own(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const shadowMat = own(new THREE.MeshBasicMaterial({ map: dot, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const beamMat = own(new THREE.MeshBasicMaterial({ map: dot, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 }));
  const shadows = inst(flat, shadowMat, maxSkaters * 2 + maxFar + maxVehicles * 4);
  const beams = inst(flat, beamMat, maxVehicles);

  /* ------------------------------------------------------------------ drift effects: a fixed pool of puffs and sparks */
  const smokeMat = own(new THREE.MeshBasicMaterial({ color: 0xc3ccd9, transparent: true, opacity: 0.17, depthWrite: false }));
  const puff = own(new THREE.SphereGeometry(0.5, 7, 5)); // few triangles: there are a lot of these
  const PUFFS = 320;
  const fx = { smoke: inst(puff, smokeMat, PUFFS), spark: inst(cube, glow, PUFFS) };

  /* skid marks: a ring of flat quads that stay on the road until newer ones replace them; one draw call */
  const SKIDS = 4800, skidPos = new THREE.BufferAttribute(new Float32Array(SKIDS * 18), 3), skidCol = new THREE.BufferAttribute(new Float32Array(SKIDS * 24), 4), skidUp = new Float32Array(SKIDS * 18); for (let i = 1; i < skidUp.length; i += 3) skidUp[i] = 1;
  const skidGeo = own(new THREE.BufferGeometry());
  skidPos.setUsage(THREE.DynamicDrawUsage); skidCol.setUsage(THREE.DynamicDrawUsage);
  skidGeo.setAttribute('position', skidPos); skidGeo.setAttribute('color', skidCol); skidGeo.setAttribute('normal', new THREE.BufferAttribute(skidUp, 3)); skidGeo.setDrawRange(0, 0);
  const film = { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, skidMat = ghost ? new THREE.MeshBasicMaterial(film) : lit(film); // an echo leaves no lines, and its own cloth reads things this mesh doesn't have; lit like the road, or light urethane would glow at night
  const skids = new THREE.Mesh(skidGeo, skidMat); skids.name = 'skids'; skids.frustumCulled = false; skids.renderOrder = 1; group.add(skids);
  const tracks = new Map(); // body -> where its two marking wheels were last
  let skidNext = 0, skidUsed = 0, skidNew = 0;
  function quad(ax, ay, az, bx, by, bz, half, hex, alpha = 0.72) {
    let dx = bx - ax, dz = bz - az; const len = Math.hypot(dx, dz) || 1; const nx = (-dz / len) * half, nz = (dx / len) * half;
    const o = skidNext * 18, v6 = [ax + nx, ay, az + nz, bx + nx, by, bz + nz, ax - nx, ay, az - nz, bx + nx, by, bz + nz, bx - nx, by, bz - nz, ax - nx, ay, az - nz]; // seen from above
    skidPos.array.set(v6, o); tmpC.setHex(hex);
    for (let i = skidNext * 24, n = 0; n < 6; n++, i += 4) { skidCol.array[i] = tmpC.r; skidCol.array[i + 1] = tmpC.g; skidCol.array[i + 2] = tmpC.b; skidCol.array[i + 3] = alpha; }
    skidNext = (skidNext + 1) % SKIDS; skidUsed = Math.min(SKIDS, skidUsed + 1); skidNew = Math.min(SKIDS, skidNew + 1);
  }
  const onDirt = (p) => { if (!groundAt || !groundAt.rough) return false; groundAt(p.x, p.z, p.y); return groundAt.o.pave === 2; }; // world/pave.js
  /* wheels: [along, across] offsets from the body centre, along the way it points */
  function mark(key, p, yaw, wheels, half) {
    // only a real slide marks the road: the sim can carry a small angle while rolling or pulling away
    if ((p.state != null && p.state !== STATE.SLIDE) || Math.abs(p.slide || 0) < 0.25 || (p.speed || 0) < 3 || (p.air || 0) > 0.05) return;
    let t = tracks.get(key);
    const c = Math.cos(yaw), sn = Math.sin(yaw), fresh = !t || frame - t.frame > 2;
    if (!t) { t = { at: [0, 0, 0, 0, 0, 0], frame }; tracks.set(key, t); }
    t.frame = frame;
    const hex = p.chargeLvl ? SKID_HOT[Math.min(3, p.chargeLvl) - 1] : onDirt(p) ? 0x4a3824 : 0x020205; // on dirt no rubber stays, only a furrow
    for (let w = 0; w < 2; w++) {
      const [along, across] = wheels[w], x = p.x + c * along - sn * across, z = p.z + sn * along + c * across, i = w * 3;
      // the road under this wheel, not under the body's middle. groundAt has no height hint, so an answer far from the
      // body's own height is another deck of a split street or bridge
      const g = groundAt ? groundAt(x, z) : p.y, kerb = (groundAt && groundAt.o && groundAt.o.kerb) || 0, y = drawY(Math.abs(g - p.y) < 2.5 ? g + kerb : p.y) + 0.06;
      const gap = fresh ? 0 : Math.hypot(x - t.at[i], z - t.at[i + 2]);
      if (!fresh && gap < 0.25) continue;                       // wait until there is something to draw
      if (!fresh && gap < 4) quad(t.at[i], t.at[i + 1], t.at[i + 2], x, y, z, half, hex);
      t.at[i] = x; t.at[i + 1] = y; t.at[i + 2] = z;
    }
  }
  /* The urethane a slide leaves on the road, a line for each wheel. How wide: what the wheel sweeps, all of its contact when it slides a little, only the short length of it when it slides square. What color: the wheel's. How strong: how thick a film it left there, from the ride itself on his own board (rolls, skater/player2.js), so soft, hot and thin wheels leave more, a bare core next to nothing; for everybody else from how far they are slid round. */
  const FILM = 0.9e-6, OTHERS = [[0.3, -0.1], [0.3, 0.1], [-0.3, -0.1], [-0.3, 0.1]], GRIME = new THREE.Color(0x26262a), CREAM = 0xe9e0c6, tmpD = new THREE.Color(); // FILM: m of urethane that hides about two thirds of the road [ASSUMED]
  function lines(key, p, yaw) {
    const R = p.rolls, slid = Math.abs(p.slide || 0), slides = (p.state == null || p.state === STATE.SLIDE) && slid >= 0.25;
    if ((p.speed || 0) < (R ? 1 : 3) || (p.air || 0) > 0.05 || !(R || slides)) return;
    let t = tracks.get(key); const fresh = !t || !t.shed || frame - t.frame > 2, c = Math.cos(yaw), sn = Math.sin(yaw), dirt = onDirt(p), across = Math.abs(Math.sin(slid)), square = Math.abs(Math.cos(slid));
    if (!t || !t.shed) { t = { at: new Array(12).fill(0), shed: [0, 0, 0, 0], frame }; tracks.set(key, t); } t.frame = frame;
    tmpD.setHex(p.kit?.wheels ?? CREAM).lerp(GRIME, 0.22); const own = tmpD.getHex();
    for (let w = 0; w < 4; w++) {
      const [along, side] = R ? R.at[w] : OTHERS[w], u = along * SKATER_SCALE, o = side * SKATER_SCALE, x = p.x + c * u - sn * o, z = p.z + sn * u + c * o, i = w * 3, g = groundAt ? groundAt(x, z) : p.y, kerb = (groundAt && groundAt.o && groundAt.o.kerb) || 0, y = drawY(Math.abs(g - p.y) < 2.5 ? g + kerb : p.y) + 0.06;
      const gap = fresh ? 0 : Math.hypot(x - t.at[i], z - t.at[i + 2]); if (!fresh && gap < 0.25) continue;
      if (!fresh && gap < 4) {
        const wide = R ? R.wide[w] * square + R.long[w] * across : 0.042 * square + 0.022 * across, film = R ? Math.max(0, R.shed[w] - t.shed[w]) / (gap * wide) : slides ? 1.0e-6 * Math.min(1, 2.5 * (slid - 0.2)) : 0;
        const alpha = dirt ? (slides ? 0.6 : 0) : p.chargeLvl && slides ? 0.72 : 0.9 * (1 - Math.exp(-film / FILM)); // on dirt nothing stays, only a furrow
        if (alpha > 0.04) quad(t.at[i], t.at[i + 1], t.at[i + 2], x, y, z, 0.5 * wide * SKATER_SCALE, dirt ? 0x4a3824 : p.chargeLvl ? SKID_HOT[Math.min(3, p.chargeLvl) - 1] : R && R.core[w] > 0.9 ? 0x8b9096 : own, alpha);
      }
      t.at[i] = x; t.at[i + 1] = y; t.at[i + 2] = z; if (R) t.shed[w] = R.shed[w];
    }
  }
  const carWheels = V.map((v) => [[-v.k.len * 0.38, v.k.width * 0.55], [-v.k.len * 0.38, -v.k.width * 0.55]]);
  const TYRES = { rate: 1, size: 1, life: 0.75 }, WHEELS = { rate: 0.22, size: 0.45, life: 0.4 }; // smoke off a car or bus, and the little a skateboard's wheels raise (George, 2026-12-23)
  const pool = Array.from({ length: PUFFS }, () => ({ t: 1, life: 0, size: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, hex: 0, spark: false }));
  let next = 0, seq = 0;
  const jitter = () => { const x = Math.sin(++seq * 91.17) * 43758.5453; return x - Math.floor(x) - 0.5; }; // cheap scatter, drawing only
  function emit(x, y, z, vx, vy, vz, life, spark, hex, size = 1) {
    const o = pool[next]; next = (next + 1) % PUFFS;
    o.t = 0; o.life = life; o.x = x; o.y = y; o.z = z; o.vx = vx; o.vy = vy; o.vz = vz; o.spark = spark; o.hex = hex; o.size = size;
  }
  /* smoke grows with |slide| x speed; sparks show the charge level; a burst leaves a bright trail. `tail` = metres back to the rear wheels; smoke = TYRES or WHEELS */
  function drift(p, tail, width, smoke) {
    const dirt = (p.speed || 0) > 2 && !((p.air || 0) > 0.05) && onDirt(p) && !(groundAt.o.wet > 40), raised = dirt ? 6 + p.speed * 1.4 : 0, amount = Math.max(raised, Math.abs(p.slide || 0) * (p.speed || 0) * (dirt ? 1.6 : 1)), level = p.chargeLvl || 0, burst = p.burst > 0; // on dirt the wheels raise dust wherever they roll (world/pave.js)
    if ((amount < 1.5 && !level && !burst) || (p.air || 0) > 0.05) return;
    const yaw = p.yaw ?? p.h, c = Math.cos(yaw), sn = Math.sin(yaw), y = drawY(p.y + (memory.get(p.id)?.kerb || 0), 0) + 0.12;
    const at = (side, hex, spark, life, up) => {
      const x = p.x - c * tail - sn * side, z = p.z - sn * tail + c * side;
      emit(x, y, z, jitter() * 1.6 - c * (spark ? 2 : 0.3), up * (0.6 + jitter()), jitter() * 1.6 - sn * (spark ? 2 : 0.3), life, spark, hex, spark ? 1 : smoke.size);
    };
    const rate = dtLast * 60;
    if (amount >= 1.5) for (let k = Math.min(dirt && smoke === TYRES ? 1.2 : 3.5, amount / 3.5) * smoke.rate * rate + jitter(); k > 0.5; k--) at(jitter() * width * 1.6, dirt ? 0xc2a67e : 0xffffff, false, smoke.life * (dirt ? 2.4 : 1), dirt ? 0.7 : 0.9);
    if (level) for (let k = 0; k < rate; k++) at((k % 2 ? 0.5 : -0.5) * width, SPARKS[Math.min(3, level) - 1], true, 0.25, 2.2);
    if (burst) for (let k = 0; k < 2 * rate; k++) at(jitter() * width * 0.5, 0xffd27a, true, 0.3, 0.8);
  }
  function drawFx() {
    for (const o of pool) {
      if (o.t >= o.life) continue;
      o.t += dtLast; if (o.t >= o.life) continue;
      o.x += o.vx * dtLast; o.y += o.vy * dtLast; o.z += o.vz * dtLast;
      if (o.spark) o.vy -= 9 * dtLast;
      const u01 = o.t / o.life, size = o.spark ? 0.16 * (1 - u01) + 0.03 : o.size * (0.35 + 1.3 * u01) * (u01 > 0.7 ? (1 - u01) / 0.3 : 1); // swells, then thins out
      local.compose(pos.set(o.x, o.y, o.z), q.identity(), scl.setScalar(size));
      push(o.spark ? fx.spark : fx.smoke, null, local, o.hex);
    }
  }

  /* ------------------------------------------------------------------ matrix helpers (no per-frame allocation) */
  const v = () => new THREE.Vector3();
  let steered = 0; const level = new THREE.Matrix4(), root = new THREE.Matrix4(), body = new THREE.Matrix4(), board = new THREE.Matrix4(), m = new THREE.Matrix4(), leanM = new THREE.Matrix4(), turnM = new THREE.Matrix4();
  const yawQ = new THREE.Quaternion(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = v(), scl = v(), up = new THREE.Vector3(0, 1, 0), dir = v();
  const a = v(), b = v(), c = v(), X = v(), Y = v(), Z = v(), basis = new THREE.Matrix4();

  let glowing = null; const push = (mesh, parent, matrix, hex) => {
    const i = mesh.userData.n; if (i >= mesh.userData.cap) return;
    mesh.userData.n = i + 1;
    if (parent) m.multiplyMatrices(parent, matrix); else m.copy(matrix);
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, glowing ? tmpC.setRGB(glowing[0], glowing[1], glowing[2]) : tmpC.setHex(hex));
  };
  const local = new THREE.Matrix4();
  const box = (mesh, parent, x, y, z, sx, sy, sz, hex, rx = 0, ry = 0, rz = 0) => {
    local.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), scl.set(sx, sy, sz));
    push(mesh, parent, local, hex);
  };
  /* a box or limb from one point to another. `side` (optional) says which way its own z axis faces */
  const bone = (mesh, from, to, w, d, hex, side = null, grow = 0.04) => {
    Y.subVectors(to, from); const len = Y.length() || 1e-4; Y.multiplyScalar(1 / len);
    if (side) Z.copy(side); else Z.set(Math.abs(Y.x) < 0.9 ? 1 : 0, 0, Math.abs(Y.x) < 0.9 ? 0 : 1);
    X.crossVectors(Y, Z); if (X.lengthSq() < 1e-8) X.set(1, 0, 0); X.normalize(); Z.crossVectors(X, Y);
    basis.makeBasis(X, Y, Z); q.setFromRotationMatrix(basis);
    local.compose(pos.addVectors(from, to).multiplyScalar(0.5), q, scl.set(w, len + grow, d));
    push(mesh, null, local, hex);
  };

  for (const x of [shadows, far]) x.onBeforeRender = (r, s, cam) => { if (cam && cam.matrixWorld) { const w = cam.matrixWorld.elements; eye.x = w[12]; eye.z = w[14]; eye.on = true; } };
  let dtLast = 1 / 60, clock = 0, frame = 0, nS = 0, nF = 0, nK = 0, nD = 0, nV = 0;
  const memory = new Map(); // id -> { rig, board, joints (world), fall, seen }
  const world = new Float32Array(JOINTS * 3), sim = { x: 0, z: 0, vx: 0, vz: 0 }, simV = { x: 0, y: 0, z: 0 };
  const roadAt = (p) => (x, z) => { const g = groundAt ? groundAt(x, z) : p.y; return drawY(Math.abs(g - p.y) < 2.5 ? g : p.y); };
  /* The same with the kerb: the sidewalk is drawn higher than the street it belongs to, which the physics leaves out. groundAt.o, where there is one, is what world.surface said of the last point. */
  const footing = (p) => { const road = roadAt(p); return (x, z) => { const y = road(x, z), o = groundAt && groundAt.o; return o && o.kerb ? y + drawY(o.kerb) : y; }; };
  /** How much higher than p.y a rider's board is drawn (m): on a sidewalk, not on a bridge over it. */
  const hill = { x: 0, z: 0 }; // how steeply the road that kerbUnder last looked at is drawn, a metre toward x and z
  const kerbUnder = (p) => { hill.x = hill.z = 0; if (!groundAt || !groundAt.o) return 0; const g = groundAt(p.x, p.z, p.y), o = groundAt.o; if (o.ny > 0.5 && Math.abs(g - p.y) < 2.5) { hill.x = (-o.nx / o.ny) * VIEW_EX; hill.z = (-o.nz / o.ny) * VIEW_EX; } return Math.abs(g - p.y) < 2.5 ? o.kerb || (o.lift > 0 ? Math.min(o.lift, Math.max(0, g - p.y)) : 0) : 0; }; // where sidewalks are ground to ride on (lift): what is missing under those whose height comes from the street, the crowd at the kerb
  const fallOn = (p, kerb) => { const road = roadAt(p); return (x, z) => road(x, z) + drawY(kerb); }; // a fall lays one plane under the whole body, so the kerb must not be a step in it
  const jointAt = (out, w, i) => out.set(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]);

  /* where the board is drawn against the body: [turn of the whole figure, pitch, yaw, roll, forward, height, right] */
  const ON_DECK = 0.015; // the top of the deck above its middle
  let lively = strangers; // strangers(on) turns it off and on again (Settings)
  const FAR = 45; // metres from the camera beyond which a skater is drawn simply
  const ACTS = [null, 'talk', 'sit'], onFoot = {}, playing = new Map(), byBoard = [0, 0, 0, 0];
  function boardGoal(p, name, out, down, lead) {
    out.fill(0); out[5] = 0.1;
    if (name === 'manual') { out[1] = (0.28 - (p.bal || 0) * 0.12) * lead; out[5] = 0.18; } else if (name === 'air') { out[5] = 0.12; if (p.popped !== false && !p.trick) out[1] = lead * Math.max(-0.12, Math.min(0.5, ((p.vAir || 0) - (p.gvy || 0)) * 0.13)); } // nose up off the pop, level at the top
    else if (name === 'bail') { const k = down < 0 ? 1 : down; out[4] = 1.5 * k; out[6] = 0.6 * k; out[2] = 1.1 * k; } // it rolls on without you, and is back by the time you are up
    else if (name === 'block' && p.aim != null) { const facing = p.yaw ?? p.h; out[0] = Math.atan2(Math.sin(p.aim - facing), Math.cos(p.aim - facing)); }
    const turns = p.trick ? FLIPS[p.trick] : null;
    if (turns) { const k = 2 * Math.PI * (p.flip || 0) * lead; out[3] = turns[0] * k; out[2] += turns[1] * k; out[1] += turns[2] * k; }
    return out;
  }
  const goal = new Float32Array(7);

  function skater(p) {
    glowing = ghost ? p.glow : null;
    const away = eye.on ? (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 : 0, plain = away > FAR * FAR || nS >= maxSkaters; if (plain && nF >= maxFar) return;
    const id = p.id ?? `#${nS + nF}`; if (plain) nF++; else nS++;
    let mem = memory.get(id);
    const every = away > (3 * FAR) ** 2 ? 6 : away > (1.6 * FAR) ** 2 ? 3 : plain ? 2 : 1, dt = Math.min(0.12, dtLast + (mem ? mem.lag : 0));
    if (every > 1 && mem && mem.plain && !mem.fall && p.state !== STATE.BAIL && frame - mem.seen === 1 && (frame + (typeof p.id === 'number' ? p.id : nF)) % every) { // between its turns a distant body only moves along
      const dx = p.x - mem.x, dz = p.z - mem.z, sy = drawY(p.y, p.air || 0), dy = sy - mem.sy; mem.sy = sy; mem.lag += dtLast; mem.seen = frame; mem.x = p.x; mem.z = p.z; mem.py += dy; for (let i = 0; i < world.length; i += 3) { mem.joints[i] += dx; mem.joints[i + 1] += dy; mem.joints[i + 2] += dz; }
      const o = mem.boardAt.elements; o[12] += dx; o[13] += dy; o[14] += dz; simple(mem.joints, mem, p, mem.name); shade(p, mem.facing, mem.py); return;
    }
    let name = poseName(p, mem ? mem.speed : null); const kerb = plain ? 0 : kerbUnder(p);
    const drawnExtra = p.rawSlide ? 0 : shownSlide(p.slide || 0) - (p.slide || 0), lead = p.fakie ? -1 : 1;
    // speed only changes on sim ticks, so hold a guessed push for a moment or it flickers between frames
    let pushHold = mem ? Math.max(0, mem.pushHold - dtLast) : 0;
    if (name === 'push') pushHold = 0.35; else if (name === 'ride' && !p.pose && p.kick == null && pushHold > 0) name = 'push';
    const isNew = !mem; if (isNew) { mem = { rig: createRig(morePoses), lag: 0, kerb, lift: 0, boardAt: new THREE.Matrix4(), board: new Float32Array(7), joints: new Float32Array(JOINTS * 3), grown: new Float32Array(JOINTS * 3), fall: null, x: p.x, z: p.z, hx: 0, hz: 0 }; memory.set(id, mem); }
    const street = lively && isStranger(p); if (street) { mem.easy ||= createEasy(); mem.wears ||= dressStranger(p); } else mem.easy = null; mem.hat = (street ? mem.wears.hat : p.hat) ?? 0x1d2b52; mem.skin = (street ? mem.wears.skin : p.skin) ?? 0xe2a77a; // easy.js. Kept here: p is the caller's, who uses it again
    const near = street && !plain && nD < DRESSED && away < (mem.kit ? 1.15 : 1) * DRESS * DRESS; if (near) nD++;
    mem.kit = near ? mem.wears.kit : !plain && p.kit && nK < kits ? p.kit : null; if (mem.kit && !near) nK++; // before the board is drawn, which comes first
    const jumped = isNew || (p.x - mem.x) ** 2 + (p.z - mem.z) ** 2 > 36 || frame - mem.seen > 30; // put somewhere else, or not drawn for a while
    const own = (!plain && groundAt && groundAt.o && groundAt.o.lift) || 0, lift = own ? own - kerb : 0; if (!jumped && lift !== mem.lift) mem.kerb -= lift - mem.lift; mem.lift = lift; // a kerb he rides up himself is taken as softly
    mem.kerb += (kerb - mem.kerb) * (jumped ? 1 : 1 - Math.exp(-dtLast * 25)); // up and down a kerb in a few pictures
    if (plain) hill.x = hill.z = 0; const hillX = hill.x, hillZ = hill.z, soon = jumped ? 1 : 1 - Math.exp(-dtLast * 17); mem.hx += (hillX - mem.hx) * soon; mem.hz += (hillZ - mem.hz) * soon; // over a few pictures, because streets meet in edges
    if (jumped) { mem.fall = null; mem.rig.fresh = true; if (mem.rig.walk) resetWalk(mem.rig.walk); }
    const bailing = name === 'bail', downT = bailing ? (p.downT != null ? p.downT / 60 : mem.fall ? mem.fall.t : 0) : 0, left = BAIL_TIME - downT;
    mem.rig.up = bailing && left < FALL.up + 0.15;
    boardGoal(p, name, goal, bailing ? Math.min(1, Math.max(0, left / FALL.up)) : 0, lead);
    const k = 1 - Math.exp(-dtLast * (bailing ? 7 : 11)), s = mem.board;
    if (s[1] > Math.PI || s[1] < -Math.PI) s[1] = 0; if (Math.abs(s[2]) > Math.PI) s[2] = 0; // left over from a flip
    for (let i = 0; i < 7; i++) s[i] += (goal[i] - s[i]) * (jumped || i === 3 || (p.trick && (i === 1 || i === 2)) ? 1 : k);
    if (p.deckAt) s.set(p.deckAt); // a body that knows where its board is (skater/rider.js, beta)
    mem.rig.pitch = p.trick ? 0 : s[1];
    const drawn = (name === 'air' || p.rawSlide) ? (p.slide || 0) : shownSlide(p.slide || 0);
    const size = p.tall || 1, K = SKATER_SCALE * size, rig = mem.rig, atDeck = s[5] + ON_DECK; /* K: his size. The board has its own */ rig.scale = K; rig.coarse = plain;
    // on foot: the steps first, because the body follows its feet
    const asked = p.move === 'wait' && ACTS[p.act] ? ACTS[p.act] : p.move; let act = asked; const show = playing.get(id); if (show && asked) { act = show.name; if ((show.t += dt) > MOVES[show.name].time) playing.delete(id); }
    if (asked || (rig.walk && rig.walk.active)) {
      const w = rig.walk || (rig.walk = createWalk()), b = mem.grown, n0 = typeof p.id === 'number' ? p.id : 0; for (const f in onFoot) onFoot[f] = undefined; Object.assign(onFoot, p); onFoot.move = act; const own = !!p.body, lead1 = own && p.fakie ? -1 : 1; if (own && w.lead && w.lead !== lead1) { w.foot.reverse(); w.phase = (w.phase + 0.5) % 1; } w.lead = lead1; /* one object for all, so nothing of the skater before may stay in it */ q.setFromEuler(e.set(0, -(p.yaw ?? p.h), 0));
      if (own && !w.active) { w.end = lead1; popped = footDown(p) ? 2 : 1; } else popped = 0; if (own) stepAside(w, p);
      stepWalk(w, onFoot, dt, { pop: popped, road: footing(p), scale: K, stance: stanceOf(p) * lead1, fresh: jumped, quick: own ? 3.5 : 1, stride: 0.95 + 0.1 * ((n0 * 7) % 10) / 9, start: (i0) => { if (i0 && w.pop) return endUnder(w, mem, p, size, lead1); const i = lead1 < 0 ? 1 - i0 : i0, a0 = (i ? J.ANKT : J.ANKN) * 3, t0 = (i ? J.TOET : J.TOEN) * 3; byBoard[0] = b[a0] / size; byBoard[1] = b[a0 + 2] / size; byBoard[2] = Math.max(0, (b[a0 + 1] - 0.075) / size); byBoard[3] = Math.atan2(b[t0 + 2] - b[a0 + 2], b[t0] - b[a0]); return byBoard; } });
      if (own) { rig.hold = 'arm'; onFoot.free = onFootFree(mem.foot || (mem.foot = createOnFoot()), p, w, K, HOLDS.arm, dt); }
      stepRig(rig, onFoot, name, dt, drawn);
    } else stepRig(rig, p, name, dt, drawn);
    const eased = mem.easy ? mem.easy(rig, p, dt, drawn) : 0;

    const n = typeof p.id === 'number' ? p.id : nS - 1;
    const hoodie = p.color ?? HOODIES[n % HOODIES.length], pants = p.pants ?? PANTS[n % PANTS.length];
    const wk = rig.walk && rig.walk.active ? rig.walk : null, ow = wk ? rig.onFoot : 0, gy = drawY(p.y + mem.kerb, 0), onBoard = drawY(p.y + mem.kerb, p.air || 0), yy = wk ? onBoard * (1 - ow) + wk.y * ow : onBoard;
    // slope and lean belong to the direction of travel; the board and rider are then turned to s.yaw
    let facing = (p.yaw ?? p.h) + drawnExtra; if (wk) { const to = wk.h + (p.body && p.fakie ? Math.PI : 0) - facing; facing += Math.atan2(Math.sin(to), Math.cos(to)) * ow; }
    const turnedBy = Math.atan2(Math.sin(facing - p.h), Math.cos(facing - p.h));
    // The crowd's rows say nothing of the road (their pitch is always 0), those skating ahead of a flight down a run have no pitch, and a friend's on the older skater say nothing of its tilt to the side: they get it from the ground
    const c1 = Math.cos(p.h), n1 = Math.sin(p.h), along = p.pitch == null || (p.npc !== undefined && !p.pitch) ? Math.atan(c1 * mem.hx + n1 * mem.hz) : drawnPitch(p.pitch || 0), across = p.bank == null ? c1 * mem.hz - n1 * mem.hx : Math.tan(drawnPitch(p.bank));
    const rise = along * (1 - ow); // p.bank: the road rises to his right, and a turn about the way he goes that is above 0 lowers his right: hence the minus. Stretched like the ground is
    q.setFromEuler(e.set(-Math.atan(Math.cos(rise) * across) * (1 - ow), -p.h, rise, 'YZX')).multiply(yawQ.setFromAxisAngle(up, -turnedBy));
    root.compose(pos.set(p.x + (wk ? wk.sx : 0), yy, p.z + (wk ? wk.sz : 0)), q, scl.setScalar(SKATER_SCALE));
    // the wheels stay on the road and only the trucks give; the rider leans from the feet up, a little after the board (mem.rig.lean is a spring; without morePoses it first tips the other way for a moment), about the direction of travel
    const sl = Math.min(1, Math.abs(p.slide || 0) / 0.5) * (name === 'air' ? 0 : 1), most = 0.36 - 0.16 * sl, lean = bailing ? 0 : (1 - ow) * most * Math.tanh((mem.rig.lean + (mem.rig.rich ? 0 : (mem.rig.lean - (p.lean || 0)) * 0.5)) / most);
    dir.set(Math.cos(turnedBy), 0, -Math.sin(turnedBy));
    body.makeRotationAxis(dir, p.body ? 0 : lean * (1 - eased)).multiply(leanM.makeRotationY(-s[0]));

    // board: the feet are placed on it, so it takes no part in the hang
    // p.tilt (the new skater): how far the trucks let the deck lean for the turn it makes. The wheels stay flat on the road, and their axles turn into it
    // The realistic skater's simulation (p.bio) works the deck out by itself, to the right of its nose, in slides and in switch too: it is drawn as it is, and his body's lean adds nothing. Off the wheels (no p.bio) it is still his board, hence mem.real
    if (p.bio) mem.real = true; const real = !!mem.real, roll = bailing ? 0 : real ? p.tilt || 0 : (p.tilt || 0) * Math.cos(turnedBy); if (roll) { local.compose(pos.set(s[4], s[5], s[6]), q.setFromEuler(e.set(s[3], -s[2], s[1], 'YZX')), scl.set(1, 1, 1)); level.multiplyMatrices(root, local); }
    local.compose(pos.set(s[4], s[5] + TILT_LIFT * Math.abs(Math.sin(roll)), s[6]), q.setFromEuler(e.set(s[3] + (bailing || real ? 0 : 0.22 * lean * Math.cos(turnedBy)) + roll, -s[2], s[1], 'YZX')), scl.set(1, 1, 1));
    board.multiplyMatrices(root, local); steered = roll;
    if (!wk && !p.bare) drawBoard(mem, p, plain);

    // joints to the scene. Feet stay with the board, the body above them leans, and nothing goes through the road
    const feet = 1 - ow, j = grow(mem.rig.j, size, s[4] * feet, atDeck * feet, s[6] * feet, feet === 1 && !bailing && !(p.air > 0), mem.grown);
    for (let i = 0; i < JOINTS; i++) {
      a.set(j[i * 3], j[i * 3 + 1], j[i * 3 + 2]); b.copy(a).applyMatrix4(body); a.lerp(b, Math.min(1, Math.max(0, (a.y - 0.2) / 0.3)));
      a.y = Math.max(a.y, 0.03 - Math.max(0, p.air || 0)); a.applyMatrix4(root); world[i * 3] = a.x; world[i * 3 + 1] = a.y; world[i * 3 + 2] = a.z;
    }
    if (wk && !p.bare) { carry(wk, p, mem, world, p.body ? wk.h : facing, p.body ? 'arm' : rig.hold, K); drawBoard(mem, p, plain); }
    if (p.fallen) thrown(mem, p, K, gy, jumped); else mem.thrown = null;
    if (bailing && !mem.fall && !jumped && !p.fallen) {
      const vx = p.vx ?? Math.cos(p.h) * p.speed, vz = p.vz ?? Math.sin(p.h) * p.speed; simV.x = vx; simV.z = vz; simV.y = p.air > 0.05 ? (p.vAir || 0) : (roadAt(p)(p.x + vx * 0.05, p.z + vz * 0.05) - roadAt(p)(p.x, p.z)) / 0.05;
      mem.fall = startFall(mem.joints, simV, K, n, stanceOf(p));
    }
    if (mem.fall) {
      const f = mem.fall; sim.x = p.x; sim.z = p.z; sim.vx = p.vx || 0; sim.vz = p.vz || 0;
      if (bailing) stepFall(f, sim, world, fallOn(p, mem.kerb), dtLast); else f.left += dtLast;
      const mix = bailing ? ease01(1 - left / FALL.up) : ease01((f.done || 0) + f.left / 0.4); if (bailing) f.done = Math.max(0, Math.min(1, 1 - left / FALL.up));
      if (mix > 0) { for (let i = 0; i < world.length; i++) world[i] = f.at[i] + (world[i] - f.at[i]) * mix; if (mix < 1) tieBones(world, f.len, K, 3); } else world.set(f.at);
      if (mix < 1) tameLimbs(world, stanceOf(p)); // whatever the tumble did, the drawn joints bend like a person's
      if (!bailing && mix >= 1) mem.fall = null;
    }
    holdCamera(mem, p, world, K, !bailing && !wk && !p.fallen, jumped);
    mem.lag = 0; mem.plain = plain; mem.name = name; mem.facing = facing; mem.py = yy; mem.sy = drawY(p.y, p.air || 0); mem.scale = K; mem.joints.set(world); mem.speed = p.speed; mem.seen = frame; mem.pushHold = pushHold; mem.state = p.state; mem.x = p.x; mem.z = p.z;
    if (plain) simple(world, mem, p, name); else figure(world, mem, p, name, facing, hoodie, pants, away, jumped);
    shade(p, facing, wk ? yy : gy, hillX, hillZ, plain || wk || p.bare || bailing || p.fallen || p.air > 0.45 || p.trick ? null : board);
    if (!ghost) drift(p, 0.3, 0.26, WHEELS);
    if (!ghost) lines(id, p, facing);
  }
  /* A fall the simulation worked out itself (skater/tumble.js): p.fallen = { j: 17 joints in m from where he is (p.x, the road, p.z), k: 1 that is all of him, 0 he stands as posed }. Whatever he was drawn as before goes over into it in a moment. */
  const tossed = new Float32Array(JOINTS * 3), posed = new Float32Array(JOINTS * 3);
  const HANGS = [[J.HIPS, J.CHEST], [J.HIPS, J.HIPN], [J.HIPS, J.HIPT], [J.CHEST, J.HEAD], [J.CHEST, J.SHN], [J.CHEST, J.SHT], [J.HIPN, J.KNEEN], [J.HIPT, J.KNEET], [J.KNEEN, J.ANKN], [J.KNEET, J.ANKT], [J.ANKN, J.TOEN], [J.ANKT, J.TOET], [J.SHN, J.ELBN], [J.SHT, J.ELBT], [J.ELBN, J.HANDN], [J.ELBT, J.HANDT]];
  /** d (unit) turned the share f of the way to e (unit). */
  function swing(d, e, f) {
    const c = Math.max(-1, Math.min(1, d.dot(e))), g = Math.acos(c) * f; if (g < 1e-4) return f > 0.999 ? d.copy(e) : d; const X = Y.copy(e).addScaledVector(d, -c); if (X.lengthSq() < 1e-6) X.set(-d.z, 0, d.x).addScaledVector(d, 0); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize();
    return d.multiplyScalar(Math.cos(g)).addScaledVector(X, Math.sin(g)).normalize();
  }
  /* From one body into another bone by bone: each turns from where it was drawn last toward where it goes, by the share of the way that is left, so none jumps or gets shorter. Going into a fall, he moves along with it as well. */
  const turnQ = new THREE.Quaternion();
  function thrown(mem, p, K, gy, jumped) {
    const { j, k } = p.fallen; posed.set(world); for (let i = 0; i < JOINTS * 3; i += 3) { const x = j[i] * K, z = j[i + 2] * K; tossed[i] = p.x + x; tossed[i + 1] = gy + mem.hx * x + mem.hz * z + j[i + 1] * K; tossed[i + 2] = p.z + z; }
    let m = mem.thrown; const fresh = !m || jumped || k > m.k + 0.05; if (!m) m = mem.thrown = { in: jumped ? 1 : 0, k: 1, hips: v(), dir: HANGS.map(() => v()), goal: HANGS.map(() => v()), root: v(), of: null, len: HANGS.map(() => 0) };
    const take = (o, from, x, y, z) => { m.hips.set(from[0] - x, from[1] - y, from[2] - z); HANGS.forEach(([q, r], i) => { jointAt(m.dir[i], from, r).sub(jointAt(b, from, q)); m.len[i] = m.dir[i].length() || 1e-5; m.dir[i].divideScalar(m.len[i]); }); };
    if (fresh) { if (m.in < 1) take(m, mem.joints, mem.x, mem.sy, mem.z); else { take(m, tossed, p.x, gy, p.z); m.k = 1; } }
    const to = k < 1 ? posed : tossed, was = m.in; m.in = Math.min(1, m.in + dtLast / 0.25); let f = 1;
    if (k < 1) { if (m.k <= 0) f = 1; else f = 1 - k / m.k; } else f = was < 1 ? (m.in - was) / (1 - was) : 1; m.k = k;
    a.set(to[0] - p.x, to[1] - gy, to[2] - p.z); const along = m.of === to && !fresh && k >= 1; if (along) m.hips.add(a).sub(m.root); m.root.copy(a); m.of = to; m.hips.lerp(a, f); world[0] = p.x + m.hips.x; world[1] = gy + m.hips.y; world[2] = p.z + m.hips.z;
    HANGS.forEach(([q, r], i) => { jointAt(a, to, r).sub(jointAt(b, to, q)); const l = a.length() || 1e-5; a.divideScalar(l); if (along) m.dir[i].applyQuaternion(turnQ.setFromUnitVectors(m.goal[i], a)); m.goal[i].copy(a); swing(m.dir[i], a, f); m.len[i] += (l - m.len[i]) * f; const d = m.dir[i], n = m.len[i], Q = q * 3, R = r * 3; world[R] = world[Q] + d.x * n; world[R + 1] = world[Q + 1] + d.y * n; world[R + 2] = world[Q + 2] + d.z * n; });
    if (f < 1) for (let i = 0; i < JOINTS * 3; i += 3) world[i + 1] = Math.max(world[i + 1], gy + mem.hx * (world[i] - p.x) + mem.hz * (world[i + 2] - p.z) + 0.03 * K);
  }
  /* filming: the hand on the side of whoever is being filmed holds a small camera out toward them. p.filming = { x, y, z } of them, true metres; unseen: this is the picture
     the camera itself takes, so it is not in it. Only the drawn joints move */
  const HOLD = 0.47, aimV = v(), shoulder = v(), chestV = v(), handV = v(), elbowV = v();
  function holdCamera(mem, p, w, K, free, jumped) {
    const f = p.filming, want = f && free ? 1 : 0; if (!want && !(mem.hold > 0.01)) { mem.hold = 0; return; }
    if (f) mem.aim = Object.assign(mem.aim || {}, { x: f.x, y: drawY(f.y, f.air || 0) + 0.9 * K, z: f.z, unseen: !!f.unseen }); const t = mem.aim; jointAt(chestV, w, J.CHEST); aimV.set(t.x - chestV.x, t.y - chestV.y, t.z - chestV.z).normalize();
    const lean = (w[J.SHN * 3] - w[J.SHT * 3]) * aimV.x + (w[J.SHN * 3 + 2] - w[J.SHT * 3 + 2]) * aimV.z, nose = mem.holdN === undefined || jumped ? lean > 0 : lean > 0.12 * K ? true : lean < -0.12 * K ? false : mem.holdN; // which shoulder is nearer; it takes some turning to change hands
    if (nose !== mem.holdN && (jumped || !(mem.hold > 0.05))) mem.holdN = nose; const to1 = nose === mem.holdN ? want : 0; // the arm comes in before the other one goes out
    mem.hold = jumped ? to1 : (mem.hold || 0) + (to1 - (mem.hold || 0)) * (1 - Math.exp(-dtLast * 7)); const k = ease01(mem.hold), [E, H] = mem.holdN ? [J.ELBN, J.HANDN] : [J.ELBT, J.HANDT];
    jointAt(shoulder, w, mem.holdN ? J.SHN : J.SHT); aimV.set(t.x - shoulder.x, Math.max(-6, Math.min(6, t.y - shoulder.y)), t.z - shoulder.z).normalize(); const gap = Math.hypot(t.x - shoulder.x, t.z - shoulder.z) / K, reach = Math.max(0.18, Math.min(HOLD, (gap - 0.9) * 0.4)); handV.copy(shoulder).addScaledVector(aimV, reach * K); // drawn in when they are very near
    const up1 = BONE.upper * K, d = reach * K, along = (up1 * up1 - (BONE.fore * K) ** 2 + d * d) / (2 * d), off = Math.sqrt(Math.max(0, up1 * up1 - along * along)); Y.set(0, -1, 0).addScaledVector(aimV, aimV.y).normalize(); elbowV.copy(shoulder).addScaledVector(aimV, along).addScaledVector(Y, off); // the elbow hangs
    jointAt(a, w, E).lerp(elbowV, k); w[E * 3] = a.x; w[E * 3 + 1] = a.y; w[E * 3 + 2] = a.z; jointAt(a, w, H).lerp(handV, k); w[H * 3] = a.x; w[H * 3 + 1] = a.y; w[H * 3 + 2] = a.z;
    const at0 = mem.lens || (mem.lens = { x: 0, y: 0, z: 0 }); at0.x = a.x + aimV.x * 0.13 * K; at0.y = a.y + (aimV.y * 0.13 + 0.07) * K; at0.z = a.z + aimV.z * 0.13 * K;
    if (t.unseen || mem.plain || k < 0.3) return; a.addScaledVector(up, 0.07 * K); drawCamera(a, aimV, K);
  }
  /* a small camera at `spot`, looking along `way` */
  function drawCamera(spot, way, K) {
    Z.crossVectors(way, up).normalize(); Y.crossVectors(Z, way); basis.makeBasis(way, Y, Z); q.setFromRotationMatrix(basis);
    local.compose(b.copy(spot).addScaledVector(way, 0.05 * K), q, scl.set(0.1 * K, 0.1 * K, 0.13 * K)); push(P.grip, null, local, 0x15171c); local.compose(b.addScaledVector(way, 0.06 * K), q, scl.set(0.05 * K, 0.06 * K, 0.06 * K)); push(P.grip, null, local, 0x8fa6bd);
  }
  /* His shadow, flat on the road however that tilts: a wide soft one of him, and under a board on its wheels a narrow dark one as long as the deck, on the side it leans to; it shrinks away as he pops. hx, hz: how steeply the road is drawn there, 0 for those far off; under: the board, where there is one on the road */
  const roadN = v(), lieQ = new THREE.Quaternion();
  function shade(p, facing, gy, hx = 0, hz = 0, under = null) {
    if (ghost || eye.on && (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 > (2 * FAR) ** 2) return;
    const fade = Math.max(0.35, 1 - (p.air || 0) / 4), sc = SKATER_SCALE / ENTITY_SCALE;
    roadN.set(-hx, 1, -hz).normalize();
    lieQ.setFromUnitVectors(up, roadN); q.copy(lieQ).multiply(yawQ.setFromAxisAngle(up, -facing));
    local.compose(pos.set(p.x, gy, p.z).addScaledVector(roadN, 0.05), q, scl.set(1.5 * fade * sc, 1, 0.9 * fade * sc));
    push(shadows, null, local, 0xffffff);
    if (!under) return;
    const low = SKATER_SCALE * Math.max(0, 1 - (p.air || 0) / 0.45), o = under.elements, nose = Math.atan2(o[2], o[0]), side = a.set(o[4], o[5], o[6]).normalize().addScaledVector(roadN, -a.dot(roadN)); // the way its top leans, along the road
    q.copy(lieQ).multiply(yawQ.setFromAxisAngle(up, -nose));
    local.compose(pos.set(o[12], 0, o[14]).addScaledVector(side, 0.12), q, scl.set(1.2 * low, 1, 0.36 * low)); const n = local.elements; n[13] = gy - ((n[12] - p.x) * roadN.x + (n[14] - p.z) * roadN.z) / roadN.y + 0.03;
    push(shadows, null, local, 0xffffff);
  }

  /* the board, from `board` in the scene */
  function drawBoard(mem, p, plain) {
    const under = steered ? level : board, turned = Math.atan(Math.sin(steered)); steered = 0;
    mem.boardAt.copy(board); if (plain) return; const deck = p.deck ?? 0xefe6cf; if (mem.kit) { own1.board(mem.kit, board, under, turned, deck, mem.real, p.rolls, p.wood, p.bent || 0); return; }
    box(P.deck, board, 0, 0, 0, 0.66, 0.03, 0.23, deck);
    box(P.grip, board, 0, 0.019, 0, 0.65, 0.008, 0.21, 0x20242c);
    for (const sx of [-1, 1]) {
      box(P.tails, board, sx * 0.38, 0.022, 0, 0.13, 0.03, 0.23, deck, 0, 0, sx * 0.35);
      for (const sz of [-1, 1]) box(P.wheels, under, sx * 0.27 + sz * Math.sin(turned) * sx * -0.11, -0.055, sz * 0.11, 0.09, 0.09, 0.05, 0xffffff, 0, -sx * turned);
    }
  }
  /* bring the board from the road (where `board` already has it) to where its rider holds it, by w.carry. Leaves it in `board` */
  const from = v(), to = v(), fromQ = new THREE.Quaternion(), toQ = new THREE.Quaternion();
  /** fromQ turned by the share k of what is between it and toQ. On the road and in the hand are about half a turn apart, so the shorter way round can change on the way: it is chosen while he holds the board, or as he takes it, and kept (mem.way). */
  function turnOver(mem, k) {
    toQ.premultiply(yawQ.copy(fromQ).invert()); const way = mem.way; if (way && k < 1 ? toQ.dot(way) < 0 : toQ.w < 0) toQ.set(-toQ.x, -toQ.y, -toQ.z, -toQ.w); (way || (mem.way = new THREE.Quaternion())).copy(toQ);
    const n = Math.hypot(toQ.x, toQ.y, toQ.z), half = Math.atan2(n, toQ.w) * k, f = n > 1e-6 ? Math.sin(half) / n : 0; return fromQ.multiply(toQ.set(toQ.x * f, toQ.y * f, toQ.z * f, n > 1e-6 ? Math.cos(half) : 1));
  }
  function carry(w, p, mem, joints, facing, name, K) {
    const stance = stanceOf(p), hold = HOLDS[name]; if (name === 'arm') { underArm(w, p, mem, joints, facing, K, -stance * w.end); return; }
    if (w.carry <= 0) { mem.way = null; return; } const c0 = Math.cos(facing), n0 = Math.sin(facing), side = -stance, k = ease01(w.carry); // the hand that carries is the one that is at the back of the board
    const put = (o, d) => o.set(c0 * d[0] - n0 * d[2] * side, d[1], n0 * d[0] + c0 * d[2] * side);
    put(X, hold.nose).normalize(); put(Y, hold.grip); Y.addScaledVector(X, -X.dot(Y)).normalize(); Z.crossVectors(X, Y); toQ.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
    if (hold.body) { put(to, hold.body).multiplyScalar(K); to.x += (w.foot[0].x + w.foot[1].x) / 2; to.z += (w.foot[0].z + w.foot[1].z) / 2; to.y += w.y; } else { put(to, hold.at).multiplyScalar(SKATER_SCALE); a.set(joints[J.HANDT * 3], joints[J.HANDT * 3 + 1], joints[J.HANDT * 3 + 2]); to.add(a); to.y = Math.max(to.y, w.y + 0.47 * SKATER_SCALE * Math.abs(X.y)); }
    board.decompose(from, fromQ, scl); from.lerp(to, k); from.y += Math.sin(Math.PI * k) * 0.06 * SKATER_SCALE; board.compose(from, turnOver(mem, k), scl.setScalar(SKATER_SCALE));
  }
  /* under his arm, and on the way there: carry.js */
  let popped = 0; const rolledTo = [0, 0, 0];
  const setBoard = (h, end) => { X.set(...h.x).multiplyScalar(end); Y.set(...h.y); Z.crossVectors(X, Y); board.makeBasis(X, Y, Z).scale(scl.setScalar(SKATER_SCALE)).setPosition(h.at[0], h.at[1], h.at[2]); };
  /** While he presses the board up he stands beside it, away from the hand that takes it. */
  function stepAside(w, p) { const m1 = w.active && w.pop ? aside(w) * SKATER_SCALE * stanceOf(p) * w.end : 0; w.sx = -Math.sin(w.h) * m1; w.sz = Math.cos(w.h) * m1; }
  /** The end of the board under the foot that presses it, as walk.js asks for it: from where that foot was when he began. */
  function endUnder(w, mem, p, size, lead) {
    const b = mem.grown; if (!w.s0) { const i = lead < 0 ? 0 : 1, a0 = (J.ANKN + i) * 3, t0 = (J.TOEN + i) * 3; w.s0 = [b[a0] / size, b[a0 + 2] / size, (b[a0 + 1] - 0.075) / size, Math.atan2(b[t0 + 2] - b[a0 + 2], b[t0] - b[a0])]; }
    const s0 = w.s0, k = w.pop > 1 ? ease01(1 - w.wait / 0.2) : ease01(w.q / 0.6), e1 = onEnd(sizeOf(mem.kit, w.end), w.q), side = -stanceOf(p) * w.end, turn = (lead < 0 ? Math.PI : 0) + side * 0.7 - s0[3];
    byBoard[0] = s0[0] + ((e1[0] + rolled(w)) * lead / size - s0[0]) * k; byBoard[1] = s0[1] * (1 - k); byBoard[2] = s0[2] + (e1[1] / size - s0[2]) * k + 0.05 * Math.sin(Math.PI * k); byBoard[3] = s0[3] + Math.atan2(Math.sin(turn), Math.cos(turn)) * k; return byBoard;
  }
  function underArm(w, p, mem, joints, heading, K, side) {
    const B = sizeOf(mem.kit, w.end), S = SKATER_SCALE; let from = null, e0 = board.elements; const g0 = { at: [e0[12], e0[13], e0[14]], x: [e0[0], e0[1], e0[2]].map((v) => (v / S) * w.end), y: [e0[4] / S, e0[5] / S, e0[6] / S] };
    if (w.pop && w.k0 <= 1 && (w.q > 0 || w.carry > 0)) { // still on the road, rolling on beside him, on whatever slope it is
      const road = footing(p), c = Math.cos(w.h), n = Math.sin(w.h), m1 = rolled(w) * S, x = p.x + c * m1, z = p.z + n * m1, r = B.axle * S, hi = road(x + c * r, z + n * r), lo = road(x - c * r, z - n * r), l = Math.hypot(2 * r, hi - lo); rolledTo[0] = x; rolledTo[1] = (hi + lo) / 2; rolledTo[2] = z;
      from = pressed(B, w.q, [(c * 2 * r) / l, (hi - lo) / l, (n * 2 * r) / l], rolledTo); const k = ease01(w.q / 0.4); for (let i = 0; i < 3; i++) { from.at[i] = g0.at[i] + (from.at[i] - g0.at[i]) * k; }
    }
    if (w.carry <= 0) { if (from) setBoard(from, w.end); return; }
    const lifts = !w.pop || !from, down = !popping(w), h = held(joints, heading, side, w.end, K, B, down ? w.k0 : w.carry, lifts ? null : from, w.y); let k = 1, off = 0, hand = lifts ? ease01((w.carry - 0.4) / 0.5) : ease01(w.carry / CATCH / 0.55);
    if (lifts || down) { k = ease01(w.carry / (down ? w.k0 : 1)); off = ease01((0.93 - k) / 0.39); hand = Math.min(hand, 1 - off); } // off: his hand lets go, and away from the board, not through it
    setBoard(h, w.end);
    if (k < 1) { toQ.setFromRotationMatrix(basis.extractRotation(board)); fromQ.setFromRotationMatrix(basis.makeBasis(X.set(...g0.x).multiplyScalar(w.end).normalize(), Y.set(...g0.y).normalize(), Z.crossVectors(X, Y))); to.set(...h.at); from1.set(...g0.at).lerp(to, k); const b1 = Math.sin(Math.PI * k) * 0.16 * K; from1.x += h.F.out[0] * b1; from1.y += 0.04 * b1; from1.z += h.F.out[2] * b1; board.compose(from1, fromQ.slerp(toQ, k), scl.setScalar(S)); e0 = board.elements; const on = { at: [e0[12], e0[13], e0[14]], x: [e0[0], e0[1], e0[2]].map((q) => (q / S) * w.end), y: [e0[4] / S, e0[5] / S, e0[6] / S], g: h.g, over: h.over }; const was = holdAt(h, B, side); h.hand = holdAt(on, B, side).map((q, i) => q + h.hand[i] - was[i] + h.F.out[i] * 0.86 * K * off * (lifts ? 1 : w.k0)); h.y = on.y; }
    reach(joints, h.F, h.hand, K, hand, h.y.map((q) => -q));
  }
  const from1 = v(), popping = (w) => w.was > 0;
  /* a distant skater: eleven boxes from the same joints */
  function simple(w, mem, p, name) {
    for (let i = 0; i < JOINTS; i++) jointAt(at[i], w, i);
    const n = typeof p.id === 'number' ? p.id : 0, K = mem.scale, top = p.color ?? HOODIES[n % HOODIES.length], legs = p.pants ?? PANTS[n % PANTS.length];
    out.subVectors(at[J.SHN], at[J.SHT]).normalize(); spine.subVectors(at[J.CHEST], at[J.HIPS]).normalize(); a.copy(at[J.HIPS]).addScaledVector(spine, -0.08 * K); b.copy(at[J.CHEST]).addScaledVector(spine, 0.1 * K); bone(far, a, b, 0.22 * K, 0.38 * K, top, out);
    for (const [hip, knee, ank] of LEGS) { bone(far, at[hip], at[knee], 0.16 * K, 0.16 * K, legs); bone(far, at[knee], at[ank], 0.13 * K, 0.13 * K, legs); }
    bone(far, at[J.SHN], at[J.ELBN], 0.11 * K, 0.11 * K, top); bone(far, at[J.ELBN], at[J.HANDN], 0.09 * K, 0.09 * K, top); bone(far, at[J.SHT], at[J.ELBT], 0.11 * K, 0.11 * K, top); bone(far, at[J.ELBT], at[J.HANDT], 0.09 * K, 0.09 * K, top);
    a.copy(at[J.HEAD]); a.y -= 0.11 * K; b.copy(at[J.HEAD]); b.y += 0.13 * K; bone(far, a, b, 0.23 * K, 0.23 * K, mem.hat);
    box(far, mem.boardAt, 0, 0, 0, 0.84, 0.05, 0.23, p.deck ?? 0xefe6cf);
  }

  /* the figure, from its joints alone, so a pose and a fall are drawn the same way */
  const at = Array.from({ length: JOINTS }, v), fwd = v(), out = v(), spine = v(), look = v(), mid = v(), low = v(), roomy = new Float64Array(3 * JOINTS), gripped = [0, 0], toBoard = new THREE.Matrix4(), palm = v();
  /* how much each hand holds the board, 0..1, by how near to it it is while he grabs */
  function holds(w, mem, p) { gripped[0] = gripped[1] = 0; if (!p.grab) return null; toBoard.copy(mem.boardAt).invert(); for (let i = 0; i < 2; i++) { jointAt(palm, w, J.HANDN + i); palm.applyMatrix4(toBoard); const d = Math.hypot(Math.max(0, Math.abs(palm.x) - 0.45), palm.y, Math.max(0, Math.abs(palm.z) - 0.12)); gripped[i] = 1 - ease01((d - 0.12) / 0.1); } return gripped; }
  function figure(w, mem, p, name, facing, hoodie, pants, away = 0, jumped = false) {
    const K = mem.scale, SKIN = mem.skin, kit = mem.kit, suit = kit && kit.top === 'suit', ends = kit && !suit ? (mem.endsOf === kit ? mem.ends : (mem.endsOf = kit, mem.ends = endsOf(kit.top, kit.legs, mem.form = formOf(kit)))) : null, shins = ends && ends.leglen < (fabric ? 1.7 : 1.3) ? SKIN : null, sleeves = ends && ends.sleeves < (fabric ? 1.75 : 1.2) ? SKIN : null, /* how long his clothes are says what of him is bare */ gloves = (kit && kit.gloves) ?? SKIN, G = kit ? own1.shapes() : P; if (suit) pants = hoodie; const cloth1 = !!(wear && kit && !suit) && wear.takes(p.id ?? 'me', kit, away); if (cloth1) { roomy.set(w); makeRoom(w = roomy, mem.fall || mem.thrown ? null : mem.rig.bow, stanceOf(p), K, mem.sy, { by: mem.roomBy ||= new Float64Array(51), k: jumped ? 1 : 1 - Math.exp(-dtLast / 0.07), turn: facing }, holds(w, mem, p)); } for (let i = 0; i < JOINTS; i++) jointAt(at[i], w, i);
    const worn = cloth1 && !mem.easy && clothe(w, mem, p, away, hoodie, pants, jumped), shirt = worn && (kit.top === 'open' || ends.toplen > -0.3), bareNeck = worn && ends.neck.skin && kit.top !== 'open', T = worn ? (shirt ? (kit.legfit === 'fitted' && ends.rise > 0.5 ? 0.7 : 0.74) : 0.6) : 1, LOW = worn ? (shirt ? Math.max(-0.02, ends.rise * 0.24 - (kit.legfit === 'fitted' ? (ends.rise > 0.5 ? 0.012 : 0.02) : 0.058)) : 0.12) : 0.05, belly = shirt && kit.top !== 'open' ? (kit.fit === 'fitted' ? 0.82 : 0.92) : T, HIGH = worn ? (kit.top === 'open' ? (ends.neck.hood ? 0.015 : 0.045) : bareNeck ? 0.085 : sleeves ? 0.035 : 0) : 0.09, A = worn ? (sleeves === null ? 0.5 : 0.9) : 1; const midriff = shirt && kit.top !== 'open' && mem.form.hem === 'raw'; if (shirt) hoodie = midriff ? SKIN : 0xe4e2dc; /* nothing under a top somebody cut short, and he is narrowest where the halves of his back meet */ const chest = bareNeck ? SKIN : hoodie, wideUp = bareNeck ? 0.6 : T; // under cloth the body is slimmer; under an open jacket, a shirt
    const L = (from, to, w0, hex, mesh = G.limbs) => bone(mesh, at[from], at[to], w0 * K, w0 * K, hex);
    const part = (from, to, u, w0, hex) => bone(G.limbs, a.copy(at[from]).lerp(at[to], u), at[to], w0 * K, w0 * K, hex); // in clothes of cloth only what can be seen at the hem: what isn't there can't come through
    for (const [hip, knee, ank, toe] of LEGS) {
      if (!worn) { L(hip, knee, suit ? 0.17 : 0.185, pants); L(knee, ank, shins === null ? (suit ? 0.13 : 0.145) : 0.115, shins ?? pants); }
      else if (shins === null) { const f = mem.form, sock = f.ankles !== 'open' || f.legfit === 'fitted' || ends.leglen < 1.9; part(knee, ank, sock ? 0.74 : 0.45, sock ? 0.088 : 0.075, sock ? SOCK : pants); } /* a leg that ends above the shoe shows a sock */ else { if (ends.leglen < 1.15) part(hip, knee, Math.max(0.1, ends.leglen - 0.4), 0.105, SKIN); part(knee, ank, Math.max(0, ends.leglen - 1.1), 0.115, SKIN); }
      if (kit) own1.leg(kit, at[hip], at[knee], at[ank], K, pants, shins !== null && !worn, worn ? 0.045 : 0);
      a.copy(at[toe]).sub(at[ank]).normalize(); b.copy(at[ank]).addScaledVector(a, -0.05 * K); b.y -= 0.02 * K; c.copy(at[toe]).addScaledVector(a, 0.03 * K); // the shoe, heel to toe
      Z.copy(up); bone(G.shoes, b, c, 0.105 * K, 0.095 * K, (kit && kit.shoes) ?? 0xf2f2f2, up);
    }
    // the back: across the shoulders, and up from the hips
    out.subVectors(at[J.SHN], at[J.SHT]).normalize(); spine.subVectors(at[J.CHEST], at[J.HIPS]).normalize();
    const bow = mem.fall || mem.thrown ? null : mem.rig.bow;
    if (bow) { // a back that bends in the middle: two halves that overlap there
      fwd.crossVectors(spine, out).multiplyScalar(stanceOf(p)).normalize(); mid.copy(at[J.HIPS]).add(at[J.CHEST]).multiplyScalar(0.5).addScaledVector(out, bow[0] * K).addScaledVector(fwd, bow[1] * K); Z.subVectors(mid, at[J.HIPS]).normalize(); spine.subVectors(at[J.CHEST], mid).normalize();
      a.copy(at[J.HIPS]).addScaledVector(Z, LOW * K); b.copy(mid).addScaledVector(Z, (midriff ? 0.025 : 0.09) * K); low.copy(Z); bone(G.torso, midriff ? b : a, midriff ? a : b, (midriff ? 0.188 : 0.235 * belly) * K, (midriff ? 0.3 : 0.4 * Math.min(belly, 0.84)) * K, hoodie, out);
      a.copy(mid).addScaledVector(spine, (midriff ? -0.04 : -0.09) * K); b.copy(at[J.CHEST]).addScaledVector(spine, HIGH * K); bone(G.torso, a, b, (midriff ? 0.2 : 0.25 * wideUp) * K, (midriff ? 0.33 : 0.45 * wideUp) * K, chest, out);
    } else { low.copy(spine); if (bareNeck) { a.copy(at[J.CHEST]).addScaledVector(spine, -0.12 * K); b.copy(at[J.CHEST]).addScaledVector(spine, HIGH * K); bone(G.torso, a, b, 0.25 * K * wideUp, 0.45 * K * wideUp, SKIN, out); } a.copy(at[J.HIPS]).addScaledVector(spine, (shirt ? LOW : 0.10) * K); b.copy(at[J.CHEST]).addScaledVector(spine, (bareNeck ? -0.1 : HIGH) * K); bone(G.torso, a, b, 0.25 * K * T, 0.45 * K * T, hoodie, out); }
    c.subVectors(at[J.HIPN], at[J.HIPT]).normalize(); a.copy(at[J.HIPS]).addScaledVector(low, -0.10 * K); b.copy(at[J.HIPS]).addScaledVector(low, 0.16 * K); if (!worn) bone(G.hips, a, b, 0.235 * K, 0.35 * K, pants, c); // trousers of cloth have a seat of their own
    const arm = (sleeves === null ? 0.135 : 0.105) * A, fore = sleeves === null ? 0.115 * (worn ? 0.72 : 1) : 0.095 * A, armC = sleeves ?? (worn ? p.color ?? hoodie : hoodie);
    for (const [sh, elb, hand] of [[J.SHN, J.ELBN, J.HANDN], [J.SHT, J.ELBT, J.HANDT]]) if (!worn) { L(sh, elb, arm, armC); L(elb, hand, fore, armC); } else if (sleeves === null) part(elb, hand, 0.45, fore, armC); else { if (ends.sleeves < 1.1) part(sh, elb, Math.max(0, ends.sleeves - 0.44), arm, armC); bone(G.bare, a.copy(at[elb]).lerp(at[hand], Math.max(0, ends.sleeves - 1.2)), at[hand], fore * K, fore * K, armC); }

    // the raised hand of the blocking gesture is the front one
    const gesture = name === 'block' ? gestureOf(p) || 'palm' : null, front = p.fakie ? J.HANDT : J.HANDN;
    fwd.crossVectors(spine, out).multiplyScalar(stanceOf(p)).normalize(); // out of the chest
    for (const [elb, hand] of ARMS) {
      Y.subVectors(at[hand], at[elb]).normalize(); a.copy(at[hand]).addScaledVector(Y, 0.02 * K);
      if (hand === front && gesture) { b.copy(a); b.y += 0.17 * K; a.y -= 0.02 * K; bone(G.hands, a, gesture === 'palm' ? b : c.copy(a).addScaledVector(up, 0.1 * K), 0.05 * K, 0.13 * K, gloves, out, 0); if (gesture === 'finger') { a.y += 0.08 * K; b.y += 0.05 * K; bone(G.finger, a, b, 0.035 * K, 0.035 * K, gloves, out, 0); } } else { b.copy(a).addScaledVector(Y, 0.1 * K); a.addScaledVector(Y, -0.03 * K); bone(G.hands, a, b, 0.07 * K, 0.095 * K, gloves, out, 0); }
    }
    // head: the eyes on the road, or wherever the fall leaves them
    const limp = mem.thrown ? p.fallen.k : mem.fall ? Math.max(0, 1 - (mem.fall.left || 0) * 3) : 0, face = facing + mem.rig.face; look.set(Math.cos(face), -0.12, Math.sin(face)); if (limp) look.lerp(fwd, limp).normalize();
    const crown = mem.fall || mem.thrown ? null : mem.rig.top, cf = Math.cos(facing), sf = Math.sin(facing); if (crown) Y.set(crown[0] * cf - crown[2] * sf, crown[1], crown[0] * sf + crown[2] * cf); else Y.subVectors(at[J.HEAD], at[J.CHEST]).normalize().lerp(up, 0.35 * (1 - limp)).normalize(); X.copy(look).addScaledVector(Y, -look.dot(Y)); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Z.crossVectors(X, Y);
    basis.makeBasis(X, Y, Z); q.setFromRotationMatrix(basis);
    a.copy(at[J.HEAD]).addScaledVector(Y, 0.03 * K).addScaledVector(X, 0.015 * K); local.compose(a, q, scl.set(0.225 * K, 0.26 * K, 0.2 * K)); push(G.head, null, local, SKIN);
    if (kit) { own1.head(kit, a, q, X, Y, K, mem.hat); if (!worn) own1.top(kit, at, spine, out, fwd, K, hoodie); /* after the head: it uses X, Y and q again */ } else {
    a.addScaledVector(Y, 0.025 * K).addScaledVector(X, -0.02 * K); local.compose(a, q, scl.set(0.29 * K, 0.28 * K, 0.255 * K)); push(G.hat, null, local, mem.hat); }
    bone(G.limbs, at[J.CHEST], at[J.HEAD], 0.11 * K, 0.11 * K, SKIN);
  }
  /* his clothes as cloth. The back bends where figure() bends it */
  function clothe(w, mem, p, away, top, legs, jumped) {
    const K = mem.scale, bow = mem.fall || mem.thrown ? null : mem.rig.bow, side = stanceOf(p); mid.copy(at[J.HIPS]).add(at[J.CHEST]).multiplyScalar(0.5);
    if (bow) { out.subVectors(at[J.SHN], at[J.SHT]).normalize(); spine.subVectors(at[J.CHEST], at[J.HIPS]).normalize(); fwd.crossVectors(spine, out).multiplyScalar(side).normalize(); mid.addScaledVector(out, bow[0] * K).addScaledVector(fwd, bow[1] * K); }
    return wear.wear(p.id ?? 'me', mem.kit, w, mid, side, K, p, mem.sy, dtLast, away, top, legs, jumped);
  }
  let inside = null; if (fabric) group.add(sample(THREE, cut(), { position: 3, normal: 3, color: 3, behind: 1 }, { index: true }), sample(THREE, inside = lit({}, '0.045'), { position: 3, normal: 3, uv: 2 }, { index: true, many: true, tint: true })); // for their shaders, before anyone wears them
  const own1 = createKit({ THREE, own, inst: (geo, body) => inst(geo, body && fabric ? (inside ||= lit({}, '0.045')) : cloth, 14 * KITS), soft, limbOf, bone, box, push, local }); // what only a skater with a kit has, up to 13 of one shape each; its shapes are made when the first one is drawn
  const hood = {};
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
    if (p.filming && !p.filming.unseen) { const f = p.filming, h = hoodOf(p, hood); a.set(h.x, h.y - 0.02, h.z); aimV.set(f.x - h.x, drawY(f.y, f.air || 0) + 1.1 - h.y, f.z - h.z).normalize(); drawCamera(a, aimV, ENTITY_SCALE * 1.3); } // the film car's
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
    drift(p, k.len * 0.4, k.width, TYRES);
    if (p.slide) mark(`v${p.id ?? nV}`, p, facing, carWheels[kind], 0.16);
  }

  return {
    group,
    stats: () => ({ skaters: nS + nF, far: nF, vehicles: nV, drawCalls: meshes.filter((x) => x.count > 0).length }),
    /** Play a move of moves.js once, over whatever the skater with this id is doing on foot. */
    play(id, name) { if (MOVES[name] && !MOVES[name].loop) playing.set(id, { name, t: 0 }); },
    moves: Object.keys(MOVES),
    /** The next picture is taken from about here, so who is near is drawn in full at once: for a cut. */
    from(x, z) { eye.x = x; eye.z = z; eye.on = true; },
    strangers(on) { lively = strangers && on; },
    begin() { nS = 0; nF = 0; nK = 0; nD = 0; nV = 0; for (const x of meshes) x.userData.n = 0; wear?.begin(dtLast); },
    /** The weather that moves the clothes (createEntities fabric), as fx.setWeather takes it: { wx, wz, rain }, read every picture; null for a light breeze. */
    setAir(w) { wear?.setAir(w); }, clothesOf: (id) => wear?.of(id), clothesAt: (id) => wear?.at(id) || null, glow: (id, names, amount) => wear?.glow(id, names, amount), hit: (id, ray) => wear?.hit(id, ray) || null,
    skater, vehicle,
    /// The height of the middle of a skater as drawn last, between head and board: low in a slide. NaN when they were not drawn.
    middleOf: (id) => { const m1 = memory.get(id); return m1 ? (m1.joints[J.HEAD * 3 + 1] + 0.12 + Math.min(m1.joints[J.ANKN * 3 + 1], m1.joints[J.ANKT * 3 + 1])) / 2 : NaN; },
    /// How high the head of this skater is over their feet as drawn last, in drawn metres: down in a tuck. NaN when they were not drawn.
    headOf: (id) => { const m1 = memory.get(id); return m1 ? m1.joints[J.HEAD * 3 + 1] - Math.min(m1.joints[J.ANKN * 3 + 1], m1.joints[J.ANKT * 3 + 1]) : NaN; },
    /// Where the lens of the camera in this skater's hand is, in drawn space, or null: see filming in skater().
    lensOf: (id) => { const m1 = memory.get(id); return (m1 && m1.lens) || null; },
    end(dt = 1 / 60) {
      dtLast = Math.min(0.1, Math.max(0, dt)); clock += dtLast; frame++;
      drawFx();
      if (skidNew) { // send only what was written, unless the ring wrapped
        const first = (skidNext - skidNew + SKIDS) % SKIDS;
        for (const at of [skidPos, skidCol]) {
          at.clearUpdateRanges();
          if (first + skidNew <= SKIDS) at.addUpdateRange(first * 6 * at.itemSize, skidNew * 6 * at.itemSize);
          at.needsUpdate = true;
        }
        skidGeo.setDrawRange(0, skidUsed * 6); skidNew = 0;
      }
      for (const x of meshes) {
        x.count = x.userData.n; x.visible = x.count > 0; const u = x.userData.under; if (u) { u.count = x.count; u.visible = x.visible; }
        for (const at of [x.instanceMatrix, x.instanceColor]) { // send only the used part of each buffer
          at.clearUpdateRanges(); at.addUpdateRange(0, x.count * at.itemSize); at.needsUpdate = x.count > 0;
        }
      }
      if (frame % 120 === 0) { wear?.tidy();
        for (const [id, mem] of memory) if (frame - mem.seen > 120) memory.delete(id);
        for (const [key, t] of tracks) if (frame - t.frame > 120) tracks.delete(key);
      }
    },
    /** Read-only copy of an active skater's exact drawn world joints, board-frame rig joints, and board matrix. */
    inspect: (id) => {
      const mem = memory.get(id);
      return mem ? {
        world: mem.joints.slice(),
        rig: mem.rig.j.slice(),
        boardAt: mem.boardAt.clone(),
        bailing: mem.state === STATE.BAIL || !!mem.fall,
        onFoot: !!(mem.rig.walk && mem.rig.walk.active),
      } : null;
    },
    /** Reset cached rigs, skid marks, and pooled smoke/spark particles (used by the animations playground). */
    clear() {
      memory.clear(); tracks.clear(); playing.clear();
      skidUsed = skidNew = skidNext = 0; skidGeo.setDrawRange(0, 0);
      for (const o of pool) o.t = o.life;
      for (const x of meshes) { x.userData.n = 0; x.count = 0; x.visible = false; if (x.userData.under) x.userData.under.visible = false; }
    },
    dispose() {
      scene.remove(group); tracks.clear(); for (const x of meshes) x.dispose(); for (const x of owned) x.dispose(); cars1.dispose(); memory.clear(); wear?.dispose();
    },
  };
}
