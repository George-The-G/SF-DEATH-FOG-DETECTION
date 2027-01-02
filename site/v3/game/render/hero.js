/* While a panel is up the world is what one looks at (George, 2027-01-02): the camera leaves its place behind the skater, comes round to their side and drifts there, and they stand in the part of the picture the panel leaves free. Back in the game it eases into its own place again.
     const hero = createHero({ THREE, camera, groundAt, roofAt, still })   still: no drifting (reduced motion); roofAt as in camera.js; things(x, z, r): what else stands there, [{ x, z, r }] (parked cars, people), asked once as a panel opens
     hero.frame(at, on, free)   every frame, once the camera of the game has been placed. at = { x, y, z } of the feet, as drawn; on: is a panel up; at.far / at.high: how far out and how high for something bigger than a skater (a car, a bus); free = { x, y } where the skater should stand, -1 to 1 each, y up
   It only ever moves the camera of the picture, so nothing of the game changes. Tests: tests_js/game/hero.test.mjs. */
const IN = 1.1, OUT = 0.35;          // seconds there and back
const FAR = 5.4, NEAR = 2.6, HIGH = 1.55, CHEST = 1.0; // m from the skater, the least of it in a narrow place, over the ground, and what it looks at
const START = 0.55, SWAY = 0.34, RATE = 0.16; // rad off the line behind the skater, how far it drifts to either side of that, and how fast
const ease = (u) => u * u * (3 - 2 * u), hold = (v, a, b) => Math.min(b, Math.max(a, v));

export function createHero({ THREE, camera, groundAt, roofAt = null, things = null, still = false, now = () => performance.now() }) {
  const from = new THREE.Vector3(), feet = new THREE.Vector3(), q0 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), ray = new THREE.Vector3(), ahead = new THREE.Vector3(0, 0, -1), M = new THREE.Matrix4(), turn = new THREE.Quaternion();
  let k = 0, last = 0, turned = 0, t = 0, base = 0, side = 1, reach = FAR, far = FAR, high0 = HIGH, chest = CHEST, seen = { x: 0, y: 0 }, was = false, near = [];
  /* how far out one can stand that way with nothing in between */
  const room = (x, y, z, a) => { for (let d = far > FAR ? far * 0.45 : 0.8; d <= far + 0.6; d += 0.4) { const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, line = y + chest + (high0 - chest) * d / far; if ((roofAt && roofAt(px, pz) > line - 0.3) || groundAt(px, pz) > line + 0.1) return d - 0.6; for (const o of near) { const ax = o.x - x, az = o.z - z, bx = px - o.x, bz = pz - o.z, r = o.r + 0.35; if (bx * bx + bz * bz < r * r && ax * ax + az * az > 0.09) return d - 0.6; } } return far; };
  const sweep = (at, s, base) => { let least = far; for (let u = -1; u <= 1; u += 0.5) least = Math.min(least, room(at.x, at.y, at.z, base + s * (START + SWAY * u))); return least; };
  return {
    get amount() { return k; },
    frame(at, on, free = { x: 0, y: 0 }) {
      const n = now(), dt = Math.min(0.1, last ? (n - last) / 1000 : 0); last = n;
      if (on && !was && k < 0.02) { far = at.far || FAR; high0 = at.high || HIGH; chest = at.far ? high0 * 0.45 : CHEST; base = Math.atan2(camera.position.z - at.z, camera.position.x - at.x); near = things ? things(at.x, at.z, far + 3) : []; let most = -1; for (const back of [0, Math.PI]) { if (most > far * 0.62) break; /* from behind, or where that is too narrow from ahead */ for (const s of [1, -1]) { const room1 = sweep(at, s, base + back); if (room1 > most + 0.3) { most = room1; side = s; turned = back; } } } base += turned; reach = hold(most, NEAR, far) * ((camera.aspect || 1) < 0.8 ? 1.25 : 1); t = 0; seen.x = free.x; seen.y = free.y; }
      was = on; k = hold(k + (on ? dt / IN : -dt / OUT), 0, 1); if (still && on) k = 1; if (!k) return false; if (on && !still) t += dt;
      const g = 1 - Math.exp(-dt * 5); seen.x += (free.x - seen.x) * g; seen.y += (free.y - seen.y) * g;
      const a = base + side * (START + SWAY * Math.sin(t * RATE * Math.PI - 0.9)), x = at.x + Math.cos(a) * reach, z = at.z + Math.sin(a) * reach; feet.set(at.x, at.y + chest, at.z);
      from.set(x, Math.max(at.y + high0 * (0.55 + 0.45 * reach / far), groundAt(x, z) + 0.9), z);
      const high = Math.tan(camera.fov * Math.PI / 360), wide = high * (camera.aspect || 1);
      q0.setFromRotationMatrix(M.lookAt(from, feet, up)); // straight at them, then aside by what the panel takes
      turn.setFromUnitVectors(ray.set(seen.x * wide, 0, -1).normalize(), ahead); q0.multiply(turn); turn.setFromUnitVectors(ray.set(0, seen.y * high, -1).normalize(), ahead); q0.multiply(turn);
      const e = ease(k); camera.position.lerp(from, e); camera.quaternion.slerp(q0, e); camera.updateMatrixWorld(); return true;
    },
  };
}
