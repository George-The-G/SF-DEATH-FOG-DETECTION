/* The ground of a level in 3D, under the Overworld's own map. The flat map lies on top of it as a clear sheet: when one goes to a road the sheet fades, the camera tips over, flies down the road
   and rises again until all of it shows. Pins and names stay on the sheet; project() tells where they belong. overworld.js decides when, this file draws. Loaded with the first road one goes to. */
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { parseTerrain } from './game/world/terrain.js';
import { FLAT_FOV, between, cameraOf, groundOf, metresPerPixel, poseOf, zoomFor } from './overworld_fly.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const FOV = 50, REST_FOV = 38, STEEP = 47 * Math.PI / 180, DIVE = 2600, RISE = 2800, FADE = 450, LIFT = 700; // degrees; ms down to the road, up from its end, for the flat map to fade, and back up to it
const CITY_EX = 1.5, WIDE = 16000, SKIRT = 60, NIGHT = 0x0b1224; // how much taller San Francisco is drawn; how far the land around a level goes (m); how far its edge hangs down

// @sec: the ground
/** A grid of ground as a mesh. at(x, z) -> height; pic(x, z) -> [u, v] in its picture. skip(x, z): no ground there. */
function sheet({ x0, z0, nx, nz, cell }, at, pic, { skip = null, skirt = false, tint = null } = {}) {
  const pos = [], uv = [], col = [], idx = [], add = (x, y, z) => { pos.push(x, y, z); uv.push(...pic(x, z)); col.push(...(tint ? tint(y) : [1, 1, 1])); return pos.length / 3 - 1; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * cell, z = z0 + j * cell; add(x, at(x, z), z); }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; if (skip && skip(x0 + i * cell, z0 + j * cell) && skip(x0 + (i + 1) * cell, z0 + (j + 1) * cell)) continue; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  if (skirt) { // hangs from the edge, so that no gap shows where the finer ground meets the wide land
    const edge = []; for (let i = 0; i < nx; i++) edge.push(i); for (let j = 1; j < nz; j++) edge.push(j * nx + nx - 1); for (let i = nx - 2; i >= 0; i--) edge.push((nz - 1) * nx + i); for (let j = nz - 2; j >= 0; j--) edge.push(j * nx);
    const low = edge.map((k) => add(pos[k * 3], pos[k * 3 + 1] - SKIRT, pos[k * 3 + 2])); for (let k = 0; k < edge.length - 1; k++) idx.push(edge[k], edge[k + 1], low[k], edge[k + 1], low[k + 1], low[k]);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Air photos of a square of land, out of the map's own tiles: { tex, pic(x, z) }. They come in while one looks; until then the land is plain. changed() after each batch. */
function airPhoto(ground, [x0, z0, x1, z1], zoom, tile, changed) {
  const n = 2 ** zoom, tx = (lon) => (lon + 180) / 360 * n, ty = (lat) => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n, corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => ground.from(x, z));
  const xs = corners.map((c) => tx(c[1])), ys = corners.map((c) => ty(c[0])), X = Math.floor(Math.min(...xs)), Y = Math.floor(Math.min(...ys)), W = Math.floor(Math.max(...xs)) - X + 1, H = Math.floor(Math.max(...ys)) - Y + 1, c = document.createElement('canvas'); c.width = W * 256; c.height = H * 256;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c); g.fillStyle = '#3c4a3c'; g.fillRect(0, 0, c.width, c.height); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  let open = W * H, timer = 0, gone = false; const show = () => { timer = 0; if (gone) return; tex.needsUpdate = true; changed(); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) tile(zoom, X + i, Y + j).then((img) => { open--; if (gone) return; if (img) g.drawImage(img, i * 256, j * 256); if (!open) { clearTimeout(timer); show(); } else if (!timer) timer = setTimeout(show, 500); });
  /* places to picture: exact at the corners and bent in between by so little that it does not show */
  const [nw, ne, sw, se] = corners.map(([la, lo]) => [(tx(lo) - X) / W, 1 - (ty(la) - Y) / H]);
  return { tex, end() { gone = true; clearTimeout(timer); tex.dispose(); }, pic(x, z) { const u = (x - x0) / (x1 - x0), v = (z - z0) / (z1 - z0); return [0, 1].map((k) => (nw[k] * (1 - u) + ne[k] * u) * (1 - v) + (sw[k] * (1 - u) + se[k] * u) * v); } };
}

// @sec: flight path & the city's houses
/** Resample and multi-pass smooth a road polyline so the flyover camera glides gently across tight hairpins. */
function buildSmoothFlightSpline(rawCurve, nSamples = 28, passes = 4) {
  let pts = [];
  for (let i = 0; i < nSamples; i++) {
    pts.push(rawCurve.getPointAt(i / (nSamples - 1)).clone());
  }
  for (let p = 0; p < passes; p++) {
    const next = [pts[0].clone()];
    for (let i = 1; i < pts.length - 1; i++) {
      next.push(
        pts[i - 1].clone().multiplyScalar(0.25)
          .add(pts[i].clone().multiplyScalar(0.5))
          .add(pts[i + 1].clone().multiplyScalar(0.25)),
      );
    }
    next.push(pts[pts.length - 1].clone());
    pts = next;
  }
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
}

/** Sample max terrain height in a small radius around (x, z) so camera clearance never pops over sharp ridges. */
function clearHeightAt(terrain, x, z, fallbackY) {
  if (!terrain) return fallbackY;
  let hi = terrain.at(x, z);
  for (const [dx, dz] of [[80, 0], [-80, 0], [0, 80], [0, -80]]) {
    const h = terrain.at(x + dx, z + dz);
    if (Number.isFinite(h) && (!Number.isFinite(hi) || h > hi)) hi = h;
  }
  return Number.isFinite(hi) ? hi : fallbackY;
}

/** Build one instanced skyline mesh of prominent/sampled BLD1 boxes for the SF whole-city flyover. */
function buildMiniCityBoxes(buf, yEx = 1.5, maxCount = 6500) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31444c42) return null;
  const nb = dv.getUint32(4, true);
  const xyQ = dv.getFloat32(16, true), hQ = dv.getFloat32(20, true), wdQ = dv.getFloat32(24, true);
  let o = 28;
  const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(n * T.BYTES_PER_ELEMENT / 4) * 4; return a; };
  const cx = take(Uint16Array, nb), cn = take(Uint16Array, nb), bb = take(Uint16Array, nb), bh = take(Uint16Array, nb);
  const bw = take(Uint8Array, nb), bd = take(Uint8Array, nb), ba = take(Uint8Array, nb);

  const stride = Math.max(1, Math.floor(nb / maxCount));
  const idxs = [];
  for (let k = 0; k < nb; k++) {
    if (k % stride === 0 || bh[k] * hQ >= 22) idxs.push(k);
  }
  const n = Math.min(idxs.length, maxCount);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: 0x3a4d6b }),
    n,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const k = idxs[i];
    const h = Math.max(2, bh[k] * hQ);
    const b = bb[k] * hQ * yEx;
    dummy.position.set(cx[k] * xyQ, b + h * 0.5, -cn[k] * xyQ);
    dummy.rotation.set(0, -ba[k] * Math.PI / 256, 0);
    dummy.scale.set(Math.max(2, bw[k] * wdQ), h, Math.max(2, bd[k] * wdQ));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

// @sec: what a level brings
const cache = new Map(), KEEP = 3; // levels whose files stay in memory
const get = async (url, as, must = true) => { try { const r = await fetch(url); if (r.ok) return await r[as](); } catch { /* below */ } if (must) throw new Error(`${url} is not there`); return null; };
function filesOf(track) {
  const key = `${track.id}|${track.baseUrl || ''}`, kept = cache.get(key); if (kept) { cache.delete(key); cache.set(key, kept); return kept; } // the one used last goes last
  const sf = track.id === 'sf', dir = sf ? 'game/data/' : (track.baseUrl || `game/tracks/${track.id}/`), p = (async () => {
    const [meta, routes, city, houses] = await Promise.all([get(sf ? 'data/meta.json' : `${dir}meta.json`, 'json'), get(sf ? 'data/routes.json' : `${dir}routes.json`, 'json'), get(`${dir}terrain_city.bin`, 'arrayBuffer'), sf ? get('data/buildings.bin', 'arrayBuffer', false) : null]);
    const photo = !sf && meta.ground_albedo?.file, [vista, picture] = await Promise.all([!sf && meta.vista ? get(`${dir}${meta.vista}`, 'arrayBuffer', false) : null, photo ? new THREE.TextureLoader().setCrossOrigin('anonymous').loadAsync(`${dir}${photo}`).catch(() => null) : null]);
    if (picture) { picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8; }
    return { sf, meta, routes: routes.routes || [], city: parseTerrain(city), vista: vista && parseTerrain(vista), picture, houses };
  })();
  cache.set(key, p); p.catch(() => cache.delete(key)); for (const [k, old] of cache) { if (cache.size <= KEEP) break; if (k !== key) { cache.delete(k); old.then((o) => o.picture?.dispose()).catch(() => {}); } }
  return p;
}
/** The part of a road from a to b metres down it. */
function cut(poly, a, b) {
  const out = []; let s = 0; for (let i = 1; i < poly.length; i++) { const p = poly[i - 1], q = poly[i], l = Math.hypot(q[0] - p[0], q[2] - p[2]), at = (t) => p.map((v, k) => v + (q[k] - v) * clamp(t, 0, 1)); if (l && s + l > a && s < b) { if (!out.length) out.push(at((a - s) / l)); out.push(at((b - s) / l)); } s += l; }
  return out.length > 1 ? out : poly;
}

// @sec: the stage
/** go = { canvas, frame(): something changed, draw the map again (it calls draw()), tile(z, x, y) -> an air photo of the map or null, view() -> { w, h: of the picture, cx, cy: the middle of what one sees of it, wide, high: how much of it is free } }. null where the device can't draw in 3D. */
export function createStage(go) {
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: go.canvas, antialias: true, powerPreference: 'low-power' }); } catch { return null; }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 4, 60000), sun = new THREE.DirectionalLight(0xfff1d6, 1.9), v3 = new THREE.Vector3();
  scene.background = new THREE.Color(NIGHT); scene.fog = new THREE.Fog(NIGHT, 1, 2); sun.position.set(-1, 1.15, -0.55); scene.add(sun, new THREE.HemisphereLight(0xd9ecff, 0x263244, 1.5));
  let level = null, asked = 0, on = false, flat = 1, pose = null, motion = null, resting = false, raf = 0, lost = false; // flat: how much of the flat map lies on top; resting: all of the road shows, also after the window changed
  go.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; hide(); go.frame(); }); go.canvas.addEventListener('webglcontextrestored', () => { lost = false; });

  function drop() { if (!level) return; for (const a of level.air) a.end(); scene.remove(level.group); level.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); level = null; }
  const heightAt = (x, z) => { let y = level.files.city.at(x, z); if (y !== y && level.files.vista) y = level.files.vista.at(x, z); return y === y ? y * level.ex : 0; };

  /** Bring a level in, out of sight. -> whether it can be shown. */
  async function load(track) {
    const mine = ++asked; if (level?.id === track.id) return !lost;
    let files; try { files = await filesOf(track); } catch { return false; } const ground = groundOf({ lat: track.lat, lon: track.lon, ...files.meta });
    if (mine !== asked || lost || !ground || !files.routes.some((r) => r.poly?.length > 1)) return false;
    drop(); const { sf, city, vista } = files, ex = sf ? CITY_EX : 1, group = new THREE.Group(), x1 = city.x0 + (city.nx - 1) * city.cell, z1 = city.z0 + (city.nz - 1) * city.cell, air = [], changed = () => go.frame(); level = { id: track.id, files, ground, ex, group, air, lines: [], places: [] };
    const step = Math.max(1, Math.ceil(Math.max(city.nx, city.nz) / 440)), fine = { x0: city.x0, z0: city.z0, nx: Math.floor((city.nx - 1) / step) + 1, nz: Math.floor((city.nz - 1) / step) + 1, cell: city.cell * step }, a = files.meta.ground_albedo;
    const heights = (x, z) => Math.max(sf ? 0 : -50, city.h[clamp(Math.round((z - city.z0) / city.cell), 0, city.nz - 1) * city.nx + clamp(Math.round((x - city.x0) / city.cell), 0, city.nx - 1)]) * ex;
    let map = files.picture, pic = a && ((x, z) => [(x - a.x0) / a.width_m, 1 - (z - a.z0) / a.depth_m]); if (!map) { const p = airPhoto(ground, [city.x0, city.z0, x1, z1], 13, go.tile, changed); air.push(p); map = p.tex; pic = p.pic; }
    group.add(new THREE.Mesh(sheet(fine, heights, pic, { skirt: true }), new THREE.MeshLambertMaterial({ map })));
    /* the land around it: the level's own wide view, or a plain */
    const cell = vista ? vista.cell : 1000, wx0 = vista ? vista.x0 : city.x0 - 20000, wz0 = vista ? vista.z0 : city.z0 - 20000, i0 = Math.max(0, Math.floor((city.x0 - WIDE - wx0) / cell)), j0 = Math.max(0, Math.floor((city.z0 - WIDE - wz0) / cell));
    const wide = { x0: wx0 + i0 * cell, z0: wz0 + j0 * cell, cell, nx: Math.min(vista ? vista.nx - i0 : 1e9, Math.ceil((x1 - city.x0 + 2 * WIDE) / cell)), nz: Math.min(vista ? vista.nz - j0 : 1e9, Math.ceil((z1 - city.z0 + 2 * WIDE) / cell)) };
    const inside = (x, z, m) => x > city.x0 + m && x < x1 - m && z > city.z0 + m && z < z1 - m, low = (x, z) => (vista ? vista.at(clamp(x, vista.x0, vista.x0 + (vista.nx - 1) * vista.cell), clamp(z, vista.z0, vista.z0 + (vista.nz - 1) * vista.cell)) - (inside(x, z, 0) ? 40 : 0) : -4);
    const far = airPhoto(ground, [wide.x0, wide.z0, wide.x0 + (wide.nx - 1) * cell, wide.z0 + (wide.nz - 1) * cell], 12, go.tile, changed); air.push(far);
    group.add(new THREE.Mesh(sheet(wide, low, far.pic, { skip: (x, z) => inside(x, z, cell) }), new THREE.MeshLambertMaterial({ map: far.tex })));
    if (sf) {
      const boxes = files.houses && buildMiniCityBoxes(files.houses, ex); if (boxes) group.add(boxes);
      for (const r of files.routes) { line(r.poly.map((q) => [q[0], q[1] * ex + 8, q[2]]), r.color || '#5ef2ff', 4); level.places.push({ name: r.name.replace(/^.*?: /, ''), at: [r.start.p[0], r.start.p[1] * ex + 8, r.start.p[2]], color: r.color || '#5ef2ff' }); }
    }
    scene.add(group); return true;
  }
  /* a line of the same width near and far; where a hill hides it, it shines through a little */
  function line(points, color, wide, strong = 1) {
    const g = new LineGeometry(); g.setPositions(points.flat());
    for (const [opacity, depthTest] of [[0.3 * strong, false], [strong, true]]) { const m = new LineMaterial({ color, linewidth: wide, transparent: true, opacity, depthTest, depthWrite: false }), l = new Line2(g, m); l.frustumCulled = false; l.renderOrder = depthTest ? 2 : 1; level.group.add(l); level.lines.push(l); }
  }
  /** Which run is chosen: { id, of, a, b }, as in the catalog. The rest of its road stays faint. */
  function choose(run) {
    if (!level || level.files.sf) return; const road = level.files.routes.find((r) => r.id === (run?.of || run?.id)) || level.files.routes.reduce((p, q) => ((q.drop || 0) > (p.drop || 0) ? q : p)), key = `${road.id}/${run?.a}/${run?.b}`; if (level.key === key) return; level.key = key;
    for (const l of level.lines) { level.group.remove(l); l.geometry.dispose(); l.material.dispose(); } level.lines = [];
    const own = run?.of ? cut(road.poly, run.a, run.b) : road.poly, up = (p) => p.map((q) => [q[0], Math.max(q[1], heightAt(q[0], q[2])) + 5, q[2]]); if (own !== road.poly) line(up(road.poly), '#5ef2ff', 2.5, 0.5); line(up(own), '#5ef2ff', 4.5);
    level.road = road.poly; const curve = new THREE.CatmullRomCurve3(own.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.15); level.spline = buildSmoothFlightSpline(curve); level.length = curve.getLength(); go.frame();
  }

  // @sec: where the camera goes
  const spotOf = (lat, lon, y) => { const [x, z] = level.ground.to(lat, lon); return { x, y: y ?? heightAt(x, z), z }; };
  /** Straight down, just as the flat map shows a view { lat, lon (of the middle of what one sees), zoom }. */
  function above(v) {
    const p = spotOf(v.lat, v.lon), q = level.ground.to(v.lat + 0.01, v.lon), half = metresPerPixel(v.lat, v.zoom) * go.view().h / 2; return { ...p, half, pitch: Math.PI / 2, yaw: Math.atan2(q[0] - p.x, p.z - q[1]), fov: FLAT_FOV };
  }
  const aims = () => (level.files.sf ? level.files.routes.flatMap((r) => [r.poly[0], r.poly.at(-1)]).map((q) => [q[0], q[1] * level.ex, q[2]]).concat([[4500, 0, -9000], [13500, 0, -11500], [13500, 0, -5000]]) : level.road.filter((_, i, all) => i % Math.ceil(all.length / 60) === 0 || i === all.length - 1));
  /** All of the road at a slant, seen from below, from the side from which it fills the picture best. */
  function whole() {
    const pts = aims(), a = pts[0], b = pts[level.files.sf ? 1 : pts.length - 1], up = level.files.sf ? 0 : Math.atan2(a[0] - b[0], b[2] - a[2]), v = go.view(); let best = null;
    for (const off of level.files.sf ? [0] : [0, -0.5, 0.5, -1, 1, -1.5, 1.5]) { const p = fit(pts, up + off, v), cost = p.half * (1 + 0.16 * Math.abs(off)); if (!best || cost < best.cost) best = { cost, p }; }
    return best.p;
  }
  function fit(pts, yaw, v) {
    const p = { x: 0, y: 0, z: 0, half: 1500, pitch: STEEP, yaw, fov: REST_FOV }; for (const q of pts) { p.x += q[0] / pts.length; p.y += q[1] / pts.length; p.z += q[2] / pts.length; }
    const fx = Math.sin(yaw), fz = -Math.cos(yaw);
    for (let k = 0; k < 9; k++) {
      aim(p, v); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of pts) { v3.set(...q).project(camera); const x = (v3.x + 1) * v.w / 2 - v.cx, y = (1 - v3.y) * v.h / 2 - v.cy; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const m = p.half * 2 / v.h, dx = (x0 + x1) / 2 * m, dy = -(y0 + y1) / 2 * m / Math.sin(STEEP); p.x += dx * -fz + dy * fx; p.z += dx * fx + dy * fz; p.half = Math.max(250, p.half * Math.max((x1 - x0) / (v.wide * 0.84), (y1 - y0) / (v.high * 0.84), 0.2));
    }
    return p;
  }
  /** Behind and above the road, u of the way down it, looking ahead. */
  function onRoad(u) {
    const p = level.spline.getPointAt(clamp(u, 0, 1)), q = level.spline.getPointAt(Math.min(0.999, u + 0.14)), l = Math.max(1, Math.hypot(q.x - p.x, q.z - p.z)), ux = (q.x - p.x) / l, uz = (q.z - p.z) / l, sway = Math.sin(u * Math.PI * 2) * 30, x = p.x - ux * 220 - uz * sway, z = p.z - uz * 220 + ux * sway;
    return poseOf([x, Math.max(p.y + 115, clearHeightAt(level.files.city, x, z, p.y) + 75), z], [q.x, q.y + 6, q.z], FOV);
  }
  /** Around the city, a third of the way. */
  const aroundCity = (t) => { const p = whole(); return { ...p, half: p.half * 0.62, pitch: 0.5, yaw: p.yaw - 1 + t * 2, fov: FOV }; };

  /* point the camera; never into a hill */
  function aim(p, v = go.view()) {
    const c = cameraOf(p), floor = p.fov > 10 ? heightAt(c.at[0], c.at[2]) + 25 : -Infinity; camera.up.set(...c.up); camera.position.set(c.at[0], Math.max(c.at[1], floor), c.at[2]); camera.lookAt(p.x, p.y, p.z);
    camera.fov = p.fov; camera.aspect = v.w / v.h; camera.near = p.fov < 10 ? Math.max(4, c.far - 4000) : Math.max(3, c.far * 0.03); camera.far = c.far + WIDE + 12000; scene.fog.near = c.far + 5000; scene.fog.far = c.far + WIDE;
    if (v.w / 2 - v.cx || v.h / 2 - v.cy) camera.setViewOffset(v.w, v.h, v.w / 2 - v.cx, v.h / 2 - v.cy, v.w, v.h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }

  // @sec: moving
  /** Run a motion: at(ms since its start) -> { pose, flat }, for ms; then() when it got there. */
  function run(ms, at, then, kind = '') { motion = { t0: 0, ms, at, then, kind }; resting = false; if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; const m = motion; if (!m || !on) return; if (!m.t0) m.t0 = now; const t = Math.min(m.ms, now - m.t0), s = m.at(t); pose = s.pose; flat = s.flat ?? 0;
    if (t >= m.ms) { motion = null; m.then?.(); } go.frame(); if (motion && !raf) raf = requestAnimationFrame(tick);
  }
  function hide() { on = false; flat = 1; motion = null; resting = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } go.canvas.style.visibility = 'hidden'; }
  const rest = () => { resting = true; pose = whole(); flat = 0; };
  /** Down the road and up again, from the pose one is in. */
  function tour(from, fade) {
    const city = level.files.sf, ride = city ? 7000 : clamp(level.length / 420, 9, 20) * 1000, on1 = city ? aroundCity : onRoad, end = whole(), way = (t) => { const k = clamp(t / ride, 0, 1); return k + (Math.sin(2 * Math.PI * k) / (2 * Math.PI)) * -0.35; }; // sets off and arrives gently
    let soft = null, was = 0; const ridden = (t) => { const p = on1(way(t)); if (!soft) soft = p; else { const k = 1 - Math.exp(-3.4 * clamp((t - was) / 1000, 0, 0.05)); soft = between(soft, p, k); } was = t; return soft; }; // hairpins do not swing the camera about
    let up = null; run(DIVE + ride + RISE, (t) => {
      const f = fade ? 1 - smoothstep(0, FADE, t) : 0;
      if (t < DIVE) return { pose: between(from, on1(0), ease(t / DIVE)), flat: f };
      if (t < DIVE + ride) return { pose: ridden(t - DIVE), flat: 0 };
      up = up || pose; return { pose: between(up, end, ease((t - DIVE - ride) / RISE)), flat: 0 };
    }, rest);
  }
  const api = {
    get on() { return on; }, get flat() { return on ? flat : 1; }, get resting() { return resting; }, get moving() { return !!motion; }, get leaving() { return motion?.kind === 'leave'; }, get id() { return level?.id; }, get places() { return level?.places || []; }, get pose() { return pose; },
    load, choose, hide,
    /** From the flat map, seen as v (see above()), to the ground: how = 'tour' flies down the road first, 'tip' only tips over, 'cut' is there at once. */
    enter(v, how) {
      if (!level || lost) return; on = true; go.canvas.style.visibility = 'visible'; const from = above(v); pose = from;
      if (how === 'cut') { rest(); go.frame(); } else if (how === 'tour') tour(from, true); else { const to = whole(); run(1300, (t) => ({ pose: between(from, to, ease(t / 1300)), flat: 1 - smoothstep(0, FADE, t) }), rest); }
    },
    /** Once more down the road. */
    again() { if (on && pose) tour(pose, false); },
    /** All of the road, from wherever one is. */
    whole(calm) { if (!on) return; if (calm) { rest(); go.frame(); return; } const from = pose, to = whole(); run(900, (t) => ({ pose: between(from, to, ease(t / 900)) }), rest); },
    /** Back up to the flat map: then(view) with the view { lat, lon, zoom } to go on from. */
    leave(calm, then) {
      if (!on) return; const [lat, lon] = level.ground.from(pose.x, pose.z), v = { lat, lon, zoom: clamp(zoomFor(lat, pose.half * 2 / go.view().h * 1.25), 4, 15.5) }, from = pose, to = above(v), end = () => { hide(); then(v); };
      if (calm) { end(); go.frame(); return; } go.lying?.(v); run(LIFT, (t) => ({ pose: between(from, to, ease(t / LIFT)), flat: smoothstep(LIFT - 300, LIFT, t) }), end, 'leave');
    },
    stop() { motion = null; resting = false; flat = 0; },
    /** The place in the middle and how near it is, as the flat map says it. */
    seen() { const [lat, lon] = level.ground.from(pose.x, pose.z); return { lat, lon, zoom: clamp(zoomFor(lat, pose.half * 2 / go.view().h), 4, 15.5) }; },
    /** A hand turns the picture about its middle, by pixels. */
    turn(dx, dy) { if (!pose) return; api.stop(); pose = { ...pose, yaw: pose.yaw - dx * 0.006, pitch: clamp(pose.pitch + dy * 0.005, 0.2, 1.5) }; go.frame(); },
    /** Two fingers push the ground along. */
    push(dx, dy) {
      if (!pose) return; api.stop(); const m = pose.half * 2 / go.view().h, fx = Math.sin(pose.yaw), fz = -Math.cos(pose.yaw), r = -dx * m, f = dy * m / Math.max(0.4, Math.sin(pose.pitch)), c = level.files.city, x = clamp(pose.x - fz * r + fx * f, c.x0, c.x0 + (c.nx - 1) * c.cell), z = clamp(pose.z + fx * r + fz * f, c.z0, c.z0 + (c.nz - 1) * c.cell); pose = { ...pose, x, z, y: heightAt(x, z) }; go.frame();
    },
    /** Nearer (d > 0) or further, in steps of the map's zoom. -> 'out' or 'in' when that goes past what this ground can show. */
    zoom(d) { if (!pose) return ''; api.stop(); const all = whole().half, half = pose.half * 2 ** -d; if (half > all * 1.5) return 'out'; pose = { ...pose, half: Math.max(60, half) }; go.frame(); return level.files.sf && half < all * 0.4 ? 'in' : ''; },
    /** Where a place stands in the picture, in px: [x, y]. Behind the camera: far outside. */
    project(lat, lon) { const p = spotOf(lat, lon); return api.spot([p.x, p.y + 5, p.z]); },
    spot(at) { const v = go.view(); v3.set(...at).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -1) return [-9999, -9999]; v3.applyMatrix4(camera.projectionMatrix); return [(v3.x + 1) * v.w / 2, (1 - v3.y) * v.h / 2]; },
    /** Point the camera, before anything is placed on the picture. */
    aim() { if (!on || !pose) return; if (resting) pose = whole(); aim(pose); },
    draw() {
      if (!on || !pose) return; const v = go.view(), dpr = Math.min(2, devicePixelRatio || 1), s = renderer.getSize(new THREE.Vector2()); if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr); if (s.x !== v.w || s.y !== v.h) renderer.setSize(v.w, v.h, false);
      for (const l of level.lines) l.material.resolution.set(v.w, v.h); renderer.setScissorTest(true); const b = v.seen || { x: 0, y: 0, w: v.w, h: v.h }; renderer.setScissor(b.x, v.h - b.y - b.h, b.w, b.h); renderer.render(scene, camera); // only what the list leaves free
    },
  };
  return api;
}
