/* The empty place the skater page shows you in: asphalt that goes off into fog, and light that is the same at any hour, so that colours can be compared. */
const SKY = 0x33475c, TILE = 4; // m of road one picture of it covers

export function makeRoom(THREE) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(SKY); scene.fog = new THREE.Fog(SKY, 6, 20);
  const n = 512, px = new Uint8Array(n * n * 4); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const seam = x < 2 || y < 2 ? -30 : 0, stone = rnd() > 0.95 ? 30 * rnd() : 0, v = 92 + (rnd() - 0.5) * 16 + stone + seam; px.set([v, v + 3, v + 9, 255], (y * n + x) * 4); } // slabs with seams: what rolls by shows how fast he goes
  const map = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.colorSpace = THREE.SRGBColorSpace; map.needsUpdate = true;
  const SIZE = 120, geo = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), mat = new THREE.MeshLambertMaterial({ map }), floor = new THREE.Mesh(geo, mat); map.repeat.set(SIZE / TILE, SIZE / TILE); scene.add(floor);
  const sky = new THREE.HemisphereLight(0xdfeaf5, 0x47505c, 1.7), sun = new THREE.DirectionalLight(0xfff1dc, 2.1), rim = new THREE.DirectionalLight(0x9fc4ff, 1.1); scene.add(sky, sun, rim, sun.target, rim.target);
  return {
    scene,
    /// The road under a point, with the light moving along.
    ground(x, z) { floor.position.set(x, 0, z); map.offset.set((x / TILE) % 1, (-z / TILE) % 1); sun.position.set(x + 3, 7, z + 5); sun.target.position.set(x, 0, z); rim.position.set(x - 4, 4, z - 5); rim.target.position.set(x, 0, z); },
    dispose() { geo.dispose(); mat.dispose(); map.dispose(); sky.dispose(); sun.dispose(); rim.dispose(); },
  };
}
