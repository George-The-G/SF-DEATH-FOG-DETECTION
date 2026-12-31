/* City look for the game (P1-D): terrain, buildings with lit windows, street lamps. Render only: nothing here feeds the simulation.
   Cost design: terrain = one coarse city mesh with a hole, plus small fine chunks around the player, both drawn from world.terrain
   (without it, from data/terrain.glb with the roads bedded in here);
   buildings = one instanced mesh per 250 m tile, built when first needed, small ones dropped beyond the detail distance;
   lamps = three instanced meshes refilled when the player has moved 40 m. Heights are true metres in, VIEW_EX applied here. */
import { sample } from './sample.js'; import { createBrush } from './brush.js';
import { VIEW_EX } from './scale.js';
import { createDressing, LAMP_OUT } from './dress.js';
import { placeLamps, lampObject } from '../world/lamps.js';
import { ROOT } from '../world/build.js';
import { createSigns } from './signs.js';
import { plantPoles } from '../../city/poles.js';
import { landMap, LAND_CELL } from '../../city/land.js';
import { groundLook as realLook } from '../../city/real.js';
import { parseTerrain } from '../world/terrain.js';
import { farGround, footOf, BAND } from './farground.js';

export const QUALITY = { // off: m, how far a level's far ground may be off the real one (farground.js)
  low: { off: 4, draw: 900, detail: 250, ring: 1, cell: 12, lamps: 90, windows: 1 },
  med: { off: 3, draw: 1500, detail: 450, ring: 2, cell: 8, lamps: 220, windows: 1 },
  high: { off: 2, draw: 2600, detail: 800, ring: 3, cell: 8, lamps: 420, windows: 1 },
};

const LAP = 4;            // m, how far a level's coarse ground goes on under the edge of the fine one. Without it their border, which moves with the camera, is a dotted white line: hairline cracks with the haze behind them
const CHUNK = 240;        // m, near terrain chunk (a multiple of both cell sizes)
const TILE = 250;         // m, building tile
const SINK = 6;           // m a building reaches below its stored base (the fine terrain differs from the 60 m mesh the base came from)
const BED = 0.12;         // m the terrain sits under the road surface
const SIDEWALK = 3.5;     // m of pavement drawn beside the road edge
const LAMP_STEP = 32, SEG_CELL = 60;

// @sec: data parsing (no three.js, testable in Node)
/** Positions and indices of the first mesh in a .glb (the viewer's data/terrain.glb layout). */
export function parseGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('bad glb');
  const jsonLen = dv.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const bin = 20 + jsonLen + 8, prim = j.meshes[0].primitives[0];
  const read = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], off = bin + (v.byteOffset || 0) + (a.byteOffset || 0);
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], n = a.count * (a.type === 'VEC3' ? 3 : 1);
    return new T(buf.slice(off, off + n * T.BYTES_PER_ELEMENT));
  };
  return { position: read(prim.attributes.POSITION), index: read(prim.indices) };
}

/** Bilinear height lookup (true metres) over the regular grid of a terrain mesh. */
export function gridHeight(position, step) {
  let ni = 0, nj = 0;
  for (let k = 0; k < position.length; k += 3) { ni = Math.max(ni, Math.round(position[k] / step) + 1); nj = Math.max(nj, Math.round(-position[k + 2] / step) + 1); }
  const h = new Float32Array(ni * nj);
  for (let k = 0; k < position.length; k += 3) h[Math.round(position[k] / step) * nj + Math.round(-position[k + 2] / step)] = position[k + 1];
  const clamp = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
  return (x, z) => {
    const fi = clamp(x / step, ni - 1.001), fj = clamp(-z / step, nj - 1.001), i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const g = (ii, jj) => h[ii * nj + jj];
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  };
}

/** The surface of a drawn ground mesh on a square grid, exactly as its triangles run: (x, z, out) -> out[0] height, out[1..3] normal. Beyond the mesh it keeps the value of its rim. */
export function meshSurface(position, normal, index) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let k = 0; k < position.length; k += 3) { x0 = Math.min(x0, position[k]); x1 = Math.max(x1, position[k]); z0 = Math.min(z0, position[k + 2]); z1 = Math.max(z1, position[k + 2]); }
  const [a, b, c] = index, step = Math.max(Math.abs(position[b * 3] - position[a * 3]), Math.abs(position[c * 3] - position[a * 3])), ni = Math.round((x1 - x0) / step) + 1, nj = Math.round((z1 - z0) / step) + 1;
  const id = (k) => Math.round((position[k * 3] - x0) / step) * nj + Math.round((position[k * 3 + 2] - z0) / step), at = new Uint32Array(ni * nj);
  for (let k = 0; k < position.length / 3; k++) at[id(k)] = k;
  // the long side of the first triangle tells which way every square is split
  const P = [a, b, c].map((k) => [position[k * 3], position[k * 3 + 2]]), long = [[0, 1], [1, 2], [2, 0]].map(([p, q]) => (P[p][0] - P[q][0]) * (P[p][1] - P[q][1])).find((v) => v !== 0), main = long > 0;
  const clamp = (v, hi) => (v < 0 ? 0 : v > hi ? hi : v);
  return (x, z, out) => {
    const fi = clamp((x - x0) / step, ni - 1), fj = clamp((z - z0) / step, nj - 1), i = Math.min(Math.floor(fi), ni - 2), j = Math.min(Math.floor(fj), nj - 2), u = fi - i, v = fj - j;
    const k00 = at[i * nj + j], k01 = at[i * nj + j + 1], k10 = at[(i + 1) * nj + j], k11 = at[(i + 1) * nj + j + 1];
    let w00, w10, w01, w11;
    if (main) { w00 = 1 - Math.max(u, v); w11 = Math.min(u, v); w10 = Math.max(0, u - v); w01 = Math.max(0, v - u); }
    else { w00 = Math.max(0, 1 - u - v); w11 = Math.max(0, u + v - 1); w10 = Math.min(u, 1 - v); w01 = Math.min(v, 1 - u); }
    out[0] = w00 * position[k00 * 3 + 1] + w10 * position[k10 * 3 + 1] + w01 * position[k01 * 3 + 1] + w11 * position[k11 * 3 + 1];
    for (let q = 0; q < 3; q++) out[q + 1] = w00 * normal[k00 * 3 + q] + w10 * normal[k10 * 3 + q] + w01 * normal[k01 * 3 + q] + w11 * normal[k11 * 3 + q];
    return out;
  };
}

/** data/buildings.bin (BLD1, see microclimate/meshes.py) split into TILE squares: boxes by index, polygons with their ring. */
export function parseBuildings(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31444c42) throw new Error('bad buildings.bin');
  const nb = dv.getUint32(4, true), np = dv.getUint32(8, true), nvt = dv.getUint32(12, true);
  const xyQ = dv.getFloat32(16, true), hQ = dv.getFloat32(20, true), wdQ = dv.getFloat32(24, true);
  let o = 28;
  const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(n * T.BYTES_PER_ELEMENT / 4) * 4; return a; };
  const cx = take(Uint16Array, nb), cn = take(Uint16Array, nb), bb = take(Uint16Array, nb), bh = take(Uint16Array, nb);
  const bw = take(Uint8Array, nb), bd = take(Uint8Array, nb), ba = take(Uint8Array, nb);
  const pnv = take(Uint8Array, np), pb = take(Uint16Array, np), ph = take(Uint16Array, np), pv = take(Uint16Array, nvt * 2);
  const tiles = new Map();
  const tile = (x, z) => {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), key = i * 4096 + j;
    let t = tiles.get(key); if (!t) tiles.set(key, t = { cx: (i + 0.5) * TILE, cz: (j + 0.5) * TILE, boxes: [], polys: [] });
    return t;
  };
  const box = (k) => ({ x: cx[k] * xyQ, z: -cn[k] * xyQ, base: bb[k] * hQ, h: bh[k] * hQ, w: bw[k] * wdQ, d: bd[k] * wdQ, a: ba[k] * Math.PI / 256 });
  for (let k = 0; k < nb; k++) { const b = box(k); tile(b.x, b.z).boxes.push(k); }
  let vi = 0;
  for (let k = 0; k < np; k++) {
    const ring = [];
    let sx = 0, sz = 0;
    for (let i = 0; i < pnv[k]; i++) { const x = pv[(vi + i) * 2] * xyQ, z = -pv[(vi + i) * 2 + 1] * xyQ; ring.push([x, z]); sx += x; sz += z; }
    vi += pnv[k];
    tile(sx / ring.length, sz / ring.length).polys.push({ ring, base: pb[k] * hQ, h: ph[k] * hQ, id: nb + k });
  }
  return { tiles, box, boxes: nb, polygons: np };
}

/** Road segments of a CONTRACTS.md graph bucketed for "how far is this point from a road". */
export function roadIndex(graph) {
  const cells = new Map();
  if (graph) for (let e = 0; e < graph.nEdges; e++) {
    for (let p = graph.polyOff[e]; p < graph.polyOff[e + 1] - 1; p++) {
      const seg = { ax: graph.px[p], ay: graph.py[p], az: graph.pz[p], bx: graph.px[p + 1], by: graph.py[p + 1], bz: graph.pz[p + 1], w: graph.edgeHalfW[e] };
      const i0 = Math.floor((Math.min(seg.ax, seg.bx) - 30) / SEG_CELL), i1 = Math.floor((Math.max(seg.ax, seg.bx) + 30) / SEG_CELL);
      const j0 = Math.floor((Math.min(seg.az, seg.bz) - 30) / SEG_CELL), j1 = Math.floor((Math.max(seg.az, seg.bz) + 30) / SEG_CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const key = i * 65536 + j; let a = cells.get(key); if (!a) cells.set(key, a = []); a.push(seg);
      }
    }
  }
  /** out.edge = distance outside the road edge (negative on the road), out.bed = height the ground should have under roads within `reach`, else null. */
  return (x, z, reach, out) => {
    out.edge = 99; out.bed = null;
    const a = cells.get(Math.floor(x / SEG_CELL) * 65536 + Math.floor(z / SEG_CELL));
    if (a) for (const s of a) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz;
      let t = L2 > 0 ? ((x - s.ax) * dx + (z - s.az) * dz) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - s.ax - t * dx, ez = z - s.az - t * dz, d = Math.sqrt(ex * ex + ez * ez) - s.w;
      if (d < out.edge) out.edge = d;
      // the lowest road wins, but one further off may sit higher (a bank of 1 in 5), so a hill street is not dug out by the block below
      if (d < reach) { const y = s.ay + t * (s.by - s.ay) + (d > 0 ? d * 0.2 : 0); if (out.bed === null || y < out.bed) out.bed = y; }
    }
    return out;
  };
}

/** Lamp posts along the graph: one every LAMP_STEP metres, alternating sides, none inside a junction. */
export function lampPosts(graph) {
  const out = [];
  if (!graph) return out;
  for (let e = 0; e < graph.nEdges; e++) {
    const a = graph.polyOff[e], b = graph.polyOff[e + 1], len = graph.ps[b - 1];
    const r0 = (graph.nodeR ? graph.nodeR[graph.edgeA[e]] : 6) + 4, r1 = (graph.nodeR ? graph.nodeR[graph.edgeB[e]] : 6) + 4;
    let p = a, side = e & 1 ? 1 : -1;
    for (let s = r0; s <= len - r1; s += LAMP_STEP, side = -side) {
      while (p < b - 2 && graph.ps[p + 1] < s) p++;
      const sl = graph.ps[p + 1] - graph.ps[p] || 1, t = (s - graph.ps[p]) / sl;
      const tx = (graph.px[p + 1] - graph.px[p]) / sl, tz = (graph.pz[p + 1] - graph.pz[p]) / sl, off = (graph.edgeHalfW[e] + LAMP_OUT) * side; // behind the parked cars (dress.js)
      out.push({
        e, s, lat: off,
        x: graph.px[p] + t * (graph.px[p + 1] - graph.px[p]) - tz * off, z: graph.pz[p] + t * (graph.pz[p + 1] - graph.pz[p]) + tx * off,
        y: graph.py[p] + t * (graph.py[p + 1] - graph.py[p]), tx, tz, grade: (graph.py[p + 1] - graph.py[p]) / sl, side, half: graph.edgeHalfW[e],
      });
    }
  }
  return out;
}

/** A mesh of the ground over a terrain grid at `step` metres, each vertex the lowest height around it so streets far off stay on top. */
/// fit: end exactly at the grid's own edge instead of up to a step past it, for a level whose far hills join on there.
export function sampleGround(t, at, step, fit = false) {
  const w = (t.nx - 1) * t.cell, d = (t.nz - 1) * t.cell, x1 = t.x0 + w, z1 = t.z0 + d;
  const nx = Math.ceil(w / step) + 1, nz = Math.ceil(d / step) + 1, r = step / 3;
  const cl = (v, lo, hi) => (!fit ? v : v < lo ? lo : v > hi ? hi : v), s = (x, z) => at(cl(x, t.x0, x1), cl(z, t.z0, z1));
  const position = new Float32Array(nx * nz * 3), index = new Uint32Array((nx - 1) * (nz - 1) * 6);
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = cl(t.x0 + i * step, t.x0, x1), z = cl(t.z0 + j * step, t.z0, z1);
    position[k++] = x; position[k++] = Math.min(s(x, z), s(x - r, z), s(x + r, z), s(x, z - r), s(x, z + r)); position[k++] = z;
  }
  for (let j = 0, k = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = j * nx + i;
    index.set([v, v + nx, v + 1, v + 1, v + nx, v + nx + 1], k); k += 6;
  }
  return { position, index };
}

// @sec: shaders
/* The weather app draws the same ground and buildings from above. uMap goes from 0 (street look) to 1 (the look of its map), so nothing is swapped on the way down.
   The map look is what a MeshLambertMaterial makes of the app's three fixed lights: uMapSky and uMapGnd = hemisphere + ambient, uMapKey = moon. */
const MAP_GLSL = `
  uniform float uMap, uMaxElev; uniform vec3 uMapSky, uMapGnd, uMapKey, uMapKeyDir;
  vec3 mapLit(vec3 n){ return (mix(uMapGnd, uMapSky, n.y * .5 + .5) + uMapKey * max(dot(n, uMapKeyDir), 0.)) * RECIPROCAL_PI; }
  vec3 mapGround(float h){ return h < .6 ? vec3(.00518, .01938, .04971) : mix(vec3(.060, .068, .088), vec3(.11444, .17789, .12477), clamp(h / max(uMaxElev, 1.), 0., 1.)); }`;
const HEAD = `#include <common>
#include <fog_pars_vertex>`;

const BLD_VS = `${HEAD}
  #ifdef HOSTED
  uniform vec3 uPal[10]; varying vec3 vMapCol;
  #ifdef BOX
  varying vec2 vRoofAt; varying vec3 vSize;
  #endif
  float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 paint(float seed, float h){ return uPal[int(fract(seed * 7.77) * 9.99)] * (.55 + .25 * min(1., h / 60.)); }
  /* the map's one blue, broken up so the far city does not read as a single slab: each block leans to a paint colour and a shade of its own,
     each building differs a little from its neighbours, and towers stand out lighter. About the same brightness overall. */
  // 0..1, drifting over half a kilometre: whole neighbourhoods run warmer or cooler
  float area(vec2 p){ vec2 i = floor(p / 520.), f = smoothstep(0., 1., fract(p / 520.)); return mix(mix(hs(i), hs(i + vec2(1., 0.)), f.x), mix(hs(i + vec2(0., 1.)), hs(i + vec2(1.)), f.x), f.y); }
  vec3 mapTone(vec3 base, vec2 at, float block, float seed, float h){
    const vec3 L = vec3(.2126, .7152, .0722);
    vec3 hue = uPal[int(fract(block * 5.31 + step(.7, seed) * seed) * 9.99)];
    vec3 c = mix(base, hue * dot(base, L) / max(dot(hue, L), .001), .72);
    c *= mix(vec3(.88, .98, 1.14), vec3(1.22, 1.0, .8), smoothstep(.3, .7, area(at)));
    return c * (.66 + .68 * fract(block * 9.17)) * (.88 + .24 * fract(seed * 3.3)) * (1. + .35 * smoothstep(20., 90., h));
  }
  #else
  attribute vec3 aCol; attribute float aSeed; uniform float uViewEx;
  #endif
  varying vec3 vCol, vN, vW; varying vec2 vUv; varying float vSeed, vRoof, vTop;
  #if defined(HOSTED) && !defined(BOX)
  attribute vec2 aStand; // height of the foot of the wall, height of the building
  #elif !defined(BOX)
  attribute vec2 aUv; attribute float aTop;
  #endif
  void main(){
    vec3 p = position, n = normal;
    #if defined(HOSTED) && defined(BOX) // the app's own instances: true metres, stretched by the group they are in
      vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vRoofAt = p.xz * sc.xz; vSize = sc.xzy;
      if (p.y < .5) p.y = ${(-SINK).toFixed(1)} / sc.y;
      vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.);
      n = normalize(mat3(instanceMatrix) * (n / sc));
      float seed = floor(hs(floor(instanceMatrix[3].xz * 4.)) * 1000.) / 1000.;
      vMapCol = mapTone(instanceColor, instanceMatrix[3].xz, hs(floor(instanceMatrix[3].xz / 110.)), seed, sc.y); vec3 cc = paint(seed, sc.y);
      vTop = sc.y; vUv = vec2((abs(normal.x) > .5 ? p.z * sc.z : p.x * sc.x) + seed * 17., p.y * sc.y);
    #elif defined(HOSTED)
      vec4 wp = modelMatrix * vec4(p, 1.);
      float seed = floor(hs(floor(color.rg * 4096.)) * 1000.) / 1000.;
      vMapCol = mapTone(color, p.xz, seed, seed, aStand.y); vec3 cc = paint(seed, aStand.y); // a large footprint is its own block
      vTop = aStand.y; vUv = vec2(dot(p.xz, vec2(-n.z, n.x)), p.y - aStand.x);
    #elif defined(BOX)
      vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.);
      n = normalize(mat3(instanceMatrix) * (n / sc));
      vec3 cc = instanceColor; float seed = aSeed;
      float along = abs(normal.x) > .5 ? p.z * sc.z : p.x * sc.x;
      vTop = sc.y / uViewEx - ${SINK.toFixed(1)};
      vUv = vec2(along + seed * 17., p.y * sc.y / uViewEx - ${SINK.toFixed(1)});
    #else
      vec4 wp = modelMatrix * vec4(p, 1.);
      vec3 cc = aCol; float seed = aSeed;
      vUv = aUv; vTop = aTop;
    #endif
    vRoof = step(.7, abs(normal.y)); vCol = cc; vSeed = seed; vN = n; vW = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

/* Blocks of the building data that stand where a modelled landmark does (city/landmarks.js, which turns this on): Sutro Tower above its
   base, and the Pyramid. [x, z, radius, lowest height cut, only buildings taller than, also in the measured city], map metres; the fifth spares low neighbours. */
export const LANDMARK_CUTS = [[8099, -7299, 45, 265, 0, true], [12488, -11774, 50, -10, 30, false]];
export const landmarkClear = { value: 0 }; // 0: nothing steps aside, 1: both, 2: the city is measured and has the Pyramid itself

const BLD_FS = `#include <common>
  #include <fog_pars_fragment>
  uniform vec3 uKey, uKeyDir, uSkyLight, uGround; uniform float uNight, uLit, uDetail;
  ${MAP_GLSL}
  #ifdef HOSTED
  varying vec3 vMapCol;
  #ifdef BOX
  varying vec2 vRoofAt; varying vec3 vSize;
  /*ROOF*/
  #endif
  #endif
  varying vec3 vCol, vN, vW; varying vec2 vUv; varying float vSeed, vRoof, vTop;
  float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  uniform float uClear, uViewEx;
  void main(){
    #ifdef HOSTED
    if (uClear > .5 && (${LANDMARK_CUTS.map(([x, z, r, y, tall, always]) => `${always ? '' : 'uClear < 1.5 && '}distance(vW.xz, vec2(${x}., ${z}.)) < ${r}. && vW.y > ${y.toFixed(1)} * uViewEx && vTop > ${tall}.`).join(' || ')})) discard;
    #endif
    float seed = floor(vSeed * 1000. + .5) / 1000.; // exact per building: interpolation noise in it would speckle lit windows
    float camD = distance(vW, cameraPosition);
    if (camD < 7. && h12(gl_FragCoord.xy) > smoothstep(2.5, 7., camD)) discard; // a wall between the camera and the rider fades out
    vec3 n = normalize(vN);
    #ifdef HOSTED
    if (!gl_FrontFacing) n = -n;
    #endif
    float key = max(dot(n, uKeyDir), 0.);
    vec3 light = mix(uGround, uSkyLight, n.y * .5 + .5) + uKey * key;
    vec3 own = vCol;
    #ifdef HOSTED
    vec3 onMap = vMapCol;
    #ifdef ROOFS
    if (vRoof > .5) { vec3 size = floor(vSize * 10. + .5) / 10.; own = roofDetail(own, vRoofAt, size, seed); onMap = roofDetail(onMap, vRoofAt, size, seed); }
    #endif
    #endif
    vec3 col = own * light * (vRoof > .5 ? mix(.55, .85, uMap) : 1.);
    vec3 glow = vec3(0.);
    float face = 1.;
    if (vRoof < .5) {
      float floorH = 3.1, winW = 2.2 + 1.4 * fract(seed * 7.31);
      vec2 g = vec2(vUv.x / winW, vUv.y / floorH), id = floor(g), f = fract(g);
      vec2 aa = clamp(fwidth(g), .001, 1.);
      float wx = smoothstep(.2 - aa.x, .2 + aa.x, f.x) - smoothstep(.8 - aa.x, .8 + aa.x, f.x);
      float wy = smoothstep(.3 - aa.y, .3 + aa.y, f.y) - smoothstep(.82 - aa.y, .82 + aa.y, f.y);
      float inWall = step(0., vUv.y) * step(vUv.y, vTop - .6);
      float win = wx * wy * inWall * uDetail;
      #ifdef HOSTED
      // the map's look still shows the building as one: panes, floors, a darker foot and a bright parapet
      face = (1. - mix(.34, .12, uNight) * win) * (.86 + .24 * smoothstep(0., max(vTop, 4.), vUv.y)) * (1. + .35 * step(vTop - .7, vUv.y));
      #endif
      float r = h12(id + seed * 91.7);
      float on = step(1. - uLit, r);
      vec3 warm = mix(vec3(1., .55, .2), vec3(1., .82, .5), h12(id.yx + 3.1));
      vec3 lamp = mix(warm, vec3(.5, .7, 1.), step(.88, h12(id + 7.7)));
      // beyond a window per pixel the grid would shimmer: blend to its average
      float far = clamp(max(aa.x, aa.y) * 1.6 - .3, 0., 1.);
      win = mix(win, .31 * inWall * uDetail, far); on = mix(on, uLit, far);
      vec3 glass = mix(uSkyLight * mix(.07, .24, f.y), vec3(.015, .02, .035), uNight);
      col = mix(col, glass, win);
      float frame = 1. - (1. - smoothstep(.012, .012 + aa.x, abs(f.x - .5))) * (1. - far);      // window bar, close up only
      float room = mix(.62 + .55 * smoothstep(.3, .82, f.y), 1., far);                           // lit from the ceiling
      glow += lamp * on * win * frame * room * uNight * (.5 + .4 * h12(id + 1.3));
      col *= 1. - .22 * (1. - smoothstep(.02, .02 + aa.y, f.y)) * (1. - far) * inWall;          // a shadow line at each floor
      // ground floor: a shopfront on some buildings, and the warm spill of the street lights up the wall
      float shop = step(.72, fract(seed * 3.77)) * step(.5, vUv.y) * step(vUv.y, 2.6) * step(.12, fract(vUv.x / 4.));
      glow += mix(vec3(1., .72, .4), vec3(.25, .9, .85), step(.9, fract(seed * 13.3))) * shop * uNight * .45;
      glow += vec3(.16, .085, .03) * uNight * (1. - smoothstep(0., 7., vUv.y));
      col *= 1. - .35 * (1. - smoothstep(0., 2.5, vUv.y));                     // contact shade
      col *= 1. + .5 * step(vTop - .35, vUv.y);                                // parapet edge
    }
    col += glow;
    #ifdef HOSTED
    // that detail and the lit windows stay while a building is near enough to show them: from high up the map is as it was
    float close = 1. - smoothstep(900., 2600., camD);
    col = mix(col, onMap * mix(1., face * 1.06, close) * mapLit(n) + vec3(.00335, .00605, .01765), uMap);
    col += glow * uMap * close;
    #endif
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

const GND_VS = `${HEAD}
  attribute float aRoad;
  varying vec3 vN, vW; varying float vRoad;
  #ifdef NEAR
  attribute vec4 aFar; uniform vec4 uRing; // height and normal of the coarse ground here; the square that the fine ground covers
  #endif
  void main(){
    vec4 wp = modelMatrix * vec4(position, 1.); vN = normal;
    #ifdef NEAR // towards its edge the fine ground turns into the coarse one, so the two meet without a step
    vec2 rim = min(wp.xz - uRing.xy, uRing.zw - wp.xz); float k = 1. - smoothstep(0., ${BAND.toFixed(1)}, min(rim.x, rim.y));
    wp.y = mix(wp.y, aFar.x, k); vN = mix(vN, aFar.yzw, k);
    #endif
    vW = wp.xyz; vN = normalize(mat3(modelMatrix) * vN); vRoad = aRoad;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const GND_FS = `#include <common>
  #include <fog_pars_fragment>
  uniform vec3 uKey, uKeyDir, uSkyLight, uGround; uniform float uNight, uViewEx, uHasOcean, uForest; uniform vec4 uHole; uniform float uLap;
  #ifdef ALOFT
  uniform float uAloft;
  #endif
  ${MAP_GLSL}
  /*WATER*/
  #ifdef LAND
  uniform sampler2D uLand; uniform vec4 uLandBox; // x0, z0, 1 / width, 1 / depth
  #endif
  #ifdef PHOTO
  uniform sampler2D uPhoto; uniform vec4 uPhotoBox; // a part of the city whose ground has its own color (city/real.js): x0, z0, 1 / width, 1 / depth
  #endif
  #ifdef ALBEDO
  uniform sampler2D uAlbedo; uniform vec4 uAlbedoBox; // x0, z0, 1 / width, 1 / depth
  #endif
  #ifdef NEAR_COLOR
  uniform sampler2D uNearColor, uNearAt; uniform vec4 uNearBox, uNearTile; uniform vec2 uNearSheet; // first square's x and z, squares across and down; m per square, pixels inside, pixels of edge, squares per row of the sheet
  #endif
  varying vec3 vN, vW; varying float vRoad;
  #ifdef NEAR_COLOR
  float h12(vec2 p); float vns(vec2 p);
  float sides(vec3 p, vec3 w){ return vns(p.zy) * w.x + vns(p.xz) * w.y + vns(p.xy + 31.) * w.z; } // a pattern seen from the side the ground faces, so a wall does not smear it
  #endif
  float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h12(i), h12(i + vec2(1., 0.)), f.x), mix(h12(i + vec2(0., 1.)), h12(i + vec2(1., 1.)), f.x), f.y); }
  vec3 vistaTone(vec2 xz, float h, float ny){
    float nFar = vns(xz * .0025), nMid = vns(xz * .014), slope = clamp(1. - ny, 0., 1.), elevF = clamp(h / max(uMaxElev, 300.), 0., 1.);
    vec3 valley = mix(vec3(.28, .25, .17), vec3(.075, .125, .078), uForest);
    vec3 grassHill = mix(vec3(.32, .27, .165), vec3(.062, .112, .072), uForest);
    vec3 chapHill = mix(vec3(.14, .185, .115), vec3(.048, .092, .062), uForest);
    vec3 highRidge = mix(vec3(.22, .21, .165), vec3(.095, .135, .092), uForest);
    vec3 b = mix(valley, grassHill, smoothstep(.04, .22, elevF));
    b = mix(b, chapHill, smoothstep(.24, .72, nFar * .7 + nMid * .3) * smoothstep(.08, .35, elevF));
    b = mix(b, highRidge, smoothstep(.62, .95, elevF) * .45);
    b = mix(b, mix(vec3(.26, .23, .19), vec3(.12, .125, .095), uForest), smoothstep(.18, .48, slope) * .55);
    return b * (.82 + .36 * nMid);
  }
  void main(){
    if (vW.x > uHole.x + uLap && vW.x < uHole.z - uLap && vW.z > uHole.y + uLap && vW.z < uHole.w - uLap) discard; // the fine chunks cover this square
    vec3 n = normalize(vN); if (n.y < 0.) n = -n;
    float speck = h12(floor(vW.xz * .7)) * .5 + h12(floor(vW.xz / 9.)) * .5;
    float h = vW.y / uViewEx;
    vec3 base = mix(vec3(.12, .135, .12), vec3(.19, .19, .175), speck);       // yards, lots and parks: near the pavement's tone, so its edge is a step, not a hole
    #ifdef VISTA
    base = vistaTone(vW.xz, h, n.y);
    vec3 nBump = n;
    #elif defined(ALBEDO)
    vec2 auv = clamp((vW.xz - uAlbedoBox.xy) * uAlbedoBox.zw, vec2(.001), vec2(.999));
    vec3 alb = texture2D(uAlbedo, vec2(auv.x, 1. - auv.y)).rgb;
    float px = max(fwidth(vW.x), fwidth(vW.z));
    float fFine = 1. - smoothstep(.18, .9, px), fMed = 1. - smoothstep(1.2, 5.5, px);
    float nFar = vns(vW.xz * .055), nMed = fMed > 0. ? mix(.5, vns(vW.xz * .38), fMed) : .5;
    float nFin = fFine > 0. ? mix(.5, vns(vW.xz * 2.1), fFine) : .5;
    float nGrn = fFine > 0. ? mix(.5, vns(vW.xz * 6.5), fFine) : .5;
    float micro = (nFar - .5) * .28 + (nMed - .5) * .36 + (nFin - .5) * .30 + (nGrn - .5) * .18;
    float slope = clamp(1. - n.y, 0., 1.);
    // Stratified rock roadcuts (dry sandstone vs damp mossy redwood shale/earth)
    float warp = vns(vW.xz * .06) * 2.4 + nMed * .8;
    float beds = .5 + .5 * sin(h * 1.35 + warp * 3.1);
    float crack = vns(vec2(vW.x * .32 + vW.z * .32, h * .95));
    vec3 dryRock = mix(vec3(.19, .165, .135), vec3(.34, .295, .235), beds * .65 + crack * .35);
    vec3 wetRock = mix(vec3(.11, .095, .072), vec3(.16, .145, .105), beds * .6 + crack * .4);
    wetRock = mix(wetRock, vec3(.065, .115, .048), smoothstep(.42, .78, nFar * .6 + nMed * .4) * .55);
    vec3 rock = mix(dryRock, wetRock, uForest) * (.82 + .36 * nFin);
    rock *= .76 + .32 * smoothstep(.18, .65, crack);
    // Natural ground floor: warm sunlit dry grass vs damp redwood needle duff & mossy loam
    vec3 dryGrass = vec3(.34, .285, .155) * (.80 + .40 * nFin);
    vec3 forestFloor = mix(vec3(.135, .092, .058), vec3(.068, .118, .048), smoothstep(.30, .74, nFar * .55 + nMed * .45)) * (.78 + .44 * nFin);
    float dryMix = smoothstep(.04, .22, alb.r - alb.b) * (1. - smoothstep(.18, .44, slope)) * .28 * (1. - uForest);
    float duffMix = uForest * smoothstep(.02, .22, alb.g - alb.b + .08) * (1. - smoothstep(.24, .52, slope)) * .46;
    base = mix(mix(alb, dryGrass, dryMix), forestFloor, duffMix) * clamp(1. + micro, .58, 1.44);
    float rockMask = smoothstep(.14, .44, slope + (nMed - .5) * .12);
    base = mix(base, rock, rockMask * mix(.86, .68, uForest));
    float seen = 0., relief = 0.;
    #ifdef NEAR_COLOR // beside a level's own road the color of the ground is measured (tools/tracks/near_color.py)
    vec2 sq = (vW.xz - uNearBox.xy) / uNearTile.x, cell = floor(sq);
    if (all(greaterThanEqual(cell, vec2(0.))) && all(lessThan(cell, uNearBox.zw))) {
      vec2 k = floor(texture2D(uNearAt, (cell + .5) / uNearBox.zw).rg * 255. + .5); float no = k.x + k.y * 256. - 1.;
      if (no >= 0.) {
        float side = uNearTile.y + 2. * uNearTile.z, row = uNearTile.w; vec2 at = vec2(mod(no, row), floor(no / row)) * side + uNearTile.z + (sq - cell) * uNearTile.y;
        vec4 m = texture2D(uNearColor, at / uNearSheet);
        vec3 w = n * n; w *= w; w /= w.x + w.y + w.z; vec3 q = vW * vec3(1., 2.2, 1.);                       // rock lies in beds: flatter than wide
        float bank = smoothstep(.10, .34, slope) * fMed, bold = smoothstep(.30, .58, slope) * fMed;           // a cut in earth is rough; only what stands steeper is broken rock
        float a2 = sides(q * 1.7 + 9., w), a3 = fFine > 0. ? mix(.5, sides(vW * 6.3, w), fFine) : .5, a4 = fFine > 0. ? mix(.5, sides(vW * 14.7 + 5., w), fFine) : .5;
        float a1 = sides(q * .55 + (a2 - .5) * 1.5 + (a3 - .5) * .5, w), edge = abs(a1 - .5);                 // bent by the finer ones, so that creases break up instead of closing into rings
        relief = ((a2 * .42 + a3 * .2 + a4 * .09) * bank + edge * .8 * bold) * m.a;
        float shade = mix(mix(1. + (nFin - .5) * .4 + (nGrn - .5) * .25, .46 + .5 * a2 + .38 * a3 + .2 * a4, bank), .42 + 1.1 * edge + .6 * a2 + .42 * a3, bold); // photos: the middle half of a cliff's points runs from half to twice the usual
        seen = m.a; base = mix(base, m.rgb * clamp(shade, .45, 1.8), seen);
      }
    }
    #endif
    #ifdef HAS_VISTA
    // Feather outer 700 m of terrain-far smoothly into distant vista tone so no rectangular border shows
    vec2 boxSize = 1. / max(uAlbedoBox.zw, vec2(1e-6));
    vec2 rimD = min(vW.xz - uAlbedoBox.xy, uAlbedoBox.xy + boxSize - vW.xz);
    float rimFade = 1. - smoothstep(40., 720., min(rimD.x, rimD.y));
    base = mix(base, vistaTone(vW.xz, h, n.y), rimFade);
    #endif
    // Subtle micro-bump lighting relief on close hillsides & stratified rock ledges
    vec3 nBump = normalize(n + vec3((nFin - .5) * .35 + (beds - .5) * rockMask * .42 * (1. - seen), 0., (nGrn - .5) * .35) * max(fMed, .15));
    #ifdef NEAR_COLOR
    if (seen > 0.) { // light on the creases: the slope of the relief across the screen
      vec3 px_ = dFdx(vW), py_ = dFdy(vW), r1 = cross(py_, n), r2 = cross(n, px_); float det = dot(px_, r1), rx = dFdx(relief), ry = dFdy(relief);
      vec3 g = sign(det) * (rx * r1 + ry * r2); if (abs(det) > 1e-9) nBump = normalize(mix(nBump, normalize(abs(det) * n - g * .55), step(1e-4, relief)));
    }
    #endif
    #else
    base = mix(base, vec3(.17, .17, .18) * (.9 + .2 * speck), 1. - smoothstep(${(SIDEWALK - 0.4).toFixed(2)}, ${(SIDEWALK + 0.4).toFixed(2)}, vRoad)); // pavement
    vec3 nBump = n;
    #endif
    #ifdef PHOTO
    vec2 pAt = (vW.xz - uPhotoBox.xy) * uPhotoBox.zw, pRim = min(pAt, 1. - pAt) / uPhotoBox.zw; float shot = smoothstep(0., 40., min(pRim.x, pRim.y)), pPx = length(fwidth(vW.xz));
    float steep = smoothstep(.12, .45, 1. - n.y); vec3 pic = texture2D(uPhoto, clamp(pAt, 0., 1.), 5. * steep).rgb * 1.2; // on a steep bank a pixel would be a long stripe: there only the color of the surroundings
    vec2 flat_ = vW.xz, side_ = vec2(vW.x + vW.z, vW.y * 1.6); // a pixel of it is a metre: closer up the ground gets a grain, a bank its layers
    float g1 = mix(vns(flat_ * 1.9), vns(side_ * .8), steep) - .5, g2 = mix(vns(flat_ * 7.), vns(side_ * 3.1), steep) - .5;
    base = mix(base, pic * (1. + g1 * (.5 + .5 * steep) * (1. - smoothstep(.2, .9, pPx)) + g2 * .4 * (1. - smoothstep(.06, .3, pPx))), shot);
    #endif
    #ifdef LEVEL
    float seaMask = 0., seaSpec = 0.;
    if (uHasOcean > .5) {
      float w1 = vns(vW.xz * .035), w2 = vns(vW.xz * .14), w3 = vns(vW.xz * .48);
      float glint = 1.;
      #ifdef AFAR
      float px = length(fwidth(vW.xz));
      #ifdef ALOFT
      px *= uAloft; // from the street the sea stays as it was
      #endif
      w2 = mix(w2, .5, smoothstep(.2, .7, px * .14)); w3 = mix(w3, .5, smoothstep(.2, .7, px * .48)); glint = mix(1., .06, smoothstep(1., 6., px)); // waves smaller than a pixel would only be grain, and a sun without waves a white sheet
      #endif
      float wave = w1 * .45 + w2 * .35 + w3 * .20;
      vec3 deepSea = vec3(.012, .052, .115), shallowSea = vec3(.024, .118, .168);
      vec3 sea = mix(deepSea, shallowSea, smoothstep(-.35, 1.5, h) * .72 + wave * .22);
      vec3 foam = vec3(.78, .83, .85);
      float shore = (1. - smoothstep(.18, 1.35, h)) * smoothstep(.04, .30, h) * smoothstep(.38, .75, wave);
      seaMask = 1. - smoothstep(.35, 1.6, h);
      base = mix(base, mix(sea, foam, shore * .65), seaMask);
      if (seaMask > .05) {
        vec3 nSea = normalize(vec3((w2 - .5) * .18, 1., (w3 - .5) * .18));
        vec3 V = normalize(cameraPosition - vW);
        vec3 H = normalize(uKeyDir + V);
        seaSpec = pow(max(dot(nSea, H), 0.), 72.) * seaMask * (1. - uNight) * glint;
      }
    }
    vec3 nLit = mix(nBump, vec3(0., 1., 0.), seaMask);
    vec3 light = mix(uGround, uSkyLight, nLit.y * .5 + .5) + uKey * max(dot(nLit, uKeyDir), 0.);
    vec3 col = base * light + uKey * seaSpec * 1.15 + vec3(.018, .012, .006) * uNight;
    #else
    base = mix(base, vec3(.01, .03, .07), 1. - smoothstep(.3, .7, h));           // water
    vec3 light = mix(uGround, uSkyLight, n.y * .5 + .5) + uKey * max(dot(n, uKeyDir), 0.);
    vec3 col = base * light + vec3(.018, .012, .006) * uNight;
    #endif
    #ifdef LAND
    vec2 land = texture2D(uLand, (vW.xz - uLandBox.xy) * uLandBox.zw).rg;
    float green = smoothstep(.35, .85, land.r) * smoothstep(1.5, 5., h);
    #ifdef PHOTO
    green *= 1. - shot;
    #endif
    // tree crowns: blotches that fade to their average where they are smaller than a pixel
    float crown = mix(h12(floor(vW.xz / 11.)), h12(floor(vW.xz / 41.) + 7.), .4);
    crown = mix(crown, .5, smoothstep(3., 12., length(fwidth(vW.xz))));
    vec3 park = vec3(.035, .105, .058) * (.6 + .8 * crown);
    col = mix(col, park * light + vec3(.004, .009, .006), green);
    vec2 rim = min(vW.xz - uLandBox.xy, uLandBox.xy + 1. / uLandBox.zw - vW.xz); // on the map the green ends before the city's data does: the land beyond has none (macro.js)
    vec3 onMap = mix(mapGround(h), park, green * smoothstep(0., 1600., min(rim.x, rim.y)));
    #ifdef PHOTO
    onMap = mix(onMap, pic, .85 * shot);
    #endif
    if (uMap > 0.) col = mix(col, onMap * mapLit(n), uMap);
    #else
    if (uMap > 0.) col = mix(col, mapGround(h) * mapLit(n), uMap);
    #endif
    #ifdef WATER
    float wet = h;
    #ifdef LAND
    wet = max(h, 4. * land.g);                  // a low street is land
    #endif
    if (wet < 4.) col = waterShade(col, vW, wet, uTime, uNight);
    #endif
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

const GLOW_VS = `${HEAD}
  varying vec2 vUv;
  void main(){
    vUv = uv * 2. - 1.;
    #ifdef MERGED
      vec4 mvPosition = viewMatrix * modelMatrix * vec4(position, 1.);
    #elif defined(SPRITE)
      vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
      mvPosition.xy += position.xy;
    #else
      vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.);
    #endif
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const GLOW_FS = `#include <common>
  #include <fog_pars_fragment>
  uniform vec3 uColor; uniform float uStrength;
  varying vec2 vUv;
  void main(){
    float r = length(vUv), a = pow(max(1. - r, 0.), 2.);
    #ifdef FOG_EXP2
      a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * .35); // lights carry further through the haze than walls
    #endif
    gl_FragColor = vec4(uColor * a * uStrength, 1.);
    #include <colorspace_fragment>
  }`;

// @sec: factory
const PALETTE = [0xb9a48c, 0x8fa3ad, 0xc4b7a0, 0x9c7f74, 0x7f93a8, 0xd2cabc, 0x8d9b82, 0xa88f9d, 0x6f7f95, 0xc29a78];

const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url + ': http ' + r.status); return r.arrayBuffer(); };

/**
 * opts (CONTRACTS.md section 10): THREE, scene, world, assets { buildings, terrain } as ArrayBuffers (fetched from `base` when missing),
 * quality 'low' | 'med' | 'high'. The road graph is opts.graph or world.graph; without one there is no road bedding, pavement or lamps.
 * hosted: the weather app owns the far ground and the buildings. Then only the ground near the player, the lamps and the street dressing are made here, and `parts`
 * holds { ground, boxes, polys: materials for the app's own meshes, uMap, hole, group }.
 * Returns at once; `ready` resolves when the city can be drawn. Lighting comes from scene.userData.gameLight (render/sky.js).
 */
export function createCity(opts) {
  const { assets = {}, base = './' } = opts;
  const hosted = !!opts.hosted, pressed = opts.world && opts.world.terrain && opts.world.terrain.at; // then terrain.glb is not needed (2.8 MB)
  let city = null, gone = false, quality = opts.quality || 'med';
  const ready = Promise.all([
    hosted ? null : assets.buildings || get(base + 'data/buildings.bin'),
    pressed ? null : assets.terrain || get(base + 'data/terrain.glb'),
  ]).then(([buildings, terrain]) => { if (!gone) city = buildCity({ ...opts, quality, assets: { buildings, terrain } }); });
  return {
    ready,
    update(focus) { return !!city && city.update(focus); }, // true while there is more to come
    get parts() { return city && city.parts; },
    /// How strong the overhead wires are drawn, 0 to 1, and the wind in the trees: { wx, wz } in m/s.
    light() { if (city) city.light(); },
    /// Only the trees, for a view from high up. true while there is more to come.
    plants(eye, camera) { return !!city && city.plants(eye, camera); },
    wires(k, wind) { if (city) city.wires(k, wind); },
    /// Seen from the map of a level: 0 the street, 1 high up.
    aloft(k) { if (city) city.aloft(k); },
    setQuality(name) { quality = name; if (city) city.setQuality(name); },
    stats() { return city ? city.stats() : {}; },
    dispose() { gone = true; if (city) city.dispose(); city = null; },
  };
}

/** What a level's ground is coloured with: its air photo, and the fine photos of the squares beside its road. -> { uniforms, albedo, near, at: textures or null } */
export function groundPhotos({ THREE, meta, dir, srcOf }) {
  const out = { uniforms: {}, albedo: null, near: null, at: null }, ga = meta && meta.ground_albedo, m = meta && meta.near_color; if (!ga) return out;
  const albedo = out.albedo = new THREE.TextureLoader().load(srcOf(dir + ga.file)); albedo.colorSpace = THREE.SRGBColorSpace; albedo.wrapS = albedo.wrapT = THREE.ClampToEdgeWrapping; albedo.minFilter = THREE.LinearMipmapLinearFilter; albedo.magFilter = THREE.LinearFilter;
  Object.assign(out.uniforms, { uAlbedo: { value: albedo }, uAlbedoBox: { value: new THREE.Vector4(ga.x0, ga.z0, 1 / Math.max(1, ga.width_m), 1 / Math.max(1, ga.depth_m)) } }); if (!m) return out;
  const sq = m.tiles.split(' ').map((t) => t.split(',').map(Number)), xs = sq.map((t) => t[0]), zs = sq.map((t) => t[1]), i0 = Math.min(...xs), j0 = Math.min(...zs), w = Math.max(...xs) - i0 + 1, d = Math.max(...zs) - j0 + 1, side = m.px + 2 * m.gutter;
  const no = new Uint8Array(w * d * 2); sq.forEach(([i, j], k) => { const o = ((j - j0) * w + i - i0) * 2; no[o] = (k + 1) & 255; no[o + 1] = (k + 1) >> 8; });
  const at = out.at = new THREE.DataTexture(no, w, d, THREE.RGFormat); at.unpackAlignment = 1; at.needsUpdate = true; // which square lies where; none = 0
  const near = out.near = new THREE.TextureLoader().load(srcOf(dir + m.file)); near.colorSpace = THREE.SRGBColorSpace; near.flipY = false; near.generateMipmaps = false; near.minFilter = near.magFilter = THREE.LinearFilter; // squares would run into each other in small copies
  Object.assign(out.uniforms, { uNearColor: { value: near }, uNearAt: { value: at }, uNearBox: { value: new THREE.Vector4(i0 * m.tile_m, j0 * m.tile_m, w, d) }, uNearTile: { value: new THREE.Vector4(m.tile_m, m.px, m.gutter, m.cols) }, uNearSheet: { value: new THREE.Vector2(m.cols * side, m.rows * side) } });
  return out;
}

const styleOf = (meta) => { const s = meta && meta.biome && meta.biome.under ? meta.biome.under.style : ''; return s === 'redwood_forest' ? 1 : s === 'coastal_moist' ? 0.55 : 0; }; // how much of a damp wood a level is
const noMap = (THREE) => ({ uMap: { value: 0 }, uMapSky: { value: new THREE.Color() }, uMapGnd: { value: new THREE.Color() }, uMapKey: { value: new THREE.Color() }, uMapKeyDir: { value: new THREE.Vector3(0, 1, 0) } });
/** A level's ground just as it is drawn here, for the Overworld (../../overworld_flyover.js), which puts it on its own mesh of the same heights: { own, around: materials (around: the land beyond, or null), light(L), end() }. L = { key, dir, sky, ground, night }, colours as strong as the lamps of sky.js (1.6 and 2.2 times the light the ground takes). A mesh needs aRoad. */
export function levelGround({ THREE, meta, dir, srcOf }) {
  const photos = groundPhotos({ THREE, meta, dir, srcOf }); if (!photos.albedo) return null;
  const look = { uKey: { value: new THREE.Color() }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uSkyLight: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uNight: { value: 0 }, uViewEx: { value: VIEW_EX }, uMaxElev: { value: meta.max_elev_m || 260 }, uHasOcean: { value: meta.has_ocean === false ? 0 : 1 }, uForest: { value: styleOf(meta) }, ...noMap(THREE), uLap: { value: 0 }, uHole: { value: new THREE.Vector4(1, 1, 0, 0) }, ...photos.uniforms };
  const make = (defines) => new THREE.ShaderMaterial({ uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), look), vertexShader: GND_VS, fragmentShader: GND_FS, fog: true, side: THREE.DoubleSide, defines: { LEVEL: 1, AFAR: 1, ...defines } });
  const own = make({ ALBEDO: 1, ...(photos.near ? { NEAR_COLOR: 1 } : {}), ...(meta.vista ? { HAS_VISTA: 1 } : {}) }), around = meta.vista ? make({ VISTA: 1 }) : null;
  return { own, around, light(L) { look.uKey.value.copy(L.key).multiplyScalar(1 / 1.6); look.uKeyDir.value.copy(L.dir).normalize(); look.uSkyLight.value.copy(L.sky).multiplyScalar(1 / 2.2); look.uGround.value.copy(L.ground).multiplyScalar(1 / 2.2); look.uNight.value = L.night; }, end() { for (const t of [photos.albedo, photos.near, photos.at]) t?.dispose(); own.dispose(); around?.dispose(); } };
}

// rim: the light at the land's edge comes from its own slope, and aloft(k) calms the glint of the sea (seen from the map of a level)
function buildCity({ THREE, scene, meta = null, assets, world = null, graph = world && world.graph, quality = 'med', hosted = false, glsl = {}, far = null, base = './', trackDir = null, srcOf = (path) => new URL(path, base).href, read = null, rim = false }) {
  const group = new THREE.Group(); group.name = 'city'; scene.add(group);
  let Q = QUALITY[quality] || QUALITY.med;
  const surf = {};
  const drs = (meta && meta.dressing) || {};
  // the world's own surface where there is one, so the drawn ground is the ground the rider is on
  // loadWorld's terrain is already pressed under the road surface (and roads.js draws pavement and kerbs), so it is drawn as it is
  const pressed = world && world.terrain && world.terrain.at ? world.terrain : null;
  const terr = pressed ? null : parseGlb(assets.terrain), coarse = pressed ? () => 0 : gridHeight(terr.position, 60);
  // at() answers beyond its own grid too (the city-wide grid); past the edge of that it says NaN: the sea
  const hAt = pressed ? (x, z) => { const y = pressed.at(x, z); return Number.isFinite(y) ? y : coarse(x, z); }
    : world && world.surface ? (x, z) => { world.surface(x, z, 0, 0, surf); return Number.isFinite(surf.y) ? surf.y : coarse(x, z); } : coarse;
  const mod = (v, m) => ((v % m) + m) % m;
  const data = hosted || !assets.buildings ? { tiles: new Map(), boxes: 0, polygons: 0 } : parseBuildings(assets.buildings);
  const nearRoad = roadIndex(pressed ? null : graph), known = !!(world && world.lamps), rq = { edge: 99, bed: null };

  const shared = {
    uKey: { value: new THREE.Color(0.16, 0.2, 0.3) }, uKeyDir: { value: new THREE.Vector3(0.4, 0.8, 0.35).normalize() },
    uSkyLight: { value: new THREE.Color(0.2, 0.23, 0.34) }, uGround: { value: new THREE.Color(0.07, 0.05, 0.045) },
    uNight: { value: 1 }, uLit: { value: 0.32 }, uDetail: { value: Q.windows },
    uViewEx: { value: VIEW_EX }, uMaxElev: { value: (meta && meta.max_elev_m) || 260 }, uHasOcean: { value: meta && meta.has_ocean === false ? 0 : 1 }, uForest: { value: styleOf(meta) },
    ...noMap(THREE),
    uClear: landmarkClear,
    ...(hosted ? { uPal: { value: PALETTE.map((h) => new THREE.Color(h)) } } : {}),
  };
  const groundLook = { ...shared, uMap: { value: 0 }, uTime: { value: 0 }, uLap: { value: trackDir ? LAP : 0 }, uAloft: { value: 0 } }; // the ground keeps the map's look longer than the walls do
  const material = (vs, fs, uniforms, extra = {}) => new THREE.ShaderMaterial({
    uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uniforms), vertexShader: vs, fragmentShader: fs, fog: true, ...extra,
  });
  const boxMat = material(BLD_VS, BLD_FS.replace('/*ROOF*/', glsl.roof || ''), shared, { defines: hosted ? { BOX: 1, HOSTED: 1, ...(glsl.roof ? { ROOFS: 1 } : {}) } : { BOX: 1 } });
  // pushed back a hair: footprints that overlap a box would otherwise flicker
  const polyMat = material(BLD_VS, BLD_FS, shared, { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, ...(hosted ? { defines: { HOSTED: 1 }, vertexColors: true } : {}) });
  const farHole = { value: new THREE.Vector4(1, 1, 0, 0) }, noHole = { value: new THREE.Vector4(1, 1, 0, 0) };
  // what is park and what is a low street, for the map's ground
  let landTex = null;
  if (hosted && pressed && world.roofAt) {
    const t = pressed.city || pressed, width = (t.nx - 1) * t.cell, depth = (t.nz - 1) * t.cell;
    const m = landMap({ graph, roofAt: world.roofAt, x0: t.x0, z0: t.z0, width, depth });
    landTex = new THREE.DataTexture(m.data, m.nx, m.nz, THREE.RGFormat);
    landTex.magFilter = landTex.minFilter = THREE.LinearFilter; landTex.needsUpdate = true;
    groundLook.uLand = { value: landTex }; groundLook.uLandBox = { value: new THREE.Vector4(t.x0, t.z0, 1 / (m.nx * LAND_CELL), 1 / (m.nz * LAND_CELL)) };
  }
  const photos = !hosted && trackDir ? groundPhotos({ THREE, meta, dir: trackDir, srcOf }) : null, albedoTex = photos && photos.albedo, nearTex = photos && photos.near, nearAt = photos && photos.at; if (photos) Object.assign(groundLook, photos.uniforms);
  const GND = glsl.water ? GND_FS.replace('/*WATER*/', `uniform float uTime;\n${glsl.water}`) : GND_FS;
  const hasVista = !!(trackDir && meta && meta.vista);
  const sided = { side: THREE.DoubleSide, defines: { ...(glsl.water ? { WATER: 1 } : {}), ...(landTex ? { LAND: 1 } : {}), ...(trackDir ? { LEVEL: 1 } : {}), ...(albedoTex ? { ALBEDO: 1 } : {}), ...(nearTex ? { NEAR_COLOR: 1 } : {}), ...(hasVista ? { HAS_VISTA: 1 } : {}), ...(rim ? { AFAR: 1, ALOFT: 1 } : {}) } };
  const ring = { value: new THREE.Vector4(1, 1, 0, 0) };
  const gndMat = material(`#define NEAR\n${GND_VS}`, GND, { ...groundLook, uHole: noHole, uRing: ring }, sided);
  const farMat = material(GND_VS, GND, { ...groundLook, uHole: farHole }, sided);

  /* What the ground is drawn from: heights, look, and its fine chunks. The city playground lays a second one beside it (addGround), drawn on the other side of its line (play/pair.js). */
  function layer(terrain, at, real) {
    if (!real) return { pressed: terrain, at, near: gndMat, far: farMat, chunks: new Map() };
    const look = realLook(THREE, real), wear = { side: THREE.DoubleSide, defines: { ...sided.defines, ...look.defines } }, u = { ...groundLook, ...look.uniforms };
    return { pressed: terrain, at, near: material(`#define NEAR\n${GND_VS}`, GND, { ...u, uHole: noHole, uRing: ring }, wear), far: material(GND_VS, GND, { ...u, uHole: farHole }, wear), chunks: new Map(), look };
  }
  const layers = [layer(pressed, hAt, hosted && world && world.photo)];

  // @sec: far terrain
  let farAt = null; const fo = new Float32Array(4); // the coarse ground as it is drawn; the city's is asked for with the first chunk
  if (!hosted) {
    const level = pressed && trackDir && !(meta && meta.far === 'grid') ? farGround(pressed, hAt, { graph, off: Q.off }) : null; // far: 'grid' in meta.json: the even grid of before, to compare with in the road playground
    const g = new THREE.BufferGeometry(), { position: p, index } = level || (pressed ? sampleGround(pressed.city || pressed, hAt, 60, !!trackDir) : { position: terr.position.slice(), index: terr.index });
    for (let k = 1; k < p.length; k += 3) p[k] = (p[k] - (pressed ? 0.5 : 1.5)) * VIEW_EX; // a little low: it must not cover roads far away
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
    g.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(p.length / 3).fill(99), 1));
    if (level) { // light from the real slope at each corner; how everything else finds this ground
      const n = new Float32Array(p.length), e = Math.max(level.step, 15), o = new Float32Array(6), on = (x, z, lie) => { const y = rim ? pressed.at(x, z) : hAt(x, z); return Number.isFinite(y) ? y : lie; };
      for (let k = 0; k < p.length; k += 3) { const x = p[k], z = p[k + 2], y = hAt(x, z), nx = (on(x - e, z, y) - on(x + e, z, y)) * VIEW_EX, nz = (on(x, z - e, y) - on(x, z + e, y)) * VIEW_EX, l = Math.hypot(nx, 2 * e, nz); n[k] = nx / l; n[k + 1] = 2 * e / l; n[k + 2] = nz / l; }
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
      farAt = (x, z, out) => { level.surface(x, z, o); out[0] = out[1] = out[2] = out[3] = 0; for (let q = 0; q < 3; q++) { const v = o[q] * 3; out[0] += o[3 + q] * p[v + 1]; for (let c = 0; c < 3; c++) out[c + 1] += o[3 + q] * n[v + c]; } return out; };
      world.farGround = { ring, at: hAt, /** how much higher (drawn space) the far ground is here than the real one */ low: (x, z) => { const y = hAt(x, z) * VIEW_EX; return Number.isFinite(y) ? farAt(x, z, fo)[0] - y : 0; } }; // for plants and everything that stands: SEAT in farground.js
      world.foot = footOf(hAt, level); // for everything made: how deep its foot goes (ROOT in world/build.js)
    } else g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, farMat); mesh.name = 'terrain-far'; group.add(mesh); far = () => mesh;
    if (hasVista) {
      const ct = pressed ? (pressed.city || pressed) : null;
      const cx0 = ct ? ct.x0 : 0, cz0 = ct ? ct.z0 : 0, cx1 = ct ? ct.x0 + (ct.nx - 1) * ct.cell : 0, cz1 = ct ? ct.z0 + (ct.nz - 1) * ct.cell : 0;
      // Cut out only the deep interior of terrain-far; smooth ramp from true DEM height at border down to -18 m inside eliminates steps & cracks
      const vistaHole = { value: new THREE.Vector4(cx0 + 420, cz0 + 420, cx1 - 420, cz1 - 420) };
      const vistaMat = material(GND_VS, GND, { ...groundLook, uHole: vistaHole }, { side: THREE.DoubleSide, defines: { LEVEL: 1, VISTA: 1, ...(rim ? { AFAR: 1, ALOFT: 1 } : {}) } });
      (async () => (await read?.(trackDir + meta.vista)) || get(new URL(trackDir + meta.vista, base).href))().then((buf) => {
        if (!group.parent) return;
        const vt = parseTerrain(buf);
        const vg = new THREE.BufferGeometry();
        const vp = new Float32Array(vt.nx * vt.nz * 3), vi = new Uint32Array((vt.nx - 1) * (vt.nz - 1) * 6);
        for (let j = 0, k = 0; j < vt.nz; j++) for (let i = 0; i < vt.nx; i++) {
          const x = vt.x0 + i * vt.cell, z = vt.z0 + j * vt.cell;
          const distIn = Math.min(x - cx0, cx1 - x, z - cz0, cz1 - z); // >0 inside terrain-far, <=0 outside
          const sink = distIn > 0 ? Math.min(18, 2.5 + (distIn / 320) * 15.5) : 0;
          vp[k++] = x; vp[k++] = (vt.h[j * vt.nx + i] - sink) * VIEW_EX; vp[k++] = z;
        }
        for (let j = 0, k = 0; j < vt.nz - 1; j++) for (let i = 0; i < vt.nx - 1; i++) {
          const v = j * vt.nx + i; vi.set([v, v + vt.nx, v + 1, v + 1, v + vt.nx, v + vt.nx + 1], k); k += 6;
        }
        vg.setAttribute('position', new THREE.BufferAttribute(vp, 3)); vg.setIndex(new THREE.BufferAttribute(vi, 1));
        vg.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(vt.nx * vt.nz).fill(99), 1));
        vg.computeVertexNormals();
        const vmesh = new THREE.Mesh(vg, vistaMat); vmesh.name = 'terrain-vista'; vmesh.matrixAutoUpdate = false;
        group.add(vmesh);
      }).catch((e) => console.warn('vista terrain:', e));
    }
    if (trackDir && meta && meta.has_ocean) {
      const t = pressed ? (pressed.city || pressed) : null;
      const cx = t ? t.x0 + (t.nx - 1) * t.cell * 0.5 : 0, cz = t ? t.z0 + (t.nz - 1) * t.cell * 0.5 : 0;
      const og = new THREE.PlaneGeometry(60000, 60000); og.rotateX(-Math.PI / 2);
      og.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(og.attributes.position.count).fill(99), 1));
      const ocean = new THREE.Mesh(og, farMat); ocean.position.set(cx, -1.2 * VIEW_EX, cz); ocean.name = 'ocean-horizon'; group.add(ocean);
    }
  }

  // @sec: near terrain chunks
  // a whole number of cells, so chunks meet on the terrain's own vertices whatever its cell size
  const chunkSize = () => (pressed ? Math.max(1, Math.round(CHUNK / pressed.cell)) * pressed.cell : CHUNK);
  function buildChunk(i, j, { pressed, at: hAt, near: mat }) {
    if (!farAt && far && far()) { const g = far().geometry; farAt = meshSurface(g.attributes.position.array, g.attributes.normal.array, g.index.array); }
    // vertices sit on the terrain's own grid, and cells split from (i+1, j) to (i, j+1) like terrain.at()
    const size = chunkSize(), cell = pressed ? pressed.cell : Q.cell, n = Math.round(size / cell), m = n + 1, reach = cell * 1.45;
    const ox = pressed ? mod(pressed.x0, cell) : 0, oz = pressed ? mod(pressed.z0, cell) : 0;
    // measured ground (world/near.js): its cells are divided, each with points of its own; the flat ones keep the grid's
    const near = pressed && pressed.near, split = [];
    if (near) for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = near.parts(ox + i * size + (a + 0.5) * cell, oz + j * size + (b + 0.5) * cell); if (k > 1) split.push([a, b, k]); }
    const divided = new Set(split.map(([a, b]) => b * n + a)), extra = split.reduce((t, [, , k]) => t + (k + 1) * (k + 1), 0);
    const count = m * m + m * 4 + extra, pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), low = new Float32Array(count * 4), road = new Float32Array(count), idx = [];
    // heights with one more row all round, so that slopes agree with the chunk next door
    const M = m + 2, H = new Float32Array(M * M), E = new Float32Array(M * M);
    for (let b = 0; b < M; b++) for (let a = 0; a < M; a++) {
      const x = ox + i * size + (a - 1) * cell, z = oz + j * size + (b - 1) * cell;
      if (pressed) { rq.edge = 99; rq.bed = null; } else nearRoad(x, z, reach, rq);
      H[b * M + a] = (rq.bed === null ? hAt(x, z) : rq.bed - BED) * VIEW_EX; E[b * M + a] = rq.edge;
    }
    for (let b = 0; b < m; b++) for (let a = 0; a < m; a++) {
      const v = b * m + a, w = (b + 1) * M + a + 1, x = ox + i * size + a * cell, z = oz + j * size + b * cell, nx = H[w - 1] - H[w + 1], nz = H[w - M] - H[w + M], l = Math.hypot(nx, 2 * cell, nz);
      pos[v * 3] = x; pos[v * 3 + 1] = H[w]; pos[v * 3 + 2] = z; road[v] = E[w]; nor[v * 3] = nx / l; nor[v * 3 + 1] = 2 * cell / l; nor[v * 3 + 2] = nz / l;
      if (farAt) farAt(x, z, fo); else { fo[0] = H[w]; fo.set(nor.subarray(v * 3, v * 3 + 3), 1); }
      low.set(fo, v * 4);
    }
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { if (divided.has(b * n + a)) continue; const v = b * m + a; idx.push(v, v + m, v + 1, v + 1, v + m, v + m + 1); }
    // skirt: a short wall down each side, for the pixel that rounding may leave open
    let w = m * m;
    for (const [start, step, cell0, along] of [[0, 1, 0, 1], [m * n, 1, (n - 1) * n, 1], [0, m, 0, n], [n, m, n - 1, n]]) {
      for (let a = 0; a < m; a++, w++) {
        const v = start + a * step;
        pos.set([pos[v * 3], pos[v * 3 + 1] - 9, pos[v * 3 + 2]], w * 3); road[w] = road[v]; nor.copyWithin(w * 3, v * 3, v * 3 + 3); low.copyWithin(w * 4, v * 4, v * 4 + 4); low[w * 4] -= 9;
        if (a && !divided.has(cell0 + (a - 1) * along)) idx.push(v - step, v, w, v - step, w, w - 1); // not under a divided cell: the straight line between its corners can be far above its ground
      }
    }
    // the slope at a point is taken over the same distance in every cell that shares it, so the light has no seams
    const e = near ? near.step : 0, slope = (x, z, v) => { const nx = (hAt(x - e, z) - hAt(x + e, z)) * VIEW_EX, nz = (hAt(x, z - e) - hAt(x, z + e)) * VIEW_EX, l = Math.hypot(nx, 2 * e, nz); nor[v * 3] = nx / l; nor[v * 3 + 1] = 2 * e / l; nor[v * 3 + 2] = nz / l; };
    for (const [a, b, k] of split) {
      const x0 = ox + i * size + a * cell, z0 = oz + j * size + b * cell;
      for (const [c, d] of [[0, 0], [1, 0], [0, 1], [1, 1]]) slope(x0 + c * cell, z0 + d * cell, (b + d) * m + a + c);
      for (let q = 0; q <= k; q++) for (let p = 0; p <= k; p++, w++) {
        const x = x0 + p * cell / k, z = z0 + q * cell / k, y = hAt(x, z) * VIEW_EX;
        pos[w * 3] = x; pos[w * 3 + 1] = y; pos[w * 3 + 2] = z; road[w] = 99; slope(x, z, w);
        if (farAt) farAt(x, z, fo); else { fo[0] = y; fo.set(nor.subarray(w * 3, w * 3 + 3), 1); }
        low.set(fo, w * 4);
        if (p < k && q < k) idx.push(w, w + k + 1, w + 1, w + 1, w + k + 1, w + k + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aRoad', new THREE.BufferAttribute(road, 1));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aFar', new THREE.BufferAttribute(low, 4)); g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius += 60; // it may bend to the coarse ground
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'terrain-near'; mesh.matrixAutoUpdate = false; group.add(mesh);
    return mesh;
  }
  let chunkAt = null;
  const dropChunks = ({ chunks }, keep = null) => { for (const [k, mesh] of chunks) if (!keep || !keep.has(k)) { group.remove(mesh); mesh.geometry.dispose(); chunks.delete(k); } };
  function updateChunks(x, z) {
    const size = chunkSize(), ox = pressed ? mod(pressed.x0, pressed.cell) : 0, oz = pressed ? mod(pressed.z0, pressed.cell) : 0;
    const ci = Math.floor((x - ox) / size), cj = Math.floor((z - oz) / size), key = ci + ':' + cj;
    ring.value.set(ox + (ci - Q.ring) * size, oz + (cj - Q.ring) * size, ox + (ci + Q.ring + 1) * size, oz + (cj + Q.ring + 1) * size); farHole.value.copy(ring.value); // every time: high above, the host closes the hole
    if (world && world.farGround) { const R = Q.ring * size; ring.value.set(x - R, z - R, x + R, z + R); } // in a level the band moves with the camera, not a chunk at a time: the ground never jumps
    if (key === chunkAt) return;
    chunkAt = key;
    const want = new Set();
    for (let i = ci - Q.ring; i <= ci + Q.ring; i++) for (let j = cj - Q.ring; j <= cj + Q.ring; j++) {
      const k = i + ':' + j; want.add(k);
      for (const L of layers) if (!L.chunks.has(k)) L.chunks.set(k, buildChunk(i, j, L));
    }
    for (const L of layers) dropChunks(L, want);
  }

  // @sec: buildings
  const unit = (() => { // unit box without a bottom: x, z in [-.5, .5], y in [0, 1]
    const P = [], N = [];
    const quad = (a, b, c, d, n) => { for (const v of [a, b, c, a, c, d]) { P.push(...v); N.push(...n); } };
    quad([-.5, 0, .5], [.5, 0, .5], [.5, 1, .5], [-.5, 1, .5], [0, 0, 1]);
    quad([.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, -.5], [.5, 1, -.5], [0, 0, -1]);
    quad([.5, 0, .5], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .5], [1, 0, 0]);
    quad([-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, .5], [-.5, 1, -.5], [-1, 0, 0]);
    quad([-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5], [0, 1, 0]);
    return { pos: new THREE.Float32BufferAttribute(P, 3), nor: new THREE.Float32BufferAttribute(N, 3) };
  })();
  const col = new THREE.Color(), dummy = new THREE.Object3D();
  const tint = (id, h) => col.setHex(PALETTE[((id * 2654435761) >>> 16) % PALETTE.length]).multiplyScalar(0.55 + 0.25 * Math.min(1, h / 60));
  const seedOf = (id) => (((id * 2246822519) >>> 8) % 1000) / 1000;

  // the stored base comes from a coarser ground than the one drawn: stand each building on the mean of the ground under its corners
  const standing = (b) => {
    if (!pressed) return b.base;
    const c = Math.cos(b.a) / 2, s = Math.sin(b.a) / 2;
    return (hAt(b.x + c * b.w + s * b.d, b.z - s * b.w + c * b.d) + hAt(b.x - c * b.w + s * b.d, b.z + s * b.w + c * b.d)
      + hAt(b.x + c * b.w - s * b.d, b.z - s * b.w - c * b.d) + hAt(b.x - c * b.w - s * b.d, b.z + s * b.w - c * b.d)) / 4;
  };
  function boxMesh(ids) {
    if (!ids.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', unit.pos); g.setAttribute('normal', unit.nor);
    const seed = new Float32Array(ids.length), im = new THREE.InstancedMesh(g, boxMat, ids.length);
    ids.forEach((k, n) => {
      const b = data.box(k);
      dummy.position.set(b.x, (standing(b) - SINK) * VIEW_EX, b.z); dummy.rotation.set(0, b.a, 0); dummy.scale.set(b.w, (b.h + SINK) * VIEW_EX, b.d);
      dummy.updateMatrix(); im.setMatrixAt(n, dummy.matrix); im.setColorAt(n, tint(k, b.h)); seed[n] = seedOf(k);
    });
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    im.computeBoundingSphere(); im.name = 'buildings'; im.matrixAutoUpdate = false; group.add(im);
    return im;
  }
  function polyMesh(polys) {
    if (!polys.length) return null;
    const P = [], N = [], C = [], S = [], U = [], T = [];
    for (const poly of polys) {
      const base = pressed ? poly.ring.reduce((sum, [x, z]) => sum + hAt(x, z), 0) / poly.ring.length : poly.base;
      const c = tint(poly.id, poly.h).clone(), seed = seedOf(poly.id), y0 = (base - SINK) * VIEW_EX, y1 = (base + poly.h) * VIEW_EX;
      const vert = (x, y, z, nx, ny, nz, u, v) => { P.push(x, y, z); N.push(nx, ny, nz); C.push(c.r, c.g, c.b); S.push(seed); U.push(u, v); T.push(poly.h); };
      let run = seed * 17;
      for (let i = 0; i < poly.ring.length; i++) {
        const [ax, az] = poly.ring[i], [bx, bz] = poly.ring[(i + 1) % poly.ring.length], L = Math.hypot(bx - ax, bz - az) || 1;
        const nx = (bz - az) / L, nz = -(bx - ax) / L, u0 = run, u1 = run += L;
        vert(ax, y0, az, nx, 0, nz, u0, -SINK); vert(bx, y0, bz, nx, 0, nz, u1, -SINK); vert(bx, y1, bz, nx, 0, nz, u1, poly.h);
        vert(ax, y0, az, nx, 0, nz, u0, -SINK); vert(bx, y1, bz, nx, 0, nz, u1, poly.h); vert(ax, y1, az, nx, 0, nz, u0, poly.h);
      }
      const ring = poly.ring.map(([x, z]) => new THREE.Vector2(x, z));
      for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) for (const i of t) vert(ring[i].x, y1, ring[i].y, 0, 1, 0, 0, 0);
    }
    const g = new THREE.BufferGeometry(), attr = (name, a, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    attr('position', P, 3); attr('normal', N, 3); attr('aCol', C, 3); attr('aSeed', S, 1); attr('aUv', U, 2); attr('aTop', T, 1);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, polyMat); mesh.name = 'buildings'; mesh.matrixAutoUpdate = false; group.add(mesh);
    return mesh;
  }
  const built = new Map(); // tile key -> { big, small, poly }
  function updateTiles(x, z) {
    let budget = built.size ? 3 : Infinity; // the first view is built at once, later tiles a few a frame
    for (const [key, t] of data.tiles) {
      const dx = t.cx - x, dz = t.cz - z, d = Math.sqrt(dx * dx + dz * dz) - TILE * 0.7;
      let b = built.get(key);
      if (d > Q.draw) {
        if (b) for (const m of [b.big, b.small, b.poly]) if (m) m.visible = false;
        continue;
      }
      if (!b) {
        if (budget <= 0) continue;
        budget--;
        const big = [], small = [];
        for (const k of t.boxes) { const bx = data.box(k); (bx.h >= 9 || bx.w * bx.d >= 220 ? big : small).push(k); }
        built.set(key, b = { big: boxMesh(big), small: null, smallIds: small, poly: polyMesh(t.polys) });
      }
      if (b.big) b.big.visible = true;
      if (b.poly) b.poly.visible = true;
      if (d <= Q.detail) { if (!b.small && b.smallIds.length) b.small = boxMesh(b.smallIds); if (b.small) b.small.visible = true; }
      else if (b.small) b.small.visible = false;
    }
  }

  // @sec: street lamps
  const glowMat = (color, strength, sprite) => material(GLOW_VS, GLOW_FS, { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    { defines: sprite ? { SPRITE: 1 } : { MERGED: 1 }, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: !sprite, polygonOffsetFactor: -4 });
  const MAX_LAMPS = QUALITY.high.lamps;
  let posts = known || drs.lamps === false ? [] : lampPosts(graph), placed = !known; // a level has those of its list (world/lamps.js), the city has them by rule
  // light pools are one mesh laid point by point on the street, so a crest or a junction cannot cut them off
  const PG = 5, PV = PG * PG;
  const poolGeo = new THREE.BufferGeometry(), poolPos = new THREE.BufferAttribute(new Float32Array(MAX_LAMPS * PV * 3), 3);
  {
    const uv = new Float32Array(MAX_LAMPS * PV * 2), index = [];
    for (let k = 0; k < MAX_LAMPS; k++) for (let b = 0; b < PG; b++) for (let a = 0; a < PG; a++) {
      const v = k * PV + b * PG + a;
      uv[v * 2] = a / (PG - 1); uv[v * 2 + 1] = b / (PG - 1);
      if (a < PG - 1 && b < PG - 1) index.push(v, v + PG, v + 1, v + 1, v + PG, v + PG + 1);
    }
    poolGeo.setAttribute('position', poolPos); poolGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); poolGeo.setIndex(index);
  }
  const haloMat = glowMat(0xffb45a, 0.9, true), poolMat = glowMat(0xff9a3c, 0.3, false);
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x20242c }), MAX_LAMPS * 3); // post, arm and head of each
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6), haloMat, MAX_LAMPS);
  const pools = new THREE.Mesh(poolGeo, poolMat); poolGeo.setDrawRange(0, 0);
  for (const m of [poles, halos]) m.count = 0;
  for (const m of [poles, halos, pools]) { m.frustumCulled = false; group.add(m); }
  halos.renderOrder = pools.renderOrder = 5;
  /** A post whose spot is some other street's asphalt (junctions, slip roads) is left out; its height comes from its own street. */
  function standsClear(p) {
    if (p.ok === undefined) {
      p.ok = true;
      if (world && world.surface) { world.surface(p.x, p.z, 0, 0, surf); p.ok = !surf.onRoad; }
      if (p.ok && world && world.collide && world.collide(p.x, p.z, 0.15, {}).hits) p.ok = false; // inside a wall
      if (world && world.road && world.road.along) p.y = world.road.along(p.e, p.s, p.lat, {}).y;
    }
    return p.ok;
  }
  let lampX = Infinity, lampZ = Infinity;
  const mat4 = new THREE.Matrix4(), barA = new THREE.Vector3(), barB = new THREE.Vector3(), barD = new THREE.Vector3(), barQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const bar = ({ a, b, w }) => { barA.fromArray(a); barB.fromArray(b); barD.subVectors(barB, barA); const l = barD.length(); barQ.setFromUnitVectors(UP, barD.divideScalar(l || 1)); return mat4.compose(barA.add(barB).multiplyScalar(0.5), barQ, barD.set(w, l, w)); };
  /** The pool under one lamp: PG x PG points (world space), along its street and across it, each at the height of what is under it. */
  function layPool(p) {
    const R2 = Math.max(6, p.half * 1.8), across = Math.min(R2, p.half + 1), centre = p.lat - p.side * Math.min(p.half, 3);
    const along = world && world.road && world.road.along, at = {}, out = new Float32Array(PV * 3);
    const length = along ? graph.ps[graph.polyOff[p.e + 1] - 1] : 0;
    for (let b = 0, k = 0; b < PG; b++) for (let a = 0; a < PG; a++, k += 3) {
      const ds = (a / (PG - 1) * 2 - 1) * R2, lat = centre + (b / (PG - 1) * 2 - 1) * across;
      let x = p.x + p.tx * ds - p.tz * (lat - p.lat), z = p.z + p.tz * ds + p.tx * (lat - p.lat), y = p.y + p.grade * ds;
      if (along) {
        const s = p.s + ds, over = s < 0 ? s : s > length ? s - length : 0; // past the end of the street: carry straight on
        world.road.along(p.e, s, lat, at);
        x = at.x + at.tx * over; z = at.z + at.tz * over; y = at.y + at.grade * over;
        world.surface(x, z, at.tx, at.tz, surf);
        if (surf.onRoad && Math.abs(surf.y - y) < 1.5) y = surf.y; // not a bridge above or a street below
      }
      out[k] = x; out[k + 1] = y * VIEW_EX + 0.24; out[k + 2] = z; // 0.24 clears the sidewalk, drawn 0.11 m (x VIEW_EX) above the street
    }
    return out;
  }
  function updateLamps(x, z) {
    if (Math.abs(x - lampX) + Math.abs(z - lampZ) < 40) return;
    lampX = x; lampZ = z; if (!placed) { placed = true; try { posts = placeLamps(world, world.lamps); } catch (e) { console.warn('street lamps left out:', e); } }
    const near = [], R = Q.detail * Q.detail;
    for (const p of posts) { const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < R && standsClear(p)) near.push([d, p]); }
    near.sort((a, b) => a[0] - b[0]);
    const n = Math.min(Q.lamps, near.length);
    let bars = 0;
    for (let i = 0; i < n; i++) {
      const p = near[i][1], low = known && world.foot ? world.foot(p.x, p.z) : p.y, o = lampObject(p, Math.min(p.y, Number.isFinite(low) ? low : p.y) - ROOT, VIEW_EX);
      for (const q of o.parts) if (!q.there) poles.setMatrixAt(bars++, bar(q));
      halos.setMatrixAt(i, mat4.makeTranslation(...o.holds.light));
      poolPos.array.set(p.pool || (p.pool = layPool(p)), i * PV * 3);
    }
    poles.count = bars; halos.count = n; for (const m of [poles, halos]) m.instanceMatrix.needsUpdate = true;
    poolPos.needsUpdate = true; poolGeo.setDrawRange(0, n * (PG - 1) * (PG - 1) * 6);
  }

  function setLight(L) { // L: createSky().light, for window, lamp and wall lighting by time of day
    if (!L) return;
    shared.uNight.value = L.night; shared.uLit.value = L.litFraction;
    shared.uKey.value.copy(L.key); shared.uKeyDir.value.copy(L.keyDir); shared.uSkyLight.value.copy(L.sky); shared.uGround.value.copy(L.ground);
    haloMat.uniforms.uStrength.value = 0.9 * L.night; poolMat.uniforms.uStrength.value = 0.3 * L.night;
  }

  /// real: a city's own ground, loadReal() in city/real.js. Its chunks come with the next update; `far` is for the map's mesh.
  function addGround(real) { const L = layer(real.ground, (x, z) => real.ground.at(x, z), real); layers.push(L); chunkAt = null; return L; }
  function dropGround(L) { dropChunks(L); if (!L.look) return; L.near.dispose(); L.far.dispose(); L.look.dispose(); if (L !== layers[0]) layers.splice(layers.indexOf(L), 1); }

  /// The ground of a wood is as green as a park's, so a wood seen from the air has no bare floor. S: all trees (standing() in trees.js).
  function woods(S) {
    if (!landTex) return; const { data, width: w, height: h } = landTex.image, b = groundLook.uLandBox.value, full = new Float32Array(w * h), a = LAND_CELL * LAND_CELL;
    for (let i = 0; i < S.n; i++) if (S.wood[i]) { // shared out over the four cells around it, as the shader reads them
      const x = (S.x[i] - b.x) / LAND_CELL - .5, z = (S.z[i] - b.y) / LAND_CELL - .5, c = Math.floor(x), r = Math.floor(z), u = x - c, v = z - r; if (c < 0 || r < 0 || c > w - 2 || r > h - 2) continue;
      const k = 2 * Math.PI * S.r[i] * S.r[i] / a, j = r * w + c; full[j] += k * (1 - u) * (1 - v); full[j + 1] += k * u * (1 - v); full[j + w] += k * (1 - u) * v; full[j + w + 1] += k * u * v;
    }
    for (let i = 0; i < full.length; i++) if (full[i] > 0) data[i * 2] = Math.max(data[i * 2], Math.min(255, full[i] * 255)); landTex.needsUpdate = true;
  }
  if (world && world.poles && !world.overhead) world.overhead = plantPoles(world.poles, world); // a level's poles, as tools/tracks/overhead.py found them; the city hangs its own (city/join.js)
  const dress = world && world.road && world.road.along ? createDressing({ THREE, parent: group, above: scene, woods, world, quality, dressing: drs }) : null;
  const signs = world && world.signs ? createSigns({ THREE, parent: group, world, quality }) : null; // stop signs and traffic lights (world/signs.js)

  if (hosted) { // for their shaders, before anyone comes near
    const wall = { position: 3, normal: 3, aSeed: [1, 'each'] };
    group.add(sample(THREE, layers[0].near, { position: 3, aRoad: 1, normal: 3, aFar: 4 }, { index: true }), sample(THREE, boxMat, wall, { many: true, tint: true }), sample(THREE, polyMat, { position: 3, normal: 3, aCol: 3, aSeed: 1, aUv: 2, aTop: 1 }));
    if (world && world.photo) group.add(createBrush({ THREE, data: { n: 1, side: 1, squares: [{ x: 0, z: 0, from: 0, count: 1 }], x: [0], y: [0], z: [0], r: [0], h: [0] }, quality, moist: true }).group); // a bush without a size, as dress.js makes them
  }
  return {
    parts: { ground: layers[0].far, grounds: layers, addGround, dropGround, boxes: boxMat, polys: polyMat, uMap: shared.uMap, uMapGround: groundLook.uMap, uTime: groundLook.uTime, look: shared, hole: farHole, group, glsl: MAP_GLSL },
    light() { setLight(scene.userData.gameLight); }, // alone, for a view too far away for update()
    update(focus) { setLight(scene.userData.gameLight); updateChunks(focus.x, focus.z); updateTiles(focus.x, focus.z); updateLamps(focus.x, focus.z); if (signs) signs.update(focus); return !!dress && dress.update(focus); },
    wires(k, wind) { if (dress) dress.setWires(k, wind); }, aloft(k) { groundLook.uAloft.value = k; },
    plants(eye, camera) { return !!dress && dress.plants(eye, camera); },
    setQuality(name) {
      if (dress) dress.setQuality(name);
      if (signs) signs.setQuality(name);
      Q = QUALITY[name] || Q; shared.uDetail.value = Q.windows; chunkAt = null; lampX = Infinity;
      for (const L of layers) dropChunks(L);
    },
    stats() { return { chunks: layers[0].chunks.size, tiles: built.size, lamps: halos.count, boxes: data.boxes, polygons: data.polygons, drawDistance: Q.draw, ...(dress ? dress.stats() : {}) }; },
    dispose() {
      if (dress) dress.dispose();
      if (signs) signs.dispose();
      scene.remove(group);
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
      for (const L of layers.slice()) dropGround(L);
      for (const m of [boxMat, polyMat, gndMat, farMat, haloMat, poolMat, poles.material]) m.dispose();
      if (landTex) landTex.dispose();
      if (albedoTex) albedoTex.dispose(); if (nearTex) { nearTex.dispose(); nearAt.dispose(); }
    },
  };
}
