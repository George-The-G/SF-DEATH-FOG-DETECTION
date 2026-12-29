/** How tall somebody is (render/tall.js, the Height slider): the skeleton grows, the board, the road and the ride do not. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES } from '../../site/v3/game/open/studio.js';
import { FRESH, rideOf, styleOf, wearOf, wornOf, cleanLook, TABS } from '../../site/v3/game/open/gear.js';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { grow } from '../../site/v3/game/render/tall.js';
import { J } from '../../site/v3/game/render/rig.js';
import { strain } from '../../site/v3/game/render/human.js';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const flat = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
const SHORT = wearOf({ ...FRESH, height: 0 }).tall, TALL = wearOf({ ...FRESH, height: 1 }).tall, BONES = [['HIPN', 'KNEEN'], ['KNEEN', 'ANKN'], ['HIPT', 'KNEET'], ['KNEET', 'ANKT'], ['SHN', 'ELBN'], ['ELBN', 'HANDN'], ['SHT', 'ELBT'], ['ELBT', 'HANDT'], ['HIPS', 'CHEST'], ['CHEST', 'HEAD']];
const long = (j, a, b) => Math.hypot(j[a * 3] - j[b * 3], j[a * 3 + 1] - j[b * 3 + 1], j[a * 3 + 2] - j[b * 3 + 2]);

/** One round of a move: see(joints, the same grown, the body as drawn) on every tick. */
function ride(id, stance, tall, see) {
  const b = createBody(flat), r = { ...rideOf(FRESH), stance }, st = styleOf(FRESH), p = {}, m = { j: new Float32Array(51) }, out = new Float32Array(51); b.setPreset('ryan_zm1', null); Object.assign(b.s, r); b.place(0, 0, 0, MOVES[id].v); let t = 0;
  for (let lap = 0; lap < (MOVES[id].free ? 5 : 1); lap++) for (const [n, steer, thr, btn] of MOVES[id].steps) for (let i = 0; i < n; i++) {
    Object.assign(b.s, r); b.step({ steer: steer * stance, thr, btn }, { tick: t++, wetMinute: 0, cars: null }); const { ownBody, ownFree, ownDeck, ownStyle, ownBio } = p; Object.assign(p, b.s, { ownBody, ownFree, ownDeck, ownStyle, ownBio }); dress(p, st); p.body(m, p, 1 / 60, p.slide || 0);
    const D = p.deckAt || [0, 0, 0, 0, 0, 0.1, 0]; see(m.j, grow(m.j, tall, D[4], D[5] + 0.015, D[6], !(p.air > 0), out), p);
  }
}

test('the slider is a height in feet and inches, and who never touched it looks as before', () => {
  assert.equal(wearOf(FRESH).tall, 1); assert.ok(SHORT < 0.84 && TALL > 1.1); const row = TABS.flatMap((t) => t.rows).find((r) => r.key === 'height'), say = (height) => row.say({ ...FRESH, height }).split('.')[0]; assert.deepEqual([say(0), say(0.65), say(1)], ['4\'10"', '5\'10"', '6\'6"']);
  let was = 0; for (let v = 0; v <= 100; v++) { const { tall } = wearOf({ ...FRESH, height: v / 100 }); assert.ok(tall > was); was = tall; }
  assert.deepEqual(rideOf({ ...FRESH, height: 0 }), rideOf(FRESH)); assert.deepEqual(styleOf({ ...FRESH, height: 0 }), styleOf(FRESH)); assert.equal(wornOf(cleanLook({ ...FRESH, height: 1 })).tall, TALL, 'the others online see it');
  const j = Float32Array.from({ length: 51 }, (_, i) => i / 7), out = new Float32Array(51); assert.deepEqual(grow(j, 1, 0, 0.115, 0, true, out), j);
});

test('short or tall, his bones all grow alike, he bends as before, and a hand on the road stays on it', () => {
  for (const id of ['carve', 'heel', 'toe', 'link', 'ollie', 'push']) for (const stance of [1, -1]) for (const tall of [SHORT, TALL]) ride(id, stance, tall, (j, o) => {
    const at = `${id} ${stance} ${tall}`; for (const [a, b] of BONES) assert.ok(Math.abs(long(o, J[a], J[b]) / (long(j, J[a], J[b]) * tall) - 1) < 0.07, `${at} ${a} ${b}`); // the forearm to a hand on the road gives a little
    const now = Math.max(0, ...Object.values(strain(j, stance))), then = Math.max(0, ...Object.values(strain(o, stance))); assert.ok(then < now + 3, `${at}: ${then} degrees, was ${now}`);
    for (const h of [J.HANDN, J.HANDT]) if (j[h * 3 + 1] < 0.115) assert.equal(o[h * 3 + 1], j[h * 3 + 1], at);
  });
});

test('the soles are on the deck, and a tall one pushes from the same spot of road', () => {
  for (const tall of [SHORT, TALL]) ride('roll', 1, tall, (j, o) => { for (const a of [J.ANKN, J.ANKT]) assert.ok(Math.abs(o[a * 3 + 1] - 0.115 - (j[a * 3 + 1] - 0.115) * tall) < 1e-6 && Math.abs(o[a * 3]) < 0.33, `${o[a * 3]} ${o[a * 3 + 1]}`); });
  let down = 0; ride('push', 1, TALL, (j, o) => { for (const a of [J.ANKN, J.ANKT]) if (j[a * 3 + 1] < 0.09) { down++; assert.ok(Math.hypot(o[a * 3] - j[a * 3], o[a * 3 + 2] - j[a * 3 + 2]) < 0.002); assert.ok(Math.abs(o[a * 3 + 1] - j[a * 3 + 1] - 0.075 * (TALL - 1)) < 0.004); } }); assert.ok(down > 20);
});

test('the board that is drawn is the same size under everybody, riding, carried and in a fall', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createEntities } = await import('../../site/v3/game/render/entities.js'), size = new THREE.Vector3(), M = new THREE.Matrix4();
  const drawn = (tall, more) => { // the lengths of everything drawn, over a second
    const ents = createEntities({ THREE, scene: new THREE.Scene(), groundAt: () => 0, morePoses: true }), out = []; for (let t = 0; t < 60; t++) { ents.begin(); ents.skater({ id: 1, x: t * 0.02, y: 0, z: 0, h: 0, vx: 1.2, vz: 0, speed: 1.2, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, tall, ...more(t) }); ents.end(1 / 60); }
    for (const m of ents.group.children) if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); assert.ok(M.elements.every(Number.isFinite)); size.setFromMatrixScale(M); out.push(size.toArray()); } ents.dispose(); return out;
  }, deck = [0.66, 0.03, 0.23];
for (const more of [() => ({}), () => ({ move: 'walk' }), (t) => (t < 20 ? {} : { state: 4, downT: t - 20 })]) for (const tall of [SHORT, 1, TALL]) assert.ok(drawn(tall, more).some((q) => q.every((v, i) => Math.abs(v - deck[i] * 1.0625) < 1e-3)), `${tall}`);
});
