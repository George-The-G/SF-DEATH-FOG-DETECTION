/* While a panel is up the world is what one looks at (George, 2027-01-02): the camera leaves its place behind the skater, comes round to their side and drifts there, and they stand in the part of the picture the panel leaves free. Back in the game it eases into its own place again.
     const hero = createHero({ THREE, camera, groundAt, roofAt, still })   still: no drifting (reduced motion); roofAt as in camera.js
     hero.frame(at, on, free)   every frame, once the camera of the game has been placed. at = { x, y, z } of the feet, as drawn; on: is a panel up; free = { x, y } where the skater should stand, -1 to 1 each, y up
   It only ever moves the camera of the picture, so nothing of the game changes. Tests: tests_js/game/hero.test.mjs. */
const IN = 1.1, OUT = 0.35;          // seconds there and back
const FAR = 5.4, NEAR = 2.6, HIGH = 1.55, CHEST = 1.0; // m from the skater, the least of it in a narrow place, over the ground, and what it looks at
const START = 0.55, SWAY = 0.34, RATE = 0.16; // rad off the line behind the skater, how far it drifts to either side of that, and how fast
const ease = (u) => u * u * (3 - 2 * u), hold = (v, a, b) => Math.min(b, Math.max(a, v));

export function createHero({ THREE, camera, groundAt, roofAt = null, still = false, now = () => performance.now() }) {
  const from = new THREE.Vector3(), feet = new THREE.Vector3(), q0 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), ray = new THREE.Vector3(), ahead = new THREE.Vector3(0, 0, -1), M = new THREE.Matrix4(), turn = new THREE.Quaternion();
  let k = 0, last = 0, t = 0, base = 0, side = 1, reach = FAR, seen = { x: 0, y: 0 }, was = false;
  /* how far out one can stand that way with nothing in between */
  const room = (x, y, z, a) => { for (let d = 0.8; d <= FAR + 0.6; d += 0.4) { const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, line = y + CHEST + (HIGH - CHEST) * d / FAR; if ((roofAt && roofAt(px, pz) > line - 0.3) || groundAt(px, pz) > line + 0.1) return d - 0.6; } return FAR; };
  const sweep = (at, s) => { let least = FAR; for (let u = -1; u <= 1; u += 0.5) least = Math.min(least, room(at.x, at.y, at.z, base + s * (START + SWAY * u))); return least; };
  return {
    get amount() { return k; },
    frame(at, on, free = { x: 0, y: 0 }) {
      const n = now(), dt = Math.min(0.1, last ? (n - last) / 1000 : 0); last = n;
      if (on && !was && k < 0.02) { base = Math.atan2(camera.position.z - at.z, camera.position.x - at.x); const a = sweep(at, 1), b = sweep(at, -1); side = b > a + 0.3 ? -1 : 1; reach = hold(Math.max(a, b), NEAR, FAR) * ((camera.aspect || 1) < 0.8 ? 1.25 : 1); t = 0; seen.x = free.x; seen.y = free.y; }
      was = on; k = hold(k + (on ? dt / IN : -dt / OUT), 0, 1); if (still && on) k = 1; if (!k) return false; if (on && !still) t += dt;
      const g = 1 - Math.exp(-dt * 5); seen.x += (free.x - seen.x) * g; seen.y += (free.y - seen.y) * g;
      const a = base + side * (START + SWAY * Math.sin(t * RATE * Math.PI - 0.9)), x = at.x + Math.cos(a) * reach, z = at.z + Math.sin(a) * reach; feet.set(at.x, at.y + CHEST, at.z);
      from.set(x, Math.max(at.y + HIGH * (0.55 + 0.45 * reach / FAR), groundAt(x, z) + 0.9), z);
      const high = Math.tan(camera.fov * Math.PI / 360), wide = high * (camera.aspect || 1);
      q0.setFromRotationMatrix(M.lookAt(from, feet, up)); // straight at them, then aside by what the panel takes
      turn.setFromUnitVectors(ray.set(seen.x * wide, 0, -1).normalize(), ahead); q0.multiply(turn); turn.setFromUnitVectors(ray.set(0, seen.y * high, -1).normalize(), ahead); q0.multiply(turn);
      const e = ease(k); camera.position.lerp(from, e); camera.quaternion.slerp(q0, e); camera.updateMatrixWorld(); return true;
    },
  };
}
