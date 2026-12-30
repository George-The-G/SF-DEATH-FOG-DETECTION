/* Effects (P1-D): the fog of a run (a haze that thickens down the hill, and banks rolling over its crests), drifting wisps near the
   street, and short particle bursts (slide spray, landing dust, bail). Render only, so it uses Math.random freely. One instanced draw
   each for wisps and banks, one points draw for the particles.
   setFog also sets the haze of the whole scene: render/sky.js reads scene.userData.fogAmount. */
import { EV } from '../core/const.js';
import { drawY } from './scale.js';

export const WISPS = { low: 14, med: 32, high: 60 };
const AREA = 140, SPARKS = 240;
const STREAKS = 90, STREAK_BOX = 34; // wind at speed: how many, and how far ahead of the lens they start (m)
const RAIN = { low: 500, med: 800, high: 1200 }, RAIN_BOX = 36, RAIN_UP = 14; // streaks, and the box around the player they fall in (m)
export const BANK_PUFFS = { low: 12, med: 18, high: 26 };
const BANKS_DRAWN = 3, BANK_REACH = 420, ROLL = 70, STEP = 10; // nearest banks drawn, how far (m), length a puff rolls (m), route sampling (m)
const TITLE_FOG = 0.55, START_FOG = 0.6, END_FOG = 0.66, BANK_FOG = 0.22, MAX_FOG = 0.76; // the gates, about 65 m apart, stay clear at MAX_FOG

/**
 * Where the banks sit on a route, as distances along it: on the crests (where the street bends down most), a few hundred metres apart,
 * and in any long stretch without one. heights are true metres every `step` metres of the route.
 */
export function bankSpots(heights, step = STEP, gap = 220) {
  const n = heights.length, w = Math.round(40 / step), from = Math.round(90 / step), to = n - Math.round(60 / step), crests = [], out = [];
  for (let i = from; i < to; i++) {
    const bend = heights[i] - (heights[Math.max(0, i - w)] + heights[Math.min(n - 1, i + w)]) / 2;
    if (bend > 0.6) crests.push([bend, i * step]);
  }
  crests.sort((a, b) => b[0] - a[0]);
  for (const [, s] of crests) if (out.every((o) => Math.abs(o - s) >= gap)) out.push(s);
  for (let i = from; i < to; i++) if (out.every((o) => Math.abs(o - i * step) >= gap * 1.6)) out.push(i * step);
  return out.sort((a, b) => a - b);
}

/** Fog amount 0..1 at distance s of a run of this length. */
export function runFog(s, length, banks) {
  let near = 0;
  for (const b of banks) { const d = (s - b) / 45; near = Math.max(near, Math.exp(-d * d)); }
  return Math.min(MAX_FOG, START_FOG + (END_FOG - START_FOG) * Math.min(1, Math.max(0, s / length)) + BANK_FOG * near);
}
const KINDS = { // count, spread m/s, rise m/s, gravity m/s2, life s, colour
  spray: [2, 1.6, 0.9, 6, 0.35, 0xa8c4e0], // both under a sliding skater, over and over while it lasts
  dust: [2, 1.4, 0.5, 3, 0.3, 0xb9b0a4],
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
const BANK_FS = `precision highp float; uniform vec3 uColor; uniform float uAmt; varying vec2 vUv; varying float vA;
  float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
  void main(){
    float r = dot(vUv, vUv);
    float billow = .55 + .9 * vn(vUv * 2.3 + vA * 37.);        // broken edges, a different shape for every puff
    gl_FragColor = vec4(uColor, clamp(pow(max(1. - r, 0.), 1.5) * billow, 0., 1.) * vA * uAmt);
  }`;
const WISP_FS = `precision highp float; uniform vec3 uColor; uniform float uAmt; varying vec2 vUv; varying float vA;
  void main(){
    float r = dot(vUv, vUv);
    gl_FragColor = vec4(uColor, pow(max(1. - r, 0.), 2.) * vA * uAmt);
  }`;

export function createFx({ THREE, scene, camera, quality = 'med' }) {
  const max = WISPS.high;
  const geo = new THREE.PlaneGeometry(2, 2), alpha = new Float32Array(max);
  geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alpha, 1));
  const uni = { uColor: { value: new THREE.Color(0.5, 0.5, 0.55) }, uAmt: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: WISP_VS, fragmentShader: WISP_FS, transparent: true, depthWrite: false });
  const wisps = new THREE.InstancedMesh(geo, mat, max);
  wisps.name = 'wisps'; wisps.frustumCulled = false; wisps.renderOrder = 20; scene.add(wisps);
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

  // @sec: fog banks
  const bankMax = BANKS_DRAWN * BANK_PUFFS.high, bankGeo = new THREE.PlaneGeometry(2, 2), bankAlpha = new THREE.InstancedBufferAttribute(new Float32Array(bankMax), 1);
  bankGeo.setAttribute('aAlpha', bankAlpha);
  const bankUni = { uColor: { value: new THREE.Color(0.5, 0.5, 0.55) }, uAmt: { value: 0.3 } };
  const bankMat = new THREE.ShaderMaterial({ uniforms: bankUni, vertexShader: WISP_VS.replace('smoothstep(3., 16., -c.z)', 'smoothstep(6., 28., -c.z)'), fragmentShader: BANK_FS, transparent: true, depthWrite: false });
  const bankMesh = new THREE.InstancedMesh(bankGeo, bankMat, bankMax);
  bankMesh.frustumCulled = false; bankMesh.renderOrder = 19; bankMesh.count = 0; scene.add(bankMesh);
  const puffs = [];
  for (let i = 0; i < BANK_PUFFS.high; i++) puffs.push({ along: Math.random(), lat: (Math.random() - 0.5) * 50, up: Math.random(), w: 13 + Math.random() * 15, h: 4 + Math.random() * 5, v: 0.6 + Math.random() * 0.8 });
  let run = null, clock = 0, per = BANK_PUFFS[quality] || BANK_PUFFS.med;
  const at = {};

  const heightOn = (s) => { const f = Math.min(run.heights.length - 1.001, Math.max(0, s / STEP)), i = f | 0; return run.heights[i] + (run.heights[i + 1] - run.heights[i]) * (f - i); };
  function drawBanks(here) {
    const near = run.banks.filter((b) => Math.abs(b - here) < BANK_REACH).sort((a, b) => Math.abs(a - here) - Math.abs(b - here)).slice(0, BANKS_DRAWN);
    let n = 0;
    for (const b of near) for (let i = 0; i < per; i++) {
      const p = puffs[i], u = (p.along + clock * p.v * 4 / ROLL) % 1, s = b + (u - 0.45) * ROLL; // rolls on down over the crest and forms again behind it
      run.route.at(s, at);
      // the far side of the crest drops away under the bank, which follows it down
      m4.makeScale(p.w, p.h, 1).setPosition(at.x - at.tz * p.lat, drawY(heightOn(s)) + p.h * 0.5 + p.up * 6, at.z + at.tx * p.lat);
      bankMesh.setMatrixAt(n, m4); bankAlpha.array[n] = Math.sin(u * Math.PI) * (0.6 + 0.4 * p.up); n++;
    }
    bankMesh.count = n; bankMesh.instanceMatrix.needsUpdate = true; bankAlpha.needsUpdate = true;
  }

  // @sec: rain
  const drops = RAIN[quality] || RAIN.med, rainPos = new Float32Array(drops * 6), rainGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rainPos, 3)), D = [];
  const rainMat = new THREE.LineBasicMaterial({ color: 0xaab4c4, transparent: true, depthWrite: false }), rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 21; scene.add(rain);
  for (let i = 0; i < drops; i++) D.push([(Math.random() - 0.5) * RAIN_BOX, Math.random() * RAIN_UP, (Math.random() - 0.5) * RAIN_BOX]);
  function drawRain(focus, dt) {
    const mm = air ? air.rain : 0; rain.visible = mm > 0.05; if (!rain.visible) return;
    const n = Math.min(drops, Math.round(drops * (0.25 + mm / 4))), fall = 9, near = (v, c) => v - Math.round((v - c) / RAIN_BOX) * RAIN_BOX;
    for (let i = 0; i < n; i++) {
      const d = D[i]; d[1] -= fall * dt; if (d[1] < 0) d[1] += RAIN_UP; d[0] = near(d[0] + air.wx * dt, focus.x); d[2] = near(d[2] + air.wz * dt, focus.z);
      const y = focus.y + d[1] - 1, k = 0.08; rainPos.set([d[0], y, d[2], d[0] - air.wx * k, y + fall * k, d[2] - air.wz * k], i * 6);
    }
    rainGeo.setDrawRange(0, n * 2); rainGeo.attributes.position.needsUpdate = true; rainMat.opacity = 0.4 + Math.min(0.3, mm * 0.06);
  }

  // @sec: wind streaks. Specks that hang in the air around the lens, drawn as long as the camera passes them in a moment
  const windPos = new Float32Array(STREAKS * 6), windGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(windPos, 3)), S = [];
  const windMat = new THREE.LineBasicMaterial({ color: 0xc4d2e4, transparent: true, depthWrite: false }), wind = new THREE.LineSegments(windGeo, windMat);
  wind.frustumCulled = false; wind.visible = false; wind.renderOrder = 21; wind.name = 'wind'; scene.add(wind);
  for (let i = 0; i < STREAKS; i++) { const a = Math.random() * Math.PI * 2, r = 2.6 + Math.random() * 5; S.push([Math.random() * STREAK_BOX, Math.cos(a) * r, Math.sin(a) * r]); } // along the way, right, up: a tunnel, clear in the middle
  function drawWind(dt) {
    const rush = camera && camera.userData.rush, v = rush ? Math.hypot(rush.vx, rush.vz) : 0, k = rush && v > 1 ? Math.min(1, Math.max(0, (rush.amount - 0.25) / 0.75)) : 0; // from about 20 mph, all of it at 50
    wind.visible = k > 0.01; if (!wind.visible) return;
    const fx = rush.vx / v, fz = rush.vz / v, c = camera.position, long = v * (0.02 + 0.05 * k), n = Math.round(STREAKS * (0.3 + 0.7 * k));
    for (let i = 0; i < n; i++) {
      const d = S[i]; d[0] -= v * dt; if (d[0] < 0) d[0] += STREAK_BOX * Math.ceil(-d[0] / STREAK_BOX);
      const x = c.x - fz * d[1], y = c.y + d[2], z = c.z + fx * d[1], o = i * 6, far = d[0] + long;
      windPos[o] = x + fx * d[0]; windPos[o + 1] = y; windPos[o + 2] = z + fz * d[0]; windPos[o + 3] = x + fx * far; windPos[o + 4] = y; windPos[o + 5] = z + fz * far;
    }
    windGeo.setDrawRange(0, n * 2); windGeo.attributes.position.needsUpdate = true; windMat.opacity = 0.45 * k;
  }

  let fog = TITLE_FOG, wet = 0, spray = 0, rider = null, pinned = false, air = null;
  const haze = (v) => { fog = Math.min(1, Math.max(0, v)); scene.userData.fogAmount = fog; };
  haze(TITLE_FOG);
  const api = {
    /** Holds the fog at v until the next setRun; without a call it follows the run. */
    setFog(v) { pinned = true; haze(v); },
    /** At the start of a run: { route (core/routes.js), groundAt(x, z) true metres }. null on the title screen. */
    setRun(r) {
      pinned = false; run = null; bankMesh.count = 0; if (air) return; // the real fog is where it is
      if (!r || !r.route) { haze(TITLE_FOG); return; }
      const heights = [], p = {};
      for (let s = 0; s <= r.route.length + STEP; s += STEP) { r.route.at(s, p); heights.push(r.groundAt(p.x, p.z)); }
      run = { route: r.route, heights, banks: bankSpots(heights), s: 0, near: {} };
      haze(runFog(0, run.route.length, run.banks));
    },
    /** The real weather, read every frame: { wx, wz, rain, real } as in ../../city/weather.js createStreetAir. No made-up fog banks then. */
    setWeather(w) { air = w; },
    get fog() { return fog; }, get weather() { return air; },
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
      wet = wetNow; clock += dt;
      if (run) {
        // look near the last place first: a route may cross itself
        let p = run.route.project(focus.x, focus.z, run.s - 60, run.s + 120, run.near);
        if (p.d > 40) p = run.route.project(focus.x, focus.z, 0, run.route.length, run.near);
        run.s = p.s;
        if (!pinned) haze(fog + (runFog(run.s, run.route.length, run.banks) - fog) * Math.min(1, dt * 1.5));
        drawBanks(run.s);
      }
      if (spray) { spray += dt; if (spray > 1.1) { spray = 1; api.burst(wet > 40 ? 'spray' : 'dust', focus.x, focus.y + 0.1, focus.z); } }
      const color = scene.fog && scene.fog.color;
      const thick = air ? Math.min(1, Math.max(0, air.real - 0.1) / 0.62) : fog, wx = air ? air.wx * 0.8 : 1, wz = air ? air.wz * 0.8 : 0.35;
      uni.uAmt.value = 0.3 * thick; drawRain(focus, dt); drawWind(dt);
      if (color) { uni.uColor.value.copy(color).convertLinearToSRGB(); bankUni.uColor.value.copy(uni.uColor.value).multiplyScalar(2.1); uni.uColor.value.multiplyScalar(1.3); }
      bankUni.uAmt.value = 0.55 + 0.4 * fog;
      wisps.visible = thick > 0.03; wisps.count = count;
      if (wisps.visible) {
        for (let i = 0; i < count; i++) {
          const w = W[i];
          const k = air ? 0.5 + w.v * 0.2 : w.v; w.x = wrap(w.x + wx * k * dt, focus.x); w.z = wrap(w.z + wz * k * dt, focus.z); // without real weather: onshore flow, east-south-east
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
    /** kind: 'spray' | 'dust' | 'land' | 'bail' | 'spark', at a drawn-space position. */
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
    /// Out of the picture until the next update.
    hide() { wisps.visible = points.visible = rain.visible = wind.visible = false; bankMesh.count = 0; },
    setQuality(name) { count = WISPS[name] || count; per = BANK_PUFFS[name] || per; },
    dispose() { scene.remove(wisps, points, bankMesh, rain, wind); windGeo.dispose(); windMat.dispose(); rainGeo.dispose(); rainMat.dispose(); bankGeo.dispose(); bankMat.dispose(); bankMesh.dispose(); geo.dispose(); mat.dispose(); wisps.dispose(); pg.dispose(); pm.dispose(); delete scene.userData.fogAmount; },
  };
  return api;
}
