/* The view while time stands still (open/rewind.js): the camera swings round to stand a little ahead of you and look back up the road, so that everything you were a moment ago is lined up behind you, smaller and smaller. On the way back in time it comes round behind you again.
     view = createTimeCam({ THREE, camera, groundAt, roofAt }); begin(s); every frame update(s, h, dt, home) with home 0 to 1 on the way back; then end(), and after the follow cam has placed the camera, back(dt) eases over to it. In drawn space, like camera.js. */
import { drawY } from './scale.js';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), CLEAR = 0.9, OVER = 0.45, IN = 0.75, LOW = 0.55, ease = (k) => k * k * (3 - 2 * k); // metres over the ground; seconds back to the follow cam, and into this view; metres below him it looks, clear of the buttons
/** rad off from straight ahead of you; metres away; metres up; the lens in degrees. An upright screen has room above, one on its side has room to the sides. */
export const reachOf = (aspect) => { const k = Math.max(0, Math.min(1, (aspect - 0.6) / 0.9)); return { turn: 0.5 + 0.28 * k, away: 7.4 - 1.2 * k, up: 2.5 - 0.7 * k, fov: 60 - 8 * k }; };

export function createTimeCam({ THREE, camera, groundAt, roofAt = null }) {
  const from = new THREE.Vector3(), fromQ = new THREE.Quaternion(), aim = new THREE.Vector3(), look = new THREE.Vector3(), way = new THREE.Vector3(), want = new THREE.Vector3(), pos = new THREE.Vector3(), was = { a: 0, r: 0, y: 0 }; let fov0 = 60, t = 0, left = 0, side = 0, h1 = 0, lift = 0, zoom = 1, near = 1;
  const roof = (x, z) => (roofAt ? roofAt(x, z) : -Infinity), ground = (x, z) => drawY(groundAt(x, z)), save = () => { from.copy(camera.position); fromQ.copy(camera.quaternion); fov0 = camera.fov; };
  const spot = (h, w, home, up, out) => { const r = reachOf(camera.aspect || 1), a = h + (r.turn + (Math.PI - r.turn) * home) * w, by = Math.sin(Math.PI * home), d = r.away * zoom * (1 - 0.42 * by); return out.set(aim.x + Math.cos(a) * d, aim.y + (r.up + up) * (0.4 + 0.6 * zoom) + 0.7 * by, aim.z + Math.sin(a) * d); /* coming round it stays over the road, out of the bushes */ };
  /* how much higher the camera has to be for a free sight from here: 0, or metres. A hill or a house in between counts */
  const blocked = (p) => { let need = Math.max(0, ground(p.x, p.z) + CLEAR - p.y); for (let i = 2; i <= 10; i++) { const f = i / 10, x = aim.x + (p.x - aim.x) * f, z = aim.z + (p.z - aim.z) * f, y = aim.y + (p.y - aim.y) * f, top = Math.max(ground(x, z) + 0.4, roof(x, z) + 0.5); if (top > y) need = Math.max(need, (top - y) / f); } return need; };
  return {
    begin() { save(); t = 0; left = 0; side = 0; zoom = near = 1; lift = 0; },
    /** Nearer or further, by a factor. */
    zoomBy(f) { near = Math.max(0.55, Math.min(3.2, near * f)); }, get zoom() { return near; },
    update(s, h, dt, home = 0) {
      aim.set(s.x, drawY(s.y, s.air || 0) + 0.95, s.z); t += dt; const k = side ? 1 - Math.exp(-dt * 7) : 1; zoom += (near + (1 - near) * home - zoom) * (1 - Math.exp(-dt * 10));
      if (!side) { // the freer side, or else the one it is on already
        h1 = h; const l = blocked(spot(h, 1, 0, 0, want)), r = blocked(spot(h, -1, 0, 0, want)); was.a = Math.atan2(from.z - aim.z, from.x - aim.x); was.r = Math.hypot(from.x - aim.x, from.z - aim.z); was.y = from.y - aim.y; side = Math.abs(l - r) < 0.7 ? Math.sign(wrap(was.a - h)) || 1 : l < r ? 1 : -1;
        way.set(0, 0, -1).applyQuaternion(fromQ).multiplyScalar(was.r + 3).add(from).sub(aim); look.copy(aim);
      } else { look.lerp(aim, home ? 1 : 1 - Math.exp(-dt * 14)); h1 += wrap(h - h1) * (1 - Math.exp(-dt * 3)); }
      const e = ease(Math.min(1, t / IN)); spot(h1, side, ease(home), 0, want); lift += (Math.min(16, blocked(want)) - lift) * k; spot(h1, side, ease(home), lift, pos);
      if (e < 1) { const a1 = Math.atan2(pos.z - aim.z, pos.x - aim.x), r1 = Math.hypot(pos.x - aim.x, pos.z - aim.z), a = was.a + wrap(a1 - was.a) * e, r = was.r + (r1 - was.r) * e; pos.set(aim.x + Math.cos(a) * r, aim.y + was.y + (pos.y - aim.y - was.y) * e, aim.z + Math.sin(a) * r); } // round you, not through you
      pos.y = Math.max(pos.y, ground(pos.x, pos.z) + CLEAR); camera.position.copy(pos); want.copy(look).addScaledVector(way, 1 - e); want.y -= LOW * e; camera.lookAt(want);
      const fov = reachOf(camera.aspect || 1).fov; camera.fov = fov0 + (fov - fov0) * e; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    },
    end() { save(); left = OVER; },
    get easing() { return left > 0; },
    back(dt) { if (left <= 0) return; left -= dt; const m = ease(Math.max(0, left / OVER)); camera.position.lerp(from, m); camera.quaternion.slerp(fromQ, m); camera.fov += (fov0 - camera.fov) * m; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); },
  };
}
