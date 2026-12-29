/* Sharp air photos on the ground of the Overworld in 3D (overworld_flyover.js). The ground always has a coarse picture; on top of it come the tiles that the camera can make use of now, each as fine as a pixel of
   the screen shows and no finer, the coarser ones first. They lie in one stack of pictures of a fixed size, so the memory never grows: a tile that is out of sight makes room for the next one.
   The files are the map's own USGS tiles; the browser keeps them for a day, as their server asks. */
import * as THREE from 'three';

import { DEEPEST, ROOT, asking, keyOf, tilesFor } from './overworld_tiles.js';

const SIDE = 256, OPEN = 6, FADE = 260, AGAIN = 20000, ASK = 160; // pixels of a tile; tiles on their way at once; ms for one to fade in, until one that failed is asked for again, and between two looks at what is in view
const X = (lon) => (lon + 180) / 360, Y = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2, LAT = (y) => 180 / Math.PI * Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));

// @sec: the stack of tiles on the ground
/** o = { renderer, ground (groundOf()), box: [x0, z0, x1, z1] of all the land, height(x, z), tile(z, x, y) -> an image or null, changed(): draw again, layers }. null where the device can't. */
export function createSharp({ renderer, ground, box: [x0, z0, x1, z1], height, tile, changed, layers = 64 }) {
  if (!renderer.capabilities.isWebGL2 || renderer.getContext().getParameter(renderer.getContext().MAX_ARRAY_TEXTURE_LAYERS) < layers) return null;
  const n = 2 ** DEEPEST, cellOf = (x, z) => { const [la, lo] = ground.from(x, z); return [X(lo) * n, Y(la) * n]; }, big = 2 ** (DEEPEST - ROOT), ends = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => cellOf(x, z));
  const X0 = Math.floor(Math.min(...ends.map((c) => c[0])) / big) * big, Y0 = Math.floor(Math.min(...ends.map((c) => c[1])) / big) * big, W = Math.ceil((Math.max(...ends.map((c) => c[0])) - X0) / big) * big, H = Math.ceil((Math.max(...ends.map((c) => c[1])) - Y0) / big) * big;
  const mid = ground.from((x0 + x1) / 2, (z0 + z1) / 2)[0], metres = (z) => Math.cos(mid * Math.PI / 180) * 40075016.686 / (SIDE * 2 ** z), roots = []; for (let y = Y0 / big; y < (Y0 + H) / big; y++) for (let x = X0 / big; x < (X0 + W) / big; x++) roots.push([x, y]);
  const stack = new THREE.DataArrayTexture(new Uint8Array(SIDE * SIDE * 4 * layers), SIDE, SIDE, layers); Object.assign(stack, { colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true });
  /* where: for each of the smallest squares the picture on it and the coarser one under it, as [no. + 1, steps coarser] twice; fade: how solid each picture is */
  const where = new THREE.DataTexture(new Uint8Array(W * H * 4), W, H), fade = new THREE.DataTexture(new Uint8Array(layers * 4), layers, 1); where.needsUpdate = fade.needsUpdate = true;
  renderer.initTexture(stack); stack.source.data.data = null; stack.generateMipmaps = false; // it is on the graphics card now
  const uniforms = { uTiles: { value: stack }, uWhere: { value: where }, uFade: { value: fade }, uCells: { value: new THREE.Vector3(W, H, layers) } };
  const up = new Map(), spare = Array.from({ length: layers }, (_, i) => i), open = new Set(), failed = new Map(), boxes = new Map(), frustum = new THREE.Frustum(), m4 = new THREE.Matrix4();
  let wanted = [], keep = new Set(), look = 0, looked = 0, timer = 0, gone = false, came = []; // up: tiles on the card, by key; keep: those the picture needs now

  /** The land of a tile as a box, for what is in view and how near. */
  function landOf(z, x, y) {
    const k = keyOf(z, x, y), old = boxes.get(k); if (old) return old; const at = (i, j) => ground.to(LAT((y + j) / 2 ** z), (x + i) / 2 ** z * 360 - 180), b = new THREE.Box3(), pad = 60 * 2 ** ((DEEPEST - z) / 2), v = new THREE.Vector3();
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const [px, pz] = at(i / 4, j / 4); b.expandByPoint(v.set(px, height(px, pz), pz)); } b.min.y -= pad; b.max.y += pad; boxes.set(k, b); return b;
  }
  const outside = (z, x, y) => { const s = 2 ** (DEEPEST - z); return (x + 1) * s <= X0 || (y + 1) * s <= Y0 || x * s >= X0 + W || y * s >= Y0 + H; };
  function paint() {
    const d = where.image.data; d.fill(0);
    for (const t of [...up.values()].sort((a, b) => a.z - b.z)) {
      const s = 2 ** (DEEPEST - t.z), i0 = Math.max(0, t.x * s - X0), i1 = Math.min(W, (t.x + 1) * s - X0), j0 = Math.max(0, t.y * s - Y0), j1 = Math.min(H, (t.y + 1) * s - Y0);
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const o = (j * W + i) * 4; d[o + 2] = d[o]; d[o + 3] = d[o + 1]; d[o] = t.no + 1; d[o + 1] = DEEPEST - t.z; }
    }
    where.needsUpdate = true;
  }
  /** Pictures that came in, onto the card: a few in a frame, one while the camera moves. */
  function lift(now, most) {
    const take = came.splice(0, most).filter((t) => {
      if (!spare.length) { let old = null; for (const u of up.values()) if (!keep.has(u.key) && (!old || u.used < old.used)) old = u; if (!old) { failed.set(t.key, now); return false; } up.delete(old.key); spare.push(old.no); }
      t.no = spare.pop(); t.born = now; t.used = look; up.set(t.key, t); return true;
    });
    if (!take.length) return;
    /* with its smaller copies made here, or the card would make those of the whole stack again; straight to the card, because three's own way asks it five questions for each copy, and each answer waits until it is idle */
    const gl = renderer.getContext(), to = gl.TEXTURE_2D_ARRAY; renderer.state.bindTexture(to, renderer.properties.get(stack).__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); // three sets these three before every upload of its own
    for (const t of take) {
      let img = t.img; t.img = null; for (let k = 0, side = SIDE; ; k++) { gl.texSubImage3D(to, k, 0, 0, t.no, side, side, 1, gl.RGBA, gl.UNSIGNED_BYTE, img); if (side === 1) break; side >>= 1; const c = document.createElement('canvas'); c.width = c.height = side; c.getContext('2d').drawImage(img, 0, 0, side, side); img = c; }
    }
    renderer.state.unbindTexture();
    paint();
  }
  /** Ask for what is missing. */
  function ask() {
    if (gone) return; const now = performance.now();
    for (const t of asking(wanted, (k) => up.has(k) || open.has(k) || came.some((c) => c.key === k) || now - (failed.get(k) ?? -1e9) < AGAIN)) {
      if (open.size >= OPEN) break; const key = keyOf(t.z, t.x, t.y); open.add(key);
      tile(t.z, t.x, t.y).then((img) => { open.delete(key); if (gone) return; if (img && img.width === SIDE && img.height === SIDE) { came.push({ key, z: t.z, x: t.x, y: t.y, img }); changed(); } else failed.set(key, performance.now()); ask(); });
    }
  }
  return {
    uniforms, metres,
    /** Where a place lies on the tiles, in the smallest ones, for the ground's `aCell`. */
    cell: (x, z) => { const [a, b] = cellOf(x, z); return [a - X0, b - Y0]; },
    /** All that this view wants is here. */
    get done() { return !open.size && !came.length && wanted.every((t) => up.has(keyOf(t.z, t.x, t.y)) || failed.has(keyOf(t.z, t.x, t.y))); },
    get stats() { return { up: up.size, wanted: wanted.length, open: open.size, finest: Math.max(0, ...[...up.values()].map((t) => t.z)) }; },
    /** Before each picture. tall: its height in real pixels; loose: see tilesFor(); moving: the camera is on its way. -> whether something still fades in. */
    update(camera, tall, loose, moving = false) {
      const now = performance.now(); lift(now, moving ? 1 : 4);
      if (now - looked >= ASK) {
        looked = now; look++; frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        wanted = tilesFor({ roots, metres, loose, most: Math.floor(layers * 0.6), pixel: 2 * Math.tan(camera.fov * Math.PI / 360) / tall, see: (z, x, y) => { if (outside(z, x, y)) return -1; const b = landOf(z, x, y); return frustum.intersectsBox(b) ? b.distanceToPoint(camera.position) : -1; } });
        keep = new Set(); for (const t of wanted) for (let z = t.z; z > ROOT; z--) { const k = keyOf(z, t.x >> (t.z - z), t.y >> (t.z - z)), u = up.get(k); if (u) { u.used = look; if (z === t.z || z === t.z - 3) keep.add(k); } }
        ask();
      } else if (!timer) timer = setTimeout(() => { timer = 0; if (!gone) changed(); }, ASK); // the last move of the camera counts too
      let more = came.length > 0; const f = fade.image.data; for (const t of up.values()) { const v = Math.round(255 * Math.min(1, (now - t.born) / FADE)); if (v < 255) more = true; if (f[t.no * 4] !== v) { f[t.no * 4] = v; fade.needsUpdate = true; } }
      return more;
    },
    end() { gone = true; clearTimeout(timer); came = []; for (const t of [stack, where, fade]) t.dispose(); },
  };
}

// @sec: how the ground draws them
/** Put the tiles on a material that already has a coarse picture. near: the level's own close photos beside its road, { uniforms } from nearPhotos(). The ground needs `aCell` (cell()) and, for near, `aLand` (x and z). */
export function sharpen(material, uniforms, near = null) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, near?.uniforms);
    s.vertexShader = `attribute vec2 aCell; varying vec2 vCell;\n${near ? 'attribute vec2 aLand; varying vec2 vLand;\n' : ''}${s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n vCell = aCell;${near ? ' vLand = aLand;' : ''}`)}`;
    s.fragmentShader = `uniform highp sampler2DArray uTiles; uniform sampler2D uWhere, uFade; uniform vec3 uCells; varying vec2 vCell;
      vec4 tileAt(vec2 w, float fine) { float no = floor(w.x * 255. + .5) - 1.; if (no < 0.) return vec4(0.); float k = exp2(floor(w.y * 255. + .5)); return vec4(textureLod(uTiles, vec3(fract(vCell / k), no), fine - log2(k)).rgb, texture2D(uFade, vec2((no + .5) / uCells.z, .5)).r); }
      ${near ? `uniform sampler2D uNearColor, uNearAt; uniform vec4 uNearBox, uNearTile; uniform vec2 uNearSheet; uniform float uNearOn; varying vec2 vLand;` : ''}\n${s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float a = length(dFdx(vCell)), b = length(dFdy(vCell)), fine = log2(max(1e-6, (a + b) * .5) * 256.); vec4 w = texture2D(uWhere, (floor(vCell) + .5) / uCells.xy), top = tileAt(w.xy, fine); if (top.a < 1.) { vec4 low = tileAt(w.zw, fine); diffuseColor.rgb = mix(diffuseColor.rgb, low.rgb, low.a); } diffuseColor.rgb = mix(diffuseColor.rgb, top.rgb, top.a); }
      ${near ? `{ vec2 sq = (vLand - uNearBox.xy) / uNearTile.x, cell = floor(sq); float fine = uNearOn * (1. - smoothstep(.6, 1.6, max(length(dFdx(vLand)), length(dFdy(vLand)))));
        if (fine > 0. && all(greaterThanEqual(cell, vec2(0.))) && all(lessThan(cell, uNearBox.zw))) { vec2 k = floor(textureLod(uNearAt, (cell + .5) / uNearBox.zw, 0.).rg * 255. + .5); float no = k.x + k.y * 256. - 1.;
          if (no >= 0.) { float side = uNearTile.y + 2. * uNearTile.z, row = uNearTile.w; vec4 m = textureLod(uNearColor, (vec2(mod(no, row), floor(no / row)) * side + uNearTile.z + (sq - cell) * uNearTile.y) / uNearSheet, 0.); diffuseColor.rgb = mix(diffuseColor.rgb, m.rgb, m.a * fine); } } }` : ''}`)}`;
  };
  material.customProgramCacheKey = () => `sharp${near ? 'Near' : ''}`; return material;
}
