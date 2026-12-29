/* Spike: the laser city with the streets' real widths (curbs.py), as a variant for the playground, from the files in git alone: no laser data needed.
     DEATHFOG_DATA=<folder with raw/ and grids/> node spikes/pointcloud/widths.mjs <name> [x0,z0,x1,z1] [--smooth] [--heights <file of street_heights.py>]      without a box: the whole city; --smooth: round bends (docs/journal/city/smooth.md)
   1. saves what the city has today: its street and ground files, the walls beside the streets, and the height of its streets and sidewalks every 2 m
   2. widths.py builds the streets again with the new widths on those heights; outside the box every street stays as it is, to the byte
   3. finds the parts of buildings that stand across a street, says how free the streets are before and after, and writes the variant (variant.mjs)
   4. moves the poles that would stand on a street, and sets the trees down again (trees_stand.mjs) */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadLaserGround, parse, wallsOf } from '../../site/v3/city/laser.js';
import * as own from '../../site/v3/city/laser_files.js';
import { FILE as POLES } from '../../site/v3/city/poles_file.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';
import { createWalls, groundWalls } from '../../site/v3/game/world/walls.js';
import { trimCity } from './trim.mjs';
import { press } from './variant.mjs';

const args = process.argv.slice(2), at = args.indexOf('--heights'), more = at < 0 ? [] : args.splice(at, 2), smooth = [...(args.includes('--smooth') ? ['--smooth'] : []), ...more], [name, box] = args.filter((a) => a !== '--smooth'), dd = process.env.DEATHFOG_DATA, site = new URL('../../site/v3/', import.meta.url), cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
if (!name || !dd) { console.error('usage: DEATHFOG_DATA=<folder> node spikes/pointcloud/widths.mjs <name> [x0,z0,x1,z1]'); process.exit(2); }
const open = (p) => gunzipSync(readFileSync(new URL(p, site))), raw = async (p) => cut(readFileSync(new URL(p, site))), work = join(dd, 'widths', name), was = join(work, 'was'), now = join(work, 'now'); mkdirSync(was, { recursive: true }); mkdirSync(now, { recursive: true });
const land = await loadLaserGround(raw), names = [...land.keys()], file = open(own.FILE), today = parse(cut(file)), worldOf = async (files, passages, city = today) => { const d = await loadWorld({ base: files === land ? 'was|' : 'now|' /* it keeps the streets of a base */, read: async (u) => { const p = u.split('|')[1]; return files.get(p) || raw(p); } }); d.walls = wallsOf(city.squares); d.graph = Object.assign(Object.create(Object.getPrototypeOf(d.graph)), d.graph, { passages }); return createWorld(d); };
const old = await worldOf(land, today.passages);

{ // what widths.py needs of today's city
  for (const n of names) writeFileSync(join(was, n.split('/').pop()), Buffer.from(land.get(n)));
  const W = wallsOf(today.squares), through = new Set(today.passages), F = []; for (let i = 0; i < W.nb; i++) if (!through.has(i)) F.push(i, W.x[i], W.z[i], W.co[i], W.si[i], W.hw[i], W.hd[i]); writeFileSync(join(was, 'walls.raw'), Buffer.from(new Float32Array(F).buffer));
  const g = old.graph, b = box ? box.split(',').map(Number) : [Math.min(...g.nodeX), Math.min(...g.nodeZ), Math.max(...g.nodeX), Math.max(...g.nodeZ)], C = 2, x0 = b[0] - 250, z0 = b[1] - 250, nx = Math.ceil((b[2] + 250 - x0) / C), nz = Math.ceil((b[3] + 250 - z0) / C), H = new Float32Array(5 + nx * nz), sf = {};
  H.set([x0, z0, C, nx, nz]); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { old.surface(x0 + i * C, z0 + j * C, 0, 0, sf); H[5 + j * nx + i] = sf.y; } writeFileSync(join(was, 'heights.raw'), Buffer.from(H.buffer));
}
const py = (f, ...a) => execFileSync('python3', [fileURLToPath(new URL(f, import.meta.url)), work, ...a], { stdio: 'inherit' }); rmSync(join(work, 'overroad.json'), { force: true });
py('widths.py', ...(box ? [box] : []), ...smooth); py('overroad.py', own.FILE); py('widths.py', ...(box ? [box] : []), ...smooth); // which parts of buildings on the new streets are real walls: those the streets then go round

/* parts under which the laser saw the pavement end at the kerb: they are crowns and overhangs taken for houses */
const verdict = JSON.parse(readFileSync(join(work, 'overroad.json'))), trimmed = trimCity(file, new Map(Object.entries(verdict).filter(([, v]) => v.open).map(([k, v]) => [+k, v]))), city = parse(cut(trimmed.file)); console.log('parts cut back to the kerb', trimmed.cut, '| left out', trimmed.gone, '| solids, passable', trimmed.solids.length);

/** The poles file (city/poles.js, parsePoles) with its poles at X, Z, without those in gone and what hangs on them. */
function withPoles(v, X, Z, gone) {
  let o = 5; const table = (n, cols) => { const t = []; for (let c = 0; c < cols; c++, o += n) t.push([...v.subarray(o, o + n)]); return t; }, whole = (a) => { let s = 0; return a.map((x) => (s += x)); }, steps = (a) => a.map((x, i) => x - (i ? a[i - 1] : 0));
  const P = table(v[1], 5), A = table(v[2], 3), S = table(v[3], 8), F = table(v[4], 8), at = []; F[0] = whole(F[0]); F[1] = whole(F[1]); F[2] = whole(F[2]); const was = new Map(), oldX = whole([...v.subarray(5, 5 + v[1])]), oldZ = whole([...v.subarray(5 + v[1], 5 + 2 * v[1])]);
  X.forEach((_, i) => { const c = `${Math.floor(oldX[i] / 10)},${Math.floor(oldZ[i] / 10)}`; if (was.has(c)) was.get(c).push(i); else was.set(c, [i]); }); // Muni's wires hold places, not poles: an end at a pole goes where the pole goes
  const poleAt = (x, z) => { let best = -1, d = 13; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const i of was.get(`${Math.floor(x / 10) + a},${Math.floor(z / 10) + b}`) || []) { const q = (oldX[i] - x) ** 2 + (oldZ[i] - z) ** 2; if (q < d) { d = q; best = i; } } return best; }, hangs = [];
  for (let i = 0; i < v[4]; i++) { const x = F[0][i], z = F[1][i], a = poleAt(x, z), b = poleAt(x + F[3][i], z + F[4][i]), by = (k, t, old) => (k < 0 ? 0 : t[k] - old[k]), dx = by(a, X, oldX), dz = by(a, Z, oldZ); hangs.push(!gone.has(a) && !gone.has(b)); F[0][i] += dx; F[1][i] += dz; F[3][i] += by(b, X, oldX) - dx; F[4][i] += by(b, Z, oldZ) - dz; }
  const f = F.map((c) => c.filter((_, i) => hangs[i])); let n = 0; for (let i = 0; i < v[1]; i++) at.push(gone.has(i) ? -1 : n++);
  const only = (t, keep) => t.map((c) => c.filter((_, i) => keep[i])); P[0] = X; P[1] = Z; P[2] = whole(P[2]); A[0] = whole(A[0]); S[0] = whole(S[0]); const end = S[0].map((a, i) => a + S[1][i]);
  const kept = S[0].map((a, i) => at[a] >= 0 && at[end[i]] >= 0), p = only(P, at.map((a) => a >= 0)), a = only(A, A[0].map((i) => at[i] >= 0)), s = only(S, kept); s[1] = end.filter((_, i) => kept[i]).map((b, i) => at[b] - at[s[0][i]]); a[0] = a[0].map((i) => at[i]); s[0] = s[0].map((i) => at[i]);
  for (const t of [p[0], p[1], p[2], a[0], s[0], f[0], f[1], f[2]]) t.splice(0, t.length, ...steps(t)); return Buffer.from(Int32Array.from([v[0], p[0].length, a[0].length, s[0].length, f[0].length, ...[p, a, s, f].flat(2)]).buffer);
}

/* the new files in one, as to_game.mjs does it */
const made = new Map(names.map((n) => [n, cut(readFileSync(join(now, n.split('/').pop())))])), head = {}; let o = 0; for (const n of names) { head[n] = [o, made.get(n).byteLength]; o += made.get(n).byteLength; }
const h = Buffer.from(JSON.stringify(head)), size = Buffer.alloc(8); size.writeUInt32LE(0x3142474c, 0); size.writeUInt32LE(h.length, 4); const ground = Buffer.concat([size, h, ...names.map((n) => Buffer.from(made.get(n)))]);

const TUNNEL = 2, points = (g, f) => { for (let e = 0; e < g.nEdges; e++) { if (g.edgeFlags[e] & TUNNEL) continue; for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) { const dx = g.px[p + 1] - g.px[p], dz = g.pz[p + 1] - g.pz[p], l = Math.hypot(dx, dz), m = Math.max(1, Math.round(l / 2)); for (let k = 0; k < m; k++) f(g.px[p] + dx * k / m, g.pz[p] + dz * k / m, -dz / (l || 1), dx / (l || 1), Math.max(0, g.edgeHalfW[e] - 1), e, g.py[p] + (g.py[p + 1] - g.py[p]) * k / m); } } };
const free = (world, city) => { const hit = createWalls(groundWalls(wallsOf(city.squares), (x, z) => world.terrain.at(x, z) || 0), world.graph.passages), q = {}, bad = new Set(); let mid = 0, side = 0, n = 0; points(world.graph, (x, z, nx, nz, w, e, y) => { n++; hit.collide(x, z, .35, q, y); if (q.hits) { mid++; bad.add(e); } for (const s of [-1, 1]) { hit.collide(x + s * nx * w, z + s * nz * w, .35, q, y); if (q.hits) { side++; } } }); return { points: n, middleBlocked: mid, streets: bad.size, sideBlockedPct: +(50 * side / n).toFixed(2) }; };
/* parts of buildings on the middle of a street let people through, as in to_game.mjs */
const bare = await worldOf(made, new Uint32Array(0), city), W = wallsOf(city.squares), CELL = 32, grid = new Map(), on = new Set(trimmed.solids);
for (let i = 0; i < W.nb; i++) { const r = Math.hypot(W.hw[i], W.hd[i]) + 2; for (let a = Math.floor((W.x[i] - r) / CELL); a <= Math.floor((W.x[i] + r) / CELL); a++) for (let b = Math.floor((W.z[i] - r) / CELL); b <= Math.floor((W.z[i] + r) / CELL); b++) { const k = a * 100003 + b; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(i); } }
points(bare.graph, (x, z) => { for (const i of grid.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL)) || []) { const dx = x - W.x[i], dz = z - W.z[i]; if (Math.max(0, Math.abs(dx * W.co[i] - dz * W.si[i]) - W.hw[i]) ** 2 + Math.max(0, Math.abs(dx * W.si[i] + dz * W.co[i]) - W.hd[i]) ** 2 < 1.69) on.add(i); } });
const passages = [...on].sort((a, b) => a - b), fresh = await worldOf(made, passages, city); console.log('parts to pass through', today.passages.length, '->', passages.length); console.log('before', JSON.stringify(free(old, today))); console.log('after ', JSON.stringify(free(fresh, city)));
const n = trimmed.file.readUInt32LE(4), list = Buffer.alloc(12 + n * 16 + passages.length * 4); trimmed.file.copy(list, 0, 0, 12 + n * 16); list.writeUInt32LE(passages.length, 8); passages.forEach((v, i) => list.writeUInt32LE(v, 12 + n * 16 + i * 4));
/* Poles that would now stand on a street step aside, as in poles/pack.mjs; the wires between them follow. One that finds no place within 12 m is left out, with its wires. */
const poles = new Int32Array(cut(Buffer.from(open(POLES)))), nP = poles[1], xs = poles.subarray(5, 5 + nP), zs = poles.subarray(5 + nP, 5 + 2 * nP), sf = {}, hit = {}, road = (x, z) => { fresh.surface(x, z, 0, 0, sf); return sf.onRoad; }, X = [], Z = [], gone = new Set(); let moved = 0;
for (let i = 0, x = 0, z = 0; i < nP; i++) {
  x += xs[i]; z += zs[i]; let u = x, v = z; old.surface(x / 10, z / 10, 0, 0, sf);
  if (!sf.onRoad && road(x / 10, z / 10)) { let ok = false; for (let d = 3; d <= 120 && !ok; d += 3) for (let k = 0; k < 16 && !ok; k++) { u = Math.round(x + d * Math.cos(k * Math.PI / 8)); v = Math.round(z + d * Math.sin(k * Math.PI / 8)); ok = !road(u / 10, v / 10) && !fresh.collide(u / 10, v / 10, .15, hit).hits; } if (ok) moved++; else gone.add(i); }
  X.push(u); Z.push(v);
}
const pb = withPoles(poles, X, Z, gone), pf = `lasercity/try/poles.${createHash('sha1').update(pb).digest('hex').slice(0, 10)}.bin`; mkdirSync(new URL('lasercity/try/', site), { recursive: true }); writeFileSync(new URL(pf, site), gzipSync(pb, { level: 9 })); console.log('poles that stepped aside', moved, '| found no place, left out', gone.size);
press({ city: Buffer.concat([list, trimmed.file.subarray(12 + n * 16 + today.passages.length * 4)]), trees: open(own.TREES), roads: open(own.ROADS), wires: open(own.WIRES), ground }, name, { ...JSON.parse(readFileSync(new URL('lasercity/about.json', site))), POLES: pf, POLES_BYTES: pb.length });
execFileSync(process.execPath, [fileURLToPath(new URL('trees_stand.mjs', import.meta.url)), name], { stdio: 'inherit' });
