/* Takes the one camera between the bird's-eye view and the street. A trip is a single curve: it closes in at a steady rate, comes over the spot first and
   levels out just above the ground. The way up is the same curve backwards. */
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2), smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const poseOf = (c) => ({ p: c.position.clone(), q: c.quaternion.clone(), fov: c.fov });

/// Seconds a trip takes that ends h0 metres above where it lands.
export const tripTime = (h0) => Math.min(4.2, Math.max(1.3, 1.2 + 0.42 * Math.log(Math.max(1, h0 / 4))));

/** Where the follow camera will sit for a body that stands at its spot: (body) -> pose. create = the game's createChaseCamera, tune(camera) gives it the player's own settings. */
export function createLanding({ THREE, create, groundAt, roofAt, tune = () => {} }) {
  const probe = new THREE.PerspectiveCamera(62, 1, 0.3, 1000), chase = create({ THREE, camera: probe, groundAt, roofAt });
  return (body) => { tune(chase); chase.reset(body); for (let i = 0; i < 3; i++) chase.update(body, 0.1); return poseOf(probe); };
}

export const DROP = 72, REARM = 260; // zoomed in closer than DROP metres you land; after coming back up you must first be REARM away

export function createTrips({ THREE, camera, heightAt }) {
  const q = new THREE.Quaternion(), look = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), LOW = 12;
  let blend = null;
  /* the pose at share r of the way up from `low` (0) to `high` (1) */
  function set(high, low, r, k) {
    const c = camera, side = Math.pow(r, 1.6); // over the spot first, then down
    c.position.set(low.p.x + (high.p.x - low.p.x) * side, low.p.y + (high.p.y - low.p.y) * r, low.p.z + (high.p.z - low.p.z) * side);
    const floor = heightAt(c.position.x, c.position.z) + 9 * smooth(0.004, 0.03, r); if (c.position.y < floor) c.position.y = floor;
    m.lookAt(c.position, look, up); q.setFromRotationMatrix(m);                // keep the landing spot in view
    c.quaternion.copy(q).slerp(low.q, 1 - smooth(0.004, 0.09, r)).slerp(high.q, smooth(0.45, 1, k));
    c.fov = low.fov + (high.fov - low.fov) * smooth(0, 1, k); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  return {
    /// high, low = poses; down = direction. step(dt) moves the camera and answers true at the end.
    trip(high, low, down) {
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(low.q), h0 = Math.max(4, high.p.y - low.p.y), sec = tripTime(h0 + high.p.distanceTo(low.p) / 4); let t = 0;
      return {
        sec,
        step(dt) {
          t = Math.min(1, t + dt / sec); const e = ease(t), k = down ? 1 - e : e; // k: 1 high, 0 low
          look.copy(low.p).addScaledVector(f, 7);
          set(high, low, (Math.pow((h0 + LOW) / LOW, k) - 1) * LOW / h0, k); return t >= 1;
        },
      };
    },
    /// createChaseCamera, easing out of whatever pose the camera had when settle() was called.
    settle(ms = 600) { blend = { from: poseOf(camera), t: 0, ms }; },
    wrap: (create) => (o) => {
      const cam = create(o), update = cam.update;
      cam.update = (s, dt, more) => {
        update(s, dt, more); if (!blend) return;
        blend.t = Math.min(1, blend.t + dt * 1000 / blend.ms); const e = 1 - ease(blend.t), to = camera.fov;
        camera.position.lerp(blend.from.p, e); camera.quaternion.slerp(blend.from.q, e); camera.fov = to + (blend.from.fov - to) * e;
        camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if (blend.t >= 1) blend = null;
      };
      return cam;
    },
  };
}
