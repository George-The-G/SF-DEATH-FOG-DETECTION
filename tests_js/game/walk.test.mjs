/* Skaters on foot: feet that stay put, bodies that bend like people, and boards that are carried. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { J, JOINTS, BONE, createRig as makeRig, stepRig } from '../../site/v3/game/render/rig.js';
import { createWalk, stepWalk } from '../../site/v3/game/render/walk.js';
import { MOVES, SHAPES, HOLDS, CARRY } from '../../site/v3/game/render/moves.js';
import { strain } from '../../site/v3/game/render/human.js';
import { STATE } from '../../site/v3/game/core/const.js';

/* every test here runs twice: on the first poses, and with every key frame of render/frames.js */
let more = false; const createRig = () => makeRig(more);
const both = (name, run) => { for (const all of [false, true]) test(all ? `${name} (every key frame)` : name, () => { more = all; run(); }); };
const DT = 1 / 60, body = (o = {}) => ({ id: 3, x: 0, y: 0, z: 0, h: 0, yaw: 0, speed: 0, air: 0, slide: 0, lean: 0, pitch: 0, state: STATE.RIDE, stance: 1, ...o });
/* walks p along for n frames; each(rig, p, i) after every one. speed and move may be functions of the frame */
function go({ n = 240, speed = 1.4, move = 'walk', grade = 0, dt = DT, stance = 1, each = () => {}, at = {}, turn = () => 0 }) {
  const rig = createRig(), p = body({ stance, ...at }), road = (x) => x * grade; rig.walk = createWalk(); rig.scale = 1;
  for (let i = 0; i < n; i++) {
    p.speed = typeof speed === 'function' ? speed(i) : speed; p.move = typeof move === 'function' ? move(i) : move; p.h = p.yaw = turn(i); p.x += Math.cos(p.h) * p.speed * dt; p.z += Math.sin(p.h) * p.speed * dt; p.y = road(p.x);
    stepWalk(rig.walk, p, dt, { road, scale: 1, stance, fresh: i === 0 && !!p.move, start: (k) => [k ? -0.24 : 0.25, 0, 0.115, 0.8] }); stepRig(rig, p, 'ride', dt, 0); each(rig, p, i, road);
  }
  return rig;
}
const inScene = (rig, p, k) => { const w = rig.walk, c = Math.cos(w.h), s = Math.sin(w.h), x = rig.j[k * 3], z = rig.j[k * 3 + 2]; return [p.x + c * x - s * z, w.y + rig.j[k * 3 + 1], p.z + s * x + c * z]; };

both('a foot on the ground does not move, at any speed, on any hill and round a corner', () => {
  for (const [speed, grade, turn] of [[0.8, 0, undefined], [1.4, 0, undefined], [1.4, 0.4, undefined], [1.4, -0.4, undefined], [2.6, 0, undefined], [1.4, 0.2, (i) => Math.min(1.5, i / 90)]]) {
    const last = [null, null]; let worst = 0, steps = 0;
    go({ speed, grade, turn, each: (rig, p, i, road) => { for (let f = 0; f < 2; f++) {
      const w = rig.walk.foot[f], toe = inScene(rig, p, f ? J.TOET : J.TOEN); if (w.down && i > 30) { if (last[f]) worst = Math.max(worst, Math.hypot(toe[0] - last[f][0], toe[2] - last[f][2])); else steps++; last[f] = toe; assert.ok(Math.abs(w.y - road(w.x)) < 0.03, 'on the road'); } else last[f] = null;
    } } });
    assert.ok(worst < 0.02, `speed ${speed} grade ${grade}: a planted foot moved ${worst.toFixed(3)} m in a frame`); assert.ok(steps > 4 && steps < 16, `${steps} steps`);
  }
});

both('every move bends like a person, in both stances', () => {
  for (const stance of [1, -1]) for (const move of Object.keys(MOVES)) for (const speed of move === 'walk' ? [1.4, 2.6] : [0]) go({ move, speed, stance, n: 420, each: (rig, p, i) => {
    if (i < 30) return; const bad = Object.entries(strain(rig.j, stance)).filter(([k, d]) => d > (k.startsWith('leg') ? 20 : 3)); assert.deepEqual(bad, [], `${move} ${speed} frame ${i}`);
    for (const [a, b, l] of [[J.HIPN, J.KNEEN, BONE.thigh], [J.KNEET, J.ANKT, BONE.shin], [J.SHN, J.ELBN, BONE.upper], [J.ELBT, J.HANDT, BONE.fore]]) assert.ok(Math.abs(Math.hypot(rig.j[a * 3] - rig.j[b * 3], rig.j[a * 3 + 1] - rig.j[b * 3 + 1], rig.j[a * 3 + 2] - rig.j[b * 3 + 2]) - l) < 0.03, `${move}: bones keep their length`);
  } });
});

both('off the board, a walk, a wait and back on: nothing jumps, and the board is carried only once the feet are off it', () => {
  const move = (i) => (i < 60 ? undefined : i < 240 ? 'walk' : i < 400 ? 'wait' : undefined), speed = (i) => (i < 240 ? 1.4 : i < 400 ? 0 : Math.min(3, (i - 400) / 40)); let last = null, most = 0, carried = 0;
  const rig = go({ n: 560, move, speed, each: (r) => { if (last) for (let k = 0; k < JOINTS * 3; k++) most = Math.max(most, Math.abs(r.j[k] - last[k])); last = Float32Array.from(r.j); const w = r.walk; if (w.carry > 0 && w.carry < 1 && w.foot.some((f) => f.ride)) assert.fail('picked up while still standing on it'); carried = Math.max(carried, w.carry); } });
  assert.equal(carried, 1); assert.equal(rig.walk.active, false, 'riding again'); assert.ok(most < 0.16, `a joint moved ${most} m in one frame`);
});

both('standing still both feet come down under the body, and bus steps are climbed', () => {
  const rig = go({ n: 300, speed: (i) => (i < 100 ? 1.4 : 0) }), w = rig.walk; assert.ok(w.foot.every((f) => f.down)); assert.ok(Math.hypot(w.foot[0].x - w.foot[1].x, w.foot[0].z - w.foot[1].z) < 0.35);
  const up = createRig(), p = body({ move: 'walk', speed: 1.2 }); up.walk = createWalk(); for (let i = 0; i < 200; i++) { p.x += 0.02; p.rise = i > 60 ? 0.35 : 0; stepWalk(up.walk, p, DT, { road: () => 0, scale: 1, fresh: i === 0 }); } assert.ok(Math.abs(up.walk.y - 0.35) < 0.02);
});

both('a move is only data: every key names a shape, runs in order and fits its time', () => {
  for (const [name, m] of Object.entries(MOVES)) {
    if (m.pick) { for (const k of m.pick) assert.ok(MOVES[k] && MOVES[k].keys, `${name} picks ${k}`); } else { let t = -1; for (const [at, k] of m.keys) { assert.ok(SHAPES[k.replace('~', '')], `${name}: ${k}`); assert.ok(at > t && at <= (m.stride ? 1 : m.time), name); t = at; } }
    for (const h of m.hold || []) assert.ok(HOLDS[h]);
  }
  for (const h of CARRY) assert.ok(HOLDS[h]);
});
