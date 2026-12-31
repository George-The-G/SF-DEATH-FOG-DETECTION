/* Streets as drawn: asphalt with lane paint, junctions, crosswalks, kerbs, sidewalks and the skirt down to the ground.
   Built in the browser from the same graph and surface the simulation uses (world/roads.js), so wheels and pavement agree.
   One mesh of asphalt and one of sidewalks per 500 m tile, made as the player gets near. Render only. */
import { sample } from './sample.js';
import { ENTITY_SCALE, VIEW_EX } from './scale.js';
import { SIDEWALK_M, KERB_M } from '../world/roads.js';
import { buildRails, buildStairs } from './stairs.js';
import { buildHump } from './humps.js';
import { layTracks } from './rails.js';
import { APRON, FLARE, PARAPET, WALL_W, isFree, rise as riseOf, walkWidth } from '../world/walks.js';
import { createBarriers, nearBarrier } from './barriers.js';
import { ROOT } from '../world/build.js';
import { createBrush, makeRoom, readBrush } from './brush.js';
import { createStreetWeather, weatherGLSL } from './streetweather.js';

const QUALITY = { low: { road: 1100, walk: 350, step: 9 }, med: { road: 2200, walk: 700, step: 6 }, high: { road: 3500, walk: 1100, step: 5 } };
const AHEAD = 150, SLICE = 2, HURRY = 6, HURRY_AT = 75; // a tile is begun AHEAD metres before it is shown; ms of a picture its building may take, and in the last HURRY_AT metres. What is still missing when it should be seen is finished at once, one a picture
const KERB = KERB_M, SKIRT = 2.2, DECK = 1.3, PAD_SEG = 28; // kerb height, skirt depth, bridge side depth (m), pad outline points

// @sec: shading
const VS_HEAD = `
  attribute vec4 aA; attribute vec4 aB; attribute vec2 aPad; attribute vec4 aSpot; uniform float uNear;
  varying vec4 vA; varying vec4 vB; varying vec2 vPad; varying vec2 vWet; varying vec3 vW;${weatherGLSL}`;
const FS_HEAD = `
  varying vec4 vA; varying vec4 vB; varying vec2 vPad; varying vec2 vWet; varying vec3 vW;
  uniform float uPaint, uRural, uForest; uniform vec3 uSheen;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y); }
  float vw(vec2 p){ vec2 i = floor(p), f = fract(p), a = mod(i, 256.), b = mod(i + 1., 256.); f = f * f * (3. - 2. * f); return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y); } // vn for fine detail: far from the map's middle its numbers get too big for the hash, which then draws stripes
  vec2 jog(vec2 i){ return .15 + .7 * vec2(h21(i), h21(i + 57.3)); }
  float cracks(vec2 p){ // 0 on the lines between the pieces of broken pavement: how much nearer one piece's middle is than the next one's
    vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
    for (int k = 0; k < 9; k++) { vec2 o = vec2(mod(float(k), 3.) - 1., floor(float(k) / 3.) - 1.); float l = length(o + jog(i + o) - f); if (l < a) { b = a; a = l; } else if (l < b) b = l; }
    return b - a; }
  float band(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }`;
/* vA = lat, s, half width, length; vB = lanes A to B, lanes B to A, class + 4 * center line (0 as its class has, 1 none, 2 dashed, 3 double) + 16 * edge lines (0 as always, 1 none, 2 painted), arm codes (A + 4 * B) + 16 * surface (0 good, 1 bad pavement, 2 dirt: world/pave.js); vPad = pad radius at each end */
const FS_PAINT = `
  float hw0 = vA.z, px = max(fwidth(vW.x), fwidth(vW.z)), g1 = 1. - smoothstep(.05, .12, px), g2 = 1. - smoothstep(.25, .7, px), g3 = 1. - smoothstep(.12, .35, px); // detail smaller than a pixel would sparkle: it fades to its mean, and is not worked out
  float grain = (g1 > 0. ? mix(.5, vn(vW.xz * 6.), g1) : .5) * .5 + (g2 > 0. ? mix(.5, vn(vW.xz * 1.1), g2) : .5) * .5, patchy = vn(vW.xz * .13);
  vec3 col = vec3(.215, .225, .25) * (.86 + .2 * grain + .16 * patchy);
  float kind = hw0 > -.5 ? floor(floor(vB.w + .5) / 16.) : 0.;
  float lat = vA.x, s = vA.y, hw = vA.z, len = vA.w, dA = s - vPad.x, dB = len - vPad.y - s, d = min(dA, dB);
  float wx = max(fwidth(lat), .012), wy = max(fwidth(s), .012);
  if (kind > 1.5) { // dirt: two firm, pale tracks where the wheels go, loose stones between and beside them, dark damp spots, and ripples across the road
    float track = band(abs(lat + .35 * (vn(vec2(s * .06, 3.)) - .5)), .5, 1.3, .3) * (.65 + .35 * vn(vec2(s * .21, lat))), stone = g1 > 0. ? mix(.5, smoothstep(.6, .8, vw(vW.xz * 13.)), g1) : .5, wash = g3 > 0. ? sin((s + .5 * vn(vW.xz * .7)) * 7.5) * g3 * smoothstep(.3, .7, vn(vW.xz * .09 + 7.)) : 0.;
    float damp = smoothstep(.5, .85, vn(vW.xz * vec2(.33, .33) + 40.)) * (1. - track), side = smoothstep(hw - 1.1, hw, abs(lat) + .9 * (vn(vW.xz * .8) - .5));
    col = mix(vec3(.37, .262, .155), vec3(.225, .162, .105), uForest) * (.7 + .34 * grain + .26 * patchy);
    col = mix(col, col * 1.38 + .015, track); col *= (1. + .28 * (stone - .5) * (1. - .7 * track) + .13 * wash) * (1. - .34 * damp); if (hw > 0.) col = mix(col, vec3(.3, .25, .15) * (.7 + .5 * grain), .6 * side);
  } else if (kind > .5) { // bad pavement: gray with age, cracked like a dry lake bed, mended with darker squares, broken through to the dirt in places
    float at = smoothstep(.34, .58, vn(vW.xz * .23 + 3.)), net = g3 > 0. && at > 0. ? cracks(vW.xz * 3.1 + 1.6 * vec2(vn(vW.xz * .8), vn(vW.xz * .8 + 31.)) + .3 * vn(vW.xz * 4.)) : 1., far = g2 > 0. ? cracks(vW.xz * .3 + .35 * vn(vW.xz * .9)) : 1.;
    float crack = max(g3 * at * (1. - smoothstep(.02, .05 + .09 * vn(vW.xz * 1.3 + 9.) + px * 2.5, net)), g2 * (1. - smoothstep(.004, .012 + px * .3, far)));
    vec2 sq = vec2(floor(lat / 1.7 + 40.), floor(s / 3.1)), mend = vec2(fract(lat / 1.7 + 40.), fract(s / 3.1)); float patched = step(.82, h21(sq)) * band(mend.x, .06, .94, .02) * band(mend.y, .05, .8, .02) * g2 * step(.01, hw);
    float hole = smoothstep(.76, .8, vn(vW.xz * .62 + 21.) + .16 * (grain - .5));
    col = mix(col * 1.1 + .02, col * .66, patched); col *= 1. - .6 * crack * (1. - patched) - .14 * at * (1. - patched); col = mix(col, vec3(.27, .2, .13) * (.6 + .5 * grain), hole);
  }
  if (hw > 0. && d > 0. && uPaint > 0. && kind < 1.5) {
    float F = floor(vB.x + .5), B = floor(vB.y + .5), mark = floor(vB.z + .5), cls = mod(mark, 4.), mid = mod(floor(mark / 4.), 4.), rims = floor(mark / 16.), code = mod(floor(vB.w + .5), 16.), cA = mod(code, 4.), cB = floor(code / 4.);
    float LW = min(3.3, 2. * hw / (F + B)), c = (B - F) * LW * .5, white = 0., yellow = 0., run = step(10., len - vPad.x - vPad.y);
    float ctl = dA < dB ? cA : cB, past = step(5.2, d) * run;
    if (B > 0. && (mid > 2.5 || (mid < .5 && cls > .5))) yellow = max(band(lat - c, -.20, -.08, wx), band(lat - c, .08, .20, wx)) * past;
    else if (B > 0. && mid > 1.5) yellow = band(lat - c, -.06, .06, wx) * mix(.25, band(mod(s, 12.), 0., 3., wy), 1. - smoothstep(1.5, 4., wy)) * past; // passing allowed
    float k = floor((lat - c) / LW + .5), e = lat - c - k * LW;
    float inner = step(.5, abs(k)) * step(k, F - .5) * step(-B + .5, k);
    white = inner * band(e, -.06, .06, wx) * mix(.25, band(mod(s, 12.), 0., 3., wy), 1. - smoothstep(1.5, 4., wy)) * past;
    if (cls < .5 && hw > 4.6) white = max(white, .35 * band(abs(lat), hw - 2.25, hw - 2.15, wx) * past);          // parking edge
    if (uRural > .5 && hw > 2.2 && (rims < .5 || rims > 1.5)) {                                                      // mountain road fog lines; on a one-way road the left one is yellow
      float rim = .85 * band(abs(lat), hw - .26, hw - .12, wx) * past; if (B < .5 && lat < 0.) yellow = max(yellow, rim); else white = max(white, rim);
    }
    float side = dA < dB ? (c - lat) : (lat - c), comes = dA < dB ? step(.5, B) : step(.5, F);                       // lanes that arrive at this end
    if (B < .5) side = 1.;
    if (ctl > .5 && (uRural < .5 || (abs(hw - 9.) < .001 && abs(vA.w - 100.) < .001))) white = max(white, run * comes * smoothstep(0., .1, side) * band(d, 4.1, 4.5, wy) * step(abs(lat), hw - .3));
    if (ctl > 1.5 && uRural < .5) white = max(white, run * band(d, .4, 3.4, wy) * mix(.5, band(mod(lat + 60., 1.2), 0., .6, wx), 1. - smoothstep(.15, .45, wx)) * step(abs(lat), hw - .3));
    else if (ctl > .5 && cls > .5 && uRural < .5) white = max(white, run * max(band(d, .4, .65, wy), band(d, 3.1, 3.35, wy)) * step(abs(lat), hw - .3));
    float wear = (.62 + .38 * (g3 > 0. ? mix(.5, smoothstep(.25, .7, vn(vW.xz * 2.3)), g3) : .5)) * uPaint * (1. - .45 * kind);
    col = mix(col, vec3(.78, .8, .82), white * wear); col = mix(col, vec3(.78, .55, .1), yellow * wear);
  }
  if (hw > 0. && kind < 1.5) col *= 1. - .22 * smoothstep(hw - .7, hw, abs(lat)) * smoothstep(0., 1.5, d);                          // gutter, not across a junction
  if (hw < -4.5) {                                                                                                      // Muni rails (render/rails.js): lat 0 to 1 across, from the outer edge of the rail to the inner edge of its groove, or across the steel with the cable's slot
    float w = max(fwidth(lat), .001), dark = vA.w > .5 ? clamp((min(lat + w * .5, .64) - max(lat - w * .5, .36)) / w, 0., 1.) : clamp((lat + w * .5 - .6) / w, 0., 1.);
    col = mix(mix(vec3(.37, .365, .36) * (.9 + .2 * grain), vec3(.045), dark), col * .8, .75 * smoothstep(.05, .5, px)); // far away they sink into the street, or they would sparkle
  }
  else if (hw < -3.5) col = vec3(.21, .155, .105) * (.82 + .34 * grain);                                                     // creosote timber guardrail posts
  else if (hw < -2.5) {
    float rib = sin(vA.x * 9.4248);                                                                                      // corrugated W-beam horizontal groove across beam height (-1..1)
    float shade = .84 + .24 * rib + .16 * grain;
    col = vec3(.43, .46, .49) * shade;                                                                                   // weathered galvanized Caltrans W-beam steel
  }
  else if (hw < -1.5) col = vA.w < -.5 ? mix(vec3(.26, .21, .16), vec3(.14, .10, .068), uForest) * (.85 + .25 * grain) : vec3(.22, .225, .235) * (.9 + .2 * grain); // embankments / skirts
  else if (hw < 0.) {
    if (vA.w < -.5) { col = mix(vec3(.31, .25, .185), vec3(.17, .12, .082), uForest) * (.80 + .28 * grain + .16 * patchy); }                               // rural dirt vs damp redwood needle shoulder
    else { float j = max(band(mod(vA.y, 1.5), 0., .04, wy) * (1. - smoothstep(.08, .3, wy)), band(mod(lat, 1.5), 0., .04, wx) * (1. - smoothstep(.08, .3, wx))); col = vec3(.37, .37, .375) * (.86 + .2 * grain) * (1. - .22 * j * uPaint) * (1. - .1 * vA.w); }
  }
  float wet = vWet.y < .5 ? 0. : vWet.x * .01; col *= 1. - .42 * wet;
  diffuseColor.rgb = col;`;
const FS_WET = `
  { vec3 V = normalize(vViewPosition); float fr = pow(1. - clamp(dot(normal, V), 0., 1.), 4.);
    outgoingLight += uSheen * wet * fr * (.55 + .45 * patchy) * step(-1.5, vA.z); }
  #include <opaque_fragment>`;

/// The street material: a lit three.js material with procedural asphalt, paint and a wet sheen.
/// map: { glsl, uniforms } gives the streets a second look, the wetness colours of the weather app's map (render/city.js MAP_GLSL has the idea).
function makeMaterial(THREE, uniforms, map, humps = false) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.customProgramCacheKey = () => `roads${map ? 1 : 0}${humps ? 1 : 0}`; // the text of the function below is the same for all of them
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, map ? map.uniforms : {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VS_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n  vA = aA; vB = aB; vPad = aPad; vWet = street(aSpot.xyz, false); vW = position;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.z += projectionMatrix[3].z * aSpot.w * (.008 + .0003 * gl_Position.w) / max(gl_Position.w, uNear);'); // where streets lie over each other, the same one always wins
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FS_HEAD).replace('#include <color_fragment>', FS_PAINT)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  if (vA.z < 0.' + (humps ? ' || cameraPosition.y > vW.y' : '') + ') normal = normalize(vNormal);') // kerbs, skirts and end caps are lit alike from both sides, and where a city has speed humps so is their far side, which peeks over the top
      .replace('#include <opaque_fragment>', map ? map.glsl.mix + FS_WET.replace('#include <opaque_fragment>', '  outgoingLight = mix(outgoingLight, mapped, uMap);\n  #include <opaque_fragment>') : FS_WET);
    if (map) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + map.glsl.head);
  };
  return m;
}

// @sec: geometry
/// Growing vertex and index lists for one mesh. at: where a vertex looks its weather up (streetweather.js), rank: which street wins where two lie over each other.
function builder(at) {
  const pos = [], nor = [], a = [], b = [], pad = [], spot = [], idx = [];
  return {
    pos, idx,
    vert(x, y, z, gx, gz, A, B, P, e, s, c = at(e, s), rank = e & 3) { const l = Math.hypot(1, gx, gz); pos.push(x, y, z); nor.push(-gx / l, 1 / l, -gz / l); a.push(A[0], A[1], A[2], A[3]); b.push(B[0], B[1], B[2], B[3]); pad.push(P[0], P[1]); spot.push(c[0], c[1], c[2], rank); return spot.length / 4 - 1; },
    *mesh(THREE, mat) { // stops between its lists, as the builders do between streets
      const g = new THREE.BufferGeometry(), n = spot.length / 4, set = (k, v, w) => g.setAttribute(k, new THREE.BufferAttribute(v, w));
      set('position', new Float32Array(pos), 3); yield; set('normal', new Float32Array(nor), 3); yield; set('aA', new Float32Array(a), 4); yield; set('aB', new Uint8Array(b), 4); set('aPad', new Float32Array(pad), 2); yield;
      set('aSpot', new Float32Array(spot), 4); yield;
      g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); yield; g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; return m;
    },
  };
}

const ZERO4 = [0, 0, 0, 0], ZERO2 = [0, 0];

/// Draw the streets near a point in detail. far (city/streets.js) draws the whole city: it is told which tiles are built here, so no street is drawn twice. world must come from world/index.js createWorld (its road surface is used directly).
export function createRoads({ THREE, scene, graph: g, world, quality = 'med', map = null, far = null, dressing = {} }) {
  const road = world.road, { pads } = road, group = new THREE.Group(); group.name = 'roads'; scene.add(group);
  const rural = dressing.sidewalks === false, wantRails = !!dressing.guardrails;
  const bStyle = world && world.biome && world.biome.under ? world.biome.under.style : '';
  const forestAmt = bStyle === 'redwood_forest' ? 1.0 : bStyle === 'coastal_moist' ? 0.5 : 0.0;
  let Q = QUALITY[quality] || QUALITY.med;
  const uniforms = { uNear: { value: world.rails ? 6 : 1 } /* m: nearer than this the shift between streets that lie over each other does not grow; with 1 a large triangle that begins at the camera is pulled over the rails that lie on it */, uPaint: { value: 1 }, uRural: { value: rural ? 1 : 0 }, uForest: { value: forestAmt }, uSheen: { value: new THREE.Color(0.34, 0.4, 0.52) } }, weather = far ? far.weather : createStreetWeather({ THREE, graph: g }), mat = makeMaterial(THREE, { ...uniforms, ...weather.uniforms }, map, !!world.humps); let file = null;
  const P = {}, tiles = []; if (map) group.add(sample(THREE, mat, { position: 3, normal: 3, aA: 4, aB: [4, '', Uint8Array], aPad: 2, aSpot: 4 }, { index: true })); // for its shaders, before anyone comes near
  const height = (x, z, tx, tz, hint) => { const r = road.at(x, z, tx, tz, hint); return Math.abs(r.y - hint) < 1.2 && r.found ? r : null; };

  // each junction belongs to the tile of its first street
  const nodeTile = new Int32Array(g.nNodes).fill(-1);
  g.tiles.forEach(([tx, tz, first, count], t) => {
    const T = { x: (tx + 0.5) * 500, z: (tz + 0.5) * 500, w: 250, d: 250, i: t, first, count, nodes: [], road: null, walk: null, making: {} }; tiles.push(T);
    for (let e = first; e < first + count; e++) for (const n of [g.edgeA[e], g.edgeB[e]]) if (nodeTile[n] < 0) { nodeTile[n] = t; T.nodes.push(n); }
    if (far) return; // on a level one street can be kilometres long and leave its square: the tile is then as large as its streets, or the road would go out under the skater
    let x0 = tx * 500, x1 = x0 + 500, z0 = tz * 500, z1 = z0 + 500; for (let p = g.polyOff[first]; p < g.polyOff[first + count]; p++) { x0 = Math.min(x0, g.px[p]); x1 = Math.max(x1, g.px[p]); z0 = Math.min(z0, g.pz[p]); z1 = Math.max(z1, g.pz[p]); }
    T.x = (x0 + x1) / 2; T.z = (z0 + z1) / 2; T.w = (x1 - x0) / 2; T.d = (z1 - z0) / 2;
  });
  const walls = world.barriers && world.barriers.length ? createBarriers({ THREE, list: world.barriers, at: world.foot || (world.terrain && world.terrain.at) }) : null, walled = walls ? nearBarrier(world.barriers) : null; if (walls) group.add(walls.mesh);
  let brush = null, bushes = null, gone = false; if (world.brush) readBrush(world.brush).then((data) => { if (gone) return; bushes = data; });
  const widthAt = walkWidth(g, road), free = isFree(road), walks = world.walks || null; // how wide a sidewalk is, and where driveways cut it: as it is ridden (world/walks.js)
  const armCode = (n, e) => { for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) if (g.nodeEdge[k] === e) return g.nodeArm[k]; return 0; };

  const away = (T, x, z) => Math.hypot(Math.max(0, Math.abs(x - T.x) - T.w), Math.max(0, Math.abs(z - T.z) - T.d)); // m from a place to a tile

  /// Outline radius of a junction in one direction.
  function rim(n, c, s) { let lo = 0, hi = g.nodeR[n]; if (pads.inside(n, c * hi * 0.999, s * hi * 0.999) >= 0) return hi; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (pads.inside(n, c * m, s * m) >= 0) lo = m; else hi = m; } return lo; }

  /* Both builders stop after every street and junction (yield), so that a tile can be made over many pictures: at once it takes 50 to 100 ms, which is seen as a jerk. */
  function* buildRoad(T) {
    const M = builder(weather.at);
    for (let e = T.first; e < T.first + T.count; e++) {
      yield; const p0 = g.polyOff[e], p1 = g.polyOff[e + 1], hw = g.edgeHalfW[e], a = g.edgeA[e], b = g.edgeB[e], len = g.edgeLen[e];
      const B = [g.edgeLanesF[e], g.edgeLanesB[e], g.edgeClass[e], armCode(a, e) + 4 * armCode(b, e)], R = [g.nodeR[a], g.nodeR[b]]; let prev = -1, last = 0, was = 0;
      const lines = world.paint && world.paint[e], marks = (s) => { if (!lines) return 0; let l = lines[0]; for (const m of lines) if (m[0] <= s) l = m; return 4 * (l[2] + 1) + 16 * (l[3] + 1); }, laid = (s) => (world.pave ? 16 * world.pave.kindAt(e, s) : 0); // what the laser saw painted here (tools/tracks/paint.py)
      last = marks(0); was = laid(0);
      for (let p = p0; p < p1; p++) {
        const q = Math.min(p, p1 - 2), L = g.ps[q + 1] - g.ps[q] || 1, tx = (g.px[q + 1] - g.px[q]) / L, tz = (g.pz[q + 1] - g.pz[q]) / L; const mid = (g.ps[Math.min(p + 1, p1 - 1)] + g.ps[p]) / 2, mark = marks(mid), kind = laid(mid), row = (m, k) => { let first = -1; const C = [B[0], B[1], B[2] + m, B[3] + k];
        for (const lat of [-hw, 0, hw]) {
          const x = g.px[p] + lat * road.mx[p], z = g.pz[p] + lat * road.mz[p], y = g.py[p] + lat * g.pbank[p], r = height(x, z, tx, tz, y);
          const v = M.vert(x, (r ? r.y : y) * VIEW_EX, z, r ? r.gx : 0, r ? r.gz : 0, [lat, g.ps[p], hw, len], C, R, e, g.ps[p]); if (first < 0) first = v;
        } return first; };
        const first = row(last, was);
        if (prev >= 0) for (const k of [0, 1]) M.idx.push(prev + k, prev + k + 1, first + k, prev + k + 1, first + k + 1, first + k);
        prev = mark === last && kind === was ? first : row(last = mark, was = kind); // where the paint or the surface changes, the next stretch has corners of its own
      }
    }
    yield; for (let e = T.first; e < T.first + T.count; e++) for (const end of [0, 1]) { if (!end) yield; // a street wider than its junction ends round, as the surface has it
      const n = end ? g.edgeB[e] : g.edgeA[e], hw = g.edgeHalfW[e], s = end ? g.edgeLen[e] : 0, o = end ? g.polyOff[e + 1] - 1 : g.polyOff[e], i = end ? o - 1 : o, dx = g.px[i + 1] - g.px[i], dz = g.pz[i + 1] - g.pz[i], l = (Math.hypot(dx, dz) || 1) * (end ? 1 : -1), ux = dx / l, uz = dz / l;
      const F = []; let out = false; for (let k = 0; k <= 12; k++) { const t = (k / 12 - 0.5) * Math.PI, c = Math.cos(t) * ux - Math.sin(t) * uz, w = Math.cos(t) * uz + Math.sin(t) * ux; F.push([c * hw, w * hw]); if (rim(n, c, w) < hw - 0.1) out = true; }
      if (!out) continue; const bare = [0, 0, 0, world.pave ? 16 * world.pave.kindAt(e, end ? s - 0.01 : s) : 0];
      const gx = g.nodeGx[n], gz = g.nodeGz[n], put = (a, b) => { const r = height(g.px[o] + a, g.pz[o] + b, 0, 0, g.py[o] + gx * a + gz * b); return M.vert(g.px[o] + a, (r ? r.y : g.py[o] + gx * a + gz * b) * VIEW_EX, g.pz[o] + b, r ? r.gx : gx, r ? r.gz : gz, ZERO4, bare, ZERO2, e, s); };
      const c = put(0, 0), v = F.map((f) => put(...f)); for (let k = 0; k < 12; k++) M.idx.push(c, v[k + 1], v[k]);
    }
    for (const n of T.nodes) {
      yield; const x = g.nodeX[n], y = g.nodeY[n], z = g.nodeZ[n], gx = g.nodeGx[n], gz = g.nodeGz[n], e = g.nodeEdge[g.nodeOff[n]], s = g.edgeA[e] === n ? 0 : g.edgeLen[e], spot = (dx, dz) => weather.atNode(n, dx, dz);
      /* the junction itself: each slice shows the surface that is ridden there, that of the nearest street */
      const under = {}, kindOf = (i) => { if (!world.pave) return 0; const t = (i + 0.5) / PAD_SEG * Math.PI * 2, r = rim(n, Math.cos(t), Math.sin(t)) * 0.6; return world.surface(x + r * Math.cos(t), z + r * Math.sin(t), 0, 0, under, y).pave; }, kinds = Array.from({ length: PAD_SEG }, (_, i) => kindOf(i));
      for (const kind of new Set(kinds)) { const bare = [0, 0, 0, 16 * kind];
      const c = M.vert(x, y * VIEW_EX, z, gx, gz, ZERO4, bare, ZERO2, e, s, spot(0, 0), 4);
      for (let i = 0; i < PAD_SEG; i++) { const t = i / PAD_SEG * Math.PI * 2, r = rim(n, Math.cos(t), Math.sin(t)), dx = r * Math.cos(t), dz = r * Math.sin(t); M.vert(x + dx, (y + gx * dx + gz * dz) * VIEW_EX, z + dz, gx, gz, ZERO4, bare, ZERO2, e, s, spot(dx, dz), 4); }
      for (let i = 0; i < PAD_SEG; i++) if (kinds[i] === kind) M.idx.push(c, c + 1 + (i + 1) % PAD_SEG, c + 1 + i); }
    }
    if (world.rails) yield* layTracks(M, world.rails.of(T.first, T.count), world, T.first, T.count, T.nodes);
    return yield* M.mesh(THREE, mat);
  }

  let climbs = null; /// The stairways a tile draws: those whose middle is in it or, where that square has no street and so no tile, nearest to it.
  const stairsOf = (T) => {
    if (!climbs) { climbs = new Map(); world.stairs.middles.forEach(([x, z], k) => { let best = null, D = 1e9; for (const t of tiles) { const d = away(t, x, z); if (d < D) { D = d; best = t; } } if (best) climbs.set(best, [...(climbs.get(best) || []), k]); }); }
    return (climbs.get(T) || []).flatMap(world.stairs.lay);
  };

  function* buildWalk(T) {
    const M = builder(weather.at), A = [0, 0, -1, 0], S = [0, 0, -2, 0], RAIL = [0, 0, -3, 0], POST = [0, 0, -4, 0], SHOULDER = Math.min(1.85, road.side); // no wider than the ground beside it leaves free
    let W, kerbH, dropOut, dirt = null; /// From here on a sidewalk with its kerb is laid or, where there is none, a dirt shoulder as on a mountain road.
    const lay = (bare) => { if (bare === dirt) return; dirt = bare; W = bare ? SHOULDER : SIDEWALK_M; kerbH = bare ? -0.02 : KERB; dropOut = bare ? -0.20 : 0; A[3] = S[3] = bare ? -1 : 0; };
    const bareAt = (e, side) => (walks ? !walks.fullAt(e, side) : rural), fullAt = (e, side) => (bareAt(e, side) ? SHOULDER : walks ? walks.fullAt(e, side) : SIDEWALK_M); lay(rural);
    const gndAt = (x, z) => (world.terrain && world.terrain.at ? world.terrain.at(x, z) : NaN), footAt = world.foot || gndAt; // the ground itself; the lowest that is drawn there, near or far
    /// How deep the skirt goes at a place (m). In a level down to the ground, however far that is: in a hairpin the lower road takes the ground away from under the upper one, whose underside would show.
    let deck = false; const hem = (x, z, y) => { const gap = !deck ? y - footAt(x, z) + 0.4 : 0; return gap > SKIRT ? Math.min(gap, 18) : SKIRT; };
    /// Emit a solid 3D timber guardrail post (4-sided box + top cap) rooted into the shoulder behind the W-beam.
    const emitPost = (x, yBase, z, tx, tz, ox, oz, e, s) => {
      const r = 0.075, low = (footAt(x, z) - ROOT) * VIEW_EX, y0 = low < yBase - 0.42 ? low : yBase - 0.42, y1 = yBase + 0.84;
      const dx = tx * r, dz = tz * r, rx = ox * r, rz = oz * r;
      const c = [
        [x - dx - rx, z - dz - rz], [x + dx - rx, z + dz - rz],
        [x + dx + rx, z + dz + rz], [x - dx + rx, z - dz + rz],
      ];
      const q = (p, yy, gx, gz) => M.vert(p[0], yy, p[1], gx, gz, POST, ZERO4, ZERO2, e, s);
      for (let f = 0; f < 4; f++) {
        const a = c[f], b = c[(f + 1) & 3], nx = -(b[1] - a[1]), nz = b[0] - a[0], L = Math.hypot(nx, nz) || 1;
        const v0 = q(a, y0, -nx / L * 4, -nz / L * 4), v1 = q(a, y1, -nx / L * 4, -nz / L * 4);
        const v2 = q(b, y0, -nx / L * 4, -nz / L * 4), v3 = q(b, y1, -nx / L * 4, -nz / L * 4);
        M.idx.push(v0, v1, v2, v2, v1, v3);
      }
      const t0 = q(c[0], y1, 0, 0), t1 = q(c[1], y1, 0, 0), t2 = q(c[2], y1, 0, 0), t3 = q(c[3], y1, 0, 0);
      M.idx.push(t0, t1, t2, t0, t2, t3);
    };
    /// Emit one continuous 3D W-beam guardrail run with flared ground-anchored end-terminals and 3D timber posts every ~3 m.
    const emitGuardrailRun = (secs, ss, aIdx, bIdx, e) => {
      const fBase = 0.24, beamW = 0.11, beamH = 0.34;
      // Build smoothed rail centerline points [innerX, innerZ, yBot, yTop, outX, outZ, s] with sloped flared terminals at both ends
      const pts = [];
      for (let i = aIdx; i <= bIdx; i++) {
        const c = secs[i], dx = c[3] - c[0], dz = c[4] - c[1], L = Math.hypot(dx, dz) || 1, ox = dx / L, oz = dz / L;
        const px = c[0] + dx * fBase, pz = c[1] + dz * fBase, py = c[2] * VIEW_EX;
        pts.push({ x: px, z: pz, y: py, ox, oz, s: ss[i], yBot: py + 0.45, yTop: py + 0.45 + beamH, flare: 0 });
      }
      if (pts.length < 2) return;
      world.solids?.add(`rail${e}:${Math.round(pts[0].s)}:${Math.round(pts[0].ox * 9)}:${Math.round(pts[0].oz * 9)}`, pts.map((p) => [p.x, p.z, p.y / VIEW_EX]), 0.45 + beamH);
      // Prepend & append 2.4 m flared buried end-terminals sloping cleanly down into the dirt shoulder
      const addTerminal = (pA, pB, atStart) => {
        const dx = pA.x - pB.x, dz = pA.z - pB.z, L = Math.hypot(dx, dz) || 1, ext = 2.4;
        const tx = pA.x + (dx / L) * ext + pA.ox * 0.32, tz = pA.z + (dz / L) * ext + pA.oz * 0.32;
        const ty = pA.y - 0.12;
        const term = { x: tx, z: tz, y: ty, ox: pA.ox, oz: pA.oz, s: pA.s + (atStart ? -ext : ext), yBot: ty - 0.08, yTop: ty + 0.16, flare: 1 };
        if (atStart) pts.unshift(term); else pts.push(term);
      };
      addTerminal(pts[0], pts[1], true);
      addTerminal(pts[pts.length - 1], pts[pts.length - 2], false);

      // Extrude 3D boxed W-beam (front road-facing, top sunlit cap, bottom shadow underside, back cliff-facing)
      const rv = (p, outOff, yy, ribU, gx, gz) => M.vert(p.x + p.ox * outOff, yy, p.z + p.oz * outOff, gx, gz, [ribU, p.s, -3, 0], ZERO4, ZERO2, e, p.s);
      let nextPost = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        // Front face (facing road, normal = -ox, -oz), with middle rib vertex for realistic corrugated W-beam profile
        const aMidY = (A.yBot + A.yTop) * 0.5, bMidY = (B.yBot + B.yTop) * 0.5;
        const f0 = rv(A, 0, A.yBot, -1, A.ox * 2, A.oz * 2), f1 = rv(A, -0.025, aMidY, 0, A.ox * 2, A.oz * 2), f2 = rv(A, 0, A.yTop, 1, A.ox * 2, A.oz * 2);
        const f3 = rv(B, 0, B.yBot, -1, B.ox * 2, B.oz * 2), f4 = rv(B, -0.025, bMidY, 0, B.ox * 2, B.oz * 2), f5 = rv(B, 0, B.yTop, 1, B.ox * 2, B.oz * 2);
        M.idx.push(f0, f1, f3, f3, f1, f4, f1, f2, f4, f4, f2, f5);
        // Top cap (normal up)
        const t0 = rv(A, 0, A.yTop, 1, 0, 0), t1 = rv(A, beamW, A.yTop, 1, 0, 0), t2 = rv(B, 0, B.yTop, 1, 0, 0), t3 = rv(B, beamW, B.yTop, 1, 0, 0);
        M.idx.push(t0, t1, t2, t2, t1, t3);
        // Back face (facing cliff)
        const k0 = rv(A, beamW, A.yBot, -1, -A.ox * 2, -A.oz * 2), k1 = rv(A, beamW, A.yTop, 1, -A.ox * 2, -A.oz * 2);
        const k2 = rv(B, beamW, B.yBot, -1, -B.ox * 2, -B.oz * 2), k3 = rv(B, beamW, B.yTop, 1, -B.ox * 2, -B.oz * 2);
        M.idx.push(k0, k2, k1, k1, k2, k3);
        // Bottom cap
        const u0 = rv(A, 0, A.yBot, -1, 0, 0), u1 = rv(A, beamW, A.yBot, -1, 0, 0), u2 = rv(B, 0, B.yBot, -1, 0, 0), u3 = rv(B, beamW, B.yBot, -1, 0, 0);
        M.idx.push(u0, u2, u1, u1, u2, u3);

        // Emit 3D timber posts at uniform 3.2 m arc-length intervals (tucked behind the W-beam)
        if (i >= 1 && i < pts.length - 2) {
          const dx = B.x - A.x, dz = B.z - A.z, segL = Math.hypot(dx, dz) || 1, tx = dx / segL, tz = dz / segL;
          if (i === 1) nextPost = A.s;
          while (nextPost <= B.s + 1e-4) {
            const u = Math.min(1, Math.max(0, (nextPost - A.s) / Math.max(B.s - A.s, 1e-6)));
            const ox = A.ox + (B.ox - A.ox) * u, oz = A.oz + (B.oz - A.oz) * u;
            emitPost(A.x + dx * u + ox * (beamW + 0.05), A.y + (B.y - A.y) * u, A.z + dz * u + oz * (beamW + 0.05), tx, tz, ox, oz, e, nextPost);
            nextPost += 3.2;
          }
          if (i === pts.length - 3 && B.s - (nextPost - 3.2) > 1.0) emitPost(B.x + B.ox * (beamW + 0.05), B.y, B.z + B.oz * (beamW + 0.05), tx, tz, B.ox, B.oz, e, B.s);
        }
      }
    };
    /// How high the kerb is on a strip this wide: a crack between two roadways is paved over, a median has its kerb.
    const part = (c, outer = false) => (outer && c[9] !== undefined ? c[9] : c[8] === undefined ? riseOf(c[6]) : c[8]); // as walks.js has it, none where a track runs
    /// One stretch of kerb face, sidewalk (or sloped rural dirt shoulder) and skirt between two cross-sections of [inner x z y, outer x z y, width, room for a guardrail, part of the kerb that is there, the same at the outer edge if it differs].
    /// marks: driveways here, as [s, how much the kerb is cut] from s0 to s1. Only the kerb and the apron behind it get corners there; the rest of the sidewalk stays in one piece.
    const strip = (c0, c1, e, s0, s1, flipSide, marks = null) => {
      const v = [], paved = c0[6] < 0.45 && c1[6] < 0.45, face = (i, j, n) => { if (!flipSide) M.idx.push(v[i], v[j], v[i + n], v[i + n], v[j], v[j + n]); else M.idx.push(v[i], v[i + n], v[j], v[j], v[i + n], v[j + n]); };
      for (const [c, s] of [[c0, s0], [c1, s1]]) {
        const up = kerbH * part(c) * VIEW_EX, yi = c[2] * VIEW_EX, yo = (c[5] + dropOut * c[6] / W + kerbH * (part(c, true) - part(c))) * VIEW_EX, f = marks ? Math.min(0.98, APRON / Math.max(0.1, c[6])) : 0;
        A[1] = s; A[0] = f * c[6]; const T = paved ? ZERO4 : A; if (!marks) v.push(M.vert(c[0], yi - 0.05, c[1], 0, 0, T, ZERO4, ZERO2, e, s)); v.push(M.vert(c[0] + f * (c[3] - c[0]), yi + f * (yo - yi) + up, c[1] + f * (c[4] - c[1]), 0, 0, T, ZERO4, ZERO2, e, s));
        A[0] = c[6]; v.push(M.vert(c[3], yo + up, c[4], 0, 0, T, ZERO4, ZERO2, e, s));
        v.push(M.vert(c[3], yo + up, c[4], 0, 0, S, ZERO4, ZERO2, e, s), M.vert(c[3], yo - hem(c[3], c[4], c[5]) * VIEW_EX, c[4], 0, 0, S, ZERO4, ZERO2, e, s));
      }
      for (const [a, b] of marks ? [[0, 1], [2, 3]] : [[0, 1], [1, 2], [3, 4]]) face(a, b, marks ? 4 : 5);
      if (!marks) return; v.length = 0;
      for (const [s, cut] of marks) {
        const t = (s - s0) / (s1 - s0 || 1), c = c0.map((q, k) => (k < 7 ? q + t * (c1[k] - q) : 0)), r = c0[8] === undefined ? riseOf(c[6]) : c0[8] + t * (c1[8] - c0[8]), yi = c[2] * VIEW_EX, yo = c[5] * VIEW_EX, f = Math.min(0.98, APRON / Math.max(0.1, c[6])), lip = walks.heightAt(0, r, cut) * VIEW_EX;
        A[1] = s; A[0] = 0; A[3] = cut; const T = paved ? ZERO4 : A; v.push(M.vert(c[0], yi - 0.05, c[1], 0, 0, T, ZERO4, ZERO2, e, s), M.vert(c[0], yi + lip, c[1], 0, 0, T, ZERO4, ZERO2, e, s)); A[0] = f * c[6]; v.push(M.vert(c[0] + f * (c[3] - c[0]), yi + f * (yo - yi) + r * kerbH * VIEW_EX, c[1] + f * (c[4] - c[1]), 0, 0, T, ZERO4, ZERO2, e, s)); A[3] = 0;
      }
      for (let k = 0; k < marks.length - 1; k++) { face(3 * k, 3 * k + 1, 3); face(3 * k + 1, 3 * k + 2, 3); }
    };
    /// Close the open end of a sidewalk.
    const cap = (c, e, s) => {
      const up = kerbH * part(c) * VIEW_EX, yi = c[2] * VIEW_EX, yo = (c[5] + dropOut * c[6] / W + kerbH * (part(c, true) - part(c))) * VIEW_EX, q = (x, y, z) => M.vert(x, y, z, 0, 0, S, ZERO4, ZERO2, e, s);
      const a = q(c[0], yi - hem(c[0], c[1], c[2]) * VIEW_EX, c[1]), b = q(c[0], yi + up, c[1]), d = q(c[3], yo + up, c[4]), f = q(c[3], yo - hem(c[3], c[4], c[5]) * VIEW_EX, c[4]); M.idx.push(a, b, d, a, d, f);
    };
    for (let e = T.first; e < T.first + T.count; e++) {
      yield; const hw = g.edgeHalfW[e], len = g.edgeLen[e], bridge = g.edgeFlags[e] & 1, p0 = g.polyOff[e], p1 = g.polyOff[e + 1];
      if (g.edgeFlags[e] & 2) continue; deck = !!bridge;
      const stations = [0], bend = [true]; // the corners of the asphalt itself, long straights in steps: the kerb lies on the edge of the road in every bend
      for (let p = p0 + 1; p < p1; p++) {
        const sPrev = stations[stations.length - 1], sNext = g.ps[p], ds = sNext - sPrev;
        if (ds < 0.25 && p < p1 - 1) continue;
        if (ds > Q.step) { const k = Math.ceil(ds / Q.step); for (let q = 1; q < k; q++) stations.push(sPrev + ds * q / k), bend.push(wantRails); }
        stations.push(sNext); bend.push(true);
      }
      if (stations[stations.length - 1] < len - 1e-3) { stations.push(len); bend.push(true); }
      if (walks) for (const s of walks.bends(e)) { let i = stations.findIndex((q) => q > s - 0.01); if (i < 0) i = stations.length; if (Math.abs(stations[i] - s) < 0.01) bend[i] = true; else { stations.splice(i, 0, s); bend.splice(i, 0, true); } } // where the kerb goes down for a track
      for (const side of [-1, 1]) {
        yield; const bare = bareAt(e, side), rails = wantRails && (bare || !walks) && !(world.edge && world.edge.town(e)), full = bridge ? Math.min(W, 0.8) : fullAt(e, side); lay(bare);
        const line = []; for (let p = p0; p < p1; p++) { const q = Math.min(p, p1 - 2), L = g.ps[q + 1] - g.ps[q] || 1, lat = side * hw, y = g.py[p] + lat * g.pbank[p], r = height(g.px[p] + lat * road.mx[p], g.pz[p] + lat * road.mz[p], (g.px[q + 1] - g.px[q]) / L, (g.pz[q + 1] - g.pz[q]) / L, y); line.push(r ? r.y : y); } // the edge of the asphalt as buildRoad draws it
        const edgeY = (s) => { let i = 0; while (i < line.length - 2 && g.ps[p0 + i + 1] < s) i++; const a = g.ps[p0 + i], t = Math.min(1, Math.max(0, (s - a) / (g.ps[p0 + i + 1] - a || 1))); return line[i] + t * (line[i + 1] - line[i]); };
        const secs = [], ss = [], openSeg = [], drives = walks && !bare ? walks.cutsOf(e).filter((o) => o.side === side) : [];
        let last = null, ls = 0, on = false;
        const cutsIn = (a, b) => { // the driveways between two places
          const k = drives.filter((o) => o.s + o.half + FLARE > a && o.s - o.half - FLARE < b); if (!k.length) return null;
          return [a, ...k.flatMap((o) => [-o.half - FLARE, -o.half, o.half, o.half + FLARE].map((d) => o.s + d)).filter((q) => q > a + 0.01 && q < b - 0.01), b].map((q) => [q, walks.cutAt(e, q, side)]);
        };
        const add = (s, w) => {
          road.along(e, s, side * hw, P); const c = [P.x, P.z, P.y, 0, 0, 0, w], wide = w || full; road.along(e, s, side * (hw + wide), P); c[3] = P.x; c[4] = P.z; c[5] = P.y;
          if (!bridge) { const r = height(c[3], c[4], P.tx, P.tz, P.y); if (r) c[5] = r.y; c[2] = edgeY(s); } // twin roadways at different heights are blended into each other, the kerb goes along
          if (rails) { const f = (2 * w + 0.2) / wide; c[7] = w >= full * 0.85 || (w > 0.3 && road.twin(c[0] + (c[3] - c[0]) * f, c[1] + (c[4] - c[1]) * f, P.tx, P.tz, P.y)); } // room for a rail: also over a lower roadway
          if (walks) c[8] = walks.raised(e, s, side, w);
          secs.push(c); ss.push(s);
          if (last) {
            const ok = last[6] > 0 && w > 0; openSeg.push(last[7] && c[7]);
            if (ok) { if (!on) cap(last, e, ls); strip(last, c, e, ls, s, side < 0, cutsIn(ls, s)); on = true; } else { if (on) cap(last, e, ls); on = false; }
          }
          last = c; ls = s;
        };
        /// Where the room changes at once (a junction, the end of a street), go nearer until the place is found.
        const close = (s0, w0, s1, w1, n) => { if (n && Math.abs(w0 - w1) > 0.5 && s1 - s0 > 0.2) { const m = (s0 + s1) / 2, w = widthAt(e, m, side, full); close(s0, w0, m, w, n - 1); add(m, w); close(m, w, s1, w1, n - 1); } };
        const ws = stations.map((s) => widthAt(e, s, side, full)); // on a straight stretch only the places where the width changes need corners
        stations.forEach((s, i) => { if (i) close(stations[i - 1], ws[i - 1], s, ws[i], 6); if (bend[i] || ws[i - 1] !== ws[i] || ws[i + 1] !== ws[i]) add(s, ws[i]); });
        if (on) cap(last, e, ls);
        if (walks && !bridge) { // the wall between two roadways goes on above the upper one, so that nobody rolls off
          let before = null; const n = Math.max(1, Math.ceil(len / 2)), face = (a, b, i) => { const [p, q, r, t] = [a[i], a[i + 1], b[i], b[i + 1]]; if (side < 0) M.idx.push(p, r, q, q, r, t); else M.idx.push(p, q, r, r, q, t); };
          for (let i = 0; i <= n; i++) { const s = len * i / n; if (walks.fence(e, s, side) !== 1) { before = null; continue; }
            const w = walks.wide(e, s, side), v = [], top = PARAPET * ENTITY_SCALE; for (const [d, h] of [[w - WALL_W, -0.3], [w - WALL_W, top], [w, top], [w, -0.5]]) { road.along(e, s, side * (hw + d), P); const r = height(P.x, P.z, P.tx, P.tz, P.y); v.push(M.vert(P.x, (r ? r.y : P.y) * VIEW_EX + h, P.z, 0, 0, S, ZERO4, ZERO2, e, s)); }
            if (before) for (let k = 0; k < 3; k++) face(before, v, k); before = v; }
        }
        if (rails && openSeg.length >= 3) {
          // Whole-edge continuous guardrail planner (arc-length aware since stations are dense on curves!)
          const want = openSeg.map((ok, i) => {
            if (!ok) return false;
            const c0 = secs[i], c1 = secs[i + 1], mx = (c0[0] + c1[0]) * 0.5, mz = (c0[1] + c1[1]) * 0.5, my = (c0[2] + c1[2]) * 0.5;
            if (walled && walled(mx, mz)) return openSeg[i] = false; // a real wall or barrier stands here
            const dx = (c0[3] + c1[3]) * 0.5 - mx, dz = (c0[4] + c1[4]) * 0.5 - mz;
            const gy1 = gndAt(mx + dx * 2.2, mz + dz * 2.2), gy2 = gndAt(mx + dx * 3.8, mz + dz * 3.8);
            return (Number.isFinite(gy1) && gy1 < my - 1.35) || (Number.isFinite(gy2) && gy2 < my - 2.6);
          });
          // Bridge short gaps up to 18 m of arc length where road shoulder is free
          for (let i = 0; i < want.length; i++) if (!want[i] && openSeg[i]) {
            let l = i - 1, r = i + 1;
            while (r < want.length && !want[r] && openSeg[r] && ss[r] - ss[i] < 18.0) r++;
            if (l >= 0 && want[l] && r < want.length && want[r]) for (let k = i; k < r; k++) want[k] = true;
          }
          // Emit only continuous runs >= 16 m of arc length so no floating short stubs appear
          let i = 0;
          while (i < want.length) {
            if (!want[i]) { i++; continue; }
            let j = i;
            while (j < want.length && want[j]) j++;
            if (ss[j] - ss[i] >= 16.0) emitGuardrailRun(secs, ss, i, j, e);
            i = j;
          }
        }
      }
    }
    if (world.humps) for (const q of world.humps.list) if (q.e >= T.first && q.e < T.first + T.count) { const a = g.edgeA[q.e], b = g.edgeB[q.e]; buildHump(M, q, g, road, [[g.edgeLanesF[q.e], g.edgeLanesB[q.e], g.edgeClass[q.e], armCode(a, q.e) + 4 * armCode(b, q.e)], [g.nodeR[a], g.nodeR[b]]]); }
    if (world.stairs) for (const f of stairsOf(T)) { const i = f.n >> 1, r = road.at(f.x[i], f.z[i], 0, 0), near = r.edge >= 0; buildStairs(M, f, near ? r.edge : T.first, near ? r.s : 0, (x, z) => gndAt(x, z) || 0); buildRails(M, f, near ? r.edge : T.first, near ? r.s : 0, world.stairs); }
    /// Does the sidewalk of a street already lie here?
    const laid = (x, z, y) => { const r = road.at(x, z, 0, 0, y); if (r.edge < 0) return false; const e = r.edge, hw = g.edgeHalfW[e], out = Math.abs(r.lat) - hw, side = r.lat < 0 ? -1 : 1, s = r.s; return out > 0 && s > 0 && s < g.edgeLen[e] && widthAt(e, s, side, fullAt(e, side)) >= out; };
    /// Where the pavement ends in one direction from a junction: its own outline, or past the square end of a wider street. 0: a street leads away here.
    const edgeOf = (n, c, s) => {
      const x = g.nodeX[n], z = g.nodeZ[n], at = (r) => free(x + c * r, z + s * r, g.nodeY[n] + (g.nodeGx[n] * c + g.nodeGz[n] * s) * r), r = rim(n, c, s); if (at(r + 0.12)) return r;
      let lo = r, hi = 0; for (const d of [0.7, 1.5, 2.5, 4]) if (at(r + d)) { hi = r + d; break; } else lo = r + d;
      if (hi) for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (at(m)) hi = m; else lo = m; }
      return hi;
    };
    const covered = (c, y) => [0.1, 0.5, 0.9].every((f) => laid(c[0] + (c[3] - c[0]) * f, c[1] + (c[4] - c[1]) * f, y));
    for (const n of T.nodes) { // corners: a ring along the outline of each junction, where no street and no sidewalk of one lies
      yield; const x = g.nodeX[n], z = g.nodeZ[n], y = g.nodeY[n], gx = g.nodeGx[n], gz = g.nodeGz[n], e = g.nodeEdge[g.nodeOff[n]], K = 48; let last = null, on = false, l = 0;
      if (g.edgeFlags[e] & 3) continue;
      const O = []; for (let i = 0; i < K; i++) { const t = i / K * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), r = edgeOf(n, c, s); O.push(r && [c * r, s * r, r < g.nodeR[n] - 0.05]); }
      for (let i = 0; i <= K; i++) {
        const p = O[i % K], a = O[(i + K - 1) % K] || p, b = O[(i + 1) % K] || p; if (!p) { if (on) cap(last, e, l); on = false; last = null; continue; }
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / d, nz = (a[0] - b[0]) / d, corner = walks ? walks.cornerWidth(n, p[0], p[1]) : rural ? 0 : SIDEWALK_M, wide = corner || SHOULDER, ox = p[0] + nx * wide, oz = p[1] + nz * wide;
        if (road.twin(x + ox, z + oz, nz, -nx, y + gx * ox + gz * oz)) { if (on) cap(last, e, l); on = false; last = null; continue; } // the wall of the street beside it goes on here
        const q = [x + p[0], z + p[1], y + gx * p[0] + gz * p[1], x + ox, z + oz, y + gx * ox + gz * oz, wide, p[2]], h = height(q[3], q[4], 0, 0, q[5]); if (h) q[5] = h.y; if (walks) { q[8] = walks.corner(q[0], q[1]); q[9] = walks.corner(q[3], q[4]); } let made = false;
        if (dirt !== !corner) { if (on) cap(last, e, l); on = false; lay(!corner); }
        if (last) {
          const mx = (last[0] + q[0]) / 2, mz = (last[1] + q[1]) / 2, ux = (last[3] + q[3]) / 2 - mx, uz = (last[4] + q[4]) / 2 - mz, at = (f) => free(mx + ux * f, mz + uz * f, q[2]), dl = Math.hypot(q[0] - last[0], q[1] - last[1]);
          if (at(0.12) && at(0.85) && at(0.5) && !(last[7] && q[7] && covered(last, q[2]) && covered(q, q[2]))) { if (!on) cap(last, e, l); strip(last, q, e, l, l + dl, true); made = true; }
          l += dl;
        }
        if (on && !made) cap(last, e, l);
        on = made; last = q;
      }
    }
    return yield* M.mesh(THREE, mat);
  }

  // @sec: tiles
  let started = false;
  /// Goes on with the road or the sidewalks of a tile for at most ms. -> how much of that is left
  function make(T, k, build, ms) {
    const t0 = ms < 1e9 ? performance.now() : 0, it = T.making[k] ||= build(T);
    for (;;) { const r = it.next(), used = ms < 1e9 ? performance.now() - t0 : 0; if (r.done) { group.add(T[k] = r.value); T.making[k] = null; return ms - used; } if (used >= ms) return 0; }
  }
  const drop = (T, k) => { T.making[k] = null; const m = T[k]; if (m) { group.remove(m); m.geometry.dispose(); T[k] = null; } };
  const lastAt = { x: 1e9, z: 1e9 }, near = tiles.map((T) => ({ T, d: 0 })), todo = [], nearer = (a, b) => a.d - b.d || a.T.i - b.T.i;
  /// patient: build one whole piece in a call, never more, however far the focus has jumped. Else, once the first view is there, a tile grows a little in every picture and is there before it is shown; where that was not enough, as on a slow phone at high speed, the rest is built at once.
  function update(focus, minute = world.minute || 0, patient = false) {
    if (patient) started = true; else if (Math.abs(focus.x - lastAt.x) + Math.abs(focus.z - lastAt.z) > 250) started = false; // first view, or a jump to another place: build it all at once
    lastAt.x = focus.x; lastAt.z = focus.z; 
    if (bushes) { brush = createBrush({ THREE, data: makeRoom(bushes, world), ground: world.farGround, quality, hue: world.leafHue, moist: forestAmt > 0 }); group.add(brush.group); bushes = null; } if (brush) brush.update(focus.eye || focus); // made here, once the ground is there (city.js)
    if (!far && world.wet) { const w = world.wet; if (file !== w) { file = w; weather.setFile(0, w.data, w.frames, w.cols); } weather.setFrame(minute / w.stepMin); } // else the map moves the clock
    let budget = started ? 1 : 1e9;
    for (const o of near) o.d = away(o.T, focus.x, focus.z); near.sort(nearer);
    const alone = !!far && far.mode > 0 && map.uniforms.uMap.value > 0.5; // sunshine and road temperature are colours only the far streets have
    todo.length = 0; // gap: m until it is shown, below 0 it should be there. Of the whole city only what is due soon: this runs in every picture, and what it throws away the phone has to clear up in one of them
    for (const { d, T } of near) { if (!T.road && d - Q.road < AHEAD) todo.push({ T, k: 'road', build: buildRoad, gap: d - Q.road }); if (!T.walk && d - Q.walk < AHEAD) todo.push({ T, k: 'walk', build: buildWalk, gap: d - Q.walk }); }
    for (const q of todo) if (q.gap < 0 && budget > 0) { make(q.T, q.k, q.build, 1e9); budget--; }
    if (started && !patient && budget > 0) { let left = -1; for (const q of todo.sort((a, b) => a.gap - b.gap)) { if (left < 0) left = q.gap < HURRY_AT ? HURRY : SLICE; left = Math.max(0, make(q.T, q.k, q.build, left)); if (!left) break; } } // nothing is missing: the next ones, a little, the one that is shown first ahead of the others
    for (const { d, T } of near) {
      const want = d < Q.road, walk = d < Q.walk;
      if (d > Q.road * 1.3 + 300) drop(T, 'road'); if (d > Q.walk * 1.4 + 300) drop(T, 'walk');
      if (T.road) T.road.visible = want && !alone; if (T.walk) T.walk.visible = walk && !alone;
      if (far) far.setTile(T.i, !!T.road && T.road.visible);
    }
    started = true;
  }
  /// Are all the streets within r metres of a point built?
  const covers = (x, z, r) => tiles.every((T) => T.road || away(T, x, z) >= r);
  return {
    /** Is a tile on show, road and curbs? */ drawn: (t) => !!(tiles[t].road && tiles[t].road.visible && tiles[t].walk && tiles[t].walk.visible),
    covers, group, material: mat, uniforms, update, wholeCity: !!far,
    setVisible(v) { if (group.visible === v) return; group.visible = v; if (far && !v) for (const T of tiles) far.setTile(T.i, false); },
    setQuality(q) { Q = QUALITY[q] || Q; uniforms.uPaint.value = 1; for (const T of tiles) drop(T, 'walk'); started = false; },
    stats() { let draws = 0, tris = 0; for (const T of tiles) for (const m of [T.road, T.walk]) if (m && m.visible) { draws++; tris += m.geometry.index.count / 3; } return { draws, tris }; },
    dispose() { for (const T of tiles) { if (far) far.setTile(T.i, false); drop(T, 'road'); drop(T, 'walk'); } gone = true; if (walls) walls.dispose(); if (brush) brush.dispose(); scene.remove(group); mat.dispose(); if (!far) weather.dispose(); },
  };
}
