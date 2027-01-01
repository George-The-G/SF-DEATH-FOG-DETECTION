/* Time, drawn in the world: while you choose how far to go back (open/rewind.js) you stand along your own way as you were at every moment, coloured by how long ago it is, from now (warm) to the oldest (cold).
   And whoever is outside of time, you or another player online, has a fringe of light around them, a dial turning under their feet, and leaves copies behind while they fly back.
     echoes = createEchoes({ THREE, scene, groundAt, dress }); every frame: begin(); moments(past, sel, dt, { open, look }); aura(p, id, dt); end(dt)
   The light is blended, not added, or it would turn white by day. Every body is drawn twice, first only into depth, so that no limb shines through another. Reads the past, never changes it. */
import { TICK_HZ } from '../core/const.js';
import { picks } from '../core/rewind.js';
import { createEntities } from './entities.js';
import { drawY } from './scale.js';

const TINTS = [[1, 0.62, 0.2], [1, 0.3, 0.52], [0.6, 0.32, 1], [0.16, 0.5, 1], [0.1, 0.85, 0.95]]; // from now to the oldest moment, linear light
/** The colour of a moment, f = 0 now to 1 the oldest. */
export function tintOf(f, out = [0, 0, 0]) { const p = Math.max(0, Math.min(1, f)) * (TINTS.length - 1), i = Math.min(TINTS.length - 2, Math.floor(p)), k = p - i; for (let c = 0; c < 3; c++) out[c] = TINTS[i][c] + (TINTS[i + 1][c] - TINTS[i][c]) * k; return out; }
export const cssTint = (f) => `rgb(${tintOf(f).map((v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2))).join(' ')})`;
const MOST = 34, DIALS = 6, DASHES = 12, WAVE = 0.55, ROWS = 420, STEP = 6; // copies along the way at once; people with a dial, and its dashes; seconds in which the copies run out into the past; points of the line, ticks between two
const TRAIL = { every: 0.04, keep: 7, far: 0.35 }; // copies left behind in flight: seconds between them, how many, metres moved for one

export function createEchoes({ THREE, scene, groundAt, dress = null }) {
  /* the colour comes in times how solid it is, so its brightest part says how solid. Bright at the edges, dark and see-through in the middle */
  const holo = (write) => { const m = new THREE.MeshLambertMaterial({ transparent: true, colorWrite: write }); m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `float solid = max(vColor.r, max(vColor.g, vColor.b)); vec3 tint = vColor / max(solid, .001);
      float rim = pow(1. - min(1., abs(dot(normalize(vViewPosition), normalize(normal)))), 1.5); outgoingLight = mix(tint * .3, tint * 1.15 + vec3(.06), rim); diffuseColor.a = solid * mix(.5, 1., rim);\n#include <opaque_fragment>`); }; return m; };
  const cloth = holo(true), under = holo(false), bodies = createEntities({ THREE, scene, groundAt, morePoses: true, maxSkaters: MOST + 16, maxFar: MOST + 16, maxVehicles: 1, cloth, under, kits: MOST + 16 }); bodies.group.name = 'echoes';

  // @sec: the line on the road
  const N = ROWS * 2 + 80, at = new Float32Array(N * 3), hue = new Float32Array(N * 4), geo = new THREE.BufferGeometry(), posA = new THREE.BufferAttribute(at, 3), hueA = new THREE.BufferAttribute(hue, 4), index = []; geo.setAttribute('position', posA); geo.setAttribute('color', hueA);
  for (let i = 0; i + 1 < ROWS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); for (let k = 0; k < 20; k++) { const o = ROWS * 2 + k * 4; index.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } geo.setIndex(index); // and a stroke across it for every second
  const lineMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }), line = new THREE.Mesh(geo, lineMat); line.name = 'echo-line'; line.frustumCulled = false; line.visible = false; line.renderOrder = 6; scene.add(line);
  let drawn = '', points = 0, size = 1; const c3 = [0, 0, 0], row1 = {}, row2 = {};
  function lay(past) {
    points = Math.min(ROWS, Math.floor((past.last - past.first) / STEP) + 1); const put = (i, s, nx, nz, w) => { const y = drawY(s.y, s.air || 0) + 0.07; at.set([s.x + nx * w, y, s.z + nz * w, s.x - nx * w, y, s.z - nz * w], i * 3); };
    let nx = 0, nz = 1; for (let i = 0; i < ROWS; i++) { const r = past.last - Math.min(i, points - 1) * STEP; past.body(r, row1); past.body(Math.max(past.first, r - STEP), row2); const dx = row1.x - row2.x, dz = row1.z - row2.z, l = Math.hypot(dx, dz); if (l > 0.05) { nx = -dz / l; nz = dx / l; } put(i * 2, row1, nx, nz, 0.035 * size);
      if (i % 10 === 0 && i && i < points && i / 10 <= 20) { const o = ROWS * 2 + (i / 10 - 1) * 4, f = [dx / (l || 1) * 0.03 * size, dz / (l || 1) * 0.03 * size]; put(o, { ...row1, x: row1.x + f[0], z: row1.z + f[1] }, nx, nz, 0.26 * size); put(o + 2, { ...row1, x: row1.x - f[0], z: row1.z - f[1] }, nx, nz, 0.26 * size); } }
    posA.needsUpdate = true;
  }
  function light(past, sel, open) {
    const long = past.last - past.first || 1; hue.fill(0); const put = (o, r, k) => { const age = (past.last - r) / TICK_HZ, full = k * (r > sel ? 0.45 : 1) * Math.max(0.25, 1 - Math.abs(r - sel) / long), a = (full + (k - full) * Math.min(1, (size - 1) / 6)) * Math.max(0, Math.min(1, (open * 24 - age) / 2)); tintOf((past.last - r) / long, c3); hue.set([c3[0], c3[1], c3[2], a], o * 4); };
    for (let i = 0; i < points; i++) { const r = past.last - i * STEP; put(i * 2, r, 0.95); put(i * 2 + 1, r, 0.95); if (i % 10 === 0 && i && i / 10 <= 20) for (let k = 0; k < 4; k++) put(ROWS * 2 + (i / 10 - 1) * 4 + k, r, 0.95); }
    hueA.needsUpdate = true;
  }

  // @sec: the dial under who is outside of time
  const dash = new THREE.PlaneGeometry(0.2, 0.045).rotateX(-Math.PI / 2).translate(0.86, 0, 0), dialMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), dial = new THREE.InstancedMesh(dash, dialMat, DIALS * DASHES), C = new THREE.Color();
  dial.name = 'echo-dial'; dial.frustumCulled = false; dial.renderOrder = 4; for (let i = 0; i < DIALS * DASHES; i++) dial.setColorAt(i, C); scene.add(dial); let dials = 0; const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), tilt = new THREE.Matrix4(), M = new THREE.Matrix4();
  const road = (x, z, y) => { const g = groundAt(x, z, y); return drawY(Math.abs(g - y) < 2.5 ? g : y); };
  function turn(p, angle, solid, wide = 1) {
    if (dials >= DIALS) return; const y = drawY(p.y) + 0.08; X.set(1, road(p.x + 0.5, p.z, p.y) - road(p.x - 0.5, p.z, p.y), 0).normalize(); Z.set(0, road(p.x, p.z + 0.5, p.y) - road(p.x, p.z - 0.5, p.y), 1).normalize(); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y); tilt.makeBasis(X, Y, Z).setPosition(p.x, y, p.z);
    for (let i = 0; i < DASHES; i++) { const k = dials * DASHES + i, lit = (((i / DASHES - angle * 0.35) % 1) + 1) % 1; M.makeRotationY(angle + i * 2 * Math.PI / DASHES).scale(X.setScalar(solid * wide)).premultiply(tilt); dial.setMatrixAt(k, M); tintOf(1 - lit, c3); dial.setColorAt(k, C.setRGB(c3[0], c3[1], c3[2])); }
    dials++;
  }

  /* from far off: a dot where you stand, as large on the screen from everywhere, and seen through trees */
  const dotGeo = new THREE.CircleGeometry(1, 28), dots = [[1, 0xffffff], [0.68, 0xffffff]].map(([r, c], i) => { const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); m.name = 'echo-dot'; m.userData.r = r; m.renderOrder = 20 + i; m.frustumCulled = false; m.visible = false; scene.add(m); return m; });

  // @sec: bodies
  const shown = new Map(), auras = new Map(); let frame = 0; // row -> { p, a }; id -> what is remembered of who is outside of time
  const body = (p, glow, solid) => { p.glow = [glow[0] * solid, glow[1] * solid, glow[2] * solid]; const m = Math.max(...glow); if (m > 0) for (let i = 0; i < 3; i++) p.glow[i] /= m; bodies.skater(p); };
  const api = {
    group: bodies.group,
    begin() { bodies.begin(); dials = 0; line.visible = false; for (const m of dots) m.visible = false; frame++; },
    /** The chosen moment from far off. age: 0 now to 1 the oldest; r: metres; solid: 0 to 1. */
    dot(p, age, r, solid, camera) { if (solid <= 0) return; tintOf(age, c3); dots[1].material.color.setRGB(c3[0], c3[1], c3[2]); for (const m of dots) { m.visible = true; m.position.set(p.x, drawY(p.y, p.air || 0) + 0.5, p.z); m.quaternion.copy(camera.quaternion); m.scale.setScalar(r * m.userData.r); m.material.opacity = solid; } },
    /** You along your way. sel: the row that is chosen, where you stand yourself; open: seconds since it began; look(p) puts your clothes on; gap: metres between copies near the chosen one, more where one stands before the other; wide: how much broader the line is, seen from far off. */
    moments(past, sel, dt, { open = 9, look = () => {}, gap = 0.95, fade = 1, wide = 1 } = {}) {
      const key = `${past.first} ${past.last}`; if (key !== drawn || wide !== size) { if (key !== drawn) shown.clear(); drawn = key; size = wide; lay(past); }
      const k0 = Math.min(1, open / WAVE), long = past.last - past.first || 1, want = new Set(picks(past, sel, { gap, most: MOST })); light(past, sel, k0); line.visible = true; lineMat.opacity = fade;
      for (const r of want) if (!shown.has(r)) { const p = past.body(r, { id: `echo${r}` }); if (p.figure) p.figure = p.figure.slice(); if (dress) dress(p); look(p); p.vx = p.vz = 0; shown.set(r, { p, a: 0 }); }
      const mid = past.way(sel);
      for (const [r, q] of shown) {
        const age = (past.last - r) / TICK_HZ, to = want.has(r) && k0 * (long / TICK_HZ + 1) >= age ? 1 : 0; q.a += (to - q.a) * (1 - Math.exp(-dt * 16)); if (!to && q.a < 0.02) { shown.delete(r); continue; }
        const off = Math.abs(r - sel) / TICK_HZ, room = Math.min(1, Math.max(0, Math.abs(past.way(r) - mid) - 0.5)); body(q.p, tintOf((past.last - r) / long, c3), fade * q.a * room * (0.45 + 0.5 * Math.exp(-off / 4)) * (r > sel ? 0.6 : 1));
      }
    },
    /** Somebody outside of time. p: as drawn just now; id: whose; turned: how fast time goes for them, seconds a second, for the dial. */
    aura(p, id, dt, { speed = null, solid = 1, eye = 0, wide = 1 } = {}) {
      let q = auras.get(id); if (!q || frame - q.seen > 20) auras.set(id, q = { t: 0, angle: 0, since: 0, x: p.x, z: p.z, left: [] }); q.seen = frame; q.t += dt; const gone = Math.hypot(p.x - q.x, p.z - q.z), v = dt > 0 ? gone / dt : 0; q.angle += dt * (speed === null ? -1.1 - Math.min(9, v * 0.3) : speed * 2.4 - 0.5);
      if (gone > 25) q.left.length = 0; q.x = p.x; q.z = p.z; q.since += dt; const last = q.left[q.left.length - 1];
      if (q.since >= TRAIL.every && v > 1 && (!last || Math.hypot(last.p.x - p.x, last.p.z - p.z) > TRAIL.far)) { q.since = 0; q.left.push({ p: { ...p, id: `${id}:${q.n = ((q.n || 0) + 1) % 16}`, filming: null, ...(p.figure ? { figure: p.figure.slice() } : {}) }, a: 0.8 }); if (q.left.length > TRAIL.keep) q.left.shift(); }
      q.left.forEach((o, i) => { o.a *= Math.exp(-dt * 5); if (p.wood) o.p.bent = p.bent; if (o.a > 0.03) body(o.p, tintOf(0.15 + 0.85 * (1 - i / TRAIL.keep), c3), o.a * solid); }); q.left = q.left.filter((o) => o.a > 0.03);
      const side = 0.055 + 0.03 * Math.sin(q.t * 6.3), up = 0.02 * Math.sin(q.t * 4.1); // the fringe: one copy to either side as it is seen, breathing
      for (const w of [-1, 1]) body({ ...p, id: `${id}${w}`, filming: null, x: p.x - Math.sin(eye) * side * w, z: p.z + Math.cos(eye) * side * w, y: p.y + up * w }, tintOf(w < 0 ? 0.2 : 0.92, c3), 0.85 * solid);
      turn(p, q.angle, solid, Math.min(18, wide));
    },
    end(dt) { bodies.end(dt); dial.count = dials * DASHES; dial.visible = dials > 0; dial.instanceMatrix.needsUpdate = dial.instanceColor.needsUpdate = dials > 0; },
    /// The moments drawn now.
    rows: () => shown.keys(),
    /// How many copies are on the screen.
    get count() { return shown.size; },
    hide() { shown.clear(); auras.clear(); drawn = ''; api.begin(); api.end(0); },
    dispose() { bodies.dispose(); cloth.dispose(); under.dispose(); scene.remove(line, dial, ...dots); dotGeo.dispose(); for (const m of dots) m.material.dispose(); geo.dispose(); lineMat.dispose(); dash.dispose(); dialMat.dispose(); dial.dispose(); },
  };
  return api;
}
