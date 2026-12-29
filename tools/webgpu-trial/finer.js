/* The control of the WebGPU trial: the same saving without WebGPU. Today the plain trees up to 450 m are drawn a whole square at a time, also those behind the camera. Here the page's own code looks at each tree and draws only
   what is in view, in one draw. Same materials, same picture. */
export function createFiner({ THREE, made }) {
  const T = made.trees, A = THREE.InstancedBufferAttribute, model = T.plain; let cap = 0, g = null; const names = ['aTree', 'aMore', 'aTint', 'aMorph', 'aLow'];
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), T.mats.plain); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.name = 'trees-seen'; mesh.visible = false; made.scene.add(mesh);
  function room(n) { cap = n; if (g) g.dispose(); g = new THREE.InstancedBufferGeometry(); g.setIndex(model.index); g.setAttribute('position', model.attributes.position); g.setAttribute('normal', model.attributes.normal);
    const put = (k, a) => { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }; put('aTree', new A(new Float32Array(n * 4), 4)); put('aMore', new A(new Uint8Array(n * 4), 4)); put('aTint', new A(new Uint8Array(n * 4), 4, true)); put('aMorph', new A(new Uint8Array(n * 2), 2, true)); put('aLow', new A(new Float32Array(n), 1)); mesh.geometry = g; }
  const view = new THREE.Frustum(), M4 = new THREE.Matrix4(), ball = new THREE.Sphere();
  return {
    off() { mesh.visible = false; },
    run(camera, eye) {
      camera.updateMatrixWorld(); view.setFromProjectionMatrix(M4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const solid = T.cells.filter((c) => c.mesh.visible && c.mesh.geometry === c.solid), most = solid.reduce((s, c) => s + c.solid.instanceCount, 0); if (most > cap) room(Math.ceil(most * 1.3));
      const near = (.7 * T.U.uPlain.value) ** 2, { aTree, aMore, aTint, aMorph, aLow } = g.attributes; let n = 0;
      for (const c of solid) { c.mesh.visible = false; const t = c.tree, m = c.more; for (let k = 0, N = c.solid.instanceCount; k < N; k++) {
        const j = k * 4, x = t[j], y = t[j + 1], z = t[j + 2], h = t[j + 3]; if ((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 < near * .9) continue; ball.center.set(x, y + h * .6, z); ball.radius = Math.max(h, m[j] / 25) * 1.3 + 4; if (!view.intersectsSphere(ball)) continue;
        for (let q = 0; q < 4; q++) { aTree.array[n * 4 + q] = t[j + q]; aMore.array[n * 4 + q] = m[j + q]; aTint.array[n * 4 + q] = c.tint[j + q]; } aMorph.array[n * 2] = c.morph[k * 2]; aMorph.array[n * 2 + 1] = c.morph[k * 2 + 1]; aLow.array[n] = c.low[k]; n++;
      } }
      g.instanceCount = n; mesh.visible = n > 0; for (const a of [aTree, aMore, aTint, aMorph, aLow]) { a.clearUpdateRanges?.(); a.addUpdateRange?.(0, n * a.itemSize); a.needsUpdate = true; } return n;
    },
  };
}
