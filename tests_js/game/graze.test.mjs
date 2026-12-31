/** A near miss he plays with: the hand nearer to what he passes glides along it and never touches it (skater/graze.js, graze() in render/pose.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FALL_AT } from '../../site/v3/game/skater/player.js';
import { createBody, dress, MORE, blend } from '../../site/v3/game/skater/player2.js';
import { createGraze, GRAZE } from '../../site/v3/game/skater/graze.js';
import { createSolids } from '../../site/v3/game/world/solids.js';
import { styleOf, gearOf } from '../../site/v3/game/open/gear.js';
import { BTN, STATE } from '../../site/v3/game/core/const.js';
import { J, BONE } from '../../site/v3/game/render/rig.js';
import { strain } from '../../site/v3/game/render/human.js';
import { SKATER_SCALE, ENTITY_SCALE } from '../../site/v3/game/render/scale.js';

GRAZE.on = true; // these tests keep it whole while it is off in the game; the last one asks whether it is off
const GRAZE_AT = FALL_AT - 5;
const flat = (solids = null) => ({ minute: 0, solids, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: hx < 0 ? -1 : 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) });
const TIP = 0.12; // from the wrist to the fingertips, as the hand is drawn (render/entities.js)
/** He rolls along x past a thing whose face runs along x at z = side * away (m, drawn). Every tick: how far wrist, fingertips and elbow of both arms are from it, m. */
function pass({ kind = 'bus', side = 1, away = 0.95, thr = 0, stance = 1, graze = 1, v = 12, ticks = 240, high = 0.5, keep = 0, speed = 0, steer = 0, jump = 0, flip = 0, weave = 0, rough = 0 }) {
  const solids = createSolids(); if (kind === 'wall') solids.add('w', rough ? Array.from({ length: 300 }, (_, i) => [i * 1.45 - 50, side * (away + (i % 3 - 1) * rough), 0]) : [[-50, side * away, 0], [500, side * away, 0]], high); const world = flat(solids), b = createBody(world), st = { ...styleOf(gearOf(null)), graze }, p = {}, m = { j: new Float32Array(51) }, rows = [];
  b.setPreset('ryan_zm1', null); b.s.stance = stance; b.place(0, 0, 0, v); const [hl, hw, HL, HW] = kind === 'bus' ? [6, 1.3, 6.1, 1.31] : [2.3, 0.95, 2.25, 0.93], cars = { n: kind === 'wall' ? 0 : 1, id: [7], x: [25], z: [side * (away + HW * ENTITY_SCALE)], h: [0], speed: [speed], halfL: [hl], halfW: [hw] };
  for (let t = 0; t < ticks; t++) {
    cars.x[0] += speed / 60; b.s.stance = stance; const s = b.s; if (s.speed > 0.3) { const k = 1 + Math.max(-0.02, Math.min(0.03, (v - s.speed) * 0.02)); s.vx *= k; s.vz *= k; }
    if (flip && t % flip === 0 && t) { const k = t / flip % 2 ? -1 : 1; solids.add('w', [[s.x + 1, k * side * away, 0], [s.x + 500, k * side * away, 0]], high); }
    const up = jump && t >= jump && t < jump + 12; b.step({ steer: weave ? Math.round(weave * Math.cos(t / 14)) : steer, thr: up ? 100 : thr, btn: up ? BTN.JUMP : 0 }, { tick: t, wetMinute: 0, cars }); const { ownBody, ownFree, ownDeck, ownStyle, ownBio, graze: g } = p; Object.assign(p, s, { ownBody, ownFree, ownDeck, ownStyle, ownBio, graze: g }); dress(p, st); p.body(m, p, 1 / 60, p.slide || 0);
    const c = Math.cos(p.yaw ?? p.h), n = Math.sin(p.yaw ?? p.h), at = (x, y, z) => { const X = s.x + (x * c - z * n) * SKATER_SCALE, Z = s.z + (x * n + z * c) * SKATER_SCALE, Y = y * SKATER_SCALE; if (kind === 'wall') return Y > high ? Math.hypot(Math.max(0, side * (side * away - Z)), Y - high) : side * (side * away - Z); const dx = Math.max(0, Math.abs(X - cars.x[0]) - HL * ENTITY_SCALE), dz = Math.abs(Z - cars.z[0]) - HW * ENTITY_SCALE; return dx > 0 ? Math.hypot(dx, Math.max(0, dz)) : dz; };
    const q = m.j, arm = [0, 1].map((i) => { const h = (J.HANDN + i) * 3, e = (J.ELBN + i) * 3, d = [0, 1, 2].map((k) => (q[h + k] - q[e + k]) / BONE.fore); return { tip: at(q[h] + d[0] * TIP, q[h + 1] + d[1] * TIP, q[h + 2] + d[2] * TIP), wrist: at(q[h], q[h + 1], q[h + 2]), elbow: at(q[e], q[e + 1], q[e + 2]), hand: [q[h], q[h + 1], q[h + 2]] }; });
    rows.push({ t, reach: [...p.graze], sh: [q[J.SHN * 3], q[J.SHN * 3 + 2], q[J.SHT * 3], q[J.SHT * 3 + 2]], x: s.x, z: s.z, state: s.state, on: s.figure[GRAZE_AT], dice: s.figure[GRAZE_AT + 4], arm, w: p.body.glide.w, s: p.body.glide.s, strain: strain(q, stance), beside: kind === 'wall' || Math.abs(s.x - cars.x[0]) < HL * ENTITY_SCALE - 0.5 });
  } return rows;
}

const near = (rows) => rows.filter((r) => r.beside && r.w > 0.95), least = (rows, s, k = 'tip') => Math.min(...rows.map((r) => r.arm[s][k]));

test('the hand nearer to a bus, a car or a wall glides a few inches off it, on either side and in either stance, and never touches it', () => {
  for (const kind of ['bus', 'car', 'wall']) for (const side of [1, -1]) for (const stance of [1, -1]) {
    const o = { kind, side, stance, thr: 80, away: 0.8 }, name = JSON.stringify(o), rows = pass(o), other = pass({ ...o, graze: 0 }), on = near(rows); assert.ok(on.length > 15, name);
    const s = on[0].s; assert.ok(on.every((r) => r.s === s), `${name}: one hand`); assert.ok(least(on, s) > 0.08 && least(on, s) < 0.24, `${name}: ${least(on, s)} m`); assert.ok(least(on, s) < least(on, 1 - s), `${name}: the nearer one`);
    assert.ok(least(on, s) < least(near(rows).map((r) => other[r.t]), s) - 0.03, `${name}: nearer than without`); for (const r of rows) for (const a of r.arm) assert.ok(Math.min(a.tip, a.wrist, a.elbow) > 0.03 || !r.beside, name);
  }
});

/** The fastest a hand moves against his body, m in a frame. */
const quick = (rows) => { let most = 0; for (let t = 1; t < rows.length; t++) for (const s of [0, 1]) most = Math.max(most, Math.hypot(...[0, 1, 2].map((i) => rows[t].arm[s].hand[i] - rows[t - 1].arm[s].hand[i]))); return most; };
test('an ollie in the middle of it does not make a hand jump', () => {
  for (const side of [1, -1]) { const o = { kind: 'wall', side, high: 1, jump: 100, v: 10 }, a = pass(o), b = pass({ ...o, graze: 0 }); assert.ok(a[99].w > 0.9 && a.some((r) => r.state === STATE.AIR)); assert.ok(quick(a) < quick(b) + 0.06, `${quick(a)} m in a frame, ${quick(b)} without`); }
});

test('when the next thing is on his other side the nearer hand takes over, and the other never reaches across', () => {
  for (const stance of [1, -1]) { const rows = pass({ kind: 'wall', high: 1, flip: 90, stance, thr: 40 }); let used = new Set(); for (const r of rows) { if (r.t < 40 || r.w < 0.3 || !r.on) continue; used.add(r.s); }
    assert.equal(used.size, 2, 'both hands'); let wrong = 0, last = 0; for (const r of rows) { const [ax, az, bx, bz] = r.sh, d = Math.hypot(r.reach[1], r.reach[2]) || 1, near = ((ax - bx) * r.reach[1] + (az - bz) * r.reach[2]) / d, bad = r.on && Math.abs(near) > 0.12 && r.s !== (near > 0 ? 0 : 1) && r.w > last + 1e-3 && r.w > 0.1; if (bad) wrong++; last = r.w; } assert.ok(wrong <= 20, `${wrong} frames`); }
});

test('it is calm: weaving beside a wall of short crooked pieces the hand never jerks, and quick it is only to get out of the way', () => { // George, 2026-12-31: calmness and smooth motion is key
  const jerk = (rows, s) => { let most = 0; for (let t = 60; t < rows.length; t++) { const v = (k) => [0, 1, 2].map((i) => rows[t - k].arm[s].hand[i] - rows[t - k - 1].arm[s].hand[i]), a = v(0), b = v(1); most = Math.max(most, Math.hypot(...a.map((x, i) => x - b[i])) * 3600); } return most; };
  for (const side of [1, -1]) { const rows = pass({ kind: 'wall', side, away: 1, high: 0.55, thr: 60, v: 9, weave: 25, rough: 0.06 }), on = near(rows); assert.ok(on.length > 60); assert.ok(jerk(rows, on[0].s) < 40, `${jerk(rows, on[0].s)} m/s2`); }
  const hard = pass({ kind: 'wall', away: 2, high: 3, v: 9, steer: 12 }), on = hard.filter((r) => r.w > 0.9 && r.arm[r.s].elbow > 0.3); assert.ok(on.length > 10); assert.ok(Math.min(...on.map((r) => r.arm[r.s].tip)) > 0.02, 'it is away before it is touched');
});

test('his way is the same with it or without', () => {
  for (const kind of ['bus', 'wall']) { const a = pass({ kind }), b = pass({ kind, graze: 0 }); a.forEach((r, i) => assert.ok(r.x === b[i].x && r.z === b[i].z)); }
});

test('it steers clear while he comes closer, and what is far off or low is left alone', () => {
  for (const o of [{ kind: 'wall', away: 1.6, steer: 6, v: 9 }, { kind: 'bus', away: 1, speed: -10, side: -1, v: 15 }]) { const rows = pass(o), on = near(rows); assert.ok(on.length > 10); for (const s of [0, 1]) assert.ok(least(on, s) > 0.08, JSON.stringify(o)); }
  for (const o of [{ kind: 'wall', away: 2.6 }, { kind: 'bus', away: 2.6 }, { kind: 'wall', away: 0.8, high: 0.15 }, { kind: 'wall', away: 0.8, v: 3 }]) assert.ok(pass(o).every((r) => !r.on && r.w === 0), JSON.stringify(o));
});

test('how often he does it is his style: never at 0, always at 1, and in between about that share of the times', () => {
  const world = flat(), g = createGraze(world), dice = [], s = { x: 0, y: 0, z: 0, vx: 10, vz: 0, h: 0 }, cars = { n: 1, id: [0], x: [0], z: [-1.9], h: [0], speed: [0], halfL: [2.3], halfW: [0.95] };
  for (let k = 0; k < 600; k++) { s.x = k * 31.7; cars.id[0] = k; cars.x[0] = s.x + 3; const o = g.step(s, cars, true); assert.equal(o[0], 1); const first = o[4]; s.x += 0.16; g.step(s, cars, true); assert.equal(o[4], first, 'one throw for one car'); dice.push(first); }
  for (const share of [0.1, 0.35, 0.7]) assert.ok(Math.abs(dice.filter((d) => d < share).length / 600 - share) < 0.06, `${share}`); assert.ok(dice.every((d) => d >= 0 && d < 1));
  assert.ok(pass({ graze: 0 }).every((r) => r.w === 0)); assert.ok(pass({ graze: 1 }).some((r) => r.w > 0.95));
});

test('along a wall he tries again every few seconds', () => {
  const solids = createSolids(); solids.add('w', [[-50, 1, 0], [900, 1, 0]], 0.8); const g = createGraze(flat(solids)), s = { x: 0, y: 0, z: 0, vx: 10, vz: 0, h: 0 }, seen = new Set(); for (let t = 0; t < 3600; t++) { s.x = t / 6; const o = g.step(s, null, true); assert.equal(o[0], 1); seen.add(o[4]); }
  assert.ok(seen.size >= 60 / GRAZE.new[1] && seen.size <= 60 / GRAZE.new[0] + 1, `${seen.size} in a minute`); assert.equal(g.step(s, null, false)[0], 0, 'not when he needs his hands'); g.clear(); assert.equal(g.out[0], 0);
});

test('downhill a low wall counts from the road beside it, not from where he is now', () => {
  const solids = createSolids(), hill = { ...flat(solids), surface: (x, z, hx, hz, o = {}) => Object.assign(flat().surface(x, z, hx, hz, o), { y: -0.12 * x }) }, g = createGraze(hill), s = { x: 0, y: 0, z: 0, vx: 18, vz: 0, h: 0 }; solids.add('w', [[-50, 1, 6], [500, 1, -60]], 0.45);
  for (let t = 0; t < 300; t++) { s.x = t * 0.3; s.y = -0.12 * s.x; const o = g.step(s, null, true); assert.equal(o[0], 1, `${s.x} m`); assert.ok(o[3] > 0.25 && o[3] < 0.6, `${o[3]}`); }
});

test('something he is heading for is left alone until he is nearly there', () => {
  const g = createGraze(flat()), cars = { n: 1, id: [3], x: [0], z: [0], h: [0], speed: [0], halfL: [2.3], halfW: [0.95] }, s = { x: 0, y: 0, z: 0, vx: 10, vz: 0, h: 0 }; s.x = -10; assert.equal(g.step(s, cars, true)[0], 0);
});

test('what stands beside the road is found from its line, on its own level', () => {
  const s = createSolids(), o = {}; s.add('a', [[0, 0, 5], [10, 0, 6]], 0.8); assert.equal(s.size, 1); s.near(5, 2, 5.5, o); assert.ok(Math.abs(o.gap - 2) < 1e-6 && Math.abs(o.x - 5) < 1e-6 && Math.abs(o.y - 5.5) < 1e-6 && o.high === 0.8);
  s.near(5, 2, 12, o); assert.equal(o.gap, Infinity, 'a road above it'); s.near(5, 9, 5.5, o); assert.equal(o.gap, Infinity, 'far'); s.add('a', [[0, 0, 5], [10, 0, 6]], 0.8); assert.equal(s.size, 1, 'drawn again, it is still one');
});

test('a clip or a friend sees the same, and halfway between two rows it is one of them', () => {
  const b = createBody(flat()); b.place(0, 0, 0, 9); assert.equal(b.s.figure.length, MORE); const a = Array.from(b.s.figure), c = [...a]; for (let i = 0; i < 5; i++) { a[GRAZE_AT + i] = 0; c[GRAZE_AT + i] = [1, 0.4, -0.9, 1.2, 0.3][i]; }
  const row = (figure) => ({ ...b.s, figure }), got = Array.from(blend(row(a), row(c), 0.5, { ...b.s })).slice(GRAZE_AT, GRAZE_AT + 5).map((v) => +v.toFixed(3)); assert.ok([[0, 0, 0, 0, 0], [1, 0.4, -0.9, 1.2, 0.3]].some((w) => w.every((v, i) => Math.abs(v - got[i]) < 1e-3)), `${got}`); const p = {}; dress(Object.assign(p, b.s, { figure: c }), {}); assert.ok(Math.abs(p.graze[2] + 0.9) < 1e-3);
});

test('it is off in the game: nobody reaches, whatever was saved, also in clips from the day it was on', () => {
  GRAZE.on = false; try {
    for (const kind of ['bus', 'wall']) assert.ok(pass({ kind, graze: 1 }).every((r) => !r.on && r.w === 0 && r.reach.every((v) => v === 0)));
    assert.equal(styleOf({ ...gearOf(null), graze: 1 }).graze, undefined); assert.ok(!('graze' in gearOf({ graze: 1 })));
    const b = createBody(flat()), p = {}; b.place(0, 0, 0, 9); const c = Array.from(b.s.figure); c[GRAZE_AT] = 1; c[GRAZE_AT + 2] = -0.9; dress(Object.assign(p, b.s, { figure: c }), {}); assert.equal(p.graze[0], 0);
  } finally { GRAZE.on = true; }
});
test('the switch is off', async () => { const src = await (await import('node:fs/promises')).readFile(new URL('../../site/v3/game/skater/graze.js', import.meta.url), 'utf8'); assert.match(src, /GRAZE = \{ on: false/); });
