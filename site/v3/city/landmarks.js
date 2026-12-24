/* The shapes people find their way by, which the building data lacks or draws as plain boxes: the Golden Gate Bridge, the western Bay Bridge,
   Sutro Tower, Salesforce Tower, the Pyramid and Coit Tower. A few hundred boxes in one draw, plus one draw of lights for the night.
   Simple on purpose: they are read from far off. Render only; loaded with Street life. */
import { VIEW_EX } from '../game/render/scale.js';
import { landmarkClear } from '../game/render/city.js';

// map metres (x east, z south of data/meta.json's corner), heights in true metres above the sea. Where they come from:
// Golden Gate: tower places from where the sidewalk bends round them in OpenStreetMap; 227 m towers, 1280 m main and 343 m side spans (goldengate.org).
// Bay Bridge: the straight deck in OpenStreetMap, the middle anchorage at 37.7986,-122.3778, spans of 704 m and 354 m either side of it,
// 160 m towers and 67 m of clearance (Wikipedia). Towers: coordinates and heights from each one's Wikipedia page.
const GG = { south: [6003, -13111], from: [5890, -13467], a: [5856, -13808], b: [5730, -15081], to: [5696, -15422], north: [5595, -15839], deck: 72, top: 227, width: 27 };
const BAY = { start: [13495, -10715], from: [13790, -11052], towers: [[14018, -11323], [14470, -11863], [14925, -12406], [15377, -12945]], mid: [14697, -12134], to: [15605, -13216], end: [15679, -13310], deck: 70, top: 160, width: 22 };
const ORANGE = 0xc8452c, STEEL = 0xa9b2bd, CONCRETE = 0x8d8a84, GLASS = 0x8fa6c4, PALE = 0xd8d2c2, RED = 0xb8452f;

/** The landmarks as a list of struts and dots, no three.js: strut = [x1,y1,z1, x2,y2,z2, thick1, thick2, colour, turn], dot = [x,y,z, colour].
    measured: the city is the one from the laser (city/laser.js), which has the three towers downtown in their real shape: only their lights are made here */
export function landmarkParts(measured = false) {
  const struts = [], dots = [];
  const strut = (a, b, t, colour, t2 = t, turn = 0) => struts.push([...a, ...b, t, t2, colour, turn]); // turn: the box about its own length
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
    for (const [p, q] of [[GG.south, GG.from], [GG.from, GG.to], [GG.to, GG.north]]) strut(at(p, GG.deck), at(q, GG.deck), GG.width, ORANGE);
    for (const t of [GG.a, GG.b]) bridgeTower(t, d, GG.top, GG.width, ORANGE);
    span(at(GG.from, GG.deck), at(GG.a, GG.top), 12, GG.deck, off, ORANGE, 0xffa040);
    span(at(GG.a, GG.top), at(GG.b, GG.top), GG.top - GG.deck - 8, GG.deck, off, ORANGE, 0xffa040);
    span(at(GG.b, GG.top), at(GG.to, GG.deck), 12, GG.deck, off, ORANGE, 0xffa040);
  }
  { // Bay Bridge, San Francisco to Yerba Buena Island: two suspension bridges end to end on a middle anchorage
    const d = unit(BAY.from, BAY.to), off = BAY.width / 2, [t1, t2, t3, t4] = BAY.towers;
    for (const [p, q] of [[BAY.start, BAY.from], [BAY.from, BAY.to], [BAY.to, BAY.end]]) strut(at(p, BAY.deck), at(q, BAY.deck), BAY.width, STEEL);
    for (const t of BAY.towers) bridgeTower(t, d, BAY.top, BAY.width, STEEL);
    strut(at(BAY.mid, 0), at(BAY.mid, BAY.deck + 8), 34, CONCRETE, 26);
    const hang = BAY.top - BAY.deck - 6, white = 0x7c88a8;
    for (const [p, q] of [[t1, t2], [t3, t4]]) span(at(p, BAY.top), at(q, BAY.top), hang, BAY.deck, off, STEEL, white);
    for (const [p, q] of [[BAY.from, t1], [t2, BAY.mid], [BAY.mid, t3], [t4, BAY.to]]) {
      const up = p === t2 || p === t4;
      span(at(p, up ? BAY.top : BAY.deck), at(q, up ? BAY.deck : BAY.top), 10, BAY.deck, off, STEEL, white);
    }
  }
  { // Sutro Tower: three legs that pinch in at the waist and open again, on its hill. 298 m above a base at 254 m.
    const x = 8099, z = -7299, ground = 250, top = 552;
    const ring = (h, r) => [0, 1, 2].map((i) => [x + r * Math.cos(i * 2.094), h, z + r * Math.sin(i * 2.094)]);
    const levels = [ring(ground, 28), ring(344, 17), ring(429, 11), ring(483, 18)]; // leg triangles about 46, 18 and 30 m on a side
    for (let l = 0; l + 1 < levels.length; l++) for (let i = 0; i < 3; i++) strut(levels[l][i], levels[l + 1][i], 6, l % 2 ? PALE : RED);
    for (const lv of levels.slice(1)) for (let i = 0; i < 3; i++) strut(lv[i], lv[(i + 1) % 3], 4, RED);
    for (let i = 0; i < 3; i++) { const p = levels[3][i]; strut(p, [p[0], top, p[2]], 3, PALE); dots.push([p[0], top, p[2], 0xff3020], [p[0], 483, p[2], 0xff3020]); }
  }
  // the lights of the towers downtown: [x, z, height, radius of the ring]; the measured ones stand where the laser saw them (a test compares the two)
  const [sales, pyramid, coit] = measured ? [[12999, -11162.7, 300, 23], [12479.3, -11757, 265.5, 0], [12206.3, -12555.5, 137.5, 6.2]] : [[13002, -11176, 300, 17], [12479, -11757, 262, 0], [12206, -12569, 143, 7]];
  const crown = ([x, z, y, r], n, colour) => { for (let i = 0; i < n; i++) dots.push([x + r * Math.cos(i * 2 * Math.PI / n), y, z + r * Math.sin(i * 2 * Math.PI / n), colour]); };
  // Salesforce Tower: a tall taper with a lit crown, 326 m. Turned to sit square with its streets, or it would stand in one.
  if (!measured) strut([13002, 0, -11176], [13002, 250, -11176], 46, GLASS, 40, Math.PI / 4); if (!measured) strut([13002, 250, -11176], [13002, 326, -11176], 40, GLASS, 14, Math.PI / 4);
  crown(sales, 12, 0xc8d8ff);
  // Transamerica Pyramid, 260 m
  if (!measured) strut([12479, 0, -11757], [12479, 212, -11757], 47, PALE, 12); if (!measured) strut([12479, 212, -11757], [12479, 260, -11757], 12, GLASS, 0.5);
  crown(pyramid, 1, 0xffffff);
  // Coit Tower, 64 m, on Telegraph Hill
  if (!measured) strut([12206, 80, -12569], [12206, 147, -12569], 13, PALE, 11);
  crown(coit, 6, 0xffd9a0);
  return { struts, dots };
}

export function create({ THREE, scene, measured = false }) {
  const clear = measured ? 2 : 1, { struts, dots } = landmarkParts(measured), box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), P0 = box.attributes.position, N0 = box.attributes.normal;
  const pos = new Float32Array(struts.length * P0.count * 3), nor = new Float32Array(pos.length), col = new Float32Array(pos.length), c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), east = new THREE.Vector3(1, 0, 0);
  let o = 0;
  for (const [x1, y1, z1, x2, y2, z2, t1, t2, colour, turn] of struts) {
    a.set(x1, y1 * VIEW_EX, z1); b.set(x2, y2 * VIEW_EX, z2); d.subVectors(b, a); c.set(colour);
    u.crossVectors(Math.abs(d.y) > 0.99 * d.length() ? east : up, d).normalize(); w.crossVectors(d, u).normalize();
    if (turn) { n.copy(d).normalize(); u.applyAxisAngle(n, turn); w.applyAxisAngle(n, turn); }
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
  landmarkClear.value = clear; // the building data's own blocks for these two towers step aside
  return {
    /* on: false once Street life is switched off, so the map is as it was */
    update(night = 1, on = true) { mesh.visible = on; landmarkClear.value = on ? clear : 0; lit.visible = on && night > 0.05; lm.opacity = night; lm.size = 3 * Math.min(2, globalThis.devicePixelRatio || 1); },
    dispose() { landmarkClear.value = 0; scene.remove(mesh, lit); geo.dispose(); mat.dispose(); lg.dispose(); lm.dispose(); },
  };
}
