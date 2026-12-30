import test from 'node:test';
import assert from 'node:assert/strict';
import { faults } from '../../site/v3/game/world/build.js';
import { createSigns, signObject, stopFace, parseSigns } from '../../site/v3/game/world/signs.js';

const posts = [
  { kind: 'stop', tx: 1, tz: 0, rx: 0, rz: 1 },
  { kind: 'light', lights: [{ tx: 0, tz: -1 }, { tx: 1, tz: 0 }, { tx: 0, tz: 1, walk: true }] },
  { kind: 'light', lights: [{ tx: 0, tz: -1, over: [1, 10] }, { tx: 0, tz: -1 }] },
  { kind: 'light', lights: [{ tx: 0, tz: 1, walk: true }] },
];

test('every sign and signal follows the build rules, on level ground and on a slope', () => {
  for (const ground of [() => 0, (x, z) => 0.3 * x + 0.2 * z]) for (const o of posts) {
    const y = ground(10, 10), foot = y - 0.5;
    assert.deepEqual(faults(signObject({ ...o, x: 10, z: 10, y, foot }), ground), []);
  }
});

test('the face of a stop sign stays inside its plate', () => {
  for (const { pts } of stopFace()) for (const [u, v] of pts) assert.ok(Math.hypot(u, v) <= 0.45 / Math.cos(Math.PI / 8) + 1e-9);
});

test('a file that is not the signs file is refused', () => {
  assert.throws(() => parseSigns(new Uint8Array(16).buffer), /bad signs file/);
});

/* A crossroads of four streets 100 m long, 12 m wide, on level ground at 5 m; node 0 is the middle. */
function crossing() {
  const D = [[0, -1], [1, 0], [0, 1], [-1, 0]], f = (n, v) => new Array(n).fill(v), half = 6;
  const graph = { nNodes: 5, nodeOff: [0, 4, 5, 6, 7, 8], nodeEdge: [0, 1, 2, 3, 0, 1, 2, 3], nodeX: [0, ...D.map((d) => d[0] * 100)], nodeZ: [0, ...D.map((d) => d[1] * 100)], nodeGroup: [0, 1, 2, 3, 4], nodeR: f(5, 8), nodeCtl: [2, 0, 0, 0, 0], nodeArm: f(8, 2),
    edgeA: f(4, 0), edgeB: [1, 2, 3, 4], edgeLen: f(4, 100), edgeFlags: f(4, 0), edgeLanesF: f(4, 1), edgeLanesB: f(4, 1), edgeHalfW: f(4, half), edgeStreet: [0, 1, 0, 1], streets: ['North Street', 'East Avenue'] };
  const surface = (x, z, a, b, o) => Object.assign(o, { y: 5, kerb: 0.1, onRoad: Math.abs(x) < half || Math.abs(z) < half, steps: false, edge: -1 });
  return { graph, surface, road: { along(e, s, lat, P) { const [u, v] = D[e]; P.x = u * s - v * lat; P.z = v * s + u * lat; } } };
}
const list = (o) => ({ names: ['NORTH ST'], stops: [], signals: [[0, 0, 1]], heads: [], ...o });
const drivers = (posts) => posts.flatMap((o) => o.lights.filter((l) => !l.walk).map((l) => ({ o, l })));

test('a signal no photo shows gets a light on a post for every way in', () => {
  const w = crossing(), posts = createSigns(w, list()).near(0, 0, 60), all = drivers(posts);
  assert.equal(all.length, 4); assert.equal(w.signs.stats.guessed, 4);
  for (const { o, l } of all) { assert.ok(!l.over); assert.ok(Math.abs(o.x) >= 6 && Math.abs(o.z) >= 6, 'off the street'); assert.ok(o.x * l.tx + o.z * l.tz > 0, 'across the junction'); }
});
test('a light that photos show stands where they show it; one high over the street hangs on an arm', () => {
  // both seen by those who travel north, so they face south (180); the third is for walkers
  const w = crossing(), posts = createSigns(w, list({ heads: [[80, -90, 180, 0, 50], [20, -90, 180, 2, 40], [-80, -80, 180, 1, 30]] })).near(0, 0, 60), north = drivers(posts).filter(({ l }) => l.tz < -0.9);
  assert.equal(north.length, 2); const low = north.find(({ l }) => !l.over), high = north.find(({ l }) => l.over);
  assert.ok(Math.hypot(low.o.x - 8, low.o.z + 9) < 0.1); assert.deepEqual(high.l.over, [2, -9, 5]); assert.ok(high.o.x >= 6, 'the arm reaches from the drivers\' right');
  assert.equal(w.signs.stats.guessed, 3); assert.equal(posts.flatMap((o) => o.lights).filter((l) => l.walk).length, 1);
  for (const o of posts) assert.deepEqual(faults(signObject(o), () => 5.1), []);
});
test('a sign hangs on a pole of the wires that stands there, once the poles have come', () => {
  const w = crossing(), s = createSigns(w, list({ stops: [[0, 0, 0, 0]], signals: [] })), [before] = s.near(0, 0, 60); assert.ok(!before.pole);
  w.overhead = { near: () => ({ poles: [[before.x + 0.8, 4, before.z, 15, 0, 0, []]] }) }; s.again(); const [o] = s.near(0, 0, 60);
  assert.ok(o.pole && Math.abs(o.x - before.x - 0.8) < 1e-9); assert.ok(signObject(o).parts[0].there);
});
test('no arm through a house or too low over a higher street, no two posts on one spot', () => {
  const high = [[20, -90, 180, 2, 40]], w = crossing(); w.collide = (x, z) => ({ hits: x > 5 && z < -6 || x < -5 && z < -6 ? 1 : 0 });
  assert.equal(drivers(createSigns(w, list({ heads: high })).near(0, 0, 60)).filter(({ l }) => l.over).length, 0, 'houses on both corners');
  const up = crossing(), flat = up.surface; up.surface = (x, z, a, b, o) => Object.assign(flat(x, z, a, b, o), { y: Math.abs(x) < 6 ? 6 : 5 }); const { o } = drivers(createSigns(up, list({ heads: high })).near(0, 0, 60)).find(({ l }) => l.over);
  assert.ok(signObject(o).heads.find((h) => h.l.over).y - 6 > 3.9, 'measured from the street under it');
  const posts = createSigns(crossing(), list({ stops: [[0, 0, 0, 0]], heads: [[80, 123, 180, 0, 50], [80, -90, 180, 0, 40], [99, -100, 270, 0, 30]] })).near(0, 0, 60);
  for (const p of posts) for (const q of posts) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) >= (p.kind === q.kind ? 2.5 : 1.5));
});
test('an arm starts on the drivers\' right, also where the left is nearer', () => {
  const { o } = drivers(createSigns(crossing(), list({ heads: [[-40, -90, 180, 2, 40]] })).near(0, 0, 60)).find(({ l }) => l.over); assert.ok(o.x >= 6);
});
test('a sign from the open map is told its way in degrees; where no traffic knows lights they all flash', () => {
  const w = crossing(); w.graph.nodeArm = new Array(8).fill(0); const posts = createSigns(w, { names: [''], stops: [[0, 60, 1, 0, 350]], signals: [], heads: [] }).near(0, 0, 60);
  assert.equal(posts.length, 1); assert.ok(posts[0].tz < -0.9, 'for those who travel north, whatever its quarter says');
  for (const { l } of drivers(createSigns(crossing(), list()).near(0, 0, 60))) assert.ok(l.rest === 1 || l.rest === 2);
  assert.equal(w.signs.light, null);
});
