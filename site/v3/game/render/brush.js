/* Bushes beside a level's own road (brush.bin, written by tools/tracks/brush.py): each stands where the laser survey has one, as high and as wide as it was measured.
   Stored by squares of 40 m; a square is drawn while the camera is near, with fewer cards further out. A bush is a
   handful of cards with sprigs on them, some growing outward, some lying on its surface, lit as if it were round. The sprig is painted here, no picture is loaded. */

const MAGIC = 0x31424644; // "DFB1"
const RINGS = [[50, 34, 0.62], [120, 15, 0.86], [280, 7, 1.1]]; // up to so many metres from the camera: cards of leaves in a bush, and how large they are against its radius
// linear colours, by eye from the matched photos of Tuna Canyon: olive, dark oak green, grey sage, dry twigs
const TINTS = [[0.118, 0.116, 0.060], [0.072, 0.084, 0.040], [0.158, 0.144, 0.094], [0.190, 0.142, 0.080]], SHARE = [0.45, 0.70, 0.88, 1];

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

/// The cards of one bush: radius 1, height about 1, standing on 0. Normals point away from its middle.
function cards(THREE, n, size) {
  const pos = [], nor = [], uv = [], idx = [], V = (x, y, z) => new THREE.Vector3(x, y, z), up = V(0, 1, 0);
  for (let k = 0; k < n; k++) {
    const y = 1 - 1.25 * (k + 0.5) / n, a = k * 2.39996 + rnd(k, n, 8), s = Math.sqrt(Math.max(0, 1 - y * y)), out = V(Math.cos(a) * s, y, Math.sin(a) * s), flat = k % 3 === 2;
    const side = V().crossVectors(Math.abs(out.y) > 0.95 ? V(1, 0, 0) : up, out).normalize().applyAxisAngle(out, flat ? 0 : (rnd(k, n, 9) - 0.5) * 2.4), grow = flat ? V().crossVectors(out, side).addScaledVector(out, 0.35).normalize() : out.clone().addScaledVector(up, 0.25).normalize();
    const mid = out.clone().multiplyScalar(flat ? 0.62 : 0.34), at = pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const q = mid.clone().addScaledVector(side, (u - 0.5) * size * 1.25).addScaledVector(grow, (flat ? v - 0.5 : v) * size * 1.1), m = q.clone().multiplyScalar(0.6).add(out).normalize();
      pos.push(q.x, 0.4 + q.y * 0.6, q.z); nor.push(m.x, m.y, m.z); uv.push(u, v);
    }
    idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

const VS = `
  attribute vec4 aBush, aTint; attribute float aHigh; varying vec3 vTint; varying vec2 vLeaf; varying float vIn;`;
const TURN = `
  { float a = aTint.w * 6.2832, c = cos(a), s = sin(a); objectNormal.xz = mat2(c, s, -s, c) * objectNormal.xz; objectNormal = normalize(objectNormal + vec3(0., .35, 0.)); }`;
const PLACE = `
  { float a = aTint.w * 6.2832, c = cos(a), s = sin(a); vec3 p = position; p.xz = mat2(c, s, -s, c) * p.xz;
    vTint = aTint.rgb; vLeaf = uv; vIn = length(vec3(p.x, (p.y - .4) * 1.6, p.z)) * .75 + p.y * .45; // dark inside and below
    transformed = p * vec3(aBush.w, aHigh, aBush.w); }`;
const FS = `
  uniform sampler2D uSprig; varying vec3 vTint; varying vec2 vLeaf; varying float vIn;`;
const LEAVES = `
  { vec4 l = texture2D(uSprig, vLeaf); float far = clamp(length(fwidth(vLeaf)) * 24., 0., 1.); // small leaves melt into one another: keep as much of the card as up close
    if (l.a < mix(.5, .3, far)) discard;
    diffuseColor.rgb = vTint * (.35 + 1.15 * l.r) * mix(.38, 1.18, smoothstep(.25, 1.25, vIn)); }`;

/// Bushes of a level around the camera. data: readBrush(). update(focus) shows, hides and refines the squares.
export function createBrush({ THREE, data }) {
  const group = new THREE.Group(); group.name = 'brush';
  const shapes = RINGS.map(([, n, size]) => cards(THREE, n, size)), leaf = sprig(THREE);
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSprig = { value: leaf };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VS).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + TURN)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + PLACE).replace('#include <project_vertex>', 'transformed += aBush.xyz;\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FS).replace('#include <color_fragment>', LEAVES).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);'); // lit as a round bush, whichever side of a card is seen
  };
  const { x, y, z, r, h } = data;
  const squares = data.squares.map((s) => {
    const bush = new Float32Array(s.count * 4), tint = new Float32Array(s.count * 4), high = new Float32Array(s.count); let lo = Infinity, hi = -Infinity;
    for (let k = 0, i = s.from; k < s.count; k++, i++) {
      const u = rnd(x[i], z[i], 1), t = TINTS[SHARE.findIndex((v) => u <= v)], w = 0.8 + 0.4 * rnd(x[i], z[i], 2);
      bush.set([x[i], y[i] - 0.12 * h[i], z[i], r[i]], k * 4); tint.set([t[0] * w, t[1] * w, t[2] * w, rnd(x[i], z[i], 3)], k * 4); high[k] = h[i] * 1.12; lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i] + h[i]);
    }
    return { x: s.x + data.side / 2, z: s.z + data.side / 2, y: (lo + hi) / 2, count: s.count, reach: Math.hypot(data.side * 0.75, (hi - lo) / 2) + 2, bush: new THREE.InstancedBufferAttribute(bush, 4), tint: new THREE.InstancedBufferAttribute(tint, 4), high: new THREE.InstancedBufferAttribute(high, 1), ring: -1, meshes: [] };
  });
  const show = (s, ring) => {
    if (s.ring === ring) return; if (s.ring >= 0) s.meshes[s.ring].visible = false; s.ring = ring; if (ring < 0) return;
    if (!s.meshes[ring]) {
      const g = new THREE.InstancedBufferGeometry(), b = shapes[ring]; g.index = b.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, b.attributes[k]);
      g.setAttribute('aBush', s.bush); g.setAttribute('aTint', s.tint); g.setAttribute('aHigh', s.high); g.instanceCount = s.count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(s.x, s.y, s.z), s.reach);
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; s.meshes[ring] = m; group.add(m);
    }
    s.meshes[ring].visible = true;
  };
  return {
    group,
    update({ x: fx, z: fz }) { for (const s of squares) { const d = Math.max(0, Math.hypot(s.x - fx, s.z - fz) - data.side / 2); show(s, RINGS.findIndex(([m]) => d < m)); } },
    dispose() { for (const s of squares) for (const m of s.meshes) if (m) m.geometry.dispose(); for (const g of shapes) g.dispose(); leaf.dispose(); mat.dispose(); },
  };
}
