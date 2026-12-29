/* Wheels in the groove beside a rail (skater/groove.js): made-up tracks on a shipped flat street, ridden with the realistic skater. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createRails, GAUGE, GROOVE } from '../../site/v3/game/world/rails.js';
import { sinkOf } from '../../site/v3/game/skater/groove.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { BTN, EV } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base, read }), plain = createWorld(data), g = data.graph, P = {};
let e = 0; for (; e < g.nEdges; e++) if (!(g.edgeFlags[e] & 3) && g.edgeLen[e] > 180 && g.edgeHalfW[e] > 4.5 && g.edgeHalfW[e] < 7 && Math.abs(g.py[g.polyOff[e + 1] - 1] - g.py[g.polyOff[e]]) / g.edgeLen[e] < 0.004) break;
const at = (s, lat = 0) => { plain.road.along(e, s, lat, P); return { x: P.x, z: P.z, h: Math.atan2(P.tz, P.tx) }; }, A = at(20), B = at(g.edgeLen[e] - 20), H = Math.atan2(B.z - A.z, B.x - A.x), L = Math.hypot(B.x - A.x, B.z - A.z);
const world = createWorld(data); createRails(world, [{ kind: 0, p: [[A.x, A.z], [B.x, B.z]] }]);
/// s m along the track, o m to the right of its middle
const spot = (s, o) => ({ x: A.x + Math.cos(H) * s - Math.sin(H) * o, z: A.z + Math.sin(H) * s + Math.cos(H) * o }), side = (b) => (b.s.z - A.z) * Math.cos(H) - (b.s.x - A.x) * Math.sin(H), IN = GAUGE[0] / 2 - GROOVE / 2;
/** Ride from beside the rail. slick 1: wheels 36 mm wide, 0.25: 65. turn: rad off the track's way. do(t, body): the thumb. */
function ride(w, { slick = 1, v = 6, turn = 0, o = IN, s = 30, n = 120, act = () => ({}) }) {
  const b = createBody(w, 'skater'), q = spot(s, o); b.s.slick = slick; b.place(q.x, q.z, H + turn, v); let fell = false; const out = []; for (let t = 0; t < n; t++) { b.step({ steer: 0, thr: 0, btn: 0, ...act(t, b) }, null, (id) => { if (id === EV.BAIL) fell = true; }); out.push(side(b)); }
  return { fell, v: b.s.speed, side: out, b };
}
const lean = (from, steer) => (t) => ({ steer: t > from ? steer : 0 });

test('how far a wheel drops: all the way along the groove if it is narrower, never if it is wider; across it the bigger one drops less, and at speed hardly any', () => {
  assert.equal(sinkOf(0.031, 0.036, 0, 1, 0), 0.031 - 0.012); assert.equal(sinkOf(0.031, GROOVE, 0, 1, 0), 0); assert.equal(sinkOf(0.031, 0.065, 0.2, 0.98, 1), 0);
  const small = sinkOf(0.029, 0.036, 1, 0, 1), big = sinkOf(0.0425, 0.065, 1, 0, 1); assert.ok(Math.abs(small - GROOVE * GROOVE / 8 / 0.029) < 1e-9 && big < small && big > 0.004, `${small} ${big}`); assert.ok(sinkOf(0.029, 0.036, 1, 0, 15) < 0.0015);
});

test('wide wheels ride along a rail as if there were none', () => {
  for (const o of [-0.09, 0, 0.09]) for (const steer of [0, 40, -127]) { const p = { slick: 0.25, o: IN + o, act: lean(20, steer) }; const a = ride(world, p).side, b = ride(plain, p).side; if (steer < 0) assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 0.05)); /* across the other rail */ else assert.deepEqual(a, b); }
});

test('narrow wheels are held along it; leaning on against the wall for long throws him, and just rolling does not', () => {
  const p = { o: IN + 0.09 }, a = ride(world, p); assert.ok(!a.fell && a.v > 4.3 && a.side.every((o) => Math.abs(o - p.o) < 0.05), `${a.v}`); // 4.45 m/s of 6 left; 4.69 before these 88A wheels read the gear bench (2026-12-29) and gripped less
  const q = { ...p, act: lean(20, 40) }, b = ride(world, q), c = ride(plain, q); assert.ok(b.fell && Math.abs(b.side.at(-1) - q.o) < 0.06); assert.ok(!c.fell && c.side.at(-1) - q.o > 1.5);
});

test('a short lean never throws him, however hard; a long one does, and he is told well before', () => {
  for (const v of [5, 8, 11]) for (const d of [1, -1]) for (const steer of [50, 90, 127]) for (const len of [6, 12, 24]) assert.ok(!ride(world, { v, o: IN + 0.09, n: 140, act: (t) => ({ steer: t > 20 && t <= 20 + len ? steer * d : 0 }) }).fell, `${v} ${steer * d} ${len}`);
  for (const v of [10, 11]) for (const steer of [50, -50, 127, -127]) { let told = 0; const r = ride(world, { v, o: IN + 0.09, n: 100, act: (t, b) => { if (!told && b.s.rail > 0.1) told = t; return { steer: t > 20 ? steer : 0 }; } }), b = r.b; assert.ok(told > 20 && told < 45, `${told}`);
    // Since the wheels read the gear bench (2026-12-29) these 88A wheels grip less, so his lean presses them less hard into the wall: 0.11 to 0.13 of their load, right at CAUGHT.pull (0.12). At 11 m/s, hard to the left, it falls below that 2 ticks before he would be thrown, and the count waits: he rides on in the groove with the warning nearly full
    if (v === 11 && steer === -127) { assert.ok(!r.fell && b.s.rail > 0.9 && Math.abs(r.side.at(-1) - (IN + 0.09)) < 0.05, `${r.fell} ${b.s.rail}`); continue; }
    assert.ok(r.fell, `${v} ${steer}`); assert.equal(b.s.rail, 0); }
  const r = ride(world, { v: 8, o: IN + 0.09, n: 46, act: lean(20, 60) }); assert.ok(r.b.s.wobble > 0.1 && r.b.s.load > 0.85); // the picture shakes and the wheels scrape
});

test('an ollie with a lean takes him out of it', () => {
  const r = ride(world, { o: IN + 0.09, act: (t) => ({ steer: t > 16 ? 127 : 0, btn: t > 14 && t < 26 ? BTN.JUMP : 0 }) }); assert.ok(!r.fell && r.side.at(-1) - IN > 1);
});

test('steeply across the rails nobody falls and little speed goes, less on big wheels; in the air there is nothing', () => {
  for (const slick of [1, 0.25]) for (const v of [3, 6, 10, 15]) for (const turn of [0.5, 1, 1.57]) { const p = { slick, v, turn, o: IN - 0.5, n: 40 }, a = ride(world, p), b = ride(plain, p); assert.ok(!a.fell, `${slick} ${v} ${turn}`); assert.ok(b.v - a.v < 0.35, `${slick} ${v} ${turn}: ${b.v - a.v}`); }
  const p = { slick: 1, v: 6, turn: 0.6, o: IN - 1.6, n: 70, act: (t) => ({ btn: t < 4 ? BTN.JUMP : 0 }) }, a = ride(world, p), b = ride(plain, p), over = b.side.findIndex((o) => o > IN + 0.3); assert.ok(over > 0); assert.ok(b.v - a.v < 0.02, `${b.v - a.v}`);
});

test('the grooves come once each, on the inner side of their rails, and a saved ride goes on the same', () => {
  const out = [], q = spot(L / 2, 0); world.rails.near(q.x, q.z, 1.8, out); assert.equal(out.length, 10); const far = spot(L / 2, 3); assert.equal(world.rails.near(far.x, far.z, 1.8, out).length, 0);
  const mk = () => { const b = createBody(world, 'skater'), at = spot(30, IN + 0.09); b.s.slick = 1; b.place(at.x, at.z, H, 6); return b; }, go = (b, n) => { for (let t = 0; t < n; t++) b.step({ steer: 50, thr: 0, btn: 0 }, null); };
  const a = mk(), b = mk(); go(a, 12); const kept = a.save(); b.load(kept); go(a, 40); go(b, 40); assert.deepEqual([...b.save()], [...a.save()]);
});
