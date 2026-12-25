/** The key frames of render/frames.js: they are sound data, they pass smoothly through each other, each trick has its own, and without them nothing changes. No three.js needed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRig, stepRig, J, JOINTS, POSES, BONE } from '../../site/v3/game/render/rig.js';
import { FRAMES, TRACKS } from '../../site/v3/game/render/frames.js';
import { SHAPES } from '../../site/v3/game/render/moves.js';
import { strain } from '../../site/v3/game/render/human.js';
import { poseName } from '../../site/v3/game/render/entities.js';
import { createBody, STATE, BTN } from '../../site/v3/game/sim/rider.js';

const WAS = [3.69905, 12.94413, 2.39323]; // see 'without the key frames'
const DT = 1 / 60, body = (o = {}) => ({ x: 0, y: 0, z: 0, h: 0, vx: 9, vz: 0, speed: 9, air: 0, lean: 0, pitch: 0, state: STATE.RIDE, trick: 0, kick: 0, tuck: 0, slide: 0, sh: 0, shV: 0, brace: 1, low: 0, stance: 1, ...o });
const at = (j, i) => [j[i * 3], j[i * 3 + 1], j[i * 3 + 2]], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hold = (o, n = 90, more = true) => { const m = createRig(more), p = body(o); for (let i = 0; i < n; i++) stepRig(m, p, poseName(p, p.speed), DT); return m.j; };
/* a jump of 0.8 s in rig terms: u 0..1 through it */
const jump = (o = {}, each = () => {}) => { const m = createRig(true); for (let i = 0; i < 30; i++) stepRig(m, body(o), 'ride', DT); for (let i = 0; i < 48; i++) { const u = i / 48, p = body({ popped: true, gvy: 0, ...o, state: STATE.AIR, air: 3 * u * (1 - u), vAir: 3.9 - 7.8 * u, flip: Math.min(1, u * 2), trick: u < 0.5 ? o.trick || 0 : 0 }); stepRig(m, p, 'air', DT); each(m.j, u, p); } return m; };
/* a wavy street, random inputs */
const world = { minute: 0, surface: (x, z, hx, hz, o) => { const g = 0.08 + 0.05 * Math.sin(x / 9); return Object.assign(o, { y: 100 - 0.08 * x + 0.45 * Math.cos(x / 9), nx: g, ny: 0.99, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -g, node: -1, wet: 0 }); }, collide: (x, z, r, o) => Object.assign(o || {}, { hits: 0 }), nearestRoad: () => null, roofAt: () => -1 };
function wild(seed, ticks, each) {
  let r = seed * 7919, left = 0, input = { steer: 0, thr: 0, btn: 0 }; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, b = createBody(world, 'skater'); b.place(0, 0, 0, 4 + seed % 9); b.s.stance = seed % 2 ? 1 : -1;
  for (let i = 0; i < ticks; i++) { if (left-- <= 0) { left = 4 + rnd() * 50; const k = rnd(); input = { steer: Math.round((rnd() * 2 - 1) * 127), thr: Math.round((rnd() * 2 - 1) * 127), btn: k < 0.25 ? BTN.JUMP : k < 0.4 ? BTN.TRICK : k < 0.6 ? BTN.SLIDE : k < 0.8 ? BTN.GRAB : 0 }; } b.step(input, { tick: i, wetMinute: 0 }); each(b, i); }
}

test('the data is sound: names are used once, every row is in order and names poses that exist, and every pose is used', () => {
  const used = new Set(['popReady', 'tuckIn', 'heelTip', 'toeTip', 'heelHalf', 'toeHalf', 'heelDrop', 'toeDrop', 'spinTight']); // laid over the others by rig.js itself
  for (const k in FRAMES) assert.ok(!(k in POSES) && !(k in SHAPES), `${k} is there twice`);
  for (const [name, t] of Object.entries(TRACKS)) { let last = -Infinity; for (const [when, k] of t.keys) { assert.ok(when > last, `${name}: ${k} out of order`); last = when; assert.ok(FRAMES[k] || POSES[k], `${name}: no pose ${k}`); used.add(k); } if (t.loop) assert.ok(t.loop > last && t.keys[0][0] === 0, name); }
  for (const k in FRAMES) assert.ok(used.has(k), `${k} is never drawn`);
  for (const [k, p] of Object.entries(FRAMES)) for (const v of [p.hip, p.chest, p.turn, p.l, p.t, p.hl, p.ht]) assert.ok(v.every(Number.isFinite), k);
  assert.ok(Object.keys(FRAMES).length + Object.keys(POSES).length >= 84);
});

test('without the key frames a body moves exactly as it did before them', () => {
  // the first rig, measured 2026-12-25 with the torso going into every turn (that is all that changed since v3-dev at f0f893c): where the joints were on average, over 1,500 ticks of the same ride
  const m = createRig(), sum = [0, 0, 0]; let n = 0; wild(3, 1500, (b) => { stepRig(m, b.s, poseName(b.s, b.s.speed), DT); for (let i = 0; i < JOINTS * 3; i++) sum[i % 3] += Math.abs(m.j[i]); n++; });
  for (const [i, was] of WAS.entries()) assert.ok(Math.abs(sum[i] / n - was) < 1e-3, `${sum.map((v) => v / n)}`);
});

test('riding wildly, joints stay as people have them, bones keep their length, and the physics is not touched', () => {
  let over = 0, frames = 0; for (let seed = 1; seed <= 12; seed++) {
    const m = createRig(true); wild(seed, 1500, (b, i) => {
      const h = b.hash(); stepRig(m, b.s, poseName(b.s, b.s.speed), DT); assert.equal(b.hash(), h); assert.ok(m.j.every(Number.isFinite)); if (b.s.state === STATE.BAIL) return; frames++;
      const v = strain(m.j, b.s.stance); for (const k in v) { assert.ok(v[k] < 25, `seed ${seed} tick ${i}: ${k} by ${v[k]}`); if (v[k] > 10) over++; }
      for (const [a, c, L] of [[J.HIPN, J.KNEEN, BONE.thigh], [J.KNEET, J.ANKT, BONE.shin], [J.HIPS, J.CHEST, BONE.spine], [J.ELBN, J.HANDN, BONE.fore]]) assert.ok(Math.abs(dist(at(m.j, a), at(m.j, c)) - L) < 0.03, `seed ${seed} tick ${i}: bone ${a}-${c}`);
    });
  } assert.ok(over / frames < 0.002, `${over} of ${frames} frames strained`);
});

test('an ollie goes through its poses: down, long off the tail, knees up at the top, long again for the road, and then the knees take it', () => {
  for (const stance of [1, -1]) {
    const ready = hold({ stance, crouch: 1 }), ride = hold({ stance }); assert.ok(ready[J.HIPS * 3 + 1] < ride[J.HIPS * 3 + 1] - 0.18, 'down before the pop'); assert.ok(ready[J.ANKT * 3] < ride[J.ANKT * 3] - 0.05, 'the back foot goes to the tail');
    const knees = []; const m = jump({ stance }, (j, u) => knees.push([u, j[J.HIPS * 3 + 1] - (j[J.ANKN * 3 + 1] + j[J.ANKT * 3 + 1]) / 2])); const near = (u) => knees.reduce((a, b) => (Math.abs(b[0] - u) < Math.abs(a[0] - u) ? b : a))[1];
    assert.ok(near(0.6) < near(0.22) - 0.08 && near(0.6) < near(0.97) - 0.08, `legs ${near(0.22)}, ${near(0.6)}, ${near(0.97)}`);
    const land = (sink) => { const r = structuredClone(m); r.sink = sink; let low = 9; for (let i = 0; i < 60; i++) { stepRig(r, body({ stance }), 'ride', DT); low = Math.min(low, r.j[J.HIPS * 3 + 1]); } return [low, r.j[J.HIPS * 3 + 1]]; };
    const soft = land(1), hard = land(7); assert.ok(hard[0] < soft[0] - 0.08, `a hard landing goes deeper: ${hard[0]} against ${soft[0]}`); assert.ok(Math.abs(hard[1] - ride[J.HIPS * 3 + 1]) < 0.05, 'and is up again within a second');
  }
});

test('every flip has feet of its own: a kickflip leaves over the heel edge, a heelflip over the toe edge, a shove-it is scooped by the back foot', () => {
  for (const stance of [1, -1]) {
    const run = (trick) => { const r = { front: 0, back: 0, low: 9, all: [] }; jump({ stance, trick }, (j, u) => { const toes = (k) => -j[k * 3 + 2] * stance; if (u > 0.05 && u < 0.3) { if (Math.abs(toes(J.ANKN)) > Math.abs(r.front)) r.front = toes(J.ANKN); if (Math.abs(toes(J.ANKT)) > Math.abs(r.back)) r.back = toes(J.ANKT); } if (u > 0.2 && u < 0.35) r.low = Math.min(r.low, j[J.ANKN * 3 + 1], j[J.ANKT * 3 + 1]); r.all.push(...at(j, J.ANKN), ...at(j, J.ANKT)); }); return r; };
    const [kick, heel, shove, tre, wrap] = [1, 2, 3, 4, 5].map(run); assert.ok(kick.front < -0.08 && heel.front > 0.12, `front foot ${kick.front} and ${heel.front} to the toes`); assert.ok(shove.back < -0.06 && tre.back < -0.10, `back foot ${shove.back}, ${tre.back}`);
    for (const f of [kick, heel, shove, tre, wrap]) assert.ok(f.low > 0.32, `both feet clear of the turning board, ${f.low}`);
    const all = [kick, heel, shove, tre, wrap]; for (const a of all) for (const b of all) if (a !== b) assert.ok(Math.max(...a.all.map((v, i) => Math.abs(v - b.all[i]))) > 0.07, 'no two alike');
  }
});

test('grabs differ, and one that is held goes on to a second pose with the hand still on the board', () => {
  const air = (grab, n) => hold({ state: STATE.AIR, air: 1, grab }, n), all = [10, 11, 12, 13].map((g) => [g, air(g, 14), air(g, 60)]);
  for (const [g, a, b] of all) { const hand = g === 11 || g === 12 ? J.HANDN : J.HANDT; assert.ok(b[hand * 3 + 1] < 0.25, `grab ${g}: hand at ${b[hand * 3 + 1]}`); let most = 0; for (let k = 0; k < JOINTS; k++) most = Math.max(most, dist(at(a, k), at(b, k))); assert.ok(most > 0.06, `grab ${g} moves on, ${most}`); }
  for (const [g, , a] of all) for (const [h, , b] of all) if (g < h) { let most = 0; for (let k = 0; k < JOINTS; k++) most = Math.max(most, dist(at(a, k), at(b, k))); assert.ok(most > 0.15, `${g} and ${h}`); }
});

test('a carve has a shape on each edge, standing still is never quite still, and small moves stay small', () => {
  for (const stance of [1, -1]) { const toe = hold({ stance, lean: -0.7 * stance }), heel = hold({ stance, lean: 0.7 * stance }), ride = hold({ stance }); for (const j of [toe, heel]) assert.ok(j[J.HIPS * 3 + 1] < ride[J.HIPS * 3 + 1] - 0.08, 'sunk into it'); assert.ok(dist(at(toe, J.HANDT), at(heel, J.HANDT)) > 0.2, 'and not the same'); }
  const walk = (o, secs) => { const m = createRig(true), lo = new Float32Array(JOINTS * 3).fill(9), hi = new Float32Array(JOINTS * 3).fill(-9); let quick = 0, last = null; for (let i = 0; i < secs * 60; i++) { const p = body(o); stepRig(m, p, poseName(p, p.speed), DT); if (i < 60) continue; for (let k = 0; k < JOINTS * 3; k++) { lo[k] = Math.min(lo[k], m.j[k]); hi[k] = Math.max(hi[k], m.j[k]); if (last) quick = Math.max(quick, Math.abs(m.j[k] - last[k])); } last = Float32Array.from(m.j); } return { span: (k) => Math.hypot(hi[k * 3] - lo[k * 3], hi[k * 3 + 1] - lo[k * 3 + 1], hi[k * 3 + 2] - lo[k * 3 + 2]), quick }; };
  const still = walk({ state: STATE.STOPPED, speed: 0, vx: 0 }, 26), roll = walk({}, 12); assert.ok(still.span(J.HANDN) > 0.15 && still.quick < 0.03, `hands move ${still.span(J.HANDN)}, at most ${still.quick} a frame`);
  assert.ok(roll.span(J.HANDN) > 0.03 && roll.span(J.HANDN) < 0.15 && roll.span(J.HEAD) < 0.06, `rolling: hands ${roll.span(J.HANDN)}, head ${roll.span(J.HEAD)}`);
});

test('getting up goes over the hands and one knee to standing', () => {
  const m = createRig(true), high = []; for (let i = 0; i < 30; i++) stepRig(m, body({ state: STATE.BAIL }), 'bail', DT); m.up = true; for (let i = 0; i < 46; i++) { stepRig(m, body({ state: STATE.BAIL }), 'bail', DT); high.push(m.j[J.HEAD * 3 + 1]); }
  assert.ok(Math.min(...high.slice(0, 16)) < 1.05 && high.at(-1) > 1.35, `head from ${Math.min(...high.slice(0, 16))} to ${high.at(-1)}`);
});

test('a skater far from the camera is drawn from the first poses only, and changing over does not jump', () => {
  const m = createRig(true), few = createRig(), p = body({ state: STATE.AIR, air: 1, trick: 1, flip: 0.25 }); m.coarse = true; for (let i = 0; i < 90; i++) { stepRig(m, p, 'air', DT); stepRig(few, p, 'air', DT); }
  assert.ok(dist(at(m.j, J.HANDN), at(few.j, J.HANDN)) < 1e-3); m.coarse = false; const was = Float32Array.from(m.j); stepRig(m, p, 'air', DT); for (let k = 0; k < JOINTS; k++) assert.ok(dist(at(m.j, k), at(was, k)) < 0.12);
});

test('in a turn the torso goes into it, standing, crouched or tucked: left and right, both stances, riding switch, old and new poses', () => {
  for (const more of [false, true]) for (const stance of [1, -1]) for (const fakie of [false, true]) for (const turn of [1, -1]) for (const hard of [0.3, 0.6]) for (const low of [-0.6, 0, 0.3, 0.6, 1]) {
    const j = hold({ stance, fakie, speed: 13, low, tuck: low > 0.6 ? 1 : 0, lean: turn * hard, sh: turn * hard }, 90, more), right = fakie ? -1 : 1; // joints are in the frame of the nose, which points back in switch
    // entities.js then rolls the body about its feet by the lean, at most 0.36
    const out = turn * right * (at(j, J.CHEST)[2] - at(j, J.HIPS)[2]), up = at(j, J.CHEST)[1] - at(j, J.HIPS)[1], tip = Math.atan2(out, up) + 0.36 * Math.tanh(hard / 0.36); assert.ok(tip > 0.08, `more ${more} stance ${stance} fakie ${fakie} turn ${turn} lean ${hard} low ${low}: ${tip}`);
  }
});
