/* Lightweight 3D flyover preview for selected Overworld cards.
   Uses a pre-smoothed helicopter spline + exponential damping + smooth high-arc return animation back to the summit. */
import * as THREE from 'three';
import { parseTerrain } from './game/world/terrain.js';

const cache = new Map();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// @sec: geometry & spline helpers
function decimateTerrainGeometry(terrain, albedo, { maxSide = 96, yEx = 1.0, waterBlue = false } = {}) {
  const step = Math.max(1, Math.ceil(Math.max(terrain.nx, terrain.nz) / maxSide));
  const cols = Math.floor((terrain.nx - 1) / step) + 1;
  const rows = Math.floor((terrain.nz - 1) / step) + 1;
  const pos = new Float32Array(cols * rows * 3);
  const uv = new Float32Array(cols * rows * 2);
  const col = new Float32Array(cols * rows * 3);
  const idx = [];

  let minY = Infinity, maxY = -Infinity;
  for (let r = 0; r < rows; r++) {
    const j = Math.min(terrain.nz - 1, r * step);
    for (let c = 0; c < cols; c++) {
      const i = Math.min(terrain.nx - 1, c * step);
      const y = terrain.h[j * terrain.nx + i];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const spanY = Math.max(20, maxY - minY);
  const wM = Math.max(1, (terrain.nx - 1) * terrain.cell);
  const dM = Math.max(1, (terrain.nz - 1) * terrain.cell);

  for (let r = 0; r < rows; r++) {
    const j = Math.min(terrain.nz - 1, r * step);
    const z = terrain.z0 + j * terrain.cell;
    for (let c = 0; c < cols; c++) {
      const i = Math.min(terrain.nx - 1, c * step);
      const x = terrain.x0 + i * terrain.cell;
      const y = terrain.h[j * terrain.nx + i];
      const k = r * cols + c;
      pos[k * 3] = x;
      pos[k * 3 + 1] = y * yEx;
      pos[k * 3 + 2] = z;

      if (albedo) {
        uv[k * 2] = (x - albedo.x0) / Math.max(1, albedo.width_m);
        uv[k * 2 + 1] = 1 - (z - albedo.z0) / Math.max(1, albedo.depth_m); // the picture's top row is the north edge
      } else {
        uv[k * 2] = (x - terrain.x0) / wM;
        uv[k * 2 + 1] = 1 - (z - terrain.z0) / dM;
      }

      if (waterBlue && y <= 0.5) {
        col[k * 3] = 0.04;
        col[k * 3 + 1] = 0.08;
        col[k * 3 + 2] = 0.17;
      } else {
        const t = (y - minY) / spanY;
        col[k * 3] = 0.10 + 0.22 * t;
        col[k * 3 + 1] = 0.15 + 0.27 * t;
        col[k * 3 + 2] = 0.23 + 0.27 * t;
      }
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Resample and multi-pass smooth a road polyline so the flyover camera glides gently across tight hairpins. */
function buildSmoothFlightSpline(rawCurve, nSamples = 28, passes = 4) {
  let pts = [];
  for (let i = 0; i < nSamples; i++) {
    pts.push(rawCurve.getPointAt(i / (nSamples - 1)).clone());
  }
  for (let p = 0; p < passes; p++) {
    const next = [pts[0].clone()];
    for (let i = 1; i < pts.length - 1; i++) {
      next.push(
        pts[i - 1].clone().multiplyScalar(0.25)
          .add(pts[i].clone().multiplyScalar(0.5))
          .add(pts[i + 1].clone().multiplyScalar(0.25)),
      );
    }
    next.push(pts[pts.length - 1].clone());
    pts = next;
  }
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
}

/** Sample max terrain height in a small radius around (x, z) so camera clearance never pops over sharp ridges. */
function clearHeightAt(terrain, x, z, fallbackY) {
  if (!terrain) return fallbackY;
  let hi = terrain.at(x, z);
  for (const [dx, dz] of [[80, 0], [-80, 0], [0, 80], [0, -80]]) {
    const h = terrain.at(x + dx, z + dz);
    if (Number.isFinite(h) && (!Number.isFinite(hi) || h > hi)) hi = h;
  }
  return Number.isFinite(hi) ? hi : fallbackY;
}

/** Build one instanced skyline mesh of prominent/sampled BLD1 boxes for the SF whole-city flyover. */
function buildMiniCityBoxes(buf, yEx = 1.5, maxCount = 6500) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31444c42) return null;
  const nb = dv.getUint32(4, true);
  const xyQ = dv.getFloat32(16, true), hQ = dv.getFloat32(20, true), wdQ = dv.getFloat32(24, true);
  let o = 28;
  const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(n * T.BYTES_PER_ELEMENT / 4) * 4; return a; };
  const cx = take(Uint16Array, nb), cn = take(Uint16Array, nb), bb = take(Uint16Array, nb), bh = take(Uint16Array, nb);
  const bw = take(Uint8Array, nb), bd = take(Uint8Array, nb), ba = take(Uint8Array, nb);

  const stride = Math.max(1, Math.floor(nb / maxCount));
  const idxs = [];
  for (let k = 0; k < nb; k++) {
    if (k % stride === 0 || bh[k] * hQ >= 22) idxs.push(k);
  }
  const n = Math.min(idxs.length, maxCount);
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshLambertMaterial({ color: 0x3a4d6b }),
    n,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const k = idxs[i];
    const h = Math.max(2, bh[k] * hQ);
    const b = bb[k] * hQ * yEx;
    dummy.position.set(cx[k] * xyQ, b + h * 0.5, -cn[k] * xyQ);
    dummy.rotation.set(0, -ba[k] * Math.PI / 256, 0);
    dummy.scale.set(Math.max(2, bw[k] * wdQ), h, Math.max(2, bd[k] * wdQ));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

async function loadTrackPreviewData(track) {
  const key = `${track.id}|${track.baseUrl || ''}`;
  if (cache.has(key)) return cache.get(key);
  const p = (async () => {
    const dir = track.id === 'sf' ? 'game/data/' : (track.baseUrl || `game/tracks/${track.id}/`);
    const routesUrl = track.id === 'sf' ? 'data/routes.json' : `${dir}routes.json`;
    const metaUrl = track.id === 'sf' ? 'data/meta.json' : `${dir}meta.json`;
    const bldP = track.id === 'sf'
      ? fetch('data/buildings.bin').then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
      : Promise.resolve(null);
    const [metaRes, routesRes, terrBuf, bldBuf] = await Promise.all([
      fetch(metaUrl).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(routesUrl).then((r) => { if (!r.ok) throw new Error('routes unavailable'); return r.json(); }),
      fetch(`${dir}terrain_city.bin`).then((r) => { if (!r.ok) throw new Error('terrain unavailable'); return r.arrayBuffer(); }),
      bldP,
    ]);
    const terrain = parseTerrain(terrBuf);
    let tex = null;
    if (metaRes?.ground_albedo?.file && track.id !== 'sf') {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      tex = await new Promise((resolve) => {
        loader.load(
          `${dir}${metaRes.ground_albedo.file}`,
          (t) => { t.colorSpace = THREE.SRGBColorSpace; resolve(t); },
          undefined,
          () => resolve(null),
        );
      });
    }
    return { terrain, meta: metaRes, routes: routesRes.routes || [], tex, bldBuf };
  })();
  cache.set(key, p);
  return p;
}

// @sec: flyover renderer
export function createFlyoverStage() {
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
  } catch {
    return { mount: async () => false, stop: () => {}, dispose: () => {} };
  }
  const canvas = renderer.domElement;
  canvas.className = 'ow-fly-canvas';
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1224);
  scene.fog = new THREE.FogExp2(0x0d162c, 0.00014);

  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 4, 28000);
  scene.add(new THREE.HemisphereLight(0xd9ecff, 0x263244, 1.35));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.25);
  sun.position.set(1, 1.4, 0.7);
  scene.add(sun);

  let group = null;
  let flight = null;
  let raf = 0;
  let activeToken = 0;
  let startMs = 0;
  let lastMs = 0;
  const camPos = new THREE.Vector3();
  const camAim = new THREE.Vector3();
  const wantPos = new THREE.Vector3();
  const wantAim = new THREE.Vector3();

  function clearGroup() {
    if (!group) return;
    scene.remove(group);
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    group = null;
    flight = null;
  }

  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const w = Math.max(160, parent.clientWidth || 320);
    const h = Math.max(90, parent.clientHeight || 180);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /** Compute desired camera position & aim at normalized downhill progress u in [0, 1]. */
  function sampleDownhillPose(u, outPos, outAim) {
    const { spline, terrain } = flight;
    const p = spline.getPointAt(u);
    const ahead = spline.getPointAt(Math.min(0.999, u + 0.14));
    const dx = ahead.x - p.x, dz = ahead.z - p.z;
    const len = Math.max(1, Math.hypot(dx, dz));
    const ux = dx / len, uz = dz / len;
    const sideX = -uz, sideZ = ux;
    const sway = Math.sin(u * Math.PI * 2) * 30;
    const back = 220;

    const cx = p.x - ux * back + sideX * sway;
    const cz = p.z - uz * back + sideZ * sway;
    const cy = Math.max(p.y + 115, clearHeightAt(terrain, cx, cz, p.y) + 75);
    outPos.set(cx, cy, cz);
    outAim.set(ahead.x, ahead.y + 6, ahead.z);
  }

  function frame(now) {
    if (!flight || !canvas.isConnected) { raf = 0; return; }
    if (!startMs) { startMs = now; lastMs = now; }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
    lastMs = now;
    const elapsed = (now - startMs) / 1000;

    if (flight.mode === 'city') {
      const ang = elapsed * 0.16;
      const { center, radius, terrain } = flight;
      const cx = center.x + Math.cos(ang) * radius;
      const cz = center.z + Math.sin(ang) * radius * 0.78;
      const cy = Math.max(center.y + 920, clearHeightAt(terrain, cx, cz, center.y) * 1.5 + 700);
      wantPos.set(cx, cy, cz);
      wantAim.set(center.x, center.y + 40, center.z);
    } else {
      const runDur = flight.runDur;
      const resetDur = 2.6;
      const totalDur = runDur + resetDur;
      const phase = elapsed % totalDur;

      if (phase <= runDur) {
        const raw = phase / runDur;
        // Gentle acceleration out of summit & gentle deceleration at finish
        const u = raw < 0.08
          ? 0.08 * smoothstep(0, 0.08, raw)
          : raw > 0.90
            ? 0.90 + 0.10 * smoothstep(0.90, 1.0, raw)
            : raw;
        sampleDownhillPose(clamp(u, 0, 1), wantPos, wantAim);
      } else {
        // Smooth high-altitude arc gliding back to the summit so loop restart is seamless
        const r = smoothstep(0, 1, (phase - runDur) / resetDur);
        const arcLift = Math.sin(r * Math.PI) * flight.arcLift;
        const pStart = new THREE.Vector3(), aStart = new THREE.Vector3();
        const pEnd = new THREE.Vector3(), aEnd = new THREE.Vector3();
        sampleDownhillPose(1, pEnd, aEnd);
        sampleDownhillPose(0, pStart, aStart);
        wantPos.lerpVectors(pEnd, pStart, r);
        wantPos.y += arcLift;
        wantAim.lerpVectors(aEnd, aStart, r);
      }
    }

    const kPos = 1 - Math.exp(-3.4 * dt);
    const kAim = 1 - Math.exp(-4.2 * dt);
    camPos.lerp(wantPos, kPos);
    camAim.lerp(wantAim, kAim);
    camera.position.copy(camPos);
    camera.lookAt(camAim);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    activeToken++;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    clearGroup();
    if (canvas.parentElement) canvas.remove();
  }

  async function mount(container, track) {
    const token = ++activeToken;
    if (!container) return false;
    try {
      const data = await loadTrackPreviewData(track);
      if (token !== activeToken || !container.isConnected) return false;
      clearGroup();

      const routes = data.routes;
      if (!routes.length) return false;

      const isSf = track.id === 'sf';
      scene.fog.density = isSf ? 0.000018 : 0.000075;
      group = new THREE.Group();
      const geo = decimateTerrainGeometry(data.terrain, data.meta?.ground_albedo, {
        yEx: isSf ? 1.5 : 1.0,
        waterBlue: isSf,
      });
      const mat = data.tex
        ? new THREE.MeshLambertMaterial({ map: data.tex })
        : new THREE.MeshLambertMaterial({ vertexColors: true });
      group.add(new THREE.Mesh(geo, mat));

      if (isSf) {
        // SF is unique: show the whole open-world city, skyline boxes, and all defined route paths
        if (data.bldBuf) {
          const blds = buildMiniCityBoxes(data.bldBuf, 1.5);
          if (blds) group.add(blds);
        }
        const box = new THREE.Box3();
        for (const rt of routes) {
          if (!rt.poly || rt.poly.length < 2) continue;
          const pts = rt.poly.map((q) => new THREE.Vector3(q[0], q[1] * 1.5 + 8, q[2]));
          pts.forEach((p) => box.expandByPoint(p));
          const c = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15);
          const tg = new THREE.TubeGeometry(c, Math.min(120, pts.length * 2), 14, 5, false);
          group.add(new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: rt.color || 0x5ef2ff })));
        }
        const center = new THREE.Vector3();
        box.getCenter(center);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        flight = { mode: 'city', center, radius: Math.max(2600, Math.hypot(sz.x, sz.z) * 0.45), terrain: data.terrain };
        camPos.set(center.x + flight.radius, center.y + 920, center.z);
        camAim.copy(center);
      } else {
        const picked = routes.reduce((a, b) => ((b.drop || 0) > (a.drop || 0) ? b : a), routes[0]);
        if (!picked || !picked.poly || picked.poly.length < 2) return false;
        const pts = picked.poly.map((q) => new THREE.Vector3(q[0], q[1] + 4, q[2]));
        const roadCurve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15);
        group.add(new THREE.Mesh(
          new THREE.TubeGeometry(roadCurve, Math.min(260, pts.length * 2), 6, 5, false),
          new THREE.MeshBasicMaterial({ color: 0x5ef2ff }),
        ));
        const dotGeo = new THREE.SphereGeometry(14, 12, 12);
        const startDot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0x5ef2ff }));
        startDot.position.copy(pts[0]).setY(pts[0].y + 8);
        const endDot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xf2c230 }));
        endDot.position.copy(pts[pts.length - 1]).setY(pts[pts.length - 1].y + 8);
        group.add(startDot, endDot);

        const spline = buildSmoothFlightSpline(roadCurve);
        const span = pts[0].distanceTo(pts[pts.length - 1]);
        flight = {
          mode: 'route',
          spline,
          terrain: data.terrain,
          runDur: clamp((picked.length || span) / 420, 10, 22),
          arcLift: clamp(span * 0.14, 220, 750),
        };
        sampleDownhillPose(0, camPos, camAim);
      }

      scene.add(group);
      container.innerHTML = '';
      container.appendChild(canvas);
      resize();
      startMs = 0;
      lastMs = 0;
      if (!raf) raf = requestAnimationFrame(frame);
      return true;
    } catch {
      return false;
    }
  }

  window.addEventListener('resize', resize);
  return {
    mount,
    stop,
    dispose() {
      stop();
      window.removeEventListener('resize', resize);
      renderer.dispose();
    },
  };
}
