/* The place that builds itself on the Overworld: every part comes in, in order, for the city and for a generated road; a missing file leaves out only that part; end() frees it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const T3 = process.env.THREE_PATH, V3 = new URL('../../site/v3/', import.meta.url), skip = T3 && existsSync(T3) ? false : 'needs THREE_PATH';
const file = async (u) => { const b = readFileSync(new URL(u.replace(/^\.\//, ''), V3)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };

async function site(o, read = file) {
  const THREE = await import(pathToFileURL(T3).href), { createBuild, prepare } = await import('../../site/v3/overworld_build.js'), { parseTerrain } = await import('../../site/v3/game/world/terrain.js');
  const g = parseTerrain(await file(`${o.dir}terrain_city.bin`)), parent = new THREE.Group(), camera = new THREE.PerspectiveCamera(50, 1, 4, 60000), box = [g.x0, g.z0, g.x0 + (g.nx - 1) * g.cell, g.z0 + (g.nz - 1) * g.cell], heart = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]; camera.position.set(heart[0], 1500, heart[1] + 1500);
  const b = createBuild({ THREE, parent, camera, meta: {}, at: (x, z) => g.at(x, z), box, ex: 1, heart, reach: 12000, touch: true, changed() {}, prepared: prepare({ THREE, sf: o.sf, dir: o.dir, ex: o.ex || 1, read }), ...o });
  const until = async (ok) => { for (let i = 0; i < 4000 && !ok(); i++) { b.update({ eye: camera.position, far: 2100, high: 800, fov: 50, still: true }); await new Promise((r) => setTimeout(r, 1)); } assert.ok(ok(), JSON.stringify(b.state)); };
  return { b, parent, until };
}
const quiet = async (f) => { const w = console.warn; console.warn = () => {}; try { await f(); } finally { console.warn = w; } };

test('the city comes in part by part and goes again', { skip }, async () => {
  const { b, parent, until } = await site({ sf: true, dir: 'game/data/', ex: 1.5 }); await until(() => b.state.left === 0);
  b.state.done.sort(); assert.deepEqual(b.state, { done: ['buildings', 'freeways', 'ground', 'poles', 'streets', 'trees'], left: 0, failed: [], beside: false }); assert.ok(parent.children[0].children.length >= 6); b.end(); assert.equal(parent.children.length, 0);
});
test('a generated road goes through the same list', { skip }, async () => {
  const dir = 'game/tracks/tuna-canyon/', { b, until } = await site({ sf: false, dir, meta: JSON.parse(readFileSync(new URL(`${dir}meta.json`, V3))) }); await until(() => b.state.left === 0); assert.deepEqual(b.state.done.sort(), ['buildings', 'streets', 'trees']); b.end();
});
test('a file that is missing leaves out only its part', { skip }, () => quiet(async () => {
  const { b, until } = await site({ sf: false, dir: 'game/tracks/jamison-creek/' }, (u) => (/stand\.bin$/.test(u) ? Promise.reject(new Error('404')) : file(u))); await until(() => b.state.left === 0); assert.deepEqual([b.state.done.sort(), b.state.failed], [['buildings', 'streets'], ['trees']]); b.end();
}));
