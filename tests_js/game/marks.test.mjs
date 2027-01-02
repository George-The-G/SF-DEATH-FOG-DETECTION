/** The lines wheels leave on the road: as they were at any moment, in a rewind, a spot and a saved ride. Needs three.js from THREE_PATH or node_modules. */
import test from 'node:test';
import assert from 'node:assert/strict';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)';
const { createMarks, createFilmRoad, triesOf } = await import('../../site/v3/game/render/marks.js');
const { createEntities } = await import('../../site/v3/game/render/entities.js');
const { createFilm } = await import('../../site/v3/game/core/clip.js');
const { createRideReel, openRide } = await import('../../site/v3/game/core/reel.js');
const { STATE } = await import('../../site/v3/game/core/const.js');

const make = (most) => createMarks({ THREE, material: new THREE.MeshBasicMaterial(), most });
const line = (m, at, own = true) => { m.at = at; m.quad(at, 0, 0, at + 1, 0, 0, 0.1, 0xffffff, 0.5, own ? 1 : 0); };
/* where the lines that can be seen begin, as the graphics card gets them */
const seen = (m) => { const g = m.mesh.geometry, p = g.attributes.position.array, c = g.attributes.color.array, out = []; m.flush(); for (let i = 0; i < g.drawRange.count / 6; i++) if (c[i * 24 + 3] > 0) out.push(Math.round(p[i * 18])); return out.sort((a, b) => a - b); };
const upTo = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

test('the road is shown as it was at a moment, and all of it comes back', { skip }, () => {
  const m = make(20); for (let i = 1; i <= 10; i++) line(m, i);
  m.show(4); assert.deepEqual(seen(m), upTo(1, 4)); m.show(7); assert.deepEqual(seen(m), upTo(1, 7)); m.all(); assert.deepEqual(seen(m), upTo(1, 10));
  m.show(4); m.cut(4); assert.deepEqual(seen(m), upTo(1, 4)); m.all(); assert.deepEqual(seen(m), upTo(1, 4), 'gone for good'); line(m, 5); assert.deepEqual(seen(m), upTo(1, 5));
});

test('going back a hundred times takes no more room, also when the ring is full', { skip }, () => {
  const m = make(20); for (let i = 1; i <= 33; i++) line(m, i); assert.deepEqual(seen(m), upTo(14, 33)); assert.equal(m.since, 14);
  for (let k = 0; k < 100; k++) { m.cut(28); assert.deepEqual(seen(m), upTo(14, 28)); for (let i = 29; i <= 33; i++) line(m, i); } assert.deepEqual(seen(m), upTo(14, 33)); assert.equal(m.mesh.geometry.attributes.position.array.length, 20 * 18);
});

test('online only your own lines go back, and a spot brings yours back', { skip }, () => {
  const m = make(40); for (let i = 1; i <= 10; i++) line(m, i, i % 2 === 0); const kept = m.save(6);
  m.show(4, true); assert.deepEqual(seen(m), [1, 2, 3, 4, 5, 7, 9]); m.cut(4, true); assert.deepEqual(seen(m), [1, 2, 3, 4, 5, 7, 9]); line(m, 20, false); line(m, 22, true);
  m.load(kept, true); assert.deepEqual(seen(m), [1, 2, 3, 4, 5, 6, 7, 9, 20]); m.load(kept); assert.deepEqual(seen(m), upTo(1, 6));
});

test('only what changed is sent to the graphics card', { skip }, () => {
  const m = make(100); for (let i = 1; i <= 50; i++) line(m, i); m.flush(); m.show(45); m.flush(); const c = m.mesh.geometry.attributes.color, r = c.updateRanges[0]; assert.deepEqual([r.start, r.count], [45 * 24, 5 * 24]);
});

/* a ride that slides all along z = 0, with n rows; turn: after the first n he goes back by `turn` and rides n more at z = 5 */
function ridden(n, turn = 0) {
  const s = { x: 0, y: 0, z: 0, h: 0, speed: 12, slide: 1.2, state: STATE.SLIDE, air: 0 }, none = { near: (x, z, r, ids) => { ids.length = 0; }, view() {} }, g = { tick: 0, mode: { body: { s }, actors: [] }, parts: { npc: none, traffic: none, net: { peers: (t, o) => { o.length = 0; } } } }, reel = createRideReel(), go = (k) => { for (; k > 0; k--) { g.tick++; s.x += 0.2; reel.tick(g, true); } };
  go(n); if (turn) { s.x -= turn * 0.2; reel.undo(turn); s.z = 1; go(n); } return reel.take({ ground: 'here' });
}
const ents = () => createEntities({ THREE, scene: new THREE.Scene(), groundAt: () => 0, maxSkaters: 4, maxFar: 2, maxVehicles: 1 });
const ride = (e, from, to, o = {}) => { for (let k = from; k <= to; k++) { e.marks.at = k; e.begin(); e.skater({ x: k * 0.2, y: 0, z: 0, h: 0, speed: 12, slide: 1.2, state: STATE.SLIDE, air: 0, ...o }); e.end(1 / 60); } };

test('a saved ride draws its own lines, the same each time, and gives the road back', { skip }, () => {
  const e = ents(), m = e.marks; ride(e, 0, 400); const before = seen(m); assert.ok(before.length > 700 && Math.max(...before) > 78);
  const clip = openRide(ridden(900)), road = createFilmRoad(e); road.play(clip, createFilm(clip)); assert.equal(seen(m).length, 0, 'the road starts bare');
  road.to(100); const early = seen(m); assert.ok(early.length > 150 && Math.max(...early) <= 20.6, `${Math.max(...early)}`); road.to(899); const all = seen(m);
  for (let k = 0; k < 5; k++) { road.to(100); assert.deepEqual(seen(m), early); ride(e, 500, 520); road.to(899); assert.deepEqual(seen(m), all, 'nothing is drawn twice'); }
  road.close(); assert.deepEqual(seen(m), before); assert.equal(m.hold, ''); ride(e, 401, 410); assert.ok(seen(m).length > before.length, 'and he goes on drawing'); e.dispose();
});

test('friends keep their lines however often you return to a spot', { skip }, () => {
  const m = make(100); for (let i = 1; i <= 40; i++) line(m, i); for (let i = 41; i <= 80; i++) line(m, i, false); const kept = m.save(30);
  for (let k = 0; k < 20; k++) { m.load(kept, true); assert.deepEqual(seen(m), [...upTo(1, 30), ...upTo(41, 80)]); for (let i = 31; i <= 40; i++) line(m, i); m.cut(35, true); assert.deepEqual(seen(m), [...upTo(1, 35), ...upTo(41, 80)]); }
});

test('a friend who goes back in time takes his own undone lines along, and nobody else’s', { skip }, () => {
  const m = make(40); for (let i = 1; i <= 20; i++) { m.at = 7; m.quad(i, 0, 0, i + 1, 0, 0, 0.1, 0xffffff, 0.5, i % 2 ? 3000001 : 3000002, 1000 + i); } line(m, 30);
  m.undone(3000001, 1010, 1017); assert.deepEqual(seen(m), [...upTo(1, 10), 12, 14, 16, 18, 19, 20, 30]); m.undone(3000009, 0, 1e9); assert.equal(seen(m).length, 17);
});

/* which rows of the recording the lines on the road belong to, by where they are: x = 0.2 m a row, each try on a z of its own */
const places = (m) => { m.flush(); const g = m.mesh.geometry, p = g.attributes.position.array, c = g.attributes.color.array, out = []; for (let i = 0; i < g.drawRange.count / 6; i++) if (c[i * 24 + 3] > 0) out.push([p[i * 18], Math.round(p[i * 18 + 2])]); return out; };
test('with every try shown, the lines of an undone one go as time runs back, to the last piece', { skip }, () => {
  for (const turn of [120, 300, 600, 850]) {
    const clip = openRide(ridden(900, turn), true), e = ents(), road = createFilmRoad(e), at = (k) => { road.to(k); return places(e.marks); }; road.play(clip, createFilm(clip));
    const n = clip.fast.indexOf(1), end = clip.fast.lastIndexOf(1), full = at(n - 1).length, half = at((n + end) >> 1).length, back = at(end + 1); assert.ok(full > half && half >= back.length && back.length > 0, `${full} ${half} ${back.length}`);
    for (const list of [back, at(clip.n - 1)]) assert.equal(list.filter(([x, z]) => z === 0 && x > (900 - turn) * 0.2 + 0.7).length, 0, `${turn}: nothing of the undone stretch`); assert.ok(at(clip.n - 1).some(([, z]) => z === 1)); assert.equal(at(n - 1).length, full, 'and back again');
  }
});

test('back to a spot past which he had gone back: the way up to the spot has its lines again', { skip }, () => {
  assert.deepEqual(triesOf([[900, 300], [1000, 600]]), [[[0, Infinity]], [[0, 300], [900, Infinity]], [[0, 600], [1000, Infinity]]]);
  assert.deepEqual(triesOf([[100, 60], [150, 120], [200, 90]]).at(-1), [[0, 90], [200, Infinity]]);
});

test('while time stands still nobody who is moved about draws lines, online the others do', { skip }, () => {
  const e = ents(); ride(e, 0, 50); const n = seen(e.marks).length; e.marks.hold = 'own'; ride(e, 51, 80); assert.equal(seen(e.marks).length, n);
  for (let k = 0; k < 30; k++) { e.begin(); e.skater({ x: 0, y: 0, z: 0, h: 0, speed: 0 }); e.skater({ id: 7, x: k * 0.2, y: 0, z: 3, h: 0, speed: 12, slide: 1.2, state: STATE.SLIDE, air: 0 }); e.end(1 / 60); } assert.ok(seen(e.marks).length > n);
  const m = seen(e.marks).length; e.marks.hold = 'all'; ride(e, 81, 99, { id: 7 }); assert.equal(seen(e.marks).length, m);
});

test('the copies of yourself keep no ring, and everything is let go of', { skip }, () => {
  const scene = new THREE.Scene(), ghost = createEntities({ THREE, scene, cloth: new THREE.MeshBasicMaterial(), maxSkaters: 2, maxFar: 1, maxVehicles: 1 }); assert.equal(ghost.marks, null); ride({ ...ghost, marks: {} }, 0, 5); ghost.clear(); ghost.dispose();
  const e = createEntities({ THREE, scene, maxSkaters: 2, maxFar: 1, maxVehicles: 1 }); let gone = 0; e.marks.mesh.geometry.addEventListener('dispose', () => gone++); e.marks.mesh.material.addEventListener('dispose', () => gone++); e.dispose(); assert.equal(gone, 2); assert.equal(scene.children.length, 0);
});
