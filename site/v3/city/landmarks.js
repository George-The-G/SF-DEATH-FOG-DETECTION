/* The shapes people find their way by, which the building data lacks or draws as plain boxes: the Golden Gate Bridge, the western Bay Bridge,
   Sutro Tower, Salesforce Tower, the Pyramid and Coit Tower. A few hundred boxes in one draw, plus one draw of lights for the night.
   Simple on purpose: they are read from far off. Render only; loaded with Street life. */
import { VIEW_EX } from '../game/render/scale.js';

// map metres (x east, z south of data/meta.json's corner), heights in true metres above the sea
const GG = { from: [6052, -13087], a: [5881, -13807], b: [5742, -15082], to: [5667, -15847], deck: 67, top: 227, width: 27 };
const BAY = { from: [13700, -10725], towers: [[13980, -11016], [14487, -11518], [15184, -12666], [15665, -13190]], mid: [14677, -12119], to: [15960, -13500], deck: 62, top: 158, width: 22 };
const ORANGE = 0xc8452c, STEEL = 0xa9b2bd, CONCRETE = 0x8d8a84, GLASS = 0x8fa6c4, PALE = 0xd8d2c2, RED = 0xb8452f;

/** The landmarks as a list of struts and dots, no three.js: strut = [x1,y1,z1, x2,y2,z2, thick1, thick2, colour], dot = [x,y,z, colour]. */
export function landmarkParts() {
  const struts = [], dots = [];
  const strut = (a, b, t, colour, t2 = t) => struts.push([...a, ...b, t, t2, colour]);
  const lerp = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  /* a main cable from a to b, dipping by `sag` in the middle, with hangers down to the deck and a light at each */
  function span(a, b, sag, deck, off, colour, light) {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(4, Math.round(len / 55));
    const side = [-(b[2] - a[2]) / len * off, (b[0] - a[0]) / len * off];
    for (const s of [-1, 1]) {
      let was = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = lerp(a, b, t); p[1] -= sag * 4 * t * (1 - t); p[0] += side[0] * s; p[2] += side[1] * s;
        if (was) strut(was, p, 1.6, colour);
        if (i > 0 && i < n && p[1] > deck + 4) strut(p, [p[0], deck, p[2]], 0.6, colour);
        dots.push([p[0], p[1] + 2, p[2], light]); was = p;
      }
    }
  }
  function bridgeTower([x, z], dir, top, width, colour) {
    const sx = -dir[1] * width / 2, sz = dir[0] * width / 2;
    for (const s of [-1, 1]) strut([x + sx * s, 0, z + sz * s], [x + sx * s, top, z + sz * s], 11, colour, 7);
    for (const h of [0.42, 0.62, 0.8, 0.98]) strut([x - sx, top * h, z - sz], [x + sx, top * h, z + sz], 6, colour);
    dots.push([x + sx, top + 4, z + sz, 0xff3020], [x - sx, top + 4, z - sz, 0xff3020]);
  }
  const unit = (p, q) => { const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d); return [d[0] / l, d[1] / l]; };
  const at = ([x, z], y) => [x, y, z];

  { // Golden Gate
    const d = unit(GG.from, GG.to), off = GG.width / 2;
    strut(at(GG.from, GG.deck), at(GG.to, GG.deck), GG.width, ORANGE, GG.width);
    for (const t of [GG.a, GG.b]) bridgeTower(t, d, GG.top, GG.width, ORANGE);
    span(at(GG.from, GG.deck), at(GG.a, GG.top), 12, GG.deck, off, ORANGE, 0xffa040);
    span(at(GG.a, GG.top), at(GG.b, GG.top), GG.top - GG.deck - 8, GG.deck, off, ORANGE, 0xffa040);
    span(at(GG.b, GG.top), at(GG.to, GG.deck), 12, GG.deck, off, ORANGE, 0xffa040);
  }
  { // Bay Bridge, San Francisco to Yerba Buena Island: two suspension bridges end to end on a middle anchorage
    const d = unit(BAY.from, BAY.to), off = BAY.width / 2, [t1, t2, t3, t4] = BAY.towers;
    strut(at(BAY.from, BAY.deck), at(BAY.to, BAY.deck), BAY.width, STEEL, BAY.width);
    for (const t of BAY.towers) bridgeTower(t, d, BAY.top, BAY.width, STEEL);
    strut(at(BAY.mid, 0), at(BAY.mid, BAY.deck + 8), 34, CONCRETE, 26);
    const hang = BAY.top - BAY.deck - 6, white = 0xdfe8ff;
    for (const [p, q] of [[t1, t2], [t3, t4]]) span(at(p, BAY.top), at(q, BAY.top), hang, BAY.deck, off, STEEL, white);
    for (const [p, q] of [[BAY.from, t1], [t2, BAY.mid], [BAY.mid, t3], [t4, BAY.to]]) {
      const up = p === t2 || p === t4;
      span(at(p, up ? BAY.top : BAY.deck), at(q, up ? BAY.deck : BAY.top), 10, BAY.deck, off, STEEL, white);
    }
  }
  { // Sutro Tower: three legs that pinch in at the waist and open again, on its hill
    const x = 8120, z = -7278, ground = 250, top = ground + 298;
    const ring = (h, r) => [0, 1, 2].map((i) => [x + r * Math.cos(i * 2.094), ground + h, z + r * Math.sin(i * 2.094)]);
    const levels = [ring(0, 48), ring(90, 26), ring(175, 12), ring(232, 24)];
    for (let l = 0; l + 1 < levels.length; l++) for (let i = 0; i < 3; i++) strut(levels[l][i], levels[l + 1][i], 6, l % 2 ? PALE : RED);
    for (const lv of levels.slice(1)) for (let i = 0; i < 3; i++) strut(lv[i], lv[(i + 1) % 3], 4, RED);
    for (let i = 0; i < 3; i++) { const p = levels[3][i]; strut(p, [p[0], top, p[2]], 3, PALE); dots.push([p[0], top, p[2], 0xff3020], [p[0], ground + 232, p[2], 0xff3020]); }
  }
  // Salesforce Tower: a tall taper with a lit crown
  strut([12910, 0, -11159], [12910, 250, -11159], 46, GLASS, 40); strut([12910, 250, -11159], [12910, 326, -11159], 40, GLASS, 14);
  for (let i = 0; i < 12; i++) dots.push([12910 + 17 * Math.cos(i * 0.524), 300, -11159 + 17 * Math.sin(i * 0.524), 0xc8d8ff]);
  // Transamerica Pyramid
  strut([12407, 0, -11765], [12407, 212, -11765], 47, PALE, 12); strut([12407, 212, -11765], [12407, 260, -11765], 12, GLASS, 0.5);
  dots.push([12407, 262, -11765, 0xffffff]);
  // Coit Tower on Telegraph Hill
  strut([12249, 80, -12627], [12249, 144, -12627], 13, PALE, 11);
  for (let i = 0; i < 6; i++) dots.push([12249 + 7 * Math.cos(i * 1.047), 141, -12627 + 7 * Math.sin(i * 1.047), 0xffd9a0]);
  return { struts, dots };
}

export function create({ THREE, scene }) {
  const { struts, dots } = landmarkParts(), box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), P0 = box.attributes.position, N0 = box.attributes.normal;
  const pos = new Float32Array(struts.length * P0.count * 3), nor = new Float32Array(pos.length), col = new Float32Array(pos.length), c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), east = new THREE.Vector3(1, 0, 0);
  let o = 0;
  for (const [x1, y1, z1, x2, y2, z2, t1, t2, colour] of struts) {
    a.set(x1, y1 * VIEW_EX, z1); b.set(x2, y2 * VIEW_EX, z2); d.subVectors(b, a); c.set(colour);
    u.crossVectors(Math.abs(d.y) > 0.99 * d.length() ? east : up, d).normalize(); w.crossVectors(d, u).normalize();
    for (let i = 0; i < P0.count; i++, o += 3) {
      const end = P0.getY(i) + 0.5, t = t1 + (t2 - t1) * end;
      p.copy(a).addScaledVector(d, end).addScaledVector(u, P0.getX(i) * t).addScaledVector(w, -P0.getZ(i) * t);
      n.set(0, 0, 0).addScaledVector(u, N0.getX(i)).addScaledVector(d, N0.getY(i) / d.length()).addScaledVector(w, -N0.getZ(i));
      pos.set([p.x, p.y, p.z], o); nor.set([n.x, n.y, n.z], o); col.set([c.r, c.g, c.b], o);
    }
  }
  box.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x070a12 });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'landmarks';

  const lp = new Float32Array(dots.length * 3), lc = new Float32Array(dots.length * 3);
  dots.forEach(([x, y, z, colour], i) => { lp.set([x, y * VIEW_EX, z], i * 3); c.set(colour); lc.set([c.r, c.g, c.b], i * 3); });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  const lm = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false });
  const lit = new THREE.Points(lg, lm); lit.name = 'landmark-lights';
  scene.add(mesh, lit);
  return {
    update(night = 1) { lit.visible = night > 0.05; lm.opacity = night; lm.size = 3 * Math.min(2, globalThis.devicePixelRatio || 1); },
    dispose() { scene.remove(mesh, lit); geo.dispose(); mat.dispose(); lg.dispose(); lm.dispose(); },
  };
}
