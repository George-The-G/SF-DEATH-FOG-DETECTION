/** The skater page: what can be chosen (open/gear.js), how it is kept (open/me.js), and that it reaches the ride, the way he moves and the drawing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TABS, FRESH, BOARDS, allowed, gearOf, wearOf, rideOf, styleOf, cleanLook, setupOf, TOGETHER } from '../../site/v3/game/open/gear.js';
import { createMe } from '../../site/v3/game/open/me.js';
import { createBody, dress } from '../../site/v3/game/skater/player.js';
import { STYLE } from '../../site/v3/game/render/pose.js';
import { strain } from '../../site/v3/game/render/human.js';
import { BTN } from '../../site/v3/game/core/const.js';
import { SETUPS } from '../../site/v3/game/skater/setups.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const store = (first = {}) => { const m = new Map(Object.entries(first)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };
const flat = { surface: (x, z, hx, hz, o) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
const rows = TABS.flatMap((t) => t.rows);

test('every row can be read, and every choice reaches the drawing', () => {
  for (const r of rows) { assert.ok(r.name && ['pick', 'color', 'range'].includes(r.kind), r.key); if (r.kind === 'range') assert.equal(r.ends.length, 2); if (!r.old) assert.equal(allowed(r.key, r.from), r.from, r.key); if (r.list) assert.equal(new Set(r.list.map((q) => q[0])).size, r.list.length, r.key); }
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
  const wear = JSON.stringify(wearOf({ ...FRESH, helmet: 'none' })), wear2 = JSON.stringify(wearOf(FRESH)); // hair shows without a helmet, its colour with one
  for (const r of TABS[0].rows.concat(TABS[1].rows)) if (!r.old && !r.only && r.list) for (const [id] of r.list) if (id !== FRESH[r.key] && id !== 'none') { const g = { ...FRESH, [r.key]: id }; assert.ok(JSON.stringify(wearOf(g)) !== wear2 && JSON.stringify(wearOf({ ...g, helmet: 'none' })) !== (r.key === 'hat' || r.key === 'helmet' ? '' : wear), `${r.key} ${id}`); }
});

test('a damaged or older save becomes a whole skater', () => {
  assert.deepEqual(gearOf(undefined), FRESH); assert.deepEqual(gearOf({ helmet: 'crown', trucks: 'x', strength: 7, arms: -2, skill: NaN }), { ...FRESH, strength: 1, arms: 0 });
  const me = createMe({ storage: store({ 'deathfog.me': JSON.stringify({ v: 1, look: { jacket: 'teal', stance: 'regular', wheels: 0.7 } }) }) }); assert.equal(me.chosen('jacket'), 'teal'); assert.equal(me.chosen('wheels'), 0.7); assert.equal(me.chosen('helmet'), 'half');
});

test('somebody who never opened the page rides and moves as before', () => {
  const r = createMe({}).ride, s = createBody(flat).s; for (const k of ['slick', 'strength', 'trucks', 'rebound', 'ride']) assert.equal(r[k], s[k], k);
  const st = createMe({}).style; for (const k in st) assert.ok(Math.abs(st[k] - STYLE[k]) <= 0.04 * Math.abs(STYLE[k]), `${k} ${st[k]} for ${STYLE[k]}`);
});

test('choices are kept, a board brings its own trucks, and stars still count', () => {
  const s = store(), me = createMe({ storage: s, levels: [], modes: [] }), style = me.style; assert.equal(me.style, style, 'the same object until something changes');
  assert.ok(me.choose('board', 'race')); assert.equal(me.chosen('trucks'), SETUPS.race.trucks); me.choose('trucks', 0.9); me.choose('strength', 1); me.choose('helmet', 'full'); me.choose('stance', 'regular'); me.choose('wheels', 0.8);
  assert.equal(me.choose('jacket', 'gold'), false); assert.equal(me.chosen('jacket'), 'orange'); assert.notEqual(me.style, style);
  const again = createMe({ storage: s }); assert.deepEqual(again.ride, { stance: -1, slick: 0.8, trucks: 0.9, rebound: 0.5, ride: 2, strength: 2, pushTop: rideOf(FRESH).pushTop, skill: 0.55, arms: 0.5, damp: rideOf(FRESH).damp }); assert.equal(again.dressUp({}).kit.helmet, 'full'); assert.equal(again.dressUp({}).kit.board, 'race');
  assert.deepEqual([0, 0.5, 1].map((v) => rideOf({ ...FRESH, strength: v }).strength), [0.5, 1, 2]);
});

const LOOP = [[50, 0, -10, 0], [115, 75, 40, 0], [180, -75, 40, 0], [215, 30, 60, 0], [285, -127, 20, 1], [335, 0, 0, 0], [365, -30, 60, 0], [430, 127, 90, 1], [485, 0, -20, 0], [530, 127, 30, 1], [600, -127, 30, 1], [660, 0, 0, 0]];
/** One round of turns and slides with these choices. see(body, tick) after every tick. */
function ride(g, { stance = 1, v = 13, from = null, at = 0, see = () => {} } = {}) {
  const b = createBody(flat); if (from) b.load(from); else { Object.assign(b.s, rideOf(g), { stance }); b.place(0, 0, 0, v); }
  for (let t = at; t < 660; t++) { const q = LOOP.find((l) => t < l[0]); b.step({ steer: q[1] * stance, thr: q[2], btn: q[3] ? BTN.SLIDE : 0 }, null); see(b, t); } return b;
}

test('board, trucks, bushings and strength change the ride, and a saved ride goes on with them', () => {
  const base = ride(FRESH).s, ends = (b) => [b.x, b.z, b.h]; for (const o of [{ board: 'kick' }, { board: 'race' }, { trucks: 1 }, { rebound: 1 }, { strength: 0 }]) assert.notDeepEqual(ends(ride({ ...FRESH, ...o }).s), ends(base), JSON.stringify(o));
  const g = { ...FRESH, board: 'race', trucks: 0.8, rebound: 0.9, strength: 1 }; let kept = null; const whole = ride(g, { see: (b, t) => { if (t === 299) kept = b.save(); } }), rest = ride(null, { from: kept, at: 300 }); assert.equal(rest.hash(), whole.hash()); assert.equal(rest.s.ride, 2); assert.equal(rest.s.strength, 2);
});

test('no mix of style settings bends him much further than the figure everybody has', () => {
  const worst = (g, stance) => { const p = {}, m = { j: new Float32Array(51) }, st = styleOf(g); let most = 0; ride(g, { stance, see: ({ s }) => { const { ownBody, ownFree, ownDeck, ownStyle } = p; Object.assign(p, s, { ownBody, ownFree, ownDeck, ownStyle }); dress(p, st); p.body(m, p, 1 / 60, p.slide || 0); if (p.free && p.free.off > 0.01) return; assert.ok(m.j.every(Number.isFinite)); for (const v of Object.values(strain(m.j, stance))) most = Math.max(most, v); } }); return most; };
  const wild = [{ arms: 1, wind: 0, height: 0, front: 0, back: 0, kick: 1, skill: 1 }, { arms: 1, wind: 1, height: 1, front: 1, back: 1, kick: 0, width: 0, skill: 0 }, { arms: 0, wind: 1, height: 0, front: 1, back: 0, width: 0, skill: 0, board: 'race' }], today = worst(FRESH, 1);
  wild.forEach((o, i) => { const w = worst({ ...FRESH, ...o }, i % 2 ? -1 : 1); assert.ok(w < Math.max(today, 20) + 8, `${JSON.stringify(o)}: ${w} degrees, today ${today}`); });
});

test('a change of style is taken up from where he is, not from the start', () => {
  const p = {}, m = { j: new Float32Array(51) }; let was = null, jump = 0; const a = styleOf(FRESH), b = styleOf({ ...FRESH, arms: 1, height: 0, front: 1 });
  ride(FRESH, { see: ({ s }, t) => { if (t > 45) return; const { ownBody, ownFree, ownDeck, ownStyle } = p; Object.assign(p, s, { ownBody, ownFree, ownDeck, ownStyle }); dress(p, t < 40 ? a : b); p.body(m, p, 1 / 60, 0); if (t === 40) jump = Math.max(...m.j.map((v, i) => Math.abs(v - was[i]))); was = Float32Array.from(m.j); } });
  assert.equal(p.ownBody.style.front, 60); assert.ok(jump < 0.05, `${jump} m`); dress(p, null); assert.equal(p.ownBody.style.front, STYLE.front);
});

test('everything there is to wear can be drawn, and others cost nothing more', { skip: THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)' }, async () => {
  const { createEntities } = await import('../../site/v3/game/render/entities.js'), scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt: () => 0, morePoses: true });
  const group = () => ents.group.children.filter((m) => m.isInstancedMesh), draw = (o) => { ents.begin(); ents.skater({ id: 1, x: 0, y: 0, z: 0, h: 0, vx: 5, vz: 0, speed: 5, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, ...o }); ents.end(1 / 60); return group().reduce((n, m) => n + (m.count || 0), 0); };
  const before = group().length, plain = draw({}); assert.equal(group().length, before, 'nothing is made for a skater without a kit');
  for (const r of rows) if (r.list && !r.old) for (const [id] of r.list) { assert.ok(draw(wearOf({ ...FRESH, [r.key]: id })) > plain - 6, `${r.key} ${id}`); for (const m of group()) assert.ok(m.instanceMatrix.array.slice(0, m.count * 16).every(Number.isFinite), `${r.key} ${id}`); }
  for (const [id] of BOARDS) draw(wearOf({ ...FRESH, board: id, top: 'tee', legs: 'shorts', pads: 'red', helmet: 'none' })); assert.equal(draw({}), plain);
  const crowd = (n) => { ents.begin(); for (let i = 0; i < n; i++) ents.skater({ id: 100 + i, x: i, y: 0, z: 0, h: 0, vx: 5, vz: 0, speed: 5, air: 0, lean: 0, pitch: 0, state: 0, trick: 0, ...wearOf({ ...FRESH, top: 'tee', legs: 'shorts', pads: 'red', helmet: 'none', glasses: 'shades' }) }); ents.end(1 / 60); return group().reduce((k, m) => k + m.count, 0) - n; }, one = crowd(1); // less a shadow each
  assert.equal(crowd(12), 12 * one, 'a dozen players are drawn whole'); assert.ok(crowd(20) < 20 * one && crowd(20) > 12 * one, 'more than that in plain shapes'); ents.dispose();
});

test('the picture has a figure of its own, also in the city, which lends the game the one in the street', () => { const code = readFileSync(new URL('../../site/v3/game/open/studio.js', import.meta.url), 'utf8'); assert.ok(!/F\.createEntities/.test(code.replace(/\/\/.*$/gm, ''))); });

test('the top push speed starts at 20 mph, goes from 10 to 30, and the others online are not told', () => {
  assert.deepEqual([0, 0.5, 1].map((push) => Math.round(rideOf({ ...FRESH, push }).pushTop / 0.44704)), [10, 20, 30]); assert.ok(rows.find((r) => r.key === 'push').only === 'sim2'); assert.ok(!('push' in cleanLook({ push: 1 })));
});

test('the realistic board: on the page only with that skater, kept, and nobody else is told', () => {
  const own = TABS.flatMap((t) => t.rows).filter((r) => r.key === 'setup'); assert.equal(own.length, 1); assert.ok(own.every((r) => r.only === 'sim2'));
  assert.deepEqual(setupOf(gearOf(null)), { preset: 'ryan_zm1' }); assert.deepEqual(setupOf(gearOf({ setup: 'own', swipes: 'body' })), { preset: null });
  for (const [id] of own[0].list) if (id !== 'own') assert.ok(PRESETS[id], id); assert.deepEqual(cleanLook({ setup: 'cruiser' }), {});
});

test('trying a realistic board leaves his own as it was: only the drawing shows the one he tries', () => {
  const s = store(), me = createMe({ storage: s, real: true }); me.choose('board', 'kick'); me.choose('trucks', 0.9); const ride = me.ride.ride;
  me.choose('setup', 'cruiser'); assert.equal(me.dressUp({}).kit.board, 'plain'); assert.equal(me.chosen('board'), 'kick'); assert.equal(me.ride.ride, ride);
  me.choose('setup', 'own'); assert.equal(me.dressUp({}).kit.board, 'kick'); assert.equal(me.chosen('trucks'), 0.9);
  me.choose('setup', 'cruiser'); assert.equal(createMe({ storage: s }).dressUp({}).kit.board, 'kick', 'the page without that skater');
});

test('online every number of the ride is the same for all: none is left from before', () => { assert.deepEqual(Object.keys(rideOf(FRESH)).filter((k) => !(k in TOGETHER)), []); });

test('grip tape: black unless chosen, and a chosen colour is drawn and seen by others', () => {
  assert.equal(wearOf(gearOf(null)).kit.grip, 0x20242c); // what every board had before
  assert.notEqual(wearOf(gearOf({ gripColor: 'red' })).kit.grip, 0x20242c);
  assert.deepEqual(cleanLook({ gripColor: 'red' }), { gripColor: 'red' }); assert.deepEqual(cleanLook({ gripColor: 'black' }), {}); assert.deepEqual(cleanLook({ gripColor: 'plaid' }), {});
});
