/* The Overworld's map tilted over real hills, for any place and not only where there is a level: air photos with the roads on them (overworld_roads.js draws those and their names), laid over open height data. Only the page for asking (overworld_ask.js) shows it;
   it never comes to the players' map, as it tells every road's name. The map stays the one it is: overworld.js keeps the place in the middle and the zoom, this file draws them from a slant and says where a place lies in the picture.
   The ground is made of the map's own square tiles, finer near the camera. A tile that is not here yet shows a piece of a coarser one. */
import * as THREE from 'three';
import { SIDE, between, clamp, inkOf, latOf, lonOf, mercX, mercY, metresOf, smoothstep } from './overworld_heights.js';
import { roadLine } from './overworld_line.js';
import { keyOf, tilesFor } from './overworld_tiles.js';

const FOV = 42, STEEP = 50 * Math.PI / 180, LEAST = 24 * Math.PI / 180, DOWN = Math.PI / 2 - 0.001, FLAT = 7, TIPPED = 10.5, EARTH = 40075016.686; // FLAT, TIPPED: the zoom up to which one looks straight down, and from which on at a slant
const CELLS = 32, LAND_Z = 13, STEPS = 3, NAMES_Z = 5, OPEN = { p: 5, n: 3, h: 4 }, LIMIT = 12000, AGAIN = 20000, NIGHT = 0x0b1224, FAR = 13; // squares along a tile; the finest heights asked for, and how many steps coarser than the picture they are; from which tiles on names are laid over the photos; files on their way at once, for each kind, so that a service that hangs does not hold up the others; how long a file may take, and after how long one that failed is asked for again, each time four times as long (ms); FAR: how many times the distance to the middle one sees
const HEIGHTS = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export const CREDIT = '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener noreferrer">Heights: Terrain Tiles</a>';

/** How steeply one looks down at a zoom, if `own` is how steeply one wants to near the ground. */
export const tipAt = (zoom, own = STEEP) => DOWN + (own - DOWN) * smoothstep(FLAT, TIPPED, zoom);

// @sec: what a tile looks like
const VERT = `attribute float shade; varying vec2 vAt; varying float vShade, vFar; void main() { vAt = position.xz; vShade = shade; vec4 p = modelViewMatrix * vec4(position, 1.); vFar = length(p.xyz); gl_Position = projectionMatrix * p; }`;
const FRAG = `uniform sampler2D uPhoto, uNames; uniform vec3 uPhotoAt, uNamesAt, uNight; uniform vec2 uHaze; uniform float uHas, uNamed; varying vec2 vAt; varying float vShade, vFar;
  void main() {
    vec3 c = uHas > .5 ? texture2D(uPhoto, uPhotoAt.xy + vAt * uPhotoAt.z).rgb : vec3(.17, .21, .19); c *= .88 * vShade;
    if (uHas > .5) c = mix(vec3(.05, .11, .17), c, smoothstep(0., .03, max(c.r, max(c.g, c.b)))); // far out on the water there are no photos, only black
    if (uNamed > 1.5) { vec4 road = texture2D(uNames, uNamesAt.xy + vAt * uNamesAt.z); c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .85) * .9; c = c * (1. - road.a) + road.rgb; }
    else if (uNamed > .5) { vec2 ink = texture2D(uNames, uNamesAt.xy + vAt * uNamesAt.z).rg; c = mix(c * (1. - .55 * ink.g), vec3(1.), min(.92, ink.r * 1.15)); }
    gl_FragColor = vec4(mix(c, uNight, smoothstep(uHaze.x, uHaze.y, vFar)), 1.);
  }`;
const INDEX = (() => { const n = CELLS + 3, out = []; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; out.push(a, c, b, b, c, d); } return out; })();

/** go = { canvas, frame(): draw the map again with the next picture, view() -> { lat, lon, zoom: what is in the middle of what one sees, cx, cy: where that is in the picture, w, h, seen: the part to draw or null }, photo(z, x, y), names(z, x, y) -> addresses, roads() -> what overworld_roads.js made, or null: while it has nothing, names are cut out of the USGS map at names(), busy(): the map flies, so only what is coarse is asked for, changed(): the graphics chip was lost or is back }.
    null where the device can't draw in 3D. */
export function createRelief(go) {
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: go.canvas, antialias: true, powerPreference: 'low-power' }); } catch { return null; }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the pictures go to the screen as they are
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 1e6), v3 = new THREE.Vector3(), ray = new THREE.Vector3(), m4 = new THREE.Matrix4(), frustum = new THREE.Frustum(), box = new THREE.Box3(), night = new THREE.Color(); night.setHex(NIGHT, THREE.LinearSRGBColorSpace); scene.background = night;
  const files = new Map(), nodes = new Map(), most = matchMedia('(pointer: coarse)').matches ? 56 : 80, fine = Math.min(2, devicePixelRatio || 1) > 1.2, NET = fine ? 768 : 512, NETS = 64, land = new Map(), landKey = (z, x, y) => (z * 8192 + x) * 8192 + y; let roadsOf = new Set(); let on = false, lost = false, v = null, yaw = 0, own = STEEP, ground = null, used = 0, wanted = [], version = 0, asked = '', lines = [], linesOf = null, linesAt = -1, timer = 0;
  go.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; go.changed(); go.frame(); }); go.canvas.addEventListener('webglcontextrestored', () => { lost = false; for (const [k, f] of files) if (f.kind === 'r') { f.tex.dispose(); files.delete(k); } go.changed(); go.frame(); });

  // @sec: the files. kind: p photo, n names, h heights
  const plain = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); plain.needsUpdate = true;
  const src = { p: go.photo, n: go.names, h: HEIGHTS }, fileOf = (kind, z, x, y) => files.get(`${kind}${keyOf(z, x, y)}`);
  const open = { p: 0, n: 0, h: 0 }, pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); pen.canvas.width = pen.canvas.height = SIDE;
  async function fetchOne({ kind, z, x, y }) {
    const key = `${kind}${keyOf(z, x, y)}`, f = { kind, used, ok: false, wait: (files.get(key)?.wait || AGAIN / 4) * 4 }; files.set(key, f); open[kind]++;
    const img = new Image(), no = () => { open[kind]--; f.failed = performance.now(); if (f.wait < Infinity) setTimeout(go.frame, f.wait + 50); pump(); go.frame(); }; let url = '';
    img.onerror = () => { URL.revokeObjectURL(url); no(); };
    img.onload = () => {
      URL.revokeObjectURL(url); open[kind]--; if (files.get(key) !== f) return; f.ok = true;
      if (kind === 'h') { pen.drawImage(img, 0, 0); f.h = metresOf(pen.getImageData(0, 0, SIDE, SIDE).data); f.at = landKey(z, x, y); land.set(f.at, f); version++; }
      else { let t; if (kind === 'n') { pen.drawImage(img, 0, 0); t = new THREE.DataTexture(inkOf(pen.getImageData(0, 0, SIDE, SIDE).data), SIDE, SIDE); t.magFilter = THREE.LinearFilter; } else t = new THREE.Texture(img); f.tex = t; Object.assign(t, { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, needsUpdate: true }); }
      pump(); go.frame();
    };
    try { const r = await fetch(src[kind](z, x, y), { signal: AbortSignal.timeout(LIMIT) }); if (!r.ok) { if (r.status === 404 || r.status === 403) f.wait = Infinity; no(); return; } url = URL.createObjectURL(await r.blob()); } catch { no(); return; } // not there, as outside the United States: not asked for again
    img.src = url;
  }
  const ask = (kind, z, x, y) => { const f = fileOf(kind, z, x, y); if (f) f.used = used; if (!f || (f.failed && performance.now() - f.failed > f.wait)) wanted.push({ kind, z, x, y }); };
  const pump = () => { const all = wanted; wanted = []; for (const q of all) { const f = fileOf(q.kind, q.z, q.x, q.y); if (f && !f.failed) continue; if (open[q.kind] < OPEN[q.kind]) fetchOne(q); else wanted.push(q); } }, loading = () => open.p + open.n + open.h;
  /** The finest file there is for a tile: its own, or that of a coarser one it is a piece of. -> { f, up: how many steps, at: [u, v, size of the tile in it] } */
  function best(kind, z, x, y, far = 12) { for (let up = 0; up <= far && z >= up; up++) { const f = fileOf(kind, z - up, x >> up, y >> up); if (f?.ok) { f.used = used; const s = 1 / (1 << up); return { f, up, at: [(x & ((1 << up) - 1)) * s, (y & ((1 << up) - 1)) * s, s] }; } } return null; }
  const nameStep = (z) => Math.max(0, z - clamp(Math.ceil(v.zoom - 1.63), NAMES_Z, 16)); // all from one size of the map, except far off, or words break where two sizes meet; a size larger than the photos, as they lie flat
  /** The roads of a tile as a picture on the ground, painted here, a few in each frame; painted again once finer data are here. */
  const inPicture = new Map(); let painted = 0; // inPicture: what this picture has of them, as many tiles lie in one
  function roadsAt(net, z, x, y) { const key = `r${keyOf(z, x, y)}`; if (!inPicture.has(key)) inPicture.set(key, paintRoads(key, net, z, x, y)); return inPicture.get(key); }
  function paintRoads(key, net, z, x, y) {
    const f = files.get(key), t = net.tile(z, x, y, !go.busy()); if (f) f.used = used; if (!t) return f || null; roadsOf.add(t); if (f?.t === t) return f; if (painted >= 3) { go.frame(); return f || null; }
    painted++; f?.tex.dispose(); const { c } = net.raster(z, x, y, NET), tex = new THREE.CanvasTexture(c), made = { kind: 'r', used, ok: true, t, tex }; Object.assign(tex, { type: THREE.UnsignedShort4444Type, premultiplyAlpha: true, flipY: false, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8, onUpdate() { c.width = c.height = 0; tex.onUpdate = null; } }); files.set(key, made); return made; // the graphics chip has it then, so the sheet is given back
  }
  const landZ = (z) => clamp(z - STEPS, 0, LAND_Z);

  // @sec: heights
  /** The height at a place of the map's square. */
  function heightAt(x, y) { for (let z = LAND_Z; z >= 0; z--) { const n = 1 << z, i = Math.floor(x * n), j = Math.floor(y * n), f = land.get(landKey(z, i, j)); if (f) return between(f.h, x * n - i, y * n - j); } return 0; }
  /** The ground of a tile, with a rim that hangs down, so that nothing shows between it and a coarser one beside it. */
  function build(z, x, y, land) {
    const n = CELLS + 3, pos = new Float32Array(n * n * 3), shade = new Float32Array(n * n), h = (u, w) => (land ? between(land.f.h, land.at[0] + u * land.at[2], land.at[1] + w * land.at[2]) : 0), wide = EARTH * Math.cos(latOf((y + 0.5) / 2 ** z) * Math.PI / 180) / 2 ** z, e = 1 / CELLS, run = 2 * e * wide; let lo = 1e9, hi = -1e9;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = clamp((i - 1) * e, 0, 1), w = clamp((j - 1) * e, 0, 1), rim = i === 0 || j === 0 || i === n - 1 || j === n - 1, y0 = h(u, w), k = j * n + i, sx = (h(u - e, w) - h(u + e, w)) / run, sz = (h(u, w - e) - h(u, w + e)) / run, l = Math.hypot(sx, sz, 1); lo = Math.min(lo, y0); hi = Math.max(hi, y0);
      pos.set([u, rim ? y0 - wide * 0.03 - 20 : y0, w], k * 3); shade[k] = clamp(0.5 + 0.72 * (-0.5 * sx + 0.707 - 0.5 * sz) / l, 0.4, 1.35); // the sun in the north west, as on printed maps
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('shade', new THREE.BufferAttribute(shade, 1)); g.setIndex(INDEX); return { g, lo, hi };
  }
  function nodeOf({ z, x, y }) {
    const key = keyOf(z, x, y), land = best('h', landZ(z), x >> (z - landZ(z)), y >> (z - landZ(z))); let q = nodes.get(key);
    if (!q) {
      const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { uPhoto: { value: plain }, uNames: { value: plain }, uPhotoAt: { value: new THREE.Vector3() }, uNamesAt: { value: new THREE.Vector3() }, uNight: { value: night }, uHaze: { value: new THREE.Vector2(1, 2) }, uHas: { value: 0 }, uNamed: { value: 0 } } });
      q = { z, x, y, mesh: new THREE.Mesh(undefined, m), up: null }; q.mesh.frustumCulled = false; nodes.set(key, q);
    }
    if (q.land !== (land?.f || null) || !q.built) { // a tile finer than its heights is a piece of them
      const d = z - landZ(z), piece = land && { f: land.f, at: [land.at[0] + (x & ((1 << d) - 1)) / (1 << d) * land.at[2], land.at[1] + (y & ((1 << d) - 1)) / (1 << d) * land.at[2], land.at[2] / (1 << d)] }; q.mesh.geometry.dispose(); const b = build(z, x, y, piece); q.mesh.geometry = b.g; q.land = land?.f || null; q.built = true;
    }
    q.used = used; return q;
  }

  // @sec: the camera. Around it all is measured from the place in the middle: x to the east, z to the south, in metres there
  const size = () => EARTH * Math.cos(v.lat * Math.PI / 180), away = () => size() / (SIDE * 2 ** v.zoom) * v.h / 2 / Math.tan(FOV * Math.PI / 360);
  const toMap = (x, z) => [v.mx + x / v.size, v.my + z / v.size];
  function aim() {
    if (!on) return; v = go.view(); v.mx = mercX(v.lon); v.my = mercY(v.lat); v.size = size(); v.d = away(); const want = heightAt(v.mx, v.my); v.pitch = tipAt(v.zoom, own);
    if (ground === null || go.busy()) ground = want; else if (Math.abs(want - ground) > 0.5) { ground += (want - ground) * 0.18; go.frame(); } // the middle goes over hills softly
    let p = v.pitch; const place = () => camera.position.set(-Math.sin(yaw) * Math.cos(p) * v.d, ground + Math.sin(p) * v.d, Math.cos(yaw) * Math.cos(p) * v.d);
    for (let k = 0; k < 12; k++) { place(); if (camera.position.y > heightAt(...toMap(camera.position.x, camera.position.z)) + v.d * 0.06) break; p = Math.min(DOWN, p + 0.07); } // a mountain in front of the camera: look from higher up
    v.p = p; camera.up.set(Math.sin(yaw) * Math.sin(p), Math.cos(p), -Math.cos(yaw) * Math.sin(p)); camera.lookAt(0, ground, 0); Object.assign(camera, { near: Math.max(1, v.d * 0.03), far: v.d * (FAR + 3) + 9000, aspect: v.w / v.h });
    camera.setViewOffset(v.w, v.h, v.w / 2 - v.cx, v.h / 2 - v.cy, v.w, v.h); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }
  function project(lat, lon) { const x = mercX(lon), y = mercY(lat); v3.set((x - v.mx) * v.size, heightAt(x, y), (y - v.my) * v.size).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -camera.near) return [-9999, -9999]; v3.applyMatrix4(camera.projectionMatrix); return [(v3.x + 1) * v.w / 2, (1 - v3.y) * v.h / 2]; }
  /** The same for names: a place of the map's square, as point i of a line o, whose heights are kept there. null: behind the camera or very far off. */
  function where(x, y, o, i) {
    let h; if (o) { if (o.land !== version) { o.land = version; o.heights = new Float32Array(o.xy.length / 2).fill(NaN); } h = o.heights[i]; if (h !== h) h = o.heights[i] = heightAt(x, y); } else h = heightAt(x, y);
    v3.set((x - v.mx) * v.size, h, (y - v.my) * v.size).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -camera.near || v3.z < -v.d * 3.6) return null; v3.applyMatrix4(camera.projectionMatrix); return [(v3.x + 1) * v.w / 2, (1 - v3.y) * v.h / 2];
  }
  /** Whether a hill stands between the camera and a place. */
  function hidden(x, y) { const c = camera.position, px = (x - v.mx) * v.size, pz = (y - v.my) * v.size, py = heightAt(x, y) + v.d * 0.008; for (let k = 1; k < 24; k++) { const t = (k / 24) ** 1.6, h = py + (c.y - py) * t; if (h > 4500) break; if (heightAt(...toMap(px + (c.x - px) * t, pz + (c.z - pz) * t)) > h + v.d * 0.004) return true; } return false; }
  const aimRay = (sx, sy) => ray.set(sx / v.w * 2 - 1, 1 - sy / v.h * 2, 0.5).unproject(camera).sub(camera.position).normalize();
  /** Where a level plane at height y lies under a point of the picture, in the map's square; above the horizon and very far off as far as one can sensibly pull. */
  function onPlane(sx, sy, y) { const r = aimRay(sx, sy), c = camera.position, most = v.d * 5, t = r.y < -0.02 ? Math.min(most, (y - c.y) / r.y) : most; return toMap(c.x + r.x * t, c.z + r.z * t); }
  /** The first ground under a point of the picture: { x, y: in the map's square, h }. */
  function pick(sx, sy) {
    const r = aimRay(sx, sy).clone(), c = camera.position, at = (t) => toMap(c.x + r.x * t, c.z + r.z * t), over = (t) => c.y + r.y * t - heightAt(...at(t)), last = v.d * FAR; let a = camera.near, b = a;
    while (b < last) { b = Math.min(last, a + Math.max(v.d * 0.012, over(a) * 0.35)); if (over(b) < 0) break; a = b; }
    if (b >= last && over(b) >= 0) { const [x, y] = onPlane(sx, sy, ground); return { x, y, h: ground }; }
    for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (over(m) < 0) b = m; else a = m; } const [x, y] = at(b); return { x, y, h: heightAt(x, y) };
  }

  // @sec: drawing
  function tiles() {
    const rz = clamp(Math.floor(v.zoom) - 6, 0, 10), n = 1 << rz, cx = Math.floor(v.mx * n), cy = Math.floor(v.my * n), roots = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (cx + i >= 0 && cx + i < n && cy + j >= 0 && cy + j < n) roots.push([cx + i, cy + j]);
    return tilesFor({ roots, root: rz, most, loose: fine ? 0.95 : 1.25, pixel: 2 * Math.tan(FOV * Math.PI / 360) / v.h, metres: (z) => v.size / (SIDE * 2 ** z), see: (z, x, y) => {
      const s = v.size / 2 ** z, x0 = (x / 2 ** z - v.mx) * v.size, z0 = (y / 2 ** z - v.my) * v.size, lz = landZ(z), q = nodes.get(keyOf(z, x, y)), h = q?.built && q.land ? null : best('h', lz, x >> (z - lz), y >> (z - lz)); let lo = h ? -90 : 0, hi = h ? 4500 : 0; if (q?.built) { q.mesh.geometry.boundingBox || q.mesh.geometry.computeBoundingBox(); lo = q.mesh.geometry.boundingBox.min.y; hi = q.mesh.geometry.boundingBox.max.y; } // not looked at yet: as high as the hills here may be
      box.min.set(x0, lo, z0); box.max.set(x0 + s, hi, z0 + s); if (!frustum.intersectsBox(box)) return -1; box.min.y = Math.max(lo, Math.min(ground, hi)); box.max.y = Math.max(box.min.y, Math.min(hi, ground)); const d = box.distanceToPoint(camera.position); return d > v.d * FAR ? -1 : d;
    } });
  }
  function askFor(list) {
    wanted = []; const old = !go.roads()?.ready && go.roads()?.failed, busy = go.busy(), coarse = new Set(), once = (kind, z, x, y) => { const k = `${kind}${keyOf(z, x, y)}`; if (!coarse.has(k)) { coarse.add(k); ask(kind, z, x, y); } };
    for (const t of list) { const up = Math.min(3, t.z); once('p', t.z - up, t.x >> up, t.y >> up); } // one picture under many, so that no place stays empty
    for (const t of list) { const z = landZ(t.z), up = Math.min(2, z); if (t.z > 7) once('h', z - up, t.x >> (t.z - z + up), t.y >> (t.z - z + up)); }
    if (!busy) { for (const t of list) { if (t.z > 7) { const z = landZ(t.z), d = t.z - z; once('h', z, t.x >> d, t.y >> d); } once('p', t.z, t.x, t.y); } if (old) for (const t of list) { const d = nameStep(t.z); if (t.z >= NAMES_Z) once('n', t.z - d, t.x >> d, t.y >> d); } }
    pump();
  }
  function tidy() { // what was not used for longest goes first
    const over = (map, keep, end) => { if (map.size <= keep) return; for (const [k, o] of [...map].filter(([, o]) => o.used < used && (o.ok !== false || o.failed)).sort((a, b) => a[1].used - b[1].used).slice(0, map.size - keep)) { end(o); map.delete(k); } };
    over(nodes, most * 3, (q) => { scene.remove(q.mesh); q.mesh.geometry.dispose(); q.mesh.material.dispose(); }); over(files, most * 4, (f) => { f.tex?.dispose(); if (f.at) land.delete(f.at); });
    const nets = [...files].filter(([, f]) => f.kind === 'r' && f.used < used).sort((a, b) => a[1].used - b[1].used); let many = [...files.values()].filter((f) => f.kind === 'r').length; for (const [k, f] of nets) { if (many-- <= NETS) break; f.tex.dispose(); files.delete(k); }
  }
  /** The roads on the ground: [{ pts: [[lat, lon], ..], color, wide, strong }]. */
  function layLines(list) {
    linesOf = list; linesAt = version; for (const l of lines) { scene.remove(l); l.geometry.dispose(); l.material.dispose(); } lines = []; let once = 0;
    for (const q of list) {
      const m = q.pts.map((p) => [mercX(p[1]), mercY(p[0])]), o = m[0], k = 65536, size0 = EARTH * Math.cos(q.pts[0][0] * Math.PI / 180), at = []; m.forEach((p, i) => { const a = m[i - 1] || p, n = Math.max(1, Math.ceil(Math.hypot(p[0] - a[0], p[1] - a[1]) * size0 / 25)); for (let j = i ? 1 : n; j <= n; j++) { const x = a[0] + (p[0] - a[0]) * j / n, y = a[1] + (p[1] - a[1]) * j / n; at.push([(x - o[0]) * k, heightAt(x, y), (y - o[1]) * k]); } });
      if (at.length > 1) for (const l of roadLine(at, q.color, q.wide, q.strong, () => (once = once & 127 || 0, ++once))) { l.renderOrder = lines.length + 10; l.userData.o = o; l.userData.k = k; scene.add(l); lines.push(l); }
    }
  }
  const same = (a, b) => a === b || (!!a && !!b && a.length === b.length && a.every((p, i) => p.pts === b[i].pts && p.color === b[i].color && p.wide === b[i].wide && p.strong === b[i].strong));
  return {
    get on() { return on && !lost; }, aim, project, where, hidden,
    /** The data under this view, for the names, and what changes when it is another view. */ get roadsOf() { return roadsOf; }, get view() { return `${v.mx}/${v.my}/${v.zoom}/${yaw}/${v.p}/${v.w}/${v.h}/${version}/${Math.round(ground)}`; },
    get turned() { return Math.abs(yaw) > 0.03 || Math.abs(own - STEEP) > 0.03; }, get yaw() { return yaw; },
    set(to) { on = to; go.canvas.style.visibility = to ? 'visible' : 'hidden'; ground = null; if (!to) { clearTimeout(timer); timer = 0; wanted = []; } },
    /** The place under a point of the picture: [lat, lon]. */
    at(sx, sy) { aim(); const p = pick(sx, sy); return [latOf(p.y), lonOf(p.x)]; },
    /** Take hold of the ground under a point; then to(x, y) -> how far the middle has to move, in the map's square, for that ground to be under the finger again. */
    hold(sx, sy) { aim(); const p = pick(sx, sy), h = p.h, a = onPlane(sx, sy, h); return (x, y) => { aim(); const b = onPlane(x, y, h); return [a[0] - v.mx - (b[0] - v.mx), a[1] - b[1]]; }; },
    turn(dx, dy) { yaw = (yaw + dx) % (2 * Math.PI); own = clamp(own + dy, LEAST, DOWN); },
    north() { yaw = 0; own = STEEP; },
    /** Everything this view needs is here. */
    get done() { return !loading() && !wanted.length && !timer && !go.roads()?.loading; }, get stats() { return { open: loading(), wanted: wanted.length, files: files.size, nodes: nodes.size, drawn: scene.children.filter((m) => m.isMesh && m.visible).length }; }, heightAt: (lat, lon) => heightAt(mercX(lon), mercY(lat)),
    draw(list = []) {
      if (!on || lost) return; used++; const dpr = Math.min(2, devicePixelRatio || 1), s = renderer.getSize(new THREE.Vector2()); if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr); if (s.x !== v.w || s.y !== v.h) renderer.setSize(v.w, v.h, false);
      const net = go.roads()?.ready ? go.roads() : null, was = roadsOf; roadsOf = new Set(); painted = 0; inPicture.clear(); net?.begin(); const rz = clamp(Math.round(v.zoom), NAMES_Z, 16);
      const now = tiles(); for (const q of nodes.values()) q.mesh.visible = false;
      for (const t of now) {
        const q = nodeOf(t), u = q.mesh.material.uniforms, n = 2 ** t.z, w = v.size / n, photo = best('p', t.z, t.x, t.y), d = Math.max(0, t.z - rz), road = net && t.z >= NAMES_Z ? roadsAt(net, t.z - d, t.x >> d, t.y >> d) : null, names = !net && t.z >= NAMES_Z ? best('n', t.z, t.x, t.y, nameStep(t.z) + 2) : null; if (!q.mesh.parent) scene.add(q.mesh); q.mesh.visible = true;
        q.mesh.position.set((t.x / n - v.mx) * v.size, 0, (t.y / n - v.my) * v.size); q.mesh.scale.set(w, 1, w); u.uHas.value = photo ? 1 : 0; if (photo) { u.uPhoto.value = photo.f.tex; u.uPhotoAt.value.set(...photo.at); } u.uNamed.value = road ? 2 : names ? 1 : 0; if (road) { const k = 1 / (1 << d); u.uNames.value = road.tex; u.uNamesAt.value.set((t.x & ((1 << d) - 1)) * k, (t.y & ((1 << d) - 1)) * k, k); } if (names) { u.uNames.value = names.f.tex; u.uNamesAt.value.set(...names.at); } u.uHaze.value.set(v.d * 4.5, v.d * (FAR - 1));
      }
      net?.end(v.mx, v.my); if (was.size !== roadsOf.size || [...roadsOf].some((t) => !was.has(t))) go.frame(); // their names come with the next picture
      if (!same(list, linesOf) || linesAt !== version) layLines(list);
      for (const l of lines) { const o = l.userData.o, k = v.size / l.userData.k; l.position.set((o[0] - v.mx) * v.size, 2 + v.d * 0.004, (o[1] - v.my) * v.size); l.scale.set(k, 1, k); l.material.resolution.set(v.w, v.h); }
      renderer.setScissorTest(true); const b = v.seen || { x: 0, y: 0, w: v.w, h: v.h }; renderer.setScissor(b.x, v.h - b.y - b.h, b.w, b.h); renderer.render(scene, camera); tidy();
      const key = now.map((t) => keyOf(t.z, t.x, t.y)).join(); if (key !== asked || !loading()) { asked = key; if (!timer) timer = setTimeout(() => { timer = 0; if (on) askFor(tiles()); }, go.busy() ? 250 : 120); } // not for each step of a movement
    },
  };
}
