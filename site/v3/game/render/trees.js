/* The vegetation of the laser city: every measured tree at every height and distance, in nine kinds. Its trunks are solid (trunkOf, world/hard.js), crowns and bushes are not.
     const greens = createTrees({ THREE, parent, world, quality });  greens.update(eye, camera) once a frame -> true while something is still to be built or fading in
   world.trees = { stand } (made ahead of time by spikes/pointcloud/trees_stand.mjs, see readStand) or plantTrees() of city/laser.js. eye = the camera in drawn space.
   How much of a tree is drawn follows from its size on the screen, and nothing is switched where one could see it (the idea of Nanite, with what a phone's browser can do):
   1. Close: lumps of leaves with 80 faces. With distance their fine corners slide into the plane of the 20 faces of the next model, which then takes over exactly the same shape.
   2. Farther: those 20-faced lumps, dissolving into the plain body below them.
   3. Plain: one body of revolution with the kind's outline. Farther still a flat outline of it that faces the camera, 5 triangles.
   4. When a tree is only a few pixels wide, fewer and fewer are drawn. In a wood the ones left grow so that together they cover the same area: from any height a wood stays as full
      as it is, but never out to a street (ROOM): a tree beside one covers the same bit of it at every zoom. A street tree just gets too small to see, so it never hides the colours of the streets.
   Under the trees of a wood grow ferns, grass and low bushes, near the camera only: they come up from nothing over the last third of the way.
   In a level that carpet reaches four times as far, each plant with a distance of its own: the low ones go first, the shrubs last. Trees in the open cover for each other as in a wood, a little,
   and everything moves with the ground it stands on, which is coarser far away (SEAT in farground.js).
   Every tree has its own distance at which it goes, known beforehand. The squares keep theirs sorted by it, so what is needed is always the first so many: one number a square. */
import { VIEW_EX } from './scale.js';
import { SEAT } from './farground.js';

/// lumps: up to here the finest model, plain: from here on the plain one, most: close trees at most, in the whole circle: more than stand anywhere within `plain` metres (a test counts them), or big plain crowns would hang over the streets beside a wood. flat: from here on the outline. hold: a tree w metres wide (see sizeOf) is drawn in full up to w * hold metres. under: how far the undergrowth goes. All in metres.
export const QUALITY = { low: { lumps: 55, plain: 240, most: 2400, flat: 450, hold: 190, under: 70 }, med: { lumps: 90, plain: 400, most: 5000, flat: 750, hold: 320, under: 110 }, high: { lumps: 130, plain: 550, most: 8000, flat: 1050, hold: 450, under: 150 } };
const CELL = 400, WIDE = 1600, SPLIT = 12; // m: a square, and the larger ones for the trees that are seen from far (sizeOf / sqrt(rank) over SPLIT)
const PATIENCE = 600, UNSEEN = 6;         // pictures the trees wait for their shaders at most, and for the first sign that somebody makes them ahead
const APPEAR = 1.2;                        // s in which the finished vegetation comes up, once a visit
const OPEN = 1.5, CARPET = 4;               // in a level: how much longer trees in the open are drawn than in the city, how many times `under` its undergrowth reaches
export const LUSH = 1.12, WIDEN = 1.15, RISE = .55; // in a wood: crowns close up a little; how the ones that stay grow in width and height with distance (see grown)

/// How far (m) it is at least from a tree of a wood to the edge of the next street, by class. It grows no wider than that, and in height no more than half of it. Three bits, worked out once: they go beside the kind.
export const ROOM = [0, 4, 9, 16, 26, 40, 65, 100];
const roomOf = (d) => { let k = 0; while (k < ROOM.length - 1 && d >= ROOM[k + 1]) k++; return k; };

export const KINDS = ['broad', 'airy', 'gum', 'cypress', 'conifer', 'column', 'palm', 'plum', 'bush', 'oak', 'foothill_pine', 'chaparral', 'redwood'];
const [BROAD, AIRY, GUM, CYPRESS, CONIFER, COLUMN, PALM, PLUM, BUSH, OAK, FOOTHILL_PINE, CHAPARRAL, REDWOOD] = KINDS.keys();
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
  // California native parametric growth grammars (oak, foothill pine, chaparral, coast redwood)
  { leaf: [0.072, 0.112, 0.044], bark: [.11, .085, .065], shape: [.22, .44, 1.04, .84, .88] },
  { leaf: [0.068, 0.115, 0.068], bark: [.15, .105, .075], shape: [.32, .50, .84, .86, .56] },
  { leaf: [0.092, 0.112, 0.056], bark: [.13, .10, .075], shape: [.00, .26, 1.05, .74, .66] },
  { leaf: [0.036, 0.088, 0.048], bark: [.225, .084, .045], shape: [.34, .54, .92, .88, .44] },
  // the undergrowth; it has no plain model. bark: here the blossoms
  { leaf: [0.090, 0.200, 0.070], bark: [.10, .09, .05], shape: [0, .3, 1, .8, .6] },
  { leaf: [0.190, 0.230, 0.095], bark: [.10, .09, .05], shape: [0, .3, 1, .8, .6] },
  { leaf: [0.070, 0.150, 0.066], bark: [.52, .30, .40], shape: [0, .3, 1, .8, .6] },
];
/// How thick a trunk is at its foot, in trunk widths (thick() in the shaders), as the models below draw it; 0: a bush, which nobody runs into.
export const TRUNK = [1, 1, 1.15, 1.3, 1.2, 1, .8, 1, 0, 1.35, 1.15, 0, 2.15], SAPLING = 2.5;
/// Its radius (m) for a tree of this kind and height, 0 where there is nothing solid: a tree less than SAPLING metres high gives way.
export const trunkOf = (kind, h) => (h < SAPLING ? 0 : (.07 + .011 * h) * TRUNK[kind]);
/// Where each kind's crown starts, a share of its height.
export const FEET = LOOK.map((k) => k.shape[0]);
const UNDER = ['fern', 'grass', 'shrub'], FERN = KINDS.length, GRASS = FERN + 1, SHRUB = FERN + 2, EACH = 12, KERB = 4.5; // EACH: plants under one tree. KERB: they keep this far from a street, or they stand on the sidewalk (m)
/// How far a plant of the undergrowth is drawn from its middle, in shares of its radius (UNDER; a test compares it with the models), and what a level keeps free beside that, for the wind (m).
export const SPREAD = [1, 1, 1.17], GAP = .25;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 0..1 from two whole numbers. */
const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 2246822519) ^ Math.imul(b + 1, 3266489917); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/** A kind for a tree that is not in the city's list (spikes/pointcloud/tree_kinds.py), from its shape and what stands around it. h, r: height and crown radius (m). crowd: trees on the hectare around it. The same answer on every device. */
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

/// Its width on the screen counts, seen from anywhere: the side of a square as large as the crown (m, drawn). h, r: height and crown radius.
const sizeOf = (h, r) => Math.sqrt(r * h * VIEW_EX);

// @sec: where they stand
const MAGIC = 0x3254544c, MAGIC3 = 0x3354544c, MAGIC4 = 0x3454544c, ROW = 9, ROW4 = 14, X0 = 2000, Z0 = -17000, SPAN = 16384; // "LTT2" (SF) / "LTT3" (any track) / "LTT4" (parametric LiDAR+NAIP)
/** Look at every measured tree: does it stand, and what is it? measured: plantTrees() of city/laser.js. A generator, so that a page can do it in slices; its result is { n, x, z, y (true metres), h, r, kind, wood, room, [foot, taper, rgb] }. */
export function* standing(measured) {
  const N = measured.list.x.length, hasP = !!(measured.list.rgb && measured.list.foot && measured.list.taper);
  const F = () => new Float32Array(N), S = { n: 0, x: F(), z: F(), y: F(), h: F(), r: F(), kind: new Uint8Array(N), wood: new Uint8Array(N), room: new Uint8Array(N), ...(hasP ? { foot: new Uint8Array(N), taper: new Uint8Array(N), rgb: new Uint8Array(N * 3) } : {}) };
  for (let i = 0; i < N; i++) {
    if (i % 32 === 31) yield; const at = measured.spot(i); if (!at) continue;
    const [x, y, z, h, r] = at, crowd = measured.crowd(i), named = measured.kind(i), kind = named ?? guessKind(x, z, h, r, crowd), k = S.n++;
    S.x[k] = x; S.y[k] = y; S.z[k] = z; S.h[k] = h; S.kind[k] = kind === BUSH && h > 4 ? BROAD : kind; S.r[k] = kind === COLUMN ? Math.min(r, h * .16) : r; S.wood[k] = (hasP ? crowd > 20 : named === undefined && crowd > 25) ? 1 : 0; S.room[k] = S.wood[k] ? roomOf(measured.street ? measured.street(x, z) : Infinity) : 0; // a tall bush is a small tree
    if (hasP) { S.foot[k] = measured.list.foot[i]; S.taper[k] = measured.list.taper[i]; S.rgb[k * 3] = measured.list.rgb[i * 3]; S.rgb[k * 3 + 1] = measured.list.rgb[i * 3 + 1]; S.rgb[k * 3 + 2] = measured.list.rgb[i * 3 + 2]; }
  }
  return S;
}
/** The same, packed: squares of 256 m one after the other, inside them from north to south; every column of numbers by itself, which gzip likes. anywhere: a level's trees, which carry their own corner (LTT3, or LTT4 with foliage colours); the city's must lie in its square. */
export function packStand(S, anywhere = !!S.rgb) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < S.n; i++) {
    if (S.x[i] < minX) minX = S.x[i]; if (S.x[i] > maxX) maxX = S.x[i];
    if (S.z[i] < minZ) minZ = S.z[i]; if (S.z[i] > maxZ) maxZ = S.z[i];
    if (S.y[i] < minY) minY = S.y[i]; if (S.y[i] > maxY) maxY = S.y[i];
  }
  const use4 = S.n > 0 && !!(S.rgb && S.foot && S.taper);
  const use3 = use4 || (S.n > 0 && (minX < X0 || minZ < Z0 || maxX > X0 + SPAN - 1 || maxZ > Z0 + SPAN - 1 || minY < -3000 || maxY > 3000));
  if (use3 && !anywhere) throw new Error(`standing trees: one is outside of the square, within ${minX}, ${minZ} to ${maxX}, ${maxZ}`);
  const bx0 = use3 ? Math.floor(minX) : X0, bz0 = use3 ? Math.floor(minZ) : Z0, by0 = use3 ? Math.floor(minY) : 0;
  const span = Math.max(1, maxX - bx0, maxZ - bz0);
  const xyQ = use3 ? Math.max(0.25, Math.ceil((span / 65500) * 4) / 4) : 0.25;
  const hdr = use3 ? 24 : 8, row = use4 ? ROW4 : ROW;
  const key = (i) => Math.floor((S.x[i] - bx0) / 256) * 4096 + Math.floor((S.z[i] - bz0) / 256), ids = Array.from({ length: S.n }, (_, i) => i).sort((a, b) => key(a) - key(b) || S.z[a] - S.z[b] || S.x[a] - S.x[b]);
  const out = new Uint8Array(hdr + S.n * row), dv = new DataView(out.buffer);
  dv.setUint32(0, use4 ? MAGIC4 : use3 ? MAGIC3 : MAGIC, true); dv.setUint32(4, S.n, true);
  if (use3) { dv.setFloat32(8, bx0, true); dv.setFloat32(12, bz0, true); dv.setFloat32(16, xyQ, true); dv.setFloat32(20, by0, true); }
  let px = 0, pz = 0, py = 0;
  const put = (c, k, v) => { out[hdr + c * S.n + k] = v & 255; };
  ids.forEach((i, k) => {
    const x = Math.round((S.x[i] - bx0) / xyQ), z = Math.round((S.z[i] - bz0) / xyQ), y = Math.round((S.y[i] - by0) * 10), dx = x - px, dz = z - pz, dy = y - py; px = x; pz = z; py = y; // differences, wrapping round at 65,536
    put(0, k, dx); put(1, k, dx >> 8); put(2, k, dz); put(3, k, dz >> 8); put(4, k, dy); put(5, k, dy >> 8); put(6, k, Math.min(255, Math.round(S.h[i] * 4))); put(7, k, Math.min(255, Math.round(S.r[i] * 25))); put(8, k, S.kind[i] | S.room[i] << 4 | S.wood[i] << 7);
    if (use4) { put(9, k, S.foot[i]); put(10, k, S.taper[i]); put(11, k, S.rgb[i * 3]); put(12, k, S.rgb[i * 3 + 1]); put(13, k, S.rgb[i * 3 + 2]); }
  }); return out;
}
/** Calls fn(x, z, kind, height) for every tree of that file, the same numbers as readStand() gives, and keeps nothing. */
export function eachTree(buffer, fn) {
  const { u8, n, hdr, x0, z0, q } = standHead(buffer), at = (c, k) => u8[hdr + c * n + k]; let x = 0, z = 0;
  for (let k = 0; k < n; k++) { x = x + (at(0, k) | at(1, k) << 8) & 65535; z = z + (at(2, k) | at(3, k) << 8) & 65535; fn(Math.fround(x0 + x * q), Math.fround(z0 + z * q), at(8, k) & 15, at(6, k) / 4); }
}
/// The beginning of the file: how many trees, where the columns begin, the corner and the steps of the places.
function standHead(buffer) {
  const u8 = new Uint8Array(buffer), dv = new DataView(buffer), magic = u8.length >= 8 ? dv.getUint32(0, true) : 0;
  const is4 = magic === MAGIC4, is3 = is4 || magic === MAGIC3, hdr = is3 ? 24 : 8, row = is4 ? ROW4 : ROW, n = u8.length > hdr ? dv.getUint32(4, true) : 0;
  if (!n || (magic !== MAGIC && !is3) || u8.length !== hdr + n * row) throw new Error('standing trees: not the right file');
  return { u8, n, hdr, is4, x0: is3 ? dv.getFloat32(8, true) : X0, z0: is3 ? dv.getFloat32(12, true) : Z0, q: is3 ? dv.getFloat32(16, true) : 0.25, y0: is3 ? dv.getFloat32(20, true) : 0 };
}
export function readStand(buffer) {
  const { u8, n, hdr, is4, x0: bx0, z0: bz0, q: xyQ, y0: by0 } = standHead(buffer);
  const F = () => new Float32Array(n), S = { n, x: F(), z: F(), y: F(), h: F(), r: F(), kind: new Uint8Array(n), wood: new Uint8Array(n), room: new Uint8Array(n), ...(is4 ? { foot: new Uint8Array(n), taper: new Uint8Array(n), rgb: new Uint8Array(n * 3) } : {}) }, at = (c, k) => u8[hdr + c * n + k]; let x = 0, y = 0, z = 0;
  for (let k = 0; k < n; k++) {
    x = x + (at(0, k) | at(1, k) << 8) & 65535; z = z + (at(2, k) | at(3, k) << 8) & 65535; y = y + (at(4, k) | at(5, k) << 8) & 65535; const b = at(8, k); if ((b & 15) >= KINDS.length) throw new Error('standing trees: no such kind');
    S.x[k] = bx0 + x * xyQ; S.z[k] = bz0 + z * xyQ; S.y[k] = by0 + (y > 32767 ? y - 65536 : y) / 10; S.h[k] = at(6, k) / 4; S.r[k] = at(7, k) / 25; S.kind[k] = b & 15; S.room[k] = b >> 4 & 7; S.wood[k] = b >> 7;
    if (is4) { S.foot[k] = at(9, k); S.taper[k] = at(10, k); S.rgb[k * 3] = at(11, k); S.rgb[k * 3 + 1] = at(12, k); S.rgb[k * 3 + 2] = at(13, k); }
  }
  return S;
}

// @sec: models. Height 1, crown radius 1; aLimb holds what does not follow the crown: x and z of the trunk and boughs in trunk widths, and the height of a lump over its middle, which on a tall slim tree is stretched less than the tree
/* fine: every face of a lump is cut in four. aTo, aToN: where a corner goes, and how it is turned and shaded there, when it slides into the coarse model: exactly onto that one's faces. */
function builder(fine) {
  const P = [], N = [], L = [], S = [], T = [], TN = [], O = [0, 0, 0]; // position, normal, limb, [shade, 1 = bark], the coarse [x, z, lift], the coarse [normal, shade]
  const tri = (a, b, c, n, la, lb, lc, sa, sb, sc, bark, to = null) => {
    P.push(...a, ...b, ...c); for (const q of n) N.push(...q); L.push(...la, ...lb, ...lc); S.push(sa, bark, sb, bark, sc, bark);
    if (fine) [[a, la, sa], [b, lb, sb], [c, lc, sc]].forEach(([p, l, s], i) => { if (to) { T.push(...to.at[i]); TN.push(...to.n, to.dim[i]); } else { T.push(p[0], p[2], l[2]); TN.push(...n[i], s); } });
  };
  return {
    /// A lump of leaves: a rough ball. Darker below, where the light does not reach.
    ball(THREE, x, y, z, rx, ry, rough = .16, seed = 1) {
      const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position.array, big = 1.1, dir = [], v = [], len = (q) => Math.hypot(...q), mid3 = (a, b, c) => [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      const swell = (q, k) => { const l = len(q), u = q.map((c) => c / l), t = big * (1 + k * (2 * hash(Math.round(u[0] * 99) * 7 + seed, Math.round(u[1] * 99) * 131 + Math.round(u[2] * 99)) - 1)); return u.map((c) => c * t); };
      for (let i = 0; i < p.length; i += 3) { dir.push([p[i], p[i + 1], p[i + 2]]); v.push(swell(dir.at(-1), rough)); }
      const at = (q) => [x + q[0] * rx, y, z + q[2] * rx], up = (q) => [0, 0, q[1] * ry]; g.dispose();
      for (let i = 0; i < v.length; i += 3) {
        const [a, b, c] = [v[i], v[i + 1], v[i + 2]], n = mid3(a, b, c), some = .12 * hash(i, seed), dim = (q) => .76 + .3 * q[1] + some; // the face's own direction, so it reads as a facet
        if (!fine) { tri(at(a), at(b), at(c), [n, n, n], up(a), up(b), up(c), dim(a), dim(b), dim(c), 0); continue; }
        const half = (j, k) => ({ q: swell(dir[i + j].map((e, m) => e + dir[i + k][m]), rough * .6), flat: v[i + j].map((e, m) => (e + v[i + k][m]) / 2) }), own = (q) => ({ q, flat: q }), A = own(a), B = own(b), C = own(c), AB = half(0, 1), BC = half(1, 2), CA = half(2, 0);
        for (const [d, e, f] of [[A, AB, CA], [AB, B, BC], [CA, BC, C], [AB, BC, CA]]) { const m = mid3(d.q, e.q, f.q), to = [d, e, f].map(({ flat: q }) => [x + q[0] * rx, z + q[2] * rx, q[1] * ry]); tri(at(d.q), at(e.q), at(f.q), [m, m, m], up(d.q), up(e.q), up(f.q), dim(d.q), dim(e.q), dim(f.q), 0, { at: to, n, dim: [dim(d.flat), dim(e.flat), dim(f.flat)] }); }
      }
    },
    /// Trunk or bough between two points, `wide` trunk widths thick at its foot and `tip` at its end.
    limb(a, b, wide = 1, tip = .6, sides = 5) {
      for (let i = 0; i < sides; i++) {
        const u = i * 2 * Math.PI / sides, v = (i + 1) * 2 * Math.PI / sides, A = [Math.cos(u), Math.sin(u)], B = [Math.cos(v), Math.sin(v)], nA = [A[0], 0, A[1]], nB = [B[0], 0, B[1]], m = (q, k) => [q[0] * k, q[1] * k, 0];
        tri(a, b, b, [nA, nB, nA], m(A, wide), m(B, tip), m(A, tip), .8, 1.05, 1.05, 1); tri(a, a, b, [nA, nB, nB], m(A, wide), m(B, wide), m(B, tip), .8, .8, 1.05, 1);
      }
    },
    /// Two faces back to back, for leaves that are seen from both sides.
    leaf(a, b, c, sa, sb, sc, bark = 0) { tri(a, b, c, [[0, 1, 0], [0, 1, 0], [0, 1, 0]], O, O, O, sa, sb, sc, bark); tri(a, c, b, [[0, .6, 0], [0, .6, 0], [0, .6, 0]], O, O, O, sa * .7, sc * .7, sb * .7, bark); },
    /// A skirt of leaves: a cone with a ragged edge.
    skirt(y0, y1, r, sides, seed) {
      const rim = Array.from({ length: sides }, (_, i) => { const a = (i + .3 * hash(i, seed)) * 2 * Math.PI / sides, k = r * (.82 + .26 * hash(i, seed + 3)); return [Math.cos(a) * k, y0 + .05 * (hash(i, seed + 7) - .5), Math.sin(a) * k]; }), top = [0, y1, 0], low = [0, y0 + (y1 - y0) * .25, 0];
      for (let i = 0; i < sides; i++) { const a = rim[i], b = rim[(i + 1) % sides], n = [(a[0] + b[0]) / 2 / r, .55, (a[2] + b[2]) / 2 / r]; tri(a, top, b, [n, n, n], O, O, O, .72, 1.08, .72, 0); const d = [n[0] * .3, -1, n[2] * .3]; tri(a, b, low, [d, d, d], O, O, O, .5, .5, .4, 0); }
    },
    /// The same, looser: a more ragged edge, and it may hang off the middle by ox, oz. For redwoods.
    drape(y0, y1, r, sides, seed, ox = 0, oz = 0) {
      const rim = Array.from({ length: sides }, (_, i) => { const a = (i + .35 * hash(i, seed)) * 2 * Math.PI / sides, k = r * (.76 + .38 * hash(i, seed + 3)); return [ox + Math.cos(a) * k, y0 + .06 * (hash(i, seed + 7) - .5), oz + Math.sin(a) * k]; }), top = [ox * .35, y1, oz * .35], low = [ox * .5, y0 + (y1 - y0) * .28, oz * .5];
      for (let i = 0; i < sides; i++) { const a = rim[i], b = rim[(i + 1) % sides], n = [(a[0] + b[0]) / 2 / Math.max(r, .1), .55, (a[2] + b[2]) / 2 / Math.max(r, .1)]; tri(a, top, b, [n, n, n], O, O, O, .70, 1.08, .70, 0); const d = [n[0] * .3, -1, n[2] * .3]; tri(a, b, low, [d, d, d], O, O, O, .46, .46, .36, 0); }
    },
    done(THREE) { const g = new THREE.InstancedBufferGeometry(); for (const [n, a, k] of [['position', P, 3], ['normal', N, 3], ['aLimb', L, 3], ['aShade', S, 2], ...(fine ? [['aTo', T, 3], ['aToN', TN, 4]] : [])]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); return g; },
  };
}

/** A crown starts where it was measured, not where its kind usually starts: how high a point of the model at height yRel goes. The wood goes with the leaves, or the crown leaves its trunk behind; only its foot stays.
   In words that GLSL and JavaScript both read: the shader and the test use the same line. hasM: 1 when the tree was measured. */
export const CROWN_AT = 'clamp(yRel + hasM * (measured - usual) * .55 * smoothstep(.02, .38, yRel), -.04, 1.08)';
const FOOT = [0, -.04, 0]; // a trunk goes a little into the ground, which may slope
/// The model of a kind made of lumps, fine or coarse. wild: for a level, where a crown may start higher than its kind's usually does, so a trunk that the leaves hide in the city must be longer.
export function modelOf(THREE, kind, fine, wild = false) {
  const m = builder(fine), ball = (...a) => m.ball(THREE, ...a), boughs = (y0, from, wide, list, seed, rough) => list.forEach(([x, y, z, r, t], i) => { m.limb([from[0], y0 ?? y - from[2], from[1]], [x * .8, y - .02, z * .8], wide, .22, 3); ball(x, y, z, r, t, rough, seed + i); });
  if (kind === BROAD || kind === PLUM) { // one dense round head on a short trunk
    m.limb(FOOT, [0, .5, 0]); ball(0, .62, 0, .8, .3, .14, 3 + kind); ball(.4, .56, .24, .52, .2, .2, 5); ball(-.44, .6, -.2, .52, .21, .2, 7); ball(.05, .8, -.12, .52, .2, .2, 9);
  } else if (kind === AIRY) { // spreading boughs with lumps of leaves and sky between them
    m.limb(FOOT, [0, .42, 0], 1, .8); boughs(.38, [0, 0], .6, [[.62, .62, .1, .4, .15], [-.2, .7, .58, .42, .15], [-.55, .6, -.3, .42, .15], [.2, .72, -.55, .4, .15], [0, .87, 0, .5, .13]], 11, .22);
  } else if (kind === GUM) { // a tall pale trunk, bare for long, lumps of leaves at different heights
    m.limb(FOOT, [.06, .74, .04], 1.15, .5, 6); boughs(null, [.03, .02, .2], .5, [[.5, .5, .1, .34, .08], [-.5, .6, -.12, .38, .085], [.2, .67, -.5, .4, .085], [-.16, .72, .48, .42, .09], [.46, .78, .2, .4, .085], [-.36, .84, -.1, .42, .085], [.06, .93, 0, .42, .075]], 21, .24);
  } else if (kind === CYPRESS) { // Monterey cypress: dark flat plates, wide at the top
    m.limb(FOOT, [.08, .7, 0], 1.3, .6); boughs(null, [.04, 0, .16], .55, [[.34, .52, .1, .44, .06], [-.4, .62, .14, .5, .065], [.3, .74, -.24, .62, .07], [-.16, .82, .2, .68, .075], [.08, .925, 0, .56, .075]], 31, .2);
  } else if (kind === CONIFER) { m.limb(FOOT, [0, .5, 0], 1.2, .5); [[.1, .4, 1], [.25, .56, .84], [.4, .7, .67], [.55, .84, .5], [.7, 1, .34]].forEach(([a, b, r], i) => m.skirt(a, b, r, 9, 41 + i));
  } else if (kind === COLUMN) { m.limb(FOOT, [0, wild ? .34 : .2, 0]); ball(0, .34, 0, .95, .3, .12, 51); ball(.05, .62, 0, .82, .3, .12, 53); ball(0, .84, 0, .5, .16, .1, 55);
  } else if (kind === PALM) { // a head of drooping fronds
    m.limb(FOOT, [0, .86, 0], .8, .75, 6);
    for (let i = 0; i < 15; i++) {
      const a = i * 2.39996, up = i / 14, c = Math.cos(a), s = Math.sin(a), at = (d, y, w) => [c * d - s * w, y, s * d + c * w], root = .86 + .02 * up, mid = root + .02 + .1 * up, tip = root - .13 + .2 * up, r = 1 - .3 * up;
      m.leaf(at(.04, root, 0), at(.55 * r, mid, .13), at(.55 * r, mid, -.13), .6, 1, 1); m.leaf(at(r, tip, 0), at(.55 * r, mid, -.13), at(.55 * r, mid, .13), .85, 1, 1);
    }
  } else if (kind === FERN || kind === GRASS) { // arching fronds; thin blades
    const n = kind === FERN ? 8 : 9, w = kind === FERN ? .17 : .06;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, k = .7 + .3 * hash(i, kind), c = Math.cos(a), s = Math.sin(a), at = (d, y, q) => [c * d - s * q, y, s * d + c * q];
      if (kind === GRASS) { m.leaf(at(.12, -.05, -w), at(.12, -.05, w), at(.2 + .75 * hash(i, 71), k, 0), .5, .5, 1.1); continue; }
      m.leaf(at(.03, 0, 0), at(.55 * k, .85 * k, w), at(.55 * k, .85 * k, -w), .5, 1, 1); m.leaf(at(k, .5 * k, 0), at(.55 * k, .85 * k, -w), at(.55 * k, .85 * k, w), .85, 1, 1);
    }
  } else if (kind === OAK) { // gnarled California live / blue oak: crooked low-splitting trunk, spreading limbs, irregular multi-lobe organic crown
    m.limb(FOOT, [.08, .28, -.04], 1.35, .95, 6);
    m.limb([.08, .28, -.04], [.36, .54, .22], .78, .32, 4); m.limb([.08, .28, -.04], [-.34, .56, -.16], .75, .30, 4);
    m.limb([.08, .28, -.04], [-.08, .62, .34], .62, .26, 4); m.limb([.08, .28, -.04], [.14, .60, -.36], .58, .24, 4);
    ball(.56, .62, .26, .48, .22, .26, 91); ball(-.54, .64, -.22, .50, .23, .26, 93);
    ball(-.14, .70, .52, .46, .21, .25, 95); ball(.22, .68, -.50, .44, .22, .25, 97);
    ball(.06, .84, .04, .54, .22, .24, 99); ball(-.28, .78, .22, .40, .19, .26, 101);
    ball(.30, .76, -.18, .38, .18, .26, 103); ball(.0, .52, .08, .34, .16, .22, 105);
  } else if (kind === FOOTHILL_PINE) { // California gray / foothill pine: tall leaning trunk, open tufted boughs with daylight between clusters
    m.limb(FOOT, [.10, .44, .05], 1.15, .75, 6); m.limb([.10, .44, .05], [-.04, .82, -.06], .72, .28, 5);
    boughs(null, [.04, .02, .16], .42, [
      [.54, .52, .22, .38, .11], [-.50, .58, -.26, .42, .12], [.22, .66, -.52, .38, .11],
      [-.26, .72, .46, .40, .12], [.44, .78, -.10, .34, .11], [-.34, .85, -.08, .34, .11], [.02, .94, .04, .32, .12],
    ], 111, .28);
  } else if (kind === CHAPARRAL) { // California chaparral / coastal sage scrub: zero bare trunk, multi-stemmed gnarled woody base & sprawling ragged clusters
    m.limb(FOOT, [.22, .24, .14], .45, .18, 3); m.limb(FOOT, [-.24, .26, -.12], .42, .16, 3); m.limb(FOOT, [-.06, .28, .24], .38, .16, 3);
    ball(.34, .34, .24, .52, .34, .28, 121); ball(-.38, .38, -.22, .50, .36, .28, 123);
    ball(-.14, .44, .38, .46, .34, .28, 125); ball(.24, .42, -.34, .44, .32, .28, 127);
    ball(.02, .62, .02, .54, .36, .26, 129); ball(-.18, .54, -.04, .38, .28, .28, 131);
  } else if (kind === REDWOOD) { // California coast redwood (Sequoia sempervirens): towering buttressed cinnamon-red cathedral trunk, bare lower third, ragged layered feathery evergreen bough tiers
    m.limb([0, -.08, 0], [0, .20, 0], 2.15, 1.28, 8);
    m.limb([0, .20, 0], [.012, .64, -.01], 1.28, .66, 7);
    m.limb([.012, .64, -.01], [0, .96, 0], .66, .14, 5);
    // Stubby dark shadow limbs right beneath the lowest canopy skirt
    m.limb([0, .30, 0], [.38, .28, .16], .34, .12, 3); m.limb([0, .34, 0], [-.34, .32, -.20], .30, .11, 3);
    // 9 staggered, asymmetric, ragged drooping redwood bough skirts from y=0.29 to spire at 1.03
    [
      [.29, .45, 1.04, 11, .06, -.04], [.37, .53, .98, 11, -.07, .05], [.46, .62, .90, 10, .05, .06],
      [.54, .70, .82, 10, -.06, -.05], [.62, .77, .73, 9, .04, -.04], [.70, .84, .62, 9, -.04, .04],
      [.77, .91, .50, 8, .03, .03], [.84, .97, .38, 8, -.02, -.02], [.90, 1.03, .25, 7, 0, 0],
    ].forEach(([a, b, r, sides, ox, oz], i) => m.drape(a, b, r, sides, 141 + i * 7, ox, oz));
  } else if (kind === SHRUB) { // one lump with blossoms on it
    ball(0, .4, 0, .85, .55, .24, 81); for (let i = 0; i < 7; i++) { const a = i * 2.39996, d = .3 + .5 * hash(i, 83), y = .98 - .5 * d * d, x = Math.cos(a) * d, z = Math.sin(a) * d; m.leaf([x, y + .1, z], [x + .13, y, z + .04], [x - .06, y, z + .13], 1, 1, 1, 1); }
  } else { ball(.1, .42, .1, .72, .5, .2, 61); ball(-.42, .32, -.22, .52, .38, .22, 63); ball(.42, .3, -.36, .46, .34, .2, 65); }
  return m.done(THREE);
}

/// The plain model: a body of revolution bent by the shader into the crown of each kind. position: direction, and which ring (0 foot, 1, 2, 3 top; -1 and -2 the trunk's foot and head).
function plainModel(THREE, sides = 6) {
  const P = [], I = [], ring = (n, k, a0 = 0) => { const at = P.length / 3; for (let i = 0; i < n; i++) P.push(Math.cos((i + a0) * 2 * Math.PI / n), k, Math.sin((i + a0) * 2 * Math.PI / n)); return at; };
  const foot = ring(1, 0), a = ring(sides, 1), b = ring(sides, 2), top = ring(1, 3), t0 = ring(3, -1), t1 = ring(3, -2);
  for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; I.push(foot, a + i, a + j, a + i, b + i, b + j, a + i, b + j, a + j, b + i, top, b + j); }
  for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; I.push(t0 + i, t1 + i, t1 + j, t0 + i, t1 + j, t0 + j); }
  return meshOf(THREE, P, I);
}
/// Its outline, which the shader turns to the camera. position: left or right, and which ring.
const flatModel = (THREE) => meshOf(THREE, [0, 0, 0, -1, 1, 0, 1, 1, 0, -1, 2, 0, 1, 2, 0, 0, 3, 0, -1, -1, 0, 1, -1, 0, 0, -2, 0], [0, 2, 1, 1, 2, 4, 1, 4, 3, 3, 4, 5, 6, 7, 8]);
function meshOf(THREE, P, I) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(P.length).fill(0), 3)); g.setIndex(I); return g; }

// @sec: shaders
/// What the materials are made of. wild: a level outside of the city, whose trees may carry the colour and shape measured from above, stand a little crooked and have dappled leaves and bark.
function look(wild) {
const EXV = VIEW_EX.toFixed(2);
const HEAD = `
attribute vec4 aTree;   // where it stands (drawn space), and its height (m)
attribute vec4 aMore;   // crown radius (1/25 m), kind + 16 in a wood + 32 x its class of ROOM, a number of its own, its rank (0 to 255: the low ones stay longest)
${wild ? `attribute vec4 aTint;   // optional NAIP foliage sRGB (r, g, b, hasTint > 0.5)
attribute vec2 aMorph;  // optional LiDAR crown base foot (0..1) and crown taper/spread (0..1)
attribute float aLow;   // the far ground here minus the real one
${SEAT}vec3 root() { return vec3(aTree.x, aTree.y + seat(aTree.xz, aLow), aTree.z); }
` : ''}uniform vec4 uShape[${LOOK.length}]; uniform vec3 uLeaf[${LOOK.length}]; uniform vec3 uBark[${LOOK.length}]; uniform float uFoot[${LOOK.length}];
uniform float uRoom[8]; uniform float uHold, uLumps, uPlain, uUnder, uBorn, uWave; uniform vec2 uWind;
varying vec3 vTint; varying float vShow; varying vec4 vLeaf; // vLeaf: where on the tree, and how much of the leaf pattern shows
float thick() { return .07 + .011 * aTree.w; }
/* at distance d: how much of the tree there is (0 to 1), and its crown radius and drawn height. In a wood the ones that stay cover for those that went */
float grown(float d, out float R, out float H) {
  R = aMore.x / 25.; H = aTree.w * ${EXV}; float wood = step(15.5, mod(aMore.y, 32.)), full = uHold * sqrt(R * H), end = full / sqrt((aMore.w + 1.) / 256.), far = max(1., d / full); R *= 1. + ${(LUSH - 1).toFixed(2)} * wood;
  if (wood > .5) { float room = uRoom[int(aMore.y / 32. + .01)]; R = min(R * pow(far, ${WIDEN}), max(R, room)); H = min(H * pow(far, ${RISE}), max(H, .5 * room)); return (1. - smoothstep(.8 * end, end, d)) * uBorn; }
${wild ? `  R = min(R * pow(far, ${WIDEN}), min(1.6 * R, R + 2.)); H = min(H * pow(far, ${RISE}), 1.3 * H); return (1. - smoothstep(.75 * end, end, d)) * uBorn;` : '  return (1. - smoothstep(.45 * end, end, d)) * uBorn;'}
}
vec2 turn(vec2 p) { float a = aMore.z / 256. * 6.2831853, c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
${wild ? `vec2 oval(vec2 p) { float q = fract(aMore.z / 256. * 13.7); float sx = .86 + .28 * q; return vec2(p.x * sx, p.y / sx); }
vec2 leanOf() { float q = aMore.z / 256.; float a = fract(q * 23.1) * 6.2831853, m = (fract(q * 41.3) - .5) * .16; return vec2(cos(a), sin(a)) * m; }
void tint(int k, float bark, float shade) {
  float q = aMore.z / 256., v = fract(q * 7.13);
  vec3 base = aTint.w > .5 ? pow(max(aTint.rgb, vec3(.01)), vec3(2.2)) : uLeaf[k];
  vec3 leaf = base * (.82 + .36 * v) * mix(vec3(1.08, 1., .86), vec3(.92, 1., 1.06), fract(q * 31.7));
  vTint = mix(leaf, uBark[k], bark) * shade;
}
` : `void tint(int k, float bark, float shade) { float q = aMore.z / 256., v = fract(q * 7.13); vec3 leaf = uLeaf[k] * (.78 + .44 * v) * mix(vec3(1.12, 1., .8), vec3(.9, 1., 1.1), fract(q * 31.7)); vTint = mix(leaf, uBark[k], bark) * shade; }
`}int kindOf() { return int(mod(aMore.y, 16.) + .5); }
`;
const GONE = 'transformed = vec3(0., -9e3, 0.);';
/// The lumps. fine: with the corners that slide.
const lumps = (fine) => ({
  head: `${HEAD}attribute vec3 aLimb; attribute vec2 aShade;${fine ? ' attribute vec3 aTo; attribute vec4 aToN;' : ''}\n`,
  normal: `int kind = kindOf(); float R, H, far = distance(cameraPosition, aTree.xyz), g = grown(far, R, H);
    ${fine ? 'float k = smoothstep(.55 * uLumps, .97 * uLumps, far); vec3 at = mix(vec3(position.xz, aLimb.z), aTo, k), nn = mix(normal, aToN.xyz, k); float shade = mix(aShade.x, aToN.w, k);' : 'vec3 at = vec3(position.xz, aLimb.z), nn = normal; float shade = aShade.x;'}
    float lift = kind == ${COLUMN} ? H : min(1.92 * sqrt(R * H), 1.3 * H); vec3 objectNormal = normalize(aShade.y > .5 ? nn : nn / vec3(R, lift * .4, R)); objectNormal.xz = turn(objectNormal.xz); tint(kind, aShade.y, shade);`,
  place: `vShow = ${fine ? '1.' : '1. - smoothstep(.8 * uPlain, uPlain, far)'};
${wild ? `    float yRel = position.y;
    float hasM = step(.5, aTint.w);
    float taperScale = mix(1., mix(.76, 1.24, aMorph.y), hasM * smoothstep(.45, .95, yRel) * (1. - aShade.y));
    vec2 xy = turn(oval(at.xy) * R * taperScale + aLimb.xy * thick());
    float measured = aMorph.x, usual = uFoot[kind], yLocal = (${CROWN_AT}) * H + at.z * lift;
    xy += leanOf() * max(0., yLocal);
    vec3 transformed = vec3(xy, yLocal).xzy;
` : `    vec3 transformed = vec3(turn(at.xy * R + aLimb.xy * thick()), position.y * H + at.z * lift).xzy;
`}    float bend = max(0., position.y - .2) * H * (1. - smoothstep(.5 * uPlain, .8 * uPlain, far)); transformed.xz += uWind * .009 * bend * (.6 + .4 * sin(uWave * 2.1 + aTree.x + aTree.z) + .15 * sin(uWave * 5.3 + position.x * 5. + aTree.x));
${wild ? `    vLeaf = vec4(transformed, (1. - aShade.y) * (1. - smoothstep(95., 240., far)));
    if (aShade.y > .5) vLeaf = vec4(transformed, -(1. - smoothstep(25., 95., far)));
` : `    vLeaf = vec4(transformed, (1. - aShade.y) * (1. - smoothstep(25., 70., far)));
`}    transformed = transformed * g + aTree.xyz; if (vShow <= 0. || g <= 0.) ${GONE}`,
});
/// The undergrowth: the lumps' model in metres of its own, growing up out of the ground as one comes near.
const LOW = {
  head: `${HEAD}attribute vec3 aLimb; attribute vec2 aShade;\n`,
  normal: `int kind = kindOf(); float R = aMore.x / 25., H = aTree.w * ${EXV}, far = distance(cameraPosition, aTree.xyz), ${wild ? `end = aMore.w / 255. * ${CARPET.toFixed(1)} * uUnder, g = (1. - smoothstep(.65 * end, end, far)) * uBorn;` : 'g = (1. - smoothstep(.65 * uUnder, uUnder, far)) * uBorn;'}
    vec3 objectNormal = normalize(normal); objectNormal.xz = turn(objectNormal.xz); tint(kind, aShade.y, aShade.x);`,
  place: `vShow = 1.; vLeaf = vec4(0.); vec3 transformed = vec3(turn(position.xz * R), position.y * H + aLimb.z * H).xzy;
    transformed.xz += uWind * .012 * position.y * H * (.6 + .4 * sin(uWave * 2.6 + aTree.x + aTree.z)); transformed = transformed * g + aTree.xyz; if (g <= 0.) ${GONE}`,
};
const RINGS = `vec4 S = uShape[kind]; ${wild ? `float foot = mix(uFoot[kind], aMorph.x, step(.5, aTint.w) * .65);
    float rTop = mix(S.w, mix(.42, 1.05, aMorph.y), step(.5, aTint.w) * .6);
    vec2 at = ring < -.5 ? vec2(ring < -1.5 ? foot + .1 : -.04, 1.) : ring < .5 ? vec2(foot, 0.) : ring < 1.5 ? vec2(max(foot + .08, S.x), S.y) : ring < 2.5 ? vec2(S.z, rTop) : vec2(1., 0.);
` : `float foot = uFoot[kind]; vec2 at = ring < -.5 ? vec2(ring < -1.5 ? foot + .1 : -.04, 1.) : ring < .5 ? vec2(foot, 0.) : ring < 1.5 ? S.xy : ring < 2.5 ? S.zw : vec2(1., 0.);
`}    tint(kind, ring < -.5 ? 1. : 0., ring < -.5 ? .8 : ring < .5 ? .55 : ring < 1.5 ? .82 : 1.02); float up = ring < -.5 ? 0. : ring < .5 ? -1.2 : ring < 1.5 ? -.1 : ring < 2.5 ? .7 : 2.5; vShow = 1.; vLeaf = vec4(0.);`;
/// The plain body. While the lumps are still there it slims away inside them.
const PLAIN = {
  head: HEAD,
  normal: `int kind = kindOf(); float R, H, far = distance(cameraPosition, aTree.xyz), g = grown(far, R, H), ring = position.y; ${RINGS}
    vec2 side = turn(position.xz); vec3 objectNormal = normalize(vec3(ring > -.5 && (ring < .5 || ring > 2.5) ? vec2(0.) : side, up).xzy);`,
  place: `float slim = smoothstep(.7 * uPlain, .8 * uPlain, far); vec3 transformed = vec3(side * (ring < -.5 ? thick() : at.y * R) * slim, at.x * H).xzy * g + aTree.xyz; if (slim <= 0. || g <= 0.) ${GONE}`,
};
/// The outline, facing the camera. Seen from above it becomes as deep as the crown is wide.
const FLAT = {
  head: HEAD,
  normal: `int kind = kindOf(); float R, H, far = distance(cameraPosition, aTree.xyz), g = grown(far, R, H), ring = position.y; ${RINGS}
    vec3 eye = normalize(cameraPosition - aTree.xyz), side = normalize(vec3(eye.z, 0., -eye.x) + vec3(1e-4, 0., 0.)), over = cross(eye, side); float tilt = eye.y;
    vec3 objectNormal = normalize(side * position.x * (ring < -.5 ? .5 : 1.) + vec3(0., up, 0.) + eye * .7);`,
  place: `float deep = ring < -.5 ? 0. : ring < .5 ? -.8 : ring < 1.5 ? -.45 : ring < 2.5 ? .45 : .8;
    vec3 transformed = (side * position.x * (ring < -.5 ? thick() : at.y * R * .95) + vec3(0., at.x * H, 0.) + over * deep * R * abs(tilt)) * g + aTree.xyz; if (g <= 0.) ${GONE}`,
};
return { lumps, LOW, PLAIN, FLAT };
}
const LEAVES = ` varying vec4 vLeaf;
float speck(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); // soft blotches, 0 to 1
#define R3(a) fract(sin(dot(i + a, vec3(12.9898, 78.233, 37.719))) * 4375.5453)
  return mix(mix(mix(R3(vec3(0,0,0)), R3(vec3(1,0,0)), f.x), mix(R3(vec3(0,1,0)), R3(vec3(1,1,0)), f.x), f.y), mix(mix(R3(vec3(0,0,1)), R3(vec3(1,0,1)), f.x), mix(R3(vec3(0,1,1)), R3(vec3(1,1,1)), f.x), f.y), f.z); }`;

function material(THREE, name, uniforms, { head, normal, place }, { leaves = false, dither = false, wild = false } = {}) {
  const m = new THREE.MeshLambertMaterial({ emissive: 0x05070c }); m.name = name; if (wild) { normal = normal.replaceAll('aTree.xyz', 'root()'); place = place.replaceAll('aTree.xyz', 'root()'); }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = head + s.vertexShader.replace('#include <beginnormal_vertex>', normal).replace('#include <begin_vertex>', place);
    s.fragmentShader = `varying vec3 vTint; varying float vShow;${leaves ? LEAVES : ''}\n` + s.fragmentShader.replace('#include <color_fragment>', `diffuseColor.rgb *= vTint;${leaves && !wild ? '\n  if (vLeaf.w > 0.) diffuseColor.rgb *= 1. + vLeaf.w * (.5 * speck(vLeaf.xyz * 2.6) + .5 * speck(vLeaf.xyz * 6.) - .5);' : leaves ? `
  if (vLeaf.w > 0.) {
    float c1 = speck(vLeaf.xyz * 1.9), c2 = speck(vLeaf.xyz * 4.8), c3 = speck(vLeaf.xyz * 10.5);
    float dapple = c1 * .48 + c2 * .34 + c3 * .18;
    float sunTip = smoothstep(.42, .88, dapple) * vLeaf.w;
    diffuseColor.rgb *= mix(1., .64 + .86 * dapple, vLeaf.w);
    diffuseColor.rgb += diffuseColor.rgb * vec3(.34, .30, .10) * sunTip;
  } else if (vLeaf.w < 0.) {
    float barkGrain = speck(vec3(vLeaf.x * 16., vLeaf.y * 1.4, vLeaf.z * 16.)) * .65 + speck(vec3(vLeaf.x * 34., vLeaf.y * 2.8, vLeaf.z * 34.)) * .35;
    diffuseColor.rgb *= mix(1., .62 + .74 * barkGrain, -vLeaf.w);
  }` : ''}${dither ? '\n  if (vShow < .999 && vShow <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;' : ''}`);
  };
  m.customProgramCacheKey = () => name + (wild ? '-wild' : '') + VIEW_EX; return m;
}

// @sec: factory
export function createTrees({ THREE, parent, world, quality = 'med', woods = null, now = () => performance.now() / 1000, touch = null }) { // touch(material): change how they are drawn, before the first picture (overworld_build.js)
  let Q = QUALITY[quality] || QUALITY.med;
  const group = new THREE.Group(); group.name = 'dress-trees'; group.userData.stats = () => api.stats(); parent.add(group); // the city playground finds it by name (play/pair.js)
  const wild = !!(world && world.biome), ground = wild && world.farGround || null, low0 = (x, z) => (ground ? ground.low(x, z) : 0), { lumps, LOW, PLAIN, FLAT } = look(wild);
  const leafColors = LOOK.map((k) => new THREE.Vector3(...k.leaf));
  const barkColors = LOOK.map((k) => new THREE.Vector3(...k.bark));
  if (world && world.biome && world.biome.under) {
    const bu = world.biome.under;
    if (bu.scrub) leafColors[FERN].set(...bu.scrub);
    if (bu.grass) leafColors[GRASS].set(...bu.grass);
    if (bu.shrub) leafColors[SHRUB].set(...bu.shrub);
    if (bu.bloom) barkColors[SHRUB].set(...bu.bloom);
  }
  const U = {
    uShape: { value: LOOK.map(({ shape: s }) => new THREE.Vector4(s[1], s[2], s[3], s[4])) }, uFoot: { value: FEET }, uLeaf: { value: leafColors }, uBark: { value: barkColors },
    uRoom: { value: ROOM.map((m, k) => (k === ROOM.length - 1 ? 1e6 : m)) }, uHold: { value: Q.hold * (wild ? OPEN : 1) }, uLumps: { value: Q.lumps }, uPlain: { value: Q.plain }, uUnder: { value: Q.under }, uBorn: { value: 0 }, uWave: { value: 0 }, uWind: { value: new THREE.Vector2() },
    uRing: ground ? ground.ring : { value: new THREE.Vector4(-1e9, -1e9, 1e9, 1e9) },
  };
  const mats = { fine: material(THREE, 'trees-fine', U, lumps(true), { leaves: true, wild }), lump: material(THREE, 'trees-lumps', U, lumps(false), { leaves: wild, dither: true, wild }), plain: material(THREE, 'trees-plain', U, PLAIN, { wild }), flat: material(THREE, 'trees-flat', U, FLAT, { wild }), low: material(THREE, 'trees-under', U, LOW, { wild }) }; if (touch) Object.values(mats).forEach(touch);
  const plain = plainModel(THREE), flat = flatModel(THREE);
  const put = (g, tree, more, tintA, morphA, lowA) => { g.setAttribute('aTree', tree); g.setAttribute('aMore', more); if (wild) { g.setAttribute('aTint', tintA); g.setAttribute('aMorph', morphA); g.setAttribute('aLow', lowA); } return g; };
  /// Room for so many trees: their numbers, and in a level their colours and shapes (of aMorph two of four: the graphics card takes no fewer than 4 bytes, and a list that is wider in one place than in another has its shaders made twice).
  const rows = (cap) => { const A = THREE.InstancedBufferAttribute; return [new A(new Float32Array(cap * 4), 4), new A(new Uint8Array(cap * 4), 4), ...(wild ? [new A(new Uint8Array(cap * 4), 4, true), new A(new Uint8Array(cap * 4), 4, true), new A(new Float32Array(cap), 1)] : [])]; };
  const draws = (level, names, k0 = 0) => names.map((name, i) => { // a draw for each kind and level, filled anew with what is in view
    const g = put(modelOf(THREE, k0 + i, level === 'fine', wild), ...rows(64)); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, mats[level]); mesh.name = `tree-${name}-${level}`; mesh.frustumCulled = false; mesh.visible = false; group.add(mesh); return mesh;
  });
  const close = [draws('fine', KINDS), draws('lump', KINDS)], low = draws('low', UNDER, FERN);

  /// In a level: how far (m) a plant with leaves down to the ground goes into a bank, so that its lower side does not hang in the air. At most `most`.
  const intoBank = (x, z, rad, most) => { if (!ground) return 0; const q = .7 * rad, y = ground.at(x, z), low = Math.min(ground.at(x - q, z), ground.at(x + q, z), ground.at(x, z - q), ground.at(x, z + q)); return low < y ? Math.min(most, .7 * (y - low)) : 0; };
  /// Where the laser survey measured the bushes beside a level's road (brush.js), none are made up: on a bank they stood out as green stones in the air.
  const surveyed = (x, z) => { const near = world.brush && world.terrain && world.terrain.near; return !!near && near.parts(x, z) > 1; };
  /// Those it leaves out are lower than this (m, BRUSH_M in tools/tracks/brush.py): that is how high a made-up fern may be there.
  const UNSEEN = .35, small = (x, z, h) => (h > UNSEEN && surveyed(x, z) ? UNSEEN / h : 1);
  /* squares: { x0, z0, size, n, reach: when each tree goes, as sizeOf / sqrt(rank), the largest first, tree, more, tint, morph, solid, card, mesh } */
  /* The first time a phone sees these materials it needs about a second to make their shaders, and until then no picture comes. So before the trees begin to grow, one thing of each material is drawn with nothing in it, one more a picture, and WebGPU makes the shaders beside the pictures (gpu/renderer.js). Where nobody does that, as on WebGL, they grow at once */
  const bare = (model, m) => { const g = new THREE.InstancedBufferGeometry(); g.setIndex(model.index); g.setAttribute('position', model.attributes.position); g.setAttribute('normal', model.attributes.normal); put(g, ...rows(1)); g.instanceCount = 0; const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; group.add(mesh); return mesh; };
  let ahead = null; function* prepare() {
    const own = [bare(plain, mats.plain), bare(flat, mats.flat)], all = [...own, close[0][0], close[1][0], low[0]], list = all.map((m) => m.material.userData.ahead = { left: 0, seen: false });
    try {
      for (let k = 1; k <= all.length; k++) { all.forEach((m, i) => { m.visible = i < k; }); yield; }
      for (let k = 0; k < UNSEEN && !list.some((a) => a.seen); k++) yield; if (!list.some((a) => a.seen)) return;
      for (let k = 0; k < PATIENCE && list.some((a) => a.left || !a.seen); k++) { for (const m of all) m.visible = true; yield; }
    } finally { for (const m of all) { m.visible = false; delete m.material.userData.ahead; } for (const m of own) { group.remove(m); m.geometry.dispose(); } }
  }
  let cells = [], shown = null, job = null, bornAt = -1, S = null, near = [], floor = []; // S: the numbers while building; near: see gather()
  function square(x0, z0, size, ids) {
    const n = ids.length, reach = new Float32Array(n), tree = new Float32Array(n * 4), more = new Uint8Array(n * 4), tintA = wild ? new Uint8Array(n * 4) : null, morphA = wild ? new Uint8Array(n * 4) : null, lowA = wild ? new Float32Array(n) : null; let lo = 1e9, hi = -1e9;
    const hasP = wild && !!(S.rgb && S.foot && S.taper);
    const rank = (i) => Math.floor(hash(Math.round(S.x[i] * 4), Math.round(S.z[i] * 4)) * 256), goes = (i) => sizeOf(S.h[i], Math.round(S.r[i] * 25) / 25) / Math.sqrt((rank(i) + 1) / 256);
    const list = ids.map((i) => [goes(i), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    list.forEach(([g, i], k) => {
      reach[k] = g; tree.set([S.x[i], (S.y[i] - (LOOK[S.kind[i]].shape[0] ? 0 : intoBank(S.x[i], S.z[i], S.r[i], .4 * S.h[i]))) * VIEW_EX, S.z[i], S.h[i]], k * 4);
      more.set([Math.round(S.r[i] * 25), S.kind[i] + 16 * S.wood[i] + 32 * S.room[i], Math.floor(hash(Math.round(S.z[i] * 4), Math.round(S.x[i] * 4)) * 256), rank(i)], k * 4);
      if (lowA) lowA[k] = low0(S.x[i], S.z[i]);
      if (hasP) { tintA.set([S.rgb[i * 3], S.rgb[i * 3 + 1], S.rgb[i * 3 + 2], 255], k * 4); morphA.set([S.foot[i], S.taper[i]], k * 4); }
      lo = Math.min(lo, S.y[i] * VIEW_EX); hi = Math.max(hi, (S.y[i] + S.h[i]) * VIEW_EX);
    });
    const T = new THREE.InstancedBufferAttribute(tree, 4), M = new THREE.InstancedBufferAttribute(more, 4), C = wild && new THREE.InstancedBufferAttribute(tintA, 4, true), P = wild && new THREE.InstancedBufferAttribute(morphA, 4, true), L = wild && new THREE.InstancedBufferAttribute(lowA, 1);
    const ball = new THREE.Sphere(new THREE.Vector3(x0 + size / 2, (lo + hi) / 2, z0 + size / 2), Math.hypot(size * .7072 + 25, (hi - lo) / 2 + 40));
    const geo = (model) => { const g = new THREE.InstancedBufferGeometry(); g.setIndex(model.index); g.setAttribute('position', model.attributes.position); g.setAttribute('normal', model.attributes.normal); put(g, T, M, C, P, L); g.instanceCount = 0; g.boundingSphere = ball; return g; };
    const c = { x0, z0, size, lo, hi, n, reach, tree, more, tint: tintA, morph: morphA, low: lowA, solid: geo(plain), card: geo(flat) }; c.mesh = new THREE.Mesh(c.card, mats.flat); c.mesh.matrixAutoUpdate = false; c.mesh.name = 'trees'; c.mesh.visible = false; group.add(c.mesh); return c;
  }
  function clear() { for (const c of cells) { group.remove(c.mesh); for (const g of [c.solid, c.card]) { for (const a of ['position', 'normal']) g.deleteAttribute(a); g.setIndex(null); g.dispose(); } } cells = []; near = []; floor = []; }
  function* build(T) { // everything there is, once
    S = T.stand || (yield* standing(T)); const map = new Map();
    for (let i = 0; i < S.n; i++) { if (i % 2000 === 1999) yield; const s = sizeOf(S.h[i], S.r[i]) / Math.sqrt((Math.floor(hash(Math.round(S.x[i] * 4), Math.round(S.z[i] * 4)) * 256) + 1) / 256), size = s > SPLIT ? WIDE : CELL, a = Math.floor(S.x[i] / size), b = Math.floor(S.z[i] / size), k = `${size} ${a} ${b}`; let l = map.get(k); if (!l) map.set(k, l = { a, b, size, ids: [] }); l.ids.push(i); }
    for (const { a, b, size, ids } of map.values()) { yield; cells.push(square(a * size, b * size, size, ids)); } if (woods) woods(S); S = null;
  }

  const away = (c, e) => Math.hypot(Math.max(c.x0 - e.x, 0, e.x - c.x0 - c.size), Math.max(c.lo - e.y, 0, e.y - c.hi), Math.max(c.z0 - e.z, 0, e.z - c.z0 - c.size));
  const firsts = (c, s) => { let a = 0, b = c.n; while (a < b) { const m = (a + b) >> 1; if (c.reach[m] > s) a = m + 1; else b = m; } return a; };
  let edge = 0, clock = 0; const last = { x: 1e9, y: 0, z: 0 }, view = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere();
  const underStyle = world && world.biome && world.biome.under ? world.biome.under.style : '';
  const isDryCA = underStyle === 'california_dry';
  const isRedwood = underStyle === 'redwood_forest';
  const isNatural = isDryCA || isRedwood || underStyle === 'coastal_moist';
  const kerbPad = isNatural ? 2.4 : KERB;
  /// What grows under one tree of a wood, worked out when somebody first comes near: { tree, more } like a square's.
  const sf = {}, hit = {}, paved = (x, z, pad = kerbPad) => { for (let q = 0; q < 6; q++) { world.surface(x + pad * Math.cos(q * 1.0472), z + pad * Math.sin(q * 1.0472), 0, 0, sf); if (sf.onRoad || sf.steps) return true; } world.surface(x, z, 0, 0, sf); return sf.onRoad || !!sf.steps; };
  /// In a level: how much smaller a plant of that kind and radius must be here, so that no leaf of it lies on the road. 1: it has room. The six points of paved() let a road come as near as .866 of their distance.
  const ROOMY = 1 / .866, free = kerbPad * .866 - GAP;
  function fits(x, z, k, rad) { const far = rad * SPREAD[k - FERN]; if (far <= free) return 1; const tight = paved(x, z, (far + GAP) * ROOMY); world.surface(x, z, 0, 0, sf); return tight ? free / far : 1; }
  /* In a level the plants of a patch are in order: the first ones are seen from farthest, so a patch far away needs only its first few and is worked out no further. q: a plant's place in that order, 0 to 1. */
  const END = .8, endOf = (q) => Math.min(CARPET, END / Math.sqrt(q)), wanted = (d, n) => Math.ceil(n * Math.min(1, (END * Q.under / Math.max(d, 1)) ** 2)), sort = (q, shrub, fern) => (q < shrub ? SHRUB : q < shrub + fern ? FERN : GRASS);
  function under(c, j, d) {
    const key = c.under || (c.under = new Map()), nEach = isRedwood ? 16 : EACH, n = wild ? wanted(d - c.more[j] / 25 - 2, nEach) : nEach, out = key.get(j) || { tree: [], more: [], low: [], done: 0 }; if (out.done >= n) return out; key.set(j, out); const x0 = c.tree[j], z0 = c.tree[j + 2], r = c.more[j] / 25, a = Math.round(x0 * 4), b = Math.round(z0 * 4), T = out.tree, M = out.more;
    for (let i = out.done; i < n; i++) {
      const u = hash(a + i * 7919, b), v = hash(b, a + i * 104729), w = hash(a - i, b + i * 31), d = .8 + (r + (isNatural ? 1.8 : 1.5)) * Math.sqrt(u), x = x0 + d * Math.cos(v * 6.2832), z = z0 + d * Math.sin(v * 6.2832);
      if (paved(x, z) || (world.collide && world.collide(x, z, .4, hit).hits)) continue;
      const q = (i + w) / nEach, k = wild ? sort(q, .2, isRedwood ? .64 : .45) : w < .45 ? FERN : w < .8 ? GRASS : SHRUB;
      if (k === SHRUB && surveyed(x, z)) continue;
      const big = (isRedwood ? .85 : .7) + (isNatural ? .7 : .6) * hash(b + i, a);
      let h = (k === FERN ? (isRedwood ? 1.15 : .95) : k === GRASS ? .8 : (isRedwood ? 1.45 : 1.3)) * big;
      let rad = (k === FERN ? (isRedwood ? 1.75 : 1.4) : k === GRASS ? (isNatural ? .85 : .8) : isNatural ? 1.55 : 1.5) * big;
      if (isNatural) { const s = Math.min(fits(x, z, k, rad), k === FERN ? small(x, z, h) : 1); h *= s; rad *= s; }
      T.push(x, (sf.y - (!isNatural ? 0 : k === SHRUB ? Math.max(.22, intoBank(x, z, rad, .4 * h)) : .06)) * VIEW_EX, z, h); M.push(Math.min(255, (isNatural ? Math.floor : Math.round)(rad * 25)), k, Math.floor(v * 256), wild ? Math.floor(endOf(q) / CARPET * 255) : 0); out.low.push(low0(x, z));
    }
    out.done = n; return out;
  }
  /// Open-hillside California dry-grass / chaparral & redwood sword-fern understory carpet.
  const SLOPE_CELL = isRedwood ? 20 : 24, slopeCache = new Map();
  function slopePatch(cx, cz, d) {
    const key = `${cx},${cz}`, count = isRedwood ? 22 : 18, n = wanted(d, count), out = slopeCache.get(key) || { tree: [], more: [], low: [], done: 0 }; if (out.done >= n) return out;
    const T = out.tree, M = out.more;
    for (let i = out.done; i < n; i++) {
      const u = hash(cx * 97 + i * 313, cz * 131 + i * 17), v = hash(cz * 73 + i * 521, cx * 211 - i * 41);
      const x = (cx + u) * SLOPE_CELL, z = (cz + v) * SLOPE_CELL;
      if (paved(x, z) || (world.collide && world.collide(x, z, .5, hit).hits)) continue;
      if (!Number.isFinite(sf.y) || sf.y < 1.5) continue;
      const slopeSteep = Number.isFinite(sf.ny) ? sf.ny < 0.80 : false;
      const w = hash(cx + i * 53, cz - i * 89), big = .65 + .85 * hash(cz - i * 29, cx + i * 67);
      const q = (i + w) / count, knd = isRedwood ? sort(q, slopeSteep ? 0 : .22, slopeSteep ? .78 : .62) : sort(q, slopeSteep ? 0 : .32, slopeSteep ? .28 : .2);
      if (knd === SHRUB && surveyed(x, z)) continue;
      let h = (knd === GRASS ? .72 : knd === SHRUB ? (isRedwood ? 1.35 : 1.15) : (isRedwood ? 1.10 : .85)) * big;
      let r = (knd === GRASS ? .85 : knd === SHRUB ? (isRedwood ? 1.55 : 1.35) : (isRedwood ? 1.65 : 1.10)) * big; { const s = Math.min(fits(x, z, knd, r), knd === FERN ? small(x, z, h) : 1); h *= s; r *= s; }
      const sink = knd === SHRUB ? Math.max(0.28, intoBank(x, z, r, 0.4 * h)) : 0.08; // root firmly into sloped hillsides so bushes never float
      T.push(x, (sf.y - sink) * VIEW_EX, z, h); M.push(Math.min(255, Math.floor(r * 25)), knd, Math.floor(v * 256), Math.floor(endOf(q) / CARPET * 255)); out.low.push(low0(x, z));
    }
    out.done = n; if (slopeCache.size > 9000) slopeCache.clear(); slopeCache.set(key, out); return out;
  }
  function gather(e) { // the trees that may be drawn as lumps until the camera has moved on a little
    const R = Q.plain + 12, found = []; for (const c of cells) if (away(c, e) < R) for (let k = 0, A = c.tree; k < c.n; k++) { const j = k * 4, d = Math.hypot(A[j] - e.x, A[j + 1] - e.y, A[j + 2] - e.z); if (d < R) found.push([d, c, j]); }
    if (found.length > Q.most) { found.sort((a, b) => a[0] - b[0]); edge = Math.max(60, found[Q.most][0] - 12); found.length = Q.most; } else edge = Q.plain; // too many: the change to the plain ones moves closer
    near = found; floor = []; if (world.surface) for (const [d, c, j] of found) if (d < Q.under * (wild ? CARPET : 1) + 20 && c.more[j + 1] & 16) { const u = under(c, j, d - 6); if (u.tree.length) floor.push(u); }
    if (isNatural && world.surface) {
      const span = Math.ceil((Q.under * CARPET + 16) / SLOPE_CELL), cx0 = Math.floor(e.x / SLOPE_CELL), cz0 = Math.floor(e.z / SLOPE_CELL);
      for (let dx = -span; dx <= span; dx++) for (let dz = -span; dz <= span; dz++) {
        const ox = (cx0 + dx + .5) * SLOPE_CELL - e.x, oz = (cz0 + dz + .5) * SLOPE_CELL - e.z, d = Math.hypot(ox, oz) - SLOPE_CELL * .71 - 6; if (d > Q.under * CARPET) continue;
        const p = slopePatch(cx0 + dx, cz0 + dz, d); if (p.tree.length) floor.push(p);
      }
    }
  }
  function fill(e, camera) {
    if (camera) { camera.updateMatrixWorld(); view.setFromProjectionMatrix(M4.multiplyMatrices(camera.projectionMatrix, M4.copy(camera.matrixWorld).invert())); }
    const lists = close.map(() => KINDS.map(() => [])), fine = U.uLumps.value, coarse = U.uPlain.value;
    for (const [, c, j] of near) { const A = c.tree, x = A[j], y = A[j + 1], z = A[j + 2], h = A[j + 3], d = Math.hypot(x - e.x, y - e.y, z - e.z); if (d > coarse) continue; if (camera) { ball.center.set(x, y + h * .75, z); ball.radius = h * .75 + 12; if (!view.intersectsSphere(ball)) continue; } lists[d < fine ? 0 : 1][c.more[j + 1] & 15].push(c, j); }
    const plants = UNDER.map(() => []); for (const u of floor) { const A = u.tree; if (camera) { ball.center.set(A[0], A[1], A[2]); ball.radius = wild ? 36 : 14; if (!view.intersectsSphere(ball)) continue; } for (let j = 0; j < A.length; j += 4) if (Math.hypot(A[j] - e.x, A[j + 1] - e.y, A[j + 2] - e.z) < Q.under * (wild ? u.more[j + 3] / 255 * CARPET : 1)) plants[u.more[j + 1] - FERN].push(u, j); }
    [...close, low].forEach((row, l) => row.forEach((m, k) => {
      const list = (lists[l] || plants)[k], n = list.length / 2, g = m.geometry; let { aTree: T, aMore: B, aTint: C, aMorph: P, aLow: L } = g.attributes; g.instanceCount = n; m.visible = n > 0; if (!n) return;
      if (n > T.count) { for (const a of [T, B, C, P, L]) if (a && a.onDispose) a.onDispose(); g.dispose(); [T, B, C, P, L] = rows(Math.ceil(n * 1.5)); for (const a of [T, B, C, P, L]) if (a) a.setUsage(THREE.DynamicDrawUsage); put(g, T, B, C, P, L); }
      for (let i = 0; i < n; i++) {
        const c = list[i * 2], j = list[i * 2 + 1]; for (let q = 0; q < 4; q++) { T.array[i * 4 + q] = c.tree[j + q]; B.array[i * 4 + q] = c.more[j + q]; }
        if (wild) { for (let q = 0; q < 4; q++) C.array[i * 4 + q] = c.tint ? c.tint[j + q] : 0; for (let q = 0; q < 2; q++) P.array[i * 4 + q] = c.morph ? c.morph[j + q] : 0; L.array[i] = c.low[j >> 2]; }
      }
      for (const a of [T, B, C, P, L]) if (a) a.needsUpdate = true;
    }));
  }
  const api = {
    group,
    /// eye: the camera's place in drawn space. camera: with it, close trees behind it are left out. Returns true while something is still to come.
    update(eye, camera = null) {
      const t = now(), dt = clamp(t - clock, 0, .1); clock = t; U.uWave.value = t % 1000;
      if (shown !== world.trees) { clear(); shown = world.trees; job = shown ? build(shown) : null; world.greening = !!job; /* being laid out, or waiting for their shaders */ bornAt = -1; last.x = 1e9; ahead?.return(); ahead = null; }
      if (job) { const stop = performance.now() + Math.max(4, dt * 150); let step; do step = job.next(); while (!step.done && performance.now() < stop); if (!step.done) return true; job = null; ahead = prepare(); }
      if (ahead) { if (!ahead.next().done) return true; ahead = null; world.greening = false; bornAt = t; }
      if (!shown) return false; U.uBorn.value = smooth(0, APPEAR, t - bornAt);
      for (const c of cells) { const d = away(c, eye), n = firsts(c, d / U.uHold.value), g = d < Q.flat ? c.solid : c.card; c.mesh.visible = n > 0; if (!n) continue; if (c.mesh.geometry !== g) { c.mesh.geometry = g; c.mesh.material = g === c.solid ? mats.plain : mats.flat; } g.instanceCount = n; }
      const jumped = Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z);
      if (jumped > 5) { gather(eye); last.x = eye.x; last.y = eye.y; last.z = eye.z; }
      const v = U.uPlain; v.value = (wild && jumped > 80) || edge < v.value ? edge : Math.min(edge, v.value + dt * 60); // outward slowly, except after a jump in a level
      fill(eye, camera); return t - bornAt < APPEAR + .1 || v.value < edge;
    },
    wind(w) { U.uWind.value.set(w.wx, w.wz); },
    setQuality(name) { Q = QUALITY[name] || Q; U.uHold.value = Q.hold * (wild ? OPEN : 1); U.uLumps.value = Q.lumps; U.uUnder.value = Q.under; last.x = 1e9; },
    stats() { const o = { solid: 0, card: 0, tris: 0, draws: 0, fine: 0, lump: 0, under: 0, cells: cells.length, edge: U.uPlain.value, building: !!job }; for (const c of cells) if (c.mesh.visible) { const g = c.mesh.geometry, n = g.instanceCount; o[g === c.solid ? 'solid' : 'card'] += n; } [...close, low].forEach((row, l) => row.forEach((m) => { if (m.visible) { o[['fine', 'lump', 'under'][l]] += m.geometry.instanceCount; o.tris += m.geometry.instanceCount * m.geometry.attributes.position.count / 3; } })); o.tris += o.solid * plain.index.count / 3 + o.card * flat.index.count / 3; return o; },
    dispose() { job = null; world.greening = false; ahead?.return(); ahead = null; clear(); parent.remove(group); for (const row of [...close, low]) for (const m of row) m.geometry.dispose(); for (const x of [plain, flat, ...Object.values(mats)]) x.dispose(); },
  };
  return api;
}
