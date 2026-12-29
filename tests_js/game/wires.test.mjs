/* Wires that are held at both ends (tools/game/wires.mjs), on a made-up street: node --test tests_js/game/wires.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { KIND, parseHeld, parsePoles } from '../../site/v3/city/poles.js';
import { checkWires, hang, pack } from '../../tools/game/wires.mjs';

// a street 12 m wide along x, level ground, a row of houses 8 m high from z = 10 to 16; tracks at z = -1.5 and 1.5
const inside = (x, z) => z >= 10 && z <= 16, look = { ground: () => 0, track: () => 0, roof: (x, z) => (inside(x, z) ? 8 : -Infinity), wall: inside, street: (x, z) => Math.abs(z) < 6, free: (x, z) => Math.abs(z) >= 6 && !inside(x, z), clear: (x, z) => look.free(x, z) && !(x > 40 && x < 46), buried: (x, y) => y < 0, // a driveway from x = 40 to 46
  face(x, z, y, r) { for (let d = 0; d <= r; d += 0.2) if (inside(x, z + d) && y < 8) return [x, z + d]; return null; } };
const T = [-1.5, 1.5].map((z) => ({ kind: 0, p: [[0, z], [200, z]], y: [0, 0] })), pole = (x, z, top = 11, steel = 0) => [x, z, top, steel, 0, [], true], row = (a, b, off, y = 10, kind = KIND.conductor) => [0, y, 0, 0, y, 0, 0.5, kind, true, a, b, off, off];
const file = (poles, wires, tracks = T) => { const made = hang({ poles, wires }, tracks, look), raw = pack(made), b = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length); return { made, buffer: b, N: parseHeld(b), wrong: checkWires(parseHeld(b), look) }; };
const of = (N, kind) => N.links.filter((l) => l[7] % 8 === kind);

test('a wire beside a pole gets a crossarm, one near the middle lies on the pole', () => {
  const { N, wrong } = file([pole(20, 7), pole(60, 7)], [row(0, 1, 1.1), row(0, 1, -1.1), row(0, 1, 0.2, 8, KIND.cable)], []);
  assert.deepEqual(wrong, []); assert.equal(N.links.length, 3); for (const p of N.poles) { assert.equal(p[5].length, 1); assert.ok(p[5][0][1] >= 1.1); }
});

test('a pole on the street steps aside and its wires go with it; two on one spot become one', () => {
  const { N, wrong } = file([pole(20, 5), pole(60, 7), pole(60.5, 7.2)], [row(0, 1, 0), row(0, 2, 1)], []);
  assert.deepEqual(wrong, []); assert.equal(N.poles.length, 2); assert.ok(N.poles.every((p) => Math.abs(p[1]) >= 6)); assert.equal(N.links.length, 2);
});

test('a line to a house ends at the wall, one to nowhere is left out', () => {
  const drop = (x, z) => [20, 7, 7, x, 6, z, 0.3, KIND.drop, true], { N, wrong } = file([pole(20, 7)], [drop(26, 12), drop(26, -20)], []);
  assert.deepEqual(wrong, []); assert.equal(N.links.length, 1); assert.equal(N.holds.length, 1); assert.ok(Math.abs(N.holds[0][2] - 10) < 0.3 && N.holds[0][3] === 0);
});

test('streetcar tracks get their wire: over the middle, a hanger at most every 36 m, held on both sides', () => {
  const { N, wrong } = file([], []); assert.deepEqual(wrong, []); assert.ok(N.poles.length >= 10);
  for (const z of [-1.5, 1.5]) { const x = N.holds.filter((h) => h[3] === 1 && h[2] === z).map((h) => h[0]).sort((a, b) => a - b); assert.ok(x[0] < 5 && x.at(-1) > 195); for (let i = 1; i < x.length; i++) assert.ok(x[i] - x[i - 1] <= 37, `${x[i - 1]} to ${x[i]}`); }
  assert.ok(of(N, KIND.contact).length >= 10); assert.ok(N.holds.every((h) => h[3] === 0 || Math.abs(h[1] - 5.7) < 0.01));
  assert.equal(parsePoles(pack(hang({ poles: [], wires: [] }, T.map((t) => ({ ...t, kind: 1 })), look)).buffer).wires.length, 0); // a cable car has none
});

test('the check finds a wire that hangs from nothing', () => {
  const { made } = file([], []), broken = { ...made, links: made.links.filter((l) => l.kind !== KIND.span) }, raw = pack(broken);
  assert.ok(checkWires(parseHeld(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), look).length > 0);
});

test('no rule puts a pole into a driveway; one that was measured there stays; nothing hangs in the ground', () => {
  const { made, N, wrong } = file([[43, 7, 11, 1, 0, [], false], pole(44.5, -7), pole(80, 7)], [row(0, 2, 0), row(1, 2, 0)]); assert.deepEqual(wrong, []);
  assert.ok(N.poles.every((p) => p[6] || !(p[0] > 40 && p[0] < 46))); assert.ok(N.poles.some((p) => p[6] && p[0] === 44.5));
  const low = { ...made, holds: made.holds.map((h) => [h[0], h[1] - 9, h[2], h[3]]) }, raw = pack(low); assert.ok(checkWires(parseHeld(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), look).some((w) => /in the ground/.test(w)));
});

test('beside a bridge the wire goes straight on, at a house it ends', () => {
  const p = [0, 20, 40, 60, 80, 100, 120, 140].map((x) => [x, 0]), t = { kind: 0, p, y: [9, 9, 3, 3, 9, 9, 9, 9], off: [false, true, true, true, false, true, false, false], house: [false, false, false, false, false, true, false, false] }, up = { ...look, track: (x, z, dx, dz, last) => last };
  const { N } = (() => { const raw = pack(hang({ poles: [], wires: [] }, [t], up)); return { N: parseHeld(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)) }; })(), h = N.holds.filter((q) => q[3] === 1);
  assert.ok(h.length > 3 && h.every((q) => Math.abs(q[1] - 14.7) < 0.2), `${h.map((q) => q[1])}`); assert.ok(!h.some((q) => q[0] > 101 && q[0] < 119)); assert.ok(h.some((q) => q[0] > 119));
});
