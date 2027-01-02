/* A skate event's bales, water walls and lines (world/course.js, render/course.js), and the plan that says where they go (tools/tracks/course.mjs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { layCourse, sprayed, FINISH, START } from '../../site/v3/game/world/course.js';
import { createCourseView } from '../../site/v3/game/render/course.js';
import { loadCity } from '../../server/relay/world.mjs';
import { corners, plan, ride, RULE, standing } from '../../tools/tracks/course.mjs';

const TRACKS = new URL('../../site/v3/game/tracks/', import.meta.url), json = (id, f) => JSON.parse(readFileSync(new URL(`${id}/${f}`, TRACKS), 'utf8')), ID = 'san-jose-r4w';
const city = await loadCity({ level: ID }), world = city.world, file = json(ID, 'course.json'), main = [...city.routes.values()].filter((r) => !r.of)[0];

test('every level has a course, named in its roads.json, in the version the game reads', () => {
  for (const id of readdirSync(TRACKS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) { assert.equal(json(id, 'roads.json').course, 'course.json', id); const c = json(id, 'course.json'); assert.equal(c.v, 1); assert.ok(c.posts.length + c.rows.length > 0, id); }
});

test('the plan comes out the same again', () => { assert.deepEqual(plan(city, fileURLToPath(new URL(ID, TRACKS))), file); });

test('bales stand only in corners, before rails; water walls only where no rail is', () => {
  const V = ride(world, main), C = corners(V), S = standing(world, city.data, fileURLToPath(new URL(ID, TRACKS))), g = world.graph, P = {}; assert.ok(C.length > 3 && C.length < 40);
  const inCorner = (e, s) => { world.along(e, s, 0, P); const m = main.project(P.x, P.z); return C.some((c) => m.s > c.a - RULE.early - RULE.pad - 6 && m.s < c.b + RULE.late + RULE.pad + RULE.join); };
  for (const [kind, e, side, from, to] of file.rows) {
    assert.ok(to - from >= RULE.least); let rail = 0, n = 0;
    for (let s = from; s <= to; s++) { assert.ok(inCorner(e, s), `a row on a straight at ${e}:${s}`); n++; for (const d of [0.5, 1, 1.5, 2, 2.5]) { world.along(e, s, side * (g.edgeHalfW[e] + d), P); if (S.near(P.x, P.z)) { rail++; break; } } }
    if (kind) assert.equal(rail, 0, 'a water wall where a rail is'); else assert.ok(rail >= n * 0.5, `bales before nothing: ${rail} of ${n}`);
  }
  for (const [e, , s, , many] of file.posts) { assert.ok(inCorner(e, s)); assert.ok(many === 1 || many === 2); }
});

test('the plan puts nothing on a road that is straight', () => { const k = new Float64Array(300), v = new Float64Array(300).fill(20); assert.deepEqual(corners({ v, k, n: 300 }), []); });

test('the lines are small, lie on the asphalt and reach from edge to edge', () => {
  const finish = sprayed(world, main, main.length - FINISH, true), start = sprayed(world, main, START, false), u = {}; assert.ok(finish.length > 8 && start.length > 4);
  const q = main.at(main.length - FINISH, {}), along = finish.flatMap((c) => c.q).map(([x, , z]) => (x - q.x) * q.tx + (z - q.z) * q.tz); assert.ok(Math.max(...along) - Math.min(...along) < 0.9, 'a finish line under a metre deep');
  for (const { q: pts } of [...finish, ...start]) for (const [x, y, z] of pts) { world.surface(x, z, 1, 0, u, y); assert.ok(u.onRoad && Math.abs(u.y - y) < 0.02); }
});

test('nothing is read before an event wants it; it then comes up nearest first and goes away again', async () => {
  const THREE = fake(); let reads = 0; const scene = new THREE.Group(), v = createCourseView({ THREE, scene, world, load: async () => { reads++; return file; } }), at = layCourse(world, file).rows[0];
  v.update(at, null); assert.equal(reads, 0); assert.equal(v.group.visible, false);
  v.update(at, main); await new Promise((r) => setTimeout(r, 5)); assert.equal(reads, 1); assert.ok(v.left > 0); for (let i = 0; i < 40; i++) v.update(at, main); assert.equal(reads, 1); assert.ok(v.group.children.length >= 2); assert.ok(v.group.visible && v.group.children.some((c) => c.name === 'course-bales' && c.visible));
  v.update(at, null); assert.equal(v.group.visible, false); v.dispose(); assert.equal(scene.children.length, 0);
});

test('a course that cannot be read is left out', async () => { const THREE = fake(), v = createCourseView({ THREE, scene: new THREE.Group(), world, load: async () => { throw new Error('404'); } }), w = console.warn; console.warn = () => {}; v.update({ x: 0, z: 0 }, main); await new Promise((r) => setTimeout(r, 5)); v.update({ x: 0, z: 0 }, main); console.warn = w; assert.equal(v.left, 0); });

/// As much of three.js as the view touches.
function fake() {
  class Obj { constructor() { this.children = []; this.visible = true; } add(o) { this.children.push(o); } remove(o) { this.children = this.children.filter((c) => c !== o); } }
  class Geometry { constructor() { this.attributes = {}; } setAttribute(k, a) { this.attributes[k] = a; return this; } setIndex() { return this; } toNonIndexed() { return new Geometry(); } computeVertexNormals() {} computeBoundingSphere() {} dispose() {} }
  class Mesh extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
  class Attr { constructor(a, n) { this.array = a; this.itemSize = n; } }
  class Mat { dispose() {} }
  return { Group: Obj, Mesh, BufferGeometry: Geometry, BufferAttribute: Attr, Float32BufferAttribute: Attr, MeshLambertMaterial: Mat, MeshStandardMaterial: Mat, DoubleSide: 2 };
}
