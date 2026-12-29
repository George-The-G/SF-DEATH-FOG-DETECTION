/* Stop signs and traffic lights near the camera (world/signs.js says where and what). Four draws, all instanced: bars (posts and mast arms), signal heads, stop faces, lamps.
   A lamp shows what the traffic obeys at that junction. Where the real city has lights and the game's traffic has none, they flash as traffic behaves: red where it stops, yellow where it rolls on. */
import { VIEW_EX } from './scale.js';
import { LIGHT, stopFace, signObject, STOP } from '../world/signs.js';

const QUALITY = { low: 150, med: 230, high: 320 }, MAX = 320; // m within which posts are drawn; most posts of each kind
const LAMPS = [[0.9, 0.04, 0.02], [1.0, 0.62, 0.02], [0.05, 0.95, 0.45]], DARK = 0.09; // top to bottom: red, yellow, green
const SHOWS = [2, 1, 0];                                                               // the lamp lit for green, yellow, red

function face(THREE) {
  const pos = [], col = [], idx = [];
  for (const { pts, w, c } of stopFace()) { const b = pos.length / 3; for (const [u, v] of pts) { pos.push(u, v, w); col.push(...c); } for (let i = 1; i < pts.length - 1; i++) idx.push(b, b + i, b + i + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function createSigns({ THREE, parent, world, quality = 'med' }) {
  const lit = new THREE.MeshLambertMaterial({ emissive: 0x05070c }), painted = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x100a0a }), glow = new THREE.MeshBasicMaterial({ toneMapped: false, fog: true });
  const make = (geo, mat, n, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.frustumCulled = false; m.name = name; parent.add(m); return m; };
  const box = new THREE.BoxGeometry(1, 1, 1), disc = new THREE.CircleGeometry(0.5, 8);
  const bars = make(box, lit, MAX * 5, 'sign-posts'), plates = make(face(THREE), painted, MAX, 'sign-stops'), lamps = make(disc, glow, MAX * 3, 'sign-lamps');
  const m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();
  for (let i = 0; i < bars.instanceMatrix.count; i++) bars.setColorAt(i, colour); for (let i = 0; i < MAX * 3; i++) lamps.setColorAt(i, colour);
  let reach = QUALITY[quality] || QUALITY.med, lastX = Infinity, lastZ = Infinity, footed = null, heads = [], nBars = 0;
  /** A part of the build rules as a unit box stretched from a to b; o: an upright one turned to the drivers, as a signal head is. */
  function bar({ a, b, w, c }, o = null) {
    if (nBars >= bars.instanceMatrix.count) return;
    Y.set(b[0] - a[0], (b[1] - a[1]) * VIEW_EX, b[2] - a[2]); const l = Y.length() || 1; Y.divideScalar(l); if (o) X.set(-o.tz, 0, o.tx); else X.crossVectors(Y, Math.abs(Y.y) > 0.9 ? Z.set(0, 0, 1) : UP).normalize(); Z.crossVectors(X, Y);
    m4.makeBasis(X.multiplyScalar(w), Y.multiplyScalar(l), Z.multiplyScalar(w)).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 * VIEW_EX, (a[2] + b[2]) / 2); bars.setMatrixAt(nBars, m4); bars.setColorAt(nBars++, colour.setRGB(c[0], c[1], c[2]));
  }
  /** Turned to the drivers who come the way (tx, tz), at (x, y drawn, z). */
  function turned(o, x, y, z) { X.set(-o.tz, 0, o.tx); Z.set(-o.tx, 0, -o.tz); return m4.makeBasis(X, UP, Z).setPosition(x, y, z); }
  function build(x, z) {
    const near = world.signs.near(x, z, reach).sort((p, q) => (p.x - x) ** 2 + (p.z - z) ** 2 - (q.x - x) ** 2 - (q.z - z) ** 2);
    let nPlates = 0, nLamps = 0; nBars = 0; heads = [];
    for (const o of near) {
      const made = signObject(o); if (o.kind === 'stop' && nPlates >= MAX) continue; if (o.kind === 'light' && heads.length >= MAX) continue;
      for (const p of made.parts) bar(p, p.w === LIGHT.head[0] ? o : null); // a head is as deep as it is wide
      if (o.kind === 'stop') { plates.setMatrixAt(nPlates++, turned(o, o.x - o.tx * 0.06, o.y * VIEW_EX + (STOP.low + STOP.half) * VIEW_EX, o.z - o.tz * 0.06)); continue; }
      const [hx, hy, hz] = made.head, [hd, hh] = LIGHT.head; heads.push({ o, at: nLamps });
      for (let i = 0; i < 3; i++) lamps.setMatrixAt(nLamps++, turned(o, hx - o.tx * (hd / 2 + 0.012), (hy + hh * (0.8 - 0.3 * i)) * VIEW_EX, hz - o.tz * (hd / 2 + 0.012)).scale(Y.setScalar(LIGHT.lamp)));
    }
    bars.count = nBars; plates.count = nPlates; lamps.count = nLamps;
    for (const m of [bars, plates, lamps]) m.instanceMatrix.needsUpdate = true; bars.instanceColor.needsUpdate = true;
  }
  let shown = '';
  function shine() {
    const t = performance.now(), flash = t % 1200 < 600; let s = flash ? 'a' : 'b';
    for (const h of heads) { const { o } = h; const phase = !o.flash && world.signs.light ? world.signs.light(o.node, o.edge) : -1; h.on = o.flash ? (flash ? (o.flash === 2 ? 0 : 1) : -1) : phase < 0 ? -1 : SHOWS[phase]; s += h.on; }
    if (s === shown) return; shown = s;
    for (const { at, on } of heads) for (let i = 0; i < 3; i++) { const [r, g, b] = LAMPS[i], k = i === on ? 1 : DARK; lamps.setColorAt(at + i, colour.setRGB(r * k, g * k, b * k)); }
    lamps.instanceColor.needsUpdate = true;
  }
  return {
    update(focus) {
      if (!world.signs) return;
      if (Math.abs(focus.x - lastX) + Math.abs(focus.z - lastZ) > 30 || footed !== !!world.foot) { lastX = focus.x; lastZ = focus.z; footed = !!world.foot; build(focus.x, focus.z); shown = ''; }
      shine();
    },
    setQuality(name) { reach = QUALITY[name] || reach; lastX = Infinity; },
    stats: () => ({ posts: bars.count, stopSigns: plates.count, lamps: lamps.count }),
    dispose() { for (const m of [bars, plates, lamps]) { parent.remove(m); m.geometry.dispose(); m.dispose(); } lit.dispose(); painted.dispose(); glow.dispose(); },
  };
}
