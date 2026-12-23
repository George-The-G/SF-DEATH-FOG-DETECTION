/* Draws the drift gates, and arrows on the street before a flat or uphill stretch (modes/climbs.js). Gates: two glowing posts and a bar of light on the street between them. The next gate is brightest; gold ones stand in the oncoming lane and pay double. */
import { drawY, VIEW_EX, ENTITY_SCALE } from './scale.js';

const HALF = 2, FAR = 260, MAX = 8; // half gap as in modes/gates.js, draw distance (m), most gates shown at once
const FILMED = 0xffffff, ASIDE = 0x8b9099; // the posts beside a filmed skater: white, short and thin, so nobody takes them for a gate
const NEXT = 0x5ef2ff, LATER = 0x2b7f96, HIT = 0xff5ec8, MISSED = 0x4a4f60, GOLD_NEXT = 0xffc83d, GOLD_LATER = 0x9a7420, CLIMB = 0xb6ff5c, ARROWS = 9;

export function createGateView({ THREE, scene, groundAt }) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, toneMapped: false }), glow = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const post = new THREE.CylinderGeometry(0.09, 0.12, 1.5, 8).translate(0, 0.75, 0), strip = new THREE.PlaneGeometry(0.5, HALF * 2).rotateX(-Math.PI / 2);
  const posts = new THREE.InstancedMesh(post, mat, MAX * 2), bars = new THREE.InstancedMesh(strip, glow, MAX), arrow = new THREE.BufferGeometry(), arrows = new THREE.InstancedMesh(arrow, glow, ARROWS), o = new THREE.Object3D(), c = new THREE.Color();
  // a chevron pointing along +x, 2.4 m wide, flat on the street
  arrow.setAttribute('position', new THREE.Float32BufferAttribute([1.2, 0, 0, 0.5, 0, 0, -0.7, 0, 1.2, 0, 0, 1.2, 0.5, 0, 0, 1.2, 0, 0, 0, 0, -1.2, -0.7, 0, -1.2], 3)); arrow.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  for (const m of [posts, bars, arrows]) { m.frustumCulled = false; m.count = 0; for (let i = 0; i < m.instanceMatrix.count; i++) m.setColorAt(i, c); scene.add(m); }
  return {
    /// g = mode.gates or null, climbs = mode.climbs or null. focus is in drawn space; t in seconds drives the pulse of the next gate.
    update(g, focus, t, climbs = null) {
      let a = 0; c.setHex(CLIMB);
      if (climbs) for (const k of climbs.marks) {
        const dx = k.x - focus.x, dz = k.z - focus.z; if (a >= ARROWS || dx * dx + dz * dz > FAR * FAR) continue;
        const cx = Math.cos(k.h), sx = Math.sin(k.h), y0 = groundAt(k.x - cx, k.z - sx) * VIEW_EX, y1 = groundAt(k.x + cx, k.z + sx) * VIEW_EX; // tilted to the slope
        o.position.set(k.x, (y0 + y1) / 2 + 0.07, k.z); o.rotation.set(0, -k.h, Math.atan2(y1 - y0, 2), 'YXZ'); o.scale.setScalar(1.3); o.updateMatrix(); arrows.setMatrixAt(a, o.matrix); arrows.setColorAt(a++, c);
      }
      arrows.count = a; arrows.instanceMatrix.needsUpdate = true; arrows.instanceColor.needsUpdate = true;
      let n = 0; const film = !!g && g.style === 'film', next = g ? g.state.indexOf(0) : -1, half = film ? 1.1 : HALF;
      if (g) for (let i = Math.max(0, next < 0 ? g.n - 2 : next - 2); i < g.n && n < MAX; i++) {
        const dx = g.x[i] - focus.x, dz = g.z[i] - focus.z; if (dx * dx + dz * dz > FAR * FAR) continue;
        c.setHex(film ? (g.state[i] === 1 ? FILMED : ASIDE) : g.state[i] === 1 ? HIT : g.state[i] === 2 ? MISSED : g.gold && g.gold[i] ? (i === next ? GOLD_NEXT : GOLD_LATER) : i === next ? NEXT : LATER); if (!film && i === next) c.multiplyScalar(0.85 + 0.15 * Math.sin(t * 6));
        const cx = Math.cos(g.h[i]), sx = Math.sin(g.h[i]), y = [];
        for (const e of [-1, 1]) {
          const x = g.x[i] - sx * half * e, z = g.z[i] + cx * half * e, gy = groundAt(x, z); y.push(gy * VIEW_EX);
          o.position.set(x, drawY(gy), z); o.rotation.set(0, 0, 0); if (film) o.scale.set(0.5, 0.55, 0.5).multiplyScalar(ENTITY_SCALE); else o.scale.setScalar(ENTITY_SCALE); o.updateMatrix(); const k = n * 2 + (e > 0 ? 1 : 0); posts.setMatrixAt(k, o.matrix); posts.setColorAt(k, c);
        }
        // lay the bar across the street, tilted to the ground at its two ends
        if (film) { n++; o.scale.setScalar(0); o.updateMatrix(); bars.setMatrixAt(n - 1, o.matrix); continue; } // no bar across the street
        o.position.set(g.x[i], (y[0] + y[1]) / 2 + 0.05, g.z[i]); o.rotation.set(-Math.atan2(y[1] - y[0], HALF * 2), -g.h[i], 0, 'YXZ'); o.scale.setScalar(1); o.updateMatrix(); bars.setMatrixAt(n, o.matrix); bars.setColorAt(n, c); n++;
      }
      posts.count = n * 2; bars.count = n; for (const m of [posts, bars]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    },
    dispose() { for (const m of [posts, bars, arrows]) { scene.remove(m); m.dispose(); } post.dispose(); arrow.dispose(); strip.dispose(); mat.dispose(); glow.dispose(); },
  };
}
