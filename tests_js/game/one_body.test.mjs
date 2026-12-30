// One body for the physics and the drawing (player2.js, biomech.js, pose.js): what the player sees is what the board feels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { BTN } from '../../site/v3/game/core/const.js';
import { J } from '../../site/v3/game/render/rig.js';

const DEG = 180 / Math.PI, STATE_BAIL = 4;
function hill(grade = 0.07) {
  const ny = 1 / Math.hypot(1, grade);
  return { minute: 0, surface: (x, z, a, b, o) => Object.assign(o, { y: -x * grade, nx: grade * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
}
/** A thumb: goes to `up` px above its start and, from `at` ms, `set` px one way, then `px` the other. see(body, ms) after every tick. */
function swipe({ board = 'ryan_zm1', v = 13, stance = 1, dir = 1, up = 0, px = 110, set = 25, at = 200, held = 1400, ms = 2900, skill = 0.55 }, see) {
  const b = createBody(hill(), 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); b.setPreset(board); b.s.skill = skill; b.s.stance = th.stance = stance; b.place(0, 0, 0, v);
  th.size(390, 844, 590, 1); th.down(1, 195, 700 - up, 0); let lifted = false;
  for (let t = 1000 / 60; t < ms; t += 1000 / 60) {
    const back = -set * Math.min(1, Math.max(0, (t - at) / 150)), x = back + (px - back) * Math.min(1, Math.max(0, (t - at - 400) / 90));
    if (t < at + 400 + held) th.move(1, 195 + dir * x, 700 - up, t); else if (!lifted) { lifted = true; th.up(1, t); }
    th.feel(false, b.s.on); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); see(b, t);
  }
  return b;
}
const RIDES = ['ryan_zm1', 'freeride', 'cruiser'].flatMap((board) => [-60, 0, 80].flatMap((up) => [1, -1].flatMap((stance) => [1, -1].map((dir) => ({ board, up, stance, dir, at: `${board}, thumb ${up}, ${stance > 0 ? 'goofy' : 'regular'}, to ${dir}` })))));

test('his drawn weight is where the physics has it, to a centimetre, riding, sliding and coming back', () => {
  for (const r of RIDES) {
    const pose = createPose(), mem = { j: new Float32Array(51) }; let most = 0, n = 0;
    swipe(r, (b, t) => { pose(mem, b.s, 1 / 60, b.s.slide); if (t > 150 && b.s.bio) { most = Math.max(most, pose.facts.off); n++; } });
    assert.ok(n > 100 && most < 0.01, `${r.at}: ${(most * 100).toFixed(1)} cm off`);
  }
});

test('in a low slide on the toes the back knee stays over the board, in toward the front one', () => {
  for (const r of RIDES) {
    if (r.up < 50) continue; const pose = createPose(), mem = { j: new Float32Array(51) }; let was = null, step = 0, back = 9;
    swipe({ ...r, up: 90 }, (b, t) => {
      pose(mem, b.s, 1 / 60, b.s.slide); const k = J.KNEET * 3, now = pose.joints.slice(k, k + 3); if (t > 200 && was) step = Math.max(step, Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]));
      if (Math.abs(b.s.slide) > 0.6) back = Math.min(back, now[0] - pose.joints[J.ANKT * 3]); was = now;
    });
    assert.ok(back > 0, `${r.at}: the knee is ${(-back * 100).toFixed(0)} cm behind the foot`); assert.ok(step < 0.06, `${r.at}: jumps ${(step * 100).toFixed(0)} cm in one frame`);
  }
});

test('a clip of him, or a friend online, has the same body: everything the drawing reads of the physics is in the figure', () => {
  let far = 0, n = 0, off = 0;
  for (const r of RIDES) {
    if (r.stance < 0) continue; const pose = createPose(), mem = { j: new Float32Array(51) }, clip = { j: new Float32Array(51) }, c = {};
    swipe(r, (b, t) => {
      pose(mem, b.s, 1 / 60, b.s.slide); Object.assign(c, b.s, { figure: Float32Array.from(b.s.figure), bio: null, body: null }); dress(c); c.body(clip, c, 1 / 60, c.slide); if (t < 150 || b.s.state === STATE_BAIL) return;
      const hips = Math.hypot(...[0, 1, 2].map((i) => mem.j[J.HIPS * 3 + i] - clip.j[J.HIPS * 3 + i])); far = Math.max(far, hips); n++; if (hips > 0.02) off++;
    });
  }
  assert.ok(off < 0.02 * n, `${off} of ${n} frames with the hips more than 2 cm away, most ${(far * 100).toFixed(0)} cm`);
});

test('a small swing the other way first (a pre-carve) makes a swipe slide that is too slow on its own; a big one does not kill the slide', () => {
  const slid = (set, px, ms) => {
    let n = 0, all = 0;
    for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const v of [10, 14]) for (const dir of [1, -1]) {
      const b = createBody(hill(), 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); b.setPreset(board); b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, 195, 690, 0); let most = 0;
      for (let t = 1000 / 60; t < 1900; t += 1000 / 60) {
        const back = -set * Math.min(1, Math.max(0, (t - 200) / 200)), x = back + (px - back) * Math.min(1, Math.max(0, (t - 600) / ms));
        th.feel(false, b.s.on); th.move(1, 195 + dir * x, 690, t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); most = Math.max(most, b.s.slide * dir);
      }
      all++; if (most > 0.5) n++;
    }
    return n / all;
  };
  assert.ok(slid(0, 70, 120) < 0.2, 'slow, straight over'); assert.ok(slid(35, 70, 120) > 0.8, 'slow, after a small swing'); assert.ok(slid(50, 100, 120) > 0.8, 'quick, after a big swing');
});

test('a pre-carve loosens the board: after a short swing the other way a weaker kick slides', () => {
  const most = (board, v, lean, kick, dir, flick) => {
    const b = createBody(hill(0.08), 'skater'), still = { leanTarget: 0, heightTarget: 0.55, foreAftTarget: 0, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: 0, push: 0 }; b.setPreset(board); b.s.skill = 0.7; b.place(0, 0, 0, v); let far = 0;
    for (let t = 0; t < 127; t++) { const u = t - 32, l = dir * (u >= 0 ? lean : t >= 20 ? flick : 0); b.step({ steer: Math.round(l * 127), thr: 0, btn: u >= 0 ? BTN.SLIDE : 0, intent: { ...still, leanTarget: l, kickUrgency: u >= 0 && u < 8 ? kick : 0 } }, {}); if (u >= 0) far = Math.max(far, b.s.slide * dir * DEG); }
    return far;
  };
  let straight = 0, after = 0, n = 0; // of kicks from 0.12 to 0.52
  for (const [board, v] of [['ryan_zm1', 9], ['ryan_zm1', 13], ['freeride', 11], ['cruiser', 10]]) for (const dir of [1, -1]) {
    for (let kick = 0.12; kick < 0.54; kick += 0.04) { n++; straight += most(board, v, 0.6, kick, dir, 0) > 20; after += most(board, v, 0.6, kick, dir, -0.6) > 25; }
    const hard = most(board, v, 0.6, 0.8, dir, 0); assert.ok(hard > 25, `${board}, ${v} m/s: a hard kick slides from straight, ${hard.toFixed(0)}`);
  }
  assert.ok(after >= straight * 1.15 && straight < 0.5 * n, `of ${n} kicks ${straight} slide from straight, ${after} after the swing`);
});

test('a glove-down slide is a reliable move: on every board, low and lower, at any speed he gets into it without losing his balance, and hardly ever a warning', () => {
  let warned = 0, n = 0;
  for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const up of [45, 65, 85]) for (const v of [7, 11, 15, 19]) for (const dir of [1, -1]) {
    let run = 0, longest = 0, most = 0, flash = false;
    swipe({ board, up, v, dir, set: 0, px: 112, held: 900, ms: 2600 }, (b, t) => { const r = b.sim.bio.s; if (t > 600) { run = b.s.speed > 4.5 && Math.max(Math.abs(r.tipLat), Math.abs(r.tipLon)) > 1 ? run + 1 : 0; longest = Math.max(longest, run); most = Math.max(most, b.s.slide * dir * DEG); if (b.s.wobble > 0.4) flash = true; } });
    n++; if (flash) warned++; assert.ok(longest <= 12 && most > 35 && most < 95, `${board}, thumb ${up}, ${v} m/s, to ${dir}: ${longest} ticks past his balance, ${most.toFixed(0)} degrees`);
  }
  assert.ok(warned <= 0.15 * n, `a warning in ${warned} of ${n}`);
});

test('the full circle: SLIDE, TRICK and BOOST together in a slide bring him all the way round, often enough and never much further', () => {
  let full = 0, n = 0;
  for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const v of [10, 14]) for (const dir of [1, -1]) {
    const b = createBody(hill(), 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); b.setPreset(board); b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, 195, 640, 0); let turned = 0, up = false;
    for (let t = 1000 / 60; t < 5000; t += 1000 / 60) {
      const x = t > 600 ? 110 * Math.min(1, (t - 600) / 80) : t > 200 ? -30 : 0, was = b.sim.s.psi; let go = false; if (t < 900) th.move(1, 195 + dir * x, 640, t); else if (!up) { up = go = true; th.up(1, t); }
      th.feel(false, b.s.on); const i = th.read(t); b.step({ steer: go ? 127 * dir : i.steer, thr: i.thr, btn: go ? BTN.SLIDE | BTN.TRICK | BTN.BOOST : i.btn, intent: th.intent(t, b.s.speed) }, {});
      turned += Math.atan2(Math.sin(b.sim.s.psi - was), Math.cos(b.sim.s.psi - was));
    }
    n++; if (Math.abs(turned) > 5) full++; assert.ok(Math.abs(turned) < 7.5, `${board}, ${v} m/s, to ${dir}: ${(turned * DEG).toFixed(0)} degrees`);
  }
  assert.ok(full >= 0.4 * n, `${full} of ${n} all the way`);
});

test('after an ollie his hips come over to the simulated weight without a jump, and a swipe made in the air slides once he has taken up the landing', () => {
  for (const dir of [1, -1]) {
    const b = createBody(hill(), 'skater'), mem = { j: new Float32Array(51) }, pg = {}, still = { leanTarget: 0, heightTarget: 0.55, foreAftTarget: 0.14, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: 0, push: 0 };
    b.place(0, 0, 0, 8); let was = null, step = 0, flew = 0, slid = 0, down = 0;
    for (let t = 0; t < 170; t++) {
      const swiped = flew > 25; // a tenth of a second before the wheels are down
      const it = swiped ? { ...still, leanTarget: 0.7 * dir, kickUrgency: down ? 0 : 0.9 } : still;
      b.step({ steer: Math.round(it.leanTarget * 127), thr: 0, btn: (t > 20 && t < 40 ? BTN.JUMP : 0) | (swiped ? BTN.SLIDE : 0), intent: it }, {});
      if (b.s.air > 0) flew++; else if (flew > 12) { down++; slid = Math.max(slid, b.s.slide * dir * DEG); }
      Object.assign(pg, b.s); pg.figure = Float32Array.from(b.s.figure); dress(pg); pg.ownBody(mem, pg, 1 / 60, pg.slide); const h = Array.from(mem.j.slice(J.HIPS * 3, J.HIPS * 3 + 3));
      if (was && t > 5 && down < 30) step = Math.max(step, Math.hypot(h[0] - was[0], h[1] - was[1], h[2] - was[2])); was = h;
    }
    assert.ok(flew > 12, `he flew ${flew} ticks`);
    assert.ok(step < 0.07, `his hips move ${(step * 100).toFixed(1)} cm in one frame`); assert.ok(slid > 25, `to ${dir}: the board comes round ${slid.toFixed(0)} degrees`);
  }
});
