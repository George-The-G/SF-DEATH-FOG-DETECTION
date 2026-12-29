/* Bushes beside a level's own road (brush.bin, written by tools/tracks/brush.py): each stands where the laser survey has one, as high and as wide as it was measured.
   Nothing is switched where one could see it. A bush has fewer cards the farther it is: each card has its own distance at which it has shrunk to nothing, while the ones that stay grow to
   cover for it. When a bush is only a few pixels wide it goes as a whole, each at a distance of its own, and its neighbours grow a little. So what a square of 40 m draws is always the first so
   many cards of the first so many bushes: two numbers. Far away a bush moves with the ground it stands on (SEAT in farground.js). A bush is a handful of cards with sprigs on them, some growing outward, some lying on its surface, lit as if it were round. The sprig is painted here, no picture is loaded. */

import { SEAT } from './farground.js';
import { clearTrees } from '../world/endzone.js';
import { clearTurnouts } from '../world/edge.js';

const MAGIC = 0x31424644; // "DFB1"
const CARDS = 34, FEW = 3, FULL = 40, SIZE = 0.62, GROW = 0.42; // cards of leaves in a bush, up close and far away; m up to which all are there; how large they are against its radius; how they grow as others go
export const HOLD = { low: 170, med: 260, high: 360 };          // a bush w metres wide is there for certain up to w * HOLD metres (about 5 pixels)
/// Cards of a bush at a distance.
export const cardsAt = (d) => Math.min(CARDS, Math.max(FEW, CARDS * FULL / Math.max(d, 1)));
// linear colours, by eye from the matched photos of Tuna Canyon: olive, dark oak green, grey sage, dry twigs
const TINTS = [[0.118, 0.116, 0.060], [0.072, 0.084, 0.040], [0.158, 0.144, 0.094], [0.190, 0.142, 0.080]], SHARE = [0.45, 0.70, 0.88, 1];
const MOIST = [0.25, 0.90, 0.95, 1]; // the same in redwood and coastal land: plants beside Jamison Creek and HWY 35 are 0.06 to 0.08, 0.07 to 0.10, 0.04 to 0.05 in 42 street photos, near the second tint

const unzip = async (b) => (new DataView(b).getUint16(0, true) === 0x8b1f ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b);

/// { n, squares: [{ x, z, from, count }], x, z, y, r, h } in the level's metres.
export async function readBrush(buffer) {
  const raw = await unzip(buffer), dv = new DataView(raw); if (dv.getUint32(0, true) !== MAGIC) throw new Error('bad brush file');
  const ns = dv.getUint32(4, true), n = dv.getUint32(8, true), side = dv.getFloat32(12, true), q = dv.getFloat32(16, true), squares = []; let at = 20, from = 0;
  for (let k = 0; k < ns; k++, at += 8) { const count = dv.getUint32(at + 4, true); squares.push({ x: dv.getInt16(at, true) * side, z: dv.getInt16(at + 2, true) * side, from, count }); from += count; }
  const x = new Float32Array(n), z = new Float32Array(n), y0 = at + n * 4 + (4 - (at + n * 4) % 4) % 4, y = new Float32Array(raw.slice(y0, y0 + n * 4)), r = new Float32Array(n), h = new Float32Array(n), size = new Uint8Array(raw, y0 + n * 4);
  for (const s of squares) for (let i = s.from; i < s.from + s.count; i++) { x[i] = s.x + dv.getUint16(at + i * 2, true) * q; z[i] = s.z + dv.getUint16(at + (n + i) * 2, true) * q; r[i] = size[i] * q; h[i] = size[n + i] * q; }
  return { n, side, squares, x, z, y, r, h };
}

const rnd = (x, z, k) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };

/// A sprig: twigs from the middle of the lower edge with small leaves along them. Red is how light a leaf is, alpha where there is one.
function sprig(THREE, N = 128) {
  const d = new Uint8Array(N * N * 4), leaf = (cx, cy, a, l, w, v) => {
    for (let y = Math.max(0, Math.floor(cy - l)); y <= Math.min(N - 1, cy + l); y++) for (let x = Math.max(0, Math.floor(cx - l)); x <= Math.min(N - 1, cx + l); x++) {
      const u = ((x - cx) * Math.cos(a) + (y - cy) * Math.sin(a)) / l, t = (-(x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)) / w; if (u * u + t * t > 1) continue;
      const o = (y * N + x) * 4; d[o] = d[o + 1] = d[o + 2] = v * (0.82 + 0.18 * Math.abs(t)); d[o + 3] = 255;
    }
  };
  for (let o = 0; o < d.length; o += 4) d[o] = d[o + 1] = d[o + 2] = 110;
  for (let k = 0; k < 15; k++) {
    const a = Math.PI * (0.06 + 0.88 * (k + rnd(k, 1, 5)) / 15), L = N * (0.62 + 0.34 * rnd(k, 2, 5)) * (0.7 + 0.3 * Math.sin(a));
    for (let t = 0.12, m = 0; t < 1; t += 0.052, m++) {
      const b = a + 0.35 * (rnd(k, 3, 5) - 0.5) * t, x = N / 2 + Math.cos(b) * L * t * 0.62, y = 2 + Math.sin(b) * L * t; leaf(x, y, b, N * 0.03, 1, 70);
      leaf(x, y, b + (m & 1 ? 0.9 : -0.9), N * (0.034 + 0.02 * rnd(k, m, 6)), N * 0.016, 130 + 125 * rnd(k, m, 7));
    }
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/// The cards of one bush: radius 1, height about 1, standing on 0. Normals point away from its middle. aCard: the middle of its card, and the card's number; the first few are spread all over the bush.
function cards(THREE) {
  const pos = [], nor = [], uv = [], idx = [], mids = [], V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), n = CARDS, size = SIZE;
  const turn = (k) => { let v = 0; for (let b = 0.5; k; k >>= 1, b /= 2) v += (k & 1) * b; return v; }, order = Array.from({ length: n }, (_, k) => k).sort((a, b) => turn(a + 1) - turn(b + 1)), place = []; order.forEach((k, at) => { place[k] = at; }); // van der Corput
  for (let c = 0; c < n; c++) {
    const k = place[c], y = 1 - 1.25 * (k + 0.5) / n, a = k * 2.39996 + rnd(k, n, 8), s = Math.sqrt(Math.max(0, 1 - y * y)), out = V(Math.cos(a) * s, y, Math.sin(a) * s), flat = c % 3 === 2;
    const side = V().crossVectors(Math.abs(out.y) > 0.95 ? V(1, 0, 0) : up, out).normalize().applyAxisAngle(out, flat ? 0 : (rnd(k, n, 9) - 0.5) * 2.4), grow = flat ? V().crossVectors(out, side).addScaledVector(out, 0.35).normalize() : out.clone().addScaledVector(up, 0.25).normalize();
    const mid = out.clone().multiplyScalar(flat ? 0.62 : 0.34), at = pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const q = mid.clone().addScaledVector(side, (u - 0.5) * size * 1.25).addScaledVector(grow, (flat ? v - 0.5 : v) * size * 1.1), m = q.clone().multiplyScalar(0.6).add(out).normalize();
      pos.push(q.x, 0.4 + q.y * 0.6, q.z); nor.push(m.x, m.y, m.z); uv.push(u, v); mids.push(mid.x, 0.4 + mid.y * 0.6, mid.z, c);
    }
    idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCard', new THREE.Float32BufferAttribute(mids, 4)); g.setIndex(idx); return g;
}

const VS = `
  ${SEAT}attribute vec4 aBush, aTint, aCard; attribute vec3 aMore; uniform float uHold; // aMore: height, the far ground here (seat), how far it goes against how wide it is
  varying vec3 vTint; varying vec2 vLeaf; varying float vIn;`;
const TURN = `
  { float a = aTint.w * 6.2832, c = cos(a), s = sin(a); objectNormal.xz = mat2(c, s, -s, c) * objectNormal.xz; objectNormal = normalize(objectNormal + vec3(0., .35, 0.)); }`;
const PLACE = `
  { float a = aTint.w * 6.2832, c = cos(a), s = sin(a); 
    vec3 foot = aBush.xyz + vec3(0., seat(aBush.xz, aMore.y), 0.); float d = distance(cameraPosition, foot), n = clamp(${(CARDS * FULL).toFixed(1)} / max(d, 1.), ${FEW.toFixed(1)}, ${CARDS.toFixed(1)});
    float full = uHold * sqrt(aBush.w * aMore.x), end = full * aMore.z, far = clamp(d / full, 1., 1.7), all = 1. - smoothstep(.7 * end, end, d);
    vec3 p = aCard.xyz + (position - aCard.xyz) * pow(${CARDS.toFixed(1)} / n, ${GROW}) * clamp(n - aCard.w, 0., 1.); p.xz = mat2(c, s, -s, c) * p.xz;
    vTint = aTint.rgb; vLeaf = uv; vIn = length(vec3(p.x, (p.y - .4) * 1.6, p.z)) * .75 + p.y * .45; // dark inside and below
    transformed = p * vec3(aBush.w * far, aMore.x * (.5 + .5 * far), aBush.w * far) * all + foot; }`;
const FS = `
  uniform sampler2D uSprig; varying vec3 vTint; varying vec2 vLeaf; varying float vIn;`;
const LEAVES = `
  { vec4 l = texture2D(uSprig, vLeaf); float far = clamp(length(fwidth(vLeaf)) * 24., 0., 1.); // small leaves melt into one another: keep as much of the card as up close
    if (l.a < mix(.5, .3, far)) discard;
    diffuseColor.rgb = vTint * (.35 + 1.15 * l.r) * mix(.38, 1.18, smoothstep(.25, 1.25, vIn)); }`;

/// The survey is finer than the ground the game draws: at the edge of a cliff it can be metres higher, and a bush would hang in the air. at(x, z) = the ground of the level.
export function setDown({ x, y, z }, at) { for (let i = 0; i < y.length; i++) { const g = at(x[i], z[i]); if (g < y[i]) y[i] = g; } }

/// Nothing grows over a public stairway (world/stairs.js): such a bush gets no size either.
export function clearStairs(data, world) {
  if (world.stairs) for (let i = 0; i < data.n; i++) { const x = data.x[i], z = data.z[i], r = data.r[i]; if ([[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([a, b]) => world.stairs.at(x + a, z + b))) data.r[i] = data.h[i] = 0; } return data;
}

/// Bushes in the way of a parked car or in a turnout get no size, so they are never drawn; their place in the file stays.
export function makeRoom(data, world) {
  const S = clearTurnouts(clearTrees({ n: data.n, x: data.x, z: data.z, i: Uint32Array.from({ length: data.n }, (_, i) => i) }, world.endZones || [], 1.5), world); if (S.n === data.n) return data;
  const stay = new Uint8Array(data.n); for (const i of S.i) stay[i] = 1; for (let i = 0; i < data.n; i++) if (!stay[i]) data.r[i] = data.h[i] = 0; return data;
}

/// Bushes of a level around the camera. data: readBrush(). ground: world.farGround (render/city.js). hue: of this road's leaves against those of TINTS (near_color.brush in meta.json, tools/tracks/near_color.py). update(eye) once a frame, eye = the camera in drawn space.
export function createBrush({ THREE, data, ground = null, quality = 'med', hue = [1, 1, 1], moist = false }) {
  const group = new THREE.Group(); group.name = 'brush';
  const shape = cards(THREE), leaf = sprig(THREE), hold = { value: HOLD[quality] || HOLD.med }, ring = ground ? ground.ring : { value: new THREE.Vector4(-1e9, -1e9, 1e9, 1e9) };
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSprig = { value: leaf }; sh.uniforms.uHold = hold; sh.uniforms.uRing = ring;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VS).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + TURN)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + PLACE);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FS).replace('#include <color_fragment>', LEAVES).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);'); // lit as a round bush, whichever side of a card is seen
  };
  const { x, y, z, r, h } = data, A = THREE.InstancedBufferAttribute;
  /// On a bank a bush goes down toward the ground at its lower side, or that side hangs in the air. (m, at most half its height)
  const sunk = (i) => { if (!ground) return 0; const q = 0.7 * r[i], low = Math.min(ground.at(x[i] - q, z[i]), ground.at(x[i] + q, z[i]), ground.at(x[i], z[i] - q), ground.at(x[i], z[i] + q)); return low < y[i] ? Math.min(0.5 * h[i], 0.7 * (y[i] - low)) : 0; };
  if (ground) setDown(data, ground.at);
  const squares = data.squares.map((s) => {
    const n = s.count, bush = new Float32Array(n * 4), tint = new Float32Array(n * 4), more = new Float32Array(n * 3), goes = new Float32Array(n); let lo = Infinity, hi = -Infinity;
    const list = Array.from({ length: n }, (_, k) => { const i = s.from + k, last = 1 / Math.sqrt(Math.max(rnd(x[i], z[i], 4), 1 / 64)); return [Math.sqrt(r[i] * h[i] * 1.12) * last, last, i]; }).sort((a, b) => b[0] - a[0]); // the ones that stay longest first
    list.forEach(([end, last, i], k) => {
      const u = rnd(x[i], z[i], 1), t = TINTS[(moist ? MOIST : SHARE).findIndex((v) => u <= v)], w = 0.8 + 0.4 * rnd(x[i], z[i], 2); goes[k] = end;
      bush.set([x[i], y[i] - Math.max(0.12 * h[i], sunk(i)), z[i], r[i]], k * 4); tint.set([t[0] * w * hue[0], t[1] * w * hue[1], t[2] * w * hue[2], rnd(x[i], z[i], 3)], k * 4); more.set([h[i] * 1.12, ground ? ground.low(x[i], z[i]) : 0, last], k * 3); lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i] + h[i]);
    });
    const g = new THREE.InstancedBufferGeometry(); g.index = shape.index; for (const k of ['position', 'normal', 'uv', 'aCard']) g.setAttribute(k, shape.attributes[k]);
    g.setAttribute('aBush', new A(bush, 4)); g.setAttribute('aTint', new A(tint, 4)); g.setAttribute('aMore', new A(more, 3)); g.instanceCount = 0;
    const mx = s.x + data.side / 2, mz = s.z + data.side / 2, my = (lo + hi) / 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(mx, my, mz), Math.hypot(data.side * 0.75, (hi - lo) / 2) + 10);
    const mesh = new THREE.Mesh(g, mat); mesh.matrixAutoUpdate = false; mesh.visible = false; group.add(mesh); return { x: mx, y: my, z: mz, high: (hi - lo) / 2, goes, g, mesh };
  });
  const firsts = (a, v) => { let i = 0, j = a.length; while (i < j) { const m = (i + j) >> 1; if (a[m] > v) i = m + 1; else j = m; } return i; };
  return {
    group,
    update(eye) {
      const half = data.side / 2; for (const s of squares) {
        const d = Math.hypot(Math.max(0, Math.abs(s.x - eye.x) - half), Math.max(0, Math.abs(s.y - eye.y) - s.high - 10), Math.max(0, Math.abs(s.z - eye.z) - half)), n = firsts(s.goes, d / hold.value);
        s.mesh.visible = n > 0; if (n) { s.g.instanceCount = n; s.g.setDrawRange(0, Math.ceil(cardsAt(d)) * 6); }
      }
    },
    stats() { const o = { bushes: 0, tris: 0, draws: 0 }; for (const s of squares) if (s.mesh.visible) { o.bushes += s.g.instanceCount; o.tris += s.g.instanceCount * s.g.drawRange.count / 3; o.draws++; } return o; },
    dispose() { for (const s of squares) s.g.dispose(); shape.dispose(); leaf.dispose(); mat.dispose(); },
  };
}
