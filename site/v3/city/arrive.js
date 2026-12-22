/* Takes the camera between the bird's-eye view and the street. On the way down it wraps the game's chase camera, so the game itself does not
   know; on the way up the game has already let go and the camera is moved from here. */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const pose = (c) => ({ p: c.position.clone(), q: c.quaternion.clone(), fov: c.fov });

export function createArrival({ THREE }) {
  let move = null; const p = new THREE.Vector3(), q = new THREE.Quaternion();
  const place = (camera, a, b, t) => {
    const e = ease(t); camera.position.copy(p.lerpVectors(a.p, b.p, e)); camera.quaternion.copy(q.slerpQuaternions(a.q, b.q, e));
    camera.fov = a.fov + (b.fov - a.fov) * e; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  return {
    /// Start from the pose of another camera and settle into the game's own.
    down(from, ms = 1500) { move = { from: pose(from), t: 0, ms }; },
    /// createChaseCamera with the way down added.
    wrap: (create) => (o) => {
      const cam = create(o), { camera } = o, update = cam.update;
      cam.update = (s, dt, more) => {
        update(s, dt, more); if (!move) return;
        move.t = Math.min(1, move.t + dt * 1000 / move.ms); place(camera, move.from, pose(camera), move.t); if (move.t >= 1) move = null;
      };
      return cam;
    },
    /// The way up from where the camera is, back and up by these metres: step(dt) moves it and answers true once it is there. look = what it looks at in the end.
    up(camera, { back = 90, rise = 150, ms = 1100 } = {}) {
      move = null; const from = pose(camera), f = new THREE.Vector3(0, 0, -1).applyQuaternion(from.q); f.y = 0; if (f.lengthSq() < 1e-6) f.set(1, 0, 0); f.normalize();
      const look = from.p.clone().addScaledVector(f, 10), to = from.p.clone().addScaledVector(f, -back); to.y += rise; let t = 0;
      const end = { p: to, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(to, look, new THREE.Vector3(0, 1, 0))), fov: from.fov };
      return { look, step(dt) { t = Math.min(1, t + dt * 1000 / ms); place(camera, from, end, t); return t >= 1; } };
    },
  };
}
