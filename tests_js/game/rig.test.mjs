/** The skater's skeleton and falls: no three.js needed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRig as makeRig, stepRig, slideStyle, sideOf, J, JOINTS, BONE, DECK, POSES, PLANT, LEAVE } from '../../site/v3/game/render/rig.js';
import { strain, tameLimbs, waist, LIMIT } from '../../site/v3/game/render/human.js';
import { startFall, stepFall, FALL } from '../../site/v3/game/render/ragdoll.js';
import { poseName } from '../../site/v3/game/render/entities.js';
import { createBody, STATE, BTN } from '../../site/v3/game/sim/rider.js';

/* every test here runs twice: on the first poses, and with every key frame of render/frames.js */
let more = false; const createRig = () => makeRig(more);
const both = (name, run) => { for (const all of [false, true]) test(all ? `${name} (every key frame)` : name, () => { more = all; run(); }); };
const body = (o = {}) => ({ x: 0, y: 0, z: 0, h: 0, vx: 9, vz: 0, speed: 9, air: 0, lean: 0, pitch: 0, state: STATE.RIDE, trick: 0, kick: 0, tuck: 0, slide: 0, sh: 0, shV: 0, brace: 1, low: o.tuck || 0, stance: 1, ...o });
const settle = (o, n = 120) => { const p = body(o), mem = createRig(); for (let i = 0; i < n; i++) stepRig(mem, p, poseName(p, p.speed), 1 / 60); return mem.j; };
const at = (j, i) => [j[i * 3], j[i * 3 + 1], j[i * 3 + 2]], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const slides = (style, side, more = {}) => { const slide = side * -1.1; return { state: STATE.SLIDE, style, slide, sh: slide * 0.5, holdT: 40, ...more }; }; // for a goofy rider: side 1 toeside, -1 heelside
/* a wide, dry, straight 8% hill */
const world = { minute: 0, surface: (x, z, hx, hz, o) => Object.assign(o, { y: 100 - 0.08 * x, nx: 0.08, ny: 0.997, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, grade: -0.08, node: -1, wet: 0 }), collide: (x, z, r, o) => Object.assign(o || {}, { hits: 0 }), nearestRoad: () => null, roofAt: () => -1 };
const flick = (i, dir) => (i < 10 ? 0 : i < 35 ? -dir : i < 40 ? dir * ((i - 35) * 0.4 - 1) : dir);

both('both stances and riding switch are the same poses turned round', () => {
  const states = [{}, { tuck: 1 }, { low: 1 }, slides(0, 1), slides(1, 1), slides(1, 1, { holdT: 130 }), slides(2, -1), { state: STATE.AIR, air: 1, grab: 11 }];
  for (const o of states) {
    const goofy = settle(o), regular = settle({ ...o, stance: -1, slide: -(o.slide || 0), sh: -(o.sh || 0) });
    for (let i = 0; i < JOINTS; i++) assert.ok(dist(at(goofy, i), [regular[i * 3], regular[i * 3 + 1], -regular[i * 3 + 2]]) < 1e-3, `joint ${i} mirrored`);
    // switch: a regular rider's shape, carried by the other end of the board
    const swit = settle({ ...o, fakie: true, slide: -(o.slide || 0), sh: -(o.sh || 0) }), other = [0, 2, 1, 3, 5, 4, 6, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15];
    for (let i = 0; i < JOINTS; i++) { const r = at(regular, other[i]); assert.ok(dist(at(swit, i), [-r[0], r[1], -r[2]]) < 0.03, `joint ${i} switch ${dist(at(swit, i), [-r[0], r[1], -r[2]])}`); }
  }
});

both('toeside and heelside are right in each stance', () => {
  assert.equal(sideOf(body({ slide: 1 })), -1); assert.equal(sideOf(body({ slide: -1 })), 1);
  assert.equal(sideOf(body({ slide: 1, stance: -1 })), 1); assert.equal(sideOf(body({ slide: 1, fakie: true })), 1); assert.equal(sideOf({ slide: 1 }), -1, 'goofy when nothing is said');
  for (const [side, up] of [[1, -1], [-1, 1]]) { // goofy toes point to -z: the hips hang to the uphill edge
    const j = settle(slides(2, side)); const down = Math.min(j[J.HANDN * 3 + 1], j[J.HANDT * 3 + 1]), h = j[J.HANDN * 3 + 1] === down ? J.HANDN : J.HANDT;
    assert.ok(j[h * 3 + 2] * up > 0.3, 'the hand on the road is on the uphill side');
  }
});

both('stand-up is tall, squat is low with both hands off the road, glove-down has one hand on it', () => {
  for (const side of [1, -1]) {
    const low = (j) => Math.min(j[J.HANDN * 3 + 1], j[J.HANDT * 3 + 1]), hips = (j) => j[J.HIPS * 3 + 1];
    const stand = settle(slides(0, side)), squat = settle(slides(1, side)), grab = settle(slides(1, side, { holdT: 130 })), glove = settle(slides(2, side, { holdT: 90 }));
    assert.ok(hips(stand) > 0.75); assert.ok(hips(squat) < 0.6 && low(squat) > 0.4, `squat ${hips(squat)}, hand ${low(squat)}`);
    const rail = [grab[J.HANDN * 3 + 1], grab[J.HANDT * 3 + 1]].indexOf(low(grab)) ? J.HANDT : J.HANDN;
    assert.ok(Math.abs(low(grab) - DECK) < 0.08 && Math.abs(grab[rail * 3 + 2]) < 0.2, `hand on the rail, ${at(grab, rail)}`);
    assert.ok(low(glove) < 0.08, `glove ${low(glove)}`);
  }
});

both('feet stay on the deck and bones keep their length through every pose and a whole spin', () => {
  const check = (j, what) => {
    for (const [a, b, L] of [[J.HIPN, J.KNEEN, BONE.thigh], [J.KNEEN, J.ANKN, BONE.shin], [J.HIPT, J.KNEET, BONE.thigh], [J.KNEET, J.ANKT, BONE.shin], [J.HIPS, J.CHEST, BONE.spine], [J.SHN, J.ELBN, BONE.upper], [J.ELBT, J.HANDT, BONE.fore]]) assert.ok(Math.abs(dist(at(j, a), at(j, b)) - L) < 0.03, `${what}: bone ${a}-${b} is ${dist(at(j, a), at(j, b))}`);
  };
  for (const o of [{}, { tuck: 1 }, { low: 1 }, { light: 1 }, slides(0, 1), slides(0, -1), slides(1, 1), slides(1, -1), slides(2, 1), slides(2, -1)]) {
    const j = settle(o); check(j, JSON.stringify(o)); for (const f of [J.ANKN, J.ANKT]) { assert.ok(j[f * 3 + 1] > DECK && j[f * 3 + 1] < DECK + 0.24, 'on the deck'); assert.ok(Math.abs(j[f * 3]) < 0.4 && Math.abs(j[f * 3 + 2]) < 0.13, `within the board ${at(j, f)}`); }
  }
  assert.ok(Object.keys(POSES).length <= 29);
});

both('driven by the real physics nothing jumps, through a check, a 180 and a 360, and the physics is not touched', () => {
  for (const [until, off] of [[90, 200], [60, 46], [95, 46]]) for (const d of [1, -1]) for (const stance of [1, -1]) {
    const b = createBody(world, 'skater'), mem = createRig(); b.place(0, 0, 0, 10); let last = null, worst = 0, who = '';
    for (let i = 0; i < 170; i++) {
      b.step({ steer: Math.round((i < until ? flick(i, d) : 0) * 127), thr: 0, btn: i >= 38 && i < Math.min(off, until) ? BTN.SLIDE : 0 }, { tick: i, wetMinute: 0 }); b.s.stance = stance;
      const h = b.hash(); stepRig(mem, b.s, poseName(b.s, b.s.speed), 1 / 60); assert.equal(b.hash(), h);
      assert.ok(mem.j.every(Number.isFinite)); if (last) for (const k of [J.HIPS, J.CHEST, J.KNEEN, J.KNEET, J.HANDN, J.HANDT]) { const v = dist(at(mem.j, k), at(last, k)) * 60; if (v > worst) { worst = v; who = `joint ${k}, tick ${i}, until ${until}, side ${d}, stance ${stance}`; } }
      last = Float32Array.from(mem.j);
    }
    assert.ok(worst < 14, `a joint moved at ${worst.toFixed(1)} m/s against the board: ${who}`);
  }
});

both('a 180 reads as bend, rise, shoulders first, then a crouch that catches it', () => {
  for (const d of [1, -1]) { // crouched and leaning one way, then up and swept over to the other (all the way round to a 360, in some versions of the physics)
    const b = createBody(world, 'skater'), mem = createRig(), hip = [], lead = [], face = []; b.place(0, 0, 0, 12); let half = 0;
    for (let i = 0; i < 100; i++) {
      const steer = i < 90 ? flick(i, d) * (i < 35 ? 0.85 : 1) : 0; b.step({ steer: Math.round(steer * 127), thr: Math.round((i < 35 ? 0.65 : -0.2) * 127), btn: i >= 38 && i < 90 ? BTN.SLIDE : 0 }, { tick: i, wetMinute: 0 }); stepRig(mem, b.s, poseName(b.s, b.s.speed), 1 / 60);
      hip.push(mem.j[J.HIPS * 3 + 1]); const out = [mem.j[J.SHN * 3] - mem.j[J.SHT * 3], mem.j[J.SHN * 3 + 2] - mem.j[J.SHT * 3 + 2]], hips = [mem.j[J.HIPN * 3] - mem.j[J.HIPT * 3], mem.j[J.HIPN * 3 + 2] - mem.j[J.HIPT * 3 + 2]]; lead.push(Math.atan2(hips[0] * out[1] - hips[1] * out[0], hips[0] * out[0] + hips[1] * out[1]) * -d);
      if (b.s.turned && !half) half = i; if (i > 45 && !b.s.turned) face.push(Math.abs(mem.face + b.s.slide));
      if (i > 31 && i < 36) assert.ok(dist(at(mem.j, J.HANDN), at(mem.j, J.HANDT)) > 0.4, 'arms free while winding up, not tucked');
    }
    if (!half) continue; // the first physics has no 180 for these inputs
    const low = Math.min(...hip.slice(20, 40)), high = Math.max(...hip.slice(38, half + 1)), caught = Math.min(...hip.slice(half, half + 41));
    assert.ok(high > low + 0.12, `bend ${low}, rise ${high}`); assert.ok(caught < high - 0.1, `caught at ${caught}`); assert.ok(Math.max(...lead.slice(38, half)) > Math.min(...lead.slice(20, 36)) + 0.3, 'the shoulders sweep'); assert.ok(face.length && face.every(Number.isFinite));
  }
});

both('getting low to set up a slide puts the hands in front; a lost balance puts one on the road at once', () => {
  for (const stance of [1, -1]) for (const wind of [1, -1]) {
    const mem = createRig(), go = (o, n) => { const p = body({ ...o, stance }); for (let i = 0; i < n; i++) stepRig(mem, p, poseName(p, p.speed), 1 / 60); return mem.j; }, ahead = (j, h) => { const x = j[J.SHN * 3] - j[J.SHT * 3], z = j[J.SHN * 3 + 2] - j[J.SHT * 3 + 2]; return ((j[h * 3] - j[J.CHEST * 3]) * z - (j[h * 3 + 2] - j[J.CHEST * 3 + 2]) * x) * stance / Math.hypot(x, z); }; // out from the chest
    const j = go({ low: 0.8, sh: 0.9 * wind, tuck: 1 }, 60); for (const h of [J.HANDN, J.HANDT]) { assert.ok(ahead(j, h) > 0.12, `hand ${ahead(j, h)} in front`); assert.ok(j[h * 3 + 1] > 0.2 && j[h * 3 + 1] < 0.85, `off the road, low: ${j[h * 3 + 1]}`); }
    assert.deepEqual(strain(j, stance), {}); const slip = { ...slides(1, 1, { slide: 0.6 * wind, sh: 0.3 * wind, low: 0.8, holdT: 5, dab: 1 }) }; go(slip, 12);
    assert.ok(Math.min(mem.j[J.HANDN * 3 + 1], mem.j[J.HANDT * 3 + 1]) < 0.16, `after 0.2 s ${mem.j[J.HANDN * 3 + 1]} ${mem.j[J.HANDT * 3 + 1]}`); go(slip, 30); assert.ok(Math.min(mem.j[J.HANDN * 3 + 1], mem.j[J.HANDT * 3 + 1]) < 0.08);
  }
  assert.ok(inFront(settle({ low: 1, tuck: 1 })) < 0, 'straight ahead the hands stay behind the back');
});
const inFront = (j) => { const up = [0, 1, 2].map((i) => j[J.CHEST * 3 + i] - j[J.HIPS * 3 + i]), out = [0, 1, 2].map((i) => j[J.SHN * 3 + i] - j[J.SHT * 3 + i]), f = [up[1] * out[2] - up[2] * out[1], up[2] * out[0] - up[0] * out[2], up[0] * out[1] - up[1] * out[0]]; return [0, 1, 2].reduce((s, i) => s + f[i] * (j[J.HANDN * 3 + i] - j[J.HIPS * 3 + i]), 0); }; // hand against the back, goofy

both('coming into a slide the body rises and the eyes stay on the road', () => {
  const mem = createRig(); const go = (o, n) => { const p = body(o); for (let i = 0; i < n; i++) stepRig(mem, p, poseName(p, p.speed), 1 / 60); return mem.j[J.HIPS * 3 + 1]; };
  const coil = go({ low: 0.7, sh: -0.9 }, 40), rise = go(slides(0, -1, { light: 0.8, low: 0, holdT: 5 }), 18); assert.ok(rise > coil + 0.12, `coil ${coil}, rise ${rise}`); assert.ok(Math.abs(mem.face + 1.1) < 0.6);
});

both('style from the physics wins, and without it a held low slide sinks to a hand on the road', () => {
  assert.equal(slideStyle(body({ style: 1, holdT: 10 })).squat, 1); assert.equal(slideStyle(body({ style: 2 })).glove, 1); assert.equal(slideStyle(body({ style: 0 })).stand, 1);
  assert.ok(slideStyle(body({ holdT: 10 })).stand > 0.9); assert.ok(slideStyle(body({ holdT: 100 })).glove > 0.9); assert.ok(slideStyle(body({ holdT: 100, thrown: 8 })).stand > 0.9);
});

both('a slide held too long looks caught out, a thrown spin does not, and a caught one sinks and spreads', () => {
  for (const side of [1, -1]) {
    const o = slides(0, side, { slideV: side * -0.6, holdT: 150 }), plain = settle(o), late = settle({ ...o, creep: 0.6, spun: false, letGo: false }), thrown = settle({ ...o, creep: 0.6, spun: true }), held = settle({ ...o, hung: true });
    const facing = (j) => Math.atan2(j[J.SHN * 3] - j[J.SHT * 3], j[J.SHN * 3 + 2] - j[J.SHT * 3 + 2]), wide = (j) => dist(at(j, J.HANDN), at(j, J.HANDT));
    assert.ok(Math.abs(facing(late) - facing(plain)) > 0.2, 'shoulders left behind'); for (let i = 0; i < JOINTS; i++) assert.ok(dist(at(thrown, i), at(plain, i)) < 1e-4);
    assert.ok(late[J.HIPS * 3 + 1] > plain[J.HIPS * 3 + 1], 'stiff legs'); assert.ok(held[J.HIPS * 3 + 1] < plain[J.HIPS * 3 + 1] - 0.08 && wide(held) > wide(plain) + 0.1, `held: ${held[J.HIPS * 3 + 1]}, hands ${wide(held)} apart`);
  }
});

/* where the weight is, from the joints: [along the board, up, across] */
const MASS = [[J.HIPS, 14], [J.CHEST, 28], [J.HEAD, 8], [J.HIPN, 5], [J.HIPT, 5], [J.KNEEN, 9], [J.KNEET, 9], [J.ANKN, 4], [J.ANKT, 4], [J.ELBN, 4], [J.ELBT, 4], [J.HANDN, 3], [J.HANDT, 3]];
const weight = (j) => { const c = [0, 0, 0]; for (const [i, m] of MASS) for (let k = 0; k < 3; k++) c[k] += j[i * 3 + k] * m / 100; return c; };
const yaw = (j, a, t) => Math.atan2(Math.abs(j[t * 3 + 2] - j[a * 3 + 2]), j[t * 3] - j[a * 3]) * 180 / Math.PI; // of a foot, off the nose

both('the weight stays over the board and on the front foot, in either stance and in switch', () => {
  for (const stance of [1, -1]) for (const fakie of [false, true]) for (const [what, o, off] of [['ride', {}, 0.06], ['tuck', { tuck: 1 }, 0.09], ['low', { low: 1 }, 0.09], ['tall', { airbrake: 1 }, 0.06], ['heel', slides(0, -1), 0.14], ['toe', slides(0, 1), 0.14], ['heel squat', slides(1, -1), 0.14], ['toe squat', slides(1, 1), 0.14]]) {
    const flip = stance * (fakie ? -1 : 1), c = weight(settle({ ...o, stance, fakie, slide: (o.slide || 0) * flip, sh: (o.sh || 0) * flip })), ahead = c[0] * (fakie ? -1 : 1);
    assert.ok(Math.abs(c[2]) < off, `${what}: ${c[2].toFixed(3)} off the side`); assert.ok(ahead > -0.02 && ahead < 0.16, `${what}: ${ahead.toFixed(3)} ahead of the middle`);
  }
});

both('the front foot stands at 45 degrees; the back one is straight across for heels and turns to 25 on the toes', () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 3, `${what}: ${a.toFixed(1)}, not ${b}`);
  for (const o of [{}, { tuck: 1 }, { low: 1 }, slides(0, 1), slides(0, -1), slides(1, 1), slides(2, -1)]) near(yaw(settle(o), J.ANKN, J.TOEN), 45, 'front');
  near(yaw(settle(slides(0, -1)), J.ANKT, J.TOET), 90, 'heelside'); near(yaw(settle(slides(0, 1, { slide: -1.4 })), J.ANKT, J.TOET), 25, 'toeside, right round');
  const some = yaw(settle(slides(0, 1, { slide: -0.42 })), J.ANKT, J.TOET); assert.ok(some > 38 && some < 50, `toeside, just open: ${some}`);
  const sw = settle(slides(0, -1, { slide: -1.1, fakie: true })); near(180 - yaw(sw, J.ANKT, J.TOET), 45, 'the tail foot leads in switch'); near(yaw(sw, J.ANKN, J.TOEN), 90, 'and the nose foot goes across');
});

both('the knees take a bump: the board moves, the hips and head hardly do', () => {
  const mem = createRig(); let lo = 9, hi = -9, bl = 9, bh = -9;
  for (let i = 0; i < 240; i++) { const y = i < 60 ? 0 : 0.05 * Math.sin((i - 60) / 60 * 2 * Math.PI * 2.5), p = body({ y }); stepRig(mem, p, 'ride', 1 / 60); if (i > 120) { const h = y + mem.j[J.HEAD * 3 + 1]; lo = Math.min(lo, h); hi = Math.max(hi, h); bl = Math.min(bl, y); bh = Math.max(bh, y); } }
  assert.ok(hi - lo < (bh - bl) * 0.6, `head moved ${(hi - lo).toFixed(3)} for a board that moved ${(bh - bl).toFixed(3)}`);
});

both('arms are quiet when riding, and out in a T to brake on the wind', () => {
  const ride = settle({}), t = settle({ airbrake: 1 }), some = settle({ airbrake: 0.5 }), wide = (j) => dist(at(j, J.HANDN), at(j, J.HANDT)), hand = (j) => (j[J.HANDN * 3 + 1] + j[J.HANDT * 3 + 1]) / 2;
  assert.ok(wide(ride) < 0.75 && hand(ride) < ride[J.CHEST * 3 + 1] - 0.3); assert.ok(wide(t) > 1.35 && Math.abs(hand(t) - t[J.CHEST * 3 + 1]) < 0.12, `${wide(t)} wide`);
  assert.ok(wide(some) > wide(ride) + 0.1 && wide(some) < wide(t) - 0.1); assert.ok(t[J.HEAD * 3 + 1] > ride[J.HEAD * 3 + 1] + 0.04, 'taller');
});

/* a person standing straight, arms hanging; hand: where the nose-side hand is, from the shoulder: [out to its side, up, forward]; elb: the same for the elbow */
function person(stance, elb, hand) {
  const j = new Float32Array(JOINTS * 3), put = (i, x, y, z) => j.set([x, y, -z * stance], i * 3);
  put(J.HIPS, 0, 0.9, 0); put(J.CHEST, 0, 1.38, 0); for (const [s, hip, knee, ank, sh, el, ha] of [[1, J.HIPN, J.KNEEN, J.ANKN, J.SHN, J.ELBN, J.HANDN], [-1, J.HIPT, J.KNEET, J.ANKT, J.SHT, J.ELBT, J.HANDT]]) {
    put(hip, 0.1 * s, 0.9, 0); put(knee, 0.1 * s, 0.47, 0.05); put(ank, 0.1 * s, 0.04, 0); put(sh, 0.19 * s, 1.38, 0); put(el, (0.19 + elb[0]) * s, 1.38 + elb[1], elb[2]); put(ha, (0.19 + hand[0]) * s, 1.38 + hand[1], hand[2]);
  }
  return j;
}
const HANG = [0, -0.29, 0], named = (o) => Object.keys(o).join(', ');

both('the joint limits know what an arm can do', () => {
  for (const stance of [1, -1]) {
    for (const [what, e, h] of [['forearm forward', HANG, [0, -0.29, 0.28]], ['hand on the belly', HANG, [-0.27, -0.29, 0.05]], ['hands on the small of the back', [0.14, -0.23, -0.1], [-0.12, -0.33, -0.12]], ['a T', [0.29, 0, 0], [0.57, 0, 0]], ['a throw', [0.29, 0, 0], [0.29, 0.28, 0]]]) assert.deepEqual(strain(person(stance, e, h), stance), {}, what);
    for (const [what, e, h] of [['an elbow folded backward', HANG, [0, -0.29, -0.28]], ['forearm backward from a T', [0.29, 0, 0], [0.29, 0, -0.28]], ['arm straight back', [0, -0.05, -0.285], [0, -0.1, -0.56]]]) { const v = named(strain(person(stance, e, h), stance)); assert.match(v, /armN/, what); assert.match(v, /armT/, what); }
  }
});

both('no pose, no change from one to another, and no spin bends a joint past what a person can do', () => {
  const all = { ride: {}, tuck: { tuck: 1 }, half: { tuck: 0.5 }, low: { low: 1 }, rise: { light: 1 }, tee: { airbrake: 1 }, carve: { lean: 0.4 }, push: { kick: 0.5, foot: -1 }, air: { state: STATE.AIR, air: 1 }, indy: { state: STATE.AIR, air: 1, grab: 10 }, melon: { state: STATE.AIR, air: 1, grab: 11 }, tail: { state: STATE.AIR, air: 1, grab: 13 }, stopped: { state: STATE.STOPPED, speed: 0 } };
  for (const side of [1, -1]) for (let style = 0; style < 3; style++) for (const holdT of [40, 130]) all[`slide ${side} ${style} ${holdT}`] = slides(style, side, { holdT });
  const worst = (j, stance, most, what) => { const v = strain(j, stance); for (const k in v) assert.ok(v[k] <= most, `${what}: ${k} by ${v[k]} degrees`); };
  const run = (mem, o, stance, fakie, n, each) => { const f = stance * (fakie ? -1 : 1), p = body({ ...o, stance, fakie, slide: (o.slide || 0) * f, sh: (o.sh || 0) * f, lean: (o.lean || 0) * f }); for (let i = 0; i < n; i++) { stepRig(mem, p, poseName(p, p.speed), 1 / 60); each?.(i); } };
  for (const [stance, fakie] of [[1, false], [-1, true]]) for (const a in all) { const held = createRig(); run(held, all[a], stance, fakie, 90); worst(held.j, stance, 6, a); for (const b in all) { if (all[a].grab && all[b].grab) continue; /* one grab to a jump */ const mem = structuredClone(held); run(mem, all[b], stance, fakie, 24, (i) => { if (i % 3 === 0) worst(mem.j, stance, 20, `${a} to ${b}, frame ${i}`); }); } }
  for (const until of [60, 95]) for (const d of [1, -1]) { const b = createBody(world, 'skater'), mem = createRig(); b.place(0, 0, 0, 10); for (let i = 0; i < 170; i++) { b.step({ steer: Math.round((i < until ? flick(i, d) : 0) * 127), thr: 0, btn: i >= 38 && i < 46 ? BTN.SLIDE : 0 }, { tick: i, wetMinute: 0 }); stepRig(mem, b.s, poseName(b.s, b.s.speed), 1 / 60); worst(mem.j, 1, 15, `spin, tick ${i}`); } }
});

both('in the tuck the hands rest behind the back, on the body', () => {
  for (const stance of [1, -1]) {
    const j = settle({ tuck: 1, stance }), hips = at(j, J.HIPS), chest = at(j, J.CHEST), up = chest.map((v, i) => (v - hips[i]) / BONE.spine), out = [0, 1, 2].map((i) => j[J.SHN * 3 + i] - j[J.SHT * 3 + i]);
    const front = [up[1] * out[2] - up[2] * out[1], up[2] * out[0] - up[0] * out[2], up[0] * out[1] - up[1] * out[0]].map((v) => v * stance / Math.hypot(...out));
    for (const h of [J.HANDN, J.HANDT]) { const d = at(j, h).map((v, i) => v - hips[i]), back = -d.reduce((s, v, i) => s + v * front[i], 0); assert.ok(back > 0.03 && back < 0.25, `hand ${back.toFixed(2)} behind the back`); }
    assert.ok(dist(at(j, J.HANDN), at(j, J.HANDT)) < 0.3, 'hands together'); assert.deepEqual(strain(j, stance), {});
  }
});

both('a fall stays near the simulated body, above the road, with whole bones, whoever falls', () => {
  const K = 1.06, ground = (x) => -0.12 * x;
  for (let seed = 0; seed < 12; seed++) for (const fps of [60, 24]) {
    const v = 2 + seed * 1.6, j = Float32Array.from(settle(seed % 2 ? slides(0, 1) : {}), (c) => c * K), sim = { x: 0, z: 0, vx: v, vz: 0 }, f = startFall(j, { x: v, y: 0, z: 0 }, K, seed); let upright = 0, flat = 9;
    for (let t = 0; t < 1.05; t += 1 / fps) {
      sim.vx = Math.max(0, sim.vx - 7 / fps); sim.x += sim.vx / fps; stepFall(f, sim, j, ground, 1 / fps);
      assert.ok(f.at.every(Number.isFinite)); assert.ok(Math.hypot(f.at[0] - sim.x, f.at[2] - sim.z) <= FALL.leash * K + 0.01);
      for (let i = 0; i < JOINTS; i++) assert.ok(f.at[i * 3 + 1] > ground(f.at[i * 3]) - 0.12, `joint ${i} under the road by ${ground(f.at[i * 3]) - f.at[i * 3 + 1]}`);
      if (Math.round(t * fps) % 4 === 0) { const drawn = Float32Array.from(f.at); tameLimbs(drawn, 1); const v = strain(drawn, 1); for (const k in v) assert.ok(v[k] < 25, `falling: ${k} by ${v[k]}`); assert.ok(Math.abs(waist(drawn)) < LIMIT.waist + 1); }
      const high = f.at[J.HEAD * 3 + 1] - ground(f.at[J.HEAD * 3]); if (t < 0.15) upright = high; else flat = Math.min(flat, high);
    }
    assert.ok(upright > 1, `still up at first, ${upright}`); assert.ok(flat < 0.6, `down in the end, ${flat}`);
    assert.ok(Math.abs(dist(at(f.at, J.HIPN), at(f.at, J.KNEEN)) - BONE.thigh * K) < 0.08);
  }
});

both('one scale carries a slide from standing to squat to hand down and back, without a jump', () => {
  for (const [sit, want] of [[0, 'stand'], [1, 'squat'], [2, 'glove']]) assert.equal(slideStyle(body({ sit, holdT: 10 }))[want], 1);
  for (const side of [1, -1]) for (const stance of [1, -1]) {
    const slide = -side * stance * 1.1, mem = createRig(), at = (sit) => body({ stance, state: STATE.SLIDE, slide, sh: slide * 0.5, sit, wt: Math.sign(slide) * 0.8, holdT: 40 });
    for (let i = 0; i < 120; i++) stepRig(mem, at(2), 'slide', 1 / 60);
    const hand = () => Math.min(mem.j[J.HANDN * 3 + 1], mem.j[J.HANDT * 3 + 1]), head = () => mem.j[J.HEAD * 3 + 1], low = head(); assert.ok(hand() < 0.12, `hand down ${hand()}`);
    let last = Float32Array.from(mem.j), most = 0; const run = (from, to) => { for (let i = 0; i < 60; i++) { stepRig(mem, at(from + (to - from) * Math.min(1, i / 18)), 'slide', 1 / 60); for (let k = 0; k < JOINTS; k++) most = Math.max(most, Math.hypot(mem.j[k * 3] - last[k * 3], mem.j[k * 3 + 1] - last[k * 3 + 1], mem.j[k * 3 + 2] - last[k * 3 + 2])); last = Float32Array.from(mem.j); } };
    run(2, 0); assert.ok(head() > low + 0.4 && hand() > 0.5, 'up to standing'); run(0, 2); assert.ok(Math.abs(head() - low) < 0.06 && hand() < 0.12, 'and back down'); assert.ok(most < 0.16, `no joint jumps, ${most}`);
  }
});

both('the weight goes first: the hips are off to the side before the board turns', () => {
  for (const stance of [1, -1]) for (const way of [1, -1]) {
    const hips = (wt) => { const mem = createRig(); for (let i = 0; i < 40; i++) stepRig(mem, body({ stance, wt, sh: 0, slide: 0 }), 'ride', 1 / 60); return mem.j[J.HIPS * 3 + 2]; };
    const moved = (hips(way) - hips(0)) * way; assert.ok(moved > 0.05 && moved < 0.25, `stance ${stance} way ${way}: ${moved}`); // the board's right is where a slide > 0 hangs the weight
  }
});

both('a calm start stays quiet where a built-up one throws the arms and the body up', () => {
  const start = (built) => { const mem = createRig(); let arms = 0; for (let i = 0; i < 50; i++) {
    const t = Math.min(1, Math.max(0, (i - 20) / (built ? 10 : 28))), sh = built ? -0.9 + 1.6 * t : 0.45 * t, was = built ? -0.9 + 1.6 * Math.max(0, t - 0.1) : sh, light = built ? Math.sin(Math.PI * t) : 0;
    stepRig(mem, body({ slide: 0, wt: t, sh, shV: (sh - was) * 60, light }), 'ride', 1 / 60); arms = Math.max(arms, mem.j[J.HANDN * 3 + 1], mem.j[J.HANDT * 3 + 1]); } return arms; };
  assert.ok(start(true) > start(false) + 0.12, `${start(true)} against ${start(false)}`);
});

both('a push plants the foot, drives it back and brings it home; a harder one goes further, lower and higher behind', () => {
  for (const stance of [1, -1]) for (const fakie of [false, true]) {
    const eff = stance * (fakie ? -1 : 1), lead = fakie ? -1 : 1, foot = fakie ? stance : -stance, T = fakie ? [J.ANKN, J.TOEN] : [J.ANKT, J.TOET], F = fakie ? J.ANKT : J.ANKN;
    const run = (kickF, len) => {
      const mem = createRig(), r = { back: 0, low: 9, lift: 0, off: 0 }, p = (kick) => body({ stance, fakie, foot, kick, kickF, speed: 4 }); for (let i = 0; i < 60; i++) stepRig(mem, p(0), 'ride', 1 / 60);
      const still = Float32Array.from(mem.j); for (let n = 0; n < 3; n++) for (let i = 1; i < len + 8; i++) {
        const t = i < len ? i / len : 0; stepRig(mem, p(t), t ? 'push' : 'ride', 1 / 60); const j = mem.j, toe = j[T[1] * 3 + 1];
        assert.deepEqual(strain(j, stance), {}, `stance ${stance} fakie ${fakie} strength ${kickF} at ${t}`);
        if (t > PLANT + 0.12 && t < LEAVE - 0.05) { assert.ok(toe < 0.12, `on the road at ${t}: ${toe}`); assert.ok(Math.hypot(j[T[0] * 3] - j[F * 3], j[T[0] * 3 + 2] - j[F * 3 + 2]) > 0.13, 'clear of the front foot'); assert.ok((j[J.HIPS * 3] - j[F * 3]) * lead > -0.2, 'the weight is on the front foot'); }
        r.back = Math.min(r.back, j[T[0] * 3] * lead); r.low = Math.min(r.low, j[J.HIPS * 3 + 1]); if (t > LEAVE) r.lift = Math.max(r.lift, j[T[0] * 3 + 1]);
      }
      for (let i = 0; i < 40; i++) stepRig(mem, p(0), 'ride', 1 / 60); assert.ok(Math.abs(mem.j[T[0] * 3] - still[T[0] * 3]) < 0.02, 'home on the tail'); return r;
    };
    const easy = run(0.1, 26), hard = run(1, 40); assert.ok(eff && hard.back < easy.back - 0.2 && hard.low < easy.low - 0.05 && hard.lift > easy.lift + 0.05, JSON.stringify([easy, hard]));
  }
});

both('the hand on the road is the one inside the turn: front hand heelside, back hand toeside, in every stance', () => {
  for (const stance of [1, -1]) for (const fakie of [false, true]) for (const side of [1, -1]) {
    const eff = stance * (fakie ? -1 : 1), slide = -side * eff * 1.1, leads = fakie ? J.HANDT : J.HANDN, trails = fakie ? J.HANDN : J.HANDT, want = side < 0 ? leads : trails;
    for (const o of [{ sit: 2 }, { style: 2 }, { sit: 2, dab: 1 }]) { const j = settle({ state: STATE.SLIDE, stance, fakie, slide, sh: slide * 0.5, holdT: 30, ...o }), other = want === J.HANDN ? J.HANDT : J.HANDN;
      assert.ok(j[want * 3 + 1] < 0.1 && j[other * 3 + 1] > 0.4, `stance ${stance} switch ${fakie} side ${side}`); }
    // goofy going forward: a right turn (slide > 0) puts the right hand down, and the right hand is on the nose side
    if (stance > 0 && !fakie) assert.equal(want, slide > 0 ? J.HANDN : J.HANDT);
  }
});

both('low on the heels the back knee is folded down and in toward the front one', () => {
  for (const sit of [1, 2]) for (const fakie of [false, true]) {
    const eff = fakie ? -1 : 1, slide = eff * 1.1, j = settle({ state: STATE.SLIDE, fakie, slide, sh: slide * 0.5, sit, holdT: 30 }), [bk, ba, fk] = fakie ? [J.KNEEN, J.ANKN, J.KNEET] : [J.KNEET, J.ANKT, J.KNEEN], x = (n) => j[n * 3] * eff;
    assert.ok(x(bk) > x(ba) + 0.12, `knee ahead of its own foot, ${x(bk) - x(ba)}`); assert.ok(j[bk * 3 + 1] < j[fk * 3 + 1] - 0.12, 'and lower than the front knee'); assert.deepEqual(Object.values(strain(j, 1)).filter((d) => d > 6), []);
  }
  const j = settle({}); assert.ok(j[J.KNEET * 3] > j[J.ANKT * 3], 'just rolling, it points somewhat forward too');
});

both('the hardest push follows through with the leg out behind and the chest tipped against it, and anything else cuts it short', () => {
  const push = (kickF, len, after = {}, tail = 40) => { const mem = createRig(), p = (o) => body({ foot: -1, kickF, speed: 5, ...o }); let held = 0; for (let i = 0; i < 60; i++) stepRig(mem, p({}), 'ride', 1 / 60);
    for (let i = 1; i < len + tail; i++) { const o = i < len ? { kick: i / len } : { kickF: 0, ...after }, q = p(o); stepRig(mem, q, poseName(q, q.speed), 1 / 60); const j = mem.j; assert.ok(Object.values(strain(j, 1)).every((d) => d < 12), JSON.stringify(strain(j, 1)));
      if (j[J.ANKT * 3 + 1] > 0.45 && j[J.HIPS * 3] - j[J.ANKT * 3] > 0.55 && j[J.CHEST * 3] - j[J.HIPS * 3] > 0.3) held++; } return { held, j: mem.j }; };
  const hard = push(1, 40), free = push(1, 40, { state: STATE.SLIDE, slide: 1, sh: 0.5, sit: 0 }, 12); assert.ok(hard.held > 12 && hard.held < 32, `held for ${hard.held} frames`); assert.equal(push(0.6, 34).held, 0); assert.equal(push(0.1, 26).held, 0);
  assert.ok(Math.abs(hard.j[J.ANKT * 3] + 0.24) < 0.04 && hard.j[J.ANKT * 3 + 1] < 0.25, 'and then home'); assert.ok(free.j[J.ANKT * 3 + 1] < 0.3 && free.j[J.ANKT * 3] > -0.4, 'a slide has both feet down within 0.2 s');
  // riding: elbows bent, hands in front and near the body, not touching it
  const j = settle({}); for (const [a, b, c] of [[J.SHN, J.ELBN, J.HANDN], [J.SHT, J.ELBT, J.HANDT]]) { const reach = dist(at(j, a), at(j, c)); assert.ok(reach < 0.46 && reach > 0.25, `bent, ${reach}`); assert.ok(dist(at(j, b), at(j, a)) > 0.2); }
});

both('between standing tall and the tuck every height is its own, and going through them nothing jumps', () => {
  for (const stance of [1, -1]) {
    const heights = [-0.6, 0, 0.15, 0.3, 0.45, 0.6, 0.77, 0.95].map((low) => settle({ low, tuck: Math.min(1, Math.max(0, (low - 0.6) / 0.35)), stance })), head = heights.map((j) => j[J.HEAD * 3 + 1]), ahead = heights.map((j) => j[J.CHEST * 3] - j[J.HIPS * 3]);
    for (let i = 1; i < head.length; i++) assert.ok(head[i] < head[i - 1] - 0.03, `each lower than the last: ${head.map((h) => h.toFixed(2))}`); assert.ok(ahead[3] > ahead[1] + 0.1, 'leaning forward');
    for (let i = 1; i < 6; i++) { assert.ok(inFront(heights[i]) * stance > 0, 'hands in front until the tuck'); assert.deepEqual(strain(heights[i], stance), {}); }
    const mem = createRig(); let last = null, most = 0; for (let i = 0; i < 240; i++) { const low = i < 60 ? 0 : 0.5 - 0.5 * Math.cos((i - 60) / 45 * Math.PI), p = body({ low, tuck: Math.min(1, Math.max(0, (low - 0.6) / 0.35)), stance }); stepRig(mem, p, poseName(p, p.speed), 1 / 60); if (last) for (let k = 0; k < JOINTS; k++) most = Math.max(most, dist(at(mem.j, k), at(last, k))); last = Float32Array.from(mem.j); }
    assert.ok(most < 0.17, `no joint jumps, ${most}`);
  }
});

both('a kick grows while the swipe goes on: it never runs backward, and ends as deep as one that was hard from the start', () => {
  const go = (force) => { const mem = createRig(), p = (o) => body({ foot: -1, speed: 4, ...o }); let kick = 0, back = 0, phase = 0, n = 0; for (let i = 0; i < 60; i++) stepRig(mem, p({}), 'ride', 1 / 60);
    while (kick < 1) { const f = force(kick); kick += 1 / (20 + 31 * f); n++; if (kick >= 1) break; stepRig(mem, p({ kick, kickF: f }), 'push', 1 / 60); assert.ok(mem.phase >= phase, 'forward only'); phase = mem.phase; back = Math.min(back, mem.j[J.ANKT * 3]); } return { back, n }; };
  const soft = go(() => 0), hard = go(() => 1), grown = go((k) => Math.min(1, k / 0.4)); assert.ok(soft.n < 25 && hard.n > 45); assert.ok(hard.back < soft.back - 0.35, `${hard.back} ${soft.back}`); assert.ok(Math.abs(grown.back - hard.back) < 0.08, `${grown.back} ${hard.back}`);
});
