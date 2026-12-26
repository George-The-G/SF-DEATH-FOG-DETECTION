/* Streets as drawn: asphalt with lane paint, junctions, crosswalks, kerbs, sidewalks and the skirt down to the ground.
   Built in the browser from the same graph and surface the simulation uses (world/roads.js), so wheels and pavement agree.
   One mesh of asphalt and one of sidewalks per 500 m tile, made as the player gets near. Render only. */
import { VIEW_EX } from './scale.js';
import { SIDEWALK_M } from '../world/roads.js';
import { ABOVE } from '../../city/streets.js';

const QUALITY = { low: { road: 1100, walk: 350, step: 9 }, med: { road: 2200, walk: 700, step: 6 }, high: { road: 3500, walk: 1100, step: 5 } };
const KERB = 0.11, SKIRT = 2.2, DECK = 1.3, PAD_SEG = 28, WET_EVERY = 5; // kerb height, skirt depth, bridge side depth (m), pad outline points, minutes between wetness refreshes

// @sec: shading
const VS_HEAD = `
  attribute vec4 aA; attribute vec4 aB; attribute vec2 aPad; attribute float aWet;
  varying vec4 vA; varying vec4 vB; varying vec2 vPad; varying float vWet; varying vec3 vW;`;
const FS_HEAD = `
  varying vec4 vA; varying vec4 vB; varying vec2 vPad; varying float vWet; varying vec3 vW;
  uniform float uPaint; uniform vec3 uSheen;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y); }
  float band(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }`;
/* vA = lat, s, half width, length; vB = lanes A to B, lanes B to A, class, arm codes (A + 4 * B); vPad = pad radius at each end */
const FS_PAINT = `
  float grain = vn(vW.xz * 6.) * .5 + vn(vW.xz * 1.1) * .5, patchy = vn(vW.xz * .13);
  vec3 col = vec3(.215, .225, .25) * (.86 + .2 * grain + .16 * patchy);
  float lat = vA.x, s = vA.y, hw = vA.z, len = vA.w, dA = s - vPad.x, dB = len - vPad.y - s, d = min(dA, dB);
  float wx = max(fwidth(lat), .012), wy = max(fwidth(s), .012);
  if (hw > 0. && d > 0. && uPaint > 0.) {
    float F = floor(vB.x + .5), B = floor(vB.y + .5), cls = floor(vB.z + .5), code = floor(vB.w + .5), cA = mod(code, 4.), cB = floor(code / 4.);
    float LW = min(3.3, 2. * hw / (F + B)), c = (B - F) * LW * .5, white = 0., yellow = 0., run = step(10., len - vPad.x - vPad.y);
    float ctl = dA < dB ? cA : cB, past = step(5.2, d) * run;
    if (B > 0. && cls > .5) yellow = max(band(lat - c, -.20, -.08, wx), band(lat - c, .08, .20, wx)) * past;
    float k = floor((lat - c) / LW + .5), e = lat - c - k * LW;
    float inner = step(.5, abs(k)) * step(k, F - .5) * step(-B + .5, k);
    white = inner * band(e, -.06, .06, wx) * band(mod(s, 12.), 0., 3., wy) * past;
    if (cls < .5 && hw > 4.6) white = max(white, .35 * band(abs(lat), hw - 2.25, hw - 2.15, wx) * past);          // parking edge
    float side = dA < dB ? (c - lat) : (lat - c), comes = dA < dB ? step(.5, B) : step(.5, F);                       // lanes that arrive at this end
    if (B < .5) side = 1.;
    if (ctl > .5) white = max(white, run * comes * smoothstep(0., .1, side) * band(d, 4.1, 4.5, wy) * step(abs(lat), hw - .3));
    if (ctl > 1.5) white = max(white, run * band(d, .4, 3.4, wy) * band(mod(lat + 60., 1.2), 0., .6, wx) * step(abs(lat), hw - .3));
    else if (ctl > .5 && cls > .5) white = max(white, run * max(band(d, .4, .65, wy), band(d, 3.1, 3.35, wy)) * step(abs(lat), hw - .3));
    float wear = (.62 + .38 * smoothstep(.25, .7, vn(vW.xz * 2.3))) * uPaint;
    col = mix(col, vec3(.78, .8, .82), white * wear); col = mix(col, vec3(.78, .55, .1), yellow * wear);
  }
  if (hw > 0.) col *= 1. - .22 * smoothstep(hw - .7, hw, abs(lat));                                                   // gutter
  if (hw < -1.5) col = vec3(.22, .225, .235) * (.9 + .2 * grain);                                                      // skirts and bridge sides
  else if (hw < 0.) { float j = max(band(mod(vA.y, 1.5), 0., .04, wy), band(mod(lat, 1.5), 0., .04, wx)); col = vec3(.37, .37, .375) * (.86 + .2 * grain) * (1. - .22 * j * uPaint); }
  float wet = vWet > .998 ? 0. : vWet; col *= 1. - .42 * wet;
  diffuseColor.rgb = col;`;
const FS_WET = `
  { vec3 V = normalize(vViewPosition); float fr = pow(1. - clamp(dot(normal, V), 0., 1.), 4.);
    outgoingLight += uSheen * wet * fr * (.55 + .45 * patchy) * step(-1.5, vA.z); }
  #include <opaque_fragment>`;

/// The street material: a lit three.js material with procedural asphalt, paint and a wet sheen.
/// map: { glsl, uniforms } gives the streets a second look, the wetness colours of the weather app's map (render/city.js MAP_GLSL has the idea).
function makeMaterial(THREE, uniforms, map) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, map ? map.uniforms : {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VS_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n  vA = aA; vB = aB; vPad = aPad; vWet = aWet; vW = position;');
    if (map) sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${ABOVE}`).replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.z += projectionMatrix[3].z * above(gl_Position.w, position) / max(gl_Position.w, 1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FS_HEAD).replace('#include <color_fragment>', FS_PAINT)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  if (vA.z < 0.) normal = normalize(vNormal);') // kerbs, skirts and end caps are lit alike from both sides
      .replace('#include <opaque_fragment>', map ? map.glsl.mix + FS_WET.replace('#include <opaque_fragment>', '  outgoingLight = mix(outgoingLight, mapped, uMap);\n  #include <opaque_fragment>') : FS_WET);
    if (map) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + map.glsl.head);
  };
  return m;
}

// @sec: geometry
/// Growing vertex and index lists for one mesh. wetAt remembers which street and distance colours each vertex.
function builder() {
  const pos = [], nor = [], a = [], b = [], pad = [], we = [], ws = [], idx = [];
  return {
    pos, idx, we, ws,
    vert(x, y, z, gx, gz, A, B, P, e, s) { const l = Math.hypot(1, gx, gz); pos.push(x, y, z); nor.push(-gx / l, 1 / l, -gz / l); a.push(A[0], A[1], A[2], A[3]); b.push(B[0], B[1], B[2], B[3]); pad.push(P[0], P[1]); we.push(e); ws.push(s); return we.length - 1; },
    mesh(THREE, mat) {
      const g = new THREE.BufferGeometry(), n = we.length, set = (k, v, w) => g.setAttribute(k, new THREE.BufferAttribute(v, w));
      set('position', new Float32Array(pos), 3); set('normal', new Float32Array(nor), 3); set('aA', new Float32Array(a), 4); set('aB', new Uint8Array(b), 4); set('aPad', new Float32Array(pad), 2);
      g.setAttribute('aWet', new THREE.BufferAttribute(new Uint8Array(n), 1, true));
      g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.userData = { we: Uint16Array.from(we), ws: Float32Array.from(ws), wetAt: -1e9 }; return m;
    },
  };
}

const ZERO4 = [0, 0, 0, 0], ZERO2 = [0, 0];

/// Draw the streets near a point in detail. far (city/streets.js) draws the whole city: it is told which tiles are built here, so no street is drawn twice. world must come from world/index.js createWorld (its road surface is used directly).
export function createRoads({ THREE, scene, graph: g, world, quality = 'med', map = null, far = null }) {
  const road = world.road, { pads } = road, group = new THREE.Group(); group.name = 'roads'; scene.add(group);
  let Q = QUALITY[quality] || QUALITY.med;
  const uniforms = { uPaint: { value: 1 }, uSheen: { value: new THREE.Color(0.34, 0.4, 0.52) } }, mat = makeMaterial(THREE, uniforms, map);
  const P = {}, tiles = []; let woods = null;
  const wooded = (m) => { if (woods) m.geometry.setAttribute('aWood', new THREE.BufferAttribute(woods(m.geometry.attributes.position.array), 1, true)); return m; };
  const height = (x, z, tx, tz, hint) => { const r = road.at(x, z, tx, tz, hint); return Math.abs(r.y - hint) < 1.2 && r.found ? r : null; };

  // each junction belongs to the tile of its first street
  const nodeTile = new Int32Array(g.nNodes).fill(-1);
  g.tiles.forEach(([tx, tz, first, count], t) => {
    const T = { x: (tx + 0.5) * 500, z: (tz + 0.5) * 500, i: t, first, count, nodes: [], road: null, walk: null }; tiles.push(T);
    for (let e = first; e < first + count; e++) for (const n of [g.edgeA[e], g.edgeB[e]]) if (nodeTile[n] < 0) { nodeTile[n] = t; T.nodes.push(n); }
  });
  const armCode = (n, e) => { for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) if (g.nodeEdge[k] === e) return g.nodeArm[k]; return 0; };

  /// Outline radius of a junction in one direction.
  function rim(n, c, s) { let lo = 0, hi = g.nodeR[n]; if (pads.inside(n, c * hi * 0.999, s * hi * 0.999) >= 0) return hi; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (pads.inside(n, c * m, s * m) >= 0) lo = m; else hi = m; } return lo; }

  function buildRoad(T) {
    const M = builder();
    for (let e = T.first; e < T.first + T.count; e++) {
      const p0 = g.polyOff[e], p1 = g.polyOff[e + 1], hw = g.edgeHalfW[e], a = g.edgeA[e], b = g.edgeB[e], len = g.edgeLen[e];
      const B = [g.edgeLanesF[e], g.edgeLanesB[e], g.edgeClass[e], armCode(a, e) + 4 * armCode(b, e)], R = [g.nodeR[a], g.nodeR[b]]; let prev = -1;
      for (let p = p0; p < p1; p++) {
        const q = Math.min(p, p1 - 2), L = g.ps[q + 1] - g.ps[q] || 1, tx = (g.px[q + 1] - g.px[q]) / L, tz = (g.pz[q + 1] - g.pz[q]) / L; let first = -1;
        for (const lat of [-hw, 0, hw]) {
          const x = g.px[p] + lat * road.mx[p], z = g.pz[p] + lat * road.mz[p], y = g.py[p] + lat * g.pbank[p], r = height(x, z, tx, tz, y);
          const v = M.vert(x, (r ? r.y : y) * VIEW_EX, z, r ? r.gx : 0, r ? r.gz : 0, [lat, g.ps[p], hw, len], B, R, e, g.ps[p]); if (first < 0) first = v;
        }
        if (prev >= 0) for (const k of [0, 1]) M.idx.push(prev + k, prev + k + 1, first + k, prev + k + 1, first + k + 1, first + k);
        prev = first;
      }
    }
    for (const n of T.nodes) {
      const x = g.nodeX[n], y = g.nodeY[n], z = g.nodeZ[n], gx = g.nodeGx[n], gz = g.nodeGz[n], e = g.nodeEdge[g.nodeOff[n]], s = g.edgeA[e] === n ? 0 : g.edgeLen[e];
      const c = M.vert(x, y * VIEW_EX, z, gx, gz, ZERO4, ZERO4, ZERO2, e, s);
      for (let i = 0; i < PAD_SEG; i++) { const t = i / PAD_SEG * Math.PI * 2, r = rim(n, Math.cos(t), Math.sin(t)), dx = r * Math.cos(t), dz = r * Math.sin(t); M.vert(x + dx, (y + gx * dx + gz * dz) * VIEW_EX, z + dz, gx, gz, ZERO4, ZERO4, ZERO2, e, s); }
      for (let i = 0; i < PAD_SEG; i++) M.idx.push(c, c + 1 + (i + 1) % PAD_SEG, c + 1 + i);
    }
    return M.mesh(THREE, mat);
  }

  function buildWalk(T) {
    const M = builder(), A = [0, 0, -1, 0], S = [0, 0, -2, 0], W = SIDEWALK_M;
    /// One stretch of kerb face, sidewalk and skirt between two cross-sections of [inner x z y, outer x z y].
    const strip = (c0, c1, e, s0, s1, flipSide) => {
      const v = [];
      for (const [c, s] of [[c0, s0], [c1, s1]]) {
        const up = KERB * VIEW_EX, yi = c[2] * VIEW_EX, yo = c[5] * VIEW_EX;
        A[1] = s; A[0] = 0; v.push(M.vert(c[0], yi - 0.05, c[1], 0, 0, A, ZERO4, ZERO2, e, s), M.vert(c[0], yi + up, c[1], 0, 0, A, ZERO4, ZERO2, e, s));
        A[0] = W; v.push(M.vert(c[3], yo + up, c[4], 0, 0, A, ZERO4, ZERO2, e, s));
        v.push(M.vert(c[3], yo + up, c[4], 0, 0, S, ZERO4, ZERO2, e, s), M.vert(c[3], yo - SKIRT * VIEW_EX, c[4], 0, 0, S, ZERO4, ZERO2, e, s));
      }
      for (const [i, j] of [[0, 1], [1, 2], [3, 4]]) if (!flipSide) M.idx.push(v[i], v[j], v[i + 5], v[i + 5], v[j], v[j + 5]); else M.idx.push(v[i], v[i + 5], v[j], v[j], v[i + 5], v[j + 5]);
    };
    /// Close the open end of a sidewalk.
    const cap = (c, e, s) => {
      const up = KERB * VIEW_EX, yi = c[2] * VIEW_EX, yo = c[5] * VIEW_EX, q = (x, y, z) => M.vert(x, y, z, 0, 0, S, ZERO4, ZERO2, e, s);
      const a = q(c[0], yi - SKIRT * VIEW_EX, c[1]), b = q(c[0], yi + up, c[1]), d = q(c[3], yo + up, c[4]), f = q(c[3], yo - SKIRT * VIEW_EX, c[4]); M.idx.push(a, b, d, a, d, f);
    };
    const free = (x, z, y) => { const r = road.at(x, z, 0, 0, y); return !(r.onRoad && Math.abs(r.y - y) < 1.6); };
    /// Where a sidewalk is squeezed out between two streets, run it down to a point along its own kerb instead of ending in a block. dir: +1 ahead along the edge, -1 back.
    const nose = (c, e, s, side, dir) => {
      const hw = g.edgeHalfW[e];
      for (const L of [5, 3.5, 2, 1]) {
        const st = s + dir * L; if (st < 0 || st > g.edgeLen[e]) continue;
        road.along(e, st, side * (hw + 0.4), P); if (!free(P.x, P.z, P.y)) continue;
        road.along(e, st, side * hw, P);
        const up = KERB * VIEW_EX, yi = c[2] * VIEW_EX, yo = c[5] * VIEW_EX, y = P.y * VIEW_EX, x = P.x, z = P.z, v = (B, lat, x, y, z, s) => { B[0] = lat; B[1] = s; return M.vert(x, y, z, 0, 0, B, ZERO4, ZERO2, e, s); };
        const top = [v(A, 0, c[0], yi + up, c[1], s), v(A, W, c[3], yo + up, c[4], s), v(A, 0, x, y, z, st)];
        const kerb = [v(A, 0, c[0], yi - 0.05, c[1], s), v(A, 0, c[0], yi + up, c[1], s), v(A, 0, x, y, z, st)];
        S[0] = 0; S[1] = 0; const q = (x, y, z) => M.vert(x, y, z, 0, 0, S, ZERO4, ZERO2, e, s);
        const a = q(c[3], yo + up, c[4]), b = q(c[3], yo - SKIRT * VIEW_EX, c[4]), d = q(x, y, z), f = q(x, y - SKIRT * VIEW_EX, z);
        M.idx.push(...top, ...kerb, a, b, d, d, b, f); return;
      }
      cap(c, e, s);
    };
    for (let e = T.first; e < T.first + T.count; e++) {
      const hw = g.edgeHalfW[e], len = g.edgeLen[e], bridge = g.edgeFlags[e] & 1, n = Math.max(1, Math.ceil(len / Q.step));
      if (g.edgeFlags[e] & 2) continue;
      for (const side of [-1, 1]) {
        let last = null, ls = 0, on = false;
        for (let i = 0; i <= n; i++) {
          const s = len * i / n, w = bridge ? 0.8 : W;
          road.along(e, s, side * hw, P); const c = [P.x, P.z, P.y, 0, 0, 0]; road.along(e, s, side * (hw + w), P); c[3] = P.x; c[4] = P.z; c[5] = P.y;
          if (!bridge) { const r = height(c[3], c[4], P.tx, P.tz, P.y); if (r) c[5] = r.y; }
          if (last) {
            const mx = (last[0] + c[0]) / 2, mz = (last[1] + c[1]) / 2, ox = (last[3] + c[3]) / 2, oz = (last[4] + c[4]) / 2, my = (last[2] + c[2]) / 2;
            if (free(mx + (ox - mx) * 0.12, mz + (oz - mz) * 0.12, my) && free(mx + (ox - mx) * 0.85, mz + (oz - mz) * 0.85, my)) { if (!on) { if (i > 1) nose(last, e, ls, side, -1); else cap(last, e, ls); } strip(last, c, e, ls, s, side < 0); on = true; } else { if (on) nose(last, e, ls, side, 1); on = false; }
          }
          last = c; ls = s;
        }
        if (on) cap(last, e, ls);
      }
    }
    for (const n of T.nodes) { // corners: a ring round the open sides of each junction
      const x = g.nodeX[n], z = g.nodeZ[n], y = g.nodeY[n], gx = g.nodeGx[n], gz = g.nodeGz[n], e = g.nodeEdge[g.nodeOff[n]], K = 40; let last = null, on = false;
      if (g.edgeFlags[e] & 3) continue;
      for (let i = 0; i <= K; i++) {
        const t = i / K * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), r = g.nodeR[n], q = pads.open(n, c * r * 0.98, s * r * 0.98) ? [x + c * r, z + s * r, y + (gx * c + gz * s) * r, x + c * (r + W), z + s * (r + W), y + (gx * c + gz * s) * (r + W)] : null;
        let made = false;
        if (q && last) { const f = 0.12, mx = (last[0] + q[0]) / 2, mz = (last[1] + q[1]) / 2, ox = (last[3] + q[3]) / 2, oz = (last[4] + q[4]) / 2; if (free(mx + (ox - mx) * f, mz + (oz - mz) * f, q[2]) && free(mx + (ox - mx) * 0.85, mz + (oz - mz) * 0.85, q[2])) { if (!on) cap(last, e, t * r); strip(last, q, e, t * r, t * r + r * 6.283 / K, true); made = true; } }
        if (on && !made) cap(last, e, t * r);
        on = made;
        last = q;
      }
    }
    return M.mesh(THREE, mat);
  }

  // @sec: wetness and tiles
  function wetten(m, minute) {
    const u = m.userData, file = world.wet ? world.wet.data.buffer : null; if (file === u.file && Math.abs(minute - u.wetAt) < WET_EVERY) return false;
    u.wetAt = minute; u.file = file; const w = m.geometry.attributes.aWet; for (let i = 0; i < u.we.length; i++) w.array[i] = Math.min(255, world.wetAt(u.we[i], u.ws[i], minute, 101) * 2.54); // 255: no data w.needsUpdate = true; return true;
  }
  let started = false;
  const drop = (T, k) => { const m = T[k]; if (m) { group.remove(m); m.geometry.dispose(); T[k] = null; } };
  const lastAt = { x: 1e9, z: 1e9 };
  /// patient: never build more than one piece in a call, however far the focus has jumped.
  function update(focus, minute = world.minute || 0, patient = false) {
    if (patient) started = true; else if (Math.abs(focus.x - lastAt.x) + Math.abs(focus.z - lastAt.z) > 250) started = false; // first view, or a jump to another place: build it all at once
    lastAt.x = focus.x; lastAt.z = focus.z;
    let budget = started ? 1 : 1e9, wets = started ? 2 : 1e9;
    const near = tiles.map((T) => [Math.hypot(Math.max(0, Math.abs(focus.x - T.x) - 250), Math.max(0, Math.abs(focus.z - T.z) - 250)), T]).sort((a, b) => a[0] - b[0]);
    const alone = !!far && (far.mode > 0 || !world.wet) && map.uniforms.uMap.value > 0.5; // sunshine and road temperature are colours only the far streets have, and they know the wetness first
    for (const [d, T] of near) {
      const want = d < Q.road, walk = d < Q.walk;
      if (want && !T.road && budget > 0) { T.road = wooded(buildRoad(T)); group.add(T.road); budget--; }
      if (walk && !T.walk && budget > 0) { T.walk = buildWalk(T); group.add(T.walk); budget--; }
      if (d > Q.road * 1.3 + 300) drop(T, 'road'); if (d > Q.walk * 1.4 + 300) drop(T, 'walk');
      if (T.road) T.road.visible = want && !alone; if (T.walk) T.walk.visible = walk && !alone;
      if (far) far.setTile(T.i, !!T.road && T.road.visible);
      for (const m of [T.road, T.walk]) if (m && m.visible && wets > 0 && wetten(m, minute)) wets--;
    }
    started = true;
  }
  /// Are all the streets within r metres of a point built?
  const covers = (x, z, r) => tiles.every((T) => T.road || Math.hypot(Math.max(0, Math.abs(x - T.x) - 250), Math.max(0, Math.abs(z - T.z) - 250)) >= r);
  return {
    covers, group, material: mat, uniforms, update, wholeCity: !!far,
    /// woods: a woodMap() of city/streets.js. There the streets show through the crowns from a height, as the far ones do.
    setWoods(m) { woods = m; for (const T of tiles) if (T.road) wooded(T.road); },
    setVisible(v) { if (group.visible === v) return; group.visible = v; if (far && !v) for (const T of tiles) far.setTile(T.i, false); },
    setQuality(q) { Q = QUALITY[q] || Q; uniforms.uPaint.value = 1; for (const T of tiles) drop(T, 'walk'); started = false; },
    stats() { let draws = 0, tris = 0; for (const T of tiles) for (const m of [T.road, T.walk]) if (m && m.visible) { draws++; tris += m.geometry.index.count / 3; } return { draws, tris }; },
    dispose() { for (const T of tiles) { if (far) far.setTile(T.i, false); drop(T, 'road'); drop(T, 'walk'); } scene.remove(group); mat.dispose(); },
  };
}
