/* The build rules for made objects (world/build.js) and the check a level goes through (tools/tracks/check_build.mjs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { corners, faults, linkFaults, lowest, reachFaults, ROOT, stripFaults, gap } from '../../site/v3/game/world/build.js';
import { tower } from '../../site/v3/game/world/power.js';
import { post } from '../../site/v3/game/world/edge.js';
import { buildFence, createFences, KINDS } from '../../site/v3/game/world/fence.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';
import { COLS, ringOf, rootsOf } from '../../site/v3/city/laser_parts.js';
import { checkBuild, housesOf } from '../../tools/tracks/check_build.mjs';

const flat = () => 0, bar = (a, b, w = 0.2) => ({ a, b, w, c: [1, 1, 1] });
const DESIGNS = [
  { kind: 'lattice', hold: [[-2.5, 0], [-2.5, -2.5], [-2.5, -5], [2.5, 0], [2.5, -2.5], [2.5, -5]], peak: 2.5 }, { kind: 'lattice', hold: [[-7, 0], [0, 0], [7, 0]], peak: 2.5 }, { kind: 'lattice', hold: [[-1.5, 0], [0, 0], [1.5, 0]], peak: 2.5 },
  { kind: 'frame', hold: [[-3, 0], [0, 0], [3, 0]], peak: 0 }, { kind: 'frame', hold: [[-1.5, 0], [0, 1.9], [1.5, 0]], peak: 0 }, { kind: 'pole', hold: [[-0.9, 0], [0.9, -2], [-0.9, -4]], peak: 0 }];

test('the distance between two bars', () => { assert.equal(gap([0, 0, 0], [2, 0, 0], [1, 1, -1], [1, 1, 1]), 1); assert.equal(gap([0, 0, 0], [1, 0, 0], [3, 0, 0], [4, 0, 0]), 2); assert.equal(gap([0, 0, 0], [0, 4, 0], [0, 2, 0], [0, 2, 0]), 0); });

test('every design of tower stands, holds together and is balanced, low and high, on level ground and on a slope', () => {
  for (const d of DESIGNS) for (const top of [11, 18, 30, 60]) for (const ground of [flat, (x) => -0.3 * x]) {
    const t = tower([0, 0, 0, top, 30, 0], d, ground); assert.deepEqual(faults(t, ground), [], `${d.kind} ${top}`); assert.equal(Object.keys(t.holds).length, d.hold.length + (d.peak ? 1 : 0));
    if (d.kind !== 'pole') { const a = Math.PI / 6, side = t.parts.flatMap((p) => [p.a, p.b]).map(([x, , z]) => -Math.sin(a) * x + Math.cos(a) * z); assert.ok(Math.abs(Math.max(...side) + Math.min(...side)) < 1e-6, 'one side is longer'); }
  }
});

test('the check finds what George saw: an insulator in the air, a wire that ends beside the tower', () => {
  const t = tower([0, 0, 0, 30, 0, 0], DESIGNS[0], flat), loose = { parts: [...t.parts, bar([0, 30, 4], [0, 28.6, 4])], holds: { ...t.holds, 9: [0, 28.6, 4] } };
  assert.match(faults(loose, flat).join(), /floats/); assert.match(faults({ ...t, holds: { ...t.holds, 9: [0, 28.6, 4] } }, flat).join(), /hold 9 is not on/);
  assert.match(faults({ parts: [bar([0, 1, 0], [0, 3, 0])] }, flat).join(), /does not stand/);
  const two = [t, t]; assert.deepEqual(linkFaults([{ from: [0, 0], to: [1, 0] }, { from: [0, -1], to: [1, -1] }], two), []);
  assert.equal(linkFaults([{ from: [0, 7], to: [1, 0] }], two).length, 1); assert.equal(linkFaults([{ from: [0, 0], to: [0, 1] }], two).length, 1);
  assert.match(linkFaults([{ from: [0, 0], to: [1, 0] }, { from: [0, 1], to: [1, 0] }], two).join(), /shares a hold/);
});

test('a marker post is one piece, and a strip along the road rests on the ground', () => {
  assert.deepEqual(faults(post({ x: 3, y: 0, z: 4 }), flat), []); assert.match(faults(post({ x: 3, y: 0.4, z: 4 }), flat).join(), /foot 0 is/); assert.deepEqual(faults(post({ x: 3, y: 0.4, z: 4, foot: 0 }), flat), []);
  const line = [0, 3, 6].map((x) => ({ x, y: 0, z: 0, h: 0.1 })); assert.deepEqual(stripFaults(line, flat, 3), []);
  assert.match(stripFaults([line[0], line[2]], flat, 3).join(), /hole/); assert.match(stripFaults(line, () => -1, 3).join(), /off the ground/);
});

test('what stands on a slope reaches the ground under its whole footprint', () => {
  const slope = (x, z) => -0.5 * x + 0.2 * z, P = new Float32Array([10, 5, 0.7, 12, 8, 6, 2, 1, 0]), ring = ringOf(P, 0), low = lowest(ring, slope), foot = [slope(10, 5)];
  assert.equal(P.length, COLS); assert.deepEqual(ring, corners(P[0], P[1], Math.cos(P[2]), Math.sin(P[2]), 12, 8)); assert.ok(low < foot[0] - 3);
  assert.match(reachFaults(ring, foot[0], slope).join(), /ends 3\.\d+ m over the ground/); const deep = rootsOf(P, foot, slope)[0]; assert.ok(Math.abs(foot[0] - deep - (low - ROOT)) < 1e-4); assert.deepEqual(reachFaults(ring, foot[0] - deep, slope), []);
  assert.equal(rootsOf(P, [-40], slope)[0], Math.fround(ROOT)); assert.ok(rootsOf(P, foot, () => NaN)[0] > 0);
  const [a, b] = ring, L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = L / Math.ceil(L / 2) * 0.5, X = a[0] + (b[0] - a[0]) * at / L, Z = a[1] + (b[1] - a[1]) * at / L, ditch = (x, z) => foot[0] - 2 * Math.max(0, 1 - Math.hypot(x - X, z - Z) / 0.8); // narrower than 2 m, on one side of the house
  assert.deepEqual(reachFaults(ring, foot[0] - rootsOf(P, foot, ditch)[0], ditch), [], 'the wall also reaches into a narrow ditch');
  const t = tower([0, 0, 0, 30, 30, 0], DESIGNS[0], flat); assert.equal(t.feet.length, 4); assert.match(faults(t, (x) => (x > 0 ? 0 : -2)).join(), /foot \d is 1\.70 m over the ground/); // three legs on the ground are not enough
});

const LEVELS = ['tuna-canyon', 'old-san-marcos', 'mt-hamilton', 'san-jose-r4w', 'hwy35-skyline-r4w', 'jamison-creek', 'montevina-road', 'cowtown-024520'];
for (const id of LEVELS) test(`${id}: every house stands in the ground, near and far`, async () => {
  const dir = `${BASE}game/tracks/${id}/`, data = await loadWorld({ base: BASE, dataDir: `game/tracks/${id}/`, buildings: null, drawn: true, read }), houses = await housesOf(dir, read), { checked, wrong } = checkBuild(data, houses);
  assert.deepEqual(wrong, []); assert.ok(checked.house > 5); if (id !== 'tuna-canyon') return;
  houses[0].foot[houses[0].parts[8]] += 30; assert.match(checkBuild(data, houses).wrong.join(), /it would stand on \d\d m of wall/); // a wrong measurement is not hidden under a tall wall
});

const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, BASE = new URL('../../site/v3/', import.meta.url).href;
for (const [id, kinds] of [['old-san-marcos', ['tower', 'wire']], ['tuna-canyon', ['post', 'curb']]]) test(`${id} keeps the build rules`, async () => {
  const data = await loadWorld({ base: BASE, dataDir: `game/tracks/${id}/`, buildings: null, drawn: true, read }); const { checked, wrong } = checkBuild(data); assert.deepEqual(wrong, []); for (const k of kinds) assert.ok(checked[k] > 20, k);
  if (data.power) { data.power.towers[3][3] -= 25; assert.match(checkBuild(data).wrong.join(), /above the ground|floats/); } // and it notices a tower that sank
  if (id === 'old-san-marcos') { const T = data.power.towers; T[3][3] += 25; const [x] = T[5], [, , foot] = T[6]; T[5][0] = -50; T[6][2] += 20; const out = checkBuild(data).wrong.join('\n'); assert.match(out, /tower 5: it stands outside/); assert.match(out, /tower 6: its foot is/); T[5][0] = x; T[6][2] = foot; assert.deepEqual(checkBuild(data).wrong, []); }
});

test('a playground page gets every folder that the app loads its code from', async () => {
  const text = (f) => readFile(new URL(`../../${f}`, import.meta.url), 'utf8'), list = /for \(const d of \[([^\]]+)\]\) cpSync/.exec(await text('tools/play/build.mjs'))[1], app = await text('site/v3/app.js');
  for (const [, folder] of app.matchAll(/^import .* from '\.\/([\w-]+)\//gm)) assert.ok(list.includes(`'${folder}'`), `${folder} is missing in tools/play/build.mjs`);
});

test('fences keep the build rules on level ground, on slopes and over a hollow', () => {
  const grounds = [flat, (x, z) => -0.25 * x + 0.15 * z, (x) => 0.2 * Math.sin(x)];
  for (const kind of KINDS) for (const ground of grounds) for (const n of [2, 9]) for (const side of [-1, 1]) {
    const line = Array.from({ length: kind === 'gate' ? 2 : n }, (_, i) => { const x = i * (kind === 'gate' ? 4.2 : 2.6), z = 0.2 * i; return { x, z, y: ground(x, z), foot: ground(x, z) - 0.4, side }; }), low = (x, z) => ground(x, z) - 0.4;
    const f = buildFence(kind, line, low); assert.ok(f.objects.length); for (const o of f.objects) assert.deepEqual(faults(o, low), [], kind); assert.deepEqual(linkFaults(f.links, f.objects), [], kind);
    for (const [a, b] of f.sheets) assert.ok(a[1] < low(a[0], a[2]) && b[1] < low(b[0], b[2]), 'one can look under the netting'); assert.equal(f.sheets.length, kind === 'chain' ? n - 1 : 0);
    if (kind === 'boards') for (const b of f.objects.flatMap((o) => o.parts.filter((p) => p.way))) assert.ok((b.a[2] - line[0].z - 0.2 * b.a[0] / 2.6) * side < 0, 'its boards face the road'); // the street runs along x here, so its right side is z > 0
  }
});

test('a gate is as wide in a hairpin as on a straight, and no fence stands on the road', async () => {
  const data = await loadWorld({ base: BASE, dataDir: 'game/tracks/tuna-canyon/', buildings: null, drawn: true, read }), w = createWorld(data), all = createFences(w, data.fences), sf = {}; assert.ok(all.length > 20);
  for (const { kind, line } of all) { if (kind === 'gate') assert.ok(Math.abs(Math.hypot(line[1].x - line[0].x, line[1].z - line[0].z) - 4.2) < 0.05); for (const p of line) assert.ok(!w.surface(p.x, p.z, 0, 0, sf, p.y).onRoad); }
  assert.deepEqual(createFences(w, { v: 1, fences: [['hedge', 0, 1, 0, 10, 2]] }), []); // a kind of a newer version is left out
});
