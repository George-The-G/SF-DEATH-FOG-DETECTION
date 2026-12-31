// An arm goes round the board he stands on, not through it (clearBoard in render/pose.js): in every slide grab hand and forearm were 2 to 6 cm in the deck for as long as he held it (George, 2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { sizeOf } from '../../site/v3/game/render/carry.js';
import { J, DECK } from '../../site/v3/game/render/rig.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';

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
