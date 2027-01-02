/* Many things of one kind, drawn from one buffer. A city is hundreds of separate meshes that differ only in their numbers: squares of buildings, squares of trees, pieces of road. WebGL has to change buffers for each of them;
   WebGPU can start a draw anywhere in a buffer. So the numbers of all of them are laid into one place, the state is set once for each kind, and each thing is one short call. What is drawn stays the same.
     things with instances (InstancedMesh, InstancedBufferGeometry): their instances share a Store, those with the same shape and paint a Kind, and each is a range of instances
     plain meshes of one material: their points and indices share a Store, each is a range of indices
   Things that keep changing or moving, see-through ones and those with an order of their own are drawn as before. The game's objects stay as they are; only what the graphics card gets is laid out anew. */
const REST = 600 /* pictures a thing may be out of sight before its place is given away */, RESTLESS = 12 /* changes within REST pictures that make it a thing drawn on its own */, MOVES = 4 /* moves that do the same */, CALM = 120 /* until it has stood still for so many pictures */, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/// Room in a line of numbers: take(n) -> where, or -1; give(at, n).
export function createRoom(size) {
  let holes = [[0, size]]; return {
    get size() { return size; },
    take(n) { for (let i = 0; i < holes.length; i++) { const h = holes[i]; if (h[1] < n) continue; const at = h[0]; h[0] += n; h[1] -= n; if (!h[1]) holes.splice(i, 1); return at; } return -1; },
    give(at, n) { let i = holes.findIndex((h) => h[0] > at); if (i < 0) i = holes.length; holes.splice(i, 0, [at, n]); const b = holes[i + 1]; if (b && at + n === b[0]) { holes[i][1] += b[1]; holes.splice(i + 1, 1); } const a = holes[i - 1]; if (a && a[0] + a[1] === at) { a[1] += holes[i][1]; holes.splice(i, 1); } },
    grow(to) { const was = size; size = to; this.give(was, to - was); },
  };
}

/// The game takes the numbers that several shapes share off a shape before it goes (city/laser.js, meshOf below). Three then takes them for its own and deletes them on the graphics card, and WebGPU throws away the whole
/// next picture. Only a thing's own instances may go with it.
export function keepShared(renderer) {
  const G = renderer._geometries; G.deleteNodeAttributes = (o) => { if (o.object.gpuKind) return; const has = new Set(Object.values(o.geometry.attributes)); for (const a of o.getAttributes()) if (a.isInstancedBufferAttribute && !has.has(a)) G.attributes.delete(renderer.backend.getBufferAttribute(a)); };
}

/// left(object): it is laid out, but not drawn in this picture (renderer.js, ahead).
export function createPools(W, renderer, left = () => false) {
  const stores = new Map(), slots = new WeakMap(), kinds = new Map(), ids = new WeakMap(); let made = 0, frame = 0; const stats = { things: 0, kinds: 0 };
  const idOf = (o) => { let i = ids.get(o); if (!i) ids.set(o, i = ++made); return i; }, wide = (a) => { const b = a.array.BYTES_PER_ELEMENT; let n = a.itemSize; while (n * b % 4) n++; return n; }, layout = (list) => list.map(([k, a]) => `${k}:${a.itemSize}${a.array.constructor.name}${a.normalized ? 'n' : ''}${a.gpuType || ''}`).join();

  // @sec: a store
  /// One buffer for each attribute, for all things that have the same attributes. indexed: the things also bring indices, which have a line of their own.
  function createStore(list, per, indexed) {
    const S = { room: createRoom(0), at: {}, version: 0, ir: indexed ? createRoom(0) : null, index: null, all: new Set() };
    const fresh = (a, n) => { const q = new (per ? W.InstancedBufferAttribute : W.BufferAttribute)(new a.array.constructor(n * wide(a)), wide(a), a.normalized); if (a.gpuType) q.gpuType = a.gpuType; return q; };
    /// A longer line: the old numbers move over, and whoever draws from it takes the new one (version).
    const longer = (room, need, put) => { const was = room.size, to = Math.max(1024, Math.ceil((was + need) * 1.5)); put(was, to); room.grow(to); S.version++; };
    const take = (n) => { let at = S.room.take(n); if (at < 0) { longer(S.room, n, (was, to) => { for (const [k, a] of list) { const old = S.at[k]; let q = old && grown(old, to, 1); if (!q) { q = fresh(a, to); if (old) { q.array.set(old.array); drop(old); } } S.at[k] = q; } }); at = S.room.take(n); } return at; };
    const takeIndex = (n) => { let at = S.ir.take(n); if (at < 0) { longer(S.ir, n, (was, to) => { let q = S.index && grown(S.index, to, 2); if (!q) { q = new W.BufferAttribute(new Uint32Array(to), 1); if (S.index) { q.array.set(S.index.array); drop(S.index); } } S.index = q; }); at = S.ir.take(n); } return at; };
    const lay = (s, parts, index) => {
      for (const [k, a] of parts) { const q = S.at[k], w = q.itemSize, n = a.itemSize, from = a.array; if (w === n) q.array.set(from.subarray(0, s.n * n), s.at * w); else for (let i = 0; i < s.n; i++) for (let j = 0; j < n; j++) q.array[(s.at + i) * w + j] = from[i * n + j]; if (q.version) q.addUpdateRange(s.at * w, s.n * w); q.needsUpdate = true; }
      if (index) { S.index.array.set(index.array.subarray(0, s.ni), s.iat); if (S.index.version) S.index.addUpdateRange(s.iat, s.ni); S.index.needsUpdate = true; }
    };
    S.put = (s, parts, index) => { s.at = take(s.n); if (index) s.iat = takeIndex(s.ni); lay(s, parts, index); s.store = S; S.all.add(s); }; S.lay = lay;
    S.free = (s) => { if (s.store !== S) return; S.room.give(s.at, s.n); if (s.ni) S.ir.give(s.iat, s.ni); s.store = null; S.all.delete(s); }; return S;
  }
  const drop = (a) => { renderer._attributes.delete(a); }; // the graphics card's copy goes at once
  /// A longer line for one that the graphics card has already: the card copies the old numbers itself. Sending them all again was 46 MB in one picture when a street was added in San Francisco. kind: 1 points, 2 indices, as three counts them. null: the card does not have it yet.
  function grown(old, n, kind) {
    const A = renderer._attributes, B = renderer.backend, device = B.device, from = device && B.get(old).buffer; if (!from) return null;
    A.update(old, kind); /* what was laid since the last picture */ const was = old.array, bytes = n * old.itemSize * was.BYTES_PER_ELEMENT, T = was.constructor; let array;
    if (was.buffer.transfer && was.byteLength === was.buffer.byteLength) array = new T(was.buffer.transfer(bytes)); else { array = new T(n * old.itemSize); array.set(was); }
    const q = new old.constructor(array, old.itemSize, old.normalized); if (old.gpuType) q.gpuType = old.gpuType;
    const to = device.createBuffer({ label: old.name, size: Math.ceil(bytes / 4) * 4, usage: from.usage, mappedAtCreation: true }); to.unmap(); /* mapped, as three makes its own: a phone keeps such a buffer where the page can write to it, others get every small change by way of a second buffer */ const E = device.createCommandEncoder(); E.copyBufferToBuffer(from, 0, to, 0, Math.min(from.size, to.size)); device.queue.submit([E.finish()]);
    B.get(q).buffer = to; q.version = 1; A.update(q, kind); drop(old); return q; // three finds a buffer and sends nothing
  }

  // @sec: which things
  /// The numbers of a thing that go into a store, or null when it is not one of those.
  function sort(o, g) {
    const at = g.attributes, all = Object.entries(at); if (all.some(([, a]) => a.isInterleavedBufferAttribute || a.isGLBufferAttribute) || !at.position || Object.keys(g.morphAttributes).length || g.indirect) return null;
    if (o.isInstancedMesh || g.isInstancedBufferGeometry) {
      if (o.morphTexture) return null; const parts = all.filter(([, a]) => a.isInstancedBufferAttribute), shape = all.filter(([, a]) => !a.isInstancedBufferAttribute); if (parts.some(([, a]) => a.meshPerAttribute !== 1)) return null; if (o.isInstancedMesh) { parts.push(['instanceMatrix', o.instanceMatrix]); if (o.instanceColor) parts.push(['instanceColor', o.instanceColor]); } if (!parts.length) return null;
      return { per: true, parts, shape, index: null, corners: g.index, key: 'i' + shape.map(([k, a]) => k + idOf(a)).join() + '|' + (g.index ? idOf(g.index) : 0) };
    }
    return { per: false, parts: all, shape: [], index: g.index, corners: g.index, key: g.index ? 'm' : 'v' };
  }
  const SMALL = 200000, versions = (L) => { let v = 0; for (const a of L.watch) v += a.version; return v; };
  /// Whether the thing still has the numbers it was laid out with. Looking every one up by name for every thing in every picture was a tenth of the page's time, so a shape says it itself when one of them is swapped.
  const still = (o, g, L) => !L.swapped.v && g.index === L.what.corners && (!L.first || (o.instanceMatrix === L.first && o.instanceColor === L.tint)), told = new WeakMap();
  function swaps(g) {
    let S = told.get(g); if (S) return S; told.set(g, S = { v: false, seen: new Set() });
    for (const k of ['setAttribute', 'deleteAttribute']) { const was = g[k]; g[k] = function (...q) { if (k !== 'setAttribute' || this.attributes[q[0]] !== q[1]) { for (const L of S.seen) L.swapped = { v: true }; S.seen.clear(); } return was.apply(this, q); }; } return S;
  }
  /// The same lists of numbers under the same names: only then may two things share a place. A colour that comes later makes it another list.
  const alike = (a, b) => a.length === b.length && a.every(([k, q], i) => k === b[i][0] && q === b[i][1]);
  /// Where a thing is laid. One place a list of numbers: two shapes over the same instances share it. An instanced mesh brings its own instances, so it is known by itself: many of them may share one shape (shoes and hands).
  function slotOf(o, g) {
    const who = o.isInstancedMesh ? o : g, first = o.isInstancedMesh ? o.instanceMatrix : null; let L = slots.get(who);
    if (L?.loose) return null; if (L && L.g === g && still(o, g, L)) return L;
    const loose = () => { if (L) release(L); slots.set(who, { loose: true }); return null; };
    const what = sort(o, g); if (!what) return loose(); const lead = what.parts[0][1], n = what.per ? Math.min(...what.parts.map(([, a]) => a.count)) : lead.count; if (!n || n > SMALL) return loose();
    const line = `${what.per ? 'i' : 'm'}${what.index ? 'x' : ''}|${layout(what.parts)}`; let S = stores.get(line); if (!S) stores.set(line, S = createStore(what.parts, what.per, !!what.index));
    if (L) release(L); else who.addEventListener('dispose', () => { const now = slots.get(who); if (now && !now.loose) release(now); slots.delete(who); });
    let s = what.per ? slots.get(lead) : null; if (s && !alike(s.parts, what.parts)) s = null; if (!s) { s = { n, at: -1, iat: 0, ni: what.index ? what.index.count : 0, store: null, home: S, seen: 0, version: -1, changes: 0, since: frame, parts: what.parts, index: what.index, users: new Set() }; if (what.per) slots.set(lead, s); }
    L = { g, first, tint: o.instanceColor || null, swapped: { v: false }, watch: [...what.parts.map(([, a]) => a), ...what.shape.map(([, a]) => a), ...(g.index ? [g.index] : [])], s, what, count: g.index ? g.index.count : g.attributes.position.count }; slots.set(who, L); s.users.add(L); swaps(g).seen.add(L); return L;
  }
  const release = (L) => { told.get(L.g)?.seen.delete(L); L.s?.users.delete(L); if (L.s?.store) L.s.store.free(L.s); };
  const same = (a, b) => { for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false; return true; };
  /// A kind stands in one place, so a thing that moves in every picture would get a new one each time: a hovering board of 70 parts took 15 times as long. It is drawn on its own while it moves.
  const moves = new WeakMap(), roams = (o) => { const R = moves.get(o); if (!R || !R.alone) return false; const at = o.matrixWorld.elements; if (!same(R.where, at)) { R.where = at.slice(); R.last = frame; } else if (frame - R.last > CALM) { moves.delete(o); return false; } return true; };
  const moved = (o) => { const at = o.matrixWorld.elements, R = moves.get(o); if (!R) { moves.set(o, { where: at.slice(), n: 0, last: frame, alone: false }); return false; } if (same(R.where, at)) return false; if (frame - R.last > CALM) R.n = 0; R.where = at.slice(); R.last = frame; return R.alone = ++R.n >= MOVES; };
  /// The kind a thing belongs to right now; null when it moves too much for one.
  function kindOf(o, g, m, L) {
    let K = L.kind; if (K && K.material === m && same(K.where, o.matrixWorld.elements)) return K; if (moved(o)) return null;
    const key = `${idOf(m)}|${L.what.key}|${idOf(L.s.home)}|${o.matrixWorld.elements.join()}`; K = kinds.get(key);
    if (!K) { K = { material: m, where: o.matrixWorld.elements.slice(), home: L.s.home, L, version: -1, list: [], mesh: null, seen: 0, inst: L.what.per, matrix: !!o.isInstancedMesh, tint: !!o.instanceColor, name: o.name || o.parent?.name || '' }; kinds.set(key, K); } L.kind = K; return K;
  }
  /// The mesh that stands for a kind: the shape's own points, the instances from the store.
  function meshOf(K) {
    const S = K.home; if (K.mesh && K.version === S.version) return K.mesh; const g = K.inst && !K.matrix ? new W.InstancedBufferGeometry() : new W.BufferGeometry(); K.version = S.version;
    for (const [k, a] of K.L.what.shape) g.setAttribute(k, a); for (const k in S.at) if (k !== 'instanceMatrix' && k !== 'instanceColor') g.setAttribute(k, S.at[k]); g.setIndex(K.inst ? K.L.what.corners : S.index); if (K.inst && !K.matrix) g.instanceCount = 1;
    const was = K.mesh; let q; if (K.matrix) { q = new W.InstancedMesh(g, K.material, 0); q.instanceMatrix = S.at.instanceMatrix; q.instanceColor = S.at.instanceColor || null; q.count = 1; } else q = new W.Mesh(g, K.material);
    q.name = K.name + ' (together)'; q.frustumCulled = q.matrixAutoUpdate = q.matrixWorldAutoUpdate = false; q.matrixWorld.fromArray(K.where); q.gpuKind = K; K.mesh = q; if (was) { for (const k of Object.keys(was.geometry.attributes)) was.geometry.deleteAttribute(k); was.geometry.setIndex(null); was.geometry.dispose(); } return q;
  }

  // @sec: a picture
  const fit = (o, m) => !own(o, 'onBeforeRender') && !own(o, 'onAfterRender') && o.renderOrder === 0 && !m.transparent && m.depthTest && m.depthWrite && !m.stencilWrite && !m.isNodeMaterial && !Array.isArray(o.material) && (o.isMesh || o.isInstancedMesh) && !o.isSkinnedMesh && !o.isPointSquares && !o.isBatchedMesh;
  /// Sets apart what is drawn together from a list of the renderer. -> the rest of the list, and the kinds.
  function gather(list) {
    const rest = [], on = []; frame++;
    for (const item of list) {
      const { object: o, geometry: g, material: m, group } = item; let L = null; if (!group && item.groupOrder === 0 && fit(o, m) && !roams(o)) L = slotOf(o, g); if (!L) { rest.push(item); continue; }
      const s = L.s, v = versions(L); if (s.version !== v || !s.store) {
        if (s.version >= 0 && s.store && ++s.changes > RESTLESS) { if (frame - s.since < REST) { s.store.free(s); slots.set(o.isInstancedMesh ? o : g, { loose: true }); rest.push(item); continue; } s.changes = 0; s.since = frame; }
        if (!s.store) s.home.put(s, s.parts, s.index); else s.store.lay(s, s.parts, s.index); s.version = v;
      }
      s.seen = frame; const K = kindOf(o, g, m, L), r = g.drawRange; if (!K) { rest.push(item); continue; } if (K.seen !== frame) { K.seen = frame; K.list.length = 0; on.push(K); } K.list.push(item);
      item.gpuCount = Math.max(0, Math.min(r.count, L.count - r.start)); item.gpuSlot = s; item.gpuMany = o.isInstancedMesh ? Math.min(o.count, s.n) : g.isInstancedBufferGeometry ? Math.min(g.instanceCount, s.n) : 1;
    }
    if (frame % REST === 0) for (const S of stores.values()) for (const s of [...S.all]) if (frame - s.seen > REST) { S.free(s); for (const L of s.users) { told.get(L.g)?.seen.delete(L); L.swapped = { v: true }; } s.users.clear(); } // nobody remembers a thing that may be gone; one that comes back is laid anew
    if (frame % REST === 0) for (const [k, K] of kinds) if (frame - K.seen > REST) { kinds.delete(k); K.mesh = null; }
    if (list.length > 1) { stats.kinds = on.length; stats.things = list.length - rest.length; stats.alone = rest.length; } return { rest, on };
  }
  const all = renderer._renderObjects.bind(renderer), backend = renderer.backend, one = backend._draw.bind(backend);
  renderer._renderObjects = (list, camera, scene, lights, pass = null) => {
    if (pass !== null || !list.length || list[0].material.transparent || scene.overrideMaterial) { all(list, camera, scene, lights, pass); return; }
    const { rest, on } = gather(list); let k = 0; while (k < rest.length && rest[k].object.renderOrder <= 0 && rest[k].groupOrder <= 0) k++; // what has a later turn keeps it
    all(k === rest.length ? rest : rest.slice(0, k), camera, scene, lights, pass); for (const K of on) { const q = meshOf(K); renderer._currentRenderObjectFunction(q, scene, camera, q.geometry, K.material, null, lights, K.list[0].clippingContext, null); } if (k < rest.length) all(rest.slice(k), camera, scene, lights, pass);
  };
  const NONE = { vertexCount: 0, instanceCount: 0, firstVertex: 0, firstInstance: 0 };
  backend._draw = (ro, info, data, pipeline, bindings, buffers, params, pass, sets, slot) => {
    const K = ro.object.gpuKind; if (!K) { one(ro, info, data, pipeline, bindings, buffers, params, pass, sets, slot); return; }
    one(ro, NOBODY, data, pipeline, bindings, buffers, NONE, pass, sets, slot); const indexed = ro.getIndex() !== null; // sets the state, draws nothing
    for (const { object, geometry: g, gpuCount, gpuSlot: s, gpuMany } of K.list) {
      if (left(object)) continue;
      const n = stats.tiny ? Math.min(3, gpuCount) : gpuCount, many = stats.tiny ? Math.min(1, gpuMany) : gpuMany; if (!n || !many) continue; const from = g.drawRange.start; if (K.inst) { if (indexed) pass.drawIndexed(n, many, from, 0, s.at); else pass.draw(n, many, from, s.at); } else if (indexed) pass.drawIndexed(n, 1, s.iat + from, s.at, 0); else pass.draw(n, 1, s.at + from, 0); info.update(object, n, many);
    }
  };
  const NOBODY = { update() {} }; return { stats, /** For letgo.js. */ lists: [stores, kinds] };
}
