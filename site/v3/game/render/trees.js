/* The vegetation of the laser city: every measured tree out to where it is too small to see, in nine kinds. Scenery only, nothing collides with it.
     const greens = createTrees({ THREE, parent, world, quality });  greens.update(eye, high) once a frame -> true while trees are still being set down
   world.trees = plantTrees() of city/laser.js, eye = the camera in drawn space, high = its height over the ground (m).
   Nothing is ever switched on in view:
   - A tree has a reach that grows with its height. Over the outer part of it the tree grows out of the ground, so it starts at no size at all.
   - Close to the camera a detailed model fades in over the plain one, which then shrinks away inside it.
   - The city is cut in squares, each one draw. A square's trees are sorted by height, so far away only its first ones are set down and drawn.
   Setting a tree down (is it on a street, in a wall?) takes time, so a little is done on every frame, nearest first. */
import { VIEW_EX } from './scale.js';

/// near: detailed models out to so many metres, at most `most` of them. reach: how far a tree of 12 m is seen; others in proportion. work: ms a frame for setting trees down, or an eighth of a slow frame.
const QUALITY = { low: { near: 85, most: 130, reach: 1000, work: 2 }, med: { near: 130, most: 320, reach: 1700, work: 3 }, high: { near: 170, most: 600, reach: 2400, work: 4 } };
const CELL = 400, FADE = 14, SOFT = 400; // m: a square; the width of the change between the models; from here on the plain model has fewer corners
const GROW = .9;                         // s a tree takes to grow once it is set down
const TALLEST = 2.3, LEAST = 0.3;        // a tree's reach, as a share of `reach`
const HIGH = [950, 1450];                // m of camera height over which the trees sink away, before the street detail is switched off (REACH in city/oneworld.js)

export const KINDS = ['broad', 'airy', 'gum', 'cypress', 'conifer', 'column', 'palm', 'plum', 'bush'];
const [BROAD, AIRY, GUM, CYPRESS, CONIFER, COLUMN, PALM, PLUM, BUSH] = KINDS.keys();
/* leaf, bark: linear colours. shape of the plain crown, in shares of the tree's height and crown radius: its foot, then height and radius of the lower and of the upper ring */
const LOOK = [
  { leaf: [0.088, 0.183, 0.091], bark: [.15, .11, .08], shape: [.30, .48, 1.0, .88, .72] },
  { leaf: [0.146, 0.244, 0.098], bark: [.17, .14, .11], shape: [.30, .54, .90, .90, .78] },
  { leaf: [0.128, 0.195, 0.140], bark: [.36, .31, .26], shape: [.40, .62, .80, .93, .66] },
  { leaf: [0.051, 0.116, 0.076], bark: [.14, .11, .09], shape: [.38, .62, .70, .94, .92] },
  { leaf: [0.059, 0.137, 0.091], bark: [.17, .09, .06], shape: [.10, .20, .96, .58, .52] },
  { leaf: [0.055, 0.140, 0.067], bark: [.13, .10, .07], shape: [.04, .24, .92, .72, .74] },
  { leaf: [0.134, 0.226, 0.085], bark: [.24, .19, .14], shape: [.74, .84, 1.0, .94, .62] },
  { leaf: [0.207, 0.076, 0.104], bark: [.12, .08, .07], shape: [.30, .50, 1.0, .88, .70] },
  { leaf: [0.122, 0.201, 0.085], bark: [.12, .10, .07], shape: [.00, .34, 1.0, .82, .70] },
];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 0..1 from two whole numbers. */
const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 2246822519) ^ Math.imul(b + 1, 3266489917); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/** A kind for a tree that is not in the city's list (city/tree_kinds.js), from its shape and what stands around it. h, r: height and crown radius (m). crowd: trees on the hectare around it. The same answer on every device. */
export function guessKind(x, z, h, r, crowd) {
  if (h < 3) return BUSH;
  const own = hash(Math.round(x * 2), Math.round(z * 2)), stand = hash(Math.floor(x / 130), Math.floor(z / 130)), slim = h / r; // trees of one stand are mostly of one kind
  if (crowd > 38) { // a wood: gum, cypress and pine cover the hills and the big parks
    if (h < 5) return own < .6 ? BUSH : BROAD;
    const k = own < .75 ? stand : hash(Math.round(x * 2), 5);
    if (slim > 5.5) return k < .6 ? GUM : k < .85 ? CONIFER : CYPRESS;
    return h > 24 ? (k < .62 ? GUM : k < .84 ? CYPRESS : CONIFER) : k < .28 ? GUM : k < .66 ? CYPRESS : k < .78 ? CONIFER : k < .92 ? BROAD : AIRY;
  }
  if (h > 24) return own < .45 ? CONIFER : own < .8 ? GUM : CYPRESS;
  if (slim > 4.6) return own < .4 ? COLUMN : own < .72 ? PALM : CONIFER;
  if (h > 7 && r < 3.2 && own < .14) return PALM;
  if (h < 8 && own < .2) return PLUM;
  const k = own < .5 ? stand : hash(Math.round(x * 2), 9);
  return k < .5 ? BROAD : k < .82 ? AIRY : k < .9 ? CYPRESS : k < .95 ? CONIFER : BROAD;
}

// @sec: models. Height 1, crown radius 1; aLimb holds what does not follow the crown: x and z of the trunk and boughs in trunk widths, and the height of a lump over its middle, which on a tall slim tree is stretched less than the tree
function builder() {
  const P = [], N = [], L = [], S = []; // position, normal, limb, [shade, 1 = bark]
  const tri = (a, b, c, n, la, lb, lc, sa, sb, sc, bark) => { P.push(...a, ...b, ...c); for (const q of n) N.push(...q); L.push(...la, ...lb, ...lc); S.push(sa, bark, sb, bark, sc, bark); };
  const O = [0, 0, 0];
  return {
    /// A lump of leaves: a rough ball. Darker below, where the light does not reach.
    ball(THREE, x, y, z, rx, ry, detail = 1, rough = .16, seed = 1) {
      const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position.array, v = [];
      for (let i = 0; i < p.length; i += 3) { const k = 1 + rough * (2 * hash(Math.round(p[i] * 99) * 7 + seed, Math.round(p[i + 1] * 99) * 131 + Math.round(p[i + 2] * 99)) - 1); v.push([p[i] * k, p[i + 1] * k, p[i + 2] * k]); }
      for (let i = 0; i < v.length; i += 3) {
        const [a, b, c] = [v[i], v[i + 1], v[i + 2]], n = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3), at = (q) => [x + q[0] * rx, y, z + q[2] * rx], up = (q) => [0, 0, q[1] * ry], dim = (q) => .78 + .3 * q[1] + .12 * hash(i, seed); // the face's own direction, so it reads as a facet
        tri(at(a), at(b), at(c), [n, n, n], up(a), up(b), up(c), dim(a), dim(b), dim(c), 0);
      }
      g.dispose();
    },
    /// Trunk or bough between two points, `wide` trunk widths thick at its foot and `tip` at its end.
    limb(a, b, wide = 1, tip = .6, sides = 5) {
      for (let i = 0; i < sides; i++) {
        const u = i * 2 * Math.PI / sides, v = (i + 1) * 2 * Math.PI / sides, A = [Math.cos(u), Math.sin(u)], B = [Math.cos(v), Math.sin(v)], nA = [A[0], 0, A[1]], nB = [B[0], 0, B[1]], m = (q, k) => [q[0] * k, q[1] * k, 0];
        tri(a, b, b, [nA, nB, nA], m(A, wide), m(B, tip), m(A, tip), .8, 1.05, 1.05, 1); tri(a, a, b, [nA, nB, nB], m(A, wide), m(B, wide), m(B, tip), .8, .8, 1.05, 1);
      }
    },
    /// Two faces back to back, for leaves that are seen from both sides.
    leaf(a, b, c, sa, sb, sc) { tri(a, b, c, [[0, 1, 0], [0, 1, 0], [0, 1, 0]], O, O, O, sa, sb, sc, 0); tri(a, c, b, [[0, .6, 0], [0, .6, 0], [0, .6, 0]], O, O, O, sa * .7, sc * .7, sb * .7, 0); },
    /// A skirt of leaves: a cone with a ragged edge.
    skirt(y0, y1, r, sides, seed) {
      const rim = Array.from({ length: sides }, (_, i) => { const a = (i + .3 * hash(i, seed)) * 2 * Math.PI / sides, k = r * (.82 + .26 * hash(i, seed + 3)); return [Math.cos(a) * k, y0 + .05 * (hash(i, seed + 7) - .5), Math.sin(a) * k]; }), top = [0, y1, 0], low = [0, y0 + (y1 - y0) * .25, 0];
      for (let i = 0; i < sides; i++) { const a = rim[i], b = rim[(i + 1) % sides], n = [(a[0] + b[0]) / 2 / r, .55, (a[2] + b[2]) / 2 / r]; tri(a, top, b, [n, n, n], O, O, O, .72, 1.08, .72, 0); const d = [n[0] * .3, -1, n[2] * .3]; tri(a, b, low, [d, d, d], O, O, O, .5, .5, .4, 0); }
    },
    done(THREE) { const g = new THREE.InstancedBufferGeometry(); for (const [n, a, k] of [['position', P, 3], ['normal', N, 3], ['aLimb', L, 3], ['aShade', S, 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); return g; },
  };
}

const FOOT = [0, -.04, 0]; // a trunk goes a little into the ground, which may slope
/// The detailed model of each kind.
function modelOf(THREE, kind) {
  const m = builder(), ball = (...a) => m.ball(THREE, ...a);
  if (kind === BROAD || kind === PLUM) { // one dense round head on a short trunk
    m.limb(FOOT, [0, .5, 0]); ball(0, .62, 0, .8, .3, 1, .14, 3 + kind); ball(.4, .56, .24, .52, .2, 1, .2, 5); ball(-.44, .6, -.2, .52, .21, 1, .2, 7); ball(.05, .8, -.12, .52, .2, 1, .2, 9);
  } else if (kind === AIRY) { // spreading boughs with lumps of leaves and sky between them
    m.limb(FOOT, [0, .42, 0], 1, .8);
    [[.62, .62, .1, .4, .15], [-.2, .7, .58, .42, .15], [-.55, .6, -.3, .42, .15], [.2, .72, -.55, .4, .15], [0, .87, 0, .5, .13]].forEach(([x, y, z, r, t], i) => { m.limb([0, .38, 0], [x * .8, y - .04, z * .8], .6, .25, 4); ball(x, y, z, r, t, 1, .22, 11 + i); });
  } else if (kind === GUM) { // a tall pale trunk, bare for long, lumps of leaves at different heights
    m.limb(FOOT, [.06, .74, .04], 1.15, .5, 6);
    [[.5, .5, .1, .34, .08], [-.5, .6, -.12, .38, .085], [.2, .67, -.5, .4, .085], [-.16, .72, .48, .42, .09], [.46, .78, .2, .4, .085], [-.36, .84, -.1, .42, .085], [.06, .93, 0, .42, .075]].forEach(([x, y, z, r, t], i) => { m.limb([.03, y - .2, .02], [x * .8, y, z * .8], .5, .2, 4); ball(x, y, z, r, t, 1, .24, 21 + i); });
  } else if (kind === CYPRESS) { // Monterey cypress: dark flat plates, wide at the top
    m.limb(FOOT, [.08, .7, 0], 1.3, .6);
    [[.34, .52, .1, .44, .06], [-.4, .62, .14, .5, .065], [.3, .74, -.24, .62, .07], [-.16, .82, .2, .68, .075], [.08, .925, 0, .56, .075]].forEach(([x, y, z, r, t], i) => { m.limb([.04, y - .16, 0], [x * .8, y, z * .8], .55, .25, 4); ball(x, y, z, r, t, 1, .2, 31 + i); });
  } else if (kind === CONIFER) { m.limb(FOOT, [0, .5, 0], 1.2, .5); [[.1, .4, 1], [.25, .56, .84], [.4, .7, .67], [.55, .84, .5], [.7, 1, .34]].forEach(([a, b, r], i) => m.skirt(a, b, r, 9, 41 + i));
  } else if (kind === COLUMN) { m.limb(FOOT, [0, .2, 0]); ball(0, .34, 0, .95, .3, 1, .12, 51); ball(.05, .62, 0, .82, .3, 1, .12, 53); ball(0, .84, 0, .5, .16, 1, .1, 55);
  } else if (kind === PALM) { // a head of drooping fronds
    m.limb(FOOT, [0, .86, 0], .8, .75, 6);
    for (let i = 0; i < 15; i++) {
      const a = i * 2.39996, up = i / 14, c = Math.cos(a), s = Math.sin(a), at = (d, y, w) => [c * d - s * w, y, s * d + c * w], root = .86 + .02 * up, mid = root + .02 + .1 * up, tip = root - .13 + .2 * up, r = 1 - .3 * up;
      m.leaf(at(.04, root, 0), at(.55 * r, mid, .13), at(.55 * r, mid, -.13), .6, 1, 1); m.leaf(at(r, tip, 0), at(.55 * r, mid, -.13), at(.55 * r, mid, .13), .85, 1, 1);
    }
  } else { ball(.1, .42, .1, .72, .5, 1, .2, 61); ball(-.42, .32, -.22, .52, .38, 1, .22, 63); ball(.42, .3, -.36, .46, .34, 0, .2, 65); }
  return m.done(THREE);
}

/// The plain model: a body of revolution bent by the shader into the crown of each kind. position: direction, and which ring (0 foot, 1, 2, 3 top; -1 and -2 the trunk's foot and head).
function plainModel(THREE, sides, trunk) {
  const P = [], at = (i, k) => [Math.cos(i * 2 * Math.PI / sides), k, Math.sin(i * 2 * Math.PI / sides)];
  for (let i = 0; i < sides; i++) { const q = (a, b) => at(i + a, b); P.push(...q(0, 0), ...q(0, 1), ...q(1, 1), ...q(0, 1), ...q(0, 2), ...q(1, 2), ...q(0, 1), ...q(1, 2), ...q(1, 1), ...q(0, 2), ...q(0, 3), ...q(1, 2)); }
  if (trunk) for (let i = 0; i < 3; i++) { const q = (a, k) => { const u = (i + a) * 2 * Math.PI / 3; return [Math.cos(u), k, Math.sin(u)]; }; P.push(...q(0, -1), ...q(0, -2), ...q(1, -2), ...q(0, -1), ...q(1, -2), ...q(1, -1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(P.length).fill(0), 3)); return g;
}

// @sec: shaders
const HEAD = `
attribute vec4 aTree;   // where it stands (drawn space), and its height (m)
attribute vec4 aMore;   // crown radius (m), kind, a number of its own, when it was set down (s)
uniform vec4 uShape[9]; uniform vec3 uLeaf[9]; uniform vec3 uBark[9]; uniform float uFoot[9];
uniform float uReach, uNear, uGrow, uNow, uWave; uniform vec2 uWind;
varying vec3 vTint; varying float vShow; varying vec4 vLeaf; // vLeaf: where on the tree, and how much of the leaf pattern shows
float thick() { return .07 + .011 * aTree.w; }
/* 0 to 1: how much of the tree has grown at this distance */
float grown(float d) { float far = uReach * clamp(aTree.w / 12., ${LEAST}, ${TALLEST}); return (1. - smoothstep(.62 * far, far, d)) * uGrow * smoothstep(0., ${GROW}, uNow - aMore.w); }
vec2 turn(vec2 p) { float a = aMore.z * 6.2831853, c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
void tint(int k, float bark, float shade) { float v = fract(aMore.z * 7.13); vec3 leaf = uLeaf[k] * (.78 + .44 * v) * mix(vec3(1.12, 1., .8), vec3(.9, 1., 1.1), fract(aMore.z * 31.7)); vTint = mix(leaf, uBark[k], bark) * shade; }
`;
const NEAR = { // the detailed model
  head: `${HEAD}attribute vec3 aLimb; attribute vec2 aShade;\n`,
  normal: `int kind = int(aMore.y + .5); float R = aMore.x, H = aTree.w * ${VIEW_EX.toFixed(1)};
    float lift = kind == ${COLUMN} ? H : min(1.92 * sqrt(R * H), 1.3 * H); vec3 objectNormal = normalize(aShade.y > .5 ? normal : normal / vec3(R, lift * .4, R)); objectNormal.xz = turn(objectNormal.xz); tint(kind, aShade.y, aShade.x);`,
  place: `float far = distance(cameraPosition, aTree.xyz), g = grown(far); vShow = 1. - smoothstep(uNear - ${FADE}., uNear, far);
    vec3 transformed = vec3(turn(position.xz * R + aLimb.xy * thick()), position.y * H + aLimb.z * lift).xzy;
    float bend = max(0., position.y - .2) * H; transformed.xz += uWind * .009 * bend * (.6 + .4 * sin(uWave * 2.1 + aTree.x + aTree.z) + .15 * sin(uWave * 5.3 + position.x * 5. + aTree.x));
    vLeaf = vec4(transformed, (1. - aShade.y) * (1. - smoothstep(25., 70., far)));
    transformed = transformed * g + aTree.xyz; if (vShow <= 0. || g <= 0.) transformed = vec3(0., -9e3, 0.);`,
};
const PLAIN = {
  head: HEAD,
  normal: `int kind = int(aMore.y + .5); float R = aMore.x, H = aTree.w * ${VIEW_EX.toFixed(1)}, ring = position.y; vec4 S = uShape[kind]; float foot = uFoot[kind];
    vec2 at = ring < -.5 ? vec2(ring < -1.5 ? foot + .1 : -.04, 1.) : ring < .5 ? vec2(foot, 0.) : ring < 1.5 ? S.xy : ring < 2.5 ? S.zw : vec2(1., 0.);
    vec2 side = turn(position.xz); float up = ring < -.5 ? 0. : ring < .5 ? -1.2 : ring < 1.5 ? -.1 : ring < 2.5 ? .7 : 2.5;
    vec3 objectNormal = normalize(vec3(side.x, up, side.y)); tint(kind, ring < -.5 ? 1. : 0., ring < -.5 ? .8 : ring < .5 ? .55 : ring < 1.5 ? .82 : 1.02);`,
  place: `float far = distance(cameraPosition, aTree.xyz), g = grown(far), slim = smoothstep(uNear - ${FADE + 9}., uNear - ${FADE}., far); vShow = 1.; vLeaf = vec4(0.);
    vec3 transformed = vec3(side * (ring < -.5 ? thick() : at.y * R) * slim, at.x * H).xzy * g + aTree.xyz; if (slim <= 0. || g <= 0.) transformed = vec3(0., -9e3, 0.);`,
};

const LEAVES = ` varying vec4 vLeaf;
float speck(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); // soft blotches, 0 to 1
#define R3(a) fract(sin(dot(i + a, vec3(12.9898, 78.233, 37.719))) * 4375.5453)
  return mix(mix(mix(R3(vec3(0,0,0)), R3(vec3(1,0,0)), f.x), mix(R3(vec3(0,1,0)), R3(vec3(1,1,0)), f.x), f.y), mix(mix(R3(vec3(0,0,1)), R3(vec3(1,0,1)), f.x), mix(R3(vec3(0,1,1)), R3(vec3(1,1,1)), f.x), f.y), f.z); }`;

function material(THREE, uniforms, { head, normal, place }, dither) {
  const m = new THREE.MeshLambertMaterial({ emissive: 0x05070c });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = head + s.vertexShader.replace('#include <beginnormal_vertex>', normal).replace('#include <begin_vertex>', place);
    s.fragmentShader = `varying vec3 vTint; varying float vShow;${dither ? LEAVES : ''}\n` + s.fragmentShader.replace('#include <color_fragment>', `diffuseColor.rgb *= vTint;${dither ? '\n  diffuseColor.rgb *= 1. + vLeaf.w * (.5 * speck(vLeaf.xyz * 2.6) + .5 * speck(vLeaf.xyz * 6.) - .5);\n  if (vShow < .999 && vShow <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;' : ''}`);
  };
  m.customProgramCacheKey = () => (dither ? 'trees-near' : 'trees-plain'); return m;
}

// @sec: factory
export function createTrees({ THREE, parent, world, quality = 'med', now = () => performance.now() / 1000 /* never starts over: a tree remembers when it was set down */ }) {
  let Q = QUALITY[quality] || QUALITY.med, planted = null;
  const group = new THREE.Group(); group.name = 'dress-trees'; group.userData.stats = () => api.stats(); parent.add(group); // the city playground finds it by name (play/pair.js)
  const U = {
    uShape: { value: LOOK.map(({ shape: s }) => new THREE.Vector4(s[1], s[2], s[3], s[4])) }, uFoot: { value: LOOK.map((k) => k.shape[0]) }, uLeaf: { value: LOOK.map((k) => new THREE.Vector3(...k.leaf)) }, uBark: { value: LOOK.map((k) => new THREE.Vector3(...k.bark)) },
    uReach: { value: Q.reach }, uNear: { value: 0 }, uGrow: { value: 1 }, uNow: { value: 0 }, uWave: { value: 0 }, uWind: { value: new THREE.Vector2() },
  };
  const nearMat = material(THREE, U, NEAR, true), plainMat = material(THREE, U, PLAIN, false), fine = plainModel(THREE, 6, true), rough = plainModel(THREE, 5, false);
  const close = KINDS.map((name, k) => {
    const g = modelOf(THREE, k), cap = QUALITY.high.most; for (const n of ['aTree', 'aMore']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0; const mesh = new THREE.Mesh(g, nearMat); mesh.name = `tree-${name}`; mesh.frustumCulled = false; mesh.visible = false; group.add(mesh); return mesh;
  });

  /* squares: { x0, z0, ids: its trees, tallest first, done: how many of them were looked at, n: how many stand, upto[]: how many stood after each one looked at, tree, more: their numbers, mesh } */
  const cells = new Map(), key = (a, b) => a * 100003 + b;
  function open(T) {
    for (const c of cells.values()) drop(c); cells.clear(); planted = T; if (!T) return;
    const { x, z, h } = T.list; for (let i = 0; i < x.length; i++) { const a = Math.floor(x[i] / CELL), b = Math.floor(z[i] / CELL), k = key(a, b); let c = cells.get(k); if (!c) cells.set(k, c = { x0: a * CELL, z0: b * CELL, ids: [], done: 0, n: 0, mesh: null }); c.ids.push(i); }
    for (const c of cells.values()) c.ids.sort((i, j) => h[j] - h[i] || i - j);
  }
  const span = (h) => Q.reach * clamp(h / 12, LEAST, TALLEST);
  /// How many of a square's trees can be seen from `d` metres away: the first so many.
  function wanted(c, d) { const h = planted.list.h; let a = 0, b = c.ids.length; while (a < b) { const m = (a + b) >> 1; if (span(h[c.ids[m]]) > d) a = m + 1; else b = m; } return a; }
  function away(c, e) { return Math.hypot(Math.max(c.x0 - e.x, 0, e.x - c.x0 - CELL), Math.max(c.z0 - e.z, 0, e.z - c.z0 - CELL)); }
  function start(c) {
    const n = c.ids.length; c.tree = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); c.more = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); c.upto = new Uint16Array(n + 1); c.lo = 1e9; c.hi = -1e9;
    const geo = (model) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', model.attributes.position); g.setAttribute('normal', model.attributes.normal); g.setAttribute('aTree', c.tree); g.setAttribute('aMore', c.more); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x0 + CELL / 2, 0, c.z0 + CELL / 2), 1); return g; };
    c.fine = geo(fine); c.rough = geo(rough); c.mesh = new THREE.Mesh(c.rough, plainMat); c.mesh.matrixAutoUpdate = false; c.mesh.name = 'trees'; group.add(c.mesh);
  }
  function drop(c) { if (!c.mesh) return; group.remove(c.mesh); for (const g of [c.fine, c.rough]) { g.deleteAttribute('position'); g.deleteAttribute('normal'); g.dispose(); } c.mesh = c.fine = c.rough = c.tree = c.more = null; c.done = c.n = 0; }
  function plant(c, t) { // the square's next tree
    const i = c.ids[c.done], s = planted.spot(i);
    if (s) {
      const [x, y, z, h, r] = s, named = planted.kind(i) ?? guessKind(x, z, h, r, planted.crowd(i)), kind = named === BUSH && h > 4 ? BROAD : named, k = c.n * 4; // a tall bush is a small tree
      c.tree.array.set([x, y * VIEW_EX, z, h], k); c.more.array.set([kind === COLUMN ? Math.min(r, h * .16) : r, kind, hash(i, 3), t], k); c.n++; c.lo = Math.min(c.lo, y); c.hi = Math.max(c.hi, y + h);
    }
    c.upto[++c.done] = c.n;
  }

  const last = { x: 1e9, y: 0, z: 0 }, wish = []; let stale = true, clock = 0, grownAt = 0;
  function closeUp(e) { // which trees get the detailed model
    const found = [], R = Q.near + 10;
    if (e.y < 1e8) for (const c of cells.values()) if (c.n && away(c, e) < R) for (let k = 0, A = c.tree.array; k < c.n; k++) { const d = Math.hypot(A[k * 4] - e.x, A[k * 4 + 1] - e.y, A[k * 4 + 2] - e.z); if (d < R) found.push([d, c, k]); }
    found.sort((a, b) => a[0] - b[0]); const count = new Uint16Array(KINDS.length), n = Math.min(found.length, Q.most);
    for (let i = 0; i < n; i++) { const [, c, k] = found[i], kind = c.more.array[k * 4 + 1], g = close[kind].geometry, j = count[kind]++; for (const [name, a] of [['aTree', c.tree.array], ['aMore', c.more.array]]) for (let q = 0; q < 4; q++) g.attributes[name].array[j * 4 + q] = a[k * 4 + q]; }
    close.forEach((m, k) => { m.geometry.instanceCount = count[k]; m.visible = count[k] > 0; if (count[k]) for (const a of ['aTree', 'aMore']) { const b = m.geometry.attributes[a]; b.clearUpdateRanges ? (b.clearUpdateRanges(), b.addUpdateRange(0, count[k] * 4)) : b.updateRange.count = count[k] * 4; b.needsUpdate = true; } });
    return found.length > n ? found[n][0] - 10 : Q.near; // with too many of them the change moves closer: a tree without its detailed model keeps the plain one
  }
  let edge = 0;
  const api = {
    group,
    /// eye: the camera in drawn space. high: its height over the ground, m. Returns true while there is something left to do or still growing.
    update(eye, high = 0) {
      const t = now(), dt = clamp(t - clock, 0, .1); clock = t; if (planted !== world.trees) { open(world.trees); stale = true; } if (!planted) return false;
      U.uNow.value = t; U.uWave.value = t % 1000; U.uGrow.value = 1 - smooth(HIGH[0], HIGH[1], high); wish.length = 0;
      for (const c of cells.values()) {
        const flat = away(c, eye), d = Math.hypot(flat, high * .8), full = d < Q.near + CELL / 2 ? c.ids.length : wanted(c, d), ahead = d < Q.near + CELL / 2 ? c.ids.length : wanted(c, Math.max(0, d - 60)); // 60 m ahead of time
        if (!ahead) { if (c.mesh) { if (d > Q.reach * TALLEST * 1.25) drop(c); else c.mesh.visible = false; } continue; }
        if (c.done < ahead) wish.push([d, c, ahead]);
        if (!c.mesh) continue;
        const g = d < SOFT ? c.fine : c.rough; if (c.mesh.geometry !== g) c.mesh.geometry = g; g.instanceCount = Math.min(c.upto[Math.min(full, c.done)], c.sent || 0); c.mesh.visible = g.instanceCount > 0;
      }
      wish.sort((a, b) => a[0] - b[0]); const stop = performance.now() + Math.max(Q.work, dt * 120);
      for (const [, c, upto] of wish) {
        if (!c.mesh) start(c); const n0 = c.n; do { for (let k = 0; k < 8 && c.done < upto; k++) plant(c, t); } while (c.done < upto && performance.now() < stop);
        if (c.n > n0) { // the new ones start growing now
          c.tree.needsUpdate = c.more.needsUpdate = true; c.sent = c.n; stale = true; grownAt = t + GROW + .1;
          const y = (c.lo + c.hi) / 2 * VIEW_EX, s = c.fine.boundingSphere; s.center.y = y; s.radius = Math.hypot(CELL * .72 + 9, (c.hi - c.lo) / 2 * VIEW_EX); c.rough.boundingSphere.copy(s);
        }
        if (performance.now() >= stop) break;
      }
      const moved = Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z); let want = edge;
      if (moved > 5 || stale) { want = edge = closeUp(eye); last.x = eye.x; last.y = eye.y; last.z = eye.z; stale = false; }
      const v = U.uNear; v.value = want < v.value ? want : Math.min(want, v.value + dt * 40); // outward slowly, so nothing jumps
      return wish.length > 0 || v.value < want || t < grownAt;
    },
    wind(w) { U.uWind.value.set(w.wx, w.wz); },
    setQuality(name) { Q = QUALITY[name] || Q; U.uReach.value = Q.reach; stale = true; },
    stats() { let plain = 0, squares = 0, tris = 0; for (const c of cells.values()) if (c.mesh && c.mesh.visible) { squares++; const n = c.mesh.geometry.instanceCount; plain += n; tris += n * c.mesh.geometry.attributes.position.count / 3; } const kinds = Object.fromEntries(close.map((m, k) => [KINDS[k], m.geometry.instanceCount])); return { plain, squares, tris, close: close.reduce((s, m) => s + m.geometry.instanceCount, 0), closeTris: close.reduce((s, m) => s + m.geometry.instanceCount * m.geometry.attributes.position.count / 3, 0), kinds, left: wish.length, edge: U.uNear.value }; },
    dispose() { open(null); parent.remove(group); for (const m of close) m.geometry.dispose(); for (const x of [fine, rough, nearMat, plainMat]) x.dispose(); },
  };
  return api;
}
