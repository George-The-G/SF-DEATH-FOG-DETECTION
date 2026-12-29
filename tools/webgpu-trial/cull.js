/* WebGPU trial: the graphics chip picks the plants. Every tree, bush and plant of the undergrowth lies in the card's memory once; before each picture compute shaders look at all of them, leave out what is out of
   view or too far, choose how fine each tree is drawn, and write lists and counts that the draws read by themselves (indirect draws). The rules are those of trees.js and brush.js, so the picture is the same. */
import * as W from 'three/webgpu';
const { storage, instanceIndex, attribute, uniform, uniformArray, Fn, wgslFn, wgsl, vec4, uint, float, atomicAdd, atomicStore, renderGroup } = W.TSL;
const KINDS = 13, UNDER = 3, FLOOR = 60000, STEPS = [3, 5, 8, 12, 18, 26, 34]; // STEPS: cards of a bush, up to so many

const FRUSTUM = `fn seen(c: vec3f, r: f32, a: vec4f, b: vec4f, d: vec4f, e: vec4f) -> bool { let p = vec4f(c, 1.); return dot(a, p) > -r && dot(b, p) > -r && dot(d, p) > -r && dot(e, p) > -r; }`;
export function createCull({ renderer, made, scene, port }) {
  const T = made.trees, B = made.brush, group = new W.Group(); group.name = 'picked'; const S = port.treeShared(T.U);
  const planes = Array.from({ length: 4 }, () => new W.Vector4()), P = planes.map((p) => uniform(p).setGroup(renderGroup)), eyeV = new W.Vector3(), eye = uniform(eyeV).setGroup(renderGroup);

  // @sec: what there is. A tree: 8 numbers (place, height | radius and kind.. | tint | shape, ground), and which square it is in
  const cells = T.cells, N = cells.reduce((s, c) => s + c.n, 0), u32 = (a) => new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2);
  const pack = (tree, more, tint, morph, low, n, cell, D, F, at, k0 = 0) => { const M = u32(more), C = tint && u32(tint); for (let k = 0; k < n; k++) { const o = (at + k) * 8; for (let q = 0; q < 4; q++) F[o + q] = tree[k * 4 + q]; D[o + 4] = M[k]; D[o + 5] = C ? C[k] : 0; D[o + 6] = morph ? morph[k * 2] | morph[k * 2 + 1] << 8 : 0; F[o + 7] = low[k]; if (cell) { cell[(at + k) * 2] = k0; cell[(at + k) * 2 + 1] = k; } } };
  const D = new Uint32Array((N + FLOOR) * 8), F = new Float32Array(D.buffer), home = new Uint32Array(N * 2); let at = 0; cells.forEach((c, i) => { pack(c.tree, c.more, c.tint, c.morph, c.low, c.n, home, D, F, at, i); at += c.n; });
  const plantsA = new W.StorageBufferAttribute(D, 4), plants = storage(plantsA, 'uvec4', D.length / 4).toReadOnly(), homes = storage(new W.StorageBufferAttribute(home, 2), 'uvec2', N).toReadOnly();
  const cellState = Array.from({ length: cells.length }, () => new W.Vector4()), cellU = uniformArray(cellState); // how many of a square are on, and whether as bodies
  const bushN = B.squares.reduce((s, q) => s + q.goes.length, 0), bd = new Float32Array(bushN * 12); at = 0; for (const q of B.squares) { const g = q.g.attributes, n = q.goes.length; for (let k = 0; k < n; k++, at++) { bd.set(g.aBush.array.subarray(k * 4, k * 4 + 4), at * 12); bd.set(g.aTint.array.subarray(k * 4, k * 4 + 4), at * 12 + 4); bd.set(g.aMore.array.subarray(k * 3, k * 3 + 3), at * 12 + 8); } }
  const bushes = storage(new W.StorageBufferAttribute(bd, 4), 'vec4', bushN * 3).toReadOnly();

  // @sec: the draws, each with its own piece of the list
  const draws = [], room = (name, geo, mat, cap, n = geo.index ? geo.index.count : geo.attributes.position.count) => { draws.push({ name, geo, mat, cap, n, indexed: !!geo.index }); return draws.length - 1; };
  const byKind = new Uint32Array(16); for (const c of cells) for (let k = 0; k < c.n; k++) byKind[c.more[k * 4 + 1] & 15]++;
  T.close[0].forEach((m, k) => room('fine' + k, m.geometry, 'fine', Math.min(byKind[k] || 1, 3000))); T.close[1].forEach((m, k) => room('lump' + k, m.geometry, 'lump', Math.min(byKind[k] || 1, 6000)));
  T.low.forEach((m, k) => room('low' + k, m.geometry, 'low', FLOOR)); const PLAIN = room('plain', T.plain, 'plain', N), FLAT = room('flat', T.flat, 'flat', N), BUSH = draws.length; for (const s of STEPS) room('bush' + s, B.shape, 'bush', bushN, s * 6);
  const args = new Uint32Array(draws.length * 5); let total = 0; draws.forEach((d, i) => { d.base = total; total += d.cap; args.set([d.n, 0, 0, 0, 0], i * 5); });
  const indirect = new W.IndirectStorageBufferAttribute(args, 1), count = storage(indirect, 'uint', args.length).toAtomic(), listA = new W.StorageBufferAttribute(new Uint32Array(total), 1), list = storage(listA, 'uint', total), listR = storage(listA, 'uint', total).toReadOnly();
  const bases = uniformArray(draws.map((d) => new W.Vector4(d.base, d.cap, 0, 0)));
  const add = (draw, what) => { const n = atomicAdd(count.element(draw.mul(5).add(1)), uint(1)).toVar(), b = bases.element(draw); W.TSL.If(n.lessThan(uint(b.y)), () => { list.element(uint(b.x).add(n)).assign(what); }); };

  // @sec: picking
  const frustum = wgsl(FRUSTUM, []), reset = Fn(() => { atomicStore(count.element(instanceIndex.mul(5).add(1)), uint(0)); })().compute(draws.length);
  // .x bits: 1 seen as a body or outline, 2 as lumps (fine), 4 as lumps (coarse)
  const judge = wgslFn(`fn judgeTree(tree: vec4f, m: u32, low: f32, cell: vec4f, k: u32, eye: vec3f, A: vec4f, B: vec4f, ring4: vec4f, a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> u32 {
    let M = vec4f(vec4u(m & 255u, (m >> 8u) & 255u, (m >> 16u) & 255u, m >> 24u)); let rt = root(tree, low, ring4); let far = distance(eye, rt); var r = 0u;
    if (f32(k) < cell.x) { let G = grown(far, tree, M, A.x, B.x); if (G.g > 0. && (cell.y < .5 || far > .7 * A.z) && seen(rt + vec3f(0., G.H * .5, 0.), length(vec2f(G.H * .55, G.R * 1.2)) + 1.5, a, b, c, d)) { r = 1u; } }
    let near = distance(eye, tree.xyz); if (near <= A.z && seen(tree.xyz + vec3f(0., tree.w * .75, 0.), tree.w * .75 + 12., a, b, c, d)) { r |= select(4u, 2u, near < A.y); } return r; }`, [S.code, frustum]);
  const pick = Fn(() => {
    const i = instanceIndex, a = plants.element(i.mul(2)).toVar(), b = plants.element(i.mul(2).add(1)).toVar(), h = homes.element(i), cell = cellU.element(h.x).toVar(), tree = W.TSL.uintBitsToFloat(a).toVar();
    const r = judge({ tree, m: b.x, low: W.TSL.uintBitsToFloat(b.w), cell, k: h.y, eye, A: S.A, B: S.B, ring4: S.ring, a: P[0], b: P[1], c: P[2], d: P[3] }).toVar(), kind = b.x.shiftRight(8).bitAnd(15).toVar();
    W.TSL.If(r.bitAnd(1).equal(uint(1)), () => { add(W.TSL.select(cell.y.greaterThan(.5), uint(PLAIN), uint(FLAT)), i); });
    W.TSL.If(r.greaterThan(uint(1)), () => { add(W.TSL.select(r.bitAnd(2).equal(uint(2)), kind, kind.add(KINDS)), i); });
  })().compute(N);
  const floorN = uniform(0, 'uint'), judgeLow = wgslFn(`fn judgeLow(p: vec4f, m: u32, eye: vec3f, under: f32, a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> bool { return distance(eye, p.xyz) < under * f32(m >> 24u) / 255. * 4. && seen(p.xyz, max(p.w, f32(m & 255u) / 25.) * 1.3 + 1., a, b, c, d); }`, [frustum]);
  const pickLow = Fn(() => {
    const i = instanceIndex.add(N).toVar(); W.TSL.If(instanceIndex.lessThan(floorN), () => { const p = W.TSL.uintBitsToFloat(plants.element(i.mul(2))).toVar(), m = plants.element(i.mul(2).add(1)).x.toVar();
      W.TSL.If(judgeLow({ p, m, eye, under: S.A.w, a: P[0], b: P[1], c: P[2], d: P[3] }), () => { add(m.shiftRight(8).bitAnd(15).sub(KINDS).add(KINDS * 2), i); }); });
  })().compute(FLOOR);
  const hold = uniform(B.hold.value), ring4 = uniform(B.ring.value).setGroup(renderGroup), judgeBush = wgslFn(`fn judgeBush(s: vec4f, more: vec4f, eye: vec3f, hold: f32, ring4: vec4f, a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> f32 {
    let foot = s.xyz + vec3f(0., seat(s.xz, more.y, ring4), 0.); let far = distance(eye, foot); if (far >= hold * sqrt(s.w * more.x) * more.z || !seen(foot + vec3f(0., more.x * .5, 0.), max(s.w, more.x) * 2.4 + .5, a, b, c, d)) { return 0.; } return ceil(clamp(1360. / max(far, 1.), 3., 34.)); }`, [S.code, frustum]);
  const pickBush = Fn(() => {
    const i = instanceIndex, n = judgeBush({ s: bushes.element(i.mul(3)), more: bushes.element(i.mul(3).add(2)), eye, hold, ring4, a: P[0], b: P[1], c: P[2], d: P[3] }).toVar();
    W.TSL.If(n.greaterThan(0), () => { const d = uint(BUSH).toVar(); for (const s of STEPS.slice(0, -1)) d.addAssign(W.TSL.select(n.greaterThan(s), uint(1), uint(0))); add(d, i); });
  })().compute(bushN);

  // @sec: drawing them. Every vertex knows where its draw's piece of the list begins (aBase)
  const me = () => listR.element(attribute('aBase', 'uint').add(instanceIndex)), bytes = (v) => vec4(v.bitAnd(255), v.shiftRight(8).bitAnd(255), v.shiftRight(16).bitAnd(255), v.shiftRight(24)), mats = {};
  const material = (id, like) => { const m = new W.NodeMaterial(); m.side = like.side; m.fog = false; m.name = 'picked-' + id; m.emissive = like.emissive; return m; };
  for (const [id, like] of [['fine', T.mats.fine], ['lump', T.mats.lump], ['low', T.mats.low], ['plain', T.mats.plain], ['flat', T.mats.flat]]) {
    const i = me(), a = plants.element(i.mul(2)), b = plants.element(i.mul(2).add(1)); port.treeNodes(mats[id] = material(id, like), id, T.U, { T: W.TSL.uintBitsToFloat(a), M: bytes(b.x), C: bytes(b.y).div(255), P: bytes(b.z).xy.div(255), low: W.TSL.uintBitsToFloat(b.w) });
  }
  { const i = me().mul(3); port.brushNodes(mats.bush = material('bush', B.mat), { uSprig: { value: B.leaf }, uHold: B.hold, uRing: B.ring }, { S: bushes.element(i), C: bushes.element(i.add(1)), more: bushes.element(i.add(2)).xyz }); }
  draws.forEach((d, i) => {
    const g = new W.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'aCard', 'aLimb', 'aShade', 'aTo', 'aToN']) if (d.geo.attributes[k]) g.setAttribute(k, d.geo.attributes[k]); g.setIndex(d.geo.index); g.setAttribute('aBase', new W.BufferAttribute(new Uint32Array(d.geo.attributes.position.count).fill(d.base), 1));
    g.setIndirect(indirect, i * 20); const m = new W.Mesh(g, mats[d.mat]); m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = 'picked-' + d.name; group.add(m);
  });
  const M4 = new W.Matrix4(); let floorWas = null;
  return {
    group, N, bushN, draws, total, indirect,
    /// Before each picture, after the game's own update.
    run(camera, e) {
      eyeV.copy(e); M4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const m = M4.elements, row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]], w = row(3); [[0, 1], [0, -1], [1, 1], [1, -1]].forEach(([r, s], i) => { const q = row(r).map((v, k) => w[k] + s * v), l = Math.hypot(q[0], q[1], q[2]); planes[i].set(q[0] / l, q[1] / l, q[2] / l, q[3] / l); });
      cells.forEach((c, i) => cellState[i].set(c.mesh.visible ? c.mesh.geometry.instanceCount : 0, c.mesh.geometry === c.solid ? 1 : 0, 0, 0)); // told by trees.js
      if (T.floor !== floorWas) { floorWas = T.floor; let n = 0; for (const u of floorWas) { const k = Math.min(u.tree.length / 4, FLOOR - n); if (k <= 0) break; pack(u.tree, Uint8Array.from(u.more), null, null, u.low, k, null, D, F, N + n); n += k; } floorN.value = n; plantsA.clearUpdateRanges(); plantsA.addUpdateRange(N * 8, n * 8); plantsA.needsUpdate = true; }
      renderer.compute([reset, pick, pickLow, pickBush]);
    },
  };
}
