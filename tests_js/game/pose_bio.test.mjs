import test from 'node:test';
import assert from 'node:assert/strict';
import { createPose } from '../../site/v3/game/render/pose.js';
import { J } from '../../site/v3/game/render/rig.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { freshWish, readWish, sense } from '../../site/v3/game/skater/slide_sense.js';
import { ZERO_INTENT } from '../../site/v3/game/skater/biomech.js';
import { PRESETS, mountBoard } from '../../site/v3/game/skater/hardware.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { hardwareForGear, FRESH } from '../../site/v3/game/open/gear.js';

const hill = { y: () => 200, at: () => ({ y: 200, gx: -0.09, gz: 0, lift: 0 }), halfW: 500 };

test('upgraded pose.js directly consumes sim2 p.bio across tuck, airbrake, carve, and glove-down without leg hyper-extension', () => {
  const sim = createSim2(hill, { hardware: PRESETS.ryan_zm1 });
  const pose = createPose();
  const mem = { j: new Float32Array(51) };
  const frame = {};

  const runPhase = (intent, ticks) => {
    let maxShort = 0;
    for (let t = 0; t < ticks; t++) {
      sim.stepIntent(intent);
      sim.show(frame);
      pose(mem, frame, 1 / 60, frame.slide);
      maxShort = Math.max(maxShort, pose.facts.short);
    }
    return {
      hipY: mem.j[J.HIPS * 3 + 1],
      headY: mem.j[J.HEAD * 3 + 1],
      handN: [mem.j[J.HANDN * 3], mem.j[J.HANDN * 3 + 1], mem.j[J.HANDN * 3 + 2]],
      handT: [mem.j[J.HANDT * 3], mem.j[J.HANDT * 3 + 1], mem.j[J.HANDT * 3 + 2]],
      maxShort,
    };
  };

  sim.place(0, 0, 0, 15);
  const tuck = runPhase({ ...ZERO_INTENT, heightTarget: 0.04, foreAftTarget: 0.45 }, 50);
  const airbrake = runPhase({ ...ZERO_INTENT, heightTarget: 1.0, foreAftTarget: -0.1 }, 50);
  const glove = runPhase({ ...ZERO_INTENT, leanTarget: 0.96, heightTarget: 0.05, gloveIntent: 1.0 }, 70);

  assert.ok(tuck.hipY < airbrake.hipY - 0.25, `tuck hipY (${tuck.hipY.toFixed(2)}) must be much lower than airbrake (${airbrake.hipY.toFixed(2)})`);
  assert.ok(tuck.headY < airbrake.headY - 0.35, `tuck headY (${tuck.headY.toFixed(2)}) must be much lower than airbrake (${airbrake.headY.toFixed(2)})`);
  assert.ok(Math.min(glove.handN[1], glove.handT[1]) < 0.22, `glove-down should place inside hand near road (got ${Math.min(glove.handN[1], glove.handT[1]).toFixed(2)}m)`);
  assert.ok(tuck.maxShort < 0.015 && airbrake.maxShort < 0.015 && glove.maxShort < 0.015,
    `post-spring leg projection must prevent hyper-extension (short: ${tuck.maxShort.toFixed(4)}, ${airbrake.maxShort.toFixed(4)}, ${glove.maxShort.toFixed(4)})`);
});

test('phone one-thumb intent() maps continuously to sim2 PoseIntent (carve, tuck, airbrake, flick kick) and gear.hardwareForGear() maps presets', () => {
  const th = createThumb({ rise: true });
  th.size(390, 844, 675);
  th.down(1, 195, 760, 0);
  // Forward -> deep tuck
  th.move(1, 195, 690, 60);
  const tuckIn = th.intent(60, 14);
  assert.ok(tuckIn.heightTarget < 0.2, `thumb forward should drop into tuck, got h=${tuckIn.heightTarget.toFixed(2)}`);
  // Fast lateral swipe -> high leanTarget + continuous kickUrgency (no SLIDE toggle!)
  th.move(1, 280, 725, 110);
  const flickIn = th.intent(110, 14);
  assert.ok(flickIn.leanTarget > 0.7 && flickIn.kickUrgency > 0.4, `fast swipe should raise lean (${flickIn.leanTarget.toFixed(2)}) and kick (${flickIn.kickUrgency.toFixed(2)})`);
  // Pull straight back -> upright airbrake
  th.move(1, 195, 835, 250);
  const brakeIn = th.intent(250, 14);
  assert.ok(brakeIn.heightTarget > 0.9, `thumb back should stand tall into airbrake, got h=${brakeIn.heightTarget.toFixed(2)}`);

  // Gear UI -> full hardware specs
  const raceHw = mountBoard(hardwareForGear({ ...FRESH, board: 'race', trucks: 0.5, rebound: 0.7 }, 0.15));
  const cruiserHw = mountBoard(hardwareForGear({ ...FRESH, board: 'plain', trucks: 0.2, rebound: 0.4 }, 0.75));
  assert.ok(raceHw.front.angleDeg === 55 && raceHw.rear.angleDeg === 20);
  assert.ok(cruiserHw.front.angleDeg === 50 && cruiserHw.rear.angleDeg === 50);
  assert.ok(raceHw.wheel.muPeak > cruiserHw.wheel.muPeak, 'grippy race wheels must have higher peak mu than slidy cruiser');
  const adrienHw = mountBoard(hardwareForGear({ ...FRESH, realPreset: 'adrien_ap1' }));
  assert.equal(adrienHw.id, 'adrien_ap1');
});

// One slide asked for by the thumb out of a small turn the other way, and held for more than a second. `wet(t)` changes the road under him; `see(t, board, body)` after every tick.
function heldSlide({ skill, side = 1, switched = false, wet = () => 0, see = () => {}, pose = null }) {
  const road = { y: (x) => -0.08 * x, slope: () => -0.08 }, sim = createSim2(road, { hardware: PRESETS.ryan_zm1 }), wish = freshWish(), frame = {}, mem = { j: new Float32Array(51) };
  sim.bio.cfg.skill = skill; sim.place(0, 0, 0, 16); if (switched) { sim.s.psi = Math.PI; sim.s.fakie = true; }
  for (let t = 0; t < 110; t++) {
    const lean = side * (t < 12 ? -0.4 * t / 12 : Math.min(0.85, -0.4 + (t - 12) / 7)), kick = t > 14 && t < 26 ? 0.8 : 0;
    const plain = { ...ZERO_INTENT, leanTarget: lean, heightTarget: 0.45, kickUrgency: kick, twistTarget: -side * kick * 0.85 };
    sim.stepIntent(sense(plain, readWish(wish, plain, sim.s.speed), sim.bio.s, sim.s), { wet: wet(t) });
    if (pose) { sim.show(frame); pose(mem, frame, 1 / 60, frame.slide); }
    see(t, sim.s, sim.bio.s, mem.j);
  }
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

test('in a slide he leans back into the hill as far as the wheels brake, and a new rider hangs further downhill', () => {
  const off = [0, 1].map((skill) => {
    const lean = [], err = [];
    heldSlide({ skill, see: (t, b, r) => { if (t > 40 && Math.abs(b.slide) > 0.6) { lean.push(r.thetaLon); err.push(r.lonErr); } } });
    assert.ok(lean.length > 20, `the slide should hold (${lean.length} ticks)`);
    if (skill) { assert.ok(mean(lean) < -0.26, `leans back ${mean(lean).toFixed(2)} rad`); assert.ok(Math.abs(mean(err)) < 0.12, `near his balance point (${mean(err).toFixed(2)})`); }
    return mean(err);
  });
  assert.ok(off[0] > off[1] + 0.03, `skill 0 is further downhill (${off[0].toFixed(2)}) than skill 1 (${off[1].toFixed(2)})`);
});

test('when the road grabs in a slide he goes downhill, when it lets go he drops into the hill', () => {
  // how much further downhill of his balance point he is in the fifth of a second after the road changes than just before
  const run = (wet) => { let was = 0, now = 0; heldSlide({ skill: 0.55, wet, see: (t, b, r) => { if (t > 78 && t <= 84) was += r.lonErr / 6; else if (t > 84 && t <= 96) now += r.lonErr / 12; } }); return now - was; };
  const same = run(() => 0), grabs = run((t) => (t < 84 ? 1 : 0)), slips = run((t) => (t < 84 ? 0 : 1));
  assert.ok(grabs > same + 0.02 && slips < same - 0.02, `grabs ${grabs.toFixed(2)}, same road ${same.toFixed(2)}, lets go ${slips.toFixed(2)}`);
});

test('the drawn body sits over the uphill edge in a slide, on either side and riding switch', () => {
  for (const side of [1, -1]) for (const switched of [false, true]) {
    const up = [];
    heldSlide({ skill: 0.55, side, switched, pose: createPose(), see: (t, b, r, j) => {
      if (t < 44 || t > 74 || Math.abs(b.slide) < 0.6) return;
      const x = j[J.CHEST * 3], z = j[J.CHEST * 3 + 2], a = b.psi - b.h; // nose and right of the nose, turned into the way he travels
      up.push(-(x * Math.cos(a) - z * Math.sin(a)));
    } });
    assert.ok(up.length > 10 && mean(up) > 0.08, `side ${side}${switched ? ' switch' : ''}: chest ${mean(up).toFixed(2)} m uphill of the board (${up.length} ticks)`);
  }
});

test('low slides: no knee or other joint jumps from one frame to the next, though a leg lies almost level', () => {
  const g = 0.07, ny = 1 / Math.sqrt(1 + g * g), hill = { minute: 0, surface(x, z, a, b, o) { o.y = -x * g; o.nx = g * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
  for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const up of [50, 75]) for (const dir of [1, -1]) {
    const b = createBody(hill, 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), pose = createPose(), mem = { j: new Float32Array(51) }; let was = null, far = 0;
    b.setPreset(board); b.place(0, 0, 0, 13); th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
    for (let t = 1000 / 60; t < 2800; t += 1000 / 60) {
      if (t < 2000) th.move(1, 195 + 100 * dir * Math.min(1, Math.max(0, (t - 600) / 90)), 700 - up * Math.min(1, Math.max(0, (t - 100) / 300)), t); else th.up(1, t);
      th.feel(false, b.s.state === 2); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); pose(mem, b.s, 1 / 60, b.s.slide);
      if (was && t > 400) for (let k = 0; k < 51; k += 3) far = Math.max(far, Math.hypot(mem.j[k] - was[k], mem.j[k + 1] - was[k + 1], mem.j[k + 2] - was[k + 2]));
      was = Float32Array.from(mem.j);
    }
    assert.ok(far < 0.2, `${board}, thumb ${up}, to ${dir}: a joint moves ${far.toFixed(2)} m in one frame`);
  }
});

test('a stand-up check as he holds it: on the toes the chest comes round to the road with the back arm forward, on the heels the back arm is cocked behind him, and letting go unwinds it', () => {
  const g = 0.07, ny = 1 / Math.sqrt(1 + g * g), hill = { minute: 0, surface(x, z, a, b, o) { o.y = -x * g; o.nx = g * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
  for (const stance of [1, -1]) for (const edge of ['toes', 'heels']) {
    const dir = stance * (edge === 'heels' ? 1 : -1), b = createBody(hill, 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), pose = createPose(), mem = { j: new Float32Array(51) }, at = {};
    b.s.stance = th.stance = stance; b.place(0, 0, 0, 14); th.size(390, 844, 590, 1); th.down(1, 195, 750, 0);
    for (let k = 1; k < 212; k++) {
      const t = k * 1000 / 60, x = 195 + dir * (t < 200 ? 0 : t < 600 ? -20 * Math.min(1, (t - 200) / 200) : t < 2300 ? -20 + 120 * Math.min(1, (t - 600) / 90) : 100 * Math.max(0, 1 - (t - 2300) / 150));
      th.feel(false, b.s.state === 2); th.move(1, x, 750, t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); pose(mem, b.s, 1 / 60, b.s.slide);
      if (k !== 120 && k !== 210) continue;
      // seen from above, x the way he goes: where the chest and the toes point, degrees from there, and how far the back hand is ahead of its shoulder
      const c = Math.cos(b.s.slide), n = Math.sin(b.s.slide), point = (a) => [mem.j[a * 3] * c - mem.j[a * 3 + 2] * n, mem.j[a * 3] * n + mem.j[a * 3 + 2] * c], way = (p, q) => { const u = point(p), w = point(q); return Math.atan2(w[1] - u[1], w[0] - u[0]) * 57.3; };
      const off = (a) => Math.abs(((a + 540) % 360) - 180); at[k] = { chest: off(way(J.SHT, J.SHN) - 90 * stance), feet: off((way(J.ANKN, J.TOEN) + way(J.ANKT, J.TOET)) / 2), hand: point(J.HANDT)[0] - point(J.SHT)[0], wound: Math.abs(b.sim.bio.s.psiUpper) * 57.3, slide: Math.abs(b.s.slide) * 57.3, heels: b.s.heels };
    }
    const a = at[120], z = at[210], who = `${stance === 1 ? 'goofy' : 'regular'}, ${edge}: ${JSON.stringify(a, (q, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v)}`;
    assert.equal(a.heels, edge === 'heels', `the ride knows the edge, ${who}`); assert.ok(a.slide > 70 && a.wound > 40, `held, ${who}`);
    if (edge === 'toes') { assert.ok(a.feet > 80 && a.chest < 45, `feet up the hill, chest down it, ${who}`); assert.ok(a.hand > 0.15, `the back arm comes forward, ${who}`); }
    else { assert.ok(a.feet < 40 && a.chest < 60, `feet and chest down the hill, ${who}`); assert.ok(a.hand < -0.05, `the back arm is behind him, ${who}`); }
    assert.ok(z.wound < 28 && z.slide < 25, `unwound once he lets go, ${z.wound.toFixed(0)} degrees left with the board at ${z.slide.toFixed(0)}, ${who}`);
  }
});

test('riding switch he holds a check the same way, and looks down the road, not up it: on the toes the chest comes round to the road with the back arm forward, on the heels the back arm is cocked behind him, and letting go unwinds it', () => {
  const g = 0.07, ny = 1 / Math.sqrt(1 + g * g), hill = { minute: 0, surface(x, z, a, b, o) { o.y = -x * g; o.nx = g * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
  for (const stance of [1, -1]) for (const edge of ['toes', 'heels']) {
    const dir = -stance * (edge === 'heels' ? 1 : -1), b = createBody(hill, 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), pose = createPose(), mem = { j: new Float32Array(51) }, at = {};
    b.s.stance = th.stance = stance; b.place(0, 0, 0, 14); b.sim.s.psi = Math.PI; b.sim.s.fakie = true; th.size(390, 844, 590, 1); th.down(1, 195, 750, 0);
    for (let k = 1; k < 212; k++) {
      const t = k * 1000 / 60, x = 195 + dir * (t < 200 ? 0 : t < 600 ? -20 * Math.min(1, (t - 200) / 200) : t < 2300 ? -20 + 120 * Math.min(1, (t - 600) / 90) : 100 * Math.max(0, 1 - (t - 2300) / 150));
      th.feel(false, b.s.state === 2); th.move(1, x, 750, t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); pose(mem, b.s, 1 / 60, b.s.slide);
      if (k !== 120 && k !== 210) continue;
      // seen from above, x the way he goes: where the chest and the toes point, degrees from there, and how far the back hand is ahead of its shoulder
      const turned = b.s.slide + Math.PI, c = Math.cos(turned), n = Math.sin(turned), point = (a) => [mem.j[a * 3] * c - mem.j[a * 3 + 2] * n, mem.j[a * 3] * n + mem.j[a * 3 + 2] * c], way = (p, q) => { const u = point(p), w = point(q); return Math.atan2(w[1] - u[1], w[0] - u[0]) * 57.3; };
      const off = (a) => Math.abs(((a + 540) % 360) - 180); at[k] = { chest: off(way(J.SHT, J.SHN) - 90 * stance), feet: off((way(J.ANKN, J.TOEN) + way(J.ANKT, J.TOET)) / 2), hand: point(J.HANDN)[0] - point(J.SHN)[0], looks: off((turned + mem.face) * 57.3), wound: Math.abs(b.sim.bio.s.psiUpper) * 57.3, slide: Math.abs(b.s.slide) * 57.3, heels: b.s.heels };
    }
    const a = at[120], z = at[210], who = `${stance === 1 ? 'goofy' : 'regular'}, ${edge}: ${JSON.stringify(a, (q, v) => typeof v === 'number' ? Math.round(v * 100) / 100 : v)}`;
    assert.equal(a.heels, edge === 'heels', `the ride knows the edge, ${who}`); assert.ok(b.s.fakie && a.slide > 65 && a.wound > 38, `held, ${who}`); assert.ok(a.looks < 20, `looks down the road, ${who}`);
    if (edge === 'toes') { assert.ok(a.feet > 80 && a.chest < 45, `feet up the hill, chest down it, ${who}`); assert.ok(a.hand > 0.15, `the back arm comes forward, ${who}`); }
    else { assert.ok(a.feet < 40 && a.chest < 60, `feet and chest down the hill, ${who}`); assert.ok(a.hand < -0.05, `the back arm is behind him, ${who}`); }
    assert.ok(z.wound < 28 && z.slide < 25, `unwound once he lets go, ${z.wound.toFixed(0)} degrees left with the board at ${z.slide.toFixed(0)}, ${who}`);
  }
});

test('standing up or half crouched in a slide he keeps his shoulders near level: never folded over sideways with one hand at the sky', () => {
  const g = 0.08, ny = 1 / Math.sqrt(1 + g * g), hill = { minute: 0, surface(x, z, a, b, o) { o.y = -x * g; o.nx = g * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
  for (const board of ['ryan_zm1', 'cruiser']) for (const v of [12, 17]) for (const up of [-30, -60]) for (const lead of [0, -60]) for (const dir of [1, -1]) {
    const b = createBody(hill, 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), pose = createPose(), mem = { j: new Float32Array(51) };
    b.setPreset(board); b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, 195, 690 - up, 0);
    for (let k = 1; k < 120; k++) {
      const t = k * 1000 / 60, set = lead * Math.min(1, Math.max(0, (t - 200) / 200)), x = 195 + dir * (set + (100 - set) * Math.min(1, Math.max(0, (t - 600) / 90)));
      th.feel(false, b.s.state === 2); th.move(1, x, 690 - up, t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); pose(mem, b.s, 1 / 60, b.s.slide);
    }
    const off = Math.asin((mem.j[J.SHN * 3 + 1] - mem.j[J.SHT * 3 + 1]) / 0.38) * 57.3; assert.ok(b.s.state === 2 && Math.abs(off) < 38, `${board}, ${v} m/s, thumb ${up}, wound ${lead}, to ${dir}: shoulders ${off.toFixed(0)} degrees off level`);
  }
});

test('what only the simulated body needs (tipped, wound, cock) leaves the normal page’s skater as he was drawn', () => {
  const ride = (style) => { // a rider without `bio`, leaning far over and into a slide
    const pose = createPose(style), mem = { j: new Float32Array(51) }, out = [];
    for (let k = 0; k < 90; k++) { const s = Math.min(1, k / 40); pose(mem, { state: 2, stance: 1, speed: 12, push: 0.7 * s, lean: 0.7 * s, deep: 0.3, low: 0.3, turn: 0.6 * s, slide: 1.1 * s }, 1 / 60, 1.1 * s); out.push(...mem.j); }
    return out;
  };
  assert.deepEqual(ride({ tipped: 5, wound: 1, cock: 60 }), ride({}));
});

test('shoulders in a carve: near level and never a jump, on the same ride', async () => {
  const { STYLE } = await import('../../site/v3/game/render/pose.js'), { rideOf, shoot, joints } = await import('../../spikes/playgrounds/form/ride.js'), { J } = await import('../../site/v3/game/render/rig.js');
  const tilt = (f) => { const j = joints(f), a = J.SHN * 3, b = J.SHT * 3; return Math.asin((j[a + 1] - j[b + 1]) / Math.hypot(j[a] - j[b], j[a + 1] - j[b + 1], j[a + 2] - j[b + 2])) * 180 / Math.PI; };
  const hard = () => { const r = { ...rideOf('low'), mph: 9 }, p = []; for (let i = 0; i < r.seconds * 60; i++) { const t = i / 60; p.push([Math.round(i * 1000 / 60), i ? 1 : 0, Math.round(195 + 80 * Math.min(1, t / 0.3) * Math.cos(2 * Math.PI * t / 4)), 700 - 48]); } r.points = p; return r; }; // low and turning hard
  const ride = (id, square) => { const was = STYLE.square; STYLE.square = square; try { const t = shoot(id === 'hard' ? hard() : rideOf(id)).frames.slice(30).map(tilt); return { most: Math.max(...t.map(Math.abs)), jump: Math.max(...t.slice(1).map((v, i) => Math.abs(v - t[i]))) }; } finally { STYLE.square = was; } };
  assert.equal(STYLE.square, 1); const old = ride('carves', 0); assert.ok(old.most > 30, `the fault this is about ${JSON.stringify(old)}`);
  for (const id of ['carves', 'fast', 'low']) { const now = ride(id, 1); assert.ok(now.most < 22 && now.jump < 2, `${id}: ${JSON.stringify(now)}`); }
  const low = ride('hard', 1); assert.ok(low.most < 30 && low.jump < 8, `low and hard: ${JSON.stringify(low)}`);
});

test('riding switch, low: his shoulders never jump, not after a slow pivot nor in or out of a slide', async () => {
  const { street } = await import('../../site/v3/animations/street.js'), { newThumb } = await import('../../site/v3/game/ui/hand.js'), { dress } = await import('../../site/v3/game/skater/player2.js'), { styleOf } = await import('../../site/v3/game/open/gear.js');
  for (const [stance, v, px, low, from] of [[1, 7, 80, 22, 290], [-1, 15, 30, 65, 250], [1, 11, 80, 65, 30], [1, 15, 55, 39, 30]]) {
    const b = createBody(street('good', 0.02 + v * 0.003), 'skater'), th = newThumb(), p = {}, m = { j: new Float32Array(51) }, style = styleOf(FRESH); let was = null, most = 0, at = 0;
    b.s.skill = 0.8; b.place(0, 0, 0, v); b.sim.s.psi = Math.PI; b.s.stance = th.stance = stance; th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
    for (let k = 1; k < 330; k++) {
      const t = k / 60, u = t % 3, kick = u > 1.2 && u < 2, x = kick ? (Math.floor(t / 3) % 2 ? -1 : 1) * 85 : px * Math.min(1, t / 0.3) * Math.cos(Math.PI * t / 2), T = k * 16.667;
      th.move(1, 195 + x, 700 - low, T); th.feel(b.s.air > 0, b.s.on); const r = th.read(T); b.step({ steer: r.steer, thr: r.thr, btn: r.btn, intent: th.intent(T, b.sim.s.speed) }, { tick: k }, () => {});
      const { ownBody, ownStyle } = p; Object.assign(p, b.s, { ownBody, ownStyle }); dress(p, style); p.body(m, p, 1 / 60, p.slide || 0);
      const a = J.SHN * 3, c = J.SHT * 3, j = m.j, tilt = Math.asin((j[a + 1] - j[c + 1]) / Math.hypot(j[a] - j[c], j[a + 1] - j[c + 1], j[a + 2] - j[c + 2])) * 180 / Math.PI;
      if (was !== null && k > from && Math.abs(tilt - was) > most) { most = Math.abs(tilt - was); at = k; } was = tilt;
    }
    assert.ok(most < 9, `stance ${stance}, ${v} m/s: ${most.toFixed(1)} degrees in one frame, at ${at}`);
  }
});
