/* WebGPU draws a point as one pixel. Points are drawn as small squares instead: one square a point, its corners moved apart after the game's shader has placed the point (see `quad` in bridge.js). The WebGL 2 fallback too: three sets every point's size to 1 there. */
export function pointsAsQuads(W) {
  const made = new WeakMap(), on = []; const corner = new W.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2), index = new W.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  /// The same numbers, one step a square. The array is shared, so what the game changes is seen.
  const each = (a) => { const b = a.isInterleavedBufferAttribute ? new W.InterleavedBufferAttribute(new W.InstancedInterleavedBuffer(a.data.array, a.data.stride, 1), a.itemSize, a.offset, a.normalized) : new W.InstancedBufferAttribute(a.array, a.itemSize, a.normalized); return b; };
  function squares(o) {
    let q = made.get(o); if (!q) { q = new W.Mesh(new W.InstancedBufferGeometry(), o.material); q.matrixAutoUpdate = q.matrixWorldAutoUpdate = q.frustumCulled = false; q.isPointSquares = true; q.from = new Map(); q.raycast = () => {}; q.geometry.setIndex(index); q.geometry.setAttribute('gpuCorner', corner); made.set(o, q); }
    const g = o.geometry, at = g.attributes; for (const k of Object.keys(at)) { const a = at[k]; if (q.from.get(k) !== a) { q.from.set(k, a); q.geometry.setAttribute(k, each(a)); } const b = q.geometry.attributes[k], v = a.isInterleavedBufferAttribute ? a.data.version : a.version; if (a.isInterleavedBufferAttribute) b.data.version = v; else { b.version = v; b.usage = a.usage; } }
    const n = at.position ? at.position.count : 0; q.geometry.instanceCount = Math.max(0, Math.min(g.drawRange.count, n - g.drawRange.start)); q.visible = o.visible; q.renderOrder = o.renderOrder; q.name = o.name; q.layers.mask = o.layers.mask; q.material = o.material; q.matrixWorld.copy(o.matrixWorld); if (Object.prototype.hasOwnProperty.call(o, 'onBeforeRender')) q.onBeforeRender = (...x) => o.onBeforeRender(...x); return q;
  }
  return {
    /// Put squares in the place of every Points for this one picture.
    before(scene) { scene.updateMatrixWorld(); const L = []; scene.traverseVisible((o) => { if (o.isPoints) L.push(o); }); for (const o of L) { const q = squares(o), list = o.parent.children, i = list.indexOf(o); q.parent = o.parent; list[i] = q; on.push([list, i, o]); } },
    after() { while (on.length) { const [list, i, o] = on.pop(); list[i] = o; } },
  };
}
