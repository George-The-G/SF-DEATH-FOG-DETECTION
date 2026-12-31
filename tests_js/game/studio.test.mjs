/** The picture on the skater page (open/studio.js): the moves that show a setting really show it, nobody falls in them, and the board alone (render/board.js) is as it was measured. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVES, SHOWS, boardShown, createPassed } from '../../site/v3/game/open/studio.js';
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
  const b = createBody(flat), other = createPassed(), r = { ...rideOf(g), stance }, st = styleOf(g), p = {}, m = { j: new Float32Array(51) }, out = []; b.setPreset('ryan_zm1', null); Object.assign(b.s, r); b.place(0, 0, 0, MOVES[list[0]].v);
  for (const id of list) for (const [n, steer, thr, btn] of MOVES[id].steps) for (let t = 0; t < n; t++) {
    const s = b.s, v = MOVES[id].v; Object.assign(s, r); if (!MOVES[id].free && s.speed > 0.3 && !(btn & BTN.SLIDE)) { const k = 1 + Math.max(-0.02, Math.min(0.03, (v - s.speed) * 0.02)); s.vx *= k; s.vz *= k; }
    if (MOVES[id].near) other.step(s);
    b.step({ steer: steer * stance, thr, btn }, { tick: out.length, wetMinute: 0, cars: MOVES[id].near ? other.cars : null }); assert.ok(!s.afoot && s.state !== STATE.BAIL, `${id} ${JSON.stringify(g)}: he fell`);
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
    b.lean(phi); b.group.updateMatrixWorld(true); const turns = b.group.children.filter((o) => o.name === 'truck'); assert.equal(turns.length, 2); assert.ok(Math.abs(heightOf(build.front) + 4 * EIGHTH - hw.front.rideHeight * 1000) < 0.02, 'half an inch of riser');
    for (const o of turns) { const front = o.position.x > 0, axle = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld), want = Math.sin(phi) * Math.tan((build[front ? 'front' : 'rear'].angle * Math.PI) / 180); assert.ok(Math.abs(axle.y) < 1e-6); assert.ok(Math.abs(axle.x / axle.z - (front ? -want : want)) < 1e-6); }
    b.group.traverse((o) => { if (o.isMesh) assert.ok(o.geometry.attributes.position.array.every(Number.isFinite)); });
    // a line drawn along a measure is as long as the measure
    b.lean(0); const long = (key, end, side) => { const l = b.measure(key, end, side).lines[0]; return l[0].distanceTo(l[1]) * 1000; }, t = build.front, is = (v, w, say) => assert.ok(Math.abs(v - w) < 0.05, `${shape} ${say}: ${v} against ${w}`);
    is(long('height', 'front'), heightOf(t), 'height'); is(long('rake', 'front'), Math.abs(t.rake), 'rake'); is(long('offset', 'front'), Math.abs(t.offset), 'offset'); is(long('kpb', 'front'), t.kpb, 'kpb'); is(long('hanger', 'front'), t.hanger, 'hanger'); is(long('riser', 'front'), 4 * EIGHTH, 'riser');
    is(long('dia', 'front', 'rs'), t.rs.dia, 'bushing'); is(long('wheel', 'rear'), build.wheels.dia, 'wheel'); is(long('patch', 'rear'), build.wheels.patch, 'patch'); is(long('length'), build.length * 25.4, 'length'); is(long('width'), build.width * 25.4, 'width'); is(long('wb'), build.wb * 25.4, 'wheelbase'); is(long('axles'), hw.wheelbaseAxle * 1000, 'axle to axle');
    // a tap finds the part, a wheel of glass lets it through
    b.group.updateMatrixWorld(true); const wheel = new THREE.Raycaster(new THREE.Vector3(hw.lf, b.measure('height', 'front').lines[0][1].y - 0.02, 1), new THREE.Vector3(0, 0, -1), 0, 1); assert.deepEqual(b.hit(wheel), { part: 'wheels', end: 'front' }); b.ghost('front', 1, 1); assert.notEqual(b.hit(wheel)?.part, 'wheels'); b.ghost('front', 1, 0);
  } b.dispose(); assert.equal(b.group.children.length, 0);
});

test('leaving the Skater tab in the middle of a setting and coming back begins again', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createStudio } = await import('../../site/v3/game/open/studio.js'), renderer = { getSize: (v) => v.set(390, 760), getRenderTarget: () => null, setRenderTarget() {}, render() {} }, free = { x: 0, y: 0, w: 390, h: 360 };
  const studio = createStudio({ THREE, renderer, me: createMe({ real: true }), F: { createPlayerBody: createBody, dress, sim2: true } }), first = MOVES[SHOWS.height.moves[0]].say; studio.show('skater'); studio.demo('height');
  let n = 0; while (studio.doing === first || !studio.doing) { studio.frame(1 / 60, free); assert.ok(++n < 600, 'his second move comes'); }
  for (const tab of ['look', 'board']) { studio.show(tab); studio.frame(1 / 60, free); studio.show('skater'); for (let i = 0; i < 60; i++) studio.frame(1 / 60, free); assert.ok(studio.body); studio.demo('height'); for (let i = 0; i < 200; i++) studio.frame(1 / 60, free); }
  studio.dispose();
});

test('a longer deck has a longer nose and tail, and its trucks and the flat wood between them stay', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createBoard } = await import('../../site/v3/game/render/board.js'), { setDeck, beyond, flatTo } = await import('../../site/v3/game/skater/workshop.js'), b = createBoard(THREE), paint = { deck: 1, wheels: 2, trucks: 3 };
  for (const shape of ['none', 'single', 'double']) {
    const one = (length) => { const q = freshBuild(shape); setDeck(q, 'length', length); b.set(q, paint); const p = b.group.children.find((o) => o.isMesh && o.userData.part === 'deck').geometry.attributes.position, xs = Array.from({ length: p.count }, (_, i) => p.getX(i)), nose = Math.max(...xs), tail = Math.min(...xs); assert.ok(Math.abs(nose - tail - q.length * 0.0254) < 1e-6);
      const past = beyond(q); return { nose, tail, axles: [b.end('front'), b.end('rear')], flat: [flatTo(past.nose), flatTo(past.tail)] }; }, a = one(37), c = one(42);
    assert.deepEqual(a.axles, c.axles, shape); assert.deepEqual(a.flat, c.flat, `${shape}: the kick begins at the same place`); assert.ok(c.nose > a.nose + 0.05 && c.tail < a.tail - 0.05, shape);
  } b.dispose();
});

test('however the wood runs, its underside is level where a truck is bolted on, and no hole goes through it', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createBoard } = await import('../../site/v3/game/render/board.js'), b = createBoard(THREE), paint = { deck: 1, wheels: 2, trucks: 3 };
  for (const shape of ['none', 'single', 'double']) for (const more of [{}, { flush: 5 }, { rocker: 18, rockF: 20, rockR: 12, rockAt: 2, flush: 4 }, { rocker: -12, rockF: 24, rockR: 24 }]) {
    const q = { ...freshBuild(shape), ...more }; b.set(q, paint); const p = b.group.children.find((o) => o.isMesh && o.userData.part === 'deck').geometry.attributes.position, inner = (q.wb * 25.4) / 2; let n = 0;
    for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i) * 1000), z = Math.abs(p.getZ(i) * 1000), y = p.getY(i) * 1000; if (z < 27 && x > inner - 13 && x < inner + 66) { n++; assert.ok(Math.abs(y - (q.flush - 5.5)) < 1e-3 || y > q.flush - 5.5 + 0.3, `${shape} ${JSON.stringify(more)}: ${y} at ${x}`); } }
    assert.ok(n > 50);
  } b.dispose();
});

test('on the Ride page the leaning board rolls round its circle with every wheel on the road and nothing under it', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createStudio } = await import('../../site/v3/game/open/studio.js'), renderer = { getSize: (v) => v.set(390, 760), getRenderTarget: () => null, setRenderTarget() {}, render() {} }, free = { x: 0, y: 0, w: 390, h: 360 }, me = createMe({ real: true });
  me.garage.begin('double'); const build = me.garage.riding, studio = createStudio({ THREE, renderer, me, F: { createPlayerBody: createBody, dress, sim2: true } }), v = new THREE.Vector3(); studio.show('board'); studio.bench = { part: 'ride', end: 'front', side: null, key: 'lean', say: '1.20 m', lean: 20, was: build, turns: [1.2, 1.01] };
  for (let k = 0; k < 420; k++) {
    studio.frame(1 / 60, free); if (k < 60 || k % 30) continue; const g = studio.board.group; g.updateMatrixWorld(true); let least = Infinity; const low = [];
    g.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; let m = Infinity; for (let i = 0; i < p.count; i++) m = Math.min(m, v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y); if (o.userData.part === 'wheels') low.push(m); least = Math.min(least, m); });
    assert.ok(least > -0.004, `frame ${k}: ${least} m`); assert.equal(low.filter((y) => y < 0.004).length, 4, `frame ${k}: four wheels on the road, ${low}`);
  } studio.dispose();
});

test('where a new board is chosen, a tap on each of the three gives its shape, a tap beside them nothing', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createStudio } = await import('../../site/v3/game/open/studio.js'), renderer = { getSize: (v) => v.set(390, 760), getRenderTarget: () => null, setRenderTarget() {}, render() {} }, free = { x: 0, y: 0, w: 390, h: 360 };
  const studio = createStudio({ THREE, renderer, me: createMe({ real: true }), F: { createPlayerBody: createBody, dress, sim2: true } }); studio.show('board'); studio.bench = { shapes: true }; for (let i = 0; i < 90; i++) studio.frame(1 / 60, free); studio.scene.updateMatrixWorld(true);
  const got = []; for (let y = 0; y < 360; y += 6) { const s = studio.pick(195, y)?.shape; if (s && got.at(-1) !== s) got.push(s); } assert.deepEqual(got.sort(), ['double', 'none', 'single']); assert.equal(studio.pick(195, 740), null); studio.dispose();
});
