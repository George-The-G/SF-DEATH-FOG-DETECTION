// A part of the city with the level generator's steps (site/v3/city/real.js): which files count, the roof colors, and that a city without them stays as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import { realFiles, putRoofs, paintRoofs, plainRoofs, seatTrees, standBushes } from '../../site/v3/city/real.js';
import { SETS } from '../../site/v3/city/sets.js';

const K = ['ROOFS', 'PHOTO', 'NEAR', 'PATCH', 'BUSHES'];
const whole = { patch: 'game/data/terrain_ggh.bin', photoBox: [0, 0, 10, 10], ...Object.fromEntries(K.flatMap((k) => [[k, `lasercity/try/${k.toLowerCase()}.0a1b2c3d4e.${k === 'PHOTO' ? 'webp' : 'bin'}`], [`${k}_BYTES`, 9]])) };

test('all of its files or none; of the cities of the app only whole names them', () => {
  assert.equal(Object.keys(realFiles(whole)).length, 12);
  for (const k of [...K, 'patch', 'photoBox']) assert.deepEqual(realFiles({ ...whole, [k]: undefined }), {});
  assert.deepEqual(realFiles({ ...whole, NEAR: '../secret.bin' }), {});
  for (const [id, s] of Object.entries(SETS)) assert.equal(Object.keys(realFiles(s)).length, id === 'whole' ? 12 : 0, id);
});

test('roof colors belong to their buildings', () => {
  const b = new Uint8Array(8 + 8 + 8), dv = new DataView(b.buffer); dv.setUint32(0, 0x31465244, true); dv.setUint32(4, 1, true); dv.setUint32(8, 1, true); dv.setUint32(12, 2, true); b.set([1, 2, 3, 4, 5, 6], 16);
  const squares = [{ foot: [0] }, { foot: [0, 0] }]; putRoofs(squares, b.buffer); assert.deepEqual([...squares[1].roof], [1, 2, 3, 4, 5, 6]); assert.equal(squares[0].roof, undefined);
  assert.throws(() => putRoofs([{ foot: [0] }, { foot: [0] }], b.buffer), /another city/);
});

test("a level's houses get their roof colors, and stand without them if the file is broken", async () => {
  const { loadHouses } = await import('../../site/v3/city/laser.js'), { readFileSync } = await import('node:fs'), at = 'game/tracks/old-san-marcos/', read = async (p) => { const b = readFileSync(new URL(`../../site/v3/${p}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const { fetcher } = await import('../../site/v3/city/laser_parts.js'), list = JSON.parse(readFileSync(new URL(`../../site/v3/${at}laser.json`, import.meta.url))), plain = await loadHouses(fetcher(read), { city: list.city }, at), n = plain.squares.map((q) => q.foot.length);
  const size = 8 + n.reduce((s, k) => s + 8 + k * 3 + (4 - k * 3 % 4) % 4, 0), b = new Uint8Array(size), dv = new DataView(b.buffer); dv.setUint32(0, 0x31465244, true); dv.setUint32(4, n.length, true); let o = 8; n.forEach((k, i) => { dv.setUint32(o, i, true); dv.setUint32(o + 4, k, true); b.fill(i + 1, o + 8, o + 8 + k * 3); o += 8 + k * 3 + (4 - k * 3 % 4) % 4; });
  const get = (roofs) => (p, bytes) => (p.endsWith('roofs.bin') ? Promise.resolve(roofs) : fetcher(read)(p, bytes)), R = { ...list, roofs: { file: 'roofs.bin', bytes: size } }, warn = console.warn;
  const own = await loadHouses(get(b.buffer), R, at); own.squares.forEach((q, i) => assert.deepEqual([q.roof.length, q.roof[0]], [n[i] * 3, i + 1]));
  console.warn = () => {}; try { const c = await loadHouses(get(new ArrayBuffer(16)), R, at); assert.ok(c.squares.length === n.length && c.squares.every((q) => !q.roof)); } finally { console.warn = warn; }
});

test("a level's plain materials take roof colors, each with a shader of its own", () => {
  const make = (f) => plainRoofs({ onBeforeCompile: f }), a = make((s) => { s.vertexShader += '//a'; }), b = make((s) => { s.vertexShader += '//b'; }); assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
  const s = { vertexShader: '#include <common>\n#include <defaultnormal_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' }; a.onBeforeCompile(s); assert.match(s.vertexShader, /attribute vec3 aRoof[\s\S]*\/\/a/); assert.match(s.fragmentShader, /diffuseColor\.rgb = vRoofC\.rgb/);
});

test('trees go along with the ground, and only where it moved', () => {
  const S = { n: 3, x: [1, 2, 20], z: [1, 2, 20], y: Float32Array.of(5, 5, 5) };
  seatTrees(S, { before: { at: () => 5 }, ground: { at: (x) => (x === 1 ? 8 : 5.01) } }); assert.deepEqual([...S.y], [8, 5, 5]);
  const W = { n: 2, x: [1, 2], z: [1, 2], y: Float32Array.of(8, 8) }; // on a sidewalk 3 m over the ground of before
  seatTrees(W, { before: { at: () => 5 }, ground: { at: (x) => (x === 1 ? 7.9 : 9) } }); assert.deepEqual([...W.y], [8, 9]);
});

test('bushes stand on the drawn ground', () => { const B = standBushes({ x: [0], z: [0], y: Float32Array.of(3), h: Float32Array.of(1) }, { at: () => 10 }); assert.equal(B.y[0], 15); assert.ok(B.h[0] >= 1); });

test('the wall shader still has the lines that take a roof color', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../../site/v3/game/render/city.js', import.meta.url), 'utf8');
  const vs = /const BLD_VS = `([\s\S]*?)`;/.exec(src)[1], fs = /const BLD_FS = `([\s\S]*?)\n  \}`;/.exec(src)[1];
  assert.match(paintRoofs({ vertexShader: vs, fragmentShader: fs }).fragmentShader, /vRoofC\.a > \.5/);
});

test('any of its files may be missing: the city opens without it, and says when it stands on the plain ground', async () => {
  const { readFile } = await import('node:fs/promises'), { loadLaser, loadLaserGround } = await import('../../site/v3/city/laser.js'), { loadGround } = await import('../../site/v3/city/ground.js'), F = SETS.whole, site = new URL('../../site/v3/', import.meta.url);
  const shown = globalThis.createImageBitmap, warn = console.warn; globalThis.createImageBitmap = async () => ({}); console.warn = () => {};
  try {
    for (const gone of [null, ...K]) {
      const read = async (p) => { if (gone && p === F[gone]) throw new Error('404'); const b = await readFile(new URL(p, site)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
      const land = await loadLaserGround(read, 'whole'), plain = gone === 'NEAR' || gone === 'PATCH'; assert.equal(!!land.plain, plain, gone);
      const G = await loadGround(async (p) => land.get(p) || read(p), land.get('near')); assert.equal(!!G.terrain.near, !plain, gone); land.done(G.terrain); // as app.js does
      const L = await loadLaser(read, 'whole'), R = await L.real(); assert.equal(R.ground, G.terrain, 'laid once'); assert.equal(!!R.photo, gone !== 'PHOTO', gone); assert.equal(!!R.bushes, gone !== 'BUSHES', gone);
      assert.equal(L.squares.some((q) => q.roof), gone !== 'ROOFS', gone);
    }
  } finally { globalThis.createImageBitmap = shown; console.warn = warn; }
});
