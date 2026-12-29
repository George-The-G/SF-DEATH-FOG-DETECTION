import { CHECK, ZERO_INTENT } from '../../site/v3/game/skater/biomech.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { BTN, EV, STATE } from '../../site/v3/game/core/const.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';

/** Minimal CONTRACTS.md section 4 downhill world (uniform 8% downgrade along +X). */
function downhillWorld(grade = -0.08) {
  const ny = 1 / Math.sqrt(1 + grade * grade);
  const nx = -grade * ny;
  return {
    minute: 0,
    surface(x, z, dx, dz, out) {
      out.y = x * grade;
      out.nx = nx;
      out.ny = ny;
      out.nz = 0;
      out.wet = 0;
      out.onRoad = Math.abs(z) < 8;
      out.edge = 0;
      out.node = 0;
      return out;
    },
    collide(x, z, r, out) {
      out.x = x; out.z = z; out.nx = 0; out.nz = 0; out.hits = 0; out.wedged = false;
      return out;
    },
    nearestRoad(x, z) {
      return { x, z: 0, tx: 1, tz: 0, edge: 0 };
    },
  };
}

test('player2 adapter drives downhill, carves smoothly, jumps/lands, respawns, and updates bio + figure', () => {
  const world = downhillWorld(-0.08);
  const body = createBody(world, 'skater');
  body.place(0, 0, 0, 8);
  assert.equal(body.s.rawSlide, true);
  assert.ok(body.s.bio && body.s.bio.hCom > 0.5);

  const events = [];
  const emit = (type, a, b) => events.push({ type, a, b });

  // 1. Accelerate in tuck for 1s, then carve right smoothly for 1s
  for (let k = 0; k < 60; k++) body.step({ steer: 0, thr: 127, btn: 0 }, {}, emit);
  assert.ok(body.s.speed > 8.5, `tuck should accelerate downhill, got ${body.s.speed}`);
  assert.ok(body.s.tuck > 0.5, `holding W at speed should tuck, got tuck=${body.s.tuck}`);

  for (let k = 0; k < 60; k++) body.step({ steer: 70, thr: 0, btn: 0 }, {}, emit);
  assert.ok(body.s.z > 0.5, `carving right (+steer) should curve toward +Z, got z=${body.s.z}`);

  // 2. Ollie jump & land
  for (let k = 0; k < 12; k++) body.step({ steer: 0, thr: 0, btn: BTN.JUMP }, {}, emit);
  body.step({ steer: 0, thr: 0, btn: 0 }, {}, emit);
  let maxAir = 0;
  for (let k = 0; k < 90; k++) {
    body.step({ steer: 0, thr: 0, btn: 0 }, {}, emit);
    maxAir = Math.max(maxAir, body.s.air);
  }
  assert.ok(events.some((e) => e.type === EV.JUMP), 'releasing JUMP should emit EV.JUMP once his legs have thrown him up');
  assert.ok(maxAir > 0.2, `ollie should gain air height, got ${maxAir}`);
  assert.ok(events.some((e) => e.type === EV.LAND), 'landing should emit EV.LAND');

  // 3. dress() unpacking s.figure preserves valid free.hold=1 and body pose solver
  const view = Object.assign({}, body.s);
  dress(view, null);
  assert.equal(view.free.hold, 1, 'packed figure must preserve free.hold=1 after dress()');
  assert.ok(view.bio && view.rawSlide === true, 'view pose preserves sim2 bio and rawSlide');

  // 4. Respawn back to road centerline with valid finite downhill heading
  body.step({ steer: 0, thr: 0, btn: BTN.RESPAWN }, {}, emit);
  assert.ok(events.some((e) => e.type === EV.RESPAWN), 'RESPAWN button should emit EV.RESPAWN');
  assert.ok(Number.isFinite(body.s.x) && Number.isFinite(body.s.h), 'respawn heading and position must be finite');
  assert.ok(Math.abs(body.s.z) < 0.01, `respawn should center on nearestRoad, got z=${body.s.z}`);
});

test('player2 accepts continuous phone thumb.intent() directly and switches hardware presets live', () => {
  const world = downhillWorld(-0.08);
  const body = createBody(world, 'skater');
  body.place(0, 0, 0, 12);

  // Switch between Ryan ZM-1, Adrien AP1, Freeride, Cruiser cleanly
  body.setPreset('adrien_ap1');
  assert.equal(body.sim.board.hw.spec.id, 'adrien_ap1');
  body.setPreset('ryan_zm1');
  assert.equal(body.sim.board.hw.spec.id, 'ryan_zm1');

  // Feed continuous thumb.intent()
  const thumb = createThumb({ rise: true });
  thumb.size(400, 800, 560, 1);
  thumb.down(1, 200, 680, 0);
  thumb.move(1, 310, 610, 100); // crouch right carve
  for (let k = 0; k < 90; k++) {
    const t = 100 + k * 16.6667;
    const intent = thumb.intent(t, body.s.speed);
    body.step({ steer: 0, thr: 0, btn: 0, intent }, {});
  }
  assert.ok(body.s.z > 0.9 && body.s.bio.hCom < 0.65, `continuous thumb intent should carve & crouch, got z=${body.s.z}, hCom=${body.s.bio.hCom}`);
});

test('player2 save/load/hash is bit-exact deterministic across mid-run restore', () => {
  const world = downhillWorld(-0.09);
  const a = createBody(world, 'skater');
  const b = createBody(world, 'skater');
  a.place(0, 0, 0, 10);
  b.place(0, 0, 0, 10);

  const inputs = [];
  for (let k = 0; k < 150; k++) {
    inputs.push({
      steer: k < 40 ? 45 : k < 90 ? -110 : 30,
      thr: k < 30 ? 120 : k < 80 ? 80 : -60,
      btn: k >= 45 && k < 70 ? BTN.SLIDE : 0,
    });
  }
  for (let k = 0; k < 75; k++) a.step(inputs[k], {});
  const snap = a.save();
  const hMid = a.hash();
  b.load(snap);
  assert.equal(b.hash(), hMid, 'hash must match immediately after load()');

  for (let k = 75; k < 150; k++) {
    a.step(inputs[k], {});
    b.step(inputs[k], {});
  }
  assert.equal(a.hash(), b.hash(), 'hash must stay bit-exact after 75 more ticks');
  assert.equal(a.s.x, b.s.x);
  assert.equal(a.s.z, b.s.z);
  assert.equal(a.s.slide, b.s.slide);
});

test('player2 obeys CONTRACTS determinism rules (no banned native Math trig/exp/random)', () => {
  const src = readFileSync('site/v3/game/skater/player2.js', 'utf8') + readFileSync('site/v3/game/skater/slide_sense.js', 'utf8');
  assert.equal(/Math\.(sin|cos|tan|atan|atan2|asin|acos|exp|log|pow|random|hypot)\b/.test(src), false);
});

test('at a wall, on the grass, uphill: he turns on the spot and pushes himself away, and one push lasts as long as the thumb asked', () => {
  const G = -0.1, ny = 1 / Math.sqrt(1 + G * G); // the wall is at x = 20, downhill; the way out is up a 10 % climb
  const world = { minute: 0, nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }), surface: (x, z, dx, dz, out) => Object.assign(out, { y: 50 + x * G, nx: -G * ny, ny, nz: 0, wet: 0, onRoad: false, edge: 0, node: 0 }),
    collide: (x, z, r, out) => Object.assign(out, { x: Math.min(x, 20), z, nx: x > 20 ? -1 : 0, nz: 0, hits: x > 20 ? 1 : 0, wedged: false }) };
  const body = createBody(world, 'skater'); body.place(17, 0, 0, 4);
  for (let k = 0; k < 300; k++) body.step({ steer: 0, thr: 0, btn: k < 60 ? BTN.GRAB : 0 }, {});
  assert.ok(body.s.x > 18, `he is at the wall, x=${body.s.x}`);
  for (let k = 0; k < 900; k++) { const e = Math.atan2(Math.sin(Math.PI - body.s.h), Math.cos(Math.PI - body.s.h)), go = Math.abs(e) < 0.5 && k % 60 < 18; body.step({ steer: Math.round(Math.max(-1, Math.min(1, e * 2)) * 110), thr: go ? 76 : 0, btn: go ? BTN.GRAB : 0 }, {}); }
  assert.ok(body.s.x < 17, `he got away, x=${body.s.x}`);
});

test('a swipe always starts a slide, on the thumb or the keys and riding switch, and letting go ends it', () => {
  for (const v of [9, 13, 17]) for (const dir of [1, -1]) for (const how of ['thumb', 'switch', 'keys']) {
    const body = createBody(downhillWorld(-0.08), 'skater'), thumb = createThumb({ rise: true });
    body.place(0, 0, 0, v);
    if (how === 'switch') { body.setPreset('freeride'); body.sim.s.psi = Math.PI; body.sim.s.fakie = true; } // two trucks alike: a split board wobbles backwards by itself
    thumb.size(400, 800, 560, 1); thumb.down(1, 200, 680, 0);
    let slid = 0, peak = 0;
    for (let k = 0; k < 200; k++) {
      const t = k * 16.667, hold = t < 1250;
      if (hold) thumb.move(1, 200 + dir * 90 * (t < 250 ? -0.2 : Math.min(1, -0.2 + 1.2 * (t - 250) / 100)), 680, t); else if (k === 75) thumb.up(1, t);
      const i = thumb.read(t);
      body.step(how === 'keys' ? { steer: t >= 250 && hold ? dir * 127 : 0, thr: 0, btn: t >= 250 && hold ? BTN.SLIDE : 0 } : { ...i, intent: thumb.intent(t, body.s.speed) }, {});
      const a = Math.abs(body.s.slide) * 57.3; peak = Math.max(peak, a); if (a > 18) slid++;
    }
    const at = `${how} ${v} m/s ${dir}`;
    assert.ok(slid > 18, `${at}: slid for ${slid} ticks`);
    assert.ok(peak < 95, `${at}: turned to ${peak.toFixed(0)}`);
    assert.ok(Math.abs(body.s.slide) < 0.3, `${at}: still sideways`);
  }
});

/* the player's thumb, as on a phone: moves of [ms, px to the side of the middle, ms it takes] */
function thumbRide(moves, { up = 0, board = null, v = 9.8, skill = 0.55, ms = 4500, grade = 0.06 } = {}) {
  const ny = 1 / Math.sqrt(1 + grade * grade);
  const hill = { minute: 0, surface(x, z, a, b, o) { o.y = -x * grade; o.nx = grade * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
  const b = createBody(hill, 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), seen = [];
  if (board) b.setPreset(board);
  b.s.skill = skill; b.place(0, 0, 0, v); th.size(400, 753, 558, 1); th.down(1, 200, 690, 0);
  for (let t = 1000 / 60; t < ms; t += 1000 / 60) {
    let dx = 0; for (const [at, to, takes] of moves) dx += (to - dx) * Math.min(1, Math.max(0, (t - at) / takes));
    th.feel(false, b.s.state === 2); th.move(1, 200 + dx, 690 - up * Math.min(1, Math.max(0, (t - moves[0][0]) / moves[0][2])), t);
    const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {});
    const k = b.sim.s, m = b.sim.bio.s; // into: how far he leans over the uphill edge of the board, rad
    seen.push({ wound: -m.psiUpper * Math.sign(k.slide) * 57.3, into: (m.thetaLat * Math.cos(k.slide) - m.thetaLon * Math.sin(k.slide)) * Math.sign(k.slide), tip: Math.max(Math.abs(m.tipLat), Math.abs(m.tipLon)), side: Math.sign(k.slide), v: k.speed, t, lean: b.s.sh, wobble: b.s.wobble, load: b.s.load, slide: Math.abs(b.s.slide), on: b.s.on || b.s.state === 2, h: b.s.h });
  }
  return seen;
}

test('held to one side he leans into the turn and stays there, at every skill, without a wobble', () => {
  for (const skill of [0, 0.55, 1]) for (const v of [6, 9.8, 15]) for (const dir of [1, -1]) {
    const seen = thumbRide([[300, 100 * dir, 300]], { skill, v }), held = seen.filter((p) => p.t > 1200), name = `skill ${skill}, ${v} m/s, to ${dir}`;
    assert.ok(held.every((p) => p.lean * dir > 0.3), `${name}: leans in, least ${Math.min(...held.map((p) => p.lean * dir)).toFixed(2)}`);
    assert.ok(held.every((p) => p.wobble < 0.4 && p.slide < 0.3 && !p.on), `${name}: no wobble, and no slide in the score`);
    let turned = 0; seen.forEach((p, i) => { if (i) turned += Math.atan2(Math.sin(p.h - seen[i - 1].h), Math.cos(p.h - seen[i - 1].h)); });
    assert.ok(turned * dir > 0.6, `${name}: turns that way`);
  }
});

test('carving from side to side is no swipe: he crosses over with the thumb and the wheels hold', () => {
  // how fast a thumb may cross before the wheels let go lies near 350 ms, on beta before him as well (81 of 162 rides slid, with him 81)
  const seen = thumbRide([[300, -90, 450], [1500, 90, 450], [2700, -90, 450], [3900, 90, 450]]);
  assert.ok(seen.every((p) => p.slide < 0.3 && !p.on), `the board never breaks loose, at most ${Math.max(...seen.map((p) => p.slide)).toFixed(2)}`);
  // one of many ways to carve: of 108 others (boards, speeds, skills, how fast the thumb crosses) as many flash as before the real axles, 57 against 59
  assert.ok(seen.every((p) => p.wobble < 0.65), `no wobble, got ${Math.max(...seen.map((p) => p.wobble)).toFixed(2)}`);
  for (const [t, dir] of [[1400, -1], [2600, 1], [3800, -1]]) { const p = seen.find((q) => q.t > t); assert.ok(p.lean * dir > 0.3, `${t} ms: leans to ${dir}, got ${p.lean.toFixed(2)}`); }
});

test('turning in while dropping into a tuck, he puts a hand down and carves: no slide, no more than a flash of wobble', () => {
  for (const board of ['ryan_zm1', 'freeride']) for (const skill of [0.1, 0.55, 1]) for (const v of [9.8, 14, 19]) for (const ms of [200, 290, 500]) for (const dir of [1, -1]) {
    const seen = thumbRide([[300, 90 * dir, ms]], { up: 100, board, skill, v, ms: 3200, grade: 0.03 }); let run = 0, longest = 0;
    for (const p of seen) longest = Math.max(longest, run = p.wobble > 0.4 ? run + 1 : 0);
    const worst = Math.max(...seen.map((p) => p.slide));
    assert.ok(longest <= 12 && worst < 0.36, `${board}, skill ${skill}, ${v} m/s, ${ms} ms, to ${dir}: wobbles ${longest} ticks, ${(worst * 57).toFixed(0)} degrees off his way`);
  }
});

test('he comes across, kicks, leans into the slide and comes out of it on his feet', () => {
  for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const up of [-75, -15, 0, 75]) for (const v of [10, 15]) for (const dir of [1, -1]) {
    const seen = thumbRide([[200, -30 * dir, 200], [700, 100 * dir, 90], [1700, 0, 150]], { up, board, v, ms: 3600, grade: 0.08 }), slid = seen.filter((p) => p.slide > 0.35), at = `${board}, thumb ${up}, ${v} m/s, to ${dir}`;
    assert.ok(slid.length > 15, `${at}: slides (${slid.length} ticks)`);
    assert.ok(slid.every((p) => p.side === dir && p.into > -0.02), `${at}: to that side, never leaning over the downhill edge (${Math.min(...slid.map((p) => p.into)).toFixed(2)})`);
    let run = 0, longest = 0; for (const p of seen) longest = Math.max(longest, run = p.tip > 1 ? run + 1 : 0);
    assert.ok(longest <= 12, `${at}: past catching himself for ${longest} ticks`);
    assert.ok(seen[seen.length - 1].slide < 0.2, `${at}: straight again`);
  }
});

test('slide after slide, a good rider or a new one, he never arrives where nothing brings him back', () => {
  for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const skill of [0.2, 0.9]) for (const v of [12, 15]) for (const dir of [1, -1]) {
    const seen = thumbRide([[300, -20 * dir, 150], [600, 100 * dir, 90], [1500, -100 * dir, 100], [2400, 100 * dir, 100], [3300, 0, 100]], { board, skill, v, ms: 4600, grade: 0.08 }), at = `${board}, skill ${skill}, ${v} m/s, to ${dir}`;
    let run = 0, longest = 0; for (const p of seen) longest = Math.max(longest, run = p.tip > 1 && p.v > 4.5 ? run + 1 : 0);
    if (!seen.some((p) => p.slide > 0.6 && p.side === -dir)) assert.ok(skill < 0.5, `${at}: slides both ways`); // a poor rider may be too late for one: how often is counted below
    assert.ok(longest <= 12, `${at}: past catching himself for ${longest} ticks`);
  }
});

test('how often the second slide comes when he links them: a good rider mostly, a beginner about two times in five', () => { // before the real axles 54 and 57 of 81; now 50 and 32: swipes less than 0.9 s apart find the board still finishing the first slide, and a beginner is late more often
  for (const [skill, least] of [[0.9, 47], [0.2, 28]]) {
    let n = 0, came = 0;
    for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const v of [10, 12, 15]) for (const px of [85, 100, 115]) for (const gap of [700, 900, 1100]) {
      n++; if (thumbRide([[300, -20, 150], [600, px, 90], [600 + gap, -px, 100], [600 + 2 * gap, px, 100], [600 + 3 * gap, 0, 100]], { board, skill, v, ms: 1100 + 3 * gap, grade: 0.08 }).some((p) => p.slide > 0.6 && p.side === -1)) came++;
    }
    assert.ok(came >= least, `skill ${skill}: ${came} of ${n}`);
  }
});

test('leaning on his hand low in a slide is no wobble', () => {
  for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const v of [11, 16]) for (const dir of [1, -1]) {
    const held = thumbRide([[200, -30 * dir, 200], [700, 100 * dir, 90]], { up: 85, board, v, ms: 2200, grade: 0.08 }).filter((p) => p.t > 1100 && p.slide > 0.35), shaky = held.filter((p) => p.wobble > 0.4).length;
    assert.ok(held.length > 20 && shaky <= 6, `${board}, ${v} m/s, to ${dir}: the warning shows for ${shaky} of ${held.length} ticks`);
  }
});

test('how hard the thumb swipes decides, and a weak swipe only turns him', () => {
  const peak = (px, ms) => Math.max(...thumbRide([[400, px, ms]], { v: 13, ms: 1500, grade: 0.08 }).map((p) => p.slide));
  assert.ok(peak(100, 90) > 0.6, `hard ${peak(100, 90).toFixed(2)}`);
  assert.ok(peak(40, 90) < 0.3 && peak(90, 330) < 0.3, `short ${peak(40, 90).toFixed(2)}, slow ${peak(90, 330).toFixed(2)}`);
});

test('saved in the middle of a slide, the ride goes on the same', () => {
  const world = downhillWorld(-0.08), b = createBody(world, 'skater'), c = createBody(world, 'skater'), i = (k) => ({ steer: 0, thr: 0, btn: 0, intent: { leanTarget: 0.9, heightTarget: 0.6, foreAftTarget: 0.2, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: k > 10 && k < 18 ? 0.9 : 0, push: 0, footBrake: 0 } });
  b.place(0, 0, 0, 13);
  for (let k = 0; k < 20; k++) b.step(i(k), {});
  c.place(5, 5, 1, 3); c.load(b.save());
  for (let k = 20; k < 90; k++) { b.step(i(k), {}); c.step(i(k), {}); }
  assert.equal(b.hash(), c.hash());
});

test('nothing trembles or chirps while he just rolls along or carves easily: only a carve about to let go does', () => {
  const load = (px) => thumbRide([[300, px, 600]], { v: 9, ms: 3000 }).filter((p) => p.t > 1500).map((p) => p.load);
  for (const px of [0, 30, 60]) assert.ok(Math.max(...load(px)) <= 0.8 + 1e-9, `thumb ${px} px over: ${Math.max(...load(px)).toFixed(2)}`);
  assert.ok(Math.max(...load(110)) > 0.85, `a full carve does: ${Math.max(...load(110)).toFixed(2)}`);
});

test('counter-rotating holds a stand-up check: the board stays across without spinning on, and he drifts straighter, on both sides', () => {
  const ride = (board, v, dir) => { // the way he goes turns by so many degrees in the first second across, and how far round the board goes
    const seen = thumbRide([[200, -20 * dir, 200], [600, 90 * dir, 90]], { up: -60, board, v, ms: 2400, grade: 0.07, skill: 0.8 }), from = seen.findIndex((p) => p.slide > 0.52), held = seen.slice(from, from + 60);
    assert.ok(from > 0 && held.length === 60, `${board}, ${v} m/s, to ${dir}: slides`);
    return { path: (held[59].h - held[0].h) * dir * 57.3, most: Math.max(...held.map((p) => p.slide)) * 57.3, last: held[59].slide * 57.3, wound: held[59].wound };
  };
  const all = (how) => { const was = { ...CHECK }; Object.assign(CHECK, how); try { return ['ryan_zm1', 'freeride', 'cruiser'].flatMap((board) => [11, 14, 17].flatMap((v) => [1, -1].map((dir) => ({ at: `${board}, ${v} m/s, to ${dir}`, ...ride(board, v, dir) })))); } finally { Object.assign(CHECK, was); } };
  const mean = (l) => l.reduce((a, p) => a + p.path, 0) / l.length, now = all({}), limp = all({ twist: 0 }), before = all({ turn: 0, shove: 0, hips: 0, steep: 0, twist: 0, stand: 0 });
  for (const p of now) { assert.ok(p.path > 0 && p.path < 23, `${p.at}: his way turns ${p.path.toFixed(0)} degrees`); assert.ok(p.most < 90 && p.last > 65, `${p.at}: the board is held across, ${p.last.toFixed(0)} degrees, most ${p.most.toFixed(0)}`); }
  for (let i = 0; i < now.length; i += 2) assert.ok(Math.abs(now[i].path - now[i + 1].path) < 3, `${now[i].at}: the same on the toes as on the heels`);
  const wound = (l) => l.reduce((a, p) => a + p.wound, 0) / l.length;
  assert.ok(wound(now) > wound(limp) + 3, `twisting the board against his hips winds him up: ${wound(now).toFixed(1)}, without ${wound(limp).toFixed(1)}`);
  assert.ok(now.every((p) => p.wound > 42), `his chest stays toward the road: wound ${now.map((p) => p.wound.toFixed(0))}`);
  assert.ok(mean(now) < 0.65 * mean(before), `${mean(now).toFixed(1)} degrees a second, ${mean(before).toFixed(1)} held shallow without it`);
});

/* a body on an even hill, on beta's skater */
function onHill({ grade = 0.06, board = 'ryan_zm1', v = 12, skill = 0.55, back = false } = {}) {
  const ny = 1 / Math.sqrt(1 + grade * grade);
  const hill = { minute: 0, surface(x, z, a, b, o) { o.y = -x * grade; o.nx = grade * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x, z) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
  const b = createBody(hill, 'skater'); b.setPreset(board); b.s.skill = skill; b.place(0, 0, 0, v); if (back) { b.sim.s.psi = Math.PI; b.sim.s.fakie = true; }
  return b;
}

test('speed wobble: a board with a steep truck in front rides steadier than the same board backwards, one with two alike the same both ways, and skill calms it', () => {
  const left = (opt) => { // of a small knock, two seconds later, at a held speed
    const b = onHill({ grade: 0, ...opt }), s = b.sim.s; let early = 0, late = 0;
    for (let k = 1; k < 180; k++) {
      const f = opt.v / Math.max(1, s.speed); s.vx *= f; s.vz *= f; s.speed = opt.v; if (k === 40) s.r += 0.5;
      b.step({ steer: 0, thr: 0, btn: 0, intent: { ...ZERO_INTENT, heightTarget: 0.64 } }, {});
      if (k > 40 && k <= 70) early = Math.max(early, Math.abs(s.r)); if (k >= 150) late = Math.max(late, Math.abs(s.r));
    }
    return late / early;
  };
  assert.ok(left({ v: 14 }) < 0.05 && left({ v: 14, back: true }) > 0.6, `forwards ${left({ v: 14 }).toFixed(2)}, backwards ${left({ v: 14, back: true }).toFixed(2)}`);
  const a = left({ v: 14, board: 'freeride' }), z = left({ v: 14, board: 'freeride', back: true }); assert.ok(Math.abs(a - z) < 0.05, `both ways alike: ${a.toFixed(2)}, ${z.toFixed(2)}`);
  assert.ok(left({ v: 20, board: 'freeride' }) < 0.3, `he feels how fast he tips and steers it out: ${left({ v: 20, board: 'freeride' }).toFixed(2)}`);
  const by = [0, 0.55, 1].map((skill) => left({ v: 20, skill })); assert.ok(by[0] > 0.5 && by[1] < 0.5 && by[2] < 0.1, `skill 0, middle, 1: ${by.map((x) => x.toFixed(2))}`);
});

test('a U in a slide brings the board all the way round, back to his own stance and into switch, on every board; a plain lift does not; saved half way it goes on the same', () => {
  for (const back of [true, false]) for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const dir of [1, -1]) for (const drawn of [true, false]) {
    const b = onHill({ board, back, v: 11 }), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }), name = `${board}, ${back ? 'switch' : 'normal'}, to ${dir}, ${drawn ? 'U' : 'lift'}`;
    let copy = null, up = false; th.size(390, 844, 590, 1); th.down(1, 195, 640, 0);
    for (let k = 1; k < 230; k++) {
      const t = k * 1000 / 60, x = t > 600 ? 125 * dir * Math.min(1, (t - 600) / 80) : t > 200 ? -30 * dir : 0;
      if (t < 1180) th.move(1, 195 + x, drawn && t > 1030 ? 640 - 80 * Math.min(1, (t - 1030) / 130) : 640, t); else if (!up) { up = true; th.up(1, t); }
      th.feel(false, b.s.on); const i = th.read(t), input = { steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }; b.step(input, {}); if (copy) copy.step(input, {});
      if (k === 78) { copy = onHill({ board, v: 11 }); copy.load(b.save()); }
    }
    assert.equal(b.sim.s.fakie, drawn ? !back : back, `${name}: which end leads`); assert.ok(Math.abs(b.s.slide) < 0.3 && b.s.speed > 1.7, `${name}: rides on, ${(b.s.slide * 57.3).toFixed(0)} degrees off at ${b.s.speed.toFixed(1)} m/s`);
    assert.equal(copy.sim.s.psi, b.sim.s.psi, `${name}: the saved ride`);
  }
});

test('at walking pace a full lean does not throw him over: he leans only as far as he can still catch', () => {
  for (const board of ['ryan_zm1', 'cruiser']) for (const first of [1, -1]) {
    const b = onHill({ grade: 0, board, v: 1.8 }), s = b.sim.s; let over = 0, long = 0;
    for (let k = 1; k < 300; k++) {
      const f = 1.8 / Math.max(0.5, s.speed); s.vx *= f; s.vz *= f; s.speed = 1.8;
      b.step({ steer: 0, thr: 0, btn: 0, intent: { ...ZERO_INTENT, heightTarget: 0.64, leanTarget: k < 20 ? 0 : first * (Math.floor(k / 60) % 2 ? -1 : 1) } }, {});
      over = Math.abs(b.sim.bio.s.tipLat) > 1 ? over + 1 : 0; long = Math.max(long, over);
    }
    assert.ok(long <= 12, `${board}: past what he can catch for ${long} ticks`);
  }
});

test('a hard, fast carve without a swipe stays a carve, also for a good rider with his weight forward', () => {
  for (const board of ['ryan_zm1', 'freeride', 'cruiser']) for (const skill of [0.55, 1]) for (const v of [16, 19, 22]) for (const px of [80, 100]) for (const dir of [1, -1]) {
    const b = onHill({ board, skill, v, grade: 0.09 }), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); let most = 0; th.size(390, 844, 590, 1); th.down(1, 195, 690, 0);
    for (let k = 1; k < 260; k++) { const t = k * 1000 / 60; th.feel(false, b.s.on); th.move(1, 195 + px * dir * Math.min(1, t / 350), 690 + 60 * Math.sin(t / 500), t); const i = th.read(t); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); most = Math.max(most, Math.abs(b.sim.s.slide) * 57.3); }
    assert.ok(most < 25, `${board}, skill ${skill}, ${v} m/s, ${px} px to ${dir}: the board drifts ${most.toFixed(0)} degrees`);
  }
});
