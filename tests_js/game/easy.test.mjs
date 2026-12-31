// The skaters of the streets with the player's new movement (render/easy.js): bones keep their length, feet stay on the board, nothing jumps, both stances and the two sides are mirror images, and a ride isn't touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEasy, dressStranger, isStranger } from '../../site/v3/game/render/easy.js';
import { BONE, J, JOINTS, createRig, stepRig } from '../../site/v3/game/render/rig.js';
import { STATE } from '../../site/v3/game/core/const.js';

const row = (o = {}) => ({ id: 41, npc: 2, x: 0, y: 0, z: 0, h: 0, yaw: 0, slide: 0, speed: 7, air: 0, state: STATE.RIDE, kick: 0, tuck: 0, low: 0.12, sit: 0, lean: 0, stance: 1, ...o });
const d = (j, a, b) => Math.hypot(j[a * 3] - j[b * 3], j[a * 3 + 1] - j[b * 3 + 1], j[a * 3 + 2] - j[b * 3 + 2]);
function run(at, n = 120, dt = 1 / 60) { const rig = createRig(true), body = createEasy(), out = []; for (let f = 0; f < n; f++) { const p = Object.freeze(row(at(f))); stepRig(rig, p, p.kick ? 'push' : 'ride', dt, p.slide); const w = body(rig, p, dt, p.slide); out.push({ w, j: Float32Array.from(rig.j), face: rig.face }); } return out; }
const WAYS = { ride: {}, low: { low: 0.9, tuck: 1 }, tall: { low: -0.45 }, left: { lean: -0.45 }, right: { lean: 0.45 }, heel: { slide: 1.1, state: STATE.SLIDE, sit: 2 }, toe: { slide: -1.1, state: STATE.SLIDE, sit: 1 }, wide: { slide: 1.5, state: STATE.SLIDE }, bare: { low: undefined, stance: undefined } };

test('bones keep their length and the feet stand on the board', () => {
  for (const [name, o] of Object.entries(WAYS)) for (const stance of [1, -1]) {
    const { j, w } = run(() => ({ stance, ...o })).at(-1); assert.equal(w, 1);
    for (const v of j) assert.ok(Number.isFinite(v), name);
    for (const [a, b, l] of [[J.HIPN, J.KNEEN, BONE.thigh], [J.HIPT, J.KNEET, BONE.thigh], [J.KNEEN, J.ANKN, BONE.shin], [J.KNEET, J.ANKT, BONE.shin], [J.HIPS, J.CHEST, BONE.spine], [J.SHN, J.ELBN, BONE.upper], [J.SHT, J.ELBT, BONE.upper], [J.ELBN, J.HANDN, BONE.fore], [J.ELBT, J.HANDT, BONE.fore]]) assert.ok(Math.abs(d(j, a, b) - l) < 0.01, `${name} ${a}-${b}: ${d(j, a, b)}`);
    for (const [a, x] of [[J.ANKN, 0.25], [J.ANKT, -0.26]]) { assert.ok(Math.abs(j[a * 3] - x) < 0.09, `${name} foot along ${j[a * 3]}`); assert.ok(j[a * 3 + 1] > 0.12 && j[a * 3 + 1] < 0.36, `${name} foot up ${j[a * 3 + 1]}`); assert.ok(Math.abs(j[a * 3 + 2]) < 0.14, `${name} foot across ${j[a * 3 + 2]}`); }
  }
});
test('low is low, he leans into the turn, and lies back against a slide', () => {
  const at = (o) => run(() => o).at(-1).j, up = (j) => j[J.HIPS * 3 + 1], across = (j) => j[J.CHEST * 3 + 2];
  assert.ok(up(at(WAYS.low)) < up(at({})) - 0.15); assert.ok(across(at(WAYS.right)) > 0.15 && across(at(WAYS.left)) < -0.15);
  for (const slide of [1, -1]) { const j = at({ slide, state: STATE.SLIDE, sit: 1 }), c = Math.cos(-slide), s = Math.sin(-slide); assert.ok(j[J.HIPS * 3] * c + j[J.HIPS * 3 + 2] * s < -0.05, 'his weight is behind the board, against the way it goes'); }
});
test('the other stance is the mirror image', () => {
  const a = run(() => ({ lean: 0.3 })).at(-1).j, b = run(() => ({ lean: -0.3, stance: -1 })).at(-1).j; for (let i = 0; i < JOINTS; i++) for (const k of [0, 1, 2]) assert.ok(Math.abs(a[i * 3 + k] - (k === 2 ? -1 : 1) * b[i * 3 + k]) < 1e-3, `joint ${i}`);
});
test('a push takes the back foot to the road and home again, and nothing jumps', () => {
  const push = run((f) => ({ kick: f >= 30 && f < 84 ? (f - 30 + 0.5) / 54 : 0 }), 130), foot = push.map((q) => q.j[J.ANKT * 3 + 1]); assert.ok(Math.min(...foot) < 0.14, `down to ${Math.min(...foot)}`); assert.ok(Math.abs(foot.at(-1) - foot[25]) < 0.02);
  const mixed = run((f) => { const k = Math.floor(f / 40) % 6; return [{}, { lean: 0.4 }, { slide: Math.min(1, (f % 40) / 12), state: STATE.SLIDE, sit: 2 }, {}, { low: 0.9, tuck: 1 }, { state: STATE.AIR, air: 0.3, trick: 1 }][k]; }, 480);
  for (const [name, all, most] of [['push', push, 0.12], ['mixed', mixed, 0.16]]) for (let f = 1; f < all.length; f++) for (let i = 0; i < JOINTS; i++) { const a = all[f].j, b = all[f - 1].j, m = Math.hypot(a[i * 3] - b[i * 3], a[i * 3 + 1] - b[i * 3 + 1], a[i * 3 + 2] - b[i * 3 + 2]); assert.ok(m < most, `${name}: joint ${i} moves ${m.toFixed(3)} m at picture ${f}`); }
});
test('standing still, in the air and on foot he is drawn as before', () => { for (const o of [{ state: STATE.STOPPED, speed: 0 }, { state: STATE.AIR, air: 0.5 }, { state: STATE.BAIL }]) assert.equal(run(() => o).at(-1).w, 0); });
test('who is a stranger, and what he wears stays his', () => {
  assert.ok(isStranger(row())); assert.ok(!isStranger({ id: 'me' })); assert.ok(!isStranger({ ...row(), body() {} })); assert.deepEqual(dressStranger(row()), dressStranger(row())); assert.ok(new Set(Array.from({ length: 60 }, (_, id) => JSON.stringify(dressStranger({ id })))).size > 40);
});
test('a crew and the people at a start are strangers too, other players are not', () => {
  assert.ok(isStranger({ id: 2e6, street: true })); assert.ok(isStranger({ id: 4e6 + 9 })); assert.ok(!isStranger({ id: 3e6 })); assert.ok(!isStranger({ id: 2e6, figure: [] }));
  const low = (sit) => run(() => ({ sit, slide: 1, state: STATE.SLIDE })).at(-1).j[J.HIPS * 3 + 1]; assert.ok(low(0) > low(0.5) && low(0.5) > low(1.5)); // rivals squat by any amount
});
const jumps = (all, ks) => Math.max(...all.slice(1).flatMap((q, f) => ks.map((k) => Math.hypot(...[0, 1, 2].map((n) => q.j[k * 3 + n] - all[f].j[k * 3 + n])))));
test('the runs\' skaters push smoothly, though their kick moves on only ten times a second', () => {
  const at = (f) => { const s = Math.floor(f / 6), a = (f % 6) / 6; return { low: undefined, kick: (s % 7) / 7, stroke: ((s + 6) % 7 + a) / 7 }; }; // as npc/skaters.js says it
  const all = run(at, 300).slice(60), hands = [J.ANKT, J.HANDN, J.HANDT]; assert.ok(jumps(all, hands) < 0.25, `${jumps(all, hands)}`);
  let still = 0; for (let f = 1; f < all.length; f++) if (jumps(all.slice(f - 1, f + 1), [J.ANKT]) < 0.001) still++; assert.ok(still < all.length * 0.2, `${still} of ${all.length} pictures stand still`);
});
test('seen first standing, in the air or on foot, he goes over little by little', () => {
  for (const before of [{ state: STATE.STOPPED, speed: 0 }, { state: STATE.AIR, air: 0.3 }]) { const w = run((f) => (f < 30 ? before : {}), 60).map((q) => q.w); assert.equal(w[29], 0); assert.ok(w[30] < 0.1 && w[36] > 0.1 && w[36] < 0.9 && w[50] === 1, `${w.slice(29, 45)}`); }
  const rig = createRig(true), body = createEasy(), w = []; for (let f = 0; f < 60; f++) { const p = row(); stepRig(rig, p, 'ride', 1 / 60, 0); rig.onFoot = Math.max(0, 1 - Math.max(0, f - 10) / 15); w.push(body(rig, p, 1 / 60, 0)); } // stepping on: only once both feet are up
  assert.equal(w[24], 0); assert.ok(w[27] < 0.2 && w[50] === 1, `${w.slice(24, 45)}`);
});
