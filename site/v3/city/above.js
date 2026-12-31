/* The city's traffic, buses and skaters drawn into the weather app's own scene. Far off each is a dot of a fixed size on screen; close up
   they are the game's models. Where the map's flat ribbons still show, things stand a little higher, so nothing sinks into them. */
import { VIEW_EX } from '../game/render/scale.js';
import { KIND } from '../game/core/const.js';

export const NEAR = 420, MODELS = 120, SKATERS = 48;  // models within this many metres of what you look at, and the most of each drawn
const COLORS = { car: [0.95, 0.86, 0.66], waymo: [0.55, 0.9, 1], bus: [1, 0.5, 0.18], skater: [1, 0.28, 0.72] };
const SIZE = { car: 2.6, bus: 8, skater: 7 }; // CSS pixels

/// 'skater' | 'bus' | 'car' and what to call it.
export const kindOf = (k) => (k === KIND.BUS ? 'bus' : 'car');
export const NAMES = { [KIND.CAR]: 'Car', [KIND.WAYMO]: 'Waymo', [KIND.BUS]: 'Shuttle bus', [KIND.VAN]: 'Van' };

export function createAbove({ THREE, scene, entities: people, city, heightAt, covered, pixelRatio }) {
  const { traffic, npc, crowd } = city.parts, CAP = traffic.n + npc.n + (crowd ? crowd.n : 0), items = [], out = {};
  const lift = (x, z, y = -1e9) => (covered.covered ? y : Math.max(heightAt(x, z) / VIEW_EX, y) + 3 / VIEW_EX); // on the real street, or just above the ribbons, which rise over the ground beside them
  const geo = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(CAP * 3), 3), col = new THREE.BufferAttribute(new Float32Array(CAP * 3), 3), size = new THREE.BufferAttribute(new Float32Array(CAP), 1);
  for (const [k, a] of [['position', at], ['color', col], ['aSize', size]]) { a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); }
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 1 }, uA: { value: 1 } }, vertexColors: true, transparent: true,
    vertexShader: 'attribute float aSize; uniform float uPx; varying vec3 vC; void main(){ vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = aSize * uPx; }',
    fragmentShader: 'varying vec3 vC; uniform float uA; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = vec4(mix(vC, vC * .25, smoothstep(.62, .8, r)), uA); }',
  });
  const dots = new THREE.Points(geo, mat); dots.name = 'city-dots'; dots.frustumCulled = false; dots.renderOrder = 12; scene.add(dots);
  const count = { car: 0, bus: 0, skater: 0 }, v = new THREE.Vector3(), near = [];

  function dot(n, o, kind, up = 2) {
    const c = kind === 'car' && o.kind === KIND.WAYMO ? COLORS.waymo : COLORS[kind];
    at.array[n * 3] = o.x; at.array[n * 3 + 1] = o.y * VIEW_EX + up; at.array[n * 3 + 2] = o.z; col.array.set(c, n * 3); size.array[n] = SIZE[kind];
  }
  const api = {
    items, count,
    /// Once a frame. focus = the point looked at, dist = how far the camera is from it. riders = others to draw, as models.
    update(focus, dist, dt, riders = null, all = true) { // all: false shows only the riders
      const a = city.alpha; let m = 0; count.car = count.bus = count.skater = 0; near.length = 0;
      const add = (kind, i) => { const o = items[m] || (items[m] = {}); for (const k in o) delete o[k]; /* it was someone else last time */ Object.assign(o, out); o.type = kind; o.index = i; o.y = lift(o.x, o.z, o.y); o.d2 = (o.x - focus.x) ** 2 + (o.z - focus.z) ** 2; count[kind]++; m++; return o; };
      if (all) { for (let i = 0; i < traffic.n; i++) { traffic.view(i, a, out); if (!out.parked) add(kindOf(out.kind), i); }
      for (const k in out) delete out[k];
      for (let i = 0; i < npc.n; i++) { npc.view(i, a, out); if (!out.hidden) add('skater', i); }
      if (crowd) for (let i = 0; i < crowd.n; i++) { crowd.view(i, a, out); if (!out.hidden) add('skater', npc.n + i); } } // those around what you look at
      for (const k in out) delete out[k];
      items.length = m;
      const close = dist < 1200; people.begin();
      if (close) {
        for (const o of items) if (o.d2 < NEAR * NEAR) near.push(o);
        near.sort((p, q) => p.d2 - q.d2); let cars = 0, sk = 0;
        for (const o of near) { if (o.type === 'skater') { if (sk++ < SKATERS) people.skater(o); } else if (cars++ < MODELS) people.vehicle({ ...o, kind: o.kind, speed: o.speed }); else continue; o.model = true; }
      }
      if (riders) for (const o of riders) (o.kind === 'skater' ? people.skater(o) : people.vehicle(o)); // you, waiting where you are about to land, or the crew of a flight down a run
      people.end(dt);
      let n = 0;
      // over a model the dot hovers, as a sign that you can tap
      for (const o of items) { if (!o.model || dist > 700) dot(n++, o, o.type); else if (o.type !== 'car') dot(n++, o, o.type, 16); o.model = false; }
      mat.uniforms.uA.value = 1 - covered.air; geo.setDrawRange(0, n); for (const b of [at, col, size]) b.needsUpdate = true;
      mat.uniforms.uPx.value = pixelRatio() * Math.min(1.5, Math.max(1.05, 2200 / Math.max(1, dist)));
    },
    /// The skater, bus or car nearest a spot on the screen, or null. A skater or bus wins over a car a little nearer.
    pick(px, py, w, h, camera, reach = 30) {
      let best = null, bd = 1;
      for (const o of items) {
        v.set(o.x, o.y * VIEW_EX + 2, o.z).project(camera); if (v.z > 1) continue;
        const d = Math.hypot((v.x * 0.5 + 0.5) * w - px, (0.5 - v.y * 0.5) * h - py) / (o.type === 'car' ? reach * 0.55 : reach);
        if (d < bd) { bd = d; best = o; }
      }
      return best;
    },
    setVisible(on) { dots.visible = on; people.begin(); people.end(0); },
    dispose() { scene.remove(dots); geo.dispose(); mat.dispose(); },
  };
  return api;
}

/// How near to a skater a tap must be to mean them (px). From far away they are dots on a road, and it is the road one taps.
export const reachAt = (dist) => (dist > 1200 ? 12 : 30);
/** A tap on the picture, not a drag: may() -> does one count now, f(x, y). -> stops listening. */
export function onTap(canvas, may, f) {
  let down = null;
  const start = (e) => { down = e.isPrimary && may() ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; };
  const end = (e) => { const d = down; down = null; if (d && may() && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 8 && e.timeStamp - d.t <= 440) f(e.clientX, e.clientY); };
  canvas.addEventListener('pointerdown', start); canvas.addEventListener('pointerup', end);
  return () => { canvas.removeEventListener('pointerdown', start); canvas.removeEventListener('pointerup', end); };
}
