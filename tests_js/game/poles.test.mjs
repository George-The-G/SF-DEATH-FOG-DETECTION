/* The real utility poles and wires (site/v3/city/poles.js): node --test tests_js/game/poles.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parsePoles, plantPoles, loadPoles } from '../../site/v3/city/poles.js';
import { FILE, BYTES } from '../../site/v3/city/poles_file.js';
import { loadLaser, loadLaserGround } from '../../site/v3/city/laser.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';

const site = new URL('../../site/v3/', import.meta.url), buf = (u) => { const b = readFileSync(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, read = async (p) => buf(new URL(p, site));
const L = await loadLaser(read), land = await loadLaserGround(read), data = await loadWorld({ base: site.href + '?', read: async (u) => { const p = u.slice(u.indexOf('?') + 1); return land.get(p) || read(p); } });
const world = createWorld({ ...data, graph: { ...data.graph, passages: L.passages }, walls: L.walls() });
const raw = gunzipSync(readFileSync(new URL(FILE, site))), whole = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), N = parsePoles(whole);

test('the file is the one its name says, small, and a cut or foreign one is refused', async () => {
  assert.equal(raw.length, BYTES); assert.ok(FILE.includes(createHash('sha1').update(raw).digest('hex').slice(0, 10))); assert.ok(statSync(new URL(FILE, site)).size < 2e6);
  assert.throws(() => parsePoles(whole.slice(0, whole.byteLength - 400))); assert.throws(() => parsePoles(new ArrayBuffer(64)));
  await assert.rejects(loadPoles(async () => { throw new Error('404'); }, world)); await assert.rejects(loadPoles(async () => whole.slice(0, 4000), world)); assert.ok((await loadPoles(read, world)).network);
});

test('every wire is a sound one: it hangs from a pole, not too long, and clear of the street', () => {
  const at = new Map(), key = (x, z) => Math.floor(x / 4) * 100003 + Math.floor(z / 4); for (const p of N.poles) { const k = key(p[0], p[1]); if (!at.has(k)) at.set(k, []); at.get(k).push(p); }
  const held = (x, z) => { for (let a = -4; a <= 4; a += 4) for (let b = -4; b <= 4; b += 4) for (const p of at.get(key(x + a, z + b)) || []) if (Math.hypot(p[0] - x, p[1] - z) < 4) return true; return false; };
  let loose = 0, low = 0, utility = 0; const o = {};
  for (const [x, y, z, u, v, w, sag, kind] of N.wires) {
    const l = Math.hypot(u - x, w - z); assert.ok([x, y, z, u, v, w, sag].every(Number.isFinite) && l < 130 && sag >= 0 && sag < 5, `${l} ${sag}`); if (kind > 2) continue;
    utility++; if (!held(x, z)) loose++; world.surface((x + u) / 2, (z + w) / 2, 0, 0, o); if (o.onRoad && (y + v) / 2 - sag - o.y < 3) low++;
  }
  assert.ok(loose < utility * .01, `${loose} of ${utility} wires start at no pole`); assert.ok(low < utility * .01, `${low} of ${utility} hang low over a street`);
});

test('poles stand on the ground, off the streets and out of the walls', () => {
  const net = plantPoles(N, world), o = {}; let n = 0, bad = 0;
  for (const [x, z] of [[5160, -7370], [11450, -7000], [11440, -5630], [6000, -10500]]) for (const [px, foot, pz, top] of net.near(x, z, 300).poles) { n++; assert.ok(top - foot > 3.9 && top - foot < 40, `${top - foot}`); if (world.surface(px, pz, 0, 0, o).onRoad || world.collide(px, pz, .1, o).hits) bad++; }
  assert.ok(n > 40, `${n} poles`); assert.ok(bad < n * .05, `${bad} of ${n}`);
});
