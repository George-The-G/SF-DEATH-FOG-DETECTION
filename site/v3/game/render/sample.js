/* One empty thing of a kind that is only made later, near the player: the street under him, the houses around him. It has no size and stays hidden. Its one use is that the shaders of its material can be made ahead
   (renderer.gpu.ahead in gpu/renderer.js), because shaders belong to a material and the layout of a shape, not to what is in it.
     group.add(sample(THREE, mat, { position: 3, normal: 3, aSeed: [1, 'each'] }, { index: true, many: true, tint: true })) */
export function sample(THREE, mat, attributes, { index = false, many = false, tint = false, points = false } = {}) {
  const g = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(attributes)) { const [n, how, T = Float32Array, whole = false] = [].concat(v); g.setAttribute(k, how === 'each' ? new THREE.InstancedBufferAttribute(new T(n), n, whole) : new THREE.BufferAttribute(new T(3 * n), n, whole)); }
  if (index) g.setIndex([0, 1, 2]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
  const o = points ? new THREE.Points(g, mat) : many ? new THREE.InstancedMesh(g, mat, 1) : new THREE.Mesh(g, mat); if (tint) o.setColorAt(0, new THREE.Color());
  o.name = 'sample'; o.visible = false; o.matrixAutoUpdate = false; return o;
}
