/* What lies beside a finished level's streets, for tools/tracks/fences.py: prints a JSON list, one row for every STEP metres of a street and side:
     [street, side, metres along it, x, z, way of the street x, z, steepness across at the fence, share of the ground under brush, trees, metres to the nearest house, its floor in m2, metres to the nearest asphalt,
      then how much higher than the edge of the asphalt the ground is 2, 4, ... 14 m beyond it]
     node tools/tracks/fence_places.mjs <level folder> <step> <metres beyond the asphalt> */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { readBrush } from '../../site/v3/game/render/brush.js';
import { readStand } from '../../site/v3/game/render/trees.js';
import { COLS } from '../../site/v3/city/laser_parts.js';
import { housesOf } from './check_build.mjs';

const dir = `${pathToFileURL(resolve(process.argv[2])).href}/`, STEP = +process.argv[3], OUT = +process.argv[4], CELL = 12, BUSH = 4, TREE = 2.5, FAR = 60;
const read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base: '', dataDir: dir, buildings: null, drawn: true, read }), world = createWorld(data), g = data.graph, none = { n: 0, x: [], z: [], r: [] };
const plants = async () => { try { let b = readFileSync(new URL('stand.bin', dir)); if (b[0] === 0x1f) b = gunzipSync(b); return readStand(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); } catch { return none; } };
const brush = data.brush ? await readBrush(data.brush) : none, trees = await plants();
const houses = ((await housesOf(dir, read)) || []).flatMap(({ parts: P }) => Array.from({ length: P.length / COLS }, (_, k) => { const [x, z, a, w, d] = P.subarray(k * COLS); return { x, z, c: Math.cos(a), s: Math.sin(a), w: w / 2, d: d / 2 }; }));

const key = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, bins = ({ n, x, z }) => { const m = new Map(); for (let i = 0; i < n; i++) { const k = key(x[i], z[i]); if (!m.has(k)) m.set(k, []); m.get(k).push(i); } return m; }, B = bins(brush), T = bins(trees);
const round = function* (m, x, z) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) yield* m.get(key(x + a * CELL, z + b * CELL)) || []; };
const out = [], P = {}, Q = {};
for (let e = 0; e < g.nEdges; e++) for (let s = 0; s <= g.edgeLen[e]; s += STEP) for (const side of [-1, 1]) {
  const at = (o) => { world.along(e, s, side * (g.edgeHalfW[e] + o), Q); return Q; }, high = (o) => { const q = at(o); return data.terrain.at(q.x, q.z); };
  world.along(e, s, 0, P); const { tx, tz } = P, steep = (high(OUT + 1.5) - high(OUT - 1.5)) / 3, { x, z } = at(OUT); let cover = 0, wood = 0, home = FAR, floor = 0;
  for (const i of round(B, x, z)) if (Math.hypot(brush.x[i] - x, brush.z[i] - z) < BUSH) cover += Math.PI * brush.r[i] ** 2;
  for (const i of round(T, x, z)) if (Math.hypot(trees.x[i] - x, trees.z[i] - z) < TREE) wood++;
  for (const h of houses) { const dx = x - h.x, dz = z - h.z, d = Math.hypot(Math.max(0, Math.abs(dx * h.c - dz * h.s) - h.w), Math.max(0, Math.abs(dx * h.s + dz * h.c) - h.d)); if (d < home) { home = d; floor = 4 * h.w * h.d; } }
  world.along(e, s, side * g.edgeHalfW[e], P); const edge = P.y, rise = [2, 4, 6, 8, 10, 12, 14].map((o) => high(o) - edge);
  const r = world.nearestRoad(x, z, 40), off = r ? Math.hypot(x - r.x, z - r.z) - g.edgeHalfW[r.edge] : 40;
  out.push([e, side, s, x, z, tx, tz, steep, cover / (Math.PI * BUSH ** 2), wood, home, floor, off, ...rise].map((v) => Math.round(v * 1000) / 1000));
}
process.stdout.write(JSON.stringify(out));
