/* What a PUBLISHED page loads: a release puts ?v=... behind the names of the game's files (live_ci/stamp_version.py). Everything here runs on such a copy of site/v3.
   Until 2026-12-29 the published page missed the measured city's own streets and ground under those names, and rode the old city's without a word.   node --test tests_js/game/published.test.mjs */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), work = mkdtempSync(join(tmpdir(), 'published-')), copy = join(work, 'v3'); after(() => rmSync(work, { recursive: true, force: true }));
cpSync(join(ROOT, 'site/v3'), copy, { recursive: true });
const py = ['python3', 'python'].find((p) => spawnSync(p, ['-c', '']).status === 0), skip = py ? false : 'no Python here';
if (py) { const r = spawnSync(py, [join(ROOT, 'live_ci/stamp_version.py'), copy], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); }
const bare = (p) => p.replace(/^\.\//, '').replace(/\?.*$/, '');

/// The city as app.js, city/join.js and made.js make it, from the scripts of dir. asked: every file it read.
async function city(dir) {
  const v = /\?v=\w+/.exec(readFileSync(join(dir, 'app.js'), 'utf8'))?.[0] || '', mod = (p) => import(pathToFileURL(join(dir, p)).href + v), asked = [], read = async (p) => { asked.push(p); const b = readFileSync(join(dir, bare(p))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  const [G, L, C, R, W, M] = await Promise.all(['city/ground.js', 'city/laser.js', 'city/cities.js', 'game/world/roads.js', 'game/world/index.js', 'city/made.js'].map(mod)), said = [], warn = console.warn; console.warn = (...a) => said.push(a.join(' '));
  try {
    const name = C.DEFAULT.beta, LAND = L.loadLaserGround(read, name), from = G.readFrom(LAND, read), own = await LAND;
    await R.loadStreets({ base: './', read: from }); const ground = await G.loadGround(from, own.get('near')), files = new G.Files(ground.files), laser = await L.loadLaser(read, name);
    const data = await W.loadWorld({ base: '', buildings: null, read: async (p) => files.get(p) || from(p) }); data.terrain = ground.terrain;
    const { world } = await M.makeCity({ F: { createWorld: W.createWorld }, data, measured: true, fine: own.fine, plain: !!own.plain, laser, parking: true }); return { v, asked, said, own, world, data };
  } finally { console.warn = warn; }
}

test('a published page rides the same city as the files in the repository', { skip }, async () => {
  const a = await city(join(ROOT, 'site/v3')), b = await city(copy); assert.match(b.v, /^\?v=/);
  assert.equal(b.data.worldId, a.data.worldId); assert.deepEqual(b.world.graph.edgeHalfW, a.world.graph.edgeHalfW);
  const g = a.world.graph; for (let i = 0; i < g.px.length; i += 97) assert.equal(b.world.surface(g.px[i] + 6, g.pz[i] + 6).y, a.world.surface(g.px[i] + 6, g.pz[i] + 6).y);
  for (const c of [a, b]) { assert.deepEqual(c.said, []); assert.deepEqual(c.asked.filter((p) => c.own.has(p)), [], 'read from the server although the measured city brings it'); }
  assert.deepEqual(b.asked.map(bare).sort(), a.asked.map(bare).sort());
});

test('what is asked for by its versioned name is found, and a missing map file is not passed over in silence', { skip }, async () => {
  const { Files, readFrom } = await import('../../site/v3/city/ground.js'), f = new Files([['game/data/a.bin?v=12ab', 1]]), said = [], warn = console.warn;
  for (const p of ['game/data/a.bin', './game/data/a.bin', 'game/data/a.bin?v=99']) { assert.equal(f.get(p), 1); assert.ok(f.has(p)); } assert.equal(new Files(f).get('game/data/a.bin'), 1);
  console.warn = (m) => said.push(m); try { assert.equal(await readFrom(Promise.resolve(f), async () => 2)('game/data/b.bin?v=1'), 2); assert.equal(await readFrom(Promise.resolve(null), async () => 3)('game/data/b.bin'), 3); } finally { console.warn = warn; }
  assert.equal(said.length, 1); assert.match(said[0], /^map file not in the measured city: game\/data\/b\.bin/);
});

test('every map file that a published script names is there', { skip }, () => {
  const lost = [], walk = (d) => { for (const e of readdirSync(join(copy, d), { withFileTypes: true })) { const p = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { if (!['tracks', 'live', 'live_beta', 'try', 'story'] /* story: a page of its own with its own data */.includes(e.name)) walk(p); } else if (e.name.endsWith('.js')) for (const [, , f] of readFileSync(join(copy, p), 'utf8').matchAll(/(['"])((?:game\/data|lasercity|data)\/[\w./-]+\.(?:bin|json|webp|png|jpg)(?:\?v=\w+)?)\1/g)) if (!f.startsWith('lasercity/try/') && !existsSync(join(copy, bare(f)))) lost.push(`${p}: ${f}`); } };
  walk(''); assert.deepEqual(lost, []);
});

test('the Overworld finds the ground files its worker hands over', { skip }, async () => {
  const src = readFileSync(join(copy, 'overworld_build.js'), 'utf8'); assert.match(src, /new Files\(d\.files\)/, 'a worker hands over a plain Map');
  const v = /\?v=\w+/.exec(readFileSync(join(copy, 'app.js'), 'utf8'))[0], load = (p) => import(pathToFileURL(join(copy, p)).href + v), [G, L, C] = await Promise.all(['city/ground.js', 'city/laser.js', 'city/cities.js'].map(load));
  const read = async (p) => { const b = readFileSync(join(copy, bare(p))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, own = await L.loadLaserGround(read, C.DEFAULT.beta), a = await G.loadGround(G.readFrom(own, read));
  const got = structuredClone(new Map(a.files)), files = new G.Files(got), b = await G.loadGround(async (n) => { const x = files.get(n); if (!x) throw new Error(`${n} is not there`); return x; });
  for (let i = 0; i < 50; i++) assert.equal(b.at(i * 90 - 2000, i * 70 - 1500), a.at(i * 90 - 2000, i * 70 - 1500));
});
