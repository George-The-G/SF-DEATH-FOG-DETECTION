/** The picture on the skater page (open/studio.js): the moves that show a setting really show it, nobody falls in them, and the board alone (render/board.js) is as it was measured. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, SHOWS, boardShown } from '../../site/v3/game/open/studio.js';
import { TABS, FRESH, rideOf, styleOf, wearOf } from '../../site/v3/game/open/gear.js';
import { grow } from '../../site/v3/game/render/tall.js';
import { createMe } from '../../site/v3/game/open/me.js';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { freshBuild, facts, heightOf, EIGHTH } from '../../site/v3/game/skater/workshop.js';
import { BTN, STATE } from '../../site/v3/game/core/const.js';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const flat = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };

/** His joints on every tick of one round of these moves, as studio.js rides them. */
function ride(list, g, stance = 1) {
  const b = createBody(flat), r = { ...rideOf(g), stance }, st = styleOf(g), p = {}, m = { j: new Float32Array(51) }, out = []; b.setPreset('ryan_zm1', null); Object.assign(b.s, r); b.place(0, 0, 0, MOVES[list[0]].v);
  for (const id of list) for (const [n, steer, thr, btn] of MOVES[id].steps) for (let t = 0; t < n; t++) {
    const s = b.s, v = MOVES[id].v; Object.assign(s, r); if (!MOVES[id].free && s.speed > 0.3 && !(btn & BTN.SLIDE)) { const k = 1 + Math.max(-0.02, Math.min(0.03, (v - s.speed) * 0.02)); s.vx *= k; s.vz *= k; }
    b.step({ steer: steer * stance, thr, btn }, { tick: out.length, wetMinute: 0, cars: null }); assert.ok(!s.afoot && s.state !== STATE.BAIL, `${id} ${JSON.stringify(g)}: he fell`);
    const { ownBody, ownFree, ownDeck, ownStyle, ownBio } = p; Object.assign(p, s, { ownBody, ownFree, ownDeck, ownStyle, ownBio }); dress(p, st); p.body(m, p, 1 / 60, p.slide || 0); out.push(Float32Array.from([...grow(m.j, wearOf(g).tall, 0, 0.115, 0, false, new Float32Array(51)), s.speed]));
  } return out;
}

test('every setting of the Skater tab has its moves, and nobody falls in them at either end or in either stance', () => {
  const keys = TABS.find((t) => t.id === 'skater').rows.map((r) => r.key); assert.deepEqual(Object.keys(SHOWS).sort(), [...keys].sort());
  for (const k of keys) { for (const id of SHOWS[k].moves) assert.ok(MOVES[id]?.say, id); for (const stance of [1, -1]) if (k in FRESH) for (const v of [0, 1]) ride(SHOWS[k].moves, { ...FRESH, [k]: v }, stance); }
});

test('the two ends of a slider can be told apart in its moves', () => {
  for (const k in SHOWS) if (k in FRESH) {
    const list = k === 'push' ? Array(10).fill('push') : SHOWS[k].moves, a = ride(list, { ...FRESH, [k]: 0 }), b = ride(list, { ...FRESH, [k]: 1 }); if (k === 'push') { assert.ok(b.at(-1)[51] - a.at(-1)[51] > 3, 'faster in the end'); continue; }
    let most = 0; a.forEach((q, t) => { for (let i = 0; i < 51; i += 3) most = Math.max(most, Math.hypot(q[i] - b[t][i], q[i + 1] - b[t][i + 1], q[i + 2] - b[t][i + 2])); }); assert.ok(most > 0.05, `${k}: ${most} m`);
  }
});

test('the board that is shown is the one that is ridden', () => {
  const me = createMe({ real: true }); assert.equal(boardShown(me, true).shape, 'none'); me.choose('setup', 'cruiser'); assert.equal(boardShown(me, true).shape, 'double');
  me.garage.begin('single'); assert.equal(boardShown(me, true), me.garage.riding); assert.equal(boardShown(me, false).shape, 'double', 'the older skater rides the sliders');
});

test('hovering, the axles are where they were measured, and leaning keeps the wheels level and steers them', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createBoard } = await import('../../site/v3/game/render/board.js'), b = createBoard(THREE), paint = { deck: 1, wheels: 2, trucks: 3 }, phi = 0.17;
  for (const shape of ['none', 'single', 'double']) {
    const build = freshBuild(shape); build.front.riser = 4; const { hw } = facts(build); assert.ok(b.set(build, paint)); assert.ok(!b.set(build, paint), 'not made again for nothing'); assert.ok(Math.abs(b.end('front') - hw.lf) < 1e-9 && Math.abs(b.end('rear') + hw.lr) < 1e-9);
    b.lean(phi); b.group.updateMatrixWorld(true); const turns = b.group.children.filter((o) => !o.isMesh); assert.equal(turns.length, 2); assert.ok(Math.abs(heightOf(build.front) + 4 * EIGHTH - hw.front.rideHeight * 1000) < 0.02, 'half an inch of riser');
    for (const o of turns) { const front = o.position.x > 0, axle = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld), want = Math.sin(phi) * Math.tan((build[front ? 'front' : 'rear'].angle * Math.PI) / 180); assert.ok(Math.abs(axle.y) < 1e-6); assert.ok(Math.abs(axle.x / axle.z - (front ? -want : want)) < 1e-6); }
    b.group.traverse((o) => { if (o.isMesh) assert.ok(o.geometry.attributes.position.array.every(Number.isFinite)); });
  } b.dispose(); assert.equal(b.group.children.length, 0);
});
