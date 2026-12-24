/* Spike: city.raw (to_game.py) -> the file of the game. Finds the parts that stand on the middle of a street, lets people through there, and tells how free the
   streets are with these walls and with today's.   node spikes/pointcloud/to_game.mjs [--dry]   (see to_game.py) */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execSync } from 'node:child_process';
const root = new URL('../../', import.meta.url), site = new URL('site/v3/', root), dry = process.argv.includes('--dry');
if (!existsSync(new URL('city/laser_files.js', site)) || !readFileSync(new URL('city/laser_files.js', site), 'utf8').includes('GROUND_BYTES')) writeFileSync(new URL('city/laser_files.js', site), "export const FILE = '', BYTES = 0, TREES = '', TREES_BYTES = 0, ROADS = '', ROADS_BYTES = 0, WIRES = '', WIRES_BYTES = 0, GROUND = '', GROUND_BYTES = 0;\n");
const { parse, wallsOf } = await import(new URL('city/laser.js', site)), { loadWorld, createWorld } = await import(new URL('game/world/index.js', site)), { createWalls, groundWalls } = await import(new URL('game/world/walls.js', site));
const main = new URL('file:///' + execSync('git rev-parse --path-format=absolute --git-common-dir').toString().trim() + '/'), from = new URL('../data/spikes/pointcloud/game/', main);
const raw = readFileSync(new URL('city.raw', from)), n = raw.readUInt32LE(4), withList = (list) => { const h = Buffer.alloc(12 + n * 16 + list.length * 4); raw.copy(h, 0, 0, 8); h.writeUInt32LE(list.length, 8); raw.copy(h, 12, 8, 8 + n * 16); list.forEach((v, i) => h.writeUInt32LE(v, 12 + n * 16 + i * 4)); const b = Buffer.concat([h, raw.subarray(8 + n * 16)]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
/* streets and ground on the laser's heights (ground.py), all in one file, so that beta gets all of them or none */
const made = existsSync(new URL('ground/roads.bin', from)); if (!made && !dry) throw new Error('run ground.py first');
const names = ['roads.bin', 'roads.json', 'routes.json', 'terrain_city.bin', 'terrain_potrero.bin', 'terrain_ggh.bin'], parts = names.map((f) => readFileSync(made ? new URL('ground/' + f, from) : new URL('game/data/' + f, site))); let head = {}, o0 = 0; names.forEach((f, i) => { head['game/data/' + f] = [o0, parts[i].length]; o0 += parts[i].length; });
head = Buffer.from(JSON.stringify(head)); const size = Buffer.alloc(8); size.writeUInt32LE(0x3142474c, 0); size.writeUInt32LE(head.length, 4); const bundle = Buffer.concat([size, head, ...parts]), own = (u) => { const i = names.findIndex((f) => u.endsWith('game/data/' + f)); return i < 0 ? null : parts[i]; };
const data = await loadWorld({ base: site, read: async (u) => { const b = own(u) || readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } }), g = data.graph, ground = (x, z) => { const y = data.terrain.at(x, z); return y === y ? y : 0; };
const city = parse(withList([])), W = groundWalls(wallsOf(city.squares), ground), P = [];
for (const q of city.squares) for (let k = 0; k < q.parts.length; k += 9) P.push([q, q.parts[k + 8], q.parts[k + 3] * q.parts[k + 4]]);

/* street points every 2 m: [x, z, how far to either side counts, edge] */
const TUNNEL = 2, pts = [];
for (let e = 0; e < g.nEdges; e++) { if (g.edgeFlags[e] & TUNNEL) continue; for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) { const dx = g.px[p + 1] - g.px[p], dz = g.pz[p + 1] - g.pz[p], l = Math.hypot(dx, dz), m = Math.max(1, Math.round(l / 2)); for (let k = 0; k < m; k++) pts.push([g.px[p] + dx * k / m, g.pz[p] + dz * k / m, -dz / (l || 1), dx / (l || 1), Math.max(0, g.edgeHalfW[e] - 1), e, g.py[p] + (g.py[p + 1] - g.py[p]) * k / m]); } }
const CELL = 32, grid = new Map(); for (let i = 0; i < W.nb; i++) { const r = Math.hypot(W.hw[i], W.hd[i]) + 2; for (let a = Math.floor((W.x[i] - r) / CELL); a <= Math.floor((W.x[i] + r) / CELL); a++) for (let b = Math.floor((W.z[i] - r) / CELL); b <= Math.floor((W.z[i] + r) / CELL); b++) { const k = a * 100003 + b; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(i); } }
const on = new Map();
for (const [x, z, , , , e] of pts) for (const i of grid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) || []) { const dx = x - W.x[i], dz = z - W.z[i]; if (Math.max(0, Math.abs(dx * W.co[i] - dz * W.si[i]) - W.hw[i]) ** 2 + Math.max(0, Math.abs(dx * W.si[i] + dz * W.co[i]) - W.hd[i]) ** 2 < 1.69) on.set(i, (on.get(i) || new Set()).add(e)); }
const passages = [...on.keys()].sort((a, b) => a - b);

/* the walls for ground.py, which makes a street narrower where a building stands close: middle, turn, half sizes, without what people pass through */
{ const through = new Set(passages), F = []; for (let i = 0; i < W.nb; i++) if (!through.has(i)) F.push(W.x[i], W.z[i], W.co[i], W.si[i], W.hw[i], W.hd[i]); writeFileSync(new URL('walls.raw', from), Buffer.from(new Float32Array(F).buffer)); }

/* a "building" that the city map lacks and that stands on the middle of a street is a truck, a tree or a wire: name it, so that to_game.py leaves it out */
const ids = JSON.parse(readFileSync(new URL('ids.json', from))), at = new Map(city.squares.map((q, i) => [q, i])), idOf = (i) => ids[at.get(P[i][0])][P[i][1]], dropped = existsSync(new URL('drop.json', from)) ? JSON.parse(readFileSync(new URL('drop.json', from))) : [];
const drop = [...new Set(passages.map(idOf).filter((v) => v < 0))]; if (drop.length) writeFileSync(new URL('drop.json', from), JSON.stringify([...dropped, ...drop])); console.log('left out so far', dropped.length, '| found on a street now', drop.length, drop.length ? '-> run to_game.py again' : '');

const free = (hit) => { const bad = new Set(), o = {}; let mid = 0, side = 0; for (const [x, z, nx, nz, w, e, y] of pts) { hit.collide(x, z, .35, o, y); if (o.hits) { mid++; bad.add(e); } for (const s of [-1, 1]) { hit.collide(x + s * nx * w, z + s * nz * w, .35, o, y); if (o.hits) side++; } } return { mid, side: +(100 * side / pts.length / 2).toFixed(2), edges: bad.size }; };
/* freeways (decks.py, and freeways.py where they run on the ground) and footbridges that the game lacks: not those it rides on itself, nor the two great bridges, which city/landmarks.js draws. Form: see city/laser_roads.js */
const FOOT = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'platform']), near = new Map(), put = (x, y, z, bridge) => { const k = Math.floor(x / 10) * 100003 + Math.floor(z / 10); (near.get(k) || near.set(k, []).get(k)).push([x, y, z, bridge]); };
for (let e = 0; e < g.nEdges; e++) if (!(g.edgeFlags[e] & 2)) for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) { const m = Math.ceil(Math.hypot(g.px[p + 1] - g.px[p], g.pz[p + 1] - g.pz[p]) / 3) || 1; for (let k = 0; k <= m; k++) put(...['px', 'py', 'pz'].map((a) => g[a][p] + (g[a][p + 1] - g[a][p]) * k / m), g.edgeFlags[e] & 1); }
const great = (await import(new URL('city/landmarks.js', site))).landmarkParts().struts.filter(([x, y, z, u, v, w, thick]) => y === v && thick > 15 && Math.hypot(u - x, w - z) > 100);
/* is this spot on a bridge of the game, along one of its streets at the same height, or on a great bridge? */
const rides = ([x, y, h]) => { const z = -y; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of near.get((Math.floor(x / 10) + a) * 100003 + Math.floor(z / 10) + b) || []) if (Math.hypot(q[0] - x, q[2] - z) < (q[3] ? 8 : 4) && Math.abs(q[1] - h) < (q[3] ? 9 : 2.5)) return true; return great.some(([a, , b, c, , d, thick]) => { const L = (c - a) ** 2 + (d - b) ** 2, t = ((x - a) * (c - a) + (z - b) * (d - b)) / L; return t >= 0 && t <= 1 && Math.hypot(a + (c - a) * t - x, b + (d - b) * t - z) < thick; }); };
const rows = [0x3152464c, 0]; let kept = 0; const gone = {}; for (const w of ['decks', 'freeways'].flatMap((f) => JSON.parse(readFileSync(new URL(`../${f}.json`, from), 'utf8')))) { if (w.s.length < 2) continue; if (w.s.filter(rides).length * 2 > w.s.length) { gone[w.kind] = (gone[w.kind] || 0) + 1; continue; } kept++; rows.push(w.s.length, (FOOT.has(w.kind) ? 1 : 0) | (w.both ? 2 : 0) | Math.min(63, w.lanes || 0) << 2 | (w.ground ? 256 : 0)); let was = [0, 0, 0, 0, 0, 0, 0]; for (const q of w.s) { const v = q.map((c, i) => Math.round(c * (i === 6 ? 1 : 10))); rows.push(...v.map((c, i) => c - was[i])); was = v; } }
rows[1] = kept; const roads = Buffer.from(new Int32Array(rows).buffer); console.log('ribbons', kept, '| left to the game', JSON.stringify(gone));

const t0 = performance.now(), hit = createWalls(W, passages); console.log('walls built in', Math.round(performance.now() - t0), 'ms for', W.nb, 'parts');
console.log('street points', pts.length, '| today', JSON.stringify(free(createWalls(groundWalls(data.walls, ground), g.passages))), 'passages', g.passages.length, '| laser', JSON.stringify(free(hit)), 'passages', passages.length, '| laser without passages', JSON.stringify(free(createWalls(W))));
if (!dry) {
  const pressed = (kind, buf) => ({ name: `lasercity/${kind}.${createHash('sha1').update(buf).digest('hex').slice(0, 10)}.bin`, z: gzipSync(buf, { level: 9 }), bytes: buf.length }), files = [pressed('city', Buffer.from(withList(passages))), pressed('trees', readFileSync(new URL('trees.raw', from))), pressed('roads', roads), pressed('wires', readFileSync(new URL('wires.raw', from))), pressed('ground', bundle)], dir = new URL('lasercity/', site); mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^(city|trees|roads|wires|ground)\..*\.bin$/.test(f)) unlinkSync(new URL(f, dir));
  for (const f of files) { writeFileSync(new URL(f.name, site), f.z); console.log(f.name, (f.z.length / 1e6).toFixed(2), 'MB'); }
  writeFileSync(new URL('city/laser_files.js', site), `/* Written by spikes/pointcloud/to_game.mjs. The name changes with the content, so no phone keeps an old file. BYTES: its size once unpacked. */\nexport const FILE = '${files[0].name}', BYTES = ${files[0].bytes}, TREES = '${files[1].name}', TREES_BYTES = ${files[1].bytes}, ROADS = '${files[2].name}', ROADS_BYTES = ${files[2].bytes}, WIRES = '${files[3].name}', WIRES_BYTES = ${files[3].bytes}, GROUND = '${files[4].name}', GROUND_BYTES = ${files[4].bytes};\n`);
}
