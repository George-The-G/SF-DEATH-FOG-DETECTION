// An arm goes round the board he stands on, not through it (clearBoard in render/pose.js): in every slide grab hand and forearm were 2 to 6 cm in the deck for as long as he held it (George, 2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { sizeOf } from '../../site/v3/game/render/carry.js';
import { J, DECK } from '../../site/v3/game/render/rig.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';
import { street } from '../../site/v3/animations/street.js';

const flat = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
const WIDE = { wide: 0.279, long: 1.05, wheel: [0.09, 0.05], front: { x: 0.3 }, rear: { x: 0.3 } };

/** How deep a forearm and its hand are in the deck, m, or under it: a flat plate that leans as the board does, without its turned-up ends. Skin counts as 3 cm here, less than is drawn. */
function depth(j, s, p, kit) {
  const B = sizeOf(kit), e = (J.ELBN + s) * 3, h = (J.HANDN + s) * 3, d = [0, 1, 2].map((i) => j[h + i] - j[e + i]), long = Math.hypot(...d), c = Math.cos(p.tilt || 0), n = Math.sin(p.tilt || 0); let most = 0;
  for (let i = 0; i <= 24; i++) {
    const f = (i / 24) * (1 + 0.12 / long), x = j[e] + d[0] * f, u = j[e + 1] + d[1] * f - DECK, z = j[e + 2] + d[2] * f, up = u * c - z * n, out = u * n + z * c;
    const over = 0.03 - up, side = B.half + 0.03 - Math.abs(out), end = B.tip * 0.85 - Math.abs(x); if (over > 0 && side > 0 && end > 0) most = Math.max(most, Math.min(over, side, end));
  }
  return most;
}
/** One slide with a grab in it, drawn every tick. */
function ride({ up, dir, stance, fakie = false, v = 13, grab, kit, every = 1 }, see) {
  const b = createBody(flat, 'skater'), th = newThumb(), p = createPose(), mem = { j: new Float32Array(51) }; b.setPreset('ryan_zm1'); b.s.stance = th.stance = stance; b.s.skill = 0.7; b.place(0, 0, 0, v); if (fakie) for (const s of [b.rider.s, b.sim.s]) { s.fakie = true; s.psi = Math.PI; } th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
  for (let k = 1; k < 170; k++) {
    const t = (k * 1000) / 60; th.move(1, 195 + dir * (t < 600 ? -25 * Math.max(0, (t - 250) / 350) : 115 * Math.min(1, (t - 600) / 90)), 700 - up * Math.min(1, t / 250), t); th.feel(false, b.s.on); const i = th.read(t);
    b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); if (grab && k > 70 && k < 140) b.s.grab = grab; if (k % every) continue; p(mem, kit ? Object.assign({}, b.s, { kit }) : b.s, every / 60, b.s.slide); if (k > 20) see(mem.j, b.s, p, k);
  }
}

test('no arm goes through the board he rides: every grab, both arms, both stances, forward and switch, low and tall, also on a big board', () => {
  let ticks = 0, sunk = 0; const list = [];
  for (const grab of [0, 10, 11, 12, 13, 14]) for (const dir of [1, -1]) for (const stance of [1, -1]) for (const fakie of [false, true]) for (const up of [80, 30]) for (const kit of grab === 10 || grab === 11 ? [undefined, { board: 'kick', built: WIDE }] : [undefined]) {
    const run = [0, 0]; let worst = 0; ride({ up, dir, stance, fakie, grab, kit }, (j, s, p, k) => { for (const a of [0, 1]) { const d = depth(j, a, s, kit); ticks++; if (d > 0.015) { sunk++; run[a]++; worst = Math.max(worst, run[a]); } else run[a] = 0; } });
    if (worst > 5) list.push(`grab ${grab} dir ${dir} stance ${stance} switch ${fakie} up ${up} ${kit ? 'big' : ''}: ${worst} ticks on end`);
  }
  assert.deepEqual(list, []); assert.ok(sunk < ticks * 0.005, `${sunk} of ${ticks}`); // an arm that swings across at full speed may brush the edge for a tick or two
});

test('a slow phone, or a friend far away who is drawn every sixth picture: the arms stay calm and are always there', () => {
  for (const every of [2, 3, 4, 6]) for (const grab of [0, 11, 13]) for (const dir of [1, -1]) {
    let far = 0; ride({ up: 60, dir, stance: 1, grab, every }, (j) => { for (const v of j) assert.ok(Number.isFinite(v), `every ${every} grab ${grab}: ${v}`); for (const n of [J.HANDN, J.HANDT]) far = Math.max(far, Math.hypot(j[n * 3], j[n * 3 + 1], j[n * 3 + 2])); }); assert.ok(far < 2.6, `every ${every}: a hand ${far.toFixed(1)} m away`);
  }
});

/** How far under a leg, or his seat, an arm passes, m: it goes through the curtain that hangs from hip, knee and ankle to the deck. */
function under(j, s) {
  const P = (i) => [j[i * 3], j[i * 3 + 1], j[i * 3 + 2]], sh = P(J.SHN + s), e = P(J.ELBN + s), h = P(J.HANDN + s); let most = 0;
  for (const [a1, b1] of [[J.HIPN, J.KNEEN], [J.KNEEN, J.ANKN], [J.HIPT, J.KNEET], [J.KNEET, J.ANKT], [J.HIPN, J.HIPT]]) for (const [p, q] of [[sh, e], [e, h]]) {
    const a = P(a1), b = P(b1), dx = q[0] - p[0], dz = q[2] - p[2], ex = b[0] - a[0], ez = b[2] - a[2], D = dx * ez - dz * ex, t = ((a[0] - p[0]) * ez - (a[2] - p[2]) * ex) / D, w = ((a[0] - p[0]) * dz - (a[2] - p[2]) * dx) / D;
    if (t >= 0 && t <= 1 && w >= 0 && w <= 1) most = Math.max(most, a[1] + (b[1] - a[1]) * w - p[1] - (q[1] - p[1]) * t);
  }
  return most;
}
test('a loose arm does not reach under his own leg: he lifts it clear, in every grab, both edges, both stances, forward and switch', () => {
  let ticks = 0, bad = 0; const list = [], hill = street('good', 0.07), mix = (a, b, f) => a + (b - a) * Math.min(1, Math.max(0, f));
  for (const grab of [0, 1, 2, 3, 8]) for (const dir of [1, -1]) for (const stance of [1, -1]) for (const fakie of [false, true]) for (const up of [50, 10]) { // down a hill, the buttons held as in the game, let go at the end
    const b = createBody(hill, 'skater'), th = newThumb(), p = createPose(), mem = { j: new Float32Array(51) }, run = [0, 0]; let worst = 0;
    b.setPreset('ryan_zm1'); b.s.stance = th.stance = stance; b.s.skill = 0.7; b.place(0, 0, 0, 13.9); if (fakie) for (const s of [b.rider.s, b.sim.s]) { s.fakie = true; s.psi = Math.PI; } th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
    for (let k = 1; k < 200; k++) {
      const t = k / 60, ms = t * 1000; th.move(1, 195 + dir * mix(0, up < 20 ? -70 : -100, (t - 0.6) / 0.1) * (1 - mix(0, 1, (t - 2.6) / 0.25)), 700 - mix(0, up, (t - 0.1) / 0.3), ms); th.feel(false, b.s.on); const i = th.read(ms);
      b.step({ steer: i.steer, thr: i.thr, btn: i.btn | (k >= 70 && k < 150 ? 132 | grab : 0), intent: th.intent(ms, b.s.speed) }, {}); p(mem, b.s, 1 / 60, b.s.slide);
      if (k > 20) for (const a of [0, 1]) { const own = b.s.fakie ? 1 - a : a; ticks++; if (p.want.grab[own] < 0.2 && p.want.road[own] < 0.2 && under(mem.j, a) > 0.03) { bad++; run[a]++; worst = Math.max(worst, run[a]); } else run[a] = 0; }
    }
    if (worst > 10) list.push(`grab ${grab} dir ${dir} stance ${stance} switch ${fakie} up ${up}: ${worst} ticks on end`);
  }
  assert.deepEqual(list, []); assert.ok(bad < ticks * 0.005, `${bad} of ${ticks}`); // a hand that has just let go of the road, or the board swinging round under him, may cross for a moment
});
test('in a tuck his hands stay quiet: neither shoots down and back unless it goes to the road to hold him (George, 2026-12-31)', () => {
  const hill = street('good', 0.05), list = []; let low = 0;
  for (let seed = 1; seed <= 12; seed++) { // the thumb wanders, low and a little to the sides
    let r = seed * 7919; const rnd = () => (r = (r * 1664525 + 1013904223) >>> 0) / 4294967296; const b = createBody(hill, 'skater'), th = newThumb(), p = createPose(), mem = { j: new Float32Array(51) }, was = [], last = [-99, -99];
    b.setPreset('ryan_zm1'); b.s.stance = th.stance = seed & 1 ? 1 : -1; b.s.skill = 0.7; b.place(0, 0, 0, seed % 3 ? 16 : 9); th.size(390, 844, 590, 1); th.down(1, 195, 700, 0); let x = 0, u = 110, tx = 0, tu = 110, rate = 60;
    for (let k = 1; k < 900; k++) {
      const ms = (k * 1000) / 60; if (rnd() < 1 / 70) { tx = (rnd() * 2 - 1) * 110 * rnd(); tu = 60 + 90 * rnd(); rate = 60 + 500 * rnd() * rnd(); } x += Math.max(-rate / 60, Math.min(rate / 60, tx - x)); u += Math.max(-rate / 60, Math.min(rate / 60, tu - u));
      th.move(1, 195 + x, 700 - u * Math.min(1, k / 24), ms); th.feel(false, b.s.on); const i = th.read(ms); b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(ms, b.s.speed) }, {}); p(mem, b.s, 1 / 60, b.s.slide);
      was.push({ y: [mem.j[J.HANDN * 3 + 1], mem.j[J.HANDT * 3 + 1]], road: Math.max(...p.want.road), flat: p.want.flat, slide: Math.abs(b.s.slide) }); if (k < 90) continue;
      const now = was.at(-1), then = was.at(-21); if (then.flat < 0.8 || now.flat < 0.8 || now.slide > 0.15 || Math.max(...was.slice(-21).map((q) => q.road)) > 0.02) continue; low++;
      for (const h of [0, 1]) if (then.y[h] - now.y[h] > 0.15 && k - last[h] > 45) { last[h] = k; list.push(`ride ${seed} tick ${k} hand ${h}: ${then.y[h].toFixed(2)} to ${now.y[h].toFixed(2)} m`); }
    }
  }
  assert.ok(low > 2000, `${low} ticks in a tuck`); assert.deepEqual(list, []);
});
