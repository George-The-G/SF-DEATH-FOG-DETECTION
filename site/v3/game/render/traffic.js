/** Draws the traffic. Cars near the player are full models (through entities, so call update between entities.begin and end);
    cars further out are single points of light, white when coming towards the player and red when going away.
      createTrafficView({ THREE, scene, traffic, entities, quality }) -> { update(focus, alpha, dt), setQuality(q), stats(), dispose() }
    Reads traffic.n and traffic.view(i, alpha, out) only. `focus` is the player's spot; only its x and z are used. */
import { sample } from './sample.js';
import { drawY } from './scale.js';

/* models: the most cars drawn as models, within `near` metres; points: the most lights, within `far` metres */
export const LEVELS = {
  low: { models: 40, near: 110, points: 500, far: 700, size: 2.5 },
  med: { models: 90, near: 170, points: 1200, far: 1300, size: 3 },
  high: { models: 160, near: 260, points: 1800, far: 2200, size: 3.5 },
};
const CAP = LEVELS.high.points;

/// The paint of the lights.
function lights(THREE, size) {
  const mat = new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
  /* additive light has to fade to black in fog; mixing towards the fog colour would still add that colour (FogExp2, as sky.js uses) */
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#ifdef FOG_EXP2\n  gl_FragColor.rgb *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);\n#endif');
  };
  return mat;
}
/// For its shaders, before there is any traffic: the street makes its own when somebody lands (sample.js).
export function earlyTraffic({ THREE, scene }) { const mat = lights(THREE, 1), o = sample(THREE, mat, { position: 3, color: 3 }, { points: true }); scene.add(o); return { dispose() { scene.remove(o); o.geometry.dispose(); mat.dispose(); } }; }

/// wrecks: world.parking, for cars that were knocked off their lane (world/parking.js), or null.
export function createTrafficView({ THREE, scene, traffic, entities, quality = 'med', wrecks = null }) {
  let level = LEVELS[quality] || LEVELS.med;
  const geo = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(new Float32Array(CAP * 3), 3), col = new THREE.BufferAttribute(new Float32Array(CAP * 3), 3);
  at.setUsage(THREE.DynamicDrawUsage); col.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', at); geo.setAttribute('color', col); geo.setDrawRange(0, 0);
  const mat = lights(THREE, level.size);
  const points = new THREE.Points(geo, mat); points.name = 'traffic-far'; points.frustumCulled = false; scene.add(points);

  const poses = [], close = [], beyond = [], out = {};
  let nPoints = 0, nModels = 0, fx = 0, fz = 0;
  const byDistance = (a, b) => a.d2 - b.d2;

  function light(o) {
    if (nPoints >= level.points) return;
    const c = Math.cos(o.h), s = Math.sin(o.h), coming = c * (fx - o.x) + s * (fz - o.z) > 0, end = coming ? 2.2 : -2.2;
    const p = at.array, k = col.array, j = nPoints++ * 3;
    p[j] = o.x + c * end; p[j + 1] = drawY(o.y) + 1; p[j + 2] = o.z + s * end;
    if (coming) { k[j] = 1; k[j + 1] = 0.9; k[j + 2] = 0.68; }
    else { const hot = o.braking || o.held; k[j] = hot ? 1 : 0.7; k[j + 1] = hot ? 0.16 : 0.07; k[j + 2] = hot ? 0.1 : 0.05; }
  }

  const wreck = {};
  function between(c, a) { let t = c.h - c.h0; t -= Math.PI * 2 * Math.round(t / (Math.PI * 2)); return Object.assign(wreck, { id: c.id, kind: c.kind, x: c.x0 + (c.x - c.x0) * a, y: c.y0 + (c.y - c.y0) * a, z: c.z0 + (c.z - c.z0) * a, h: c.h0 + t * a, speed: 0, braking: false, held: false, air: c.up0 + (c.up - c.up0) * a, lean: c.tip0 + (c.tip - c.tip0) * a }); }

  return {
    setQuality(q) { if (LEVELS[q]) { level = LEVELS[q]; mat.size = level.size; } },
    stats: () => ({ models: nModels, points: nPoints }),
    /// While something else is shown than this traffic, a clip.
    hide() { points.visible = false; },
    update(focus, alpha, dt = 0, tickAlpha = 1) {
      fx = focus.x; fz = focus.z; nPoints = 0; close.length = 0; beyond.length = 0;
      const near2 = level.near * level.near, far2 = level.far * level.far;
      for (let i = 0; i < traffic.n; i++) {
        traffic.view(i, alpha, out);
        if (out.parked) continue; // indoors between trips: not on the street
        const dx = out.x - fx, dz = out.z - fz, d2 = dx * dx + dz * dz;
        if (!(d2 <= far2)) continue;
        if (d2 > near2) { beyond.push(i); continue; }
        const o = poses[close.length] || (poses[close.length] = {}); // reused from frame to frame
        o.x = out.x; o.y = out.y; o.z = out.z; o.h = out.h; o.speed = out.speed; o.braking = out.braking; o.kind = out.kind; o.held = out.held;
        o.id = i; o.d2 = d2; close.push(o);
      }
      if (close.length > level.models) { // the nearest get models, the rest stay as lights
        poses.length = close.length; close.sort(byDistance);
        for (let i = level.models; i < close.length; i++) light(close[i]);
        for (let i = 0; i < close.length; i++) poses[i] = close[i];
      }
      nModels = Math.min(close.length, level.models);
      // far lights last, so that when the lights run out it is a distant car that goes without
      for (let j = 0; j < beyond.length && nPoints < level.points; j++) { traffic.view(beyond[j], alpha, out); light(out); }
      for (let i = 0; i < nModels; i++) entities.vehicle(close[i]);
      if (wrecks) for (const c of wrecks.loose) if (c.key < 0 && (c.x - fx) * (c.x - fx) + (c.z - fz) * (c.z - fz) < far2) entities.vehicle(between(c, tickAlpha));
      geo.setDrawRange(0, nPoints);
      for (const a of [at, col]) { a.clearUpdateRanges(); a.addUpdateRange(0, nPoints * 3); a.needsUpdate = nPoints > 0; }
      points.visible = nPoints > 0;
    },
    dispose() { scene.remove(points); geo.dispose(); mat.dispose(); },
  };
}
