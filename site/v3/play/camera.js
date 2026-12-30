/* The one camera of the playgrounds: it handles like the San Francisco map (app.js). Drag to turn around a spot on the ground, two fingers or the right button to slide along the ground, wheel or pinch to
   come closer, and it glides to a stop. A playground on the map has the app's own camera; one with a scene of its own takes this.
     const look = mapCamera({ controls, ground }); look.fly(p, t, ms); every frame: look.frame(now)
   controls: OrbitControls. ground(x, z): height there, so that sliding over a hill keeps the camera as high above it as it was. clear: how far above the ground the camera stays.
   inside: { x0, z0, x1, z1 } the spot looked at may leave only with resistance, and glides back: where a level's land ends. */
export const MAP = { damping: 0.08, polar: 1.48, near: 60, far: 32000 }; // the numbers of app.js; tests_js/game/play_camera.test.mjs keeps them the same

export function mapCamera({ controls, ground = null, clear = 1.5, near = MAP.near, far = MAP.far, polar = MAP.polar, inside = null }) {
  const eye = controls.object, t = controls.target; let flight = null, x = t.x, z = t.z;
  Object.assign(controls, { enableDamping: true, dampingFactor: MAP.damping, maxPolarAngle: polar, minDistance: near, maxDistance: far, screenSpacePanning: false, zoomToCursor: false });
  const here = () => { x = t.x; z = t.z; }, put = (p, q) => { eye.position.set(...p); t.set(...q); here(); };
  const back = (v, a, b) => (v < a ? (a - v) * .2 : v > b ? (b - v) * .2 : 0);
  controls.addEventListener('start', () => { flight = null; }); // a hand on it ends the flight
  return {
    /// To p, looking at q, over ms (0: at once).
    fly(p, q, ms = 0) {
      flight = ms > 0 ? { p0: eye.position.toArray(), q0: t.toArray(), p, q, ms, from: null } : null; if (!flight) { put(p, q); controls.update(); }
    },
    get flying() { return !!flight; },
    /// Something else has moved the camera: go on from where it stands now.
    here() { flight = null; here(); },
    frame(now) {
      if (flight) {
        const f = flight; f.from ??= now; const k = Math.min(1, (now - f.from) / f.ms), e = k * k * (3 - 2 * k), mix = (a, b) => a.map((v, i) => v + (b[i] - v) * e); put(mix(f.p0, f.p), mix(f.q0, f.q)); if (k === 1) flight = null;
      }
      controls.update();
      if (inside && !flight) { const dx = back(t.x, inside.x0, inside.x1), dz = back(t.z, inside.z0, inside.z1); t.x += dx; t.z += dz; eye.position.x += dx; eye.position.z += dz; }
      if (ground && (t.x !== x || t.z !== z)) { const up = ground(t.x, t.z) - ground(x, z); t.y += up; eye.position.y += up; } here();
      if (ground) { const low = ground(eye.position.x, eye.position.z) + clear; if (eye.position.y < low) { eye.position.y = low; eye.lookAt(t); } }
    },
  };
}
