/* The ground of a level in 3D, under the Overworld's own map. The flat map lies on top of it as a clear sheet: when one goes to a road the sheet fades, the camera tips over, flies down the road
   and rises again until all of it shows. Pins and names stay on the sheet; project() tells where they belong. overworld.js decides when, this file draws. Loaded with the first road one goes to. */
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { parseTerrain } from './game/world/terrain.js';
import { lightFor } from './game/render/light.js';
import { createSharp, sharpen } from './overworld_sharp.js';
import { FLAT_FOV, between, cameraOf, groundOf, metresPerPixel, poseOf, zoomFor } from './overworld_fly.js';
import { placeName } from './game/core/units.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const FOV = 50, REST_FOV = 38, STEEP = 47 * Math.PI / 180, DIVE = 3000, RISE = 2800, FADE = 450, LIFT = 700; // degrees; ms down to the road, up from its end, for the flat map to fade, and back up to it
const PACE = 2, WAITS = 260, LEVELS = 1.4, SEEN = 1000, GROW = 1.35, GROW_MS = 9000, BELOW = 700, HAZY = 2200; // on the way into the street: doublings a second; half the height of the picture (m) near which it waits for the game; how many doublings before the end it levels out; ms the two pictures lie over each other; how much the last picture grows by itself while no new one comes, and over how long
const UPWARD = 2600, READY = 4000; // ms: from a level's map up over all of its road; how long that waits at most until the place stands
const CITY_EX = 1.5, LAND = 16000, FAR = 48000, ROUND = 200000, RIM = 420, NIGHT = 0x0b1224; // how much taller San Francisco is drawn; how far the land around a level goes (m), and around a city that builds itself while the map is still high above it; how far the flat map goes on around a level for that; how wide the rim is where its own ground fades into that land (m)

// @sec: the ground
/** A grid of ground as a mesh. at(x, z) -> height; pic(x, z) -> [u, v] in its picture; cell(x, z): where it lies on the sharp tiles. skip(x, z): no ground there; solid(x, z): how solid it is, 0 to 1. */
function sheet({ x0, z0, nx, nz, cell }, at, pic, { skip = null, solid = null, cell: tileCell = null } = {}) {
  const pos = [], uv = [], col = [], idx = [], on = [], land = [], add = (x, y, z) => { pos.push(x, y, z); uv.push(...pic(x, z)); if (tileCell) { on.push(...tileCell(x, z)); land.push(x, z); } if (solid) col.push(1, 1, 1, solid(x, z)); };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * cell, z = z0 + j * cell; add(x, at(x, z), z); }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; if (skip && skip(x0 + i * cell, z0 + j * cell) && skip(x0 + (i + 1) * cell, z0 + (j + 1) * cell)) continue; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (solid) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); if (tileCell) { g.setAttribute('aCell', new THREE.Float32BufferAttribute(on, 2)); g.setAttribute('aLand', new THREE.Float32BufferAttribute(land, 2)); } g.setIndex(idx); g.computeVertexNormals();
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
  return { tex, /** For land so wide that the bend shows. */ exact(x, z) { const [la, lo] = ground.from(x, z); return [(tx(lo) - X) / W, 1 - (ty(la) - Y) / H]; }, end() { gone = true; clearTimeout(timer); tex.dispose(); }, pic(x, z) { const u = (x - x0) / (x1 - x0), v = (z - z0) / (z1 - z0); return [0, 1].map((k) => (nw[k] * (1 - u) + ne[k] * u) * (1 - v) + (sw[k] * (1 - u) + se[k] * u) * v); } };
}

/** The level's own photos of the ground right beside its road, half a metre a pixel (tools/tracks/near_color.py): the same file that skating it needs. uNearOn goes up once they are here. */
function nearPhotos(m) {
  const sq = m.tiles.split(' ').map((t) => t.split(',').map(Number)), xs = sq.map((t) => t[0]), zs = sq.map((t) => t[1]), i0 = Math.min(...xs), j0 = Math.min(...zs), w = Math.max(...xs) - i0 + 1, d = Math.max(...zs) - j0 + 1, side = m.px + 2 * m.gutter, no = new Uint8Array(w * d * 4);
  sq.forEach(([i, j], k) => { const o = ((j - j0) * w + i - i0) * 4; no[o] = (k + 1) & 255; no[o + 1] = (k + 1) >> 8; }); const at = new THREE.DataTexture(no, w, d); at.needsUpdate = true;
  return { asked: false, uniforms: { uNearColor: { value: null }, uNearAt: { value: at }, uNearBox: { value: new THREE.Vector4(i0 * m.tile_m, j0 * m.tile_m, w, d) }, uNearTile: { value: new THREE.Vector4(m.tile_m, m.px, m.gutter, m.cols) }, uNearSheet: { value: new THREE.Vector2(m.cols * side, m.rows * side) }, uNearOn: { value: 0 } },
    end() { at.dispose(); this.uniforms.uNearColor.value?.dispose(); this.gone = true; } };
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
    new THREE.MeshLambertMaterial({ color: 0x8d949c }),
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
const dirOf = (track) => (track.id === 'sf' ? 'game/data/' : (track.baseUrl || `game/tracks/${track.id}/`));
function filesOf(track, built) { // built: the place builds itself (overworld_build.js), so its stand-in is not needed
  const key = `${track.id}|${track.baseUrl || ''}`, kept = cache.get(key); if (kept) { cache.delete(key); cache.set(key, kept); return kept; } // the one used last goes last
  const sf = track.id === 'sf', dir = dirOf(track), p = (async () => {
    const [meta, routes, city, houses] = await Promise.all([get(sf ? 'data/meta.json' : `${dir}meta.json`, 'json'), get(sf ? 'data/routes.json' : `${dir}routes.json`, 'json'), get(`${dir}terrain_city.bin`, 'arrayBuffer'), sf && !built ? get('data/buildings.bin', 'arrayBuffer', false) : null]);
    const photo = !sf && meta.ground_albedo?.file, [vista, picture] = await Promise.all([!sf && meta.vista ? get(`${dir}${meta.vista}`, 'arrayBuffer', false) : null, photo ? new THREE.TextureLoader().setCrossOrigin('anonymous').loadAsync(`${dir}${photo}`).catch(() => null) : null]);
    if (picture) { picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8; }
    return { sf, dir, meta, routes: routes.routes || [], city: parseTerrain(city), vista: vista && parseTerrain(vista), picture, houses };
  })();
  cache.set(key, p); p.catch(() => cache.delete(key)); for (const [k, old] of cache) { if (cache.size <= KEEP) break; if (k !== key) { cache.delete(k); old.then((o) => o.picture?.dispose()).catch(() => {}); } }
  return p;
}
/** The part of a road from a to b metres down it. */
function cut(poly, a, b) {
  const out = []; let s = 0; for (let i = 1; i < poly.length; i++) { const p = poly[i - 1], q = poly[i], l = Math.hypot(q[0] - p[0], q[2] - p[2]), at = (t) => p.map((v, k) => v + (q[k] - v) * clamp(t, 0, 1)); if (l && s + l > a && s < b) { if (!out.length) out.push(at((a - s) / l)); out.push(at((b - s) / l)); } s += l; }
  return out.length > 1 ? out : poly;
}

/** The same road with a point at least every `most` metres, so that it follows the ground. */
const close = (p, most) => p.flatMap((q, i) => { if (!i) return [q]; const o = p[i - 1], n = Math.ceil(Math.hypot(q[0] - o[0], q[2] - o[2]) / most) || 1; return Array.from({ length: n }, (_, k) => o.map((v, j) => v + (q[j] - v) * (k + 1) / n)); });

// @sec: the stage
/** go = { sparing(): whether to load little, canvas, frame(): something changed, draw the map again (it calls draw()), soon(): the same with the next picture, once for all that ask, tile(z, x, y) -> an air photo of the map or null, view() -> { w, h: of the picture, cx, cy: the middle of what one sees of it, wide, high: how much of it is free } }. null where the device can't draw in 3D. */
export function createStage(go) { // go.enters: zooming in leads on into the map of any place, not only into San Francisco's; go.builds: places build themselves (overworld_build.js); go.flatTile(z, x, y): the same for the map one comes from
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: go.canvas, antialias: true, powerPreference: 'low-power' }); } catch { return null; }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 4, 60000), sun = new THREE.DirectionalLight(0xfff1d6, 1.9), hemi = new THREE.HemisphereLight(0xd9ecff, 0x263244, 1.5), v3 = new THREE.Vector3(), v4 = new THREE.Quaternion();
  scene.background = new THREE.Color(NIGHT); scene.fog = new THREE.Fog(NIGHT, 1, 2); sun.position.set(-1, 1.15, -0.55); scene.add(sun, hemi);
  let landing = null, diving = null, level = null, asked = 0, on = false, flat = 1, pose = null, motion = null, resting = false, raf = 0, lost = false; // flat: how much of the flat map lies on top; resting: all of the road shows, also after the window changed
  go.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; hide(); drop(); go.frame(); }); go.canvas.addEventListener('webglcontextrestored', () => { lost = false; });

  /** The light of an hour, on everything: { key, dir, sky, ground: colours ready for the shaders, night }. */
  let shines = null; function shine(L) { shines = L; sun.intensity = hemi.intensity = 1; sun.color.copy(L.key); sun.position.copy(L.dir); hemi.color.copy(L.sky); hemi.groundColor.copy(L.ground); level?.real?.light(L); street(); }
  const asphalt = { value: new THREE.Color() }, ROAD = new THREE.Color(0.184, 0.204, 0.238), air = { color: new THREE.Color(), part: 0 }; // a level's streets in this light, as bright as the game's, and the haze before them
  const street = () => asphalt.value.copy(shines.key).multiplyScalar(shines.dir.y).add(shines.sky).multiplyScalar(1 / Math.PI).multiply(ROAD).lerp(air.color, air.part).convertLinearToSRGB();
  const lightOf = (l) => { const c = (q, k) => new THREE.Color().setRGB(...q, THREE.SRGBColorSpace).multiplyScalar(k); return { key: c(l.keyColor, 1.6), dir: new THREE.Vector3(...l.dir).normalize(), sky: c(l.skyLight, 2.2), ground: c(l.ground, 2.2), night: l.night }; }; // as strong as in game/render/sky.js
  const some = () => ({ key: new THREE.Color(), dir: new THREE.Vector3(), sky: new THREE.Color(), ground: new THREE.Color(), night: 0 }), mix = (a, b, k, to) => { for (const c of ['key', 'sky', 'ground']) to[c].lerpColors(a[c], b[c], k); to.dir.lerpVectors(a.dir, b.dir, k).normalize(); to.night = a.night + (b.night - a.night) * k; return to; }; // one light on its way to another
  const lightIn = (l) => { const col = (a, k) => new THREE.Color(...a).multiplyScalar(k); return l && { key: col(l.key, 1.6), dir: new THREE.Vector3(...l.dir).normalize(), sky: col(l.sky, 2.2), ground: col(l.ground, 2.2), night: l.night }; }; // as the game says it
  const MAPS = { key: sun.color.clone().multiplyScalar(sun.intensity), dir: sun.position.clone().normalize(), sky: hemi.color.clone().multiplyScalar(hemi.intensity), ground: hemi.groundColor.clone().multiplyScalar(hemi.intensity), night: 0 }, DAY = lightOf({ ...lightFor(40, 0.1, 0, true), dir: [-0.6, 0.7, 0.35] }); // the map's own light, and a clear day in a level
  function drop() { if (!level) return; level.build?.end(); for (const a of [...level.air, level.sharp, level.near, level.real]) a?.end(); scene.remove(level.group); level.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); o.dispose?.(); }); level = null; }
  const builds = () => !!go.builds && !go.sparing?.(); // on beta: the real city and the real roads build themselves
  const heightAt = (x, z) => { let y = level.files.city.at(x, z); if (y !== y && level.files.vista) y = level.files.vista.at(x, z); return y === y ? y * level.ex : 0; };

  /** Bring a level in, out of sight. -> whether it can be shown. */
  async function load(track) {
    const mine = ++asked; if (level?.id === track.id && !level.build?.state.failed.length) return !lost; // parts that did not come are asked for once more
    const B = builds() ? await import('./overworld_build.js').catch(() => null) : null; if (mine !== asked) return false; const isCity = track.id === 'sf', prepared = B?.prepare({ THREE, sf: isCity, dir: dirOf(track), ex: isCity ? CITY_EX : 1, read: B.steady }), no = () => { prepared?.then((p) => p.end(), () => {}); return false; };
    let files; try { files = await filesOf(track, !!B); } catch { return no(); } const ground = groundOf({ lat: track.lat, lon: track.lon, ...files.meta });
    if (mine !== asked || lost || !ground || !files.routes.some((r) => r.poly?.length > 1)) return no();
    drop(); const { sf, city, vista } = files, ex = sf ? CITY_EX : 1, group = new THREE.Group(), x1 = city.x0 + (city.nx - 1) * city.cell, z1 = city.z0 + (city.nz - 1) * city.cell, air = [], tile = go.tile, changed = go.soon; level = { id: track.id, files, ground, ex, group, air, lines: [], places: [], once: 0, site: !!B };
    const step = Math.max(1, Math.ceil(Math.max(city.nx, city.nz) / 440)), fine = { x0: city.x0, z0: city.z0, nx: Math.floor((city.nx - 1) / step) + 1, nz: Math.floor((city.nz - 1) / step) + 1, cell: city.cell * step }, a = files.meta.ground_albedo;
    const heights = (x, z) => Math.max(sf ? 0 : -50, city.h[clamp(Math.round((z - city.z0) / city.cell), 0, city.nz - 1) * city.nx + clamp(Math.round((x - city.x0) / city.cell), 0, city.nx - 1)]) * ex;
    let rough = null; const real = level.real = B && !sf ? B.levelGround({ THREE, meta: files.meta, dir: files.dir, srcOf: (p) => p }) : null; shine(real ? DAY : MAPS); // real: the ground is drawn as in the game
    const site = !!B, wears = [], plain = site && sf; // site: the place builds itself out of the map one comes from; plain: its ground is one of the parts, so no photos at all
    let map = files.picture, pic = a && ((x, z) => [(x - a.x0) / a.width_m, 1 - (z - a.z0) / a.depth_m]); if (!map && !plain) { const p = airPhoto(ground, [city.x0, city.z0, x1, z1], 12, tile, changed); air.push(p); map = p.tex; pic = p.pic; }
    const mid0 = [(city.x0 + x1) / 2, (city.z0 + z1) / 2], deep = (x, z) => Math.min(x - city.x0, x1 - x, z - city.z0, z1 - z); // m from the edge of its own ground
    /* the land around it: the level's own wide view, or a plain */
    const WIDE = plain ? FAR : LAND, cell = vista ? vista.cell : 1000, wx0 = vista ? vista.x0 : city.x0 - WIDE - 4000, wz0 = vista ? vista.z0 : city.z0 - WIDE - 4000, i0 = Math.max(0, Math.floor((city.x0 - WIDE - wx0) / cell)), j0 = Math.max(0, Math.floor((city.z0 - WIDE - wz0) / cell));
    const wide = { x0: wx0 + i0 * cell, z0: wz0 + j0 * cell, cell, nx: Math.min(vista ? vista.nx - i0 : 1e9, Math.ceil((x1 - city.x0 + 2 * WIDE) / cell)), nz: Math.min(vista ? vista.nz - j0 : 1e9, Math.ceil((z1 - city.z0 + 2 * WIDE) / cell)) };
    const low = (x, z) => (vista ? vista.at(clamp(x, vista.x0, vista.x0 + (vista.nx - 1) * vista.cell), clamp(z, vista.z0, vista.z0 + (vista.nz - 1) * vista.cell)) - 40 * smoothstep(0, RIM, deep(x, z)) : -4);
    const edge = [wide.x0, wide.z0, wide.x0 + (wide.nx - 1) * cell, wide.z0 + (wide.nz - 1) * cell], far = plain || (real && real.around) ? null : airPhoto(ground, edge, 11, tile, changed); if (far) air.push(far);
    const sharp = level.sharp = plain || (real && real.around) ? null : createSharp({ renderer, ground, box: edge, tile, changed, layers: matchMedia('(pointer: coarse)').matches ? 64 : 128, height: (x, z) => { const y = city.at(x, z); return (y === y ? y : low(x, z)) * ex; } }), near = sharp && files.meta.near_color && files.picture ? level.near = nearPhotos(files.meta.near_color) : null, on = sharp?.cell;
    const look = (o, close = null) => { const m = new THREE.MeshLambertMaterial(o); return sharp ? sharpen(m, sharp.uniforms, close) : m; };
    if (site) { // the flat map laid over the hills: it looks the same at first, and the scan takes it away
      const inner = [city.x0, city.z0, x1, z1], a1 = airPhoto(ground, inner, sf ? 12 : 13, go.flatTile, changed), a2 = airPhoto(ground, edge, plain ? 10 : 11, go.flatTile, changed); air.push(a1, a2);
      for (const [g, p] of [[sheet(fine, heights, a1.pic), a1], [sheet(wide, low, a2.pic, { skip: (x, z) => deep(x, z) > RIM }), a2]]) { const m = new THREE.MeshBasicMaterial({ map: p.tex, fog: true }); if (!(plain && p === a2)) wears.push([m, 'under']); group.add(new THREE.Mesh(g, m)); }
      if (plain) { // the land of the city in the colours of its real ground, for the scan to uncover until that is here
        const g = sheet(fine, heights, a1.pic), y = g.attributes.position.array, c = new Float32Array(y.length), tint = B.landTint(THREE); for (let k = 0; k < y.length; k += 3) tint(y[k + 1] / ex).toArray(c, k);
        g.setAttribute('color', new THREE.BufferAttribute(c, 3)); rough = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: 8, polygonOffsetUnits: 200 })); group.add(rough); wears.push([rough.material, 'ground']);
      }
    }
    if (site) { // the flat map goes on around that land, as the place begins to build itself while one is still high above it
      const cell = 5000, n = 2 * ROUND / cell, out = { x0: mid0[0] - ROUND, z0: mid0[1] - ROUND, cell, nx: n + 1, nz: n + 1 }, a3 = airPhoto(ground, [out.x0, out.z0, mid0[0] + ROUND, mid0[1] + ROUND], 8, go.flatTile, changed); air.push(a3);
      group.add(new THREE.Mesh(sheet(out, () => -60, a3.exact, { skip: (x, z) => x > edge[0] + 200 && x < edge[2] - 200 && z > edge[1] + 200 && z < edge[3] - 200 }), new THREE.MeshBasicMaterial({ map: a3.tex, fog: true })));
    }
    if (!plain) {
      const none = () => [0, 0], far99 = (g) => { g.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(99), 1)); return g; };
      const own = new THREE.Mesh(real ? far99(sheet(fine, heights, none)) : sheet(fine, heights, pic, { solid: (x, z) => smoothstep(0, RIM, deep(x, z)), cell: on }), real ? real.own : look({ map, vertexColors: true, transparent: true }, near));
      const around = new THREE.Mesh(real?.around ? far99(sheet(wide, low, none, { skip: (x, z) => deep(x, z) > RIM })) : sheet(wide, low, far.pic, { skip: (x, z) => deep(x, z) > RIM, cell: on }), real?.around || look({ map: far.tex })); group.add(own, around); wears.push([own.material, 'show'], [around.material, 'show']);
    }
    if (sf) {
      const boxes = files.houses && buildMiniCityBoxes(files.houses, ex); if (boxes) group.add(boxes);
      for (const r of files.routes) { line(r.poly.map((q) => [q[0], q[1] * ex + 8, q[2]]), r.color || '#5ef2ff', 4); level.places.push({ name: placeName(r.name.replace(/^.*?: /, '')), at: [r.start.p[0], r.start.p[1] * ex + 8, r.start.p[2]], color: r.color || '#5ef2ff' }); }
    }
    if (site) {
      const road = files.routes.find((r) => r.id === files.routes[0].id).poly, mid = sf ? ground.to(...TOWN) : [road[0][0], road[0][2]], reach = Math.max(...[[city.x0, city.z0], [x1, city.z0], [city.x0, z1], [x1, z1]].map(([x, z]) => Math.hypot(x - mid[0], z - mid[1])));
      level.build = B.createBuild({ THREE, parent: group, camera, sf, dir: files.dir, meta: files.meta, at: (x, z) => city.at(x, z), box: [city.x0, city.z0, x1, z1], ex, heart: mid, reach, beyond: sf ? 0 : LAND, asphalt: sf ? null : asphalt, touch: matchMedia('(pointer: coarse)').matches, changed, prepared });
      for (const [m, how] of wears) level.build.wear(m, how); if (rough) level.build.rough(rough);
    }
    scene.add(group); return true;
  }
  /* A line of the same width near and far. Three layers: where a hill hides it a thin faint one, each pixel painted once (the pieces of a line overlap, which showed as a row of discs); then a dark rim and the line itself, both hiding what is
     behind them, so that where two parts cross one sees which is nearer. `nearer` is the share of the way to the camera that a layer counts as nearer than it is,
     or the ground would bite into the line, and the rim of one piece into the next. */
  function line(points, color, wide, strong = 1) {
    const g = new LineGeometry(); g.setPositions(points.flat());
    for (const [ink, width, opacity, seen, nearer] of [[color, wide * 0.5, 0.3 * strong, false, 0], ['#06131f', wide + 2.5, 0.8 * strong, true, 0.002], [color, wide, strong, true, 0.03]]) {
      const m = new LineMaterial({ color: ink, linewidth: width, transparent: true, opacity, depthTest: seen, depthWrite: seen }), l = new Line2(g, m), once = ++level.once & 255 || (level.once = 1); // its own number in the stencil
      Object.assign(m, { stencilWrite: true, stencilRef: once, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, onBeforeCompile: (q) => { q.vertexShader = q.vertexShader.replace('#include <logdepthbuf_vertex>', `gl_Position.z += projectionMatrix[3][2] * ${(1 / (1 - nearer) - 1).toFixed(5)};\n#include <logdepthbuf_vertex>`); }, customProgramCacheKey: () => `nearer${nearer}` }); l.frustumCulled = false; l.renderOrder = level.lines.length + 1; if (!seen) l.userData.faint = opacity; level.group.add(l); level.lines.push(l);
    }
  }
  /** Which run is chosen: { id, of, a, b }, as in the catalog. The rest of its road stays faint. */
  function choose(run) {
    if (!level || level.files.sf) return; const road = level.files.routes.find((r) => r.id === (run?.of || run?.id)) || level.files.routes.reduce((p, q) => ((q.drop || 0) > (p.drop || 0) ? q : p)), key = `${road.id}/${run?.a}/${run?.b}`; if (level.key === key) return; level.key = key;
    for (const l of level.lines) { level.group.remove(l); l.geometry.dispose(); l.material.dispose(); } level.lines = [];
    const own = run?.of ? cut(road.poly, run.a, run.b) : road.poly, up = (p) => close(p, 15).map((q) => [q[0], Math.max(q[1], heightAt(q[0], q[2])) + 5, q[2]]); if (own !== road.poly) line(up(road.poly), '#5ef2ff', 2.5, 0.5); line(up(own), '#5ef2ff', 4.5); level.top = [own[0], close(own, 10)[1]];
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
  function whole(v = go.view(), fov = REST_FOV) {
    const pts = aims(), a = pts[0], b = pts[level.files.sf ? 1 : pts.length - 1], up = level.files.sf ? 0 : Math.atan2(a[0] - b[0], b[2] - a[2]); let best = null;
    for (const off of level.files.sf ? [0] : [0, -0.5, 0.5, -1, 1, -1.5, 1.5]) { const p = fit(pts, up + off, v, fov), cost = p.half * (1 + 0.16 * Math.abs(off)); if (!best || cost < best.cost) best = { cost, p }; }
    return best.p;
  }
  function fit(pts, yaw, v, fov) {
    const p = { x: 0, y: 0, z: 0, half: 1500, pitch: STEEP, yaw, fov }; for (const q of pts) { p.x += q[0] / pts.length; p.y += q[1] / pts.length; p.z += q[2] / pts.length; }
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
  /** Where the city builds itself: low around downtown while its towers rise, then back over the hills in the middle. */
  const TOWN = [37.7915, -122.4015], HILLS = [37.764, -122.436];
  function overTown(t) {
    const k = ease(clamp((t - 0.45) / 0.55, 0, 1)), [ax, az] = level.ground.to(...TOWN), [bx, bz] = level.ground.to(...HILLS), x = ax + (bx - ax) * k, z = az + (bz - az) * k;
    return { x, z, y: heightAt(x, z) + 60, half: 950 + 700 * k, pitch: 0.34 + 0.1 * k, yaw: 0.55 - 1.5 * t, fov: FOV };
  }
  /** Around the city, a third of the way. */
  const aroundCity = (t) => { if (level.build) return overTown(t); const p = whole(); return { ...p, half: p.half * 0.62, pitch: 0.5, yaw: p.yaw - 1 + t * 2, fov: FOV }; };

  /* point the camera; never into a hill */
  function aim(p, v = go.view()) {
    const c = cameraOf(p), floor = p.fov > 10 ? heightAt(c.at[0], c.at[2]) + 25 : -Infinity; camera.up.set(...c.up); camera.position.set(c.at[0], Math.max(c.at[1], floor), c.at[2]); camera.lookAt(p.x, p.y, p.z);
    camera.fov = p.fov; camera.aspect = v.w / v.h; camera.near = p.fov < 10 ? Math.max(4, c.far - Math.max(4000, level.site ? p.half * 1.5 + c.far * 0.04 : 0)) /* room for the tilt and for the lines, which count as nearer */ : Math.max(3, c.far * 0.03); camera.far = c.far + LAND + 12000; scene.fog.near = c.far + 5000; scene.fog.far = c.far + LAND;
    shift(v);
  }
  const lens = (v, fov, near, far) => { Object.assign(camera, { fov, near, far, aspect: v.w / v.h }); shift(v); };
  function shift(v) {
    if (v.w / 2 - v.cx || v.h / 2 - v.cy) camera.setViewOffset(v.w, v.h, v.w / 2 - v.cx, v.h / 2 - v.cy, v.w, v.h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }

  // @sec: moving
  /** Run a motion: at(ms since its start) -> { pose, flat }, for ms; then() when it got there. */
  function run(ms, at, then, kind = '') { motion = { t0: 0, ms, at, then, kind }; resting = false; if (!raf) raf = requestAnimationFrame(tick); }
  function tick(now) {
    raf = 0; const m = motion; if (!m || !on) return; if (!m.t0) m.t0 = now; else m.t0 += Math.max(0, now - m.was - 60); m.was = now; /* after a hitch the flight goes on from where it was, it never jumps */ const t = Math.min(m.ms, now - m.t0), s = m.at(t); pose = s.pose; flat = s.flat ?? 0;
    if (t >= m.ms) { motion = null; m.then?.(); } go.frame(); if (motion && !raf) raf = requestAnimationFrame(tick);
  }
  function hide() { on = false; flat = 1; motion = null; resting = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } go.canvas.style.visibility = 'hidden'; }
  /** How much of the faint line behind the hills shows. Where a place builds itself, none on the way down its road. */
  const faint = (k) => { if (level.build) for (const l of level.lines) if (l.userData.faint) { l.material.opacity = l.userData.faint * k; l.visible = k > 0; } };
  const rest = () => { resting = true; pose = whole(); flat = 0; faint(1); };
  /** Down the road and up again, from the pose one is in. */
  function tour(from, fade, going = null) { // going(ms) -> the view of the flat map, where that is still flying: the dive takes over its speed
    const city = level.files.sf, ride = city ? (level.build ? 11000 : 7000) : clamp(level.length / 420, 9, 20) * 1000, on1 = city ? aroundCity : onRoad, end = whole(), way = (t) => { const k = clamp(t / ride, 0, 1); return k + (Math.sin(2 * Math.PI * k) / (2 * Math.PI)) * -0.35; }; // sets off and arrives gently
    let soft = null, was = 0; const ridden = (t) => { const p = on1(way(t)); if (!soft) soft = p; else { const k = 1 - Math.exp(-3.4 * clamp((t - was) / 1000, 0, 0.05)); soft = between(soft, p, k); } was = t; return soft; }; // hairpins do not swing the camera about
    let up = null, lies = !!going; run(DIVE + ride + RISE, (t) => {
      faint(clamp((t - DIVE - ride) / RISE * 2 - 1, 0, 1));
      const f = fade ? 1 - smoothstep(0, FADE, t) : 0;
      if (lies) { lies = f > 0; go.lying?.(going(lies ? t : 1e6)); }
      if (t < DIVE) return { pose: between(going ? above(going(t)) : from, on1(0), ease(t / DIVE)), flat: f };
      if (t < DIVE + ride) return { pose: ridden(t - DIVE), flat: 0 };
      up = up || pose; return { pose: between(up, end, ease((t - DIVE - ride) / RISE)), flat: 0 };
    }, rest);
  }
  const api = {
    get on() { return on; }, get flat() { return on ? flat : 1; }, get resting() { return resting; }, get moving() { return !!motion; }, get leaving() { return motion?.kind === 'leave'; }, get id() { return level?.id; }, /** How far the land goes around a place that builds itself (m); 0: it does not. */ get land() { return level?.site ? ROUND : 0; }, /** Nothing moves and all the pictures of this view are here. */ get idle() { return on && !motion && level?.sharp?.done !== false && level?.build?.done !== false; }, get build() { return level?.build; }, get sharp() { return level?.sharp?.stats; }, get places() { return level?.places || []; }, get pose() { return pose; },
    load, choose, hide,
    /** What the place builds is made ready bit by bit while nothing of it is drawn, so that it stands at the first picture. The graphics card gets it only then. */
    prime() {
      const mine = level; const step = () => { if (level !== mine || !mine?.build || on || lost || mine.build.made) return; const c = cameraOf(whole()); camera.position.set(...c.at); camera.fov = FOV; mine.build.update({ eye: camera.position, far: c.far, high: go.view().h, fov: FOV, still: true, idle: false }); setTimeout(step, 25); }; step(); // a slice of 5 ms each: the map one looks at stays smooth
    }, /** Its files, while another place still shows. */ ahead(track) { filesOf(track, builds()).catch(() => {}); },
    /** From the flat map, seen as v (see above()), to the ground: how = 'tour' flies down the road first, 'tip' only tips over, 'cut' is there at once. */
    enter(v, how, going = null) {
      if (!level || lost) return; on = true; go.canvas.style.visibility = 'visible'; const from = above(v); pose = from;
      if (how === 'cut') { level.build?.atOnce(); rest(); go.frame(); } else if (how === 'tour') tour(from, true, going); else { const to = whole(); run(1300, (t) => ({ pose: between(from, to, ease(t / 1300)), flat: 1 - smoothstep(0, FADE, t) }), rest); }
    },
    /* on the way into the street (overworld_drop.js) */
    /** One zoom from where one is down to the camera of the game, which loads meanwhile: it sets off at once, gets slower while the game takes its time but never stands still, and goes on once meet() is told where the game's camera is.
        light: a promise of the hour down there (game/render/light.js, plus dir) or of null; the ground takes it on while one flies. -> { meet(eye, each, fade, then), up() } or null.
        view: down only as far as this pose, to the map of the level (overlook()); without it to the street, or to San Francisco's map.
        eye = { p, q, fov, t: what it looks at, fog: [r, g, b, density], light } (the last three may be missing); each(view) gets the way as such a camera, shifted and magnified as this one: off = what setViewOffset takes; fade(ms): the picture of the game is ready below, this one can go; then(): arrived. */
    dive(light, view = null) {
      if (!on || !pose || diving) return null; const mine = level, from = pose, high = level.files.sf || !!view;
      const guess = view ? { ...view } : high ? { ...whole(), fov: FOV } : (([a, b]) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l; return poseOf([a[0] - ux * 4, a[1] + 2.4, a[2] - uz * 4], [a[0] + ux * 10, a[1] + 1, a[2] + uz * 10], 60); })(level.top); if (high && !view) guess.half *= 0.55;
      let litFrom = 0, end = guess, real = null, metAt = 0, s = 0, v = 0, was = 0, t = 0, told = 0, fading = 0, mag = 1, me = null; // s: how far it has zoomed, in doublings; v: doublings a second; mag: how much the picture itself is magnified
      /* While the page is busy building the game no picture can be drawn; the browser goes on magnifying the last one by itself, so that the zoom does not stand still */
      const grow = go.canvas.animate?.([{ transform: 'scale(1)' }, { transform: `scale(${GROW})` }], { duration: GROW_MS, easing: 'cubic-bezier(.3, .3, .5, 1)', fill: 'forwards' }), shown = () => { const m = grow && new DOMMatrixReadOnly(getComputedStyle(go.canvas).transform).a; return m > 0 ? m : 1; };
      const day = shines, goal = some(), now1 = some();
      let there = null; light?.then((light) => { if (there || !light) return; there = lightOf(light); litFrom = t; });
      const lit = (k) => { if (!there) return; if (!k) { shine(day); return; } shine(mix(day, real?.light ? mix(there, real.light, ease(clamp(metAt / 900, 0, 1)), goal) : there, k, now1)); }; // as told before, and once the game is there exactly its own
      const over = () => { diving = null; landing = null; grow?.cancel(); go.canvas.style.transform = ''; scene.fog.color.set(NIGHT); air.part = 0; lit(0); };
      /* the haze of the game, which comes on while one goes down: [r, g, b, density] of its fog, k: how much of it. Its curve as a straight line that touches it where it is steepest */
      const haze = ([r, g, b, d], k, far) => { const f = scene.fog, at = (a, b) => 1 / (1 / a + (1 / b - 1 / a) * k); f.color.set(NIGHT).lerp(air.color.setRGB(r, g, b), k); f.near = at(f.near, 0.25 / d); f.far = at(f.far, 1.41 / d); air.part = k * (1 - Math.exp(-((d * far) ** 2))); street(); };
      const step = (now) => {
        if (diving !== me) return; if (!on || level !== mine) { over(); me.lost = true; real?.then(); return; }
        const dt = was ? Math.min(60, now - was) : 16; was = now; t += dt; if (real) { metAt += dt; end = between(guess, real.pose, ease(clamp(metAt / 900, 0, 1))); }
        const all = view ? Math.max(0.5, Math.abs(Math.log2(from.half / end.half))) : Math.log2(from.half / end.half), most = high ? Math.max(view ? 0.3 : 0.15, all / 2.4) : PACE, hold = high ? all * 0.6 : Math.log2(from.half / WAITS), left = all - s; // while it waits it comes to rest over the start, almost
        const want = real ? Math.min(most, Math.sqrt(Math.max(0, left)) * 1.3 + left * 0.6) : Math.min(most, Math.max((hold - s) * 1.1, 0.06 * clamp((all * (high ? 0.8 : 1) - 3 * !high - s) / 0.5, 0, 1)));
        v = want < v ? Math.max(want, v - (real ? 9 : 4) * dt / 1000) : v + (want - v) * (1 - Math.exp(-dt / 350)); s = Math.min(all, s + v * dt / 1000); const there1 = real && all - s < 0.004 && metAt > 900; if (there1) s = all;
        const k = clamp(s / all, 0, 1), p = between(from, end, k); pose = p;
        if (!high) { const near = Math.log2(p.half / end.half); p.pitch = from.pitch + (1.36 - from.pitch) * smoothstep(0, 0.45, k); p.pitch += (end.pitch - p.pitch) * (1 - smoothstep(0, LEVELS, near)); const turn = Math.atan2(Math.sin(end.yaw - from.yaw), Math.cos(end.yaw - from.yaw)); p.yaw = from.yaw + turn * smoothstep(0, 0.72, k); }
        const c = cameraOf(p), m = smoothstep(0, high ? 0.8 : 0.4, k), v0 = go.view() /* the phone may be turned on the way */, w = { ...v0, cx: v0.cx + (v0.w / 2 - v0.cx) * m, cy: v0.cy + (v0.h / 2 - v0.cy) * m, seen: null }; camera.up.set(...c.up); camera.position.set(c.at[0], Math.max(c.at[1], heightAt(c.at[0], c.at[2]) + (there1 ? 0 : 2)), c.at[2]); camera.lookAt(p.x, p.y, p.z);
        if (there1) { camera.position.set(...real.eye.p); camera.quaternion.set(...real.eye.q); }
        lit(ease(clamp((t - litFrom) / 2600, 0, 1))); const thin = 1 - clamp(t / 900, 0, 1); for (const l of level.lines) { l.material.opacity = (l.userData.own ??= l.material.opacity) * thin; l.visible = thin > 0; }
        lens(w, p.fov, Math.max(0.5, c.far * 0.03), c.far + LAND + 12000); scene.fog.near = c.far + 5000; scene.fog.far = c.far + LAND; if (real?.eye.fog) haze(real.eye.fog, ease(clamp(metAt / 1200, 0, 1)) * (1 - smoothstep(BELOW, HAZY, p.half)), c.far);
        if (real && (high || p.half < BELOW * 2.5)) { // higher up its pictures would only cost time
          const z = 1 + (mag - 1) * (1 - smoothstep(fading ? fading + SEEN : 1e9, (fading || 0) + SEEN + 1200, t)) * (there1 ? 0 : 1), x = w.w / 2 - w.cx, y = w.h / 2 - w.cy; // magnified about its middle, as the canvas is
          real.each({ p: camera.position.toArray(), q: camera.quaternion.toArray(), fov: camera.fov, near: high ? 0 : c.far * Math.max(0.45 * smoothstep(0.3, 0.75, p.pitch), 0.28 * smoothstep(0.1, 0.3, p.pitch)) /* treetops between the camera and the rider are not flown through */, off: [w.w, w.h, x + w.w / 2 * (1 - 1 / z), y + w.h / 2 * (1 - 1 / z), w.w / z, w.h / z] });
          if (!fading && ++told > 8 && (high || p.half < BELOW)) { fading = t; real.fade(SEEN); }
        }
        if (!fading || t < fading + SEEN) { landing = w; go.frame(); landing = null; }
        if (there1 && fading && t >= fading + SEEN) { const f = real.then; over(); f(); return; } requestAnimationFrame(step);
      };
      motion = null; resting = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } requestAnimationFrame(step);
      return (diving = me = {
        meet(eye, each, fade, then) {
          const at = new THREE.Vector3(...eye.p), to = new THREE.Vector3(0, 0, -1).applyQuaternion(v4.set(...eye.q)), h = at.y - heightAt(at.x, at.z); if (eye.t) to.set(...eye.t); else to.multiplyScalar(high ? Math.max(3, h) / Math.max(0.2, -to.y) : 14).add(at); // what it looks at: the ground far below, or the rider
          mag = shown(); grow?.cancel(); go.canvas.style.transform = `scale(${mag})`; const its = lightIn(eye.light); if (its && !there) { there = its; litFrom = t; }
          real = { eye, light: its, each, fade, then, pose: poseOf(eye.p, to.toArray(), eye.fov) };
        },
        /** Not down after all: back up over the whole road. away: at once, whoever calls shows it again. */
        up(away = false) { if (diving !== me) return; over(); for (const l of mine.lines) { l.material.opacity = l.userData.own ?? l.material.opacity; l.visible = true; } if (!on || level !== mine) return; if (away) hide(); else api.whole(false); },
      });
    },
    /** Where the level's own map opens (game/open/aloft.js), as a pose, or as { p, t } for the game: all of the road in the whole picture, or a step nearer to what a hand has turned to. */
    overlook(fov) { if (resting || !pose) { const { w, h } = go.view(); return whole({ w, h, cx: w / 2, cy: h / 2, wide: w, high: h * 0.72 }, fov); } return { ...pose, half: pose.half * 0.8, pitch: clamp(pose.pitch, 0.35, 1.4), fov }; }, asView(p) { return { p: cameraOf(p).at, t: [p.x, p.y, p.z] }; },
    /** Up from the map of a place, whose picture still shows: this ground stands where the game's camera does, show(ms) is called once it can be seen, both go on together, and it ends over all of the road. each(view): as in dive(). calm: no flight. -> false where it can't. */
    rise(eye, each, show, then, calm = false) {
      if (!level || lost || diving) return false; const mine = level, end = whole(), from = calm ? end : poseOf(eye.p, eye.t, eye.fov), day = shines, its = lightIn(eye.light), now1 = some(), me = diving = { meet() {}, up() { if (diving === me) over(true); } }; let was = 0, t = 0, n = 0, first = 0, begun = calm ? 0 : -1;
      const over = (gone = false) => { diving = null; landing = null; shine(day); for (const l of mine.lines) { l.material.opacity = l.userData.own ?? l.material.opacity; l.visible = true; } if (gone) hide(); else if (level === mine) { rest(); go.frame(); } };
      on = true; motion = null; resting = false; flat = 0; go.canvas.style.visibility = 'visible'; go.canvas.style.transform = ''; level.build?.atOnce();
      const step = (now) => {
        if (diving !== me) return; if (level !== mine || !on) { diving = null; then(false); return; } t += was ? Math.min(60, now - was) : 16; was = now; first ||= now; n++;
        if (begun < 0 && ((n > 3 && level.build?.done !== false) || now - first > READY)) { begun = t; show(SEEN); } if (calm && n === 3) show(SEEN / 2);
        const k = begun < 0 ? 0 : clamp((t - begun) / UPWARD, 0, 1), p = between(from, end, ease(k)); pose = p; const c = cameraOf(p), m = calm ? 0 : 1 - smoothstep(0.1, 1, k), v0 = go.view(), w = { ...v0, cx: v0.cx + (v0.w / 2 - v0.cx) * m, cy: v0.cy + (v0.h / 2 - v0.cy) * m, seen: m ? null : v0.seen };
        camera.up.set(...c.up); camera.position.set(c.at[0], Math.max(c.at[1], heightAt(c.at[0], c.at[2]) + 2), c.at[2]); camera.lookAt(p.x, p.y, p.z); if (its) shine(mix(its, day, ease(k), now1));
        for (const l of level.lines) { l.material.opacity = (l.userData.own ??= l.material.opacity) * smoothstep(0, 0.5, k); l.visible = k > 0; }
        lens(w, p.fov, Math.max(0.5, c.far * 0.03), c.far + LAND + 12000); scene.fog.near = c.far + 5000; scene.fog.far = c.far + LAND;
        if (!calm && (begun < 0 || t < begun + SEEN)) each({ p: camera.position.toArray(), q: camera.quaternion.toArray(), fov: camera.fov, near: 0, off: [w.w, w.h, w.w / 2 - w.cx, w.h / 2 - w.cy, w.w, w.h] });
        landing = w; go.frame(); landing = null; if (k >= 1 && t > SEEN) { over(); then(true); return; } requestAnimationFrame(step);
      };
      requestAnimationFrame(step); return true;
    },
    /** Nobody looks at it for a long while: give the memory back. */
    rest() { asked++; hide(); drop(); renderer.setSize(1, 1, false); },
    /** Once more down the road. */
    again() { if (on && pose) tour(pose, false); },
    /** All of the road, from wherever one is. */
    whole(calm) { if (!on) return; if (calm) { level.build?.atOnce(); rest(); go.frame(); return; } const from = pose, to = whole(); run(900, (t) => ({ pose: between(from, to, ease(t / 900)) }), rest); },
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
    zoom(d) { if (!pose) return ''; api.stop(); const w = whole(), all = w.half, k = 2 ** -d, half = pose.half * k; if ((d < 0 || !level.site) && half > all * 1.5) return 'out'; if (level.site && d > 0 && pose.half > all) pose = { ...pose, x: w.x + (pose.x - w.x) * k, z: w.z + (pose.z - w.z) * k }; /* from high above: towards the place */ pose = { ...pose, half: Math.max(60, half) }; go.frame(); return (level.files.sf || go.enters) && half < all * 0.4 ? 'in' : ''; },
    /** Where a place stands in the picture, in px: [x, y]. Behind the camera: far outside. */
    project(lat, lon) { const p = spotOf(lat, lon); return api.spot([p.x, p.y + 5, p.z]); },
    spot(at) { const v = go.view(); v3.set(...at).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -1) return [-9999, -9999]; v3.applyMatrix4(camera.projectionMatrix); return [(v3.x + 1) * v.w / 2, (1 - v3.y) * v.h / 2]; },
    /** Point the camera, before anything is placed on the picture. */
    aim() { if (!on || !pose) return; if (resting) pose = whole(); if (landing) return; /* it is pointed already */ aim(pose); },
    draw() {
      if (!on || !pose) return; const v = landing || go.view(), dpr = Math.min(2, devicePixelRatio || 1), s = renderer.getSize(new THREE.Vector2()); if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr); if (s.x !== v.w || s.y !== v.h) renderer.setSize(v.w, v.h, false);
      /* the ground as sharp as the screen shows it; coarser on the way, where it passes by too fast to look at */
      const thrifty = !!go.sparing?.(), more = level.sharp?.update(camera, v.h * dpr, (motion ? 2.6 : 1.2) * (thrifty ? 2 : 1), !!motion), near = level.near;
      if (near && !near.asked && !thrifty && (motion ? pose.fov === FOV : pose.half < 700)) { near.asked = true; const mine = level; new THREE.TextureLoader().setCrossOrigin('anonymous').loadAsync(`${level.files.dir}${level.files.meta.near_color.file}`).then((t) => { if (near.gone) { t.dispose(); return; } Object.assign(t, { colorSpace: THREE.SRGBColorSpace, flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter }); near.uniforms.uNearColor.value = t; mine.nearAt = performance.now(); go.soon(); }).catch(() => {}); }
      const nearIn = near && level.nearAt ? clamp((performance.now() - level.nearAt) / 500, 0, 1) : 0; if (near) near.uniforms.uNearOn.value = nearIn; if ((more || (nearIn > 0 && nearIn < 1)) && !motion) go.soon();
      if (level.build?.update({ eye: camera.position, far: camera.position.distanceTo(v3.set(pose.x, pose.y, pose.z)), high: v.h, fov: camera.fov, still: true, idle: !motion }) && !motion) go.soon();
      for (const l of level.lines) l.material.resolution.set(v.w, v.h); renderer.setScissorTest(true); const b = v.seen || { x: 0, y: 0, w: v.w, h: v.h }; renderer.setScissor(b.x, v.h - b.y - b.h, b.w, b.h); renderer.render(scene, camera); // only what the list leaves free
    },
  };
  return api;
}
