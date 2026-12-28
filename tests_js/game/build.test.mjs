/* The build rules for made objects (world/build.js) and the check a level goes through (tools/tracks/check_build.mjs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { faults, linkFaults, stripFaults, gap } from '../../site/v3/game/world/build.js';
import { tower } from '../../site/v3/game/world/power.js';
import { post } from '../../site/v3/game/world/edge.js';
import { loadWorld } from '../../site/v3/game/world/index.js';
import { checkBuild } from '../../tools/tracks/check_build.mjs';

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
  assert.deepEqual(faults(post({ x: 3, y: 0, z: 4 }), flat), []); assert.notDeepEqual(faults(post({ x: 3, y: 0.4, z: 4 }), flat), []);
  const line = [0, 3, 6].map((x) => ({ x, y: 0, z: 0, h: 0.1 })); assert.deepEqual(stripFaults(line, flat, 3), []);
  assert.match(stripFaults([line[0], line[2]], flat, 3).join(), /hole/); assert.match(stripFaults(line, () => -1, 3).join(), /off the ground/);
});

const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, BASE = new URL('../../site/v3/', import.meta.url).href;
for (const [id, kinds] of [['old-san-marcos', ['tower', 'wire']], ['tuna-canyon', ['post', 'curb']]]) test(`${id} keeps the build rules`, async () => {
  const data = await loadWorld({ base: BASE, dataDir: `game/tracks/${id}/`, buildings: null, drawn: true, read }); if (id === 'tuna-canyon') data.edge = JSON.parse(await readFile(new URL('../../site/v3/game/tracks/tuna-canyon/edge.json', import.meta.url))); const { checked, wrong } = checkBuild(data); assert.deepEqual(wrong, []); for (const k of kinds) assert.ok(checked[k] > 20, k);
  if (data.power) { data.power.towers[3][3] -= 25; assert.match(checkBuild(data).wrong.join(), /above the ground|floats/); } // and it notices a tower that sank
  if (id === 'old-san-marcos') { const T = data.power.towers; T[3][3] += 25; const [x] = T[5], [, , foot] = T[6]; T[5][0] = -50; T[6][2] += 20; const out = checkBuild(data).wrong.join('\n'); assert.match(out, /tower 5: it stands outside/); assert.match(out, /tower 6: its foot is/); T[5][0] = x; T[6][2] = foot; assert.deepEqual(checkBuild(data).wrong, []); }
});
