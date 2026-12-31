/* What WebGPU cannot draw as it stands, changed at the moment it is drawn. The game's own objects stay as they are.
     points: WebGPU draws a point as one pixel (and three sets the size to 1 on the WebGL 2 fallback). They are drawn as small squares: one a point, its corners moved apart after the game's shader has placed the point (see `quad` in bridge.js)
     more than 8 vertex buffers: the plain numbers of a shape are laid together into one buffer */
const MOST = 8;
export function fitObjects(W, renderer) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), made = new WeakMap(), corner = new W.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2), index = new W.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  /// The same numbers, one step a square. The array is shared, so what the game changes is seen.
  const each = (a) => (a.isInterleavedBufferAttribute ? new W.InterleavedBufferAttribute(new W.InstancedInterleavedBuffer(a.data.array, a.data.stride, 1), a.itemSize, a.offset, a.normalized) : new W.InstancedBufferAttribute(a.array, a.itemSize, a.normalized));
  function squares(o) {
    let q = made.get(o);
    if (!q) {
      q = new W.Mesh(new W.InstancedBufferGeometry(), o.material); q.isPointSquares = true; q.points = o; q.from = new Map(); q.geometry.setIndex(index); q.geometry.setAttribute('gpuCorner', corner); q.matrixWorld = o.matrixWorld; made.set(o, q); // the place is shared
      if (own(o, 'onBeforeRender')) q.onBeforeRender = (...x) => o.onBeforeRender(...x); const mine = q.geometry; o.geometry.addEventListener('dispose', () => mine.dispose());
    }
    const g = o.geometry, at = g.attributes;
    for (const k in at) { const a = at[k]; if (q.from.get(k) !== a) { q.from.set(k, a); q.geometry.setAttribute(k, each(a)); } const b = q.geometry.attributes[k]; if (a.isInterleavedBufferAttribute) b.data.version = a.data.version; else { b.version = a.version; b.usage = a.usage; } }
    const n = at.position ? at.position.count : 0; q.geometry.instanceCount = Math.max(0, Math.min(g.drawRange.count, n - g.drawRange.start)); q.material = o.material; q.renderOrder = o.renderOrder; q.name = o.name; return q;
  }

  // @sec: vertex buffers
  const kept = new WeakMap(), together = new WeakMap(), loose = (a) => !a.isInterleavedBufferAttribute && !a.isInstancedBufferAttribute && a.array instanceof Float32Array && !a.normalized;
  /// One buffer of several lists of numbers. Shapes that share their lists share it too.
  function lay(list) {
    const key = list[0]; let L = together.get(key); const same = L && L.list.length === list.length && L.list.every((a, i) => a === list[i]); if (!same) { const wide = list.reduce((n, a) => n + a.itemSize, 0); L = { list, buffer: new W.InterleavedBuffer(new Float32Array(key.count * wide), wide), seen: -1 }; together.set(key, L); }
    const now = list.reduce((n, a) => n + a.version, 0);
    if (now !== L.seen) { L.seen = now; let at = 0; const out = L.buffer.array, wide = L.buffer.stride; for (const a of list) { const n = a.itemSize, from = a.array; for (let i = 0; i < key.count; i++) for (let k = 0; k < n; k++) out[i * wide + at + k] = from[i * n + k]; at += n; } L.buffer.needsUpdate = true; }
    return L.buffer;
  }
  function shapeOf(object) {
    const g = object.geometry; let k = kept.get(g); if (k === undefined) {
      const at = g.attributes, names = Object.keys(at), buffers = new Set(names.map((n) => (at[n].isInterleavedBufferAttribute ? at[n].data : at[n]))).size + (object.isInstancedMesh ? 1 + !!object.instanceColor : 0); k = null;
      if (buffers > MOST) { const of = names.filter((n) => loose(at[n]) && at[n].count === at.position.count); if (of.length > 1) { const to = g.isInstancedBufferGeometry ? new W.InstancedBufferGeometry() : new W.BufferGeometry(); k = { of, to }; g.addEventListener('dispose', () => to.dispose()); } } kept.set(g, k);
    }
    if (!k) return g; const list = k.of.map((n) => g.attributes[n]), buffer = lay(list), { to } = k;
    if (k.buffer !== buffer) { k.buffer = buffer; let at = 0; k.of.forEach((n, i) => { to.setAttribute(n, new W.InterleavedBufferAttribute(buffer, list[i].itemSize, at)); at += list[i].itemSize; }); }
    for (const n in g.attributes) if (!k.of.includes(n) && to.attributes[n] !== g.attributes[n]) to.setAttribute(n, g.attributes[n]);
    if (to.index !== g.index) to.setIndex(g.index); to.drawRange = g.drawRange; to.groups = g.groups; if (g.isInstancedBufferGeometry) to.instanceCount = g.instanceCount; return to;
  }
  renderer.setRenderObjectFunction((object, scene, camera, geometry, material, ...rest) => {
    if (object.isPoints) { const q = squares(object); renderer.renderObject(q, scene, camera, q.geometry, material, ...rest); return; }
    const to = shapeOf(object); if (to === object.geometry) { renderer.renderObject(object, scene, camera, geometry, material, ...rest); return; }
    const was = object.geometry; object.geometry = to; try { renderer.renderObject(object, scene, camera, to, material, ...rest); } finally { object.geometry = was; }
  });
}
