/* Draws what a skate event puts on a level's road (world/course.js): bales, water walls, and the sprayed start and finish of the run. Nothing is read or made before an event first wants it,
   and it is made a few rows a picture, so the everyday road stays as it is and costs nothing. Only for the eye. */
import { VIEW_EX } from './scale.js';
import { partsMesh } from './parts.js';
import { FINISH, layCourse, sprayed, START } from '../world/course.js';

const CELL = 160, SHOW = 560, LIFT = 0.012; // m: bales within a square are one mesh; from how far it is drawn (a bale is less than a pixel there); paint above the asphalt

/// load() -> the file, or null.
export function createCourseView({ THREE, scene, world, load }) {
  const group = new THREE.Group(); group.name = 'course'; group.visible = false; scene.add(group); let asked = false, gone = false, cells = [], todo = [], paint = null, run = null, line = START;
  const flat = (mesh) => { const g = mesh.geometry; mesh.geometry = g.toNonIndexed(); mesh.geometry.computeVertexNormals(); g.dispose(); mesh.receiveShadow = true; return mesh; }; // bales have edges
  async function begin() {
    asked = true; try { const file = await load(); if (!file || gone) return; const L = layCourse(world, file), by = new Map();
      for (const o of [...L.bales, ...L.walls]) { const [x, , z] = o.feet[0], i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = `${i}:${j}`; if (!by.has(k)) by.set(k, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, list: [], mesh: null }); by.get(k).list.push(o); }
      cells = [...by.values()]; todo = [...cells];
    } catch (e) { console.warn('course left out:', e); }
  }
  function lines(route, start) {
    if (paint) { group.remove(paint); paint.geometry.dispose(); paint.material.dispose(); paint = null; } run = route; line = start; if (!route || route.length < 4 * FINISH) return;
    const pos = [], col = [], idx = []; for (const { q, c } of [...sprayed(world, route, start, false), ...sprayed(world, route, route.length - FINISH, true)]) { const o = pos.length / 3; for (const p of q) { pos.push(p[0], (p[1] + LIFT) * VIEW_EX, p[2]); col.push(c, c, c); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    paint = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); paint.name = 'course-lines'; paint.receiveShadow = true; group.add(paint);
  }
  const far = (c, f) => Math.hypot(c.x - f.x, c.z - f.z) - CELL * 0.71;
  return {
    group, /** squares not made yet */ get left() { return asked ? todo.length : -1; },
    /// Every picture. route: the run that is dressed for an event, or null for the everyday road. front: how far down the first of a grid stands (m): the start line is in front of them.
    update(focus, route, front = 0) {
      group.visible = !!route; if (!route) return; if (!asked) begin(); if (route !== run || line !== front + START) lines(route, front + START);
      if (todo.length) { let b = 0; for (let i = 1; i < todo.length; i++) if (far(todo[i], focus) < far(todo[b], focus)) b = i; if (far(todo[b], focus) < SHOW + CELL) { const c = todo.splice(b, 1)[0]; c.mesh = flat(partsMesh(THREE, c.list, 'course-bales')); c.list = null; group.add(c.mesh); } }
      for (const c of cells) if (c.mesh) c.mesh.visible = far(c, focus) < SHOW;
    },
    dispose() { gone = true; scene.remove(group); for (const c of cells) if (c.mesh) { c.mesh.geometry.dispose(); c.mesh.material.dispose(); } if (paint) { paint.geometry.dispose(); paint.material.dispose(); } },
  };
}
