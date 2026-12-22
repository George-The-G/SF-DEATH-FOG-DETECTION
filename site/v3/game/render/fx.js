/* Effects (P1-D): drifting fog wisps near the street and short particle bursts (slide spray, landing dust, bail). Render only, so it
   uses Math.random freely. One instanced draw for the wisps, one points draw for the particles.
   setFog also sets the haze of the whole scene: render/sky.js reads scene.userData.fogAmount. */
import { EV } from '../core/const.js';
import { drawY } from './scale.js';

export const WISPS = { low: 14, med: 32, high: 60 };
const AREA = 140, SPARKS = 240;
const KINDS = { // count, spread m/s, rise m/s, gravity m/s2, life s, colour
  spray: [8, 2.2, 1.4, 6, 0.45, 0xa8c4e0],
  land: [18, 2.6, 0.9, 3, 0.5, 0xb9b0a4],
  bail: [30, 4.0, 3.0, 9, 0.8, 0xffc070],
  spark: [10, 3.0, 2.0, 12, 0.35, 0xffd48a],
};

const WISP_VS = `#include <common>
  attribute float aAlpha; varying vec2 vUv; varying float vA;
  void main(){
    vUv = uv * 2. - 1.;
    vec4 c = viewMatrix * modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
    vec2 s = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
    vA = aAlpha * smoothstep(3., 16., -c.z);                 // never a white sheet in the lens
    c.xy += position.xy * s;
    gl_Position = projectionMatrix * c;
  }`;
const WISP_FS = `precision highp float; uniform vec3 uColor; uniform float uAmt; varying vec2 vUv; varying float vA;
  void main(){
    float r = dot(vUv, vUv);
    gl_FragColor = vec4(uColor, pow(max(1. - r, 0.), 2.) * vA * uAmt);
  }`;

export function createFx({ THREE, scene, quality = 'med' }) {
  const max = WISPS.high;
  const geo = new THREE.PlaneGeometry(2, 2), alpha = new Float32Array(max);
  geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alpha, 1));
  const uni = { uColor: { value: new THREE.Color(0.5, 0.5, 0.55) }, uAmt: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: WISP_VS, fragmentShader: WISP_FS, transparent: true, depthWrite: false });
  const wisps = new THREE.InstancedMesh(geo, mat, max);
  wisps.frustumCulled = false; wisps.renderOrder = 20; scene.add(wisps);
  const W = [];
  for (let i = 0; i < max; i++) {
    W.push({ x: (Math.random() - 0.5) * AREA, z: (Math.random() - 0.5) * AREA, up: 0.5 + Math.random() * 5, w: 7 + Math.random() * 13, h: 2 + Math.random() * 3, v: 1.5 + Math.random() * 2.5 });
    alpha[i] = 0.35 + Math.random() * 0.65;
  }

  const pos = new Float32Array(SPARKS * 3).fill(-1e5), col = new Float32Array(SPARKS * 3), P = [];
  for (let i = 0; i < SPARKS; i++) P.push({ life: 0, vx: 0, vy: 0, vz: 0, g: 0 });
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pm = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.85 });
  const points = new THREE.Points(pg, pm); points.frustumCulled = false; scene.add(points);

  let count = WISPS[quality] || WISPS.med, next = 0;
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  const wrap = (v, centre) => v - Math.round((v - centre) / AREA) * AREA;

  let fog = 0.4, wet = 0, spray = 0, rider = null;
  const api = {
    setFog(v) { fog = Math.min(1, Math.max(0, v)); scene.userData.fogAmount = fog; },
    /** EV events from the player's body; s is its state (true metres). */
    event(type, a, b, s) {
      if (s) rider = { x: s.x, y: s.y, z: s.z, air: s.air }; // s is reused by the caller
      if (type === EV.SLIDE_ON) spray = 1;
      else if (type === EV.SLIDE_OFF || type === EV.BAIL || type === EV.RESPAWN || type === EV.START) spray = 0;
      if (!rider) return;
      const y = drawY(rider.y, rider.air) + 0.1;
      if (type === EV.LAND) api.burst('land', rider.x, y, rider.z);
      else if (type === EV.BAIL) api.burst('bail', rider.x, y, rider.z);
      else if (type === EV.WALL_HIT || type === EV.CAR_HIT) api.burst('spark', rider.x, y + 0.6, rider.z);
    },
    /** focus: {x, y, z} of the rider in drawn space; dt seconds; wet 0..100 under the rider. */
    update(focus, dt, wetNow = wet) {
      wet = wetNow;
      if (spray) { spray += dt; if (spray > 1.05) { spray = 1; api.burst(wet > 40 ? 'spray' : 'land', focus.x, focus.y + 0.1, focus.z); } }
      const color = scene.fog && scene.fog.color;
      uni.uAmt.value = 0.22 * fog; if (color) uni.uColor.value.copy(color).convertLinearToSRGB().multiplyScalar(1.25);
      wisps.visible = fog > 0.03; wisps.count = count;
      if (wisps.visible) {
        for (let i = 0; i < count; i++) {
          const w = W[i];
          w.x = wrap(w.x + w.v * dt, focus.x); w.z = wrap(w.z + w.v * 0.35 * dt, focus.z); // onshore flow, east-south-east
          m4.makeScale(w.w, w.h, 1).setPosition(w.x, focus.y + w.up, w.z);
          wisps.setMatrixAt(i, m4);
        }
        wisps.instanceMatrix.needsUpdate = true;
      }
      let live = false;
      for (let i = 0; i < SPARKS; i++) {
        const p = P[i];
        if (p.life <= 0) continue;
        live = true;
        p.life -= dt; p.vy -= p.g * dt;
        pos[i * 3] += p.vx * dt; pos[i * 3 + 1] += p.vy * dt; pos[i * 3 + 2] += p.vz * dt;
        if (p.life <= 0) pos[i * 3 + 1] = -1e5;
      }
      points.visible = live;
      if (live) pg.attributes.position.needsUpdate = true;
    },
    /** kind: 'spray' | 'land' | 'bail' | 'spark', at a drawn-space position. */
    burst(kind, x, y, z) {
      const K = KINDS[kind]; if (!K) return;
      const [n, spread, rise, g, life, hex] = K;
      c.setHex(hex);
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % SPARKS;
        const p = P[i], a = Math.random() * Math.PI * 2, r = Math.random() * spread;
        p.vx = Math.cos(a) * r; p.vz = Math.sin(a) * r; p.vy = Math.random() * rise; p.g = g; p.life = life * (0.5 + Math.random() * 0.5);
        pos.set([x, y, z], i * 3); col.set([c.r, c.g, c.b], i * 3);
      }
      pg.attributes.color.needsUpdate = true; points.visible = true;
    },
    setQuality(name) { count = WISPS[name] || count; },
    dispose() { scene.remove(wisps, points); geo.dispose(); mat.dispose(); wisps.dispose(); pg.dispose(); pm.dispose(); delete scene.userData.fogAmount; },
  };
  return api;
}
