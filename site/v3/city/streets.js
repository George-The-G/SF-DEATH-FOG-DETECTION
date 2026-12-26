/* Every street of San Francisco as the map draws it, from the graph and the heights that the skater rides on (game/data/roads.bin).
   Three rules keep anything from being drawn over anything else:
   1. A street is drawn once. When game/render/roads.js has built a 500 m tile in detail, that tile leaves this mesh (setTile).
   2. Weather is the colour of the street itself, never a layer on top of it.
   3. The lines of the runs lie inside their street. Runs that share a street share its line side by side; a chosen run takes the whole line.
   Streets keep their true width, but never get thinner than a few pixels, so the map reads from any height. Render only. */
import { createRoadSurface, miters } from '../game/world/roads.js';

const TEXW = 4096, NONE = 255, BLOCK = 2500;     // wetness texture width, the value for no data, size of a culled piece (m)
const FLAT = 0.35, HILL = 0.25, SPAN = 45;       // a point of the street goes if it is this close to a straight line (m, sideways and up); longest piece
const PX = [1.0, 1.3, 1.6], PX_RUN = 3.4;        // least half width by street class, and of a street with a run on it (css pixels)
const LINE = 0.5, PX_LINE = 1.7;                 // the line of a run: share of the street, least half width in pixels

const wetGLSL = `
  uniform sampler2D uWet, uSun, uTs; uniform float uMode, uRows, uFa, uFb, uU;
  float pix(int s, float fr){ ivec2 p = ivec2(s & 4095, int(fr + .5) * int(uRows + .5) + (s >> 12)); return (uMode > 1.5 ? texelFetch(uTs, p, 0).r : uMode > .5 ? texelFetch(uSun, p, 0).r : texelFetch(uWet, p, 0).r) * 255.; }
  vec2 at(float c){ int s = int(c + .5); float a = pix(s, uFa), b = pix(s, uFb); if (a > 254.5) a = b; if (b > 254.5) b = a; return a > 254.5 ? vec2(0.) : vec2(mix(a, b, uU), 1.); }
  vec2 street(vec3 c){ vec2 a = at(c.x), b = at(c.y); float w = a.y * (1. - c.z) + b.y * c.z; return w > 0. ? vec2((a.x * a.y * (1. - c.z) + b.x * b.y * c.z) / w, 1.) : vec2(0.); }`;
/* toward: move a point this many metres along the view ray, in depth only
   above: how far a street in a wood is moved, so that from a height its colour shows through the crowns. It comes in with height and distance, so nothing switches; down on the street it is 0.
   It is as far as it takes to pass over what stands 42 m (drawn) above the street there, a tall tree, so the flatter one looks, the farther. p: the point */
export const ABOVE = `uniform float uAbove; attribute float aWood;
  float above(float w, vec3 p){ float d = distance(cameraPosition, p); return aWood * uAbove * min(320., 42. * d / max(1., cameraPosition.y - p.y)) * smoothstep(150., 600., w); }`;
const viewGLSL = `
  uniform float uPx; ${ABOVE}
  vec4 toward(vec4 p, float m){ p.z += projectionMatrix[3].z * m / max(p.w, 1.); return p; }`;
const VERT = `
  attribute vec2 aOff; attribute vec3 aCol; attribute vec4 aInfo;   // sideways (half units), wetness columns A, B and mix, then: half width cm, tile, least pixels x 10, bits (1 district, 2 round end, 8.. order)
  uniform sampler2D uTiles; uniform vec2 uShow;
  varying float vAcross; varying vec2 vWet;
  ${wetGLSL}${viewGLSL}
  void main(){
    float bits = aInfo.w, dist = mod(bits, 2.), order = floor(bits / 8.);
    if (texelFetch(uTiles, ivec2(int(aInfo.y + .5), 0), 0).r > .5 || (dist > .5 ? uShow.x : uShow.y) < .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
    float w = (projectionMatrix * viewMatrix * vec4(position, 1.)).w, hw = aInfo.x * .01, wide = max(hw, uPx * w * aInfo.z * .1);
    vAcross = mod(floor(bits / 2.), 2.) > .5 ? 0. : float(gl_VertexID & 1) * 2. - 1.; vWet = street(aCol);
    gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(aOff.x, 0., aOff.y) * 2. * wide, 1.);
    gl_Position = toward(gl_Position, .3 + .003 * w + .5 * (wide - hw) + order * (.05 + .0004 * w) + above(w, position));
  }`;
const RAMPS = `
  vec3 sunramp(float v){ float t = clamp(v / 90., 0., 1.);
    vec3 a = vec3(.1412,.1882,.3020), b = vec3(.3569,.3098,.4941), c = vec3(.7098,.4039,.2902), d = vec3(.9412,.6353,.2275), e = vec3(1.,.8784,.5412);
    if (t < .22) return mix(a, b, t / .22); if (t < .48) return mix(b, c, (t - .22) / .26); if (t < .72) return mix(c, d, (t - .48) / .24); return mix(d, e, (t - .72) / .28); }
  vec3 tempramp(float v){ float f = (v / 4. - 10.) * 1.8 + 32.; float t = clamp((f - 40.) / 40., 0., 1.);
    vec3 a = vec3(.2314,.4353,.8784), b = vec3(.3725,.7059,.9098), c = vec3(.9098,.9020,.7843), d = vec3(.9490,.6510,.3529), e = vec3(.8980,.3255,.2392);
    if (t < .28) return mix(a, b, t / .28); if (t < .52) return mix(b, c, (t - .28) / .24); if (t < .76) return mix(c, d, (t - .52) / .24); return mix(d, e, (t - .76) / .24); }`;
const frag = (ramp) => `
  precision highp float;
  uniform float uMode, uLook, uPlain; varying float vAcross; varying vec2 vWet;
  ${ramp}${RAMPS}
  void main(){
    vec3 c = vWet.y < .5 || uPlain > .5 ? vec3(.25, .28, .34) : uMode > 1.5 ? tempramp(vWet.x) : uMode > .5 ? sunramp(vWet.x) : ramp(vWet.x);
    gl_FragColor = vec4(c * (.93 - .2 * smoothstep(.7, 1., abs(vAcross))), uLook);
  }`;
const LINE_VERT = `
  attribute vec2 aOff; attribute vec4 aRun;                          // sideways (half units); half width, bits of the runs, arc length, -
  uniform float uRun; uniform vec2 uShow; varying float vAcross, vArc; varying float vBits;
  ${viewGLSL}
  void main(){
    float w = (projectionMatrix * viewMatrix * vec4(position, 1.)).w, on = uRun >= 0. && mod(floor(aRun.y / exp2(uRun)), 2.) > .5 ? 1. : 0.;
    float wide = max(aRun.x * ${LINE.toFixed(2)}, uPx * w * (${PX_LINE.toFixed(1)} + 1. * on));
    vAcross = float(gl_VertexID & 1) * 2. - 1.; vArc = aRun.z; vBits = aRun.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + vec3(aOff.x, 0., aOff.y) * 2. * wide, 1.);
    gl_Position = toward(gl_Position, .3 + .003 * w + .5 * (max(aRun.x, uPx * w * ${PX_RUN.toFixed(1)}) - aRun.x) + 24. * (.05 + .0004 * w) + above(w, position)); // as its street, and a step above the highest order
  }`;
const LINE_FRAG = `
  precision highp float;
  uniform vec3 uCols[16]; uniform float uRun, uDash, uLines; varying float vAcross, vArc; varying float vBits;
  void main(){
    int bits = int(vBits + .5), n = 0; for (int i = 0; i < 16; i++) n += (bits >> i) & 1;
    bool on = uRun >= 0. && ((bits >> int(uRun + .5)) & 1) == 1;
    float x = (vAcross * .5 + .5) * float(n), slot = floor(min(x, float(n) - .001)), e = abs(x - slot - .5) * 2.; vec3 c = vec3(0.); int k = 0;
    if (on) { c = uCols[int(uRun + .5)]; e = abs(vAcross); }
    else for (int i = 0; i < 16; i++) if (((bits >> i) & 1) == 1) { if (k == int(slot)) c = uCols[i]; k++; }
    float f = vArc / uDash, ph = fract(f), aa = clamp(fwidth(f), 1e-4, .2), a = on ? 1. : smoothstep(0., aa, ph) * (1. - smoothstep(.62, .62 + aa, ph));
    c = mix(c, vec3(.03, .06, .11), smoothstep(.72, .86, on ? e : abs(vAcross)));
    if (a * uLines < .02) discard; gl_FragColor = vec4(c, a * uLines);
  }`;

/// Which runs use each street, and the streets of each run in riding order. Bit i is run i.
export function runStreets(graph, routes) {
  const mask = new Map(), list = [];
  routes.forEach((r, i) => { let arc = 0; for (const [e, dir] of r.edges) { if (!mask.has(e)) { mask.set(e, 0); list.push({ e, dir, arc }); } mask.set(e, mask.get(e) | 1 << i); arc += graph.edgeLen[e]; } });
  for (const q of list) q.mask = mask.get(q.e);
  return { mask, list };
}

/// Points of a street worth keeping for the map: the bends and the hills.
export function thin(g, e) {
  const { px, py, pz, ps } = g, a = g.polyOff[e], b = g.polyOff[e + 1] - 1, keep = [a]; let from = a;
  while (from < b) {
    let to = from + 1;
    for (let t = from + 2; t <= b && ps[t] - ps[from] <= SPAN; t++) {
      const dx = px[t] - px[from], dz = pz[t] - pz[from], L = Math.hypot(dx, dz) || 1; let ok = true;
      for (let k = from + 1; k < t && ok; k++) {
        const ex = px[k] - px[from], ez = pz[k] - pz[from], u = (ps[k] - ps[from]) / (ps[t] - ps[from]);
        ok = Math.abs(ex * dz - ez * dx) / L < FLAT && Math.abs(py[from] + (py[t] - py[from]) * u - py[k]) < HILL;
      }
      if (!ok) break; to = t;
    }
    keep.push(to); from = to;
  }
  return keep;
}

/// Mesh data of the whole city's streets, and of the lines of the runs. Plain arrays, so tests can read them.
export function streetArrays(graph, routes, EX) {
  const g = graph, { mx, mz } = miters(g), { mask, list } = runStreets(g, routes), tileOf = new Uint16Array(g.nEdges);
  g.tiles.forEach(([, , first, count], t) => tileOf.fill(t, first, first + count));
  const P = [], O = [], C = [], I = [], blocks = new Map();
  const block = (t) => { const [tx, tz] = g.tiles[t], k = Math.floor(tx * 500 / BLOCK) * 1000 + Math.floor(tz * 500 / BLOCK); let b = blocks.get(k); if (!b) blocks.set(k, b = []); return b; };
  const col = (e, s) => { const o = g.wetOff[e], n = g.wetOff[e + 1] - o, f = Math.min(n - 1, Math.max(0, s / (g.edgeLen[e] || 1) * (n - 1))), a = Math.floor(f); return [g.wetCol[o + a], g.wetCol[o + Math.min(n - 1, a + 1)], f - a]; };
  const i16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 16383)));
  const info = (e) => [Math.round(g.edgeHalfW[e] * 100), tileOf[e], Math.round((mask.has(e) ? PX_RUN : PX[Math.min(PX.length - 1, g.edgeClass[e])]) * 10), (g.wetCol[g.wetOff[e]] < 19444 ? 1 : 0) + 8 * ((mask.has(e) ? 16 : Math.min(3, g.edgeClass[e]) * 4) + (e & 3))];
  for (let e = 0; e < g.nEdges; e++) {
    if (g.edgeFlags[e] & 2) continue; // tunnels
    const keep = thin(g, e), v0 = P.length / 3, idx = block(tileOf[e]), inf = info(e), hw = g.edgeHalfW[e];
    keep.forEach((p, k) => {
      const c = col(e, g.ps[p]);
      for (const s of [-1, 1]) { P.push(g.px[p], (g.py[p] + s * hw * g.pbank[p]) * EX, g.pz[p]); O.push(i16(mx[p] * s), i16(mz[p] * s)); C.push(...c); I.push(...inf); }
      if (k) { const v = v0 + 2 * k; idx.push(v - 2, v - 1, v, v - 1, v + 1, v); }
    });
  }
  // a street that turns or ends at a junction with nothing straight ahead gets a round end, so no corner is left open
  for (let n = 0; n < g.nNodes; n++) {
    const arms = []; for (let k = g.nodeOff[n]; k < g.nodeOff[n + 1]; k++) { const e = g.nodeEdge[k]; if (!(g.edgeFlags[e] & 2)) { const at = g.edgeA[e] === n, p = at ? g.polyOff[e] : g.polyOff[e + 1] - 1, q = at ? p + 1 : p - 1, l = Math.hypot(g.px[q] - g.px[p], g.pz[q] - g.pz[p]) || 1; arms.push({ e, x: (g.px[q] - g.px[p]) / l, z: (g.pz[q] - g.pz[p]) / l, at }); } }
    if (!arms.length) continue;
    const top = arms.reduce((a, b) => (g.edgeHalfW[b.e] > g.edgeHalfW[a.e] ? b : a));
    if (arms.some((a) => a !== top && a.x * top.x + a.z * top.z < -0.985)) continue;
    const e = top.e, c = col(e, top.at ? 0 : g.edgeLen[e]), inf = info(e), v0 = P.length / 3, idx = block(tileOf[e]), hw = g.edgeHalfW[e], K = 8; inf[3] += 2;
    for (let k = 0; k < K; k++) { const t = k / K * 2 * Math.PI, x = Math.cos(t), z = Math.sin(t); P.push(g.nodeX[n], (g.nodeY[n] + hw * (x * g.nodeGx[n] + z * g.nodeGz[n])) * EX, g.nodeZ[n]); O.push(i16(x), i16(z)); C.push(...c); I.push(...inf); }
    for (let k = 1; k < K - 1; k++) idx.push(v0, v0 + k, v0 + k + 1);
  }
  // the runs: strips in riding direction, joined over junctions where one run street leads into one other
  const LP = [], LO = [], LR = [], LI = [], ends = new Map();
  const strips = list.map((q) => {
    const a = g.polyOff[q.e], b = g.polyOff[q.e + 1] - 1, pts = []; for (let p = a; p <= b; p++) pts.push(p); if (q.dir < 0) pts.reverse();
    const s = { ...q, pts, off: pts.map((p) => [mx[p] * q.dir, mz[p] * q.dir]) }, A = q.dir > 0 ? g.edgeA[q.e] : g.edgeB[q.e], B = q.dir > 0 ? g.edgeB[q.e] : g.edgeA[q.e];
    for (const [n, i] of [[A, 0], [B, pts.length - 1]]) { if (!ends.has(n)) ends.set(n, []); ends.get(n).push([s, i]); }
    return s;
  });
  for (const at of ends.values()) if (at.length === 2 && (at[0][1] === 0) !== (at[1][1] === 0)) {
    const [u, v] = at.map(([s, i]) => s.off[i]), x = u[0] + v[0], z = u[1] + v[1], k = 2 / Math.max(0.5, x * x + z * z); at.forEach(([s, i]) => { s.off[i] = [x * k, z * k]; });
  }
  for (const s of strips) s.pts.forEach((p, k) => {
    const v = LP.length / 3, arc = s.arc + (s.dir > 0 ? g.ps[p] : g.edgeLen[s.e] - g.ps[p]);
    for (const sd of [-1, 1]) { LP.push(g.px[p], g.py[p] * EX, g.pz[p]); LO.push(i16(s.off[k][0] * sd), i16(s.off[k][1] * sd)); LR.push(g.edgeHalfW[s.e], s.mask, arc, 0); }
    if (k) LI.push(v - 2, v - 1, v, v - 1, v + 1, v);
  });
  return { pos: new Float32Array(P), off: new Int16Array(O), col: new Float32Array(C), info: new Uint16Array(I), blocks: [...blocks.values()].map((b) => new Uint32Array(b)),
    line: { pos: new Float32Array(LP), off: new Int16Array(LO), run: new Float32Array(LR), idx: new Uint32Array(LI) }, mask };
}

/// Where the woods are: a function that gives 0 to 255 for every point of pos [x, y, z, ...], by the trees around it. S: all trees (standing() in game/render/trees.js).
export function woodMap(S) {
  const C = 25, key = (a, b) => a * 100003 + b, n = new Map();
  for (let i = 0; i < S.n; i++) if (S.wood[i]) { const k = key(Math.floor(S.x[i] / C), Math.floor(S.z[i] / C)); n.set(k, (n.get(k) || 0) + 1); }
  return (pos) => {
    const out = new Uint8Array(pos.length / 3);
    for (let v = 0; v < out.length; v++) { const a = Math.floor(pos[v * 3] / C), b = Math.floor(pos[v * 3 + 2] / C); let t = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) t += n.get(key(a + i, b + j)) || 0; out[v] = Math.min(255, t * 32); }
    return out;
  };
}

/// Draw the streets. graph and routes come from loadStreets (game/world/roads.js).
export function createStreets({ THREE, scene, camera, graph, routes, EX, glslRamp }) {
  const g = graph, A = streetArrays(g, routes, EX), nT = g.tiles.length, tileState = new Uint8Array(nT);
  const red = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  const blank = red(new Uint8Array([NONE]), 1, 1), tiles = red(tileState, nT, 1), tex = [blank, blank, blank], KEY = ['uWet', 'uSun', 'uTs'];
  const uniforms = { uWet: { value: blank }, uSun: { value: blank }, uTs: { value: blank }, uMode: { value: 0 }, uRows: { value: 1 }, uFa: { value: 0 }, uFb: { value: 0 }, uU: { value: 0 }, uPx: { value: 0.001 }, uTiles: { value: tiles },
    uShow: { value: new THREE.Vector2(1, 1) }, uLook: { value: 1 }, uPlain: { value: 0 }, uLines: { value: 1 }, uRun: { value: -1 }, uDash: { value: 30 }, uCols: { value: Array.from({ length: 16 }, () => new THREE.Color(0x5ef2ff)) } };
  uniforms.uAbove = uniforms.uLines; // both are 0 on the street and 1 from 350 m up
  const opts = { uniforms, transparent: true, side: THREE.DoubleSide };
  const mat = new THREE.ShaderMaterial({ ...opts, vertexShader: VERT, fragmentShader: frag(glslRamp), depthFunc: THREE.LessDepth }), lineMat = new THREE.ShaderMaterial({ ...opts, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, depthWrite: false });
  const group = new THREE.Group(); group.name = 'streets'; scene.add(group); const geoms = [];
  const attr = { position: new THREE.BufferAttribute(A.pos, 3), aOff: new THREE.BufferAttribute(A.off, 2, true), aCol: new THREE.BufferAttribute(A.col, 3), aInfo: new THREE.BufferAttribute(A.info, 4) };
  const add = (attrs, pos, idx, m, order) => {
    const q = new THREE.BufferGeometry(); for (const k in attrs) q.setAttribute(k, attrs[k]); q.setIndex(new THREE.BufferAttribute(idx, 1));
    const box = new THREE.Box3(), v = new THREE.Vector3(); for (const i of idx) box.expandByPoint(v.fromArray(pos, i * 3)); q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); q.boundingSphere.radius += 80;
    const o = new THREE.Mesh(q, m); o.renderOrder = order; o.matrixAutoUpdate = false; group.add(o); geoms.push(q); return o;
  };
  for (const idx of A.blocks) add(attr, A.pos, idx, mat, 9);
  const L = A.line, lines = L.idx.length ? add({ position: new THREE.BufferAttribute(L.pos, 3), aOff: new THREE.BufferAttribute(L.off, 2, true), aRun: new THREE.BufferAttribute(L.run, 4) }, L.pos, L.idx, lineMat, 10) : null;

  // one sample per column of the weather files, for what the app looks up by place (a tap, the wetness of a run). Columns no street uses lie nowhere (NaN).
  const S = g.nWet, samples = { S, x: new Float32Array(S).fill(NaN), y: new Float32Array(S).fill(NaN), z: new Float32Array(S).fill(NaN), mask: new Uint16Array(S), cls: new Uint8Array(S).fill(1), st: new Uint32Array(S), names: g.streets };
  for (let e = 0, p = 0; e < g.nEdges; e++) {
    const o = g.wetOff[e], n = g.wetOff[e + 1] - o, m = A.mask.get(e) || 0; p = g.polyOff[e];
    for (let i = 0; i < n; i++) {
      const c = g.wetCol[o + i], s = g.edgeLen[e] * i / Math.max(1, n - 1); if (samples.x[c] === samples.x[c] && !m) continue;
      while (p < g.polyOff[e + 1] - 2 && g.ps[p + 1] < s) p++;
      const u = Math.min(1, (s - g.ps[p]) / (g.ps[p + 1] - g.ps[p] || 1));
      samples.x[c] = g.px[p] + (g.px[p + 1] - g.px[p]) * u; samples.y[c] = (g.py[p] + (g.py[p + 1] - g.py[p]) * u) * EX; samples.z[c] = g.pz[p] + (g.pz[p + 1] - g.pz[p]) * u;
      samples.st[c] = g.edgeStreet[e]; samples.mask[c] |= m; if (m) samples.cls[c] = 0;
    }
  }

  let u8 = null, nF = 1, stride = S, road = null, vis = true, look = 1, lineLook = 1;
  const show = () => { group.visible = vis && (look > 0.001 || lineLook > 0.001); if (lines) lines.visible = lineLook > 0.01; };
  function upload(which, data, frames, cols) { // cols may be fewer than S: a past night covers the two districts only
    if (data.length !== frames * cols) throw new Error(`street data has ${data.length} bytes, expected ${frames * cols}`);
    const R = Math.ceil(S / TEXW), buf = new Uint8Array(TEXW * R * frames).fill(NONE), n = Math.min(cols, S);
    for (let f = 0; f < frames; f++) buf.set(data.subarray(f * cols, f * cols + n), f * R * TEXW);
    if (tex[which] !== blank) tex[which].dispose(); tex[which] = red(buf, TEXW, R * frames); uniforms[KEY[which]].value = tex[which]; uniforms.uRows.value = R;
  }
  const api = {
    mesh: group, samples, uniforms, lines, stats: { vertices: A.pos.length / 3, triangles: A.blocks.reduce((n, b) => n + b.length / 3, 0), pieces: A.blocks.length },
    /// Wetness, one byte per column and frame, 255 = no data.
    setNight(data, frames, cols = S) { u8 = data; nF = frames; stride = cols; upload(0, data, frames, cols); api.setFrame(uniforms.uFa.value + uniforms.uU.value); },
    /// Sunshine ('sun') or road temperature ('ts'), same layout.
    setAlt(data, frames, cols = S, kind = 'sun') { upload(kind === 'ts' ? 2 : 1, data, frames, cols); },
    /// 0 wetness, 1 sunshine, 2 road temperature.
    setMode(m) { uniforms.uMode.value = m; }, get mode() { return uniforms.uMode.value; },
    /// Plain streets: grey, as a street without data, in place of any weather colour. The lines of the runs stay.
    setPlain(v) { uniforms.uPlain.value = v ? 1 : 0; }, get plain() { return uniforms.uPlain.value > 0; },
    setFrame(f) { f = Math.min(Math.max(f, 0), nF - 1); const a = Math.floor(f); uniforms.uFa.value = a; uniforms.uFb.value = Math.min(a + 1, nF - 1); uniforms.uU.value = f - a; },
    /// Weather columns of a run, both sides of its street, by each 20 m of it: the wetness figures of a run come from these. id as in routes.json.
    runColumns(id) { const r = routes.find((q) => q.id === id); return new Map(r ? r.wetCols.map((c, i) => [i, c]).filter(([, c]) => c.length) : []); },
    /// The wetness shown now, by column; -1 = no data.
    fillWet(out, f) {
      out.fill(-1); if (!u8) return out;
      f = Math.min(Math.max(f, 0), nF - 1); const a = Math.floor(f), b = Math.min(a + 1, nF - 1), u = f - a;
      for (let k = 0, n = Math.min(S, stride); k < n; k++) { const p = u8[a * stride + k], q = u8[b * stride + k]; out[k] = p === NONE ? (q === NONE ? -1 : q) : q === NONE ? p : p + (q - p) * u; }
      return out;
    },
    setRoute(i) { uniforms.uRun.value = i; }, setRouteColors(hex) { hex.forEach((h, i) => { if (i < 16) uniforms.uCols.value[i].set(h); }); },
    /// Which streets show: the two districts, the rest of the city.
    setShown(district, city) { uniforms.uShow.value.set(district ? 1 : 0, city ? 1 : 0); }, shown(k) { return k < 19444 ? uniforms.uShow.value.x > 0 : uniforms.uShow.value.y > 0; },
    /// Once a frame: dist = camera to what it looks at, height = of the canvas in css pixels.
    setLod(dist, height) { uniforms.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / height; uniforms.uDash.value = 30 * Math.min(8, Math.max(1, dist / 450)); },
    /// A tile of game/render/roads.js is built (true) or gone (false).
    setTile(t, built) { const v = built ? 255 : 0; if (tileState[t] !== v) { tileState[t] = v; tiles.needsUpdate = true; } },
    /// How much of the map's look is left, 1 from above to 0 on the street: of the streets and of the lines of the runs.
    setLook(streets, line) { uniforms.uLook.value = Math.min(1, streets * 4); uniforms.uLines.value = line; look = streets; lineLook = line; show(); },
    setVisible(v) { vis = v; show(); },
    /// woods: a woodMap(). There the streets show through the crowns from a height. Without this call no street does.
    setWoods(woods) {
      const near = new THREE.BufferAttribute(woods(A.pos), 1, true); for (const q of geoms) q.setAttribute('aWood', lines && q === lines.geometry ? new THREE.BufferAttribute(woods(L.pos), 1, true) : near);
    },
    /// The same surface for skate.js, in stretched metres.
    get worldRoad() {
      if (road) return road; const R = createRoadSurface(g);
      const col = (e, s) => { const o = g.wetOff[e], n = g.wetOff[e + 1] - o; return g.wetCol[o + Math.min(n - 1, Math.round(s / (g.edgeLen[e] || 1) * (n - 1)))]; };
      road = {
        roadAt(x, z, hx = 0, hz = 0, reach = 14) { const r = R.at(x, z, hx, hz), d = Math.abs(r.lat), found = r.found && d <= reach; return { found, d, e: r.lat, tx: r.tx, tz: r.tz, y: r.y * EX, k: found ? col(r.edge, r.s) : -1, widthM: found ? 2 * g.edgeHalfW[r.edge] - 2 : 0 }; },
        nearestRoad(x, z, reach) { const r = R.nearest(x, z, reach); return r ? { x: r.x, z: r.z, tx: r.tx, tz: r.tz, k: col(r.edge, r.s) } : null; },
      };
      return road;
    },
    dispose() { scene.remove(group); geoms.forEach((q) => q.dispose()); for (const t of new Set([...tex, blank, tiles])) t.dispose(); mat.dispose(); lineMat.dispose(); },
  };
  return api;
}
