/* Low walls and concrete barriers beside a level's own road (barriers.json, found in the laser survey by tools/tracks/barriers.py):
   stone = the old rubble walls with a pale cap, krail = white concrete barriers in 6 m pieces, parapet = tan poured concrete.
   Each is one profile drawn along its line. The stones, joints and stains are worked out in the shader; no pictures are loaded. */

const DEEP = 0.9; // m a barrier reaches into the ground, so none floats where the ground falls away
// profile seen along the wall: [m away from the road from its front foot, height as a share of its own], from the front foot over the top to the back
const PROFILE = {
  stone: (w, h) => [[0, -DEEP], [0, h - 0.1], [-0.04, h - 0.1], [-0.04, h], [w + 0.04, h], [w + 0.04, h - 0.1], [w, h - 0.1], [w, -DEEP]],
  krail: (w, h) => [[0, -DEEP], [0, 0.08], [0.18, 0.33], [0.23, h], [0.38, h], [0.43, 0.33], [0.61, 0.08], [0.61, -DEEP]],
  parapet: (w, h) => [[0, -DEEP], [0, h], [w, h], [w, -DEEP]],
};
const KIND = { stone: 0, krail: 1, parapet: 2 }, WIDTH = { stone: 0.42, krail: 0.61, parapet: 0.32 }; // the survey sees a top about 0.2 m too wide

const FS = `
  float bh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(bh(i), bh(i + vec2(1., 0.)), f.x), mix(bh(i + vec2(0., 1.)), bh(i + vec2(1.)), f.x), f.y); }
  varying vec4 vB;`;
const COLOR = `
  float px = max(fwidth(vB.x), fwidth(vB.y)), n1 = bn(vB.xy * 1.3), n2 = mix(bn(vB.xy * 9.), .5, smoothstep(.04, .2, px)), low = 1. - smoothstep(0., .3, vB.z);
  vec3 bc;
  if (vB.w < .5) { // rubble: rounded stones in mortar; the cap is smooth
    vec2 g = vec2(vB.x, vB.y) * vec2(4.6, 7.), i = floor(g), f = fract(g); float d1 = 9., d2 = 9., id = 0.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), c = i + o; vec2 r = o + vec2(bh(c), bh(c + 17.)) * .75 + .12 - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = bh(c + 5.); } else if (d < d2) d2 = d; }
    float joint = mix(smoothstep(.02, .14, sqrt(d2) - sqrt(d1)), .8, smoothstep(.05, .25, px));
    vec3 stone = mix(vec3(.17, .13, .09), vec3(.34, .28, .20), id) * (.75 + .5 * n2);
    bc = mix(vec3(.25, .22, .18), stone, joint);
    bc = mix(bc, vec3(.52, .47, .38) * (.82 + .3 * n1), step(.995, vB.z));
  } else if (vB.w < 1.5) { // white barrier, a gap every 6.1 m, tyre marks low down
    float j = min(mod(vB.x, 6.1), 6.1 - mod(vB.x, 6.1));
    bc = vec3(.60, .59, .56) * (.84 + .2 * n1 + .08 * n2) * mix(1., .72, low * n1) * mix(.35, 1., smoothstep(.015, .035 + px, j));
  } else { // tan concrete with a joint every 3 m
    float j = min(mod(vB.x, 3.), 3. - mod(vB.x, 3.));
    bc = vec3(.37, .27, .19) * (.84 + .22 * n1 + .1 * n2) * mix(.65, 1., smoothstep(.01, .025 + px, j));
  }
  diffuseColor.rgb = bc;`;

/// How much deeper a barrier's foot goes at each of its points, m (0 or less): it follows the ground on both sides of it where that lies lower than the road. at(x, z): the lowest ground drawn there.
export const dips = (b, at) => b.pts.map(([x, z, y], i) => { const [ox, oz] = b.out[i], w = WIDTH[b.kind]; let g = y; if (at) for (const q of [0, w]) { const h = at(x + ox * q, z + oz * q); if (h < g) g = h; } return g - y; });
export { DEEP, WIDTH };

/// One mesh with all barriers of a level. at(x, z) gives the ground's height; bottoms follow it where it lies lower than the road.
export function createBarriers({ THREE, list, at = null }) {
  const pos = [], nor = [], att = [], idx = [];
  for (const b of list) {
    const w = WIDTH[b.kind], P = PROFILE[b.kind](w, b.h), kind = KIND[b.kind], n = b.pts.length; let s = 0, prev = -1;
    const lip = dips(b, at);
    for (let i = 0; i < n; i++) {
      const [x, z, y] = b.pts[i], [ox, oz] = b.out[i]; if (i) s += Math.hypot(x - b.pts[i - 1][0], z - b.pts[i - 1][1]);
      const first = pos.length / 3;
      for (let k = 0; k < P.length - 1; k++) { // each face has its own corners, so edges stay sharp
        const [a0, h0] = P[k], [a1, h1] = P[k + 1], l = Math.hypot(a1 - a0, h1 - h0) || 1, na = -(h1 - h0) / l, ny = (a1 - a0) / l; let run = 0; for (let q = 0; q < k; q++) run += Math.hypot(P[q + 1][0] - P[q][0], P[q + 1][1] - P[q][1]);
        for (const [a, h, u] of [[a0, h0, run], [a1, h1, run + l]]) { pos.push(x + ox * a, y + h + (h < 0 ? lip[i] : 0), z + oz * a); nor.push(ox * na, ny, oz * na); att.push(s, u, Math.max(0, h) / b.h, kind); }
      }
      if (prev >= 0) for (let k = 0; k < (P.length - 1) * 2; k += 2) idx.push(prev + k, prev + k + 1, first + k, prev + k + 1, first + k + 1, first + k);
      else ends(first, 1);
      if (i === n - 1) ends(first, -1);
      prev = first;
    }
    /// Close an end with a flat face across the profile (a fan from its first corner).
    function ends(first, way) {
      const f = pos.length / 3, i = way > 0 ? 0 : n - 1, tx = -b.out[i][1] * way, tz = b.out[i][0] * way, c = [];
      for (let k = 0; k < P.length; k++) { const o = k < P.length - 1 ? first + k * 2 : first + k * 2 - 1; c.push(pos.slice(o * 3, o * 3 + 3)); pos.push(...c[k]); nor.push(tx, 0, tz); att.push(P[k][0], P[k][1], Math.max(0, Math.min(0.9, P[k][1] / b.h)), kind); }
      for (let k = 1; k < P.length - 1; k++) idx.push(f, f + k, f + k + 1);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(att, 4)); g.setIndex(idx); g.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n  attribute vec4 aB; varying vec4 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vB = aB;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + FS).replace('#include <color_fragment>', COLOR).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
  };
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'barriers'; mesh.matrixAutoUpdate = false;
  return { mesh, dispose() { g.dispose(); mat.dispose(); } };
}

/// Is there a barrier within `r` metres of a place? For leaving out the steel rail there.
export function nearBarrier(list, r = 3.5) {
  const cells = new Map(), key = (i, j) => i * 65536 + j, C = 8;
  for (const b of list) for (const [x, z] of b.pts) { const k = key(Math.floor(x / C), Math.floor(z / C)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(x, z); }
  return (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const c = cells.get(key(a, b)); if (c) for (let q = 0; q < c.length; q += 2) if (Math.hypot(c[q] - x, c[q + 1] - z) < r) return true; } return false; };
}
