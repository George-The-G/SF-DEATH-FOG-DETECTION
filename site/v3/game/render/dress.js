/* Street dressing (P1-D): parked cars, street trees, overhead wires and crosswalks at stop junctions. Scenery only, except
   the cars where world.parking stands: then they are the solid ones of world/parking.js. Four draws: cars and trees instanced, wires one line buffer, crossings one mesh. What stands on a street is worked out the first
   time the player comes near it, from the street's number alone, so it is the same on every device. */
import { DIRT } from '../world/pave.js';
import { VIEW_EX, ENTITY_SCALE } from './scale.js';
import { createWires } from './wires.js';
import { createTrees } from './trees.js';
import { clearStairs, createBrush } from './brush.js';
import { standBushes } from '../../city/real.js';
import { SHAPES } from '../world/parking.js';

const QUALITY = { low: { reach: 140 }, med: { reach: 230 }, high: { reach: 340 } };
const MAX_LOOSE = 40, MAX_CARS = 600, MAX_TREES = 500, MAX_MEASURED = 1200, MAX_POLES = 400, MAX_WIRE = 5000, MAX_STRIPES = 1800;
const CAR_SCALE = 1.15, CAR_GAP = 5.8, TREE_GAP = 13, TREE_H = 5.05, TREE_R = 1.75; // m: the model tree, to its top and to the edge of its crown
const CAR_OUT = 1.1; // m a parked car's middle stands past the road edge: clear of the kerb-side drift gates and of moving cars
export const LAMP_OUT = 2.35; // m the lamp posts and pole wires stand past the road edge, behind the cars
const PAINT = [0xd8d8dc, 0x23262e, 0x8a8f99, 0x8c2f2a, 0x2c4a73, 0x3f5e4b, 0xb09a6a, 0x5a5560];

/** 0..1 from three whole numbers. */
const hash = (a, b, c) => { let h = Math.imul(a ^ 0x9e3779b9, 2246822519) ^ Math.imul(b + 1, 3266489917) ^ Math.imul(c + 7, 668265263); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/** What stands on edge e: { cars: [x, y, z, tx, grade, tz, colour], trees: [x, y, z, size], wires: [ax, ay, az, bx, by, bz], stripes: [12 numbers] } in drawn space. */
export function dressEdge(world, e, dressing = {}) {
  const g = world.graph, len = g.edgeLen[e], half = g.edgeHalfW[e], out = { cars: [], trees: [], wires: [], stripes: [] };
  if (g.edgeFlags[e] & 3) return out; // bridges and tunnels stay bare
  const wantCars = dressing.parked_cars !== false, wantTrees = dressing.trees !== false, wantWires = dressing.wires !== false;
  const a = g.edgeA[e], b = g.edgeB[e], s0 = g.nodeR[a] + 6, s1 = len - g.nodeR[b] - 6, p = {}, q = {}, sf = {}, hit = {};
  const point = (s, lat, o) => world.road.along(e, s, lat, o);
  /* nothing may stand in a junction or on another street */
  const own = (x, z, y) => { world.surface(x, z, 0, 0, sf); return !(sf.onRoad && Math.abs(sf.y - y) < 2 && (sf.node >= 0 || sf.edge !== e)); };
  for (const side of [-1, 1]) {
    const k = side < 0 ? 0 : 1;
    if (wantCars && !world.parking) for (let i = 0, s = s0 + 2; s <= s1 - 2; s += CAR_GAP, i++) {
      if (hash(e, i, k) > 0.55) continue;
      point(s, side * (half + CAR_OUT), p); // up on the sidewalk, as on many a steep San Francisco block
      // not through a wall either: try the middle and near both bumpers
      const walled = world.collide && [-1.6, 0, 1.6].some((d) => world.collide(p.x + p.tx * d, p.z + p.tz * d, 1.0, hit).hits);
      const bay = world.bays && world.bays.some((b) => (p.x - b.x) ** 2 + (p.z - b.z) ** 2 < b.r * b.r); // a bus stop
      if (!walled && !bay && own(p.x, p.z, p.y)) out.cars.push([p.x, p.y * VIEW_EX + 0.08, p.z, p.tx * side, p.grade * side, p.tz * side, Math.floor(hash(e, i, k + 2) * PAINT.length)]);
    }
    if (!wantTrees || (dressing.trees !== true && g.edgeClass[e] > 1)) continue;
    for (let i = 0, s = s0 + 5; s <= s1; s += TREE_GAP, i++) {
      if (hash(e, i, k + 4) > 0.45) continue;
      point(s, side * (half + 2.55), p);
      if (!own(p.x, p.z, p.y)) continue;
      if (world.collide && world.collide(p.x, p.z, 1.2, hit).hits) continue;
      out.trees.push([p.x, p.y * VIEW_EX + 0.1, p.z, 0.75 + 0.55 * hash(e, i, k + 6)]);
    }
  }
  // wires: along one side with a little sag, across the street now and then, and a pair over the lanes of the bigger streets
  const run = (lat, h, sag, gap) => {
    const n = Math.max(1, Math.round((s1 - s0) / gap));
    for (let i = 0; i < n && s1 > s0; i++) {
      const u = s0 + (s1 - s0) * i / n, v = s0 + (s1 - s0) * (i + 1) / n;
      point(u, lat, p); point((u + v) / 2, lat, q); const m = [q.x, q.y * VIEW_EX + h - sag, q.z];
      out.wires.push([p.x, p.y * VIEW_EX + h, p.z, ...m]); point(v, lat, p); out.wires.push([...m, p.x, p.y * VIEW_EX + h, p.z]);
    }
  };
  if (wantWires) {
    const post = (hash(e, 0, 9) < 0.5 ? -1 : 1) * (half + LAMP_OUT);
    run(post, 8.4, 0.45, 24); run(post, 7.7, 0.55, 24);
    if (g.edgeClass[e] >= 2) { run(-1.6, 6.6, 0.08, 30); run(1.6, 6.6, 0.08, 30); }
    for (let i = 0, s = s0 + 9; s <= s1; s += 27, i++) {
      point(s, -half - LAMP_OUT, p); point(s + (hash(e, i, 10) - 0.5) * 8, half + LAMP_OUT, q);
      out.wires.push([p.x, p.y * VIEW_EX + 7.4, p.z, q.x, q.y * VIEW_EX + 7.4, q.z]);
    }
  }
  // crosswalks where there is a stop sign (roads.js paints the signalled ones) and a sidewalk on either side to walk from: a canyon road has a stop line at most
  const walked = world.walks ? world.walks.fullAt(e, -1) > 0 || world.walks.fullAt(e, 1) > 0 : world.kerbs !== false; // what the street has, not the width right here: beside another roadway that is 0 (Taraval, Market)
  for (const [node, from, dir] of [[a, 0, 1], [b, len, -1]]) {
    if (g.nodeCtl[node] !== 1 || len < g.nodeR[a] + g.nodeR[b] + 10) continue; if (world.pave && world.pave.kindAt(e, from + dir * (g.nodeR[node] + 2)) === DIRT) continue; // nobody paints dirt
    const near = from + dir * (g.nodeR[node] + 0.7), far = from + dir * (g.nodeR[node] + 3); if (!walked) continue;
    for (let lat = -half + 0.5; lat + 0.55 <= half - 0.4; lat += 1.15) {
      const v = [];
      const corners = [[near, lat], [near, lat + 0.55], [far, lat + 0.55], [far, lat]];
      if (dir < 0) corners.reverse(); // the other end of the street runs the other way: keep every stripe facing up
      for (const [s, l] of corners) { point(s, l, p); v.push(p.x, p.y * VIEW_EX + 0.035, p.z); }
      out.stripes.push(v);
    }
  }
  return out;
}

// @sec: shapes
/** Boxes merged into one geometry: [w, h, d, x, y, z, grey] each. */
function boxes(THREE, list) {
  const P = [], N = [], C = [];
  for (const [w, h, d, x, y, z, c] of list) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z);
    P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) C.push(c[0], c[1], c[2]);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  for (const [n, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
  return g;
}

function carGeometry(THREE) {
  const body = [1, 1, 1], glass = [0.12, 0.14, 0.18], tyre = [0.03, 0.03, 0.035], list = [[4.3, 0.76, 1.8, 0, 0.56, 0, body], [2.2, 0.5, 1.68, -0.25, 1.19, 0, glass], [1.9, 0.08, 1.6, -0.3, 1.48, 0, body]];
  for (const x of [-1.4, 1.4]) for (const z of [-0.82, 0.82]) list.push([0.66, 0.62, 0.24, x, 0.31, z, tyre]);
  for (const z of [-0.6, 0.6]) list.push([0.05, 0.16, 0.34, -2.16, 0.76, z, [0.9, 0.06, 0.04]]);
  return boxes(THREE, list);
}

function treeGeometry(THREE, thick = 0.24) {
  const trunk = boxes(THREE, [[thick, 2.6, thick, 0, 1.3, 0, [0.16, 0.11, 0.08]]]);
  const P = [...trunk.attributes.position.array], N = [...trunk.attributes.normal.array], C = [...trunk.attributes.color.array];
  for (const [r, x, y, z, c] of [[1.35, 0, 3.4, 0, [0.09, 0.17, 0.11]], [0.95, 0.7, 4.1, 0.3, [0.12, 0.21, 0.13]], [0.9, -0.6, 4.0, -0.4, [0.07, 0.14, 0.1]]]) {
    const g = new THREE.IcosahedronGeometry(r, 0).toNonIndexed(); g.translate(x, y, z); g.computeVertexNormals();
    P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) C.push(...c);
    g.dispose();
  }
  trunk.dispose();
  const g = new THREE.BufferGeometry();
  for (const [n, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
  return g;
}

// @sec: factory
export function createDressing({ THREE, parent, above = null, woods = null, world, quality = 'med', dressing = {} }) { // above: where the trees go that are seen from any height. woods: told once where all trees stand
  const g = world.graph;
  let Q = QUALITY[quality] || QUALITY.med, level = quality;
  // where each street is, to find the near ones quickly
  const mid = new Float32Array(g.nEdges * 3);
  for (let e = 0; e < g.nEdges; e++) {
    const a = g.polyOff[e], b = g.polyOff[e + 1] - 1, m = (a + b) >> 1;
    mid[e * 3] = (g.px[a] + g.px[b] + 2 * g.px[m]) / 4; mid[e * 3 + 1] = (g.pz[a] + g.pz[b] + 2 * g.pz[m]) / 4; mid[e * 3 + 2] = g.edgeLen[e] / 2;
  }
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x05070c });
  const carMat = solid, carGeo = carGeometry(THREE), treeGeo = treeGeometry(THREE);
  const sway = { uWind: { value: new THREE.Vector2() }, uSway: { value: 0 } }, treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x05070c });
  treeMat.onBeforeCompile = (sh) => { // the crown leans with the wind and swings back, each tree in its own time
    Object.assign(sh.uniforms, sway);
    sh.vertexShader = 'uniform vec2 uWind; uniform float uSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 blow = transpose(mat3(instanceMatrix)) * vec3(uWind.x, 0., uWind.y);
      transformed += blow * .012 * max(0., position.y - 1.2) * (.6 + .4 * sin(uSway * 2.1 + instanceMatrix[3].x + instanceMatrix[3].z) + .15 * sin(uSway * 5.3 + position.x * 3.));`);
  };
  const cars = new THREE.InstancedMesh(carGeo, carMat, MAX_CARS), trees = new THREE.InstancedMesh(treeGeo, treeMat, MAX_MEASURED);
  const colour = new THREE.Color();
  for (let i = 0; i < MAX_CARS; i++) cars.setColorAt(i, colour);
  const wirePos = new THREE.BufferAttribute(new Float32Array(MAX_WIRE * 6), 3), wireGeo = new THREE.BufferGeometry().setAttribute('position', wirePos);
  const wireMat = new THREE.LineBasicMaterial({ color: 0x07080d, transparent: true }), wires = new THREE.LineSegments(wireGeo, wireMat);
  const zebraPos = new THREE.BufferAttribute(new Float32Array(MAX_STRIPES * 12), 3), zebraGeo = new THREE.BufferGeometry(), index = [], up = new Float32Array(MAX_STRIPES * 12);
  for (let i = 0; i < MAX_STRIPES; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  zebraGeo.setAttribute('position', zebraPos); zebraGeo.setAttribute('normal', new THREE.BufferAttribute(up, 3)); zebraGeo.setIndex(index);
  const zebraMat = new THREE.MeshLambertMaterial({ color: 0x9a9da6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const zebra = new THREE.Mesh(zebraGeo, zebraMat);
  cars.count = trees.count = 0; wireGeo.setDrawRange(0, 0); zebraGeo.setDrawRange(0, 0);
  trees.name = 'dress-trees'; wires.name = 'dress-wires'; // the city playground finds them by name (play/pair.js)
  for (const m of [cars, trees, wires, zebra]) { m.frustumCulled = false; parent.add(m); }

  const cache = new Map(), o = new THREE.Object3D(), fwd = new THREE.Vector3(), side = new THREE.Vector3(), top = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4();
  const K = world.parking || null, loose = K ? new THREE.InstancedMesh(carGeo, carMat, MAX_LOOSE) : null; let shown = -1, ran = false; // loose: cars somebody ran into
  if (loose) { for (let i = 0; i < MAX_LOOSE; i++) loose.setColorAt(i, colour); loose.count = 0; loose.frustumCulled = false; loose.name = 'dress-loose'; parent.add(loose); }
  /** Place car i of a mesh: h the way it points, fy and ry how the ground rises ahead of it and to its right, up and tip while it is thrown about. */
  function stand(mesh, i, c, x, y, z, h, fy, ry, up = 0, tip = 0) {
    const cx = Math.cos(h), cz = Math.sin(h), S = SHAPES[c.shape]; fwd.set(cx, fy * VIEW_EX, cz).normalize(); side.set(-cz, ry * VIEW_EX, cx); side.addScaledVector(fwd, -side.dot(fwd)).normalize(); top.crossVectors(side, fwd);
    if (tip) { const a = Math.cos(tip), b = Math.sin(tip); o.position.copy(side); side.multiplyScalar(a).addScaledVector(top, b); top.multiplyScalar(a).addScaledVector(o.position, -b); }
    m4.makeBasis(fwd, top, side).scale(o.scale.set(S[0], S[1], S[2]).multiplyScalar(CAR_SCALE)).setPosition(x, y * VIEW_EX + 0.08 + up * ENTITY_SCALE, z); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, colour.setHex(PAINT[Math.floor(c.paint * PAINT.length)]));
  }
  const lie = {}, upAt = (x, z, y) => world.surface(x, z, 0, 0, lie, y).y;
  function knocked(a) { // every frame while one is on the move
    const list = K.loose; if (!list.length && !loose.count) return; if (!ran && shown === K.version && !list.some((c) => c.awake)) return; ran = list.some((c) => c.awake); let n = 0;
    for (const c of list) { if (c.key < 0 || n >= MAX_LOOSE) continue; let t = c.h - c.h0; t -= Math.PI * 2 * Math.round(t / (Math.PI * 2)); const x = c.x0 + (c.x - c.x0) * a, y = c.y0 + (c.y - c.y0) * a, z = c.z0 + (c.z - c.z0) * a, h = c.h0 + t * a, cx = Math.cos(h) * 1.7, cz = Math.sin(h) * 1.7;
      stand(loose, n++, c, x, y, z, h, (upAt(x + cx, z + cz, y) - upAt(x - cx, z - cz, y)) / 3.4, (upAt(x - cz / 2, z + cx / 2, y) - upAt(x + cz / 2, z - cx / 2, y)) / 1.7, c.up0 + (c.up - c.up0) * a, c.tip0 + (c.tip - c.tip0) * a); }
    loose.count = n; loose.instanceMatrix.needsUpdate = loose.instanceColor.needsUpdate = true;
  }
  let lastX = Infinity, lastZ = Infinity, stripes = 0, measured = null, slimGeo = null, hung = null, poles = null, greens = null, net = null, low = null, lowOf = null, faint = 1;
  function update(focus) { // Returns true while there is more to come
    const more = plants(focus.eye, focus.camera); dress(focus);
    if (world.bushes && focus.eye) { if (low && lowOf !== world.bushes) { parent.remove(low.group); low.dispose(); low = null; } if (!low) { lowOf = world.bushes; low = createBrush({ THREE, data: clearStairs(standBushes(world.bushes, world.photo.ground), world), quality: level, moist: true }); parent.add(low.group); } low.group.visible = true; low.update(focus.eye); } else if (low) low.group.visible = false; // measured bushes of a part of the city (city/real.js)
    return more;
  }
  function plants(eye, camera) { // the trees of trees.js: also from high up, where nothing else here is drawn
    if (!world.greens || !eye) return false; if (world.trees && !greens) { greens = createTrees({ THREE, parent: above || parent, world, woods, quality: level }); trees.name = 'dress-trees-old'; }
    return !!greens && greens.update(eye, camera);
  }
  function dress(focus) {
    sway.uSway.value = performance.now() / 1000 % 10000; if (K) knocked(focus.alpha ?? 1);
    if ((!K || shown === K.version) && Math.abs(focus.x - lastX) + Math.abs(focus.z - lastZ) < 30 && measured === (world.trees || null) && hung === (world.overhead || null)) return;
    hung = world.overhead || null; if (hung && hung.network && !net) { net = createWires({ THREE, parent, material: wireMat }); net.show(faint > 0.01); } // the city's real poles (city/poles.js)
    if (hung && !hung.network && !poles) { poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 1, 0.26), new THREE.MeshLambertMaterial({ color: 0x2a211b, emissive: 0x05070c }), MAX_POLES); poles.frustumCulled = false; poles.name = 'dress-poles'; parent.add(poles); } // the laser city's own wires
    if (K) shown = K.version; lastX = focus.x; lastZ = focus.z; measured = world.trees || null; if (measured && trees.geometry === treeGeo) trees.geometry = slimGeo = treeGeometry(THREE, 0.13); // big crowns widen the trunk too; the laser city brings its own trees (city/laser.js), a little after the start
    const near = [];
    for (let e = 0; e < g.nEdges; e++) {
      const dx = mid[e * 3] - focus.x, dz = mid[e * 3 + 1] - focus.z, R = Q.reach + mid[e * 3 + 2];
      if (dx * dx + dz * dz < R * R) near.push([dx * dx + dz * dz, e]);
    }
    near.sort((a, b) => a[0] - b[0]); // nearest first: if a buffer fills, the far end goes without
    let c = 0, t = 0, w = 0; stripes = 0;
    for (const [, e] of near) {
      let d = cache.get(e); if (!d) cache.set(e, d = dressEdge(world, e, dressing));
      if (hung && !hung.network && d.hung === undefined) d.hung = hung.near(mid[e * 3], mid[e * 3 + 1], 30).wires.length > 4; // the laser misses many wires: a street without measured ones keeps these
      for (const [x, y, z, tx, grade, tz, paint] of d.cars) {
        if (c >= MAX_CARS) break;
        fwd.set(tx, grade * VIEW_EX, tz).normalize(); side.crossVectors(fwd, UP).normalize(); top.crossVectors(side, fwd);
        m4.makeBasis(fwd, top, side).scale(o.scale.setScalar(CAR_SCALE)).setPosition(x, y, z);
        cars.setMatrixAt(c, m4); cars.setColorAt(c, colour.setHex(PAINT[paint])); c++;
      }
      if (K) for (const q of K.on(e)) { if (c >= MAX_CARS) break; if (!q.gone) stand(cars, c++, q, q.x, q.y, q.z, q.h, q.fy, q.ry); }
      if (!measured) for (const [x, y, z, size] of d.trees) {
        if (t >= MAX_TREES) break;
        o.position.set(x, y, z); o.rotation.set(0, size * 40, 0); o.scale.setScalar(size * 1.15); o.updateMatrix(); trees.setMatrixAt(t++, o.matrix);
      }
      if (!hung || (!hung.network && !d.hung)) for (const v of d.wires) { if (w >= MAX_WIRE) break; wirePos.array.set(v, w++ * 6); }
      for (const v of d.stripes) { if (stripes >= MAX_STRIPES) break; zebraPos.array.set(v, stripes++ * 12); }
    }
    if (measured && !world.greens) for (const [x, y, z, h, r] of measured.near(focus.x, focus.z, Q.reach)) {
      if (t >= MAX_MEASURED) break;
      o.position.set(x, y * VIEW_EX, z); o.rotation.set(0, x * 7 + z, 0); o.scale.set(r / TREE_R, h * VIEW_EX / TREE_H, r / TREE_R); o.updateMatrix(); trees.setMatrixAt(t++, o.matrix); // as tall as the houses are drawn
    }
    if (hung && hung.network) net.update(hung, focus, Q.reach);
    else if (hung) {
      const over = hung.near(focus.x, focus.z, Q.reach); let n = 0;
      for (const [x, y, z, u, v, q] of over.wires) { if (w >= MAX_WIRE) break; wirePos.array.set([x, y * VIEW_EX, z, u, v * VIEW_EX, q], w++ * 6); }
      for (const [x, y, z, top] of over.poles) { if (n >= MAX_POLES) break; const h = (top - y) * VIEW_EX + 0.5; o.position.set(x, top * VIEW_EX - h / 2, z); o.rotation.set(0, 0, 0); o.scale.set(1, h, 1); o.updateMatrix(); poles.setMatrixAt(n++, o.matrix); }
      poles.count = n; poles.instanceMatrix.needsUpdate = true;
    }
    cars.count = c; trees.count = t; wireGeo.setDrawRange(0, w * 2); zebraGeo.setDrawRange(0, stripes * 6);
    cars.instanceMatrix.needsUpdate = trees.instanceMatrix.needsUpdate = cars.instanceColor.needsUpdate = wirePos.needsUpdate = zebraPos.needsUpdate = true;
  }
  return {
    update, plants,
    /// How strong the wires are drawn, 0 to 1. A line is never thinner than a pixel, so from high up they would be black dashes over the streets. wind: { wx, wz } in m/s, for the trees.
    setWires(k, wind) { if (wind) { sway.uWind.value.set(wind.wx, wind.wz); if (greens) greens.wind(wind); } wireMat.opacity = k; wires.visible = k > 0.01; faint = k; if (net) net.show(k > 0.01); },
    setQuality(name) { Q = QUALITY[name] || Q; level = name; lastX = Infinity; if (greens) greens.setQuality(name); },
    stats() { return { cars: cars.count, trees: trees.count, crossingStripes: stripes, ...(greens ? { greens: greens.stats() } : {}), ...(net ? { overhead: net.counts } : {}), ...(low ? { bushes: low.stats() } : {}) }; },
    dispose() {
      if (greens) greens.dispose(); if (low) { parent.remove(low.group); low.dispose(); } if (loose) { parent.remove(loose); loose.dispose(); }
      for (const m of [cars, trees, wires, zebra]) parent.remove(m);
      cars.dispose(); trees.dispose(); if (slimGeo) slimGeo.dispose(); if (net) net.dispose(); if (poles) { parent.remove(poles); poles.dispose(); poles.geometry.dispose(); poles.material.dispose(); } for (const x of [carGeo, treeGeo, wireGeo, zebraGeo, solid, treeMat, wireMat, zebraMat]) x.dispose();
    },
  };
}
